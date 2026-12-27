export interface SyncConfig {
  port: number;
  instanceId: string;
  databaseUrl: string;
  redisUrl: string;
  apiInternalUrl: string;
  jwtSecret: string;
  internalKey: string;
  flushIntervalMs: number;
  compactAfterRows: number;
  idleEvictMs: number;
  roleRecheckMs: number;
}

export function loadConfig(): SyncConfig {
  return {
    port: Number(process.env.PORT ?? 4001),
    instanceId: process.env.INSTANCE_ID ?? `sync-${process.env.PORT ?? 4001}`,
    databaseUrl: process.env.DATABASE_URL ?? '',
    redisUrl: process.env.REDIS_URL ?? '',
    apiInternalUrl: (process.env.API_INTERNAL_URL ?? 'http://localhost:8090').replace(/\/+$/, ''),
    jwtSecret: process.env.JWT_SECRET ?? 'dev-only-jwt-secret-key-please-override-in-production-32bytes!',
    internalKey: process.env.INTERNAL_KEY ?? 'dev-only-internal-service-key-override-in-prod',
    flushIntervalMs: Number(process.env.FLUSH_INTERVAL_MS ?? 50),
    compactAfterRows: Number(process.env.COMPACT_AFTER_ROWS ?? 50),
    idleEvictMs: Number(process.env.IDLE_EVICT_MS ?? 30_000),
    roleRecheckMs: Number(process.env.ROLE_RECHECK_MS ?? 30_000),
  };
}

