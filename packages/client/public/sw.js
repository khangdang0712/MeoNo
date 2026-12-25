/*
 * Service worker của Mèo Nổ (PWA).
 * - Trang (HTML): mạng trước, mất mạng thì dùng bản đã lưu → luôn lấy bản mới nhất khi có mạng.
 * - File trong /assets/ (tên có mã băm, không bao giờ đổi nội dung): lưu một lần, dùng lại mãi → mở app nhanh,
 *   và CHƠI VỚI MÁY ĐƯỢC KHI KHÔNG CÓ MẠNG (engine + bot chạy ngay trên máy).
 * - WebSocket (/ws), /health và các request khác không đụng tới.
 * Đổi CACHE khi cần xoá sạch bộ đệm cũ ở máy người chơi.
 */
const CACHE = 'meo-no-v1';
const SHELL = ['/', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png', '/apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || url.pathname === '/ws' || url.pathname === '/health') return;

  // Trang: mạng trước, lưu lại bản mới; mất mạng → bản đã lưu (vẫn mở được app để chơi với máy)
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('/', copy));
          return res;
        })
        .catch(() => caches.match('/')),
    );
    return;
  }

  // File tĩnh: có trong bộ đệm thì dùng luôn, chưa có thì tải rồi lưu
  e.respondWith(
    caches.match(req).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok && (url.pathname.startsWith('/assets/') || SHELL.includes(url.pathname))) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        }),
    ),
  );
});
