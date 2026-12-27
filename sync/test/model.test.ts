import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
  applyAiPlan,
  applyRestoreDiff,
  computeSnapshotDiff,
  createObject,
  deleteObject,
  getObjectsMap,
  listObjects,
  patchObject,
} from '../src/model.js';
import { MemoryPersistence } from '../src/persistence.js';

describe('Mirro CRDT model', () => {
  it('merges concurrent edits to different fields of the same object without losing either', () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();

    const id = createObject(docA, { type: 'sticky', x: 10, y: 20, w: 180, h: 140, text: 'Draft', color: '#FEF08A' });
    Y.applyUpdate(docB, Y.encodeStateAsUpdate(docA));

    // Concurrent independent field edits
    patchObject(docA, id, { x: 400, y: 300 });
    patchObject(docB, id, { text: 'Updated copy', color: '#BBF7D0' });

    // Cross-merge in opposite order
    const uA = Y.encodeStateAsUpdate(docA);
    const uB = Y.encodeStateAsUpdate(docB);
    Y.applyUpdate(docA, uB);
    Y.applyUpdate(docB, uA);

    const a = listObjects(docA)[0];
    const b = listObjects(docB)[0];
    expect(a.x).toBe(400);
    expect(a.y).toBe(300);
    expect(a.text).toBe('Updated copy');
    expect(a.color).toBe('#BBF7D0');
    expect(b.x).toBe(a.x);
    expect(b.text).toBe(a.text);
  });

  it('converges deterministically on same-field concurrent conflict and delete-wins', () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();
    const id = createObject(docA, { type: 'rect', x: 0, y: 0, w: 100, h: 100, text: 'Start' });
    Y.applyUpdate(docB, Y.encodeStateAsUpdate(docA));

    patchObject(docA, id, { text: 'From A' });
    patchObject(docB, id, { text: 'From B' });
    const uA = Y.encodeStateAsUpdate(docA);
    const uB = Y.encodeStateAsUpdate(docB);
    Y.applyUpdate(docA, uB);
    Y.applyUpdate(docB, uA);
    expect(listObjects(docA)[0].text).toBe(listObjects(docB)[0].text);

    // Concurrent delete vs edit -> delete wins
    deleteObject(docA, id);
    patchObject(docB, id, { x: 999 });
    const dA = Y.encodeStateAsUpdate(docA);
    const eB = Y.encodeStateAsUpdate(docB);
    Y.applyUpdate(docA, eB);
    Y.applyUpdate(docB, dA);
    expect(getObjectsMap(docA).size).toBe(0);
    expect(getObjectsMap(docB).size).toBe(0);
  });

  it('applies AI plan atomically with idempotency and supports forward snapshot restore', () => {
    const doc = new Y.Doc();
    const baseId = createObject(doc, { type: 'sticky', x: 50, y: 50, text: 'Original note' });
    const snapV1 = Y.encodeStateAsUpdate(doc);

    const first = applyAiPlan(doc, {
      jobId: 'job-1',
      userId: 'user-a',
      kind: 'DIAGRAM',
      engine: 'offline',
      ops: [
        { op: 'create', fields: { type: 'rect', x: 100, y: 100, w: 160, h: 80, text: 'API Gateway' } },
        { op: 'create', fields: { type: 'rect', x: 340, y: 100, w: 160, h: 80, text: 'Database' } },
      ],
    });
    expect(first.applied).toBe(true);
    expect(first.createdIds).toHaveLength(2);
    expect(listObjects(doc)).toHaveLength(3);

    // Re-applying same jobId is skipped
    const second = applyAiPlan(doc, {
      jobId: 'job-1',
      userId: 'user-a',
      kind: 'DIAGRAM',
      engine: 'offline',
      ops: [{ op: 'create', fields: { type: 'rect', x: 0, y: 0, text: 'Duplicate' } }],
    });
    expect(second.applied).toBe(false);
    expect(listObjects(doc)).toHaveLength(3);

    // Mutate original and restore V1 forward
    patchObject(doc, baseId, { text: 'Changed' });
    const diff = computeSnapshotDiff(doc, snapV1);
    expect(diff.remove).toHaveLength(2);
    expect(diff.update).toHaveLength(1);
    applyRestoreDiff(doc, diff, 'user-a');
    expect(listObjects(doc)).toHaveLength(1);
    expect(listObjects(doc)[0].text).toBe('Original note');
  });

  it('compacts updates safely and enforces exact-once AI job claim in persistence store', async () => {
    const store = new MemoryPersistence();
    const doc = new Y.Doc();
    createObject(doc, { type: 'sticky', x: 10, y: 10, text: 'A' });
    await store.appendUpdate('b1', Y.encodeStateAsUpdate(doc));
    createObject(doc, { type: 'sticky', x: 20, y: 20, text: 'B' });
    await store.appendUpdate('b1', Y.encodeStateAsUpdate(doc));

    const compacted = await store.compactBoard('b1');
    expect(compacted.compactedRows).toBe(2);
    expect(await store.countPendingUpdates('b1')).toBe(0);

    const reloaded = await store.loadBoardState('b1');
    const doc2 = new Y.Doc();
    Y.applyUpdate(doc2, reloaded.snapshotBytes!);
    expect(listObjects(doc2)).toHaveLength(2);

    expect(await store.claimAiJob('j-1', 'b1', 'sync-1')).toBe(true);
    expect(await store.claimAiJob('j-1', 'b1', 'sync-2')).toBe(false);
  });
});

