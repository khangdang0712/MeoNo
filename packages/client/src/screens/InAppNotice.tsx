import { useState } from 'react';
import { detectInApp, isAndroid } from '../utils/device';

/** Link mở trang hiện tại bằng Chrome trên Android (intent://). */
function chromeIntentUrl(): string {
  const { host, pathname, search, hash } = location;
  return `intent://${host}${pathname}${search}${hash}#Intent;scheme=${location.protocol.replace(':', '')};package=com.android.chrome;end`;
}

/** Đã bấm ✕: không hiện lại nữa (lưu trên máy). */
const DISMISS_KEY = 'meo-no:inapp-notice-off';
const isDismissed = () => {
  try {
    return localStorage.getItem(DISMISS_KEY) === '1';
  } catch {
    return false;
  }
};

/**
 * Nhắc khi mở game trong Zalo / Messenger (cử chỉ vuốt từ mép có thể đóng trang, đưa về cuộc trò chuyện):
 * một dải nhỏ ở cuối màn, bấm vào mới hiện hướng dẫn mở bằng Safari / Chrome; ✕ là ẩn hẳn.
 * Đặt bên trong màn nằm ngang (LandscapeStage) để xoay cùng màn.
 */
export function InAppNotice() {
  const [app] = useState(detectInApp);
  const [hidden, setHidden] = useState(isDismissed);
  const [open, setOpen] = useState(false);
  if (!app || hidden) return null;
  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      /* bỏ qua */
    }
    setHidden(true);
  };
  return (
    <div className={`inapp-notice ${open ? 'is-open' : ''}`} role="note">
      <button className="inapp-notice-main" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        🧭 Mở bằng {isAndroid() ? 'Chrome' : 'Safari'} để chơi ổn định hơn {open ? '▴' : 'ⓘ'}
      </button>
      {open && (
        <div className="inapp-notice-more">
          {isAndroid() ? (
            <a className="btn btn-primary btn-sm" href={chromeIntentUrl()}>
              Mở bằng Chrome
            </a>
          ) : (
            <span>Bấm nút ⋯ ở góc trên rồi chọn "Mở bằng Safari / trình duyệt".</span>
          )}
          <span className="muted"> Đang mở trong {app}: lỡ vuốt từ mép có thể thoát về cuộc trò chuyện (máy tạm chơi thay; mở lại link là vào lại đúng chỗ).</span>
        </div>
      )}
      <button className="inapp-notice-close" onClick={dismiss} aria-label="Ẩn nhắc nhở này">
        ✕
      </button>
    </div>
  );
}
