import type { CardDefinition } from '@meo-no/engine';
import { useLayoutEffect, useRef } from 'react';
import { CardBackArt, CardFace } from './art';
import { toStageRect } from './stage';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Một lá bài "bay" trên màn hình: chỉ để trình diễn, không ảnh hưởng trạng thái ván. */
export interface Flight {
  id: number;
  from: Rect;
  to: Rect;
  /** Mặt bài; không có = bay úp. */
  face?: CardDefinition;
  /** Lật từ mặt sau sang mặt trước trong lúc bay (khi mình rút được lá). */
  flip?: boolean;
  delay: number;
  duration: number;
  /** Lá trên tay / trên chồng bỏ đang chờ lá bay đáp xuống thì mới hiện. */
  revealIid?: string;
  /** Điểm dừng giữa đường (giữa bàn): bay tới đây, phóng to, dừng `hold` ms rồi mới bay tiếp tới đích. */
  via?: Rect;
  hold?: number;
  /** Thời gian chặng từ điểm dừng tới đích (ms). */
  outDuration?: number;
  /** Chú thích hiện dưới lá trong lúc dừng giữa bàn, ví dụ "Bé Na: Vả 2 Cái". */
  caption?: string;
  /**
   * Bàn tay mèo (Cướp Bài): tay mèo vươn từ đích (người cướp) tới nguồn (người bị cướp), chộp lấy
   * lá bài rồi kéo về. `duration` là chặng kéo về.
   */
  paw?: boolean;
}

/** Thời gian vươn tay và chộp bài của hiệu ứng bàn tay mèo (ms). */
const PAW_REACH = 480;
const PAW_GRAB = 260;

export function rectOf(el: Element | null | undefined): Rect | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width === 0 || r.height === 0) return null;
  // Đổi sang toạ độ "sân khấu" (khác màn hình khi bàn chơi đang được xoay sẵn 90°)
  return toStageRect(r);
}

export const prefersReducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function FlightLayer({ flights, onFinish }: { flights: Flight[]; onFinish: (f: Flight) => void }) {
  return (
    <div className="flight-layer" aria-hidden="true">
      {flights.map((f) => (
        <FlightCard key={f.id} f={f} onFinish={onFinish} />
      ))}
    </div>
  );
}

