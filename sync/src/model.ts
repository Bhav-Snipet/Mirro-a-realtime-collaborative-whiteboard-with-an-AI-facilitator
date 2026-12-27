import { randomUUID } from 'node:crypto';
import * as Y from 'yjs';

export type BoardObjectType = 'sticky' | 'rect' | 'ellipse' | 'text' | 'connector' | 'frame' | 'pen';

export interface BoardObject {
  id: string;
  type: BoardObjectType;
  x: number;
  y: number;
  w: number;
  h: number;
  text?: string;
  color?: string;
  strokeColor?: string;
  strokeWidth?: number;
  fontSize?: number;
  opacity?: number;
  zIndex?: number;
  fromId?: string;
  toId?: string;
  fromAnchor?: string;
  toAnchor?: string;
  arrowStyle?: string;
  parentFrameId?: string;
  points?: number[][];
  createdBy?: string;
  updatedAt?: number;
  [key: string]: unknown;
}

export interface AiBatchEntry {
  jobId: string;
  userId: string;
  kind: string;
  engine: string;
  createdIds: string[];
  updatedIds: string[];
  ts: number;
}

export interface AiOp {
  op: 'create' | 'update' | 'delete';
  id?: string;
  fields?: Record<string, unknown>;
}

export interface SnapshotDiff {
  add: BoardObject[];
  update: Array<{ id: string; fields: Record<string, unknown> }>;
  remove: string[];
}

export const OBJECTS_MAP = 'objects';
export const AI_BATCHES_MAP = 'aiBatches';
export const META_MAP = 'meta';

export function getObjectsMap(doc: Y.Doc): Y.Map<Y.Map<unknown>> {
  return doc.getMap<Y.Map<unknown>>(OBJECTS_MAP);
}

export function getAiBatchesMap(doc: Y.Doc): Y.Map<AiBatchEntry> {
  return doc.getMap<AiBatchEntry>(AI_BATCHES_MAP);
}

export function getMetaMap(doc: Y.Doc): Y.Map<unknown> {
  return doc.getMap<unknown>(META_MAP);
}

export function readObject(entry: Y.Map<unknown>): BoardObject {
  const obj: Record<string, unknown> = {};
  entry.forEach((value, key) => {
    obj[key] = value;
  });
  return obj as BoardObject;
}

export function listObjects(doc: Y.Doc): BoardObject[] {
  const map = getObjectsMap(doc);
  const items: BoardObject[] = [];
  map.forEach((entry) => {
    if (entry instanceof Y.Map) {
      items.push(readObject(entry));
    }
  });
  items.sort((a, b) => (Number(a.zIndex ?? 0) - Number(b.zIndex ?? 0)));
  return items;
}

export function getObjectCount(doc: Y.Doc): number {
  return getObjectsMap(doc).size;
}

export function createObject(
  doc: Y.Doc,
  input: Record<string, unknown>,
  origin = 'rest'
): string {
  const id = typeof input.id === 'string' && input.id.trim() ? input.id.trim() : `obj_${randomUUID().replace(/-/g, '').slice(0, 12)}`;
  const objects = getObjectsMap(doc);

  doc.transact(() => {
    const inner = new Y.Map<unknown>();
    const defaults: Record<string, unknown> = {
      id,
      type: input.type ?? 'sticky',
      x: Number(input.x ?? 0),
      y: Number(input.y ?? 0),
      w: Number(input.w ?? (input.type === 'sticky' ? 200 : 180)),
      h: Number(input.h ?? (input.type === 'sticky' ? 160 : 100)),
      text: typeof input.text === 'string' ? input.text : '',
      color: typeof input.color === 'string' ? input.color : defaultColor(String(input.type ?? 'sticky')),
      zIndex: typeof input.zIndex === 'number' ? input.zIndex : objects.size + 1,
      updatedAt: Date.now(),
    };
    for (const [k, v] of Object.entries(defaults)) {
      inner.set(k, v);
    }
    for (const [k, v] of Object.entries(input)) {
      if (k === 'id' || v === undefined) continue;
      inner.set(k, v);
    }
    objects.set(id, inner);
  }, origin);

  return id;
}

export function patchObject(
  doc: Y.Doc,
  objectId: string,
  patch: Record<string, unknown>,
  origin = 'rest'
): BoardObject | null {
  const objects = getObjectsMap(doc);
  const existing = objects.get(objectId);
  if (!(existing instanceof Y.Map)) return null;

  doc.transact(() => {
    for (const [k, v] of Object.entries(patch)) {
      if (k === 'id' || v === undefined) continue;
      if (v === null) {
        existing.delete(k);
      } else {
        existing.set(k, v);
      }
    }
    existing.set('updatedAt', Date.now());
  }, origin);

  return readObject(existing);
}

export function deleteObject(doc: Y.Doc, objectId: string, origin = 'rest'): boolean {
  const objects = getObjectsMap(doc);
  if (!objects.has(objectId)) return false;
  doc.transact(() => {
    objects.delete(objectId);
  }, origin);
  return true;
}

export function bumpCommentsRevision(doc: Y.Doc, origin = 'api'): number {
  const meta = getMetaMap(doc);
  let next = 1;
  doc.transact(() => {
    const cur = Number(meta.get('commentsRev') ?? 0);
    next = cur + 1;
    meta.set('commentsRev', next);
  }, origin);
  return next;
}

