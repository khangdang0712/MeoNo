import { useEffect } from 'react';

/**
 * Giữ màn hình sáng khi `active` (đang trong ván): điện thoại tự tắt màn hình lúc chờ người khác
 * → rớt kết nối, máy phải chơi thay. Trình duyệt tự nhả khoá khi ẩn trang → quay lại thì xin lại.
 */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let alive = true;
    const acquire = () => {
      if (document.visibilityState !== 'visible') return;
      navigator.wakeLock
        .request('screen')
        .then((l) => (alive ? (lock = l) : void l.release()))
        .catch(() => {
          /* không được phép (vd chế độ tiết kiệm pin) — bỏ qua */
        });
    };
    acquire();
    document.addEventListener('visibilitychange', acquire);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', acquire);
      void lock?.release().catch(() => undefined);
    };
  }, [active]);
}

/** Khi `active` mà đang ở tab khác: đổi tiêu đề tab thành `text` để người chơi biết mà quay lại. */
export function useTitleAlert(active: boolean, text: string) {
  useEffect(() => {
    if (!active || !document.hidden) return;
    const original = document.title;
    document.title = text;
    const back = () => {
      if (!document.hidden) document.title = original;
    };
    document.addEventListener('visibilitychange', back);
    return () => {
      document.removeEventListener('visibilitychange', back);
      document.title = original;
    };
  }, [active, text]);
}
