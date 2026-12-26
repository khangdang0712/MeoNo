import { DEFAULT_RULES, type RuleOverrides } from '@meo-no/engine';
import { PROTOCOL_VERSION, type C2S, type RoomInfo, type S2C } from '@meo-no/protocol';
import { SnapshotStore } from './store';
import type { GameSession, Intent } from './types';

export type ConnState = 'connecting' | 'open' | 'reconnecting' | 'replaced';

export interface OnlineState {
  conn: ConnState;
  playerId: string;
  name: string;
  room: RoomInfo | null;
  /** Lỗi gần nhất từ server (hiển thị dạng thông báo). */
  error: { id: number; message: string } | null;
  leftReason: 'left' | 'kicked' | 'closed' | null;
}

/** Cho phép mở nhiều "người chơi" trên cùng trình duyệt để thử: thêm ?p=2 vào URL. */
export function storageKey(base: string) {
  const p = new URLSearchParams(location.search).get('p');
  return `meo-no:${base}${p ? `:${p}` : ''}`;
}
const tokenKey = () => storageKey('token');
function readToken(): string | undefined {
  try {
    return sessionStorage.getItem(tokenKey()) ?? localStorage.getItem(tokenKey()) ?? undefined;
  } catch {
    return undefined;
  }
}
function writeToken(t: string) {
  try {
    sessionStorage.setItem(tokenKey(), t);
    localStorage.setItem(tokenKey(), t);
  } catch {
    /* bỏ qua */
  }
}

/**
 * Kết nối online duy nhất của ứng dụng. Server là nguồn sự thật; client chỉ gửi ý định và
 * hiển thị snapshot nhận được. Tự kết nối lại (kèm token) khi rớt mạng.
 */
export class OnlineClient extends SnapshotStore implements GameSession {
  readonly kind = 'online' as const;
  private ws: WebSocket | null = null;
  private retry = 0;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private pingTimer: ReturnType<typeof setInterval> | undefined;
  private pendingAcks = new Map<string, { ok: () => void; fail: (e: Error) => void; timer: ReturnType<typeof setTimeout> }>();
  private lastSeq = { gameId: '', seq: 0 };
  private state: OnlineState = { conn: 'connecting', playerId: '', name: '', room: null, error: null, leftReason: null };
  private appListeners = new Set<() => void>();
  private errorId = 0;

  constructor(private url: string, private nameRef: () => string) {
    super();
    this.connect();
  }

  get myId() {
    return this.state.playerId;
  }

  // ---------- Trạng thái ứng dụng (phòng, kết nối) ----------
  getState = () => this.state;
  subscribeState = (fn: () => void) => {
    this.appListeners.add(fn);
    return () => this.appListeners.delete(fn);
  };
  private setState(patch: Partial<OnlineState>) {
    this.state = { ...this.state, ...patch };
    this.appListeners.forEach((l) => l());
  }

  // ---------- Lệnh ----------
  /** Tạo phòng với thiết lập mặc định (đủ ghế, riêng tư, luật gốc) — chủ phòng chỉnh tiếp ở phòng chờ. */
  createRoom() {
    this.raw({ t: 'create_room', maxPlayers: DEFAULT_RULES.maxPlayers, isPublic: false, rules: {} });
  }
  /** Chủ phòng đổi ổ khoá công khai / riêng tư hoặc số ghế mở. */
  setRoom(change: { isPublic?: boolean; maxPlayers?: number }) {
    this.raw({ t: 'set_room', ...change });
  }
  joinRoom(code: string) {
    this.raw({ t: 'join_room', code: code.trim().toUpperCase() });
  }
  quickMatch() {
    this.raw({ t: 'quick_match' });
  }
  leaveRoom() {
    this.raw({ t: 'leave_room' });
    this.setState({ room: null, leftReason: 'left' });
  }
  /** Rời bàn về phòng chờ giữa ván (máy chơi thay) / quay lại bàn tự chơi tiếp. */
  stepAway(away: boolean) {
    this.raw({ t: 'step_away', away });
  }
  setReady(ready: boolean) {
    this.raw({ t: 'set_ready', ready });
  }
  addBot() {
    this.raw({ t: 'add_bot' });
  }
  setRules(rules: RuleOverrides) {
    this.raw({ t: 'set_rules', rules });
  }
  removeBot(playerId: string) {
    this.raw({ t: 'remove_bot', playerId });
  }
  start() {
    this.raw({ t: 'start_game' });
  }
  returnToLobby() {
    this.raw({ t: 'return_to_lobby' });
  }
  clearError() {
    this.setState({ error: null });
  }
  rename() {
    if (this.state.conn === 'open') this.raw({ t: 'hello', token: readToken(), name: this.nameRef(), protocol: PROTOCOL_VERSION });
  }

