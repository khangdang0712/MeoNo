/** Nhận biết thiết bị / trình duyệt — dùng chung cho cảnh báo Zalo, cài app (PWA)… */

/** Trình duyệt nhúng trong ứng dụng chat (vuốt mép trái dễ làm đóng trang, không cài app được). */
export function detectInApp(): string | null {
  const ua = navigator.userAgent;
  if (/Zalo/i.test(ua)) return 'Zalo';
  if (/Messenger|FB_IAB|FBAN|FBAV/i.test(ua)) return 'Messenger / Facebook';
  if (/Instagram/i.test(ua)) return 'Instagram';
  if (/\bLine\//i.test(ua)) return 'LINE';
  return null;
}

export const isAndroid = () => /Android/i.test(navigator.userAgent);

/** iPhone / iPad (iPadOS báo là Mac nhưng có màn hình cảm ứng). */
export const isIOS = () => /iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/** Đang chạy như app đã cài (mở từ biểu tượng trên màn hình chính). */
export const isStandalone = () =>
  matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
