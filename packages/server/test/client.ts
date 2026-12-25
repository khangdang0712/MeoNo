import { chooseBotAction, seededRng, type BotMemory, type PlayerView } from '@meo-no/engine';
import { observeEvent } from '@meo-no/engine';
import { PROTOCOL_VERSION, type C2S, type Intent, type RoomInfo, type S2C } from '@meo-no/protocol';
import { WebSocket } from 'ws';

let reqCounter = 0;

/** Client WebSocket thật dùng cho test tích hợp. */
export class TestClient {
  ws!: WebSocket;
  raw: string[] = [];
  msgs: S2C[] = [];
  playerId = '';
  token = '';
  view: PlayerView | null = null;
  room: RoomInfo | null = null;
  seqs: number[] = [];
  errors: Extract<S2C, { t: 'error' }>[] = [];
  closed = false;
  private listeners = new Set<() => void>();

  static async connect(port: number, name: string, token?: string): Promise<TestClient> {
    const c = new TestClient();
    await c.open(port, name, token);
    return c;
  }

  async open(port: number, name: string, token = this.token || undefined) {
    this.ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    this.closed = false;
    this.ws.on('message', (d) => {
      const s = d.toString();
      this.raw.push(s);
      const m = JSON.parse(s) as S2C;
      this.msgs.push(m);
      if (m.t === 'welcome') {
        this.playerId = m.playerId;
        this.token = m.token;
      }
      if (m.t === 'room') this.room = m.room;
      if (m.t === 'room_left') this.room = null;
      if (m.t === 'error') this.errors.push(m);
      if (m.t === 'game' && (!this.view || m.gameId !== this.view.gameId || m.seq > (this.seqs.at(-1) ?? 0))) {
        if (this.view && m.gameId !== this.view.gameId) this.seqs = [];
        this.view = m.view;
        this.seqs.push(m.seq);
      }
      this.listeners.forEach((l) => l());
    });
    this.ws.on('close', () => {
      this.closed = true;
      this.listeners.forEach((l) => l());
    });
    await new Promise<void>((ok, fail) => {
      this.ws.once('open', () => ok());
      this.ws.once('error', fail);
    });
    const welcomed = this.until(() => this.msgs.some((m) => m.t === 'welcome' && m.token === this.token) || (!token && !!this.token));
    this.send({ t: 'hello', name, token, protocol: PROTOCOL_VERSION });
    await welcomed;
  }

  send(m: C2S | Record<string, unknown>) {
    this.ws.send(JSON.stringify(m));
  }

  /** Chờ đến khi điều kiện đúng (kiểm tra lại mỗi khi có message mới). */
  until(cond: () => boolean, timeout = 8000, label = 'điều kiện'): Promise<void> {
    if (cond()) return Promise.resolve();
    return new Promise((ok, fail) => {
      const t = setTimeout(() => {
        this.listeners.delete(check);
        fail(new Error(`Hết giờ chờ ${label}`));
      }, timeout);
      const check = () => {
        if (cond()) {
          clearTimeout(t);
          this.listeners.delete(check);
          ok();
        }
      };
      this.listeners.add(check);
    });
  }

  nextError(): Promise<Extract<S2C, { t: 'error' }>> {
    const n = this.errors.length;
    return this.until(() => this.errors.length > n, 3000, 'error').then(() => this.errors[n]);
  }

  async act(action: Intent, opts: { requestId?: string; expectedVersion?: number } = {}) {
    const requestId = opts.requestId ?? `r${++reqCounter}`;
    const n = this.msgs.length;
    this.send({ t: 'action', requestId, expectedVersion: opts.expectedVersion ?? this.view!.version, action });
    let ack: Extract<S2C, { t: 'ack' }> | undefined;
    await this.until(() => {
      ack = this.msgs.slice(n).find((m): m is Extract<S2C, { t: 'ack' }> => m.t === 'ack' && m.requestId === requestId);
      return !!ack;
    }, 4000, `ack ${requestId}`);
    return ack!;
  }

  close() {
    this.ws.close();
    return this.until(() => this.closed, 2000, 'đóng kết nối');
  }
}

/**
 * Cho client tự chơi bằng chính bot policy của engine, nhưng mọi thao tác đi qua WebSocket.
 * Trả về hàm dừng.
 */
export function autoPlay(c: TestClient, seed: number): () => void {
  const rng = seededRng(seed);
  const mem: BotMemory = {};
  let busy = false;
  let stopped = false;
  let seenSeq = 0;
  const step = async () => {
    if (stopped || busy || !c.view || c.view.status !== 'PLAYING') return;
    for (const m of c.msgs.slice(seenSeq)) if (m.t === 'game') for (const e of m.events) observeEvent(mem, e, c.playerId);
    seenSeq = c.msgs.length;
    const a = chooseBotAction(c.view, rng, mem);
    if (!a) return;
    busy = true;
    const { playerId: _p, ...intent } = a;
    try {
      await c.act(intent as Intent);
    } catch {
      /* hết giờ ack khi server đóng — bỏ qua */
    }
    busy = false;
    setTimeout(step, 1);
  };
  const iv = setInterval(step, 15);
  return () => {
    stopped = true;
    clearInterval(iv);
  };
}
