/**
 * Giao thức WebSocket giữa client và server (JSON, mỗi message một object có trường `t`).
 * Server là nguồn sự thật duy nhất: client chỉ gửi ý định, server trả về snapshot đã chiếu
 * riêng cho từng người + các event để hiển thị animation.
 */
import type { GameAction, PlayerView, RuleOverrides, RuleSet, ViewEvent } from '@meo-no/engine';

type DistributiveOmit<T, K extends keyof any> = T extends unknown ? Omit<T, K> : never;
export type Intent = DistributiveOmit<GameAction, 'playerId'>;

export const PROTOCOL_VERSION = 1;

// ---------- Client → Server ----------
export type C2S =
  | { t: 'hello'; token?: string; name: string; protocol: number }
  | { t: 'create_room'; maxPlayers: number; isPublic: boolean; rules: RuleOverrides }
  /** Chủ phòng đổi ở phòng chờ: công khai / riêng tư (ổ khoá), số ghế mở (khoá bớt ghế). */
  | { t: 'set_room'; isPublic?: boolean; maxPlayers?: number }
  | { t: 'join_room'; code: string }
  | { t: 'quick_match' }
  | { t: 'leave_room' }
  /** Bỏ cuộc giữa ván nhưng vẫn ở lại phòng (chờ ván sau ở phòng chờ). */
  /** Rời bàn giữa ván về phòng chờ (away=true: máy chơi thay như mất kết nối) / quay lại bàn tự chơi tiếp (away=false). */
  | { t: 'step_away'; away: boolean }
  | { t: 'set_ready'; ready: boolean }
  | { t: 'add_bot' }
  | { t: 'remove_bot'; playerId: string }
  /** Chủ phòng đổi luật chơi (ở phòng chờ) — luật đầy đủ như lúc tạo phòng. */
  | { t: 'set_rules'; rules: RuleOverrides }
  /** Chủ phòng đổi độ thông minh của máy (ở phòng chờ). */
  | { t: 'start_game' }
  /** requestId: chống gửi lặp; expectedVersion: chống action cũ. */
  | { t: 'action'; requestId: string; expectedVersion: number; action: Intent }
  | { t: 'return_to_lobby' }
  | { t: 'sync' }
  | { t: 'ping' };

// ---------- Server → Client ----------
/** Trạng thái người chơi trong phòng (theo mục 6.2 tài liệu). */
export type RoomPlayerStatus = 'WAITING' | 'READY' | 'PLAYING' | 'DISCONNECTED' | 'ELIMINATED' | 'WINNER' | 'LEFT';

export interface RoomPlayerInfo {
  id: string;
  name: string;
  status: RoomPlayerStatus;
  online: boolean;
  isBot: boolean;
  isHost: boolean;
  /** Mất kết nối giữa ván và máy đang chơi thay. */
  autopilot?: boolean;
}

export interface RoomInfo {
  code: string;
  hostId: string;
  isPublic: boolean;
  maxPlayers: number;
  status: 'LOBBY' | 'PLAYING' | 'FINISHED';
  rules: RuleSet;
  players: RoomPlayerInfo[];
  gameId: string | null;
  /** Ván đã kết thúc: thời điểm (giờ server) phòng tự quay về phòng chờ. */
  lobbyAt?: number | null;
}

export type ErrorCode =
  | 'BAD_REQUEST'
  | 'NOT_IN_ROOM'
  | 'ALREADY_IN_ROOM'
  | 'ROOM_NOT_FOUND'
  | 'ROOM_FULL'
  | 'ROOM_IN_PROGRESS'
  | 'NOT_HOST'
  | 'CANNOT_START'
  | 'NO_GAME'
  | 'INTERNAL'
  | string; // + mã lỗi luật từ engine (RuleErrorCode)

export type S2C =
  | { t: 'welcome'; playerId: string; token: string; name: string; serverNow: number }
  /** ROOM_UPDATED: danh sách người chơi, trạng thái online, chủ phòng… */
  | { t: 'room'; room: RoomInfo }
  | { t: 'room_left'; reason: 'left' | 'kicked' | 'closed' }
  /**
   * Snapshot ván + event mới. seq tăng dần theo ván (gameId); client bỏ qua seq cũ.
   * Mỗi message đều chứa view đầy đủ nên mất một message cũng không lệch trạng thái.
   */
  | { t: 'game'; gameId: string; seq: number; view: PlayerView; events: ViewEvent[]; serverNow: number }
  | { t: 'ack'; requestId: string; ok: true }
  | { t: 'ack'; requestId: string; ok: false; code: ErrorCode; message: string }
  | { t: 'error'; code: ErrorCode; message: string }
  | { t: 'pong'; serverNow: number };
