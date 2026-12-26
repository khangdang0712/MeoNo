import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Pills, Toggle } from '../screens/Settings';
import { getMusicTrack, isMusicOn, onMusicChange, setMusicOn, setMusicTrack, TRACKS, type MusicTrack } from './music';
import { isMuted, onMuteChange, setMuted } from './sound';

/** Trạng thái nhạc nền (bật/tắt + bài đang chọn) — cập nhật khi thay đổi ở bất kỳ đâu. */
function useMusic() {
  const on = useSyncExternalStore(onMusicChange, isMusicOn);
  const track = useSyncExternalStore(onMusicChange, getMusicTrack);
  return { on, track };
}

/** Bài nhạc trong menu: biểu tượng + tên ngắn. */
const TRACK_OPTIONS: [MusicTrack, string][] = [
  ['bossa', '☕ Bossa'],
  ['chip', '👾 8-bit'],
];

/** Nút bật/tắt nhạc nền. className để đặt trong HUD bàn chơi hoặc nổi ở góc màn hình. */
export function MusicToggle({ className = '' }: { className?: string }) {
  const { on } = useMusic();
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
  const { on: music, track } = useMusic();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => onMuteChange(setMutedState), []);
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
          {/* Chọn bài nhạc nền: đổi là chuyển êm sang bài mới */}
          <div className={`sound-track ${muted || !music ? 'is-disabled' : ''}`} title={TRACKS[track].name}>
            <Pills label="Bài nhạc nền" value={track} options={TRACK_OPTIONS} onChange={setMusicTrack} />
          </div>
        </div>
      )}
    </div>
  );
}
