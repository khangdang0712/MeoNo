import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { WebSocketServer, type WebSocket } from 'ws';
import { Hub } from './hub';
import { DEFAULT_OPTIONS, type ServerOptions } from './options';
import { createFileStorage } from './persistence';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
};

export interface RunningServer {
  port: number;
  hub: Hub;
  close(): Promise<void>;
}

export async function startServer(partial: Partial<ServerOptions> = {}): Promise<RunningServer> {
  const opts: ServerOptions = { ...DEFAULT_OPTIONS, ...partial };
  const hub = new Hub(opts, Date.now, opts.dataDir ? createFileStorage(opts.dataDir) : null);
  const staticRoot = opts.staticDir ? resolve(opts.staticDir) : null;

  const http = createServer((req, res) => serveHttp(req, res, staticRoot, hub));
  const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: 16 * 1024 });
  // ws chuyển lỗi của HTTP server sang đây; lỗi khởi động được xử lý ở listen() bên dưới
  wss.on('error', () => {});
  const alive = new WeakMap<WebSocket, boolean>();

  wss.on('connection', (ws) => {
    alive.set(ws, true);
    ws.on('pong', () => alive.set(ws, true));
    const handler = hub.attach({
      send: (data) => ws.readyState === ws.OPEN && ws.send(data),
      close: (code, reason) => ws.close(code, reason),
    });
    ws.on('message', (data, isBinary) => {
      if (isBinary) return;
      handler.message(data.toString());
    });
    ws.on('close', () => handler.close());
    ws.on('error', () => ws.terminate());
  });

  // Heartbeat: phát hiện kết nối chết (mất mạng không báo) để đánh dấu mất kết nối
  const hb = setInterval(() => {
    for (const ws of wss.clients) {
      if (!alive.get(ws)) {
        ws.terminate();
        continue;
      }
      alive.set(ws, false);
      ws.ping();
    }
  }, opts.heartbeatMs);

  await new Promise<void>((ok, fail) => {
    const onError = (e: Error) => {
      clearInterval(hb);
      hub.shutdown();
      fail(e);
    };
    http.once('error', onError);
    http.listen(opts.port, opts.host, () => {
      http.off('error', onError);
      ok();
    });
  });
  const addr = http.address();
  const port = typeof addr === 'object' && addr ? addr.port : opts.port;

  return {
    port,
    hub,
    close: () =>
      new Promise<void>((ok) => {
        clearInterval(hb);
        hub.shutdown();
        for (const ws of wss.clients) ws.terminate();
        wss.close();
        http.close(() => ok());
        http.closeAllConnections?.();
      }),
  };
}

function serveHttp(req: IncomingMessage, res: ServerResponse, root: string | null, hub: Hub) {
  const url = new URL(req.url ?? '/', 'http://x');
  if (url.pathname === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, rooms: hub.rooms.size }));
    return;
  }
  if (!root || (req.method !== 'GET' && req.method !== 'HEAD')) {
    res.writeHead(404).end('Not found');
    return;
  }
  // Chặn path traversal
  let file = normalize(join(root, decodeURIComponent(url.pathname)));
  if (!file.startsWith(root)) {
    res.writeHead(403).end();
    return;
  }
  if (!existsSync(file) || statSync(file).isDirectory()) file = join(root, 'index.html'); // SPA fallback
  if (!existsSync(file)) {
    res.writeHead(404).end('Chưa build client: chạy "npm run build"');
    return;
  }
  const type = MIME[extname(file)] ?? 'application/octet-stream';
  const cache = file.includes(`${join(root, 'assets')}`) ? 'public, max-age=31536000, immutable' : 'no-cache';
  res.writeHead(200, { 'content-type': type, 'cache-control': cache });
  res.end(req.method === 'HEAD' ? undefined : readFileSync(file));
}
