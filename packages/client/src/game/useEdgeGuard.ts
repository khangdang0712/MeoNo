import { useEffect, useRef } from 'react';

/** Bề rộng dải mép trái (px) bị chặn vuốt (hẹp để không cản chạm vào lá bài khi bàn đang xoay sẵn — mép trái lúc đó là đáy bàn) — chỗ trình duyệt trong Zalo / Messenger bắt cử chỉ "quay lại / đóng". */
const EDGE = 16;

/**
 * Giữ người chơi ở lại bàn khi lỡ tay vuốt "quay lại":
 * - Chặn chạm bắt đầu sát mép trái (nhiều trình duyệt nhúng dùng cử chỉ này để quay lại / đóng trang).
 * - Đặt sẵn một mục lịch sử giả: cử chỉ / nút "quay lại" chỉ bỏ mục giả đó (sự kiện popstate) → ta đặt lại
 *   ngay và hỏi xác nhận thay vì rời trang.
 * Không chặn được cử chỉ đóng hẳn trình duyệt nhúng của một số ứng dụng (do ứng dụng xử lý, trang web không can thiệp được).
 */
export function useEdgeGuard(onBack: () => void) {
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  useEffect(() => {
    const touch = (e: TouchEvent) => {
      const t = e.touches[0];
      if (t && t.clientX < EDGE && e.cancelable) e.preventDefault();
    };
    window.addEventListener('touchstart', touch, { passive: false, capture: true });

    // Mục lịch sử giả (cùng URL). Đã có sẵn (vào lại bàn, React StrictMode mount 2 lần) thì không đặt thêm.
    const isGuard = (st: unknown) => !!(st as { meoNoGuard?: boolean } | null)?.meoNoGuard;
    if (!isGuard(history.state)) history.pushState({ meoNoGuard: true }, '');
    const pop = () => {
      history.pushState({ meoNoGuard: true }, '');
      onBackRef.current();
    };
    window.addEventListener('popstate', pop);
    return () => {
      window.removeEventListener('touchstart', touch, { capture: true });
      window.removeEventListener('popstate', pop);
      // Để lại mục giả khi rời bàn: cùng URL nên lần "quay lại" kế tiếp ở màn khác không làm gì lạ.
    };
  }, []);
}
