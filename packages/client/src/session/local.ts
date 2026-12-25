import {
  applyAction,
  botPauseAfter,
  botThinkRange,
  botPeek,
  chooseBotAction,
  createGame,
  createGameConfig,
  cryptoRng,
  getPlayerView,
  nextDeadline,
  observeEvent,
  projectEvent,
  RuleError,
  tick,
  type ApplyResult,
  type BotMemory,
  type GameState,
  type RuleOverrides,
} from '@meo-no/engine';
import { SnapshotStore } from './store';
import type { GameSession, Intent } from './types';

export const BOT_NAMES = ['Bé Na', 'Chú Tũn', 'Cô Mimi', 'Anh Bơ'];

export type BotSpeed = 'slow' | 'normal' | 'fast';
/** Hệ số nhân thời gian chờ của bot. */
export const SPEED_FACTOR: Record<BotSpeed, number> = { slow: 1.6, normal: 1, fast: 0.5 };

export interface LocalOptions {
  humanName: string;
  botCount: number;
  rules: RuleOverrides;
  speed?: BotSpeed;
  /** Chỉ dùng cho màn giả lập dev: chỉnh state ngay sau khi chia bài. */
  devSetup?: (state: GameState) => void;
}

/**
 * Chơi local với bot: engine chạy ngay trong trình duyệt, nhưng vẫn đi qua cùng API
 * applyAction/tick/getPlayerView như server — UI không biết khác biệt.
 */
export class LocalSession extends SnapshotStore implements GameSession {
  readonly kind = 'local' as const;
  readonly myId = 'you';
  private state!: GameState;
  private rng = cryptoRng();
  private bots: string[] = [];
  private mem: Record<string, BotMemory> = {};
  private botTimer: ReturnType<typeof setTimeout> | undefined;
  private deadlineTimer: ReturnType<typeof setTimeout> | undefined;
  private games = 0;
  /** Bot không hành động trước mốc này (chờ hiệu ứng trên màn hình chạy xong). */
  private pauseUntil = 0;

  constructor(private opts: LocalOptions) {
    super();
    this.restart();
  }

  restart() {
    this.stop();
    const seats = [{ id: this.myId, name: this.opts.humanName || 'Bạn' }];
    this.bots = [];
    for (let i = 0; i < this.opts.botCount; i++) {
      seats.push({ id: `bot${i + 1}`, name: BOT_NAMES[i] });
      this.bots.push(`bot${i + 1}`);
    }
    this.mem = {};
    this.resetLog();
    const config = createGameConfig({ rules: this.opts.rules });
    const r = createGame(config, seats, { gameId: `local${++this.games}`, rng: this.rng, now: Date.now() });
    this.opts.devSetup?.(r.state);
    this.commit(r);
  }

  send = async (intent: Intent): Promise<void> => {
    try {
      const r = applyAction(this.state, { ...intent, playerId: this.myId } as never, { rng: this.rng, now: Date.now() }, {
        expectedVersion: this.getSnapshot().view?.version,
      });
      this.commit(r);
    } catch (e) {
      if (e instanceof RuleError) throw new Error(e.message);
      throw e;
    }
  };

  stop() {
    clearTimeout(this.botTimer);
    clearTimeout(this.deadlineTimer);
  }

  private get factor() {
    return SPEED_FACTOR[this.opts.speed ?? 'normal'];
  }

  private commit(r: ApplyResult) {
    this.state = r.state;
    this.pauseUntil = Math.max(this.pauseUntil, Date.now() + botPauseAfter(r.events) * this.factor);
    for (const e of r.events) for (const b of this.bots) observeEvent((this.mem[b] ??= {}), projectEvent(e, b), b);
    this.receive(
      getPlayerView(this.state, this.myId),
      r.events.map((e) => projectEvent(e, this.myId)),
    );
    this.schedule();
  }

  private schedule() {
    this.stop();
    if (this.state.status !== 'PLAYING') return;
    const s = this.state;
    const busy = this.bots.some((b) => chooseBotAction(getPlayerView(s, b), this.rng, { ...this.mem[b] }, botPeek(s)) !== null);
    if (busy) {
      const [min, max] = botThinkRange(s.phase);
      const think = (min + this.rng.int(max - min + 1)) * this.factor;
      const wait = Math.max(0, this.pauseUntil - Date.now());
      // Cửa sổ Chặn có hạn: không để bot "xem hiệu ứng" lâu tới mức bỏ lỡ cửa sổ
      // Không để bot "xem hiệu ứng" lâu tới mức lỡ cửa sổ Chặn hay để bom tự nổ
      const dl = s.phase === 'REACTION_WINDOW' || s.phase === 'BOMB_TICKING' ? nextDeadline(s) : null;
      const delay = dl !== null ? Math.min(wait + think, Math.max(300, dl - Date.now() - 800)) : wait + think;
      this.botTimer = setTimeout(() => this.runBots(), delay);
    }
    const d = nextDeadline(s);
    if (d !== null) {
      this.deadlineTimer = setTimeout(() => {
        const r = tick(this.state, { rng: this.rng, now: Date.now() });
        if (r) this.commit(r);
        else this.schedule();
      }, Math.max(0, d - Date.now()) + 15);
    }
  }

  private runBots() {
    const order = [...this.bots].sort(() => this.rng.int(3) - 1);
    for (const b of order) {
      const a = chooseBotAction(getPlayerView(this.state, b), this.rng, this.mem[b], botPeek(this.state));
      if (!a) continue;
      try {
        this.commit(applyAction(this.state, a, { rng: this.rng, now: Date.now() }, { expectedVersion: this.state.version }));
        return;
      } catch (e) {
        console.warn('bot action rejected', a, e);
      }
    }
    this.schedule();
  }
}
