export interface ServerOptions {
  port: number;
  host: string;
  /** Thư mục lưu trạng thái (phòng, ván, session) để khôi phục sau khi restart. null = không lưu. */
  dataDir: string | null;
  /** Thư mục client đã build để phục vụ tĩnh. null = không phục vụ. */
  staticDir: string | null;
  /** Mất kết nối ở phòng chờ quá thời gian này → bị đưa ra khỏi phòng. */
  lobbyGraceMs: number;
  /** Mất kết nối giữa ván quá thời gian này → xử thua (rời ván). Chỉ dùng khi tắt autopilotAfterMs. */
  forfeitAfterMs: number;
  /**
   * Mất kết nối giữa ván quá thời gian này → máy (bot) chơi thay cho tới khi người đó quay lại, không xử thua.
   * 0 = tắt (dùng luật xử thua forfeitAfterMs).
   */
  autopilotAfterMs: number;
  /** Sau khi server khởi động lại, mọi deadline đang chạy được gia hạn tối thiểu thêm chừng này. */
  restartGraceMs: number;
  /** Bot "suy nghĩ" ngẫu nhiên trong khoảng [min, max] ms (cửa sổ Chặn và các pha lựa chọn dùng khoảng riêng theo tỉ lệ). */
  botDelayMs: [number, number];
  /** Hệ số thời gian bot chờ hiệu ứng (nổ, lá bay…) chạy xong trên màn hình người chơi; 0 = không chờ (dùng trong test). */
  botPaceScale: number;
  heartbeatMs: number;
  /** Ván kết thúc được chừng này thì phòng tự quay về phòng chờ (để xem bảng kết quả). 0 = không tự về. */
  autoLobbyMs: number;
}

export const DEFAULT_OPTIONS: ServerOptions = {
  port: 8787,
  host: '0.0.0.0',
  dataDir: null,
  staticDir: null,
  lobbyGraceMs: 30_000,
  forfeitAfterMs: 90_000,
  autopilotAfterMs: 5_000,
  restartGraceMs: 20_000,
  botDelayMs: [1500, 2600],
  botPaceScale: 1,
  heartbeatMs: 15_000,
  autoLobbyMs: 8_000,
};

export function optionsFromEnv(env: Record<string, string | undefined>): Partial<ServerOptions> {
  const num = (k: string) => (env[k] !== undefined && env[k] !== '' ? Number(env[k]) : undefined);
  const o: Partial<ServerOptions> = {};
  if (num('PORT') !== undefined) o.port = num('PORT');
  if (env.HOST) o.host = env.HOST;
  if (env.DATA_DIR !== undefined) o.dataDir = env.DATA_DIR || null;
  if (env.STATIC_DIR !== undefined) o.staticDir = env.STATIC_DIR || null;
  if (num('LOBBY_GRACE_MS') !== undefined) o.lobbyGraceMs = num('LOBBY_GRACE_MS');
  if (num('FORFEIT_AFTER_MS') !== undefined) o.forfeitAfterMs = num('FORFEIT_AFTER_MS');
  if (num('AUTOPILOT_AFTER_MS') !== undefined) o.autopilotAfterMs = num('AUTOPILOT_AFTER_MS');
  if (num('RESTART_GRACE_MS') !== undefined) o.restartGraceMs = num('RESTART_GRACE_MS');
  return o;
}
