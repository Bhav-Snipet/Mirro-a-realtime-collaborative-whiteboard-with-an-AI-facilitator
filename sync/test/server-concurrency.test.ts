import { describe, expect, it } from 'vitest';
import http from 'node:http';
import jwt from 'jsonwebtoken';
import WebSocket from 'ws';
import * as Y from 'yjs';
import * as syncProtocol from 'y-protocols/sync';
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';
import { createSyncServer } from '../src/server.js';
import { SyncHub } from '../src/hub.js';
import { MemoryPersistence } from '../src/persistence.js';
import { RedisRelay } from '../src/relay.js';
import { SyncConfig } from '../src/config.js';

const SECRET = 'test-concurrency-secret-at-least-32-chars-long!!';
const INTERNAL_KEY = 'test-internal-key';

function startStubApi() {
  const roles = new Map<string, string>();
  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const userId = url.searchParams.get('userId') ?? '';
    const role = roles.get(userId);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(role ? { allowed: true, role } : { allowed: false, role: 'NONE' }));
  });
  return { server, roles };
}

function connectYjsClient(wsUrl: string): Promise<{ doc: Y.Doc; ws: WebSocket; close: () => void }> {
  return new Promise((resolve, reject) => {
    const doc = new Y.Doc();
    const ws = new WebSocket(wsUrl);
    ws.binaryType = 'arraybuffer';

    doc.on('update', (update: Uint8Array, origin: unknown) => {
      if (origin === 'remote' || ws.readyState !== WebSocket.OPEN) return;
      const enc = encoding.createEncoder();
      encoding.writeVarUint(enc, 0);
      syncProtocol.writeUpdate(enc, update);
      ws.send(encoding.toUint8Array(enc));
    });

    ws.on('message', (data) => {
      const bytes = data instanceof Buffer ? new Uint8Array(data) : new Uint8Array(data as ArrayBuffer);
      const dec = decoding.createDecoder(bytes);
      const msgType = decoding.readVarUint(dec);
      if (msgType !== 0) return;
      const syncType = decoding.readVarUint(dec);
      if (syncType === syncProtocol.messageYjsSyncStep1) {
        const sv = decoding.readVarUint8Array(dec);
        const enc = encoding.createEncoder();
        encoding.writeVarUint(enc, 0);
        syncProtocol.writeSyncStep2(enc, doc, sv);
        ws.send(encoding.toUint8Array(enc));
      } else if (syncType === syncProtocol.messageYjsSyncStep2 || syncType === syncProtocol.messageYjsUpdate) {
        const update = decoding.readVarUint8Array(dec);
        Y.applyUpdate(doc, update, 'remote');
      }
    });

    ws.on('open', () => {
      const enc = encoding.createEncoder();
      encoding.writeVarUint(enc, 0);
      syncProtocol.writeSyncStep1(enc, doc);
      ws.send(encoding.toUint8Array(enc));
      resolve({ doc, ws, close: () => { ws.close(); doc.destroy(); } });
    });
    ws.on('error', reject);
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('Mirro Sync Server concurrency & RBAC', () => {
  it('syncs 10 concurrent editors + 40 parallel REST writes with zero lost edits and drops viewer writes', async () => {
    const api = startStubApi();
    await new Promise<void>((r) => api.server.listen(0, '127.0.0.1', r));
    const apiPort = (api.server.address() as { port: number }).port;

    const config: SyncConfig = {
      port: 0,
      instanceId: 'sync-test',
      databaseUrl: '',
      redisUrl: '',
      apiInternalUrl: `http://127.0.0.1:${apiPort}`,
      jwtSecret: SECRET,
      internalKey: INTERNAL_KEY,
      flushIntervalMs: 25,
      compactAfterRows: 50,
      idleEvictMs: 30_000,
      roleRecheckMs: 60_000,
    };

    const store = new MemoryPersistence();
    const relay = new RedisRelay('', config.instanceId);
    const hub = new SyncHub(config, store, relay);
    const syncServer = createSyncServer(config, hub);
    await new Promise<void>((r) => syncServer.listen(0, '127.0.0.1', r));
    const syncPort = (syncServer.address() as { port: number }).port;

    const boardId = 'board-concurrency-test';
    const clients: Array<{ doc: Y.Doc; ws: WebSocket; close: () => void }> = [];

    try {
      // Connect 10 concurrent EDITOR WebSocket clients
      for (let i = 0; i < 10; i++) {
        const uid = `editor-${i}`;
        api.roles.set(uid, 'EDITOR');
        const token = jwt.sign({ sub: uid, name: `Editor ${i}` }, SECRET);
        clients.push(await connectYjsClient(`ws://127.0.0.1:${syncPort}/ws/${boardId}?token=${token}`));
      }

      // Connect 1 VIEWER client whose writes MUST be dropped server-side
      api.roles.set('viewer-1', 'VIEWER');
      const viewerToken = jwt.sign({ sub: 'viewer-1', name: 'Viewer' }, SECRET);
      const viewer = await connectYjsClient(`ws://127.0.0.1:${syncPort}/ws/${boardId}?token=${viewerToken}`);
      clients.push(viewer);

      await sleep(120);

      // Every editor creates 2 objects concurrently (20 WS objects)
      clients.slice(0, 10).forEach((c, idx) => {
        c.doc.transact(() => {
          for (let j = 0; j < 2; j++) {
            const id = `ws_${idx}_${j}`;
            const m = new Y.Map<unknown>();
            m.set('id', id);
            m.set('type', 'sticky');
            m.set('x', idx * 100);
            m.set('y', j * 100);
            m.set('w', 180);
            m.set('h', 120);
            m.set('text', `From editor ${idx}-${j}`);
            c.doc.getMap<Y.Map<unknown>>('objects').set(id, m);
          }
        });
      });

      // Viewer attempts illegal write (must be silently dropped by server!)
      viewer.doc.transact(() => {
        const bad = new Y.Map<unknown>();
        bad.set('id', 'hacked_by_viewer');
        bad.set('type', 'sticky');
        bad.set('text', 'UNAUTHORIZED');
        viewer.doc.getMap<Y.Map<unknown>>('objects').set('hacked_by_viewer', bad);
      });

      // Fire 40 parallel REST object creations through internal API
      await Promise.all(
        Array.from({ length: 40 }, (_, k) =>
          fetch(`http://127.0.0.1:${syncPort}/internal/boards/${boardId}/objects`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Internal-Key': INTERNAL_KEY },
            body: JSON.stringify({ type: 'rect', x: k * 20, y: 500, w: 120, h: 60, text: `REST ${k}` }),
          }).then((r) => expect(r.status).toBe(201))
        )
      );

      await sleep(250);

      // Server MUST hold exactly 20 (WS editors) + 40 (REST) = 60 objects, and NO viewer hack!
      const serverObjs = await hub.getObjects(boardId);
      expect(serverObjs).toHaveLength(60);
      expect(serverObjs.some((o) => o.id === 'hacked_by_viewer')).toBe(false);

      // All 10 editors must converge to the exact same 60 objects
      for (const ed of clients.slice(0, 10)) {
        expect(ed.doc.getMap('objects').size).toBe(60);
      }

      // Apply AI plan twice with same jobId -> second MUST be skipped idempotently
      const ai1 = await hub.applyAi(boardId, {
        jobId: 'job-race-check',
        userId: 'editor-0',
        kind: 'DIAGRAM',
        engine: 'offline-architect',
        ops: [{ op: 'create', fields: { type: 'rect', x: 0, y: 0, w: 150, h: 80, text: 'AI Box' } }],
      });
      const ai2 = await hub.applyAi(boardId, {
        jobId: 'job-race-check',
        userId: 'editor-0',
        kind: 'DIAGRAM',
        engine: 'offline-architect',
        ops: [{ op: 'create', fields: { type: 'rect', x: 0, y: 0, w: 150, h: 80, text: 'AI Box DUP' } }],
      });
      expect(ai1.applied).toBe(true);
      expect(ai2.idempotentSkip).toBe(true);
      expect((await hub.getObjects(boardId))).toHaveLength(61);
    } finally {
      clients.forEach((c) => c.close());
      syncServer.close();
      await hub.shutdown();
      api.server.close();
    }
  });
});

