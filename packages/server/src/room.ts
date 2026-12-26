import {
  applyAction,
  botPauseAfter,
  botPeek,
  chooseBotAction,
  createGame,
  createGameConfig,
  getPlayerView,
  mergeRules,
  DEFAULT_RULES,
  nextDeadline,
  observeEvent,
  projectEvent,
  RuleError,
  tick,
  validateConfig,
  type ApplyResult,
  type BotMemory,
  type GameEvent,
  type GameState,
  type Rng,
  type RuleOverrides,
  type RuleSet,
} from '@meo-no/engine';
import type { ErrorCode, Intent, RoomInfo, RoomPlayerStatus, S2C } from '@meo-no/protocol';
import { newBotId, newGameId } from './ids';
import type { ServerOptions } from './options';

export const BOT_NAMES = ['Bé Na (máy)', 'Chú Tũn (máy)', 'Cô Mimi (máy)', 'Anh Bơ (máy)', 'Mướp (máy)'];

interface Member {
  id: string;
  name: string;
  isBot: boolean;
  ready: boolean;
  online: boolean;
  /** Thời điểm mất kết nối (để biết khi nào máy bắt đầu chơi thay). */
  offlineSince?: number;
  /** Đã rời bàn về phòng chờ giữa ván: máy chơi thay ngay (như mất kết nối), quay lại bàn là tự chơi tiếp. */
  away?: boolean;
}

type Ack = Extract<S2C, { t: 'ack' }>;

