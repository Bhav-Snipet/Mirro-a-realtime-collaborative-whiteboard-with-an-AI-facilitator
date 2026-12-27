import { randomUUID } from 'node:crypto';
import pg from 'pg';
import * as Y from 'yjs';

const { Pool } = pg;

export interface LoadedBoardState {
  snapshotBytes: Uint8Array | null;
  lastUpdateId: number;
  updates: Uint8Array[];
}

export interface SnapshotRecord {
  id: string;
  boardId: string;
  kind: 'compaction' | 'version';
  label: string | null;
  stateBytes: Uint8Array;
  objectCount: number;
  createdAt: Date;
}

export interface PersistenceStore {
  loadBoardState(boardId: string): Promise<LoadedBoardState>;
  appendUpdate(boardId: string, bytes: Uint8Array): Promise<number>;
  compactBoard(boardId: string): Promise<{ compactedRows: number; snapshotBytes: number }>;
  countPendingUpdates(boardId: string): Promise<number>;
  saveVersionSnapshot(boardId: string, label: string, userId: string | null, stateBytes: Uint8Array, objectCount: number): Promise<SnapshotRecord>;
  getVersionSnapshot(boardId: string, snapshotId: string): Promise<SnapshotRecord | null>;
  claimAiJob(jobId: string, boardId: string, instanceId: string): Promise<boolean>;
  close(): Promise<void>;
}

export class PostgresPersistence implements PersistenceStore {
  private readonly pool: pg.Pool;

  constructor(databaseUrl: string) {
    this.pool = new Pool({ connectionString: databaseUrl, max: 12 });
  }

  async loadBoardState(boardId: string): Promise<LoadedBoardState> {
    const snapRes = await this.pool.query(
      `SELECT state_bytes, last_update_id
       FROM yjs_snapshots
       WHERE board_id = $1 AND kind = 'compaction'
       ORDER BY created_at DESC, last_update_id DESC
       LIMIT 1`,
      [boardId]
    );
    const snapshotBytes: Uint8Array | null = snapRes.rows[0]?.state_bytes
      ? new Uint8Array(snapRes.rows[0].state_bytes)
      : null;
    const lastUpdateId = Number(snapRes.rows[0]?.last_update_id ?? 0);

    const updRes = await this.pool.query(
      `SELECT update_bytes FROM yjs_updates
       WHERE board_id = $1 AND id > $2
       ORDER BY id ASC`,
      [boardId, lastUpdateId]
    );
    return {
      snapshotBytes,
      lastUpdateId,
      updates: updRes.rows.map((r) => new Uint8Array(r.update_bytes)),
    };
  }

  async appendUpdate(boardId: string, bytes: Uint8Array): Promise<number> {
    const res = await this.pool.query(
      `INSERT INTO yjs_updates (board_id, update_bytes) VALUES ($1, $2) RETURNING id`,
      [boardId, Buffer.from(bytes)]
    );
    return Number(res.rows[0].id);
  }

  async countPendingUpdates(boardId: string): Promise<number> {
    const res = await this.pool.query(
      `SELECT COUNT(*)::int AS cnt FROM yjs_updates WHERE board_id = $1`,
      [boardId]
    );
    return Number(res.rows[0]?.cnt ?? 0);
  }