export function applyAiPlan(
  doc: Y.Doc,
  plan: {
    jobId: string;
    userId: string;
    kind: string;
    engine: string;
    ops: AiOp[];
  }
): { applied: boolean; createdIds: string[]; updatedIds: string[] } {
  const batches = getAiBatchesMap(doc);
  if (batches.has(plan.jobId)) {
    return { applied: false, createdIds: [], updatedIds: [] };
  }

  const objects = getObjectsMap(doc);
  const createdIds: string[] = [];
  const updatedIds: string[] = [];

  doc.transact(() => {
    for (const item of plan.ops) {
      if (item.op === 'create' && item.fields) {
        const id = typeof item.id === 'string' && item.id.trim()
          ? item.id.trim()
          : `ai_${randomUUID().replace(/-/g, '').slice(0, 10)}`;
        const inner = new Y.Map<unknown>();
        inner.set('id', id);
        inner.set('type', item.fields.type ?? 'rect');
        inner.set('x', Number(item.fields.x ?? 0));
        inner.set('y', Number(item.fields.y ?? 0));
        inner.set('w', Number(item.fields.w ?? 180));
        inner.set('h', Number(item.fields.h ?? 90));
        inner.set('text', typeof item.fields.text === 'string' ? item.fields.text : '');
        inner.set('zIndex', typeof item.fields.zIndex === 'number' ? item.fields.zIndex : objects.size + 1);
        inner.set('aiBatchId', plan.jobId);
        inner.set('updatedAt', Date.now());
        for (const [k, v] of Object.entries(item.fields)) {
          if (k === 'id' || v === undefined) continue;
          inner.set(k, v);
        }
        objects.set(id, inner);
        createdIds.push(id);
      } else if (item.op === 'update' && item.id && item.fields) {
        const target = objects.get(item.id);
        if (target instanceof Y.Map) {
          for (const [k, v] of Object.entries(item.fields)) {
            if (k === 'id' || v === undefined) continue;
            target.set(k, v);
          }
          target.set('updatedAt', Date.now());
          updatedIds.push(item.id);
        }
      } else if (item.op === 'delete' && item.id) {
        objects.delete(item.id);
      }
    }

    batches.set(plan.jobId, {
      jobId: plan.jobId,
      userId: plan.userId,
      kind: plan.kind,
      engine: plan.engine,
      createdIds,
      updatedIds,
      ts: Date.now(),
    });
  }, `ai:${plan.userId}:${plan.jobId}`);

  return { applied: true, createdIds, updatedIds };
}

export function computeSnapshotDiff(currentDoc: Y.Doc, targetState: Uint8Array): SnapshotDiff {
  const targetDoc = new Y.Doc();
  Y.applyUpdate(targetDoc, targetState);

  const curMap = getObjectsMap(currentDoc);
  const tgtMap = getObjectsMap(targetDoc);

  const add: BoardObject[] = [];
  const update: Array<{ id: string; fields: Record<string, unknown> }> = [];
  const remove: string[] = [];

  tgtMap.forEach((tgtEntry, id) => {
    if (!(tgtEntry instanceof Y.Map)) return;
    const tgtObj = readObject(tgtEntry);
    const curEntry = curMap.get(id);
    if (!(curEntry instanceof Y.Map)) {
      add.push(tgtObj);
      return;
    }
    const curObj = readObject(curEntry);
    const changed: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(tgtObj)) {
      if (k === 'updatedAt') continue;
      if (JSON.stringify(curObj[k]) !== JSON.stringify(v)) {
        changed[k] = v;
      }
    }
    if (Object.keys(changed).length > 0) {
      update.push({ id, fields: changed });
    }
  });

  curMap.forEach((_v, id) => {
    if (!tgtMap.has(id)) {
      remove.push(id);
    }
  });

  targetDoc.destroy();
  return { add, update, remove };
}

/**
 * Restores a snapshot as a NEW forward CRDT transaction (never rewinds history,
 * because peers that already observed later edits would merge them right back in).
 */
export function applyRestoreDiff(doc: Y.Doc, diff: SnapshotDiff, userId: string): void {
  const objects = getObjectsMap(doc);
  doc.transact(() => {
    for (const id of diff.remove) {
      objects.delete(id);
    }
    for (const obj of diff.add) {
      const inner = new Y.Map<unknown>();
      for (const [k, v] of Object.entries(obj)) {
        if (v !== undefined) inner.set(k, v);
      }
      inner.set('updatedAt', Date.now());
      objects.set(obj.id, inner);
    }
    for (const upd of diff.update) {
      const entry = objects.get(upd.id);
      if (entry instanceof Y.Map) {
        for (const [k, v] of Object.entries(upd.fields)) {
          if (v !== undefined) entry.set(k, v);
        }
        entry.set('updatedAt', Date.now());
      }
    }
  }, `restore:${userId}`);
}

function defaultColor(type: string): string {
  switch (type) {
    case 'sticky': return '#FEF08A';
    case 'frame': return 'rgba(99,102,241,0.08)';
    case 'text': return 'transparent';
    case 'connector': return '#94A3B8';
    default: return '#1E293B';
  }
}

