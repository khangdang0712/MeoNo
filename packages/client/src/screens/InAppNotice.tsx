import { useState } from 'react';

/** Trình duyệt nhúng trong ứng dụng chat (vuốt mép trái dễ làm đóng trang, mất ván). */
function detectInApp(): string | null {
  const ua = navigator.userAgent;
  if (/Zalo/i.test(ua)) return 'Zalo';
  if (/Messenger|FB_IAB|FBAN|FBAV/i.test(ua)) return 'Messenger / Facebook';
  if (/Instagram/i.test(ua)) return 'Instagram';
  if (/\bLine\//i.test(ua)) return 'LINE';
  return null;
}

const isAndroid = () => /Android/i.test(navigator.userAgent);

/** Link mở trang hiện tại bằng Chrome trên Android (intent://). */
function chromeIntentUrl(): string {
  const { host, pathname, search, hash } = location;
  return `intent://${host}${pathname}${search}${hash}#Intent;scheme=${location.protocol.replace(':', '')};package=com.android.chrome;end`;
}

/**
 * Cảnh báo khi mở game trong Zalo / Messenger: cử chỉ vuốt từ mép trái của các ứng dụng này có thể
 * đóng trang và đưa về cuộc trò chuyện — nên mở bằng Chrome / Safari.
 */
export function InAppNotice() {
  const [app] = useState(detectInApp);
  const [hidden, setHidden] = useState(false);
  if (!app || hidden) return null;
  return (
    <div className="inapp-notice" role="note">
      <div>
        <b>Bạn đang mở game trong {app}.</b> Lỡ vuốt từ mép màn hình có thể bị thoát về cuộc trò chuyện.{' '}
        {isAndroid() ? 'Nên mở bằng Chrome để chơi ổn định hơn.' : 'Nên bấm nút ⋯ (hoặc biểu tượng la bàn) rồi chọn "Mở bằng Safari / trình duyệt".'}
        <span className="muted small"> Nếu lỡ thoát, máy sẽ tạm chơi thay; mở lại link là vào lại đúng chỗ ngồi.</span>
      </div>
      <div className="row-gap">
        {isAndroid() && (
          <a className="btn btn-primary btn-sm" href={chromeIntentUrl()}>
            Mở bằng Chrome
          </a>
        )}
        <button className="btn btn-ghost btn-sm" onClick={() => setHidden(true)}>
          Để sau
        </button>
      </div>
    </div>
  );
}
