import { useEffect, useState } from 'react';
import { detectInApp, isIOS, isStandalone } from './utils/device';

/** Sự kiện trình duyệt (Chrome / Edge / Android) bắn ra khi trang đủ điều kiện cài như app. */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** Bắt sớm (trước khi React vẽ) — sự kiện chỉ bắn một lần lúc tải trang. */
let deferred: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((f) => f());

/**
 * Gọi một lần lúc khởi động: đăng ký service worker (chỉ bản build thật — bản dev không cache để khỏi lẫn code cũ)
 * và giữ lại sự kiện "có thể cài app" để hiện nút Cài app.
 */
export function setupPwa() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // tự hiện nút của mình thay vì thanh gợi ý mặc định
    deferred = e as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    notify();
  });
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        /* không đăng ký được (vd http không an toàn) — game vẫn chạy bình thường */
      });
    });
  }
}

/** Cách cài app phù hợp với trình duyệt hiện tại. */
export type InstallMode =
  | 'prompt' // Chrome / Edge / Android: bấm là hiện hộp thoại cài
  | 'ios' // Safari iPhone/iPad: phải tự bấm Chia sẻ → Thêm vào MH chính
  | 'in-app' // Zalo / Messenger…: không cài được, phải mở bằng Safari / Chrome
  | null; // đã cài rồi, hoặc trình duyệt không hỗ trợ

export function usePwaInstall(): { mode: InstallMode; install: () => Promise<void> } {
  const [, force] = useState(0);
  useEffect(() => {
    const f = () => force((n) => n + 1);
    listeners.add(f);
    return () => {
      listeners.delete(f);
    };
  }, []);
  let mode: InstallMode = null;
  if (!isStandalone()) {
    if (detectInApp()) mode = 'in-app';
    else if (deferred) mode = 'prompt';
    else if (isIOS()) mode = 'ios';
  }
  const install = async () => {
    if (!deferred) return;
    await deferred.prompt();
    await deferred.userChoice;
    deferred = null;
    notify();
  };
  return { mode, install };
}
