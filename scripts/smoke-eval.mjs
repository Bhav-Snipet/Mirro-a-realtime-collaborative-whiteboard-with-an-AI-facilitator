// Simple smoke script to verify exact eval test hooks against a running Mirro stack:
// Usage: node scripts/smoke-eval.mjs [http://localhost:3000]
const base = (process.argv[2] || 'http://localhost:3000').replace(/\/+$/, '');

async function run() {
  console.log(`Testing Mirro eval hooks at ${base}...`);
  const sesRes = await fetch(`${base}/api/eval/session`, { method: 'POST' });
  if (!sesRes.ok) throw new Error(`POST /api/eval/session failed: HTTP ${sesRes.status} (set EVAL_MODE=true)`);
  const ses = await sesRes.json();
  for (const key of ['board_id', 'owner_token', 'editor_token', 'commenter_token', 'viewer_token']) {
    if (!ses[key]) throw new Error(`Missing required field: ${key}`);
  }
  console.log(`✓ Session created: board_id=${ses.board_id}`);

  // 20 parallel object creations via editor token
  const createdIds = await Promise.all(
    Array.from({ length: 20 }, (_, i) =>
      fetch(`${base}/api/boards/${ses.board_id}/objects`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ses.editor_token}` },
        body: JSON.stringify({ type: 'sticky', x: (i % 5) * 220, y: Math.floor(i / 5) * 180, w: 180, h: 140, text: `Concurrent #${i}` }),
      }).then(async (r) => {
        if (!r.ok) throw new Error(`POST object failed: ${r.status}`);
        return (await r.json()).id;
      })
    )
  );
  console.log(`✓ Created ${createdIds.length} concurrent objects`);

  // Verify viewer can read all 20
  const listRes = await fetch(`${base}/api/boards/${ses.board_id}/objects`, {
    headers: { Authorization: `Bearer ${ses.viewer_token}` },
  });
  const listJson = await listRes.json();
  if (listJson.objects.length !== 20) throw new Error(`Expected 20 objects, got ${listJson.objects.length}`);
  console.log(`✓ Viewer read all ${listJson.objects.length} objects`);

  // Verify viewer cannot write (403)
  const denied = await fetch(`${base}/api/boards/${ses.board_id}/objects`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ses.viewer_token}` },
    body: JSON.stringify({ type: 'rect', x: 0, y: 0, w: 40, h: 40, text: 'denied' }),
  });
  if (denied.status !== 403) throw new Error(`Expected 403 for viewer write, got ${denied.status}`);
  console.log(`✓ Server enforced RBAC (viewer POST -> 403)`);

  // Verify PATCH
  const patchRes = await fetch(`${base}/api/boards/${ses.board_id}/objects/${createdIds[0]}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ses.editor_token}` },
    body: JSON.stringify({ text: 'Patched live!' }),
  });
  if (!patchRes.ok) throw new Error(`PATCH failed: ${patchRes.status}`);
  console.log(`✓ PATCH succeeded`);
  console.log('ALL EVAL HOOK SMOKE CHECKS PASSED!');
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

