/** Cấu hình nhẹ của chế độ chơi với máy — tách khỏi local.ts (tải động) để phòng chờ dùng mà không kéo cả phiên chơi vào. */

export const BOT_NAMES = ['Bé Na', 'Chú Tũn', 'Cô Mimi', 'Anh Bơ'];
/** Mã người chơi thật trong ván local (avatar ở phòng chờ và trong ván khớp nhau). */
export const LOCAL_ME_ID = 'you';
/** Mã máy thứ i (từ 0) — dùng chung cho phòng chờ và ván local. */
export const localBotId = (i: number) => `bot${i + 1}`;

export type BotSpeed = 'slow' | 'normal' | 'fast';
/** Hệ số nhân thời gian chờ của bot. */
export const SPEED_FACTOR: Record<BotSpeed, number> = { slow: 1.6, normal: 1, fast: 0.5 };
export const SPEED_OPTIONS: [BotSpeed, string][] = [
  ['slow', 'Chậm'],
  ['normal', 'Vừa'],
  ['fast', 'Nhanh'],
];
