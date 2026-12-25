import { fileURLToPath } from 'node:url';
import { DEFAULT_OPTIONS, optionsFromEnv } from './options';
import { startServer } from './server';

const here = fileURLToPath(new URL('.', import.meta.url));
const env = optionsFromEnv(process.env);
const port = env.port ?? DEFAULT_OPTIONS.port;
const server = await startServer({
  dataDir: `${here}../data`,
  staticDir: `${here}../../client/dist`,
  ...env,
}).catch((e: NodeJS.ErrnoException) => {
  if (e.code === 'EADDRINUSE') {
    console.error(`Cổng ${port} đang được một tiến trình khác dùng.`);
    console.error(`→ Dừng tiến trình đó, hoặc chạy trên cổng khác, ví dụ: PORT=${port + 1} npm start`);
  } else {
    console.error('Không khởi động được server:', e);
  }
  process.exit(1);
});
console.log(`Mèo Nổ server: http://localhost:${server.port}  (WebSocket /ws)`);
const autopilotMs = env.autopilotAfterMs ?? DEFAULT_OPTIONS.autopilotAfterMs;
console.log(
  `  dữ liệu: ${env.dataDir ?? `${here}../data`}  |  mất kết nối giữa ván ${
    autopilotMs > 0 ? `> ${autopilotMs / 1000}s = máy chơi thay` : `> ${(env.forfeitAfterMs ?? DEFAULT_OPTIONS.forfeitAfterMs) / 1000}s = xử thua`
  }`,
);

let stopping = false;
for (const sig of ['SIGINT', 'SIGTERM'] as const)
  process.on(sig, async () => {
    if (stopping) return;
    stopping = true;
    console.log('Đang lưu trạng thái và tắt server…');
    await server.close();
    process.exit(0);
  });
