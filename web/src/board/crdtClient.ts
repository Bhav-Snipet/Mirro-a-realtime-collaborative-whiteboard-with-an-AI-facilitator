import * as Y from 'yjs';
import { IndexeddbPersistence } from 'y-indexeddb';
import * as syncProtocol from 'y-protocols/sync';
import * as awarenessProtocol from 'y-protocols/awareness';
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';
import { BoardObject, BoardRole, RemoteCursor, UserInfo } from '@/types';
import { getWsUrl } from '@/lib/api';

const MESSAGE_SYNC = 0;
const MESSAGE_AWARENESS = 1;

export type ConnectionStatus = 'connecting' | 'connected' | 'offline';

/**
 * Manages the board's live Yjs CRDT document, IndexedDB offline cache, WebSocket binary sync,
 * awareness cursors, and per-user UndoManager (which ALSO captures remote AI batch edits
 * requested by THIS user, keeping teammates' undo stacks strictly isolated!).
 */
export class BoardCrdtClient {
  public readonly doc: Y.Doc;
  public readonly objectsMap: Y.Map<Y.Map<unknown>>;
  public readonly aiBatchesMap: Y.Map<{ userId: string; kind: string; engine: string; createdIds: string[] }>;
  public readonly metaMap: Y.Map<unknown>;
  public readonly awareness: awarenessProtocol.Awareness;
  public readonly undoManager: Y.UndoManager;
  public readonly idb: IndexeddbPersistence;

  private ws: WebSocket | null = null;
  private reconnectTimer: number | null = null;
  private destroyed = false;
  private localOrigin: symbol;
  private onObjectsChange: (objects: BoardObject[]) => void;
  private onStatusChange: (status: ConnectionStatus) => void;
  private onCursorsChange: (cursors: RemoteCursor[]) => void;
  private onCommentsRevChange: (rev: number) => void;
  private onUndoStateChange: (canUndo: boolean, canRedo: boolean) => void;
  private onAiUndoCapture: (batchInfo: { kind: string; engine: string }) => void;
  private capturedAiOrigins = new Set<unknown>();
  private aiUndoStack: Array<{ jobId: string; createdIds: string[]; updatedSnapshots: Array<{ id: string; fields: Record<string, unknown> }>; kind: string; engine: string }> = [];
  private aiRedoStack: Array<{ jobId: string; items: Array<{ id: string; fields: Record<string, unknown> }>; kind: string; engine: string }> = [];

