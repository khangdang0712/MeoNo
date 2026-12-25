import { useEffect, useRef, useState } from 'react';
import { Toggle } from '../screens/Settings';
import { isMusicOn, onMusicChange, setMusicOn } from './music';
import { isMuted, onMuteChange, setMuted } from './sound';

/** Nút bật/tắt nhạc nền. className để đặt trong HUD bàn chơi hoặc nổi ở góc màn hình. */
export function MusicToggle({ className = '' }: { className?: string }) {
  const [on, setOn] = useState(isMusicOn());
  useEffect(() => onMusicChange(setOn), []);
  return (
    <button
      className={`${className} ${on ? '' : 'is-off'}`}
      onClick={() => setMusicOn(!on)}
      aria-label={on ? 'Tắt nhạc nền' : 'Bật nhạc nền'}
      aria-pressed={on}
      title={on ? 'Tắt nhạc nền' : 'Bật nhạc nền'}
    >
      🎵
    </button>
  );
}

/**
 * Một nút âm thanh duy nhất trong bàn chơi: bấm mở bảng nhỏ với 2 công tắc Hiệu ứng / Nhạc nền.
 * Biểu tượng: 🔊 có tiếng, 🔇 tắt hết hiệu ứng (tắt hiệu ứng là tắt luôn nhạc).
 */
export function SoundMenu({ className = '' }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const [muted, setMutedState] = useState(isMuted());
  const [music, setMusic] = useState(isMusicOn());
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => onMuteChange(setMutedState), []);
  useEffect(() => onMusicChange(setMusic), []);
  // Bấm ra ngoài thì đóng
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', close, true);
    return () => window.removeEventListener('pointerdown', close, true);
  }, [open]);
  return (
    <div className="sound-menu" ref={ref}>
      <button
        className={`${className} ${muted ? 'is-off' : ''}`}
        onClick={() => setOpen((o) => !o)}
        aria-label="Âm thanh"
        aria-expanded={open}
        title="Âm thanh"
      >
        {muted ? '🔇' : '🔊'}
      </button>
      {open && (
        <div className="sound-pop" role="dialog" aria-label="Âm thanh">
          <label className="sound-row">
            <span>🔔 Hiệu ứng</span>
            <Toggle label="Âm thanh hiệu ứng" checked={!muted} onChange={(on) => setMuted(!on)} />
          </label>
          <label className={`sound-row ${muted ? 'is-disabled' : ''}`}>
            <span>🎵 Nhạc nền</span>
            <Toggle label="Nhạc nền" checked={music && !muted} onChange={(on) => (muted ? undefined : setMusicOn(on))} />
          </label>
        </div>
      )}
    </div>
  );
}
