import { cryptoRng, type Rng } from '@meo-no/engine';
import { PROTOCOL_VERSION, type C2S, type S2C } from '@meo-no/protocol';
import { newPlayerId, newRoomCode, newToken } from './ids';
import type { ServerOptions } from './options';
import { appendJsonLine, loadState, saveState, writeJsonLines } from './persistence';
import { Room, RoomError, type RoomDeps, type SerializedRoom } from './room';
import { parseC2S, sanitizeName } from './validate';

/** Kết nối trừu tượng (WebSocket thật hoặc giả lập trong test). */
export interface Conn {
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

interface Session {
  token: string;
  playerId: string;
  name: string;
  roomCode: string | null;
}

interface SavedState {
  version: 1;
  savedAt: number;
  sessions: Session[];
  rooms: SerializedRoom[];
}

/**
 * Hub: quản lý guest session (token), định tuyến message tới phòng, lưu trạng thái.
 * Danh tính người chơi = token bí mật cấp khi hello; kết nối lại bằng token sẽ khôi phục chỗ ngồi.
 */
export class Hub {
  private sessions = new Map<string, Session>(); // token → session
  private byPlayer = new Map<string, Session>();
  private conns = new Map<string, Conn>(); // playerId → kết nối hiện tại
  rooms = new Map<string, Room>();
  private saveTimer: NodeJS.Timeout | undefined;
  private rng: Rng = cryptoRng();
  private stopped = false;

  constructor(
    private opts: ServerOptions,
    private now: () => number = Date.now,
  ) {
    if (opts.dataDir) this.restore();
  }

  // ---------- Kết nối ----------

  attach(conn: Conn) {
    let session: Session | null = null;
    const reply = (msg: S2C) => conn.send(JSON.stringify(msg));
    return {
      message: (raw: string) => {
        const msg = parseC2S(raw);
        if (!msg) return reply({ t: 'error', code: 'BAD_REQUEST', message: 'Message không hợp lệ' });
        if (msg.t === 'ping') return reply({ t: 'pong', serverNow: this.now() });
        if (msg.t === 'hello') {
          session = this.hello(conn, msg);
          return;
        }
        if (!session) return reply({ t: 'error', code: 'BAD_REQUEST', message: 'Cần gửi hello trước' });
        try {
          this.handle(session, msg, reply);
        } catch (e) {
          if (e instanceof RoomError) reply({ t: 'error', code: e.code, message: e.message });
          else {
            console.error('[hub] lỗi xử lý', msg, e);
            reply({ t: 'error', code: 'INTERNAL', message: 'Lỗi máy chủ' });
          }
        }
      },
      close: () => {
        if (this.stopped || !session || this.conns.get(session.playerId) !== conn) return;
        this.conns.delete(session.playerId);
        this.roomOf(session)?.setOnline(session.playerId, false);
      },
    };
  }

  private hello(conn: Conn, msg: Extract<C2S, { t: 'hello' }>): Session {
    const reply = (m: S2C) => conn.send(JSON.stringify(m));
    if (msg.protocol !== PROTOCOL_VERSION) reply({ t: 'error', code: 'BAD_REQUEST', message: 'Phiên bản client cũ, hãy tải lại trang' });
    let s = msg.token ? this.sessions.get(msg.token) : undefined;
    if (!s) {
      s = { token: newToken(), playerId: newPlayerId(), name: sanitizeName(msg.name), roomCode: null };
      this.sessions.set(s.token, s);
      this.byPlayer.set(s.playerId, s);
    } else if (msg.name.trim()) {
      s.name = sanitizeName(msg.name);
    }
    // Một session chỉ có một kết nối: đóng kết nối cũ (ví dụ mở tab mới)
    const old = this.conns.get(s.playerId);
    if (old && old !== conn) old.close(4000, 'replaced');
    this.conns.set(s.playerId, conn);
    reply({ t: 'welcome', playerId: s.playerId, token: s.token, name: s.name, serverNow: this.now() });
    const room = this.roomOf(s);
    if (room) room.setOnline(s.playerId, true);
    else s.roomCode = null;
    this.changed();
    return s;
  }

