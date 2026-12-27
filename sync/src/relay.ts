import { Redis } from 'ioredis';

export type RelayPayload =
  | { type: 'update'; payload: string }
  | { type: 'awareness'; payload: string }
  | { type: 'sync-request'; stateVector: string }
  | { type: 'comments-changed' };

export type RelayMessage = RelayPayload & { origin: string };

export class RedisRelay {
  private pub: Redis | null = null;
  private sub: Redis | null = null;
  private handlers = new Map<string, (msg: RelayMessage) => void>();
  private connected = false;
  private onReconnect?: () => void;

  constructor(
    private readonly redisUrl: string,
    private readonly instanceId: string,
    onReconnect?: () => void
  ) {
    this.onReconnect = onReconnect;
  }

  isEnabled(): boolean {
    return Boolean(this.redisUrl);
  }

  isConnected(): boolean {
    return this.connected;
  }

  async connect(): Promise<void> {
    if (!this.redisUrl) return;
    this.pub = new Redis(this.redisUrl, { maxRetriesPerRequest: null, enableReadyCheck: true });
    this.sub = new Redis(this.redisUrl, { maxRetriesPerRequest: null, enableReadyCheck: true });

    const markReady = () => {
      const wasDown = !this.connected;
      this.connected = true;
      if (wasDown && this.handlers.size > 0) {
        this.onReconnect?.();
      }
    };

    this.pub.on('ready', markReady);
    this.pub.on('error', () => { this.connected = false; });
    this.sub.on('error', () => { this.connected = false; });

    this.sub.on('message', (channel, raw) => {
      const boardId = channel.replace('mirro:board:', '');
      const handler = this.handlers.get(boardId);
      if (!handler) return;
      try {
        const msg = JSON.parse(raw) as RelayMessage;
        if (msg.origin === this.instanceId) return;
        handler(msg);
      } catch {
        // Ignore malformed relay packets
      }
    });

    await Promise.all([
      new Promise<void>((resolve) => this.pub?.once('ready', resolve)),
      new Promise<void>((resolve) => this.sub?.once('ready', resolve)),
    ]);
    this.connected = true;
  }

  async subscribeBoard(boardId: string, handler: (msg: RelayMessage) => void): Promise<void> {
    this.handlers.set(boardId, handler);
    if (this.sub) {
      await this.sub.subscribe(`mirro:board:${boardId}`);
    }
  }

  async unsubscribeBoard(boardId: string): Promise<void> {
    this.handlers.delete(boardId);
    if (this.sub) {
      await this.sub.unsubscribe(`mirro:board:${boardId}`);
    }
  }

  async publish(boardId: string, msg: RelayPayload): Promise<void> {
    if (!this.pub || !this.connected) return;
    try {
      const packet = { ...msg, origin: this.instanceId };
      await this.pub.publish(`mirro:board:${boardId}`, JSON.stringify(packet));
    } catch {
      // Redis is relay-only; persistence already guarantees durability
    }
  }

  async close(): Promise<void> {
    await Promise.all([
      this.pub?.quit().catch(() => {}),
      this.sub?.quit().catch(() => {}),
    ]);
    this.connected = false;
  }
}
