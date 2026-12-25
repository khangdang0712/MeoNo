import { useEffect, useState } from 'react';
import type { Rect } from './Flights';

/**
 * Điện thoại đang cầm dọc (hoặc trình duyệt trong Zalo / Messenger bị khoá dọc): bàn chơi được XOAY SẴN 90°
 * bằng CSS (lớp `rotated` trên <html>) để người chơi chỉ cần cầm ngang máy. Trong chế độ này, các phần tử
 * `position: fixed` của bàn (lá bay, lá đang kéo, hộp thoại) nằm trong hệ toạ độ của "sân khấu" đã xoay,
 * nên mọi toạ độ lấy từ getBoundingClientRect / clientX phải đổi sang hệ đó.
 *
 * Phép xoay: sân khấu rộng = chiều cao màn hình, cao = chiều rộng màn hình, xoay 90° theo chiều kim đồng hồ.
 * Điểm (x', y') trên sân khấu ↔ điểm (X, Y) trên màn hình: X = W − y', Y = x' (W = chiều rộng màn hình).
 */
const PORTRAIT_PHONE = '(orientation: portrait) and (pointer: coarse) and (max-width: 900px)';

/** Điện thoại xoay ngang thật: màn hình thấp. */
const LANDSCAPE_PHONE = '(orientation: landscape) and (max-height: 500px)';

export const isRotated = () => typeof document !== 'undefined' && document.documentElement.classList.contains('rotated');

export function toStageRect(r: DOMRect): Rect {
  if (!isRotated()) return { x: r.left, y: r.top, w: r.width, h: r.height };
  return { x: r.top, y: window.innerWidth - r.right, w: r.height, h: r.width };
}

export function toStagePoint(x: number, y: number): { x: number; y: number } {
  if (!isRotated()) return { x, y };
  return { x: y, y: window.innerWidth - x };
}

/**
 * Lớp `compact` trên <html> = bố cục điện thoại (lá to, thảm gọn, nút góc ngắn…). Bật khi điện thoại xoay ngang thật
 * HOẶC bàn chơi đang xoay sẵn bằng CSS → chỉ cần MỘT bộ quy tắc CSS `html.compact` cho cả hai trường hợp.
 */
export function syncCompact() {
  document.documentElement.classList.toggle('compact', matchMedia(LANDSCAPE_PHONE).matches || isRotated());
}

/** Gọi một lần lúc khởi động (trước khi vẽ) để theo dõi xoay máy. */
export function watchCompact() {
  syncCompact();
  matchMedia(LANDSCAPE_PHONE).addEventListener('change', syncCompact);
}

/** Bật chế độ xoay sẵn khi bàn chơi đang hiển thị trên điện thoại cầm dọc. */
export function useRotatedStage(): boolean {
  const [rotated, setRotated] = useState(() => matchMedia(PORTRAIT_PHONE).matches);
  useEffect(() => {
    const mq = matchMedia(PORTRAIT_PHONE);
    const root = document.documentElement;
    const apply = () => {
      root.style.setProperty('--screen-w', `${window.innerWidth}px`);
      root.style.setProperty('--screen-h', `${window.innerHeight}px`);
      root.classList.toggle('rotated', mq.matches);
      syncCompact();
      setRotated(mq.matches);
    };
    apply();
    mq.addEventListener('change', apply);
    window.addEventListener('resize', apply);
    return () => {
      mq.removeEventListener('change', apply);
      window.removeEventListener('resize', apply);
      root.classList.remove('rotated');
      syncCompact();
    };
  }, []);
  return rotated;
}
