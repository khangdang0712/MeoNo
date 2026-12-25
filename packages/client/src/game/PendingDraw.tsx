import { useLayoutEffect, useRef, type CSSProperties } from 'react';
import { CardBack } from './Card';
import type { Rect } from './Flights';

/** Thời gian lá úp bay từ cọc tới chỗ chờ trên tay bài (ms) — ngắn để bấm là thấy phản hồi ngay. */
export const PENDING_FLY_MS = 240;

/**
 * Lá úp "đón trước" khi đã ra lệnh rút nhưng server chưa trả lời (online có độ trễ mạng):
 * bay ngay từ cọc / chỗ thả tới sát trên tay bài rồi lắc nhẹ chờ. Server trả về thì lá thật
 * bay tiếp (và lật mặt) từ đúng chỗ này → liền mạch, không có khoảng "đứng hình".
 */
export function PendingDraw({ from, to }: { from: Rect; to: Rect }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    ref.current?.animate(
      [
        { transform: `translate(${from.x}px, ${from.y}px) scale(${from.w / to.w})` },
        { transform: `translate(${to.x}px, ${to.y}px) scale(1)` },
      ],
      { duration: PENDING_FLY_MS, easing: 'cubic-bezier(.25,.8,.3,1.12)', fill: 'both' },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div ref={ref} className="draw-pending" style={{ '--pending-w': `${to.w}px`, transform: `translate(${to.x}px, ${to.y}px)` } as CSSProperties} aria-hidden="true">
      <CardBack />
    </div>
  );
}
