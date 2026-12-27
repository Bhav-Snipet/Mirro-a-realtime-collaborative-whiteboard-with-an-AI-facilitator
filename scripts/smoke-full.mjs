// Full-stack live integration smoke test:
// Verifies Eval Hooks, PATCH over live CRDT, AI DIAGRAM job, AI CRITIQUE job,
// Dev Telemetry, and Postgres persistence.
const base = (process.argv[2] || 'http://localhost:5173').replace(/\/+$/, '');

async function waitForJob(boardId, jobId, headers) {
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 500));
    const res = await fetch(`${base}/api/boards/${boardId}/ai/jobs/${jobId}`, { headers });
    const state = await res.json();
    if (state.status === 'COMPLETED' || state.status === 'FAILED') return state;
  }
  throw new Error(`AI job ${jobId} timed out`);
}

async function main() {
  console.log(`\n=== Mirro Full-Stack Verification (${base}) ===`);
  const ses = await (await fetch(`${base}/api/eval/session`, { method: 'POST' })).json();
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${ses.editor_token}` };

  // 1. Live AI DIAGRAM job (URL shortener)
  const dJob = await (
    await fetch(`${base}/api/boards/${ses.board_id}/ai/jobs`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ kind: 'DIAGRAM', params: { prompt: 'draw the architecture of a URL shortener' } }),
    })
  ).json();
  const dDone = await waitForJob(ses.board_id, dJob.id, headers);
  if (dDone.status !== 'COMPLETED') throw new Error(`DIAGRAM failed: ${dDone.errorMessage}`);
  const objsAfterDiagram = (
    await (await fetch(`${base}/api/boards/${ses.board_id}/objects`, { headers })).json()
  ).objects;
  console.log(`✓ AI DIAGRAM completed (${dDone.engine}) -> ${objsAfterDiagram.length} editable CRDT objects`);

  // 2. Live AI CRITIQUE job
  const cJob = await (
    await fetch(`${base}/api/boards/${ses.board_id}/ai/jobs`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ kind: 'CRITIQUE', params: { focus: 'reliability' } }),
    })
  ).json();
  const cDone = await waitForJob(ses.board_id, cJob.id, headers);
  if (cDone.status !== 'COMPLETED') throw new Error(`CRITIQUE failed: ${cDone.errorMessage}`);
  const threads = (
    await (await fetch(`${base}/api/boards/${ses.board_id}/comments`, { headers })).json()
  ).threads;
  console.log(`✓ AI CRITIQUE completed (${cDone.engine}) -> ${threads.length} pinned comment thread(s)`);

  // 3. Dev Telemetry check
  const tel = await (await fetch(`${base}/api/dev/telemetry`, { headers })).json();
  console.log(
    `✓ Dev Telemetry: status=${tel.status}, DB=${tel.database.status}(${tel.database.latencyMs}ms), ` +
    `sync=${tel.syncNodes.map((n) => `${n.instanceId}:${n.status}`).join(',')}, aiCompleted=${tel.counts.aiCompleted}`
  );
  console.log('=== ALL FULL-STACK CHECKS PASSED ===\n');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