  /**
   * Computes compaction strictly from PostgreSQL rows under an advisory transaction lock.
   * Never compacts from one server's potentially stale in-memory Y.Doc, guaranteeing
   * that writes from peer sync instances are never lost.
   */
  async compactBoard(boardId: string): Promise<{ compactedRows: number; snapshotBytes: number }> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [boardId]);

      const snapRes = await client.query(
        `SELECT state_bytes, last_update_id FROM yjs_snapshots
         WHERE board_id = $1 AND kind = 'compaction'
         ORDER BY created_at DESC, last_update_id DESC
         LIMIT 1`,
        [boardId]
      );
      const updRes = await client.query(
        `SELECT id, update_bytes FROM yjs_updates
         WHERE board_id = $1
         ORDER BY id ASC`,
        [boardId]
      );

      if (updRes.rows.length === 0) {
        await client.query('COMMIT');
        const size = snapRes.rows[0]?.state_bytes ? (snapRes.rows[0].state_bytes as Buffer).length : 0;
        return { compactedRows: 0, snapshotBytes: size };
      }

      const pieces: Uint8Array[] = [];
      if (snapRes.rows[0]?.state_bytes) {
        pieces.push(new Uint8Array(snapRes.rows[0].state_bytes));
      }
      const rowIds: number[] = [];
      let maxId = Number(snapRes.rows[0]?.last_update_id ?? 0);
      for (const row of updRes.rows) {
        const rid = Number(row.id);
        rowIds.push(rid);
        if (rid > maxId) maxId = rid;
        pieces.push(new Uint8Array(row.update_bytes));
      }

      const merged = Y.mergeUpdates(pieces);
      const tmp = new Y.Doc();
      Y.applyUpdate(tmp, merged);
      const objectCount = tmp.getMap('objects').size;
      tmp.destroy();

      await client.query(
        `INSERT INTO yjs_snapshots (id, board_id, kind, label, state_bytes, last_update_id, object_count)
         VALUES ($1, $2, 'compaction', 'Compaction checkpoint', $3, $4, $5)`,
        [randomUUID(), boardId, Buffer.from(merged), maxId, objectCount]
      );
      await client.query(
        `DELETE FROM yjs_updates WHERE board_id = $1 AND id = ANY($2::bigint[])`,
        [boardId, rowIds]
      );

      await client.query('COMMIT');
      return { compactedRows: rowIds.length, snapshotBytes: merged.byteLength };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async saveVersionSnapshot(
    boardId: string,
    label: string,
    userId: string | null,
    stateBytes: Uint8Array,
    objectCount: number
  ): Promise<SnapshotRecord> {
    const id = randomUUID();
    const res = await this.pool.query(
      `INSERT INTO yjs_snapshots (id, board_id, kind, label, state_bytes, last_update_id, object_count, created_by)
       VALUES ($1, $2, 'version', $3, $4, 0, $5, $6)
       RETURNING id, board_id, kind, label, state_bytes, object_count, created_at`,
      [id, boardId, label, Buffer.from(stateBytes), objectCount, userId]
    );
    const row = res.rows[0];
    return {
      id: row.id,
      boardId: row.board_id,
      kind: row.kind,
      label: row.label,
      stateBytes: new Uint8Array(row.state_bytes),
      objectCount: Number(row.object_count),
      createdAt: new Date(row.created_at),
    };
  }

  async getVersionSnapshot(boardId: string, snapshotId: string): Promise<SnapshotRecord | null> {
    const res = await this.pool.query(
      `SELECT id, board_id, kind, label, state_bytes, object_count, created_at
       FROM yjs_snapshots
       WHERE id = $1 AND board_id = $2 AND kind = 'version'`,
      [snapshotId, boardId]
    );
    if (!res.rows[0]) return null;
    const row = res.rows[0];
    return {
      id: row.id,
      boardId: row.board_id,
      kind: row.kind,
      label: row.label,
      stateBytes: new Uint8Array(row.state_bytes),
      objectCount: Number(row.object_count),
      createdAt: new Date(row.created_at),
    };
  }

  /**
   * Exact-once database lock preventing two sync instances from applying the same
   * AI job plan within millisecond relay delay.
   */
  async claimAiJob(jobId: string, boardId: string, instanceId: string): Promise<boolean> {
    const res = await this.pool.query(
      `INSERT INTO ai_applied_jobs (job_id, board_id, applied_by_instance)
       VALUES ($1, $2, $3)
       ON CONFLICT (job_id) DO NOTHING
       RETURNING job_id`,
      [jobId, boardId, instanceId]
    );
    return res.rowCount !== null && res.rowCount > 0;
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

export class MemoryPersistence implements PersistenceStore {
  private updates = new Map<string, Array<{ id: number; bytes: Uint8Array }>>();
  private compactions = new Map<string, { bytes: Uint8Array; lastUpdateId: number }>();
  private versions = new Map<string, SnapshotRecord>();
  private appliedJobs = new Set<string>();
  private seq = 1;

  async loadBoardState(boardId: string): Promise<LoadedBoardState> {
    const snap = this.compactions.get(boardId) ?? null;
    const rows = (this.updates.get(boardId) ?? []).filter((r) => r.id > (snap?.lastUpdateId ?? 0));
    return {
      snapshotBytes: snap?.bytes ?? null,
      lastUpdateId: snap?.lastUpdateId ?? 0,
      updates: rows.map((r) => r.bytes),
    };
  }

  async appendUpdate(boardId: string, bytes: Uint8Array): Promise<number> {
    const id = this.seq++;
    const arr = this.updates.get(boardId) ?? [];
    arr.push({ id, bytes });
    this.updates.set(boardId, arr);
    return id;
  }

  async countPendingUpdates(boardId: string): Promise<number> {
    return (this.updates.get(boardId) ?? []).length;
  }

  async compactBoard(boardId: string): Promise<{ compactedRows: number; snapshotBytes: number }> {
    const rows = this.updates.get(boardId) ?? [];
    if (rows.length === 0) {
      return { compactedRows: 0, snapshotBytes: this.compactions.get(boardId)?.bytes.byteLength ?? 0 };
    }
    const prev = this.compactions.get(boardId);
    const merged = Y.mergeUpdates([...(prev ? [prev.bytes] : []), ...rows.map((r) => r.bytes)]);
    const lastId = rows[rows.length - 1].id;
    this.compactions.set(boardId, { bytes: merged, lastUpdateId: lastId });
    this.updates.set(boardId, []);
    return { compactedRows: rows.length, snapshotBytes: merged.byteLength };
  }

  async saveVersionSnapshot(
    boardId: string,
    label: string,
    userId: string | null,
    stateBytes: Uint8Array,
    objectCount: number
  ): Promise<SnapshotRecord> {
    const rec: SnapshotRecord = {
      id: randomUUID(),
      boardId,
      kind: 'version',
      label,
      stateBytes,
      objectCount,
      createdAt: new Date(),
    };
    this.versions.set(rec.id, rec);
    return rec;
  }

  async getVersionSnapshot(boardId: string, snapshotId: string): Promise<SnapshotRecord | null> {
    const rec = this.versions.get(snapshotId);
    return rec && rec.boardId === boardId ? rec : null;
  }

  async claimAiJob(jobId: string): Promise<boolean> {
    if (this.appliedJobs.has(jobId)) return false;
    this.appliedJobs.add(jobId);
    return true;
  }

  async close(): Promise<void> {}
}