  constructor(
    public readonly boardId: string,
    private readonly user: UserInfo,
    private readonly role: BoardRole,
    callbacks: {
      onObjectsChange: (objects: BoardObject[]) => void;
      onStatusChange: (status: ConnectionStatus) => void;
      onCursorsChange: (cursors: RemoteCursor[]) => void;
      onCommentsRevChange: (rev: number) => void;
      onUndoStateChange: (canUndo: boolean, canRedo: boolean) => void;
      onAiUndoCapture?: (batchInfo: { kind: string; engine: string }) => void;
    }
  ) {
    this.doc = new Y.Doc();
    this.objectsMap = this.doc.getMap<Y.Map<unknown>>('objects');
    this.aiBatchesMap = this.doc.getMap('aiBatches');
    this.metaMap = this.doc.getMap('meta');
    this.awareness = new awarenessProtocol.Awareness(this.doc);
    this.localOrigin = Symbol('mirro-local-origin');

    this.onObjectsChange = callbacks.onObjectsChange;
    this.onStatusChange = callbacks.onStatusChange;
    this.onCursorsChange = callbacks.onCursorsChange;
    this.onCommentsRevChange = callbacks.onCommentsRevChange;
    this.onUndoStateChange = callbacks.onUndoStateChange;
    this.onAiUndoCapture = callbacks.onAiUndoCapture ?? (() => {});

    // Per-user UndoManager: tracks local edits + remote AI batches requested by THIS user
    this.undoManager = new Y.UndoManager(this.objectsMap, {
      trackedOrigins: new Set<unknown>([this.localOrigin]),
      captureTimeout: 400,
    });

    const emitUndo = () => {
      this.onUndoStateChange(
        this.undoManager.canUndo() || this.aiUndoStack.length > 0,
        this.undoManager.canRedo() || this.aiRedoStack.length > 0
      );
    };
    this.undoManager.on('stack-item-added', emitUndo);
    this.undoManager.on('stack-item-popped', emitUndo);
    this.undoManager.on('stack-cleared', emitUndo);

    // Offline cache in IndexedDB
    this.idb = new IndexeddbPersistence(`mirro-board-${boardId}`, this.doc);
    this.idb.whenSynced.then(() => {
      this.emitObjects();
    });

    // Observe object mutations & also detect remote AI batch edits for requester undo capture
    this.aiBatchesMap.observe((event) => {
      event.keysChanged.forEach((jobId) => {
        const batch = this.aiBatchesMap.get(jobId);
        if (batch && batch.userId === this.user.id && !this.capturedAiOrigins.has(jobId)) {
          this.capturedAiOrigins.add(jobId);
          this.onAiUndoCapture({ kind: batch.kind, engine: batch.engine });
        }
      });
    });

    this.objectsMap.observeDeep(() => this.emitObjects());
    this.metaMap.observe(() => {
      const rev = Number(this.metaMap.get('commentsRev') ?? 0);
      this.onCommentsRevChange(rev);
    });

    // Broadcast local updates to sync server
    this.doc.on('update', (update: Uint8Array, origin: unknown) => {
      if (origin === 'ws-remote' || origin === this.idb) return;
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        const enc = encoding.createEncoder();
        encoding.writeVarUint(enc, MESSAGE_SYNC);
        syncProtocol.writeUpdate(enc, update);
        this.ws.send(encoding.toUint8Array(enc));
      }
    });

    // Awareness presence setup
    this.awareness.setLocalStateField('user', {
      userId: user.id,
      name: user.displayName,
      color: user.avatarColor,
      role,
    });

