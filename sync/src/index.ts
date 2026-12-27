import { loadConfig } from './config.js';
import { SyncHub } from './hub.js';
import { MemoryPersistence, PostgresPersistence } from './persistence.js';
import { RedisRelay } from './relay.js';
import { createSyncServer } from './server.js';

async function main() {
  const config = loadConfig();
  const store = config.databaseUrl
    ? new PostgresPersistence(config.databaseUrl)
    : new MemoryPersistence();

  let hubRef: SyncHub | null = null;
  const relay = new RedisRelay(config.redisUrl, config.instanceId, () => {
    void hubRef?.resyncAllRoomsOverRelay();
  });

  if (relay.isEnabled()) {
    try {
      await relay.connect();
      console.log(`[sync:${config.instanceId}] Redis relay connected`);
    } catch (err) {
      console.warn(`[sync:${config.instanceId}] Redis unavailable, continuing single-node:`, err);
    }
  } else {
    console.log(`[sync:${config.instanceId}] Running standalone (REDIS_URL not set)`);
  }

  const hub = new SyncHub(config, store, relay);
  hubRef = hub;
  const server = createSyncServer(config, hub);

  server.listen(config.port, () => {
    console.log(`[sync:${config.instanceId}] Listening on :${config.port} (persistence: ${config.databaseUrl ? 'postgres' : 'memory'})`);
  });

  const stop = async () => {
    server.close();
    await hub.shutdown();
    await relay.close();
    await store.close();
    process.exit(0);
  };
  process.on('SIGINT', () => void stop());
  process.on('SIGTERM', () => void stop());
}

void main();

