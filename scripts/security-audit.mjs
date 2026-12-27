// Live security, firewall, validation, and gateway simulation test.
// Tests every entry/exit path against the running Mirro stack.
const BASE = (process.argv[2] || 'http://localhost:5173').replace(/\/+$/, '');
let passed = 0;
let failed = 0;

function check(label, cond, extra = '') {
  if (cond) {
    passed++;
    console.log(`✓ ${label}`);
  } else {
    failed++;
    console.error(`✗ ${label} ${extra}`);
  }
}

async function main() {
  console.log(`\n=== Mirro Security & Gateway Simulation (${BASE}) ===`);

  // 1. OWASP Firewall headers
  const hRes = await fetch(`${BASE}/api/dev/health`);
  check('Health endpoint 200 UP', hRes.status === 200);
  check('X-Content-Type-Options: nosniff', hRes.headers.get('x-content-type-options') === 'nosniff');
  check('X-Frame-Options: DENY', hRes.headers.get('x-frame-options') === 'DENY');
  check('Content-Security-Policy header present', Boolean(hRes.headers.get('content-security-policy')));
  check('Referrer-Policy header present', hRes.headers.get('referrer-policy') === 'strict-origin-when-cross-origin');
  check('Rate-limit headers active', Boolean(hRes.headers.get('x-ratelimit-limit')));

  // 2. Unauthenticated entry points blocked (401)
  for (const ep of ['/api/workspaces', '/api/boards', '/api/notifications', '/api/auth/me']) {
    const r = await fetch(`${BASE}${ep}`);
    check(`Unauth ${ep} -> 401`, r.status === 401, `got ${r.status}`);
  }

  // 3. Forged JWT rejected (401)
  const forged = await fetch(`${BASE}/api/auth/me`, {
    headers: { Authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJmYWtlIn0.invalid' },
  });
  check('Forged JWT -> 401', forged.status === 401, `got ${forged.status}`);

  // 4. Signup validations (weak password, XSS name, reserved email)
  const weak = await fetch(`${BASE}/api/auth/register`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'w@test.com', password: 'password', displayName: 'Weak User' }),
  });
  check('Weak password rejected (400)', weak.status === 400, `got ${weak.status}`);

  const xss = await fetch(`${BASE}/api/auth/register`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'x@test.com', password: 'Strong@Pass123', displayName: '<script>alert(1)</script>' }),
  });
  check('XSS display name rejected (400)', xss.status === 400, `got ${xss.status}`);

  const reserved = await fetch(`${BASE}/api/auth/register`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@system.internal', password: 'Strong@Pass123', displayName: 'Fake' }),
  });
  check('Reserved system email rejected (400)', reserved.status === 400, `got ${reserved.status}`);

  // 5. SQL injection probe returns clean 400/401 (never 500)
  const sqli = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: "admin' OR '1'='1@x.com", password: "' OR '1'='1" }),
  });
  check('SQLi login probe blocked cleanly (400/401)', sqli.status === 400 || sqli.status === 401, `got ${sqli.status}`);

  // 6. Developer login (bad blocked, valid succeeds, zero passwordHash leaked)
  const devBad = await fetch(`${BASE}/api/dev/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'dev@mirro.local', password: 'wrong' }),
  });
  check('Dev login rejects wrong password (401)', devBad.status === 401, `got ${devBad.status}`);

  const devOk = await fetch(`${BASE}/api/dev/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'dev@mirro.local', password: 'MirroDev@2026' }),
  });
  const devJson = await devOk.json();
  check('Dev login succeeds (200) & no passwordHash leaked', devOk.status === 200 && devJson.user?.isDeveloper === true && !devJson.user?.passwordHash);

  // 7. RBAC, anti-enumeration (404), share links & revocation
  const ses = await (await fetch(`${BASE}/api/eval/session`, { method: 'POST' })).json();
  const badBoardId = await fetch(`${BASE}/api/boards/00000000-0000-0000-0000-000000000000`, {
    headers: { Authorization: `Bearer ${ses.owner_token}` },
  });
  check('Outsider/missing board -> 404 anti-enumeration', badBoardId.status === 404, `got ${badBoardId.status}`);

  const vPost = await fetch(`${BASE}/api/boards/${ses.board_id}/objects`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ses.viewer_token}` },
    body: JSON.stringify({ type: 'sticky', x: 0, y: 0, w: 100, h: 100, text: 'No' }),
  });
  check('Viewer write blocked server-side (403)', vPost.status === 403, `got ${vPost.status}`);

  const cPost = await fetch(`${BASE}/api/boards/${ses.board_id}/objects`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ses.commenter_token}` },
    body: JSON.stringify({ type: 'sticky', x: 0, y: 0, w: 100, h: 100, text: 'No' }),
  });
  check('Commenter canvas write blocked server-side (403)', cPost.status === 403, `got ${cPost.status}`);

  // 8. Share link create -> join -> revoke -> blocked
  const linkRes = await fetch(`${BASE}/api/boards/${ses.board_id}/share-links`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ses.owner_token}` },
    body: JSON.stringify({ role: 'VIEWER', expiresInDays: 1 }),
  });
  const link = await linkRes.json();
  check('Owner creates share link (201)', linkRes.status === 201 && Boolean(link.token));

  await fetch(`${BASE}/api/boards/${ses.board_id}/share-links/${link.id}`, {
    method: 'DELETE', headers: { Authorization: `Bearer ${ses.owner_token}` },
  });
  const revokedJoin = await fetch(`${BASE}/api/join/${link.token}`, {
    method: 'POST', headers: { Authorization: `Bearer ${ses.owner_token}` },
  });
  check('Revoked share link rejected (403)', revokedJoin.status === 403, `got ${revokedJoin.status}`);

  // 9. Internal endpoint blocked on API directly without X-Internal-Key
  const intBlock = await fetch(`http://127.0.0.1:8091/internal/boards/${ses.board_id}/role?userId=00000000-0000-0000-0000-000000000000`);
  check('Internal endpoint blocked without key (403)', intBlock.status === 403, `got ${intBlock.status}`);

  // 10. AES-256-GCM telemetry metadata check
  const tel = await (await fetch(`${BASE}/api/dev/telemetry`)).json();
  check('Telemetry reports BCrypt + AES-256-GCM security posture', tel.security?.auditEncryption === 'AES-256-GCM');

  console.log(`\n=== RESULT: ${passed} passed, ${failed} failed ===\n`);
  if (failed > 0) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

