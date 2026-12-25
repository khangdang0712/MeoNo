import { useState } from 'react';
import { Modal } from '../game/Modals';
import { usePwaInstall } from '../pwa';
import { detectInApp } from '../utils/device';

/**
 * Nút "Cài app" trên trang chủ: Chrome/Android hiện hộp thoại cài ngay; iPhone hiện hướng dẫn
 * "Chia sẻ → Thêm vào MH chính"; trong Zalo/Messenger nhắc mở bằng Safari/Chrome để cài.
 * Đã cài (đang chạy như app) hoặc trình duyệt không hỗ trợ thì không hiện gì.
 */
export function InstallApp() {
  const { mode, install } = usePwaInstall();
  const [help, setHelp] = useState(false);
  if (!mode) return null;
  return (
    <>
      <button className="btn btn-ghost btn-install" onClick={() => (mode === 'prompt' ? void install() : setHelp(true))}>
        📲 Cài app lên máy
      </button>
      {help && (
        <Modal title="Cài Mèo Nổ như app" onClose={() => setHelp(false)}>
          {mode === 'ios' ? (
            <ol className="install-steps">
              <li>
                Bấm nút <b>Chia sẻ</b> <span aria-hidden="true">⎋</span> ở thanh dưới của Safari (hình ô vuông có mũi tên đi lên).
              </li>
              <li>
                Kéo xuống, chọn <b>Thêm vào MH chính</b> (Add to Home Screen).
              </li>
              <li>
                Bấm <b>Thêm</b>. Biểu tượng mèo 🐱 hiện trên màn hình chính — mở là chơi toàn màn hình như app.
              </li>
            </ol>
          ) : (
            <p>
              Trình duyệt trong <b>{detectInApp()}</b> không cài app được. Bấm <b>⋯</b> ở góc trên rồi chọn <b>Mở bằng trình duyệt</b> (Safari / Chrome), sau đó bấm lại
              nút <b>📲 Cài app lên máy</b>.
            </p>
          )}
          <button className="btn btn-primary" onClick={() => setHelp(false)}>
            Đã hiểu
          </button>
        </Modal>
      )}
    </>
  );
}