function FlightCard({ f, onFinish }: { f: Flight; onFinish: (f: Flight) => void }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const caption = useRef<HTMLDivElement>(null);
  const paw = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = outer.current!;
    // Phần tử nằm sẵn ở đích; hoạt ảnh đi từ vị trí/kích thước nguồn về đích (tâm-tới-tâm).
    const off = (r: Rect) => ({ dx: r.x + r.w / 2 - (f.to.x + f.to.w / 2), dy: r.y + r.h / 2 - (f.to.y + f.to.h / 2), s: r.w / f.to.w });
    const a = off(f.from);
    let move: Animation;
    let total = f.duration;
    const extra: Animation[] = [];
    if (f.paw) {
      // Tay mèo vươn ra (lá chưa hiện) → chộp (lá hiện ra, tay bóp lại) → kéo lá về chỗ người cướp.
      total = PAW_REACH + PAW_GRAB + f.duration;
      const k1 = PAW_REACH / total;
      const k2 = (PAW_REACH + PAW_GRAB) / total;
      // Không thu nhỏ quá mức ở chỗ đối thủ (quạt bài rất nhỏ) để còn thấy rõ tay mèo và lá bài
      const at = `translate(${a.dx}px, ${a.dy}px) scale(${Math.max(a.s, 0.7)})`;
      move = el.animate(
        [
          { offset: 0, transform: 'translate(0px, 0px) scale(1)', easing: 'cubic-bezier(.3,.9,.4,1.1)' },
          { offset: k1, transform: at },
          { offset: (k1 + k2) / 2, transform: `${at} scale(0.92)` },
          { offset: k2, transform: at, easing: 'cubic-bezier(.55,0,.35,1)' },
          { offset: 1, transform: 'translate(0px, 0px) scale(1)' },
        ],
        { duration: total, delay: f.delay, fill: 'both' },
      );
      const card = inner.current;
      if (card)
        extra.push(
          card.animate(
            [
              { offset: 0, opacity: 0 },
              { offset: k1, opacity: 0 },
              { offset: Math.min(k1 + 0.04, k2), opacity: 1 },
              { offset: 1, opacity: 1 },
            ],
            { duration: total, delay: f.delay, fill: 'both' },
          ),
        );
      const pawEl = paw.current;
      if (pawEl)
        extra.push(
          pawEl.animate(
            [
              { offset: 0, opacity: 0, transform: 'translateY(30%) scale(0.8)' },
              { offset: 0.08, opacity: 1, transform: 'translateY(0) scale(1)' },
              { offset: k1, transform: 'translateY(0) scale(1.05)' },
              { offset: (k1 + k2) / 2, transform: 'translateY(6%) scale(0.88)' },
              { offset: k2, transform: 'translateY(4%) scale(0.95)' },
              { offset: 0.9, opacity: 1, transform: 'translateY(4%) scale(0.95)' },
              { offset: 1, opacity: 0, transform: 'translateY(30%) scale(0.85)' },
            ],
            { duration: total, delay: f.delay, fill: 'both' },
          ),
        );
    } else if (f.via) {
      // Bay ra giữa bàn → phóng to, dừng lại cho cả bàn thấy → thu nhỏ bay vào chồng bỏ.
      const m = off(f.via);
      const hold = f.hold ?? 800;
      const out = f.outDuration ?? 380;
      total = f.duration + hold + out;
      const k1 = f.duration / total;
      const k2 = (f.duration + hold) / total;
      move = el.animate(
        [
          { offset: 0, transform: `translate(${a.dx}px, ${a.dy}px) scale(${a.s}) rotate(-10deg)`, opacity: 0.9, easing: 'cubic-bezier(.2,.8,.3,1.15)' },
          { offset: k1, transform: `translate(${m.dx}px, ${m.dy}px) scale(${m.s}) rotate(0deg)`, opacity: 1 },
          { offset: k2, transform: `translate(${m.dx}px, ${m.dy}px) scale(${m.s * 1.03}) rotate(0deg)`, opacity: 1, easing: 'cubic-bezier(.5,0,.75,0)' },
          { offset: 1, transform: 'translate(0px, 0px) scale(1) rotate(0deg)', opacity: 1 },
        ],
        { duration: total, delay: f.delay, fill: 'both' },
      );
      caption.current?.animate(
        [
          { offset: 0, opacity: 0 },
          { offset: k1, opacity: 0 },
          { offset: Math.min(k1 + 0.08, k2), opacity: 1 },
          { offset: k2, opacity: 1 },
          { offset: Math.min(k2 + 0.06, 1), opacity: 0 },
          { offset: 1, opacity: 0 },
        ],
        { duration: total, delay: f.delay, fill: 'both' },
      );
    } else {
      // Bay thẳng, vồng lên giữa đường.
      const lift = Math.min(80, Math.hypot(a.dx, a.dy) * 0.18);
      move = el.animate(
        [
          { transform: `translate(${a.dx}px, ${a.dy}px) scale(${a.s}) rotate(-6deg)`, opacity: 0.85 },
          { offset: 0.5, transform: `translate(${a.dx * 0.45}px, ${a.dy * 0.45 - lift}px) scale(${((a.s + 1) / 2) * 1.12}) rotate(5deg)`, opacity: 1 },
          { transform: 'translate(0px, 0px) scale(1) rotate(0deg)', opacity: 1 },
        ],
        { duration: f.duration, delay: f.delay, easing: 'cubic-bezier(.25,.75,.3,1)', fill: 'both' },
      );
    }
    const flipStart = f.paw ? (PAW_REACH + PAW_GRAB + f.duration * 0.35) / total : 0.35;
    const flip = f.flip
      ? inner.current?.animate([{ transform: 'rotateY(180deg)' }, { offset: flipStart, transform: 'rotateY(180deg)' }, { transform: 'rotateY(0deg)' }], {
          duration: total,
          delay: f.delay,
          easing: 'ease-in-out',
          fill: 'both',
        })
      : undefined;
    move.onfinish = () => onFinish(f);
    return () => {
      move.cancel();
      flip?.cancel();
      extra.forEach((x) => x.cancel());
    };
    // Mỗi lá bay chỉ chạy một lần
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div ref={outer} className={`flight ${f.via ? 'is-showcase' : ''}`} style={{ left: f.to.x, top: f.to.y, width: f.to.w, height: f.to.h }}>
      {f.caption && (
        <div ref={caption} className="flight-caption" style={{ opacity: 0 }}>
          {f.caption}
        </div>
      )}
      {f.paw && (
        // Cánh tay chĩa về phía người bị cướp, kéo dài về phía người cướp
        <div className="paw-arm" style={{ transform: `rotate(${pawAngle(f)}deg)` }}>
          <div ref={paw} className="paw-inner" style={pawBox(f)}>
            <CatPaw />
          </div>
        </div>
      )}
      <div ref={inner} className={`flight-inner ${f.flip ? 'has-flip' : ''}`}>
        {f.face && (
          <div className="flight-face front">
            <CardFace def={f.face} />
          </div>
        )}
        {(!f.face || f.flip) && (
          <div className="flight-face back">
            <CardBackArt />
          </div>
        )}
      </div>
    </div>
  );
}

/** Góc xoay để bàn tay (vẽ hướng lên trên) chĩa từ người cướp (to) về phía người bị cướp (from). */
function pawAngle(f: Flight): number {
  const dx = f.from.x + f.from.w / 2 - (f.to.x + f.to.w / 2);
  const dy = f.from.y + f.from.h / 2 - (f.to.y + f.to.h / 2);
  return (Math.atan2(dx, -dy) * 180) / Math.PI;
}

