import { StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { startMusicOnFirstGesture } from './game/music';
import { watchCompact } from './game/stage';
import './styles.css';

// Nhạc nền chill: bắt đầu sau cú chạm / phím bấm đầu tiên (quy định phát âm thanh của trình duyệt)
startMusicOnFirstGesture();
// Bố cục điện thoại (html.compact) — bật trước khi vẽ để khỏi nháy bố cục máy tính
watchCompact();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* Màn hình chờ khi đang tải phần bàn chơi / bộ sưu tập lá (tách code) */}
    <Suspense
      fallback={
        <div className="app-loading" role="status">
          <span className="app-loading-paw" aria-hidden="true">🐾</span>
          Đang tải…
        </div>
      }
    >
      <App />
    </Suspense>
  </StrictMode>,
);
