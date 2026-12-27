import http from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { WebSocketServer } from 'ws';
import { SyncConfig } from './config.js';
import { lookupBoardRole, verifyJwt } from './auth.js';
import { SyncHub } from './hub.js';
import { AiOp } from './model.js';

function keysMatch(expected: string, actual: string | undefined): boolean {
  if (!expected || !actual) return false;
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(actual, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

async function readJson(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const text = Buffer.concat(chunks).toString('utf8');
  return text ? (JSON.parse(text) as Record<string, unknown>) : {};
}

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  const data = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(data);
}

export function createSyncServer(config: SyncConfig, hub: SyncHub) {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
    const method = req.method ?? 'GET';
    const path = url.pathname;

    if (path === '/health' && method === 'GET') {
      return sendJson(res, 200, { status: 'UP', ...hub.stats() });
    }

    if (!path.startsWith('/internal/')) {
      return sendJson(res, 404, { error: 'Not found' });
    }

    const headerKey = Array.isArray(req.headers['x-internal-key'])
      ? req.headers['x-internal-key'][0]
      : req.headers['x-internal-key'];
    if (!keysMatch(config.internalKey, headerKey)) {
      return sendJson(res, 403, { error: 'Forbidden' });
    }

    try {
      if (path === '/internal/health' && method === 'GET') {
        return sendJson(res, 200, { status: 'UP', ...hub.stats() });
      }

      const objMatch = path.match(/^\/internal\/boards\/([^/]+)\/objects$/);
      if (objMatch) {
        const boardId = decodeURIComponent(objMatch[1]);
        if (method === 'GET') {
          const objects = await hub.getObjects(boardId);
          return sendJson(res, 200, { objects });
        }
        if (method === 'POST') {
          const body = await readJson(req);
          const id = await hub.createObj(boardId, body);
          return sendJson(res, 201, { id });
        }
      }

      const objItemMatch = path.match(/^\/internal\/boards\/([^/]+)\/objects\/([^/]+)$/);
      if (objItemMatch) {
        const boardId = decodeURIComponent(objItemMatch[1]);
        const objectId = decodeURIComponent(objItemMatch[2]);
        if (method === 'PATCH') {
          const body = await readJson(req);
          const updated = await hub.patchObj(boardId, objectId, body);
          return updated ? sendJson(res, 200, updated) : sendJson(res, 404, { error: 'Object not found' });
        }
        if (method === 'DELETE') {
          const ok = await hub.deleteObj(boardId, objectId);
          return ok ? sendJson(res, 204, {}) : sendJson(res, 404, { error: 'Object not found' });
        }
      }

      const aiMatch = path.match(/^\/internal\/boards\/([^/]+)\/apply-ai-plan$/);
      if (aiMatch && method === 'POST') {
        const boardId = decodeURIComponent(aiMatch[1]);
        const body = await readJson(req);
        const resData = await hub.applyAi(boardId, {
          jobId: String(body.jobId),
          userId: String(body.userId),
          kind: String(body.kind),
          engine: String(body.engine ?? 'offline'),
          ops: Array.isArray(body.ops) ? (body.ops as AiOp[]) : [],
        });
        return sendJson(res, 200, resData);
      }

      const commentsMatch = path.match(/^\/internal\/boards\/([^/]+)\/comments-changed$/);
      if (commentsMatch && method === 'POST') {
        await hub.notifyCommentsChanged(decodeURIComponent(commentsMatch[1]));
        return sendJson(res, 200, { ok: true });
      }

      const compactMatch = path.match(/^\/internal\/boards\/([^/]+)\/compact$/);
      if (compactMatch && method === 'POST') {
        const result = await hub.compact(decodeURIComponent(compactMatch[1]));
        return sendJson(res, 200, result);
      }

      const verMatch = path.match(/^\/internal\/boards\/([^/]+)\/versions$/);
      if (verMatch && method === 'POST') {
        const boardId = decodeURIComponent(verMatch[1]);
        const body = await readJson(req);
        const snap = await hub.saveVersion(
          boardId,
          String(body.label ?? 'Manual checkpoint'),
          body.userId ? String(body.userId) : null
        );
        return sendJson(res, 201, snap);
      }

      const prevMatch = path.match(/^\/internal\/boards\/([^/]+)\/versions\/([^/]+)\/preview$/);
      if (prevMatch && method === 'GET') {
        const preview = await hub.previewVersion(
          decodeURIComponent(prevMatch[1]),
          decodeURIComponent(prevMatch[2])
        );
        return preview ? sendJson(res, 200, preview) : sendJson(res, 404, { error: 'Snapshot not found' });
      }

      const restMatch = path.match(/^\/internal\/boards\/([^/]+)\/versions\/([^/]+)\/restore$/);
      if (restMatch && method === 'POST') {
        const body = await readJson(req);
        const result = await hub.restoreVersion(
          decodeURIComponent(restMatch[1]),
          decodeURIComponent(restMatch[2]),
          String(body.userId ?? '')
        );
        return result ? sendJson(res, 200, result) : sendJson(res, 404, { error: 'Snapshot not found' });
      }

      return sendJson(res, 404, { error: 'Unknown internal route' });
    } catch (err) {
      console.error('[sync] internal error', err);
      return sendJson(res, 500, { error: 'Internal sync error' });
    }
  });

  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', async (req, socket, head) => {
    try {
      const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
      const match = url.pathname.match(/^\/ws\/([^/]+)$/);
      if (!match) {
        socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
        socket.destroy();
        return;
      }
      const boardId = decodeURIComponent(match[1]);
      const token = url.searchParams.get('token') ?? '';
      const user = verifyJwt(token, config.jwtSecret);
      if (!user) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }
      const access = await lookupBoardRole(config, boardId, user.userId);
      if (!access.allowed) {
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
        return;
      }
      wss.handleUpgrade(req, socket, head, (ws) => {
        void hub.attachClient(boardId, ws, user.userId, access.role);
      });
    } catch {
      socket.destroy();
    }
  });

  return server;
}

