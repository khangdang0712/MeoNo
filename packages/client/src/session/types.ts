import type { GameAction, PlayerView, ViewEvent } from '@meo-no/engine';

type DistributiveOmit<T, K extends keyof any> = T extends unknown ? Omit<T, K> : never;
/** Ý định của người chơi (server tự gắn playerId). */
export type Intent = DistributiveOmit<GameAction, 'playerId'>;

export interface LogEntry {
  id: number;
  text: string;
  tone: 'info' | 'good' | 'bad' | 'me';
}

export interface SessionSnapshot {
  view: PlayerView | null;
  log: LogEntry[];
  /** Lô event mới nhất — UI dùng để chạy animation/âm thanh, không dùng để suy luận trạng thái. */
  lastBatch: { id: number; events: ViewEvent[] };
  /** serverNow − Date.now(), để hiển thị đồng hồ đếm ngược đúng. */
  clockOffset: number;
  /** playerId → còn kết nối hay không (chỉ có ở chế độ online). */
  presence: Record<string, boolean>;
  /** playerId đang mất kết nối và được máy chơi thay (chỉ có ở chế độ online). */
  autopilot?: Record<string, boolean>;
}

export interface GameSession {
  kind: 'local' | 'online';
  myId: string;
  getSnapshot(): SessionSnapshot;
  subscribe(fn: () => void): () => void;
  /** Gửi ý định; Promise bị reject với Error(message tiếng Việt) nếu server từ chối. */
  send(intent: Intent): Promise<void>;
}