  send = (intent: Intent): Promise<void> => {
    const view = this.getSnapshot().view;
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return Promise.reject(new Error('Đang mất kết nối tới máy chủ'));
    if (!view) return Promise.reject(new Error('Chưa có ván chơi'));
    const requestId = crypto.randomUUID();
    return new Promise((ok, fail) => {
      const timer = setTimeout(() => {
        this.pendingAcks.delete(requestId);
        fail(new Error('Máy chủ không phản hồi, hãy thử lại'));
      }, 8000);
      this.pendingAcks.set(requestId, { ok, fail, timer });
      this.raw({ t: 'action', requestId, expectedVersion: view.version, action: intent });
    });
  };

  // ---------- Kết nối ----------
  private connect() {
    clearTimeout(this.retryTimer);
    const ws = new WebSocket(this.url);
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0;
      ws.send(JSON.stringify({ t: 'hello', token: readToken(), name: this.nameRef(), protocol: PROTOCOL_VERSION } satisfies C2S));
      clearInterval(this.pingTimer);
      this.pingTimer = setInterval(() => this.raw({ t: 'ping' }), 20000);
    };
    ws.onmessage = (e) => this.onMessage(JSON.parse(String(e.data)) as S2C);
    ws.onclose = (e) => {
      if (this.ws !== ws) return;
      clearInterval(this.pingTimer);
      for (const [, p] of this.pendingAcks) {
        clearTimeout(p.timer);
        p.fail(new Error('Mất kết nối, hãy thử lại'));
      }
      this.pendingAcks.clear();
      this.update({ presence: {}, autopilot: {} });
      if (e.code === 4000) return this.setState({ conn: 'replaced' });
      this.setState({ conn: 'reconnecting' });
      const delay = Math.min(5000, 400 * 2 ** this.retry++);
      this.retryTimer = setTimeout(() => this.connect(), delay);
    };
  }

  /** Thử kết nối lại ngay (ví dụ sau khi bị tab khác chiếm phiên). */
  reconnectNow() {
    this.ws?.close();
    this.ws = null;
    this.retry = 0;
    this.setState({ conn: 'connecting' });
    this.connect();
  }

  private raw(m: C2S) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
    else if (m.t !== 'ping') this.setState({ error: { id: ++this.errorId, message: 'Đang mất kết nối tới máy chủ' } });
  }

  private onMessage(m: S2C) {
    switch (m.t) {
      case 'welcome':
        writeToken(m.token);
        this.setState({ conn: 'open', playerId: m.playerId, name: m.name });
        this.update({ clockOffset: m.serverNow - Date.now() });
        break;
      case 'room':
        this.setState({ room: m.room, leftReason: null });
        this.update({
          presence: Object.fromEntries(m.room.players.map((p) => [p.id, p.online])),
          autopilot: Object.fromEntries(m.room.players.map((p) => [p.id, !!p.autopilot])),
        });
        break;
      case 'room_left':
        this.setState({ room: null, leftReason: m.reason });
        break;
      case 'game': {
        // Bỏ qua snapshot cũ / lặp (sai thứ tự); mỗi message đều là snapshot đầy đủ nên mất một cái không sao.
        if (m.gameId === this.lastSeq.gameId && m.seq <= this.lastSeq.seq) break;
        if (m.gameId !== this.lastSeq.gameId) this.resetLog();
        this.lastSeq = { gameId: m.gameId, seq: m.seq };
        this.receive(m.view, m.events, { clockOffset: m.serverNow - Date.now() });
        break;
      }
      case 'ack': {
        const p = this.pendingAcks.get(m.requestId);
        if (!p) break;
        clearTimeout(p.timer);
        this.pendingAcks.delete(m.requestId);
        if (m.ok) p.ok();
        else p.fail(new Error(m.message));
        break;
      }
      case 'error':
        this.setState({ error: { id: ++this.errorId, message: m.message } });
        break;
      case 'pong':
        this.update({ clockOffset: m.serverNow - Date.now() });
        break;
    }
  }
}

export function defaultWsUrl() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${location.host}/ws`;
}

let singleton: OnlineClient | null = null;
/**
 * Một kết nối duy nhất cho cả ứng dụng — tạo ngoài vòng đời React để StrictMode (gọi khởi tạo 2 lần)
 * không mở 2 WebSocket cùng token rồi tự "đá" nhau.
 */
export function getOnlineClient(nameRef: () => string): OnlineClient {
  singleton ??= new OnlineClient(defaultWsUrl(), nameRef);
  return singleton;
}