/** Kích thước / vị trí bàn tay (trong hệ toạ độ đã xoay, gốc ở tâm lá): đè lên mép lá phía người bị cướp. */
function pawBox(f: Flight): React.CSSProperties {
  const w = f.to.w * 0.85;
  const h = (w * 220) / 80;
  // Tay nắm mép lá phía người cướp, cẳng tay duỗi ra sau (không che mặt lá)
  return { width: w, height: h, left: -w / 2, top: f.to.h * 0.3 - h * 0.2 };
}

/**
 * Bàn tay mèo kiểu kawaii: cẳng tay cam vằn mềm, bàn tay "đi tất trắng" tròn như găng bông,
 * đệm thịt hồng phấn, viền nâu ấm mỏng (không viền đen, không móng). Bàn tay ở trên, cẳng tay
 * kéo dài xuống dưới và mờ dần.
 */
export function CatPaw() {
  const line = '#c9773a';
  // Khối "tất trắng" = lòng bàn tay + 4 ngón + cổ tất gợn sóng, vẽ 2 lớp (viền rồi nền) để thành một khối liền
  const sock = (
    <>
      <ellipse cx="40" cy="45" rx="31" ry="27" />
      <circle cx="14" cy="28" r="10.5" />
      <circle cx="29.5" cy="17" r="11" />
      <circle cx="50.5" cy="17" r="11" />
      <circle cx="66" cy="28" r="10.5" />
      <path d="M12,52 L68,52 L68,70 q-4,5 -8,0 q-4,5 -8,0 q-4,5 -8,0 q-4,5 -8,0 q-4,5 -8,0 q-4,5 -8,0 q-4,5 -8,0 Z" />
    </>
  );
  return (
    <svg viewBox="0 0 80 220" aria-hidden="true">
      <defs>
        <linearGradient id="paw-arm" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f7ad55" />
          <stop offset="0.65" stopColor="#f4a24a" />
          <stop offset="1" stopColor="#f4a24a" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="paw-arm-line" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={line} />
          <stop offset="0.65" stopColor={line} />
          <stop offset="1" stopColor={line} stopOpacity="0" />
        </linearGradient>
        <radialGradient id="paw-sock" cx="0.4" cy="0.35" r="0.75">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#fbeee0" />
        </radialGradient>
        <radialGradient id="paw-bean" cx="0.4" cy="0.35" r="0.7">
          <stop offset="0" stopColor="#ffc9d6" />
          <stop offset="1" stopColor="#ff9fb8" />
        </radialGradient>
      </defs>
      {/* cẳng tay tròn trơn, vằn mềm */}
      <rect x="11" y="50" width="58" height="172" rx="24" fill="url(#paw-arm)" stroke="url(#paw-arm-line)" strokeWidth="2.4" />
      <g stroke="#e58a35" strokeWidth="5" strokeLinecap="round" fill="none" opacity="0.55">
        <path d="M15,96 Q24,93 31,97" />
        <path d="M65,112 Q56,109 49,113" />
        <path d="M15,138 Q24,135 31,139" />
        <path d="M65,154 Q56,151 49,155" />
      </g>
      {/* tất trắng: lớp viền dày bên dưới, lớp nền phủ lên → một khối liền, mép mềm */}
      <g fill={line} stroke={line} strokeWidth="5" strokeLinejoin="round">
        {sock}
      </g>
      <g fill="url(#paw-sock)">{sock}</g>
      {/* đệm thịt hồng phấn */}
      <g fill="url(#paw-bean)">
        <ellipse cx="14" cy="29.5" rx="5.2" ry="5.8" />
        <ellipse cx="29.5" cy="18.5" rx="5.4" ry="6" />
        <ellipse cx="50.5" cy="18.5" rx="5.4" ry="6" />
        <ellipse cx="66" cy="29.5" rx="5.2" ry="5.8" />
        {/* đệm giữa hình trái tim */}
        <path d="M40,62 C30,56 22,50 23,42 C24,35 32,33 36,37 C38,39 39,40 40,42 C41,40 42,39 44,37 C48,33 56,35 57,42 C58,50 50,56 40,62 Z" />
      </g>
      <g fill="#fff" opacity="0.75">
        <ellipse cx="12.6" cy="27.2" rx="1.6" ry="1.2" />
        <ellipse cx="28" cy="16" rx="1.7" ry="1.2" />
        <ellipse cx="49" cy="16" rx="1.7" ry="1.2" />
        <ellipse cx="64.6" cy="27.2" rx="1.6" ry="1.2" />
        <ellipse cx="32" cy="41" rx="3.2" ry="2" />
      </g>
    </svg>
  );
}

