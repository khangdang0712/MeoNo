import { DurableObject } from 'cloudflare:workers';
import { Hub, type HubStorage, type SavedState } from '@meo-no/server/hub';
import { DEFAULT_OPTIONS } from '@meo-no/server/options';

/** Tên instance cố định cho Hub quản lý phòng/ghép trận nhanh. */
const HUB_INSTANCE_NAME = 'main';
/** Khóa lưu toàn bộ snapshot Hub trong bảng SQLite của Durable Object. */
const STATE_KEY = 'hub_state';
/** Giới hạn kích thước mỗi tin nhắn WebSocket (khớp với server Node). */
const MAX_MESSAGE_BYTES = 16 * 1024;
/** Mã đóng WebSocket theo RFC 6455 khi tin nhắn vượt quá giới hạn. */
const WS_CLOSE_TOO_BIG = 1009;

interface WsAttachment {
  token: string;
  playerId: string;
}

type HubHandler = ReturnType<Hub['attach']>;

/**
 * Durable Object chạy lại toàn bộ logic Hub/Room dùng chung của @meo-no/server.
 * Dùng WebSocket Hibernation để tiết kiệm chi phí khi phòng chờ rảnh, đồng thời lưu trạng thái vào SQLite.
 */
export class GameHub extends DurableObject<Env> {
  private hub!: Hub;
  private handlers = new Map<WebSocket, HubHandler>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS kv (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        )
      `);
      this.hub = new Hub(DEFAULT_OPTIONS, Date.now, this.createStorage());
      // Nối lại các WebSocket còn mở nếu Durable Object vừa tỉnh dậy từ hibernation
      for (const ws of this.ctx.getWebSockets()) {
        const att = ws.deserializeAttachment() as WsAttachment | null;
        this.bindSocket(ws, att?.token);
      }
    });
  }

  /** Endpoint kiểm tra tình trạng server (gọi qua RPC từ Worker). */
  health(): { ok: true; rooms: number; connections: number } {
    return { ok: true, rooms: this.hub.rooms.size, connections: this.ctx.getWebSockets().length };
  }

  override fetch(request: Request): Response {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Yêu cầu nâng cấp WebSocket', { status: 426 });
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    this.bindSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }

  override webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): void {
    if (typeof message !== 'string') return;
    if (message.length > MAX_MESSAGE_BYTES) {
      this.safeClose(ws, WS_CLOSE_TOO_BIG, 'too big');
      return;
    }
    const handler = this.handlers.get(ws) ?? this.bindSocket(ws);
    handler.message(message);
  }

  override webSocketClose(ws: WebSocket): void {
    this.detachSocket(ws);
  }

  override webSocketError(ws: WebSocket): void {
    this.detachSocket(ws);
  }

  private bindSocket(ws: WebSocket, initialToken?: string): HubHandler {
    const handler = this.hub.attach(
      {
        send: (data) => {
          try {
            if (ws.readyState === WebSocket.OPEN) ws.send(data);
          } catch {
            // Kết nối đã đứt, dọn ở webSocketClose/webSocketError
          }
        },
        close: (code, reason) => this.safeClose(ws, code, reason),
      },
      {
        initialToken,
        onHello: (session) => {
          try {
            ws.serializeAttachment(session satisfies WsAttachment);
          } catch {
            /* bỏ qua nếu socket vừa đóng */
          }
        },
      },
    );
    this.handlers.set(ws, handler);
    return handler;
  }

  private detachSocket(ws: WebSocket): void {
    const handler = this.handlers.get(ws);
    this.handlers.delete(ws);
    handler?.close();
  }

  private safeClose(ws: WebSocket, code?: number, reason?: string): void {
    try {
      ws.close(code, reason);
    } catch {
      /* socket đã đóng */
    }
  }

  private createStorage(): HubStorage {
    return {
      immediate: true,
      load: () => {
        const rows = this.ctx.storage.sql
          .exec<{ value: string }>('SELECT value FROM kv WHERE key = ?', STATE_KEY)
          .toArray();
        if (rows.length === 0) return null;
        try {
          return JSON.parse(rows[0].value) as SavedState;
        } catch (e) {
          console.error(JSON.stringify({ event: 'hub_state_corrupt', error: String(e) }));
          return null;
        }
      },
      save: (data) => {
        this.ctx.storage.sql.exec(
          'INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)',
          STATE_KEY,
          JSON.stringify(data),
        );
      },
      recordGame: (record) => {
        // Ghi log có cấu trúc để theo dõi trên Cloudflare Workers Logs mà không phình SQLite
        console.log(
          JSON.stringify({
            event: 'game_finished',
            roomCode: record.roomCode,
            gameId: record.gameId,
            winnerId: record.winnerId,
            players: record.players.length,
            durationMs: record.finishedAt - record.startedAt,
          }),
        );
      },
    };
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/health') {
      const stub = env.GAME_HUB.getByName(HUB_INSTANCE_NAME);
      const stats = await stub.health();
      return Response.json(stats);
    }
    if (url.pathname === '/ws') {
      if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
        return new Response('Yêu cầu nâng cấp WebSocket', { status: 426 });
      }
      const stub = env.GAME_HUB.getByName(HUB_INSTANCE_NAME);
      return stub.fetch(request);
    }
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