export class RoomError extends Error {
  constructor(
    public code: ErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export interface RoomDeps {
  opts: ServerOptions;
  rng: Rng;
  now(): number;
  /** Gửi tới người chơi (bỏ qua nếu offline / là bot). */
  send(playerId: string, msg: S2C): void;
  /** Trạng thái thay đổi → lưu xuống đĩa. */
  changed(): void;
  /** Người chơi rời phòng (để hub cập nhật session). */
  memberRemoved(room: Room, playerId: string): void;
  /** Phòng không còn người thật → hủy. */
  closed(room: Room): void;
  gameFinished(room: Room, record: GameRecord, log: LoggedBatch[]): void;
}

export interface LoggedBatch {
  seq: number;
  at: number;
  events: GameEvent[];
}

export interface GameRecord {
  roomCode: string;
  gameId: string;
  startedAt: number;
  finishedAt: number;
  winnerId: string | null;
  ranking: string[];
  players: { id: string; name: string; isBot: boolean }[];
}

export interface SerializedRoom {
  code: string;
  hostId: string;
  isPublic: boolean;
  maxPlayers: number;
  rules: RuleSet;
  status: RoomInfo['status'];
  members: Member[];
  game: GameState | null;
  seq: number;
  startedAt: number;
  log: LoggedBatch[];
}

const MAX_LOG = 3000;
const MAX_RECENT_REQUESTS = 200;

/**
 * Một phòng chơi. Server-authoritative: mọi thay đổi ván đi qua engine.applyAction / tick,
 * sau đó gửi snapshot đã chiếu riêng cho từng người.
 */
export class Room {
  code: string;
  hostId: string;
  isPublic: boolean;
  maxPlayers: number;
  rules: RuleSet;
  status: RoomInfo['status'] = 'LOBBY';
  members: Member[] = [];
  game: GameState | null = null;
  seq = 0;
  private startedAt = 0;
  private log: LoggedBatch[] = [];
  private botMem: Record<string, BotMemory> = {};
  private recent = new Map<string, Map<string, Ack>>();
  private deadlineTimer: ReturnType<typeof setTimeout> | undefined;
  private botTimer: ReturnType<typeof setTimeout> | undefined;
  private memberTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private lobbyTimer: ReturnType<typeof setTimeout> | undefined;
  /** Ván đã kết thúc: mốc phòng tự quay về phòng chờ. */
  private lobbyAt: number | null = null;
  private closedFlag = false;
  /** Bot không hành động trước mốc này — chờ hiệu ứng trên màn hình người chơi chạy xong. */
  private pauseUntil = 0;

  constructor(
    private deps: RoomDeps,
    init: { code: string; hostId: string; isPublic: boolean; maxPlayers: number; rules: RuleOverrides },
  ) {
    this.code = init.code;
    this.hostId = init.hostId;
    this.isPublic = init.isPublic;
    this.rules = mergeRules(DEFAULT_RULES, init.rules);
    this.maxPlayers = Math.min(Math.max(init.maxPlayers, this.rules.minPlayers), this.rules.maxPlayers);
    const errs = validateConfig(createGameConfig({ rules: this.rules }), this.maxPlayers);
    if (errs.length) throw new RoomError('BAD_REQUEST', errs.join('; '));
  }

  // ---------- Thông tin ----------

  info(): RoomInfo {
    return {
      code: this.code,
      hostId: this.hostId,
      isPublic: this.isPublic,
      maxPlayers: this.maxPlayers,
      status: this.status,
      rules: this.rules,
      gameId: this.game?.gameId ?? null,
      lobbyAt: this.status === 'FINISHED' ? this.lobbyAt : null,
      players: this.members.map((m) => ({
        id: m.id,
        name: m.name,
        status: this.memberStatus(m),
        online: m.isBot || m.online,
        isBot: m.isBot,
        isHost: m.id === this.hostId,
        autopilot: this.status === 'PLAYING' && this.isAutopiloted(m.id),
      })),
    };
  }

  /** Chỉ làm được ở phòng chờ (sẵn sàng, thêm/bớt máy…). */
  private requireLobby() {
    if (this.status !== 'LOBBY') throw new RoomError('ROOM_IN_PROGRESS', 'Ván đã bắt đầu');
  }

  /** Đổi thiết lập (luật, độ khó máy) được ở phòng chờ hoặc lúc xem kết quả, không được giữa ván. */
  private requireNotPlaying() {
    if (this.status === 'PLAYING') throw new RoomError('ROOM_IN_PROGRESS', 'Ván đang diễn ra — đổi sau khi ván kết thúc');
  }

  private memberStatus(m: Member): RoomPlayerStatus {
    const gp = this.game?.players.find((p) => p.id === m.id);
    if (this.status !== 'LOBBY' && gp) {
      if (gp.status === 'ELIMINATED') return 'ELIMINATED';
      if (gp.status === 'WINNER') return 'WINNER';
      if (gp.status === 'LEFT') return 'LEFT';
      return m.online || m.isBot ? 'PLAYING' : 'DISCONNECTED';
    }
    if (!m.online && !m.isBot) return 'DISCONNECTED';
    return m.ready || m.isBot ? 'READY' : 'WAITING';
  }

  has(playerId: string) {
    return this.members.some((m) => m.id === playerId);
  }

  humans() {
    return this.members.filter((m) => !m.isBot);
  }

  canJoin(): boolean {
    return this.status === 'LOBBY' && this.members.length < this.maxPlayers;
  }

  // ---------- Phòng chờ ----------

  addMember(id: string, name: string) {
    if (this.has(id)) return this.setOnline(id, true);
    if (this.status !== 'LOBBY') throw new RoomError('ROOM_IN_PROGRESS', 'Phòng đang chơi, không thể vào giữa ván');
    if (this.members.length >= this.maxPlayers) throw new RoomError('ROOM_FULL', `Phòng đã đủ ${this.maxPlayers} người`);
    this.members.push({ id, name, isBot: false, ready: false, online: true });
    this.broadcastRoom();
    this.deps.changed();
  }

  /** Rời ván giữa chừng = bị loại (LEFT); ván tiếp tục với người còn lại. */
  private leaveGame(id: string) {
    if (this.status === 'PLAYING' && this.game?.players.some((p) => p.id === id && p.status === 'PLAYING')) {
      this.applyInternal({ type: 'LEAVE', playerId: id });
    }
  }

  /**
   * Rời bàn giữa ván về phòng chờ (away=true): không bị loại, máy chơi thay như khi mất kết nối.
   * Quay lại bàn (away=false) thì tự chơi tiếp.
   */
  stepAway(id: string, away: boolean) {
    const m = this.mustMember(id);
    const inGame = this.status === 'PLAYING' && !!this.game?.players.some((p) => p.id === id && p.status === 'PLAYING');
    const next = away && inGame;
    if (!!m.away === next) return;
    m.away = next;
    this.broadcastRoom(); // cả bàn thấy "máy chơi thay"
    this.schedule();
    this.deps.changed();
  }

  /** Người chơi chủ động rời phòng (hoặc hết thời gian chờ kết nối lại). */
  removeMember(id: string) {
    const m = this.members.find((x) => x.id === id);
    if (!m) return;
    this.clearMemberTimer(id);
    this.leaveGame(id);
    this.members = this.members.filter((x) => x.id !== id);
    this.recent.delete(id);
    if (!m.isBot) this.deps.memberRemoved(this, id);
    if (this.humans().length === 0) return this.close();
    if (this.hostId === id) this.hostId = this.humans()[0].id;
    this.broadcastRoom();
    this.deps.changed();
  }

  setReady(id: string, ready: boolean) {
    const m = this.mustMember(id);
    this.requireLobby();
    m.ready = ready;
    this.broadcastRoom();
    this.deps.changed();
  }

  addBot(byId: string) {
    this.mustHost(byId);
    this.requireLobby();
    if (this.members.length >= this.maxPlayers) throw new RoomError('ROOM_FULL', 'Phòng đã đủ người');
    const used = new Set(this.members.map((m) => m.name));
    const name = BOT_NAMES.find((n) => !used.has(n)) ?? `Máy ${this.members.length}`;
    this.members.push({ id: newBotId(), name, isBot: true, ready: true, online: true });
    this.broadcastRoom();
    this.deps.changed();
  }

  /**
   * Chủ phòng đổi luật ở phòng chờ (áp dụng từ ván kế tiếp). Người khác phải bấm Sẵn sàng lại
   * để chắc chắn họ đã thấy luật mới.
   */
  setRules(byId: string, overrides: RuleOverrides) {
    this.mustHost(byId);
    this.requireNotPlaying();
    const rules = mergeRules(DEFAULT_RULES, overrides);
    const errs = validateConfig(createGameConfig({ rules }), this.maxPlayers);
    if (errs.length) throw new RoomError('BAD_REQUEST', errs.join('; '));
    this.rules = rules;
    for (const m of this.members) if (!m.isBot && m.id !== this.hostId) m.ready = false;
    this.broadcastRoom();
    this.deps.changed();
  }

  /**
   * Chủ phòng chỉnh phòng ở phòng chờ: ổ khoá công khai / riêng tư, khoá / mở ghế.
   * Không khoá được ghế đang có người, cũng không xuống dưới số người tối thiểu của luật.
   */
  setRoom(byId: string, change: { isPublic?: boolean; maxPlayers?: number }) {
    this.mustHost(byId);
    this.requireNotPlaying();
    if (change.isPublic !== undefined) this.isPublic = change.isPublic;
    if (change.maxPlayers !== undefined) {
      const floor = Math.max(this.members.length, this.rules.minPlayers);
      this.maxPlayers = Math.min(Math.max(change.maxPlayers, floor), this.rules.maxPlayers);
    }
    this.broadcastRoom();
    this.deps.changed();
  }

  removeBot(byId: string, botId: string) {
    this.mustHost(byId);
    this.requireLobby();
    const bot = this.members.find((m) => m.id === botId && m.isBot);
    if (!bot) throw new RoomError('BAD_REQUEST', 'Không có máy này trong phòng');
    this.members = this.members.filter((m) => m !== bot);
    this.broadcastRoom();
    this.deps.changed();
  }

  start(byId: string) {
    this.mustHost(byId);
    if (this.status !== 'LOBBY') throw new RoomError('CANNOT_START', 'Ván đã bắt đầu');
    const n = this.members.length;
    if (n < this.rules.minPlayers) throw new RoomError('CANNOT_START', `Cần ít nhất ${this.rules.minPlayers} người chơi`);
    if (this.members.some((m) => !m.isBot && !m.online)) throw new RoomError('CANNOT_START', 'Có người chơi đang mất kết nối');
    if (this.members.some((m) => !m.isBot && m.id !== this.hostId && !m.ready))
      throw new RoomError('CANNOT_START', 'Chờ tất cả người chơi sẵn sàng');
    const config = createGameConfig({ rules: this.rules });
    const r = createGame(
      config,
      this.members.map((m) => ({ id: m.id, name: m.name })),
      { gameId: newGameId(), rng: this.deps.rng, now: this.deps.now() },
    );
    this.status = 'PLAYING';
    this.seq = 0;
    this.log = [];
    this.botMem = {};
    this.recent.clear();
    this.startedAt = this.deps.now();
    this.game = r.state;
    this.commit(r);
    // Ai đang offline lúc bắt đầu (không thể, nhưng an toàn) → bắt đầu đếm xử thua
    for (const m of this.humans()) if (!m.online) this.startMemberTimer(m.id);
  }

  /** Sau khi ván kết thúc: đưa phòng về phòng chờ để chơi lại. */
  returnToLobby(byId: string) {
    this.mustMember(byId);
    if (this.status !== 'FINISHED') throw new RoomError('BAD_REQUEST', 'Ván chưa kết thúc');
    this.resetToLobby();
  }

  private resetToLobby() {
    clearTimeout(this.lobbyTimer);
    this.lobbyAt = null;
    this.status = 'LOBBY';
    this.game = null;
    this.seq = 0;
    this.log = [];
    for (const m of this.members) {
      m.ready = m.isBot;
      m.away = false;
    }
    this.broadcastRoom();
    this.deps.changed();
  }

  // ---------- Kết nối ----------

  setOnline(id: string, online: boolean) {
    const m = this.members.find((x) => x.id === id);
    if (!m || m.isBot) return;
    if (m.online === online) {
      if (online) this.sendSnapshot(id);
      return;
    }
    m.online = online;
    m.offlineSince = online ? undefined : this.deps.now();
    if (online) {
      this.clearMemberTimer(id);
      this.sendSnapshot(id);
    } else {
      this.startMemberTimer(id);
      // Hết thời gian chờ thì máy bắt đầu chơi thay → hẹn lại lịch hành động
      const ap = this.deps.opts.autopilotAfterMs;
      if (ap > 0)
        setTimeout(() => {
          if (this.closedFlag) return;
          this.broadcastRoom(); // cho cả bàn biết máy đang chơi thay
          this.schedule();
        }, ap + 20);
    }
    this.schedule();
    this.broadcastRoom();
    this.deps.changed();
  }

  private startMemberTimer(id: string) {
    this.clearMemberTimer(id);
    const inGame = this.status === 'PLAYING' && this.game?.players.some((p) => p.id === id && p.status === 'PLAYING');
    // Giữa ván mà có máy chơi thay thì không xử thua — người chơi quay lại lúc nào cũng được
    if (inGame && this.deps.opts.autopilotAfterMs > 0) return;
    const ms = inGame ? this.deps.opts.forfeitAfterMs : this.deps.opts.lobbyGraceMs;
    this.memberTimers.set(
      id,
      setTimeout(() => {
        this.memberTimers.delete(id);
        const m = this.members.find((x) => x.id === id);
        if (m && !m.online) this.removeMember(id);
      }, ms),
    );
  }

  private clearMemberTimer(id: string) {
    clearTimeout(this.memberTimers.get(id));
    this.memberTimers.delete(id);
  }

  sendSnapshot(id: string) {
    this.deps.send(id, { t: 'room', room: this.info() });
    if (this.game) this.deps.send(id, this.gameMessage(id, []));
  }

  // ---------- Ván chơi ----------

  handleAction(playerId: string, requestId: string, expectedVersion: number, intent: Intent): Ack {
    let cache = this.recent.get(playerId);
    const dup = cache?.get(requestId);
    if (dup) return dup; // request lặp: trả lại kết quả cũ, không xử lý lần nữa
    let ack: Ack;
    if (!this.has(playerId)) ack = { t: 'ack', requestId, ok: false, code: 'NOT_IN_ROOM', message: 'Bạn không ở trong phòng này' };
    else if (!this.game || this.status !== 'PLAYING') ack = { t: 'ack', requestId, ok: false, code: 'NO_GAME', message: 'Không có ván nào đang diễn ra' };
    else {
      try {
        const r = applyAction(this.game, { ...intent, playerId } as never, { rng: this.deps.rng, now: this.deps.now() }, { expectedVersion });
        this.commit(r);
        ack = { t: 'ack', requestId, ok: true };
      } catch (e) {
        if (!(e instanceof RuleError)) {
          console.error(`[room ${this.code}] lỗi xử lý action`, intent, e);
          ack = { t: 'ack', requestId, ok: false, code: 'INTERNAL', message: 'Lỗi máy chủ' };
        } else ack = { t: 'ack', requestId, ok: false, code: e.code, message: e.message };
      }
    }
    if (!cache) this.recent.set(playerId, (cache = new Map()));
    cache.set(requestId, ack);
    if (cache.size > MAX_RECENT_REQUESTS) cache.delete(cache.keys().next().value!);
    return ack;
  }

  private applyInternal(action: Parameters<typeof applyAction>[1]) {
    if (!this.game || this.status !== 'PLAYING') return;
    try {
      this.commit(applyAction(this.game, action, { rng: this.deps.rng, now: this.deps.now() }));
    } catch (e) {
      console.warn(`[room ${this.code}] action nội bộ bị từ chối`, action, e instanceof Error ? e.message : e);
    }
  }

  private commit(r: ApplyResult) {
    this.game = r.state;
    this.seq += 1;
    this.pauseUntil = Math.max(this.pauseUntil, this.deps.now() + botPauseAfter(r.events) * this.deps.opts.botPaceScale);
    this.log.push({ seq: this.seq, at: this.deps.now(), events: r.events });
    if (this.log.length > MAX_LOG) this.log.splice(0, this.log.length - MAX_LOG);
    for (const m of this.members) {
      if (m.isBot || !m.online) for (const e of r.events) observeEvent((this.botMem[m.id] ??= {}), projectEvent(e, m.id), m.id);
      if (!m.isBot) this.deps.send(m.id, this.gameMessage(m.id, r.events));
    }
    const finished = r.state.status === 'FINISHED';
    if (finished) {
      this.status = 'FINISHED';
      this.finishGame();
    }
    if (finished || r.events.some((e) => e.type === 'PLAYER_ELIMINATED' || e.type === 'GAME_STARTED')) this.broadcastRoom();
    this.schedule();
    this.deps.changed();
  }

  private gameMessage(playerId: string, events: GameEvent[]): S2C {
    const g = this.game!;
    return {
      t: 'game',
      gameId: g.gameId,
      seq: this.seq,
      view: getPlayerView(g, playerId),
      events: events.map((e) => projectEvent(e, playerId)),
      serverNow: this.deps.now(),
    };
  }

  private finishGame() {
    const g = this.game!;
    this.deps.gameFinished(
      this,
      {
        roomCode: this.code,
        gameId: g.gameId,
        startedAt: this.startedAt,
        finishedAt: this.deps.now(),
        winnerId: g.winnerId,
        ranking: [g.winnerId, ...[...g.eliminationOrder].reverse()].filter(Boolean) as string[],
        players: g.players.map((p) => ({ id: p.id, name: p.name, isBot: this.members.find((m) => m.id === p.id)?.isBot ?? false })),
      },
      this.log,
    );
    // Người đã mất kết nối không cần chờ: chuyển sang đếm giờ rời phòng chờ
    for (const m of this.humans()) if (!m.online) this.startMemberTimer(m.id);
    this.scheduleLobby();
  }

  /** Hẹn giờ tự đưa cả phòng về phòng chờ sau khi xem xong bảng kết quả. */
  private scheduleLobby() {
    const ms = this.deps.opts.autoLobbyMs;
    if (ms <= 0) return;
    clearTimeout(this.lobbyTimer);
    this.lobbyAt = this.deps.now() + ms;
    this.lobbyTimer = setTimeout(() => {
      if (this.closedFlag || this.status !== 'FINISHED') return;
      this.resetToLobby();
    }, ms);
  }

  /** Hẹn giờ cho deadline gần nhất của engine và lượt suy nghĩ của bot. */
  private schedule() {
    clearTimeout(this.deadlineTimer);
    clearTimeout(this.botTimer);
    if (this.closedFlag || !this.game || this.status !== 'PLAYING') return;
    const d = nextDeadline(this.game);
    if (d !== null) this.deadlineTimer = setTimeout(() => this.onDeadline(), Math.max(0, d - this.deps.now()) + 10);
    const g = this.game;
    const bots = this.autoPlayers();
    if (bots.some((b) => chooseBotAction(getPlayerView(g, b.id), this.deps.rng, { ...this.botMem[b.id] }, botPeek(g)) !== null)) {
      const [min, max] = this.deps.opts.botDelayMs;
      const think = g.phase === 'REACTION_WINDOW' ? min * 0.6 + this.deps.rng.int(Math.max(1, (max - min) * 0.6)) : min + this.deps.rng.int(max - min + 1);
      const wait = Math.max(0, this.pauseUntil - this.deps.now());
      // Không để bot chờ lâu tới mức lỡ cửa sổ Chặn
      const dl = g.phase === 'REACTION_WINDOW' || g.phase === 'BOMB_TICKING' ? nextDeadline(g) : null;
      const delay = dl !== null ? Math.min(wait + think, Math.max(50, dl - this.deps.now() - 800)) : wait + think;
      this.botTimer = setTimeout(() => this.runBots(), delay);
    }
  }

  private onDeadline() {
    if (!this.game || this.status !== 'PLAYING') return;
    const r = tick(this.game, { rng: this.deps.rng, now: this.deps.now() });
    if (r) this.commit(r);
    else this.schedule();
  }

  private runBots() {
    if (!this.game || this.status !== 'PLAYING') return;
    const bots = this.autoPlayers().sort(() => this.deps.rng.int(3) - 1);
    for (const b of bots) {
      const a = chooseBotAction(getPlayerView(this.game, b.id), this.deps.rng, (this.botMem[b.id] ??= {}), botPeek(this.game));
      if (!a) continue;
      try {
        this.commit(applyAction(this.game, a, { rng: this.deps.rng, now: this.deps.now() }, { expectedVersion: this.game.version }));
        return;
      } catch (e) {
        console.warn(`[room ${this.code}] bot action bị từ chối`, a, e instanceof Error ? e.message : e);
      }
    }
    this.schedule();
  }

  /** Ai đang do máy điều khiển: bot, người đã rời bàn về phòng chờ, và người mất kết nối quá autopilotAfterMs. */
  private autoPlayers(): Member[] {
    const ap = this.deps.opts.autopilotAfterMs;
    const now = this.deps.now();
    return this.members.filter((m) => m.isBot || m.away || (ap > 0 && !m.online && m.offlineSince !== undefined && now - m.offlineSince >= ap));
  }

  /** Người chơi đang được máy chơi thay (để hiện trên bàn). */
  isAutopiloted(id: string): boolean {
    const m = this.members.find((x) => x.id === id);
    return !!m && !m.isBot && this.autoPlayers().includes(m);
  }

  // ---------- Tiện ích ----------

  broadcastRoom() {
    const info = this.info();
    for (const m of this.humans()) this.deps.send(m.id, { t: 'room', room: info });
  }

  private mustMember(id: string) {
    const m = this.members.find((x) => x.id === id);
    if (!m) throw new RoomError('NOT_IN_ROOM', 'Bạn không ở trong phòng này');
    return m;
  }

  private mustHost(id: string) {
    this.mustMember(id);
    if (this.hostId !== id) throw new RoomError('NOT_HOST', 'Chỉ chủ phòng mới làm được việc này');
  }

  close() {
    if (this.closedFlag) return;
    this.closedFlag = true;
    clearTimeout(this.deadlineTimer);
    clearTimeout(this.botTimer);
    clearTimeout(this.lobbyTimer);
    for (const t of this.memberTimers.values()) clearTimeout(t);
    this.memberTimers.clear();
    for (const m of this.humans()) this.deps.memberRemoved(this, m.id);
    this.deps.closed(this);
  }

  /** Dừng timer (khi tắt server) mà không đóng phòng. */
  dispose() {
    this.closedFlag = true;
    clearTimeout(this.deadlineTimer);
    clearTimeout(this.botTimer);
    clearTimeout(this.lobbyTimer);
    for (const t of this.memberTimers.values()) clearTimeout(t);
    this.memberTimers.clear();
  }

  get isClosed() {
    return this.closedFlag;
  }

  serialize(): SerializedRoom {
    return {
      code: this.code,
      hostId: this.hostId,
      isPublic: this.isPublic,
      maxPlayers: this.maxPlayers,
      rules: this.rules,
      status: this.status,
      members: this.members,
      game: this.game,
      seq: this.seq,
      startedAt: this.startedAt,
      log: this.log,
    };
  }

  /**
   * Khôi phục sau khi server khởi động lại: mọi người coi như mất kết nối (chờ kết nối lại),
   * các deadline đang chạy được gia hạn để không ai bị xử ép vì server sập.
   */
  static restore(deps: RoomDeps, s: SerializedRoom): Room {
    const room = new Room(deps, { code: s.code, hostId: s.hostId, isPublic: s.isPublic, maxPlayers: s.maxPlayers, rules: {} });
    room.rules = s.rules;
    room.status = s.status;
    // Sau khởi động lại: ai chưa kết nối lại thì máy chơi thay sau thời gian gia hạn
    room.members = s.members.map((m) => ({ ...m, online: m.isBot, offlineSince: m.isBot ? undefined : deps.now() + deps.opts.restartGraceMs }));
    room.game = s.game;
    room.seq = s.seq;
    room.startedAt = s.startedAt;
    room.log = s.log ?? [];
    if (room.status === 'FINISHED') room.scheduleLobby();
    if (room.game && room.status === 'PLAYING') {
      const min = deps.now() + deps.opts.restartGraceMs;
      const g = room.game;
      const bump = (d: number | null) => (d === null ? null : Math.max(d, min));
      g.turnDeadline = bump(g.turnDeadline);
      if (g.pending) g.pending.deadline = bump(g.pending.deadline)!;
      if (g.favor) g.favor.deadline = bump(g.favor.deadline);
      if (g.defuse) g.defuse.deadline = bump(g.defuse.deadline);
    }
    for (const m of room.humans()) room.startMemberTimer(m.id);
    const ap = deps.opts.autopilotAfterMs;
    if (ap > 0 && room.status === 'PLAYING')
      setTimeout(() => {
        if (room.closedFlag) return;
        room.broadcastRoom();
        room.schedule();
      }, deps.opts.restartGraceMs + ap + 20);
    room.schedule();
    return room;
  }
}