    this.awareness.on('update', ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }, origin: unknown) => {
      this.emitCursors();
      if (origin !== 'ws-remote' && this.ws && this.ws.readyState === WebSocket.OPEN) {
        const changed = added.concat(updated, removed);
        const enc = encoding.createEncoder();
        encoding.writeVarUint(enc, MESSAGE_AWARENESS);
        encoding.writeVarUint8Array(enc, awarenessProtocol.encodeAwarenessUpdate(this.awareness, changed));
        this.ws.send(encoding.toUint8Array(enc));
      }
    });

    this.connect();
  }

  private connect() {
    if (this.destroyed) return;
    this.onStatusChange('connecting');
    try {
      const ws = new WebSocket(getWsUrl(this.boardId));
      ws.binaryType = 'arraybuffer';
      this.ws = ws;

      ws.onopen = () => {
        this.onStatusChange('connected');
        const enc = encoding.createEncoder();
        encoding.writeVarUint(enc, MESSAGE_SYNC);
        syncProtocol.writeSyncStep1(enc, this.doc);
        ws.send(encoding.toUint8Array(enc));

        // Send initial awareness state
        const aEnc = encoding.createEncoder();
        encoding.writeVarUint(aEnc, MESSAGE_AWARENESS);
        encoding.writeVarUint8Array(
          aEnc,
          awarenessProtocol.encodeAwarenessUpdate(this.awareness, [this.doc.clientID])
        );
        ws.send(encoding.toUint8Array(aEnc));
      };

      ws.onmessage = (evt) => {
        if (!(evt.data instanceof ArrayBuffer)) return;
        const decoder = decoding.createDecoder(new Uint8Array(evt.data));
        const messageType = decoding.readVarUint(decoder);

        if (messageType === MESSAGE_SYNC) {
          const enc = encoding.createEncoder();
          encoding.writeVarUint(enc, MESSAGE_SYNC);
          const syncType = decoding.readVarUint(decoder);
          if (syncType === syncProtocol.messageYjsSyncStep1) {
            const sv = decoding.readVarUint8Array(decoder);
            syncProtocol.writeSyncStep2(enc, this.doc, sv);
            if (ws.readyState === WebSocket.OPEN) ws.send(encoding.toUint8Array(enc));
          } else if (syncType === syncProtocol.messageYjsSyncStep2 || syncType === syncProtocol.messageYjsUpdate) {
            const update = decoding.readVarUint8Array(decoder);
            // Capture pre-update snapshot so if this remote tx is an AI batch for THIS user,
            // Ctrl+Z cleanly undoes BOTH newly created items AND repositioned sticky notes!
            const beforeBatches = new Set<string>(Array.from(this.aiBatchesMap.keys()));
            const beforeSnapshot = new Map<string, Record<string, unknown>>();
            this.objectsMap.forEach((v, k) => {
              if (v instanceof Y.Map) {
                const snap: Record<string, unknown> = {};
                v.forEach((fv, fk) => { snap[fk] = fv; });
                beforeSnapshot.set(k, snap);
              }
            });

            Y.applyUpdate(this.doc, update, 'ws-remote');

            this.aiBatchesMap.forEach((entry, jobId) => {
              if (!beforeBatches.has(jobId) && entry && entry.userId === this.user.id && !this.capturedAiOrigins.has(`stack:${jobId}`)) {
                this.capturedAiOrigins.add(`stack:${jobId}`);
                const updatedSnapshots: Array<{ id: string; fields: Record<string, unknown> }> = [];
                const updatedIds = (entry as { updatedIds?: string[] }).updatedIds || [];
                updatedIds.forEach((id) => {
                  const prev = beforeSnapshot.get(id);
                  if (prev) updatedSnapshots.push({ id, fields: prev });
                });
                this.aiUndoStack.push({
                  jobId,
                  createdIds: entry.createdIds || [],
                  updatedSnapshots,
                  kind: entry.kind,
                  engine: entry.engine,
                });
                this.onUndoStateChange(true, this.aiRedoStack.length > 0);
              }
            });
            beforeSnapshot.clear();
          }
        } else if (messageType === MESSAGE_AWARENESS) {
          const update = decoding.readVarUint8Array(decoder);
          awarenessProtocol.applyAwarenessUpdate(this.awareness, update, 'ws-remote');
        }
      };

      ws.onclose = () => {
        this.ws = null;
        if (!this.destroyed) {
          this.onStatusChange('offline');
          this.reconnectTimer = window.setTimeout(() => this.connect(), 1800);
        }
      };

      ws.onerror = () => {
        ws.close();
      };
    } catch {
      this.onStatusChange('offline');
      this.reconnectTimer = window.setTimeout(() => this.connect(), 2500);
    }
  }

  public getObjects(): BoardObject[] {
    const out: BoardObject[] = [];
    this.objectsMap.forEach((entry) => {
      if (!(entry instanceof Y.Map)) return;
      const obj: Record<string, unknown> = {};
      entry.forEach((v, k) => {
        obj[k] = v;
      });
      out.push(obj as unknown as BoardObject);
    });
    out.sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));
    return out;
  }

  private emitObjects() {
    this.onObjectsChange(this.getObjects());
  }

  private emitCursors() {
    const out: RemoteCursor[] = [];
    this.awareness.getStates().forEach((state, clientId) => {
      if (clientId === this.doc.clientID) return;
      const u = state.user as { userId?: string; name?: string; color?: string; role?: BoardRole } | undefined;
      const cursor = state.cursor as { x?: number; y?: number } | undefined;
      if (u && cursor && typeof cursor.x === 'number' && typeof cursor.y === 'number') {
        out.push({
          clientId,
          userId: u.userId || String(clientId),
          name: u.name || 'Guest',
          color: u.color || '#6366F1',
          role: u.role,
          x: cursor.x,
          y: cursor.y,
          lastActive: Date.now(),
        });
      }
    });
    this.onCursorsChange(out);
  }

  public setCursor(x: number, y: number) {
    this.awareness.setLocalStateField('cursor', { x, y });
  }

  public createObject(obj: Omit<BoardObject, 'id'> & { id?: string }): string {
    const id = obj.id || `obj_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
    this.doc.transact(() => {
      const inner = new Y.Map<unknown>();
      inner.set('id', id);
      inner.set('zIndex', obj.zIndex ?? this.objectsMap.size + 1);
      inner.set('createdBy', this.user.id);
      inner.set('updatedAt', Date.now());
      Object.entries(obj).forEach(([k, v]) => {
        if (k !== 'id' && v !== undefined) inner.set(k, v);
      });
      this.objectsMap.set(id, inner);
    }, this.localOrigin);
    return id;
  }

  public batchCreate(items: Array<Omit<BoardObject, 'id'> & { id?: string }>): string[] {
    const ids: string[] = [];
    this.doc.transact(() => {
      items.forEach((item, idx) => {
        const id = item.id || `obj_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
        const inner = new Y.Map<unknown>();
        inner.set('id', id);
        inner.set('zIndex', item.zIndex ?? this.objectsMap.size + idx + 1);
        inner.set('createdBy', this.user.id);
        inner.set('updatedAt', Date.now());
        Object.entries(item).forEach(([k, v]) => {
          if (k !== 'id' && v !== undefined) inner.set(k, v);
        });
        this.objectsMap.set(id, inner);
        ids.push(id);
      });
    }, this.localOrigin);
    return ids;
  }

  public updateObject(id: string, patch: Partial<BoardObject>) {
    const inner = this.objectsMap.get(id);
    if (!(inner instanceof Y.Map)) return;
    this.doc.transact(() => {
      Object.entries(patch).forEach(([k, v]) => {
        if (k === 'id' || v === undefined) return;
        inner.set(k, v);
      });
      inner.set('updatedAt', Date.now());
    }, this.localOrigin);
  }

  public batchMove(moves: Array<{ id: string; x: number; y: number }>) {
    this.doc.transact(() => {
      for (const m of moves) {
        const inner = this.objectsMap.get(m.id);
        if (inner instanceof Y.Map) {
          inner.set('x', m.x);
          inner.set('y', m.y);
          inner.set('updatedAt', Date.now());
        }
      }
    }, this.localOrigin);
  }

  public deleteObjects(ids: string[]) {
    if (ids.length === 0) return;
    this.doc.transact(() => {
      ids.forEach((id) => this.objectsMap.delete(id));
    }, this.localOrigin);
  }

  /**
   * Reverts an AI batch requested by this user as a single normal CRDT transaction
   * (synced live to everyone, without disturbing teammates' edits).
   */
  public undoAiBatch(jobId: string): boolean {
    const stackIdx = this.aiUndoStack.findIndex((it) => it.jobId === jobId);
    const batch = this.aiBatchesMap.get(jobId);
    if (!batch && stackIdx === -1) return false;
    if (batch && batch.userId !== this.user.id) return false;

    const stackEntry = stackIdx >= 0 ? this.aiUndoStack.splice(stackIdx, 1)[0] : null;
    const createdIds = stackEntry?.createdIds ?? batch?.createdIds ?? [];
    const redoItems: Array<{ id: string; fields: Record<string, unknown> }> = [];

    this.doc.transact(() => {
      createdIds.forEach((id) => {
        const cur = this.objectsMap.get(id);
        if (cur instanceof Y.Map) {
          const snap: Record<string, unknown> = {};
          cur.forEach((v, k) => { snap[k] = v; });
          redoItems.push({ id, fields: snap });
        }
        this.objectsMap.delete(id);
      });
      // Also restore any sticky notes that AI clustering moved inside frames
      stackEntry?.updatedSnapshots.forEach(({ id, fields }) => {
        const target = this.objectsMap.get(id);
        if (target instanceof Y.Map) {
          if (fields.x !== undefined) target.set('x', fields.x);
          if (fields.y !== undefined) target.set('y', fields.y);
          if (fields.parentFrameId === undefined) target.delete('parentFrameId');
          else target.set('parentFrameId', fields.parentFrameId);
        }
      });
      this.aiBatchesMap.delete(jobId);
    }, 'ai-undo');

    if (redoItems.length > 0) {
      this.aiRedoStack.push({
        jobId,
        items: redoItems,
        kind: stackEntry?.kind ?? batch?.kind ?? 'AI',
        engine: stackEntry?.engine ?? batch?.engine ?? 'ai',
      });
    }
    this.onUndoStateChange(
      this.undoManager.canUndo() || this.aiUndoStack.length > 0,
      this.undoManager.canRedo() || this.aiRedoStack.length > 0
    );
    return true;
  }

  public duplicateObjects(ids: string[]): string[] {
    if (ids.length === 0) return [];
    const created: string[] = [];
    this.doc.transact(() => {
      ids.forEach((id) => {
        const src = this.objectsMap.get(id);
        if (!(src instanceof Y.Map)) return;
        const newId = `obj_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
        const copy = new Y.Map<unknown>();
        src.forEach((v, k) => {
          copy.set(k, v);
        });
        copy.set('id', newId);
        copy.set('x', Number(src.get('x') ?? 0) + 28);
        copy.set('y', Number(src.get('y') ?? 0) + 28);
        copy.set('zIndex', this.objectsMap.size + 1);
        copy.set('updatedAt', Date.now());
        this.objectsMap.set(newId, copy);
        created.push(newId);
      });
    }, this.localOrigin);
    return created;
  }

  public setZOrder(ids: string[], mode: 'front' | 'back') {
    if (ids.length === 0) return;
    let minZ = Infinity;
    let maxZ = -Infinity;
    this.objectsMap.forEach((entry) => {
      if (entry instanceof Y.Map) {
        const z = Number(entry.get('zIndex') ?? 0);
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
      }
    });
    if (!Number.isFinite(minZ)) minZ = 0;
    if (!Number.isFinite(maxZ)) maxZ = 0;
    this.doc.transact(() => {
      ids.forEach((id, i) => {
        const entry = this.objectsMap.get(id);
        if (entry instanceof Y.Map) {
          entry.set('zIndex', mode === 'front' ? maxZ + 1 + i : minZ - 1 - i);
          entry.set('updatedAt', Date.now());
        }
      });
    }, this.localOrigin);
  }

  public undo() {
    if (this.undoManager.canUndo()) {
      this.undoManager.undo();
      return;
    }
    const lastAi = this.aiUndoStack[this.aiUndoStack.length - 1];
    if (lastAi) {
      this.undoAiBatch(lastAi.jobId);
    }
  }

  public redo() {
    if (this.undoManager.canRedo()) {
      this.undoManager.redo();
      return;
    }
    const nextAi = this.aiRedoStack.pop();
    if (nextAi) {
      this.doc.transact(() => {
        nextAi.items.forEach(({ id, fields }) => {
          const inner = new Y.Map<unknown>();
          Object.entries(fields).forEach(([k, v]) => {
            if (v !== undefined) inner.set(k, v);
          });
          this.objectsMap.set(id, inner);
        });
      }, 'ai-redo');
      this.aiUndoStack.push({
        jobId: nextAi.jobId,
        createdIds: nextAi.items.map((it) => it.id),
        updatedSnapshots: [],
        kind: nextAi.kind,
        engine: nextAi.engine,
      });
      this.onUndoStateChange(true, this.aiRedoStack.length > 0);
    }
  }

  public destroy() {
    this.destroyed = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.ws?.close();
    this.awareness.destroy();
    void this.idb.destroy();
    this.doc.destroy();
  }
}

