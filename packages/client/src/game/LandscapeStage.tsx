import { useEffect, type ReactNode } from 'react';
import { useRotatedStage } from './stage';

/**
 * "Sân khấu" nằm ngang dùng chung cho bàn chơi và phòng chờ. Điện thoại cầm dọc (kể cả trình duyệt trong Zalo / Messenger bị khoá dọc):
 * cả bàn được xoay sẵn 90° (xem stage.ts) để người chơi chỉ cần cầm ngang máy — không cần trình duyệt cho phép xoay.
 * Mọi màn đều đặt trong Stage để cả app thống nhất một chiều (không màn ngang, màn dọc lẫn lộn).
 * scroll: màn có nội dung dài (thiết lập, bộ sưu tập lá) → cuộn bên trong sân khấu.
 */
export function Stage({ children, scroll = false }: { children: ReactNode; scroll?: boolean }) {
  useRotatedStage();
  // Android Chrome: chạm đầu tiên thử vào toàn màn hình + khoá ngang (trình duyệt chỉ cho làm việc này sau một cú chạm)
  useEffect(() => {
    if (!matchMedia('(pointer: coarse)').matches) return;
    const once = () => void lockLandscape();
    window.addEventListener('pointerdown', once, { once: true, capture: true });
    return () => window.removeEventListener('pointerdown', once, { capture: true });
  }, []);
  return <div className={`game-stage ${scroll ? 'is-scroll' : ''}`}>{children}</div>;
}

async function lockLandscape() {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen?.();
    await (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape');
  } catch {
    /* trình duyệt không hỗ trợ (iPhone) → người chơi tự xoay máy */
  }
}