  private handle(s: Session, msg: C2S, reply: (m: S2C) => void) {
    switch (msg.t) {
      case 'create_room': {
        this.ensureFree(s);
        const code = newRoomCode((c) => this.rooms.has(c));
        const room = new Room(this.roomDeps(), { code, hostId: s.playerId, isPublic: msg.isPublic, maxPlayers: msg.maxPlayers, rules: msg.rules });
        this.rooms.set(code, room);
        this.enter(s, room);
        return;
      }
      case 'join_room': {
        const room = this.rooms.get(msg.code);
        if (!room) throw new RoomError('ROOM_NOT_FOUND', `Không tìm thấy phòng ${msg.code}`);
        if (s.roomCode === room.code && room.has(s.playerId)) return room.sendSnapshot(s.playerId);
        this.ensureFree(s);
        this.enter(s, room);
        return;
      }
      case 'quick_match': {
        this.ensureFree(s);
        const open = [...this.rooms.values()]
          .filter((r) => r.isPublic && r.canJoin() && r.humans().every((m) => m.id !== s.playerId))
          .sort((a, b) => b.members.length - a.members.length)[0];
        if (open) return this.enter(s, open);
        const code = newRoomCode((c) => this.rooms.has(c));
        const room = new Room(this.roomDeps(), { code, hostId: s.playerId, isPublic: true, maxPlayers: 5, rules: {} });
        this.rooms.set(code, room);
        this.enter(s, room);
        return;
      }
      case 'leave_room': {
        const room = this.roomOf(s);
        if (room) room.removeMember(s.playerId);
        s.roomCode = null;
        reply({ t: 'room_left', reason: 'left' });
        this.changed();
        return;
      }
      case 'set_ready':
        return this.mustRoom(s).setReady(s.playerId, msg.ready);
      case 'add_bot':
        return this.mustRoom(s).addBot(s.playerId);
      case 'set_rules':
        return this.mustRoom(s).setRules(s.playerId, msg.rules);
      case 'set_bot_level':
        return this.mustRoom(s).setBotLevel(s.playerId, msg.level);
      case 'remove_bot':
        return this.mustRoom(s).removeBot(s.playerId, msg.playerId);
      case 'start_game':
        return this.mustRoom(s).start(s.playerId);
      case 'return_to_lobby':
        return this.mustRoom(s).returnToLobby(s.playerId);
      case 'sync': {
        const room = this.roomOf(s);
        if (room) room.sendSnapshot(s.playerId);
        return;
      }
      case 'action': {
        const room = this.roomOf(s);
        if (!room) return reply({ t: 'ack', requestId: msg.requestId, ok: false, code: 'NOT_IN_ROOM', message: 'Bạn không ở trong phòng nào' });
        reply(room.handleAction(s.playerId, msg.requestId, msg.expectedVersion, msg.action));
        return;
      }
    }
  }

  private enter(s: Session, room: Room) {
    room.addMember(s.playerId, s.name);
    s.roomCode = room.code;
    this.changed();
  }

  private ensureFree(s: Session) {
    const room = this.roomOf(s);
    if (room) throw new RoomError('ALREADY_IN_ROOM', `Bạn đang ở phòng ${room.code}, hãy rời phòng trước`);
    s.roomCode = null;
  }

  private roomOf(s: Session): Room | undefined {
    if (!s.roomCode) return undefined;
    const room = this.rooms.get(s.roomCode);
    return room && room.has(s.playerId) ? room : undefined;
  }

  private mustRoom(s: Session): Room {
    const room = this.roomOf(s);
    if (!room) throw new RoomError('NOT_IN_ROOM', 'Bạn không ở trong phòng nào');
    return room;
  }

  private send(playerId: string, msg: S2C) {
    this.conns.get(playerId)?.send(JSON.stringify(msg));
  }

  private roomDeps(): RoomDeps {
    return {
      opts: this.opts,
      rng: this.rng,
      now: this.now,
      send: (pid, msg) => this.send(pid, msg),
      changed: () => this.changed(),
      memberRemoved: (room, pid) => {
        const s = this.byPlayer.get(pid);
        if (s && s.roomCode === room.code) {
          s.roomCode = null;
          this.send(pid, { t: 'room_left', reason: room.isClosed ? 'closed' : 'kicked' });
        }
      },
      closed: (room) => {
        this.rooms.delete(room.code);
        this.changed();
      },
      gameFinished: (_room, record, log) => {
        if (!this.opts.dataDir) return;
        try {
          appendJsonLine(this.opts.dataDir, 'results.jsonl', record);
          writeJsonLines(`${this.opts.dataDir}/games`, `${record.gameId}.jsonl`, log);
        } catch (e) {
          console.error('[hub] không ghi được kết quả ván', e);
        }
      },
    };
  }

  // ---------- Lưu trữ ----------

  private changed() {
    if (!this.opts.dataDir || this.saveTimer || this.stopped) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = undefined;
      this.flush();
    }, 150);
  }

  flush() {
    if (!this.opts.dataDir) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = undefined;
    const data: SavedState = {
      version: 1,
      savedAt: this.now(),
      sessions: [...this.sessions.values()],
      rooms: [...this.rooms.values()].map((r) => r.serialize()),
    };
    try {
      saveState(this.opts.dataDir, data);
    } catch (e) {
      console.error('[hub] lưu trạng thái thất bại', e);
    }
  }

  private restore() {
    const data = loadState<SavedState>(this.opts.dataDir!);
    if (!data || data.version !== 1) return;
    for (const s of data.sessions) {
      this.sessions.set(s.token, { ...s });
      this.byPlayer.set(s.playerId, this.sessions.get(s.token)!);
    }
    for (const r of data.rooms) {
      try {
        this.rooms.set(r.code, Room.restore(this.roomDeps(), r));
      } catch (e) {
        console.error(`[hub] không khôi phục được phòng ${r.code}`, e);
      }
    }
    console.log(`[hub] đã khôi phục ${this.sessions.size} session, ${this.rooms.size} phòng`);
  }

  /** Dừng server: lưu trạng thái, dừng mọi timer nhưng GIỮ phòng trong file lưu để khôi phục. */
  shutdown() {
    this.flush();
    this.stopped = true;
    for (const r of this.rooms.values()) r.dispose();
    for (const c of this.conns.values()) c.close(1012, 'restart');
    this.conns.clear();
  }
}
