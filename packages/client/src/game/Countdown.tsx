import { secondsLeft, useNow } from './useNow';

/** Thanh đếm ngược theo deadline của server (đã bù chênh lệch đồng hồ). */
export function Countdown({ deadline, total, offset, compact }: { deadline: number | null; total: number; offset: number; compact?: boolean }) {
  const now = useNow(offset, deadline !== null);
  if (deadline === null || total <= 0) return null;
  const left = Math.max(0, deadline - now);
  const pct = Math.min(100, (left / total) * 100);
  return (
    <div className={`countdown ${left < 5000 ? 'is-urgent' : ''} ${compact ? 'is-compact' : ''}`} role="timer" aria-label={`Còn ${secondsLeft(deadline, now)} giây`}>
      <div className="countdown-bar" style={{ width: `${pct}%` }} />
      <span className="countdown-text">{secondsLeft(deadline, now)}s</span>
    </div>
  );
}
