import * as Y from 'yjs';
import * as syncProtocol from 'y-protocols/sync';
import * as awarenessProtocol from 'y-protocols/awareness';
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';
import type { WebSocket } from 'ws';
import { SyncConfig } from './config.js';
import { BoardRole, canEdit, lookupBoardRole } from './auth.js';
import { PersistenceStore } from './persistence.js';
import { RelayMessage, RedisRelay } from './relay.js';
import {
  applyAiPlan,
  applyRestoreDiff,
  AiOp,
  bumpCommentsRevision,
  computeSnapshotDiff,
  createObject,
  deleteObject,
  getObjectCount,
  listObjects,
  patchObject,
} from './model.js';

const MESSAGE_SYNC = 0;
const MESSAGE_AWARENESS = 1;

interface ClientConn {
  ws: WebSocket;
  userId: string;
  role: BoardRole;
  controlledIds: Set<number>;
}

interface BoardRoom {
  boardId: string;
  doc: Y.Doc;
  awareness: awarenessProtocol.Awareness;
  clients: Set<ClientConn>;
  pendingUpdates: Uint8Array[];
  flushTimer: NodeJS.Timeout | null;
  evictTimer: NodeJS.Timeout | null;
  lastAutoVersionAt: number;
  lastEditedAt: number;
  dirtySinceAutoVersion: boolean;
  flushing: boolean;
}

export class SyncHub {
  private rooms = new Map<string, BoardRoom>();
  private loading = new Map<string, Promise<BoardRoom>>();
  private roleTimer: NodeJS.Timeout;

  constructor(
    private readonly config: SyncConfig,
    private readonly store: PersistenceStore,
    private readonly relay: RedisRelay
  ) {
    this.roleTimer = setInterval(() => {
      void this.recheckAllRoles();
    }, config.roleRecheckMs);
  }

  stats() {
    let totalConnections = 0;
    for (const r of this.rooms.values()) totalConnections += r.clients.size;
    return {
      instanceId: this.config.instanceId,
      openRooms: this.rooms.size,
      totalConnections,
      redisEnabled: this.relay.isEnabled(),
      redisConnected: this.relay.isConnected(),
    };
  }

  async resyncAllRoomsOverRelay(): Promise<void> {
    for (const room of this.rooms.values()) {
      const sv = Y.encodeStateVector(room.doc);
      await this.relay.publish(room.boardId, {
        type: 'sync-request',
        stateVector: Buffer.from(sv).toString('base64'),
      });
    }
  }

  async getOrLoadRoom(boardId: string): Promise<BoardRoom> {
    const existing = this.rooms.get(boardId);
    if (existing) {
      if (existing.evictTimer) {
        clearTimeout(existing.evictTimer);
        existing.evictTimer = null;
      }
      return existing;
    }
    const inflight = this.loading.get(boardId);
    if (inflight) return inflight;

    const promise = this.loadRoom(boardId).finally(() => this.loading.delete(boardId));
    this.loading.set(boardId, promise);
    return promise;
  }

  private async loadRoom(boardId: string): Promise<BoardRoom> {
    const doc = new Y.Doc();
    const awareness = new awarenessProtocol.Awareness(doc);

    const state = await this.store.loadBoardState(boardId);
    if (state.snapshotBytes && state.snapshotBytes.byteLength > 0) {
      Y.applyUpdate(doc, state.snapshotBytes, 'db-load');
    }
    for (const u of state.updates) {
      Y.applyUpdate(doc, u, 'db-load');
    }

    const room: BoardRoom = {
      boardId,
      doc,
      awareness,
      clients: new Set(),
      pendingUpdates: [],
      flushTimer: null,
      evictTimer: null,
      lastAutoVersionAt: Date.now(),
      lastEditedAt: 0,
      dirtySinceAutoVersion: false,
      flushing: false,
    };

    doc.on('update', (update: Uint8Array, origin: unknown) => {
      if (origin === 'db-load') return;

      room.lastEditedAt = Date.now();
      room.dirtySinceAutoVersion = true;

      // Broadcast delta to local WebSocket clients
      const enc = encoding.createEncoder();
      encoding.writeVarUint(enc, MESSAGE_SYNC);
      syncProtocol.writeUpdate(enc, update);
      const packet = encoding.toUint8Array(enc);
      const sender = typeof origin === 'object' && origin !== null && 'ws' in origin ? (origin as ClientConn).ws : null;
      for (const client of room.clients) {
        if (client.ws !== sender && client.ws.readyState === 1) {
          client.ws.send(packet);
        }
      }

      // Queue batched append write to Postgres (even for relayed updates for durability)
      room.pendingUpdates.push(update);
      this.scheduleFlush(room);

      // Relay to sibling sync instances unless this update came from Redis
      if (origin !== 'redis') {
        void this.relay.publish(boardId, {
          type: 'update',
          payload: Buffer.from(update).toString('base64'),
        });
      }
    });

    awareness.on('update', ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }, origin: unknown) => {
      const changed = added.concat(updated, removed);
      const update = awarenessProtocol.encodeAwarenessUpdate(awareness, changed);
      const enc = encoding.createEncoder();
      encoding.writeVarUint(enc, MESSAGE_AWARENESS);
      encoding.writeVarUint8Array(enc, update);
      const packet = encoding.toUint8Array(enc);
      for (const client of room.clients) {
        if (client.ws.readyState === 1) {
          client.ws.send(packet);
        }
      }
      if (origin !== 'redis') {
        void this.relay.publish(boardId, {
          type: 'awareness',
          payload: Buffer.from(update).toString('base64'),
        });
      }
    });

    await this.relay.subscribeBoard(boardId, (msg: RelayMessage) => {
      if (msg.type === 'update') {
        const bytes = new Uint8Array(Buffer.from(msg.payload, 'base64'));
        Y.applyUpdate(room.doc, bytes, 'redis');
      } else if (msg.type === 'awareness') {
        const bytes = new Uint8Array(Buffer.from(msg.payload, 'base64'));
        awarenessProtocol.applyAwarenessUpdate(room.awareness, bytes, 'redis');
      } else if (msg.type === 'sync-request') {
        const remoteSv = new Uint8Array(Buffer.from(msg.stateVector, 'base64'));
        const diff = Y.encodeStateAsUpdate(room.doc, remoteSv);
        if (diff.byteLength > 2) {
          void this.relay.publish(boardId, {
            type: 'update',
            payload: Buffer.from(diff).toString('base64'),
          });
        }
      } else if (msg.type === 'comments-changed') {
        bumpCommentsRevision(room.doc, 'redis');
      }
    });

    this.rooms.set(boardId, room);

    // Ask peer sync instances for any updates not yet flushed to Postgres
    const sv = Y.encodeStateVector(doc);
    await this.relay.publish(boardId, {
      type: 'sync-request',
      stateVector: Buffer.from(sv).toString('base64'),
    });

    return room;
  }

  async attachClient(boardId: string, ws: WebSocket, userId: string, role: BoardRole): Promise<void> {
    const room = await this.getOrLoadRoom(boardId);
    const conn: ClientConn = { ws, userId, role, controlledIds: new Set() };
    room.clients.add(conn);

    // Send initial Sync Step 1 (server state vector)
    const enc = encoding.createEncoder();
    encoding.writeVarUint(enc, MESSAGE_SYNC);
    syncProtocol.writeSyncStep1(enc, room.doc);
    if (ws.readyState === 1) ws.send(encoding.toUint8Array(enc));

    // Send existing collaborator cursors/awareness
    const states = room.awareness.getStates();
    if (states.size > 0 && ws.readyState === 1) {
      const aEnc = encoding.createEncoder();
      encoding.writeVarUint(aEnc, MESSAGE_AWARENESS);
      encoding.writeVarUint8Array(
        aEnc,
        awarenessProtocol.encodeAwarenessUpdate(room.awareness, Array.from(states.keys()))
      );
      ws.send(encoding.toUint8Array(aEnc));
    }

    ws.on('message', (data: Buffer | ArrayBuffer | Buffer[]) => {
      try {
        const raw = Buffer.isBuffer(data)
          ? new Uint8Array(data)
          : Array.isArray(data)
            ? new Uint8Array(Buffer.concat(data))
            : new Uint8Array(data);
        const decoder = decoding.createDecoder(raw);
        const messageType = decoding.readVarUint(decoder);

        if (messageType === MESSAGE_SYNC) {
          const encoder = encoding.createEncoder();
          encoding.writeVarUint(encoder, MESSAGE_SYNC);
          const syncMsgType = decoding.readVarUint(decoder);

          if (syncMsgType === syncProtocol.messageYjsSyncStep1) {
            const sv = decoding.readVarUint8Array(decoder);
            syncProtocol.writeSyncStep2(encoder, room.doc, sv);
            if (ws.readyState === 1) ws.send(encoding.toUint8Array(encoder));
          } else if (syncMsgType === syncProtocol.messageYjsSyncStep2 || syncMsgType === syncProtocol.messageYjsUpdate) {
            // Server-side RBAC: silently drop writes from VIEWER / COMMENTER
            if (!canEdit(conn.role)) return;
            const update = decoding.readVarUint8Array(decoder);
            Y.applyUpdate(room.doc, update, conn);
          }
        } else if (messageType === MESSAGE_AWARENESS) {
          const update = decoding.readVarUint8Array(decoder);
          awarenessProtocol.applyAwarenessUpdate(room.awareness, update, conn);
          const aDec = decoding.createDecoder(update);
          const len = decoding.readVarUint(aDec);
          for (let i = 0; i < len; i++) {
            conn.controlledIds.add(decoding.readVarUint(aDec));
            decoding.readVarUint(aDec);
            decoding.readVarString(aDec);
          }
        }
      } catch {
        // Ignore malformed binary frame without dropping room
      }
    });

    ws.on('close', () => {
      room.clients.delete(conn);
      if (conn.controlledIds.size > 0) {
        awarenessProtocol.removeAwarenessStates(room.awareness, Array.from(conn.controlledIds), null);
      }
      if (room.clients.size === 0) {
        this.scheduleEvict(room);
      }
    });
  }

  private scheduleFlush(room: BoardRoom): void {
    if (room.flushTimer) return;
    room.flushTimer = setTimeout(() => {
      room.flushTimer = null;
      void this.flushRoom(room);
    }, this.config.flushIntervalMs);
  }

  async flushRoom(room: BoardRoom): Promise<void> {
    if (room.flushing || room.pendingUpdates.length === 0) return;
    room.flushing = true;
    try {
      const batch = room.pendingUpdates.splice(0, room.pendingUpdates.length);
      const merged = batch.length === 1 ? batch[0] : Y.mergeUpdates(batch);
      await this.store.appendUpdate(room.boardId, merged);

      const pending = await this.store.countPendingUpdates(room.boardId);
      if (pending >= this.config.compactAfterRows) {
        await this.store.compactBoard(room.boardId);
      }

      // Automatic version checkpoint every 10 minutes while edited
      if (room.dirtySinceAutoVersion && Date.now() - room.lastAutoVersionAt > 10 * 60_000) {
        const snapshot = Y.encodeStateAsUpdate(room.doc);
        await this.store.saveVersionSnapshot(room.boardId, 'Auto checkpoint', null, snapshot, getObjectCount(room.doc));
        room.dirtySinceAutoVersion = false;
        room.lastAutoVersionAt = Date.now();
      }
    } finally {
      room.flushing = false;
      if (room.pendingUpdates.length > 0) {
        this.scheduleFlush(room);
      }
    }
  }

  private scheduleEvict(room: BoardRoom): void {
    if (room.evictTimer) clearTimeout(room.evictTimer);
    room.evictTimer = setTimeout(() => {
      void this.evictRoom(room.boardId);
    }, this.config.idleEvictMs);
  }

  private async evictRoom(boardId: string): Promise<void> {
    const room = this.rooms.get(boardId);
    if (!room || room.clients.size > 0) return;
    await this.flushRoom(room);
    if (room.dirtySinceAutoVersion) {
      const snapshot = Y.encodeStateAsUpdate(room.doc);
      await this.store.saveVersionSnapshot(boardId, 'Session end checkpoint', null, snapshot, getObjectCount(room.doc));
    }
    await this.store.compactBoard(boardId);
    await this.relay.unsubscribeBoard(boardId);
    room.awareness.destroy();
    room.doc.destroy();
    this.rooms.delete(boardId);
  }

  private async recheckAllRoles(): Promise<void> {
    for (const room of this.rooms.values()) {
      for (const client of Array.from(room.clients)) {
        const check = await lookupBoardRole(this.config, room.boardId, client.userId);
        if (!check.allowed) {
          client.ws.close(4403, 'Access revoked');
        } else {
          client.role = check.role;
        }
      }
    }
  }

  // ---- Internal API operations routing through the exact same live CRDT ----

  async getObjects(boardId: string) {
    const room = await this.getOrLoadRoom(boardId);
    return listObjects(room.doc);
  }

  async createObj(boardId: string, payload: Record<string, unknown>) {
    const room = await this.getOrLoadRoom(boardId);
    const id = createObject(room.doc, payload, 'rest');
    await this.flushRoom(room);
    return id;
  }

  async patchObj(boardId: string, objectId: string, patch: Record<string, unknown>) {
    const room = await this.getOrLoadRoom(boardId);
    const updated = patchObject(room.doc, objectId, patch, 'rest');
    if (updated) await this.flushRoom(room);
    return updated;
  }

  async deleteObj(boardId: string, objectId: string) {
    const room = await this.getOrLoadRoom(boardId);
    const ok = deleteObject(room.doc, objectId, 'rest');
    if (ok) await this.flushRoom(room);
    return ok;
  }

  async applyAi(boardId: string, plan: { jobId: string; userId: string; kind: string; engine: string; ops: AiOp[] }) {
    const claimed = await this.store.claimAiJob(plan.jobId, boardId, this.config.instanceId);
    if (!claimed) {
      return { applied: false, idempotentSkip: true, createdIds: [], updatedIds: [] };
    }
    const room = await this.getOrLoadRoom(boardId);
    const res = applyAiPlan(room.doc, plan);
    await this.flushRoom(room);
    return { ...res, idempotentSkip: !res.applied };
  }

  async notifyCommentsChanged(boardId: string) {
    const room = this.rooms.get(boardId);
    if (room) {
      bumpCommentsRevision(room.doc, 'api');
      await this.flushRoom(room);
    } else {
      await this.relay.publish(boardId, { type: 'comments-changed' });
    }
  }

  async saveVersion(boardId: string, label: string, userId: string | null) {
    const room = await this.getOrLoadRoom(boardId);
    const bytes = Y.encodeStateAsUpdate(room.doc);
    const rec = await this.store.saveVersionSnapshot(boardId, label, userId, bytes, getObjectCount(room.doc));
    return {
      id: rec.id,
      label: rec.label,
      objectCount: rec.objectCount,
      sizeBytes: rec.stateBytes.byteLength,
      createdAt: rec.createdAt.toISOString(),
    };
  }

  async previewVersion(boardId: string, snapshotId: string) {
    const room = await this.getOrLoadRoom(boardId);
    const snap = await this.store.getVersionSnapshot(boardId, snapshotId);
    if (!snap) return null;
    const diff = computeSnapshotDiff(room.doc, snap.stateBytes);
    return {
      snapshotId,
      label: snap.label,
      addCount: diff.add.length,
      updateCount: diff.update.length,
      removeCount: diff.remove.length,
      targetObjectCount: snap.objectCount,
    };
  }

  async restoreVersion(boardId: string, snapshotId: string, userId: string) {
    const room = await this.getOrLoadRoom(boardId);
    const snap = await this.store.getVersionSnapshot(boardId, snapshotId);
    if (!snap) return null;

    // Always save a reversible safety backup before restoring
    const beforeBytes = Y.encodeStateAsUpdate(room.doc);
    const backup = await this.store.saveVersionSnapshot(
      boardId,
      `Before restore (${snap.label ?? 'snapshot'})`,
      userId,
      beforeBytes,
      getObjectCount(room.doc)
    );

    const diff = computeSnapshotDiff(room.doc, snap.stateBytes);
    applyRestoreDiff(room.doc, diff, userId);
    await this.flushRoom(room);

    return {
      restored: true,
      backupSnapshotId: backup.id,
      added: diff.add.length,
      updated: diff.update.length,
      removed: diff.remove.length,
    };
  }

  async compact(boardId: string) {
    const room = this.rooms.get(boardId);
    if (room) await this.flushRoom(room);
    return this.store.compactBoard(boardId);
  }

  async shutdown(): Promise<void> {
    clearInterval(this.roleTimer);
    for (const room of this.rooms.values()) {
      if (room.flushTimer) clearTimeout(room.flushTimer);
      if (room.evictTimer) clearTimeout(room.evictTimer);
      await this.flushRoom(room);
      room.doc.destroy();
    }
    this.rooms.clear();
  }
}
