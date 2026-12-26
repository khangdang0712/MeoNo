/**
 * Mặt bài vẽ bằng SVG thuần, theo bố cục tham khảo: khung bo tròn màu, tiêu đề lớn,
 * hai dòng "biệt danh", nhân vật minh họa. Toàn bộ hình được vẽ mới (không dùng ảnh/asset có sẵn).
 * Hệ tọa độ mỗi lá: 100 × 120; phần ruột trắng nằm trong (7,7)–(93,113).
 * Tra hình theo artKey của cấu hình bài; artKey lạ dùng hình mặc định.
 */
import type { CardDefinition } from '@meo-no/engine';
import { memo, type ReactElement } from 'react';

const INK = '#2b2238';

/** Đa giác hình sao (tia sáng) quanh tâm. */
function starPoints(cx: number, cy: number, rOut: number, rIn: number, n: number, rot = 0) {
  const pts: string[] = [];
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 === 0 ? rOut : rIn;
    const a = (Math.PI * i) / n + rot;
    pts.push(`${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`);
  }
  return pts.join(' ');
}

/** Nền bo góc dưới, phủ phần ruột từ y đến đáy lá. */
function Backdrop({ y, fill, curve = 0 }: { y: number; fill: string; curve?: number }) {
  return <path d={`M7,${y + curve} Q50,${y - curve} 93,${y + curve} L93,107 Q93,113 87,113 L13,113 Q7,113 7,107 Z`} fill={fill} />;
}

type Eyes = 'open' | 'happy' | 'closed' | 'wide' | 'smug' | 'lashes' | 'stern' | 'tired' | 'x';
type Mouth = 'w' | 'smile' | 'open' | 'flat' | 'grin' | 'frown' | 'none';

interface HeadProps {
  cx: number;
  cy: number;
  r: number;
  fur: string;
  shade?: string;
  earInner?: string;
  earFur?: string;
  eyes?: Eyes;
  iris?: string;
  mouth?: Mouth;
  stripes?: string;
  mask?: string;
  patches?: [string, string];
  blush?: boolean;
  lookX?: number;
  whiskers?: boolean;
}

/** Đầu mèo dùng chung cho nhiều lá, chỉnh bằng tham số. */
function CatHead({ cx, cy, r, fur, shade = 'rgba(0,0,0,0.18)', earInner = '#f6b8c8', earFur, eyes = 'open', iris = INK, mouth = 'w', stripes, mask, patches, blush, lookX = 0, whiskers = true }: HeadProps) {
  const ex = 0.4 * r;
  const ey = cy - 0.02 * r;
  const ef = earFur ?? fur;
  const eye = (x: number) => {
    switch (eyes) {
      case 'happy':
        return <path d={`M${x - 0.16 * r},${ey + 0.06 * r} q${0.16 * r},${-0.22 * r} ${0.32 * r},0`} stroke={INK} strokeWidth={0.07 * r} fill="none" strokeLinecap="round" />;
      case 'closed':
        return <path d={`M${x - 0.16 * r},${ey} q${0.16 * r},${0.18 * r} ${0.32 * r},0`} stroke={INK} strokeWidth={0.07 * r} fill="none" strokeLinecap="round" />;
      case 'x':
        return <path d={`M${x - 0.12 * r},${ey - 0.12 * r} l${0.24 * r},${0.24 * r} m0,${-0.24 * r} l${-0.24 * r},${0.24 * r}`} stroke={INK} strokeWidth={0.07 * r} strokeLinecap="round" />;
      case 'wide':
        return (
          <g>
            <circle cx={x} cy={ey} r={0.24 * r} fill="#fff" />
            <circle cx={x + lookX} cy={ey} r={0.17 * r} fill={iris} />
            <circle cx={x + lookX} cy={ey} r={0.07 * r} fill={INK} />
            <circle cx={x + lookX - 0.06 * r} cy={ey - 0.07 * r} r={0.045 * r} fill="#fff" />
          </g>
        );
      case 'smug':
        return (
          <g>
            <ellipse cx={x} cy={ey} rx={0.19 * r} ry={0.13 * r} fill="#fff" />
            <circle cx={x + 0.08 * r} cy={ey + 0.02 * r} r={0.08 * r} fill={iris} />
            <path d={`M${x - 0.22 * r},${ey - 0.02 * r} L${x + 0.22 * r},${ey - 0.02 * r}`} stroke={INK} strokeWidth={0.07 * r} strokeLinecap="round" />
          </g>
        );
      case 'stern':
        return (
          <g>
            <ellipse cx={x} cy={ey + 0.04 * r} rx={0.09 * r} ry={0.12 * r} fill={INK} />
            <circle cx={x - 0.03 * r} cy={ey} r={0.03 * r} fill="#fff" />
          </g>
        );
      default:
        return (
          <g>
            <ellipse cx={x} cy={ey} rx={0.15 * r} ry={0.18 * r} fill="#fff" />
            <ellipse cx={x + lookX} cy={ey + 0.02 * r} rx={0.09 * r} ry={0.12 * r} fill={iris} />
            <circle cx={x + lookX - 0.04 * r} cy={ey - 0.04 * r} r={0.035 * r} fill="#fff" />
            {eyes === 'lashes' && (
              <path
                d={`M${x - 0.15 * r},${ey - 0.12 * r} l${-0.09 * r},${-0.08 * r} M${x - 0.06 * r},${ey - 0.18 * r} l${-0.04 * r},${-0.1 * r} M${x + 0.05 * r},${ey - 0.19 * r} l${0.01 * r},${-0.1 * r}`}
                stroke={INK}
                strokeWidth={0.04 * r}
                strokeLinecap="round"
              />
            )}
            {eyes === 'tired' && <path d={`M${x - 0.15 * r},${ey + 0.24 * r} q${0.15 * r},${0.1 * r} ${0.3 * r},0`} stroke="#7a6a9a" strokeWidth={0.05 * r} fill="none" strokeLinecap="round" />}
          </g>
        );
    }
  };
  const my = cy + 0.34 * r;
  return (
    <g>
      <path d={`M${cx - 0.92 * r},${cy - 0.15 * r} L${cx - 0.82 * r},${cy - 1.2 * r} L${cx - 0.18 * r},${cy - 0.8 * r} Z`} fill={ef} />
      <path d={`M${cx + 0.92 * r},${cy - 0.15 * r} L${cx + 0.82 * r},${cy - 1.2 * r} L${cx + 0.18 * r},${cy - 0.8 * r} Z`} fill={ef} />
      <path d={`M${cx - 0.76 * r},${cy - 0.38 * r} L${cx - 0.72 * r},${cy - 0.98 * r} L${cx - 0.34 * r},${cy - 0.74 * r} Z`} fill={earInner} />
      <path d={`M${cx + 0.76 * r},${cy - 0.38 * r} L${cx + 0.72 * r},${cy - 0.98 * r} L${cx + 0.34 * r},${cy - 0.74 * r} Z`} fill={earInner} />
      <ellipse cx={cx} cy={cy} rx={1.06 * r} ry={0.9 * r} fill={fur} />
      <path d={`M${cx + 0.55 * r},${cy - 0.72 * r} A${1.06 * r},${0.9 * r} 0 0 1 ${cx + 0.2 * r},${cy + 0.89 * r} A${0.9 * r},${0.8 * r} 0 0 0 ${cx + 0.55 * r},${cy - 0.72 * r} Z`} fill={shade} />
      {patches && (
        <g>
          <path d={`M${cx - 1.0 * r},${cy - 0.1 * r} Q${cx - 0.6 * r},${cy - 0.95 * r} ${cx - 0.05 * r},${cy - 0.85 * r} Q${cx - 0.25 * r},${cy - 0.3 * r} ${cx - 0.75 * r},${cy + 0.45 * r} Z`} fill={patches[0]} />
          <path d={`M${cx + 1.02 * r},${cy + 0.15 * r} Q${cx + 0.9 * r},${cy - 0.7 * r} ${cx + 0.35 * r},${cy - 0.86 * r} Q${cx + 0.45 * r},${cy - 0.25 * r} ${cx + 0.85 * r},${cy + 0.5 * r} Z`} fill={patches[1]} />
        </g>
      )}
      {mask && <ellipse cx={cx} cy={cy + 0.22 * r} rx={0.52 * r} ry={0.44 * r} fill={mask} />}
      {stripes && (
        <g stroke={stripes} strokeWidth={0.1 * r} strokeLinecap="round" fill="none">
          <path d={`M${cx - 0.16 * r},${cy - 0.86 * r} l${0.03 * r},${0.3 * r}`} />
          <path d={`M${cx},${cy - 0.9 * r} l0,${0.32 * r}`} />
          <path d={`M${cx + 0.16 * r},${cy - 0.86 * r} l${-0.03 * r},${0.3 * r}`} />
          <path d={`M${cx - 1.02 * r},${cy + 0.05 * r} l${0.26 * r},${0.04 * r}`} />
          <path d={`M${cx - 0.98 * r},${cy + 0.28 * r} l${0.24 * r},${-0.02 * r}`} />
          <path d={`M${cx + 1.02 * r},${cy + 0.05 * r} l${-0.26 * r},${0.04 * r}`} />
          <path d={`M${cx + 0.98 * r},${cy + 0.28 * r} l${-0.24 * r},${-0.02 * r}`} />
        </g>
      )}
      {eye(cx - ex)}
      {eye(cx + ex)}
      {blush && (
        <g fill="#ff8fa3" opacity="0.45">
          <ellipse cx={cx - 0.62 * r} cy={cy + 0.3 * r} rx={0.17 * r} ry={0.1 * r} />
          <ellipse cx={cx + 0.62 * r} cy={cy + 0.3 * r} rx={0.17 * r} ry={0.1 * r} />
        </g>
      )}
      <path d={`M${cx - 0.09 * r},${cy + 0.17 * r} L${cx + 0.09 * r},${cy + 0.17 * r} L${cx},${cy + 0.27 * r} Z`} fill="#e5577a" />
      {mouth === 'w' && <path d={`M${cx - 0.2 * r},${my} q${0.1 * r},${0.12 * r} ${0.2 * r},0 q${0.1 * r},${0.12 * r} ${0.2 * r},0`} stroke={INK} strokeWidth={0.05 * r} fill="none" strokeLinecap="round" />}
      {mouth === 'smile' && <path d={`M${cx - 0.22 * r},${my - 0.02 * r} q${0.22 * r},${0.22 * r} ${0.44 * r},0`} stroke={INK} strokeWidth={0.05 * r} fill="none" strokeLinecap="round" />}
      {mouth === 'flat' && <path d={`M${cx - 0.14 * r},${my + 0.03 * r} l${0.28 * r},0`} stroke={INK} strokeWidth={0.05 * r} strokeLinecap="round" />}
      {mouth === 'frown' && <path d={`M${cx - 0.18 * r},${my + 0.08 * r} q${0.18 * r},${-0.14 * r} ${0.36 * r},0`} stroke={INK} strokeWidth={0.05 * r} fill="none" strokeLinecap="round" />}
      {mouth === 'open' && <path d={`M${cx - 0.17 * r},${my - 0.02 * r} q${0.17 * r},${0.36 * r} ${0.34 * r},0 Z`} fill="#7a2b2b" />}
      {mouth === 'grin' && (
        <g>
          <path d={`M${cx - 0.32 * r},${my - 0.04 * r} q${0.32 * r},${0.42 * r} ${0.64 * r},0 Z`} fill="#7a2b2b" />
          <path d={`M${cx - 0.28 * r},${my - 0.02 * r} l${0.56 * r},0 l${-0.04 * r},${0.08 * r} l${-0.48 * r},0 Z`} fill="#fff" />
        </g>
      )}
      {whiskers && (
        <g stroke={INK} strokeWidth={0.03 * r} strokeLinecap="round" opacity="0.55">
          <path d={`M${cx - 0.48 * r},${cy + 0.3 * r} l${-0.5 * r},${-0.06 * r} M${cx - 0.48 * r},${cy + 0.4 * r} l${-0.5 * r},${0.08 * r}`} />
          <path d={`M${cx + 0.48 * r},${cy + 0.3 * r} l${0.5 * r},${-0.06 * r} M${cx + 0.48 * r},${cy + 0.4 * r} l${0.5 * r},${0.08 * r}`} />
        </g>
      )}
    </g>
  );
}

/** Bàn chân mèo nhỏ có đệm thịt. */
function Paw({ x, y, r, fur, bean = '#f4a7a0' }: { x: number; y: number; r: number; fur: string; bean?: string }) {
  return (
    <g>
      <ellipse cx={x} cy={y} rx={r} ry={0.85 * r} fill={fur} />
      <ellipse cx={x} cy={y + 0.18 * r} rx={0.38 * r} ry={0.28 * r} fill={bean} />
      <circle cx={x - 0.42 * r} cy={y - 0.28 * r} r={0.15 * r} fill={bean} />
      <circle cx={x} cy={y - 0.42 * r} r={0.15 * r} fill={bean} />
      <circle cx={x + 0.42 * r} cy={y - 0.28 * r} r={0.15 * r} fill={bean} />
    </g>
  );
}

function Note({ x, y, s = 1, fill }: { x: number; y: number; s?: number; fill: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} fill={fill} stroke={fill}>
      <ellipse cx="0" cy="8" rx="3.4" ry="2.5" transform="rotate(-20 0 8)" stroke="none" />
      <path d="M3,7.5 L3,-6 Q8,-3 7.5,2" strokeWidth="1.6" fill="none" strokeLinecap="round" />
    </g>
  );
}

/** Bán kính thân bom trong hình gốc của CatBomb (vẽ quanh tâm 48, 64) — để co giãn theo r. */
const CAT_BOMB_R = 31;

/**
 * Bom mèo đen gian xảo (dùng chung cho Mèo Nổ, Giữ Boom, Bom Nguyên Tử): thân bom tròn có tai mèo,
 * mắt vàng híp, đuôi là dây ngòi có tia lửa chập chờn. (x, y) = tâm thân bom, r = bán kính.
 * badge: hình nhỏ vẽ trên thân bom (vd biểu tượng phóng xạ), toạ độ theo hình gốc.
 */
function CatBomb({ x, y, r, spark = true, badge }: { x: number; y: number; r: number; spark?: boolean; badge?: ReactElement }) {
  const k = r / CAT_BOMB_R;
  return (
    <g transform={`translate(${x} ${y}) scale(${k}) translate(-48 -64)`}>
      {/* Đuôi = dây ngòi đang cháy */}
      <path d="M70,40 C78,26 74,16 82,12" stroke="#6d4c41" strokeWidth="3" fill="none" strokeLinecap="round" />
      <path d="M70,40 C78,26 74,16 82,12" stroke="#a1887f" strokeWidth="1" fill="none" strokeDasharray="2 3" />
      {spark && (
        <g transform="translate(83 11)">
          <g className="bomb-spark">
            <polygon points="0,-7 2,-2 7,-2 3,1.5 4.5,7 0,3.5 -4.5,7 -3,1.5 -7,-2 -2,-2" fill="#ffd23f" />
            <circle r="2.2" fill="#fff6c2" />
          </g>
        </g>
      )}
      <rect x="60" y="36" width="12" height="9" rx="2" fill="#5a5a66" transform="rotate(35 66 40)" />
      {/* Tai */}
      <path d="M24,48 L22,22 L40,36 Z" fill="#26262c" />
      <path d="M27,44 L26,29 L36,37 Z" fill="#f6b8c8" />
      <path d="M62,36 L72,24 L74,44 Z" fill="#26262c" />
      {/* Thân bom tròn + vệt bóng */}
      <circle cx="48" cy="64" r={CAT_BOMB_R} fill="#26262c" />
      <ellipse cx="38" cy="50" rx="9" ry="5" fill="#fff" opacity="0.18" transform="rotate(-30 38 50)" />
      {/* Mắt vàng híp gian xảo */}
      <path d="M30,60 q7,-7 14,0 q-7,5 -14,0 Z" fill="#ffd23f" />
      <path d="M52,60 q7,-7 14,0 q-7,5 -14,0 Z" fill="#ffd23f" />
      <ellipse cx="37" cy="59.5" rx="1.6" ry="3" fill="#1a1a1a" />
      <ellipse cx="59" cy="59.5" rx="1.6" ry="3" fill="#1a1a1a" />
      <path d="M45.5,68 h5 l-2.5,3 Z" fill="#f48fb1" />
      <path d="M42,75 q3,4 6,0 q3,4 6,0" stroke="#bbb" strokeWidth="1.4" fill="none" strokeLinecap="round" />
      <g stroke="#9e9e9e" strokeWidth="1.3" strokeLinecap="round">
        <path d="M34,70 l-12,-3 M34,73 l-12,2 M62,70 l12,-3 M62,73 l12,2" />
      </g>
      {badge}
    </g>
  );
}

/** Cánh tay mèo giơ cao (lá Vả). x = tâm bàn chân; s = tỉ lệ; tilt = góc nghiêng. */
function SlapArm({ x, s = 1, tilt = 0 }: { x: number; s?: number; tilt?: number }) {
  return (
    <g transform={`translate(${x} 64) rotate(${tilt}) scale(${s}) translate(-51 -64)`}>
      <path d="M40,130 C41,104 42,84 41,72 L61,72 C60,84 61,104 62,130 Z" fill="#8ea7b8" />
      <path d="M55,72 L61,72 C60,84 61,104 62,130 L56,130 C56,104 56,84 55,72 Z" fill="#7690a3" />
      <ellipse cx="51" cy="64" rx="17.5" ry="13" fill="#8ea7b8" />
      {[
        [35.5, 52, -22],
        [45, 44, -6],
        [57, 44, 6],
        [66.5, 52, 22],
      ].map(([px, py, a]) => (
        <g key={px} transform={`rotate(${a} ${px} ${py})`}>
          <ellipse cx={px} cy={py} rx="6.4" ry="7.8" fill="#8ea7b8" />
          <ellipse cx={px} cy={py + 1} rx="3.7" ry="4.5" fill="#f4a7a0" />
          <path d={`M${px - 1.8},${py - 7} L${px},${py - 14.5} L${px + 1.8},${py - 7} Z`} fill="#3b3b46" />
        </g>
      ))}
      <path d="M40,66 C40,58 46.5,56.5 51,59.5 C55.5,56.5 62,58 62,66 C62,72.5 56,75.5 51,74.5 C46,75.5 40,72.5 40,66 Z" fill="#f4a7a0" />
      <ellipse cx="47" cy="63" rx="3.2" ry="2" fill="#f8c9c2" />
    </g>
  );
}

const ART: Record<string, () => ReactElement> = {
  /* ---------- Mèo Nổ: bom mèo đen gian xảo, đuôi là dây ngòi ---------- */
  'cards/exploding_kitten': () => (
    <g>
      <CatBomb x={48} y={64} r={CAT_BOMB_R} />
      <rect x="13" y="96" width="74" height="15.5" rx="7.75" fill="#1d1d22" />
      <text x="50" y="108.6" textAnchor="middle" fontSize="12.5" fontWeight="800" fill="#ffb02e" stroke="#7a2e00" strokeWidth="0.5" paintOrder="stroke" letterSpacing="0.6" className="card-title">
        KABOOM
      </text>
    </g>
  ),

  /* ---------- Gỡ Boom: quả dưa chuột ---------- */
  'cards/defuse': () => (
    <g>
      <polygon points={starPoints(56, 80, 36, 24, 18, 0.1)} fill="#fff1a8" />
      <circle cx="56" cy="80" r="23" fill="#fff8d2" />
      <g transform="translate(56 80) rotate(26)">
        <path d="M0,-37 C10,-37 14,-27 14,-13 L14,14 C14,28 9,37 0,37 C-9,37 -14,28 -14,14 L-14,-13 C-14,-27 -10,-37 0,-37 Z" fill="#4caf50" />
        <path d="M4,-36 C11,-33 14,-25 14,-13 L14,14 C14,28 9,37 0,37 C6,30 8,20 8,10 L8,-14 C8,-24 7,-31 4,-36 Z" fill="#3a8a3d" />
        <path d="M-9,-24 C-11,-12 -11,2 -10,14" stroke="#9be09b" strokeWidth="2.6" fill="none" strokeLinecap="round" opacity="0.8" />
        <g stroke="#2e7d32" strokeWidth="1.5" fill="none" opacity="0.75">
          <path d="M-4,-31 q2.4,6 0,12 q-2.4,6 0,12 q2.4,6 0,12 q-2.4,6 0,12 q2.4,5 0,10" />
          <path d="M6,-30 q2.4,6 0,12 q-2.4,6 0,12 q2.4,6 0,12 q-2.4,6 0,12 q2.4,5 0,9" />
        </g>
        {[
          [-9, -5],
          [10, 4],
          [-8, 20],
          [9, 22],
          [1, 30],
        ].map(([x, y]) => (
          <circle key={`${x}${y}`} cx={x} cy={y} r="1" fill="#1f5f23" />
        ))}
        <path d="M-2,-37 L-1.5,-42 L2,-42 L2,-37 Z" fill="#6d8b3a" />
        <g transform="translate(0.5 -44.5)">
          {[0, 72, 144, 216, 288].map((a) => (
            <ellipse key={a} cx="0" cy="-2.4" rx="1.6" ry="2.6" fill="#ffd23f" transform={`rotate(${a})`} />
          ))}
          <circle r="1.2" fill="#f59e0b" />
        </g>
        <ellipse cx="0" cy="35" rx="4" ry="1.5" fill="#2e7d32" />
        <circle cx="-6.5" cy="-13" r="5.3" fill="#fff" stroke="#1b3d1c" strokeWidth="0.8" />
        <circle cx="-7.6" cy="-14.6" r="2.5" fill={INK} />
        <circle cx="7" cy="-16" r="7" fill="#fff" stroke="#1b3d1c" strokeWidth="0.8" />
        <circle cx="6" cy="-18.4" r="3.1" fill={INK} />
        <circle cx="5" cy="-19.4" r="0.9" fill="#fff" />
        <path d="M-7,-2 Q0,11 7.5,-3 Q0,1.5 -7,-2 Z" fill="#6b1a1a" />
        <path d="M-3,3.6 Q0.5,8 4,3 Q0.5,4.6 -3,3.6 Z" fill="#ff7f8f" />
      </g>
    </g>
  ),

  /* ---------- Giữ Boom: ôm bom như ôm gấu bông ---------- */
  'cards/hold_bomb': () => (
    <g>
      <polygon points={starPoints(52, 84, 34, 25, 16)} fill="#fff3c4" />
      <path d="M26,113 C24,96 34,86 52,86 C70,86 80,96 78,113 Z" fill="#f2a33a" />
      <CatHead cx={50} cy={64} r={15} fur="#f2a33a" stripes="#d9822a" eyes="happy" mouth="smile" blush />
      <CatBomb x={52} y={100} r={12} />
      <ellipse cx="38" cy="96" rx="6" ry="7.5" fill="#f2a33a" transform="rotate(-20 38 96)" />
      <ellipse cx="66" cy="97" rx="6" ry="7.5" fill="#f2a33a" transform="rotate(20 66 97)" />
      <path d="M74,48 c-2.6,-4 -8,-1.2 -4.6,3.4 l4.6,5 l4.6,-5 c3.4,-4.6 -2,-7.4 -4.6,-3.4 Z" fill="#ef476f" />
    </g>
  ),

  /* ---------- Chặn: bảo vệ khó tính ---------- */
  'cards/nope': () => (
    <g>
      <circle cx="58" cy="80" r="29" fill="#efe3fb" />
      <path d="M38,113 C38,103 47,98 58,98 C69,98 78,103 78,113 Z" fill="#2c3e8f" />
      <circle cx="58" cy="104" r="1.4" fill="#ffd23f" />
      <circle cx="58" cy="110" r="1.4" fill="#ffd23f" />
      <CatHead cx={58} cy={82} r={16} fur="#fff1dc" shade="rgba(160,120,80,0.16)" eyes="stern" mouth="frown" />
      <g stroke={INK} strokeWidth="1.8" strokeLinecap="round">
        <path d="M46,74 L54,77" />
        <path d="M70,74 L62,77" />
      </g>
      <path d="M41,70 C41,54 75,54 75,70 Z" fill="#2c3e8f" />
      <rect x="40" y="68" width="36" height="4" fill="#1f2d6b" />
      <path d="M39,72 Q58,79 77,72 L77,74.5 Q58,83 39,74.5 Z" fill="#172255" />
      <polygon points={starPoints(58, 62.5, 3.4, 1.5, 5, -Math.PI / 2)} fill="#ffd23f" />
      <g transform="rotate(12 70 93)">
        <rect x="65" y="91" width="10" height="4.6" rx="2.2" fill="#ffd23f" />
        <circle cx="73.5" cy="93.3" r="1" fill="#b08900" />
      </g>
      <path d="M15,113 C17,98 19,88 21,80 L31,82 C29,92 29,102 30,113 Z" fill="#fff1dc" />
      <Paw x={26} y={70} r={10} fur="#fff1dc" />
    </g>
  ),

  /* ---------- Vả 1 Cái / Vả 2 Cái: bàn chân giơ cao ---------- */
  'cards/attack': () => (
    <g>
      <Backdrop y={62} curve={-26} fill="#e84c30" />
      <SlapArm x={51} />
    </g>
  ),
  'cards/attack_2': () => (
    <g>
      <Backdrop y={62} curve={-26} fill="#e84c30" />
      <SlapArm x={33} s={0.78} tilt={-10} />
      <SlapArm x={68} s={0.78} tilt={10} />
    </g>
  ),

  /* ---------- Qua Lượt: ăn chơi say xỉn ---------- */
  'cards/skip': () => (
    <g>
      <path d="M7,84 L93,84 L93,107 Q93,113 87,113 L13,113 Q7,113 7,107 Z" fill="#3f74b8" />
      <rect x="7" y="81" width="86" height="4" fill="#5b8fd0" />
      <g stroke="#6f9ad6" strokeWidth="1">
        <path d="M7,92 L93,92 M7,100 L93,100 M7,108 L93,108" />
        <path d="M21,85 L21,92 M43,85 L43,92 M65,85 L65,92 M87,85 L87,92 M32,92 L32,100 M54,92 L54,100 M76,92 L76,100 M21,100 L21,108 M43,100 L43,108 M65,100 L65,108 M87,100 L87,108" />
      </g>
      <g stroke={INK} strokeWidth="2.2" fill="none" strokeLinejoin="round" strokeLinecap="round">
        <path d="M13,44 L24,44 L13,55 L24,55" />
        <path d="M26,35 L33,35 L26,42 L33,42" strokeWidth="1.7" />
        <path d="M34,28 L38,28 L34,32 L38,32" strokeWidth="1.2" />
      </g>
      <path d="M86,80 C93,85 92,96 87,102" stroke="#f2a33a" strokeWidth="5" fill="none" strokeLinecap="round" />
      <path d="M90,88 l-3.4,1" stroke="#d9822a" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M33,70 C36,57 60,55 79,61 C91,65 93,79 85,83 L40,83 C33,83 31,76 33,70 Z" fill="#f2a33a" />
      <g stroke="#d9822a" strokeWidth="2.6" strokeLinecap="round" fill="none">
        <path d="M52,59 Q54,65 52,71" />
        <path d="M62,58.6 Q64,65 62,72" />
        <path d="M72,60.5 Q73.4,66 71.4,73" />
      </g>
      <CatHead cx={31} cy={71} r={13} fur="#f2a33a" stripes="#d9822a" eyes="closed" mouth="open" whiskers={false} />
      <circle cx="17" cy="64" r="4.2" fill="#cfeefe" stroke="#8ccbea" strokeWidth="0.7" opacity="0.9" />
      <path d="M29,80 C28,84 30,87 29,90" stroke="#9fd3f2" strokeWidth="1.8" fill="none" strokeLinecap="round" />
      <circle cx="29" cy="91" r="1.8" fill="#9fd3f2" />
      <path d="M42,82 C42,88 44,93 46,97" stroke="#f2a33a" strokeWidth="5.4" fill="none" strokeLinecap="round" />
      <g transform="rotate(-62 52 103)">
        <rect x="47" y="96" width="9" height="16" rx="2.4" fill="#3f8f5a" />
        <rect x="49.6" y="90.5" width="3.8" height="6.5" rx="1" fill="#3f8f5a" />
        <rect x="47" y="101" width="9" height="5" fill="#e8e0c8" />
        <rect x="48.4" y="98" width="1.6" height="12" fill="#fff" opacity="0.35" />
      </g>
      <circle cx="46.5" cy="97.5" r="3.6" fill="#f2a33a" />
    </g>
  ),

  /* ---------- Đổi Chiều: sành điệu quẩy bar ---------- */
  'cards/reverse': () => (
    <g>
      <Backdrop y={46} fill="#e6d8f8" />
      <ellipse cx="50" cy="106" rx="43" ry="14" fill="#f7c2de" opacity="0.85" />
      <polygon points="80,42 28,113 42,113" fill="#fff" opacity="0.35" />
      <polygon points="80,42 56,113 66,113" fill="#fff" opacity="0.3" />
      <Note x={16} y={72} s={1.15} fill="#3fb6c6" />
      <Note x={80} y={47} s={0.9} fill="#8e5bd0" />
      <Note x={35} y={56} s={0.7} fill="#5a7fe0" />
      <Note x={84} y={74} s={0.75} fill="#3fb6c6" />
      <path d="M44,97 C42,80 50,71 61,71 C73,71 81,81 81,97 Z" fill="#5f6270" />
      <path d="M52,57 L54,41 L63,52 Z" fill="#6c6f7d" />
      <path d="M68,52 L76,41 L76,59 Z" fill="#6c6f7d" />
      <path d="M54.5,54 L55.5,45 L60,51 Z" fill="#b48aa6" />
      <ellipse cx="63" cy="64" rx="15" ry="12.5" fill="#6c6f7d" />
      <path d="M48,62 L58,62 L56.5,68.5 L49.5,68.5 Z" fill="#1e1e26" />
      <path d="M61,62 L73,62 L71,68.5 L63,68.5 Z" fill="#1e1e26" />
      <path d="M58,63.4 L61,63.4" stroke="#1e1e26" strokeWidth="1.4" />
      <path d="M50,64 L53,64 M63.5,64 L67,64" stroke="#b07ff0" strokeWidth="1" strokeLinecap="round" />
      <path d="M60,72.5 q2.5,1.6 5,0" stroke={INK} strokeWidth="1" fill="none" strokeLinecap="round" />
      <path d="M22,93 L86,93 L90,101 L26,101 Z" fill="#34c0b0" />
      <path d="M26,101 L90,101 L90,107 Q90,113 84,113 L26,113 Z" fill="#229d90" />
      <circle cx="34" cy="107" r="1.6" fill="#a7f3ea" />
      <circle cx="40" cy="107" r="1.6" fill="#ffd23f" />
      <ellipse cx="52" cy="96.5" rx="20" ry="4.6" fill="#1f1f28" />
      <ellipse cx="52" cy="96.5" rx="14" ry="3.2" fill="none" stroke="#3a3a48" strokeWidth="0.6" />
      <ellipse cx="52" cy="96.5" rx="5" ry="1.3" fill="#c77dff" />
      <path d="M81,93.5 L70,97" stroke="#e0e0e0" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="81.5" cy="93.6" r="2" fill="#cfcfcf" />
      <ellipse cx="44" cy="91" rx="5.5" ry="3.8" fill="#6c6f7d" />
    </g>
  ),

  /* ---------- Rút Lá Đít: bìa catong ---------- */
  'cards/draw_bottom': () => (
    <g>
      <path d="M12,104 C12,95 30,93 44,95 C58,91 86,93 88,101 C90,110 70,112 52,111 C36,112 12,113 12,104 Z" fill="#82d4ab" />
      <path d="M22,104 C24,99 40,98 52,99 C66,97 80,99 80,104 C80,108 64,108 52,108 C38,108 22,109 22,104 Z" fill="#62c193" />
      <path d="M22,101 L66,99 L67,104 L23,106 Z" fill="#1d1d22" />
      <ellipse cx="38" cy="102.6" rx="2.1" ry="1.4" fill="#fff" />
      <ellipse cx="47" cy="102.2" rx="2.1" ry="1.4" fill="#fff" />
      <circle cx="38.6" cy="102.8" r="0.8" fill={INK} />
      <circle cx="47.6" cy="102.4" r="0.8" fill={INK} />
      <path d="M68,103 C78,103 84,99 85,93" stroke="#1d1d22" strokeWidth="3" fill="none" strokeLinecap="round" />
      <path d="M20,66 L64,62 L82,54 L38,58 Z" fill="#f3c98d" />
      <path d="M20,66 L64,62 L66,100 L22,102 Z" fill="#e3a960" />
      <path d="M64,62 L82,54 L84,92 L66,100 Z" fill="#c88a46" />
      <path d="M28.6,62.2 L72.6,58.2 L74.4,57.2 L30.4,61.2 Z" fill="#f7dcae" />
      <path d="M40.4,64.4 L44.6,64 L46.6,101.2 L42.4,101.6 Z" fill="#efcf98" />
      <g stroke="#b07a3c" strokeWidth="0.7" fill="none" strokeLinejoin="round">
        <path d="M20,66 L64,62 L82,54" />
        <path d="M64,62 L66,100" />
      </g>
      <circle cx="28" cy="107" r="4.3" fill="#cfe34a" />
      <path d="M24.4,105 Q28,107.5 31.6,105.4" stroke="#fff" strokeWidth="0.9" fill="none" />
    </g>
  ),

  /* ---------- Boom Nguyên Tử: bác học điên ---------- */
  'cards/atomic_bomb': () => (
    <g>
      <CatBomb
        x={70}
        y={65}
        r={15}
        badge={
          <g>
            <circle cx="48" cy="84" r="9" fill="#ffd23f" />
            <g fill="#26262c">
              {[0, 120, 240].map((a) => (
                <path key={a} d="M48,84 L48,76 A8,8 0 0 1 54.93,80 Z" transform={`rotate(${a + 30} 48 84)`} />
              ))}
              <circle cx="48" cy="84" r="2" fill="#ffd23f" />
              <circle cx="48" cy="84" r="1.3" />
            </g>
          </g>
        }
      />
      <path d="M18,113 C18,100 28,94 42,94 C56,94 64,100 66,113 Z" fill="#f4f4f4" />
      <path d="M42,94 L38,113 M42,94 L46,113" stroke="#d0d0d0" strokeWidth="1" />
      <polygon points={starPoints(42, 78, 19, 13, 14)} fill="#e7e7ef" />
      <CatHead cx={42} cy={82} r={12.5} fur="#d9d9e3" eyes="wide" iris="#7bd389" mouth="grin" earInner="#f3b4c8" />
      <rect x="28" y="74.5" width="28" height="3.4" rx="1.7" fill="#5d4037" />
      <circle cx="37" cy="81.5" r="5.4" fill="none" stroke="#5d4037" strokeWidth="2" />
      <circle cx="47" cy="81.5" r="5.4" fill="none" stroke="#5d4037" strokeWidth="2" />
      <circle cx="37" cy="81.5" r="4.6" fill="#8ef0a6" opacity="0.35" />
      <circle cx="47" cy="81.5" r="4.6" fill="#8ef0a6" opacity="0.35" />
      <path d="M58,101 C62,95 64,91 68,88" stroke="#f4f4f4" strokeWidth="5" fill="none" strokeLinecap="round" />
      <rect x="64" y="98" width="22" height="13" rx="2" fill="#e53935" />
      <rect x="64" y="98" width="22" height="3" rx="1.5" fill="#ff7961" />
      <rect x="73.6" y="88" width="2.8" height="11" fill="#757575" />
      <rect x="66" y="85.6" width="18" height="3.6" rx="1.8" fill="#424242" />
      <ellipse cx="70" cy="85" rx="4.4" ry="3.2" fill="#d9d9e3" />
      <ellipse cx="80" cy="85" rx="4.4" ry="3.2" fill="#d9d9e3" />
      <g stroke="#ff9800" strokeWidth="1.4" strokeLinecap="round">
        <path d="M88,95 L91,92 M89,101 L93,101 M88,107 L91,110" />
      </g>
    </g>
  ),

  /* ---------- Che Mắt: ngủ ngày bịt mắt ---------- */
  'cards/blindfold': () => (
    <g>
      <circle cx="54" cy="82" r="29" fill="#e3e6fb" />
      {[
        [26, 60, 2.6],
        [82, 64, 3.2],
        [84, 100, 2.4],
      ].map(([x, y, r]) => (
        <polygon key={x} points={starPoints(x, y, r, r * 0.4, 4)} fill="#8c97e8" />
      ))}
      <path d="M28,113 C28,99 38,93 54,93 C70,93 80,99 80,113 Z" fill="#c9b8a6" />
      <CatHead cx={54} cy={76} r={16} fur="#c9b8a6" stripes="#9c8672" eyes="closed" mouth="w" earInner="#f3b4c8" />
      <path d="M34,70 C40,64 68,64 74,70 L74,79 C68,75 40,75 34,79 Z" fill="#3b3f73" />
      <path d="M34,74 C28,72 24,76 22,80 M74,74 C80,72 84,76 86,80" stroke="#3b3f73" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      <path d="M42,71 q4,3 8,0 M58,71 q4,3 8,0" stroke="#c8ccff" strokeWidth="1.4" fill="none" strokeLinecap="round" />
      <text x="72" y="56" fontSize="11" fontWeight="800" fill="#4a58ad" className="card-title">z</text>
      <text x="79" y="48" fontSize="8" fontWeight="800" fill="#4a58ad" className="card-title">z</text>
    </g>
  ),

  /* ---------- Cướp Bài: bụi đời xin đểu ---------- */
  'cards/favor': () => (
    <g>
      <rect x="12" y="34" width="76" height="79" rx="5" fill="#b7c7dc" />
      <path d="M29,72 L31,45 L46,60 Z" fill="#2f2f36" />
      <path d="M81,70 L80,43 L65,58 Z" fill="#2f2f36" />
      <path d="M32,67 L33,51 L42,60 Z" fill="#4a4a55" />
      <path d="M78,66 L77,50 L69,58 Z" fill="#4a4a55" />
      <path d="M26,88 L19,91 L26,95 L24,99 L31,99 C40,108 70,108 79,99 L86,99 L84,95 L91,91 L84,88 C86,72 76,60 55,60 C34,60 24,72 26,88 Z" fill="#2f2f36" />
      <path d="M50,62 l3,-4 l2,4 l3,-5 l2,5" fill="#2f2f36" />
      <path d="M52,66.5 L57.5,71.5 M57.5,66.5 L52,71.5" stroke="#787886" strokeWidth="1.3" strokeLinecap="round" />
      {[43.5, 67].map((x) => (
        <g key={x}>
          <ellipse cx={x} cy="82" rx="8" ry="6.4" fill="#f4f4f8" />
          <circle cx={x + 1.6} cy="84" r="4" fill="#b9b9c8" />
          <circle cx={x + 1.6} cy="84.4" r="2" fill="#111" />
          <path d={`M${x - 8.6},82 Q${x},77 ${x + 8.6},82 L${x + 8.6},75 L${x - 8.6},75 Z`} fill="#2f2f36" />
          <path d={`M${x - 8.2},81.6 Q${x},77.6 ${x + 8.2},81.6`} stroke="#141418" strokeWidth="1.3" fill="none" />
        </g>
      ))}
      <path d="M52.5,89 L58.5,89 L55.5,92 Z" fill="#60606c" />
      <path d="M47,99 Q55.5,94 64,99" stroke="#141418" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      <path d="M50.5,97.6 L52,101.6 L53.6,96.8 Z" fill="#fff" />
      <circle cx="72" cy="93.5" r="1" fill="#141418" />
      <g transform="rotate(-14 24 102)">
        <rect x="14" y="99" width="15" height="13" rx="3" fill="#9488c8" />
      </g>
      <circle cx="28" cy="98" r="7.2" fill="#a99bd6" />
      <circle cx="28" cy="98" r="4.8" fill="#8f82c4" />
      <circle cx="28" cy="98" r="2.6" fill={INK} />
      <circle cx="18.5" cy="106" r="5.6" fill="#2f2f36" />
      <ellipse cx="78" cy="104" rx="9" ry="7" fill="#2f2f36" />
      <g fill="#e0525e">
        <circle cx="72.6" cy="100.6" r="2.1" />
        <circle cx="77.8" cy="98.6" r="2.1" />
        <circle cx="83.2" cy="100.4" r="2.1" />
        <ellipse cx="78" cy="106" rx="4.2" ry="3.2" />
      </g>
    </g>
  ),

  /* ---------- Xáo Bài: ảo thuật đường phố ---------- */
  'cards/shuffle': () => {
    const cards = [195, 225, 255, 285, 315, 345].map((deg, i) => {
      const a = (deg * Math.PI) / 180;
      return { x: 54 + 27 * Math.cos(a), y: 114 + 27 * Math.sin(a), rot: deg + 90, back: i % 2 === 0 };
    });
    return (
      <g>
        <circle cx="54" cy="84" r="29" fill="#ffe8cc" />
        <path d="M34,113 C34,99 44,92 54,92 C64,92 74,99 74,113 Z" fill="#2b2b33" />
        <path d="M50,92 L54,104 L58,92 Z" fill="#fff" />
        <path d="M49,93 L54,95.5 L59,93 L59,98 L54,95.5 L49,98 Z" fill="#e53935" />
        <CatHead cx={54} cy={74} r={14} fur="#e9e9f1" eyes="smug" mouth="smile" earInner="#f3b4c8" />
        <rect x="45" y="47" width="18" height="15" rx="1.5" fill="#222" />
        <rect x="45" y="57.6" width="18" height="3" fill="#e53935" />
        <ellipse cx="54" cy="62" rx="15" ry="2.6" fill="#222" />
        {cards.map((c, i) => (
          <g key={i} transform={`rotate(${c.rot} ${c.x} ${c.y})`}>
            <rect x={c.x - 4.5} y={c.y - 6} width="9" height="12" rx="1.6" fill={c.back ? '#3b2a63' : '#fff'} stroke={c.back ? '#ffd166' : '#f0892a'} strokeWidth="0.9" />
            {!c.back && <circle cx={c.x} cy={c.y} r="2" fill="#f0892a" />}
          </g>
        ))}
        <circle cx="25" cy="104" r="5" fill="#e9e9f1" />
        <circle cx="83" cy="104" r="5" fill="#e9e9f1" />
        <g stroke="#f0892a" strokeWidth="1.2" strokeLinecap="round" fill="none" opacity="0.8">
          <path d="M22,84 q-4,4 -3,10" />
          <path d="M86,84 q4,4 3,10" />
        </g>
      </g>
    );
  },

  /* ---------- Tiên Tri: lục lọi kiếm ăn ---------- */
  'cards/see_the_future': () => (
    <g>
      <ellipse cx="56" cy="110" rx="30" ry="2.6" fill="#000" opacity="0.12" />
      <path d="M74,80 C87,70 89,52 81,40" stroke="#9257c2" strokeWidth="6.5" fill="none" strokeLinecap="round" />
      <path d="M68,94 L68,109 M76,92 L77,108" stroke="#7a45a8" strokeWidth="5.6" strokeLinecap="round" />
      <path d="M43,93 L42,109 M51,95 L51,110" stroke="#9257c2" strokeWidth="5.6" strokeLinecap="round" />
      <path d="M36,84 C40,71 62,66 77,74 C85,80 83,95 73,97 C61,100 45,99 38,93 Z" fill="#9257c2" />
      <path d="M58,70 C66,69 74,71 78,76" stroke="#a873d6" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      <path d="M31,89 C34,82 40,78 45,79 L44,93 C40,93 35,93 31,89 Z" fill="#9257c2" />
      <g transform="translate(26 77) rotate(-38)">
        <rect x="-11.5" y="-15" width="23" height="29" fill="#ec5f93" />
        <ellipse cx="0" cy="14" rx="11.5" ry="3.7" fill="#c93f73" />
        <ellipse cx="0" cy="-15" rx="11.5" ry="3.7" fill="#f8a8c6" />
        <ellipse cx="0" cy="-15" rx="8.6" ry="2.5" fill="none" stroke="#e07aa1" strokeWidth="0.8" />
        <rect x="-11.5" y="-6.5" width="23" height="12.5" fill="#ffe3ee" />
        <circle cx="0" cy="-0.4" r="5.4" fill="#fff" stroke="#ec5f93" strokeWidth="0.8" />
        <path d="M-3.6,-0.4 Q-0.6,-3.4 2.2,-0.4 Q-0.6,2.6 -3.6,-0.4 Z M2.2,-0.4 L4.4,-2.2 L4.4,1.4 Z" fill="#2fb3c4" />
        <circle cx="-1.8" cy="-0.9" r="0.5" fill="#fff" />
      </g>
    </g>
  ),

  /* ---------- Tiên Tri 5 lá: thầy bói xem voi ---------- */
  'cards/see_the_future_5': () => (
    <g>
      <circle cx="54" cy="82" r="29" fill="#fde3f0" />
      {[
        [26, 64, 3],
        [82, 60, 3.6],
        [84, 92, 2.6],
        [24, 96, 2.4],
      ].map(([x, y, r]) => (
        <polygon key={x} points={starPoints(x, y, r, r * 0.35, 4)} fill="#c96bc2" />
      ))}
      <path d="M24,113 C24,99 36,92 54,92 C72,92 84,99 84,113 Z" fill="#6a3fa0" />
      <path d="M44,92 L54,104 L64,92 Z" fill="#ffd23f" opacity="0.9" />
      <CatHead cx={54} cy={71} r={14} fur="#b49ad8" eyes="closed" mouth="smile" earInner="#f3b4c8" />
      <g fill="#1f1f26">
        <circle cx="48.4" cy="70.6" r="4.6" />
        <circle cx="59.6" cy="70.6" r="4.6" />
      </g>
      <path d="M53,70 L55,70" stroke="#1f1f26" strokeWidth="1.4" />
      <circle cx="47" cy="69" r="1.2" fill="#fff" opacity="0.6" />
      <circle cx="58.2" cy="69" r="1.2" fill="#fff" opacity="0.6" />
      <path d="M39,62 C40,52 68,52 69,62 C64,58 44,58 39,62 Z" fill="#8e3fb0" />
      <ellipse cx="54" cy="58.5" rx="14.5" ry="5" fill="#a855c7" />
      <circle cx="54" cy="57" r="2.6" fill="#ffd23f" />
      <path d="M54,54 C58,46 64,46 66,50" stroke="#ff7eb6" strokeWidth="2" fill="none" strokeLinecap="round" />
      <path d="M43,106 L65,106 L68,113 L40,113 Z" fill="#e0a800" />
      <circle cx="54" cy="96" r="12.5" fill="#bfe9ff" />
      <g fill="#7a8aa0">
        <ellipse cx="55.5" cy="98" rx="5.6" ry="3.4" />
        <circle cx="50" cy="95.8" r="3" />
        <path d="M47.6,96.6 C46.6,99 46.8,101 48,102" stroke="#7a8aa0" strokeWidth="1.3" fill="none" strokeLinecap="round" />
        <rect x="52" y="100" width="1.6" height="2.6" />
        <rect x="57.6" y="100" width="1.6" height="2.6" />
      </g>
      <circle cx="49" cy="94.8" r="1.6" fill="#a3b1c4" />
      <ellipse cx="49" cy="91" rx="4" ry="2.4" fill="#fff" opacity="0.7" transform="rotate(-30 49 91)" />
      <circle cx="40.5" cy="96" r="4.4" fill="#b49ad8" />
      <circle cx="67.5" cy="96" r="4.4" fill="#b49ad8" />
    </g>
  ),

  /* ---------- Xếp Lại: bố già sắp đặt ---------- */
  'cards/alter_the_future': () => (
    <g>
      <circle cx="50" cy="84" r="29" fill="#f8e1e7" />
      <path d="M20,113 C20,99 32,92 48,92 C64,92 76,99 76,113 Z" fill="#26262e" />
      <path d="M41,92 L48,108 L55,92 Z" fill="#fff" />
      <path d="M46.4,95 L49.6,95 L50.6,104 L48,107 L45.4,104 Z" fill="#b71c1c" />
      <path d="M41,92 L36,104 L44,99 Z M55,92 L60,104 L52,99 Z" fill="#1a1a20" />
      <circle cx="33" cy="99" r="3" fill="#e53950" />
      <circle cx="33" cy="99" r="1.4" fill="#b71c1c" />
      <CatHead cx={48} cy={77} r={14} fur="#9a9aa6" eyes="smug" mouth="flat" earInner="#e6a8bc" />
      <path d="M33,66 C33,53 63,53 63,66 Z" fill="#2b2b33" />
      <rect x="33" y="62.5" width="30" height="3.6" fill="#b71c1c" />
      <ellipse cx="48" cy="66.6" rx="20" ry="3.4" fill="#2b2b33" />
      <path d="M40,58 Q48,55 56,58" stroke="#3d3d48" strokeWidth="1.2" fill="none" />
      {[-30, -15, 0, 15, 30].map((a, i) => (
        <rect
          key={a}
          x="72"
          y="84"
          width="10"
          height="13"
          rx="1.8"
          fill={i % 2 ? '#fff' : '#c9281c'}
          stroke={i % 2 ? '#7b2d4f' : '#fff'}
          strokeWidth="0.9"
          transform={`rotate(${a} 77 100)`}
        />
      ))}
      <circle cx="76" cy="99" r="4.6" fill="#9a9aa6" />
      <circle cx="21" cy="104" r="4.6" fill="#9a9aa6" />
    </g>
  ),

  /* ---------- 5 lá mèo thường ---------- */
  /* ---------- Qua Hết Lượt: ngủ một mạch tới sáng, mặc kệ bao nhiêu lượt ---------- */
  'cards/skip_all': () => (
    <g>
      <rect x="7" y="42" width="86" height="71" rx="6" fill="#123f4a" />
      {[
        [16, 50, 1.8],
        [30, 60, 1.3],
        [50, 48, 1.5],
        [86, 70, 1.4],
        [20, 74, 1.2],
      ].map(([x, y, r]) => (
        <polygon key={x * 10 + y} points={starPoints(x, y, r * 1.6, r * 0.6, 4)} fill="#e0f7fa" />
      ))}
      <circle cx="66" cy="56" r="7.5" fill="#fff3b0" />
      <circle cx="70" cy="53" r="6.5" fill="#123f4a" />
      {/* giường */}
      <rect x="12" y="74" width="9" height="36" rx="2" fill="#8d6e63" />
      <rect x="80" y="88" width="8" height="22" rx="2" fill="#8d6e63" />
      <rect x="14" y="92" width="72" height="12" rx="3" fill="#a1887f" />
      {/* biển "qua hết" treo đầu giường */}
      <path d="M16,74 L26,66 M16,74 L6,66" stroke="#cfd8dc" strokeWidth="0.8" />
      <rect x="7" y="63" width="19" height="9" rx="2" fill="#fffdf8" stroke={INK} strokeWidth="0.8" />
      <path d="M10,65 L14,67.5 L10,70 Z M14,65 L18,67.5 L14,70 Z" fill="#159f8c" />
      <rect x="19" y="65" width="2" height="5" fill="#159f8c" />
      {/* gối + mèo đội mũ ngủ */}
      <ellipse cx="32" cy="86" rx="11" ry="6" fill="#fffdf8" />
      <CatHead cx={34} cy={82} r={10} fur="#f2a33a" stripes="#d9822a" eyes="closed" mouth="w" whiskers={false} />
      <path d="M25,76 Q34,62 46,70 Q40,72 38,76 Z" fill="#159f8c" />
      <circle cx="47" cy="70" r="2.6" fill="#fffdf8" />
      {/* chăn kẻ ô */}
      <path d="M40,82 Q62,76 84,84 L86,96 Q62,92 40,96 Z" fill="#26a69a" />
      <path d="M50,80 L50,95 M60,79 L60,94 M70,80 L70,94 M42,88 Q62,84 85,90" stroke="#80cbc4" strokeWidth="1.2" fill="none" />
      <text x="46" y="68" fontSize="8" fontWeight="800" fill="#b2ebf2" className="card-title">z</text>
      <text x="51" y="61" fontSize="10" fontWeight="800" fill="#b2ebf2" className="card-title">Z</text>
    </g>
  ),

  /* ---------- Vả Chỉ Định: cánh tay nhắm thẳng hồng tâm ---------- */
  'cards/targeted_attack': () => (
    <g>
      <Backdrop y={62} curve={-26} fill="#d9442f" />
      {[22, 16, 10, 4].map((r, i) => (
        <circle key={r} cx="72" cy="58" r={r} fill={i % 2 ? '#fff4e6' : '#c0392b'} />
      ))}
      <path d="M72,58 L95,44" stroke={INK} strokeWidth="1.6" />
      <polygon points="72,58 78,52 80,57" fill={INK} />
      <SlapArm x={40} s={0.82} tilt={-14} />
    </g>
  ),

  /* ---------- Tự Vả: tự tát mình choáng váng ---------- */
  'cards/personal_attack': () => (
    <g>
      <Backdrop y={66} curve={-20} fill="#f0a04b" />
      <path d="M30,113 C30,98 40,92 52,92 C64,92 74,98 74,113 Z" fill="#e9c46a" />
      <CatHead cx={52} cy={76} r={17} fur="#e9c46a" stripes="#c99a3b" eyes="x" mouth="open" />
      <g transform="translate(84 72) rotate(-35) scale(0.55) translate(-51 -64)">
        <ellipse cx="51" cy="64" rx="17.5" ry="13" fill="#e9c46a" />
        <path d="M40,66 C40,58 46.5,56.5 51,59.5 C55.5,56.5 62,58 62,66 C62,72.5 56,75.5 51,74.5 C46,75.5 40,72.5 40,66 Z" fill="#f4a7a0" />
        <path d="M40,130 C41,104 42,84 41,72 L61,72 C60,84 61,104 62,130 Z" fill="#e9c46a" />
      </g>
      {[
        [30, 52],
        [42, 46],
        [56, 48],
      ].map(([x, y]) => (
        <polygon key={x} points={starPoints(x, y, 4, 1.6, 5)} fill="#fff3b0" stroke="#c97b1a" strokeWidth="0.6" />
      ))}
    </g>
  ),

  /* ---------- Hớt Tay Trên: mèo gian vươn vuốt chộp lá bài ---------- */
  'cards/ill_take_that': () => (
    <g>
      <Backdrop y={70} curve={-14} fill="#b48ad1" />
      <g transform="rotate(12 72 58)">
        <rect x="62" y="44" width="20" height="26" rx="3" fill="#fff" stroke={INK} strokeWidth="1.2" />
        <rect x="65" y="47" width="14" height="20" rx="2" fill="#f7d9a8" />
        <text x="72" y="61" textAnchor="middle" fontSize="9" fontWeight="800" fill="#8e44ad">?</text>
      </g>
      <path d="M26,113 C26,98 34,92 44,92 C54,92 60,98 60,113 Z" fill="#5d4e6d" />
      <CatHead cx={42} cy={78} r={16} fur="#5d4e6d" eyes="smug" mouth="grin" earInner="#d8a6c8" iris="#ffd166" />
      <path d="M54,90 C62,84 64,72 66,66" stroke="#5d4e6d" strokeWidth="7" fill="none" strokeLinecap="round" />
      <Paw x={67} y={64} r={5.5} fur="#5d4e6d" bean="#e8a0c4" />
    </g>
  ),

  /* ---------- Mèo Hố Đen: xoáy tím nuốt chửng ---------- */
  'cards/imploding_kitten': () => (
    <g>
      <rect x="7" y="38" width="86" height="75" rx="6" fill="#1b1033" />
      {[
        [34, 0.9],
        [27, 0.75],
        [20, 0.6],
        [13, 0.45],
      ].map(([r, o], i) => (
        <ellipse key={r} cx="50" cy="76" rx={r} ry={r * 0.62} fill="none" stroke={i % 2 ? '#8a6cff' : '#c9b6ff'} strokeWidth="2.4" opacity={o} transform={`rotate(${-18 + i * 14} 50 76)`} />
      ))}
      <ellipse cx="50" cy="76" rx="9" ry="6" fill="#000" />
      {[
        [16, 46],
        [84, 50],
        [20, 104],
        [82, 102],
      ].map(([x, y]) => (
        <polygon key={x} points={starPoints(x, y, 2.6, 1, 4)} fill="#e6dcff" />
      ))}
      <g transform="rotate(-30 64 62) scale(0.55) translate(52 50)">
        <CatHead cx={18} cy={18} r={14} fur="#f2a33a" stripes="#d9822a" eyes="wide" mouth="open" />
      </g>
    </g>
  ),

  /* ---------- Đảo Đầu Đuôi: lật ngược cọc bài ---------- */
  'cards/swap_top_bottom': () => (
    <g>
      <Backdrop y={64} curve={-18} fill="#7fd1c0" />
      {[0, 1, 2, 3].map((i) => (
        <rect key={i} x="36" y={54 + i * 11} width="28" height="9" rx="2" fill={i === 0 ? '#e74c3c' : i === 3 ? '#3498db' : '#fffdf8'} stroke={INK} strokeWidth="1.2" />
      ))}
      <path d="M68,58 C86,62 86,90 68,94" stroke={INK} strokeWidth="2.4" fill="none" />
      <polygon points="68,94 74,90 73,97" fill={INK} />
      <path d="M32,94 C14,90 14,62 32,58" stroke={INK} strokeWidth="2.4" fill="none" />
      <polygon points="32,58 26,62 27,55" fill={INK} />
      <CatHead cx={50} cy={46} r={9} fur="#9fd8cb" stripes="#5fae9c" eyes="happy" mouth="w" whiskers={false} />
    </g>
  ),

  /* ---------- Chôn Bài: xúc đất vùi lá bài ---------- */
  'cards/bury': () => (
    <g>
      <path d="M7,92 Q30,80 50,88 Q72,96 93,84 L93,107 Q93,113 87,113 L13,113 Q7,113 7,107 Z" fill="#8d5a2b" />
      <path d="M14,100 q4,-3 8,0 M60,104 q4,-3 8,0 M76,96 q3,-2 6,0" stroke="#6f4520" strokeWidth="1.4" fill="none" strokeLinecap="round" />
      <g transform="rotate(-14 34 84)">
        <rect x="26" y="70" width="18" height="24" rx="3" fill="#fff" stroke={INK} strokeWidth="1.2" />
        <circle cx="35" cy="80" r="5" fill="#2b2b33" />
      </g>
      <path d="M34,90 Q50,84 62,92" fill="#8d5a2b" />
      <path d="M78,42 L66,86" stroke="#8d6e63" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M60,84 L72,88 L68,100 Q62,102 58,96 Z" fill="#9aa5b1" stroke={INK} strokeWidth="1.2" />
      <CatHead cx={74} cy={56} r={12} fur="#cfa47a" stripes="#a87c52" eyes="smug" mouth="smile" />
    </g>
  ),

  /* ---------- Đào Sâu: thợ mỏ đào hầm tìm lá tốt ---------- */
  'cards/dig_deeper': () => (
    <g>
      <rect x="7" y="58" width="86" height="55" rx="6" fill="#a1764a" />
      <path d="M7,58 L93,58" stroke="#7a5532" strokeWidth="2" />
      <ellipse cx="50" cy="96" rx="22" ry="10" fill="#3d2914" />
      <rect x="40" y="88" width="14" height="18" rx="2" fill="#fff" stroke={INK} strokeWidth="1" transform="rotate(-8 47 97)" />
      <rect x="49" y="90" width="14" height="18" rx="2" fill="#f7d9a8" stroke={INK} strokeWidth="1" transform="rotate(10 56 99)" />
      <path d="M20,64 L40,84" stroke="#8d6e63" strokeWidth="3" strokeLinecap="round" />
      <path d="M14,60 Q20,56 26,62 Q20,66 14,60 Z" fill="#9aa5b1" stroke={INK} strokeWidth="1" />
      <CatHead cx={70} cy={66} r={13} fur="#f0c27b" stripes="#c99a3b" eyes="wide" mouth="smile" />
      <path d="M58,58 Q70,46 82,58 Z" fill="#f1c40f" stroke={INK} strokeWidth="1.2" />
      <circle cx="70" cy="53" r="2.6" fill="#fffbe0" />
    </g>
  ),

  /* ---------- Chia Sẻ Tương Lai: hai bạn mèo chụm đầu xem cầu tiên tri ---------- */
  'cards/share_the_future': () => (
    <g>
      <Backdrop y={70} curve={-12} fill="#cdb4e0" />
      <ellipse cx="50" cy="102" rx="14" ry="4" fill="#7d3c98" />
      <circle cx="50" cy="86" r="14" fill="#e8dcf5" stroke="#9b59b6" strokeWidth="2" />
      <ellipse cx="45" cy="81" rx="4" ry="2.6" fill="#fff" opacity="0.8" />
      <polygon points={starPoints(52, 88, 4, 1.5, 4)} fill="#9b59b6" />
      <CatHead cx={24} cy={68} r={13} fur="#b0a0c8" eyes="wide" mouth="w" lookX={2} />
      <CatHead cx={76} cy={68} r={13} fur="#f2a33a" stripes="#d9822a" eyes="wide" mouth="w" lookX={-2} />
    </g>
  ),

  /* ---------- Đánh Dấu: kính lúp soi lá bài ---------- */
  'cards/mark': () => (
    <g>
      <Backdrop y={66} curve={-16} fill="#f5b076" />
      <g transform="rotate(-10 44 82)">
        <rect x="30" y="64" width="28" height="36" rx="3" fill="#fff" stroke={INK} strokeWidth="1.3" />
        <text x="44" y="89" textAnchor="middle" fontSize="20" fontWeight="900" fill="#d35400">!</text>
      </g>
      <circle cx="62" cy="62" r="15" fill="#dff3ff" fillOpacity="0.6" stroke={INK} strokeWidth="3" />
      <path d="M73,73 L86,88" stroke={INK} strokeWidth="5" strokeLinecap="round" />
      <CatHead cx={74} cy={100} r={10} fur="#7f8c8d" eyes="smug" mouth="flat" lookX={-2} />
    </g>
  ),

  /* ---------- Dọn Rác: thùng rác nuốt bài ---------- */
  'cards/garbage_collection': () => (
    <g>
      <Backdrop y={72} curve={-10} fill="#a5c98a" />
      <path d="M30,74 L70,74 L66,112 L34,112 Z" fill="#7f8c8d" stroke={INK} strokeWidth="1.4" />
      <path d="M38,80 L40,106 M50,80 L50,106 M62,80 L60,106" stroke="#5f6b6c" strokeWidth="1.6" />
      <rect x="26" y="68" width="48" height="7" rx="2" fill="#95a5a6" stroke={INK} strokeWidth="1.2" />
      <CatHead cx={50} cy={64} r={11} fur="#2f2f36" eyes="wide" mouth="w" iris="#ffd166" />
      {[
        [20, 48, -20],
        [78, 44, 18],
        [62, 34, 6],
      ].map(([x, y, a]) => (
        <rect key={x} x={x - 6} y={y - 8} width="12" height="16" rx="2" fill="#fff" stroke={INK} strokeWidth="1" transform={`rotate(${a} ${x} ${y})`} />
      ))}
    </g>
  ),

  /* ---------- Lộ Thiên Cơ: mèo tiên tri lật bài cho cả làng xem ---------- */
  'cards/reveal_future': () => (
    <g>
      <Backdrop y={70} curve={-14} fill="#9cc9ea" />
      {[
        [30, -12],
        [50, 0],
        [70, 12],
      ].map(([x, a]) => (
        <g key={x} transform={`rotate(${a} ${x} 66)`}>
          <rect x={x - 9} y="52" width="18" height="24" rx="2.5" fill="#fffdf8" stroke={INK} strokeWidth="1.2" />
          <polygon points={starPoints(x, 64, 4.5, 1.8, 5)} fill="#2e86c1" />
        </g>
      ))}
      <path d="M22,113 C22,98 34,90 50,90 C66,90 78,98 78,113 Z" fill="#3d5a80" />
      <CatHead cx={50} cy={92} r={12} fur="#f2a33a" stripes="#d9822a" eyes="happy" mouth="open" />
      <path d="M30,86 L38,94 M70,86 L62,94" stroke="#f2a33a" strokeWidth="4" strokeLinecap="round" />
    </g>
  ),

  /* ---------- Thấu Thị: con mắt thứ ba nhìn xuyên cọc bài ---------- */
  'cards/clairvoyance': () => (
    <g>
      <rect x="7" y="40" width="86" height="73" rx="6" fill="#2a2160" />
      {[18, 30, 78, 86].map((x, i) => (
        <polygon key={x} points={starPoints(x, 50 + (i % 2) * 52, 2.4, 1, 4)} fill="#d7ccff" />
      ))}
      <path d="M22,74 Q50,50 78,74 Q50,98 22,74 Z" fill="#efeaff" stroke="#9d8cff" strokeWidth="2" />
      <circle cx="50" cy="74" r="11" fill="#5b4bc4" />
      <circle cx="50" cy="74" r="5" fill={INK} />
      <circle cx="46" cy="70" r="2.4" fill="#fff" />
      {[-30, -15, 0, 15, 30].map((a) => (
        <path key={a} d="M50,50 L50,44" stroke="#c9b6ff" strokeWidth="2" strokeLinecap="round" transform={`rotate(${a} 50 74)`} />
      ))}
      <g transform="translate(70 96)">
        <rect x="-8" y="-6" width="16" height="13" rx="2" fill="#fffdf8" stroke={INK} strokeWidth="1" />
        <circle cx="0" cy="0.5" r="3.6" fill="#2b2b33" />
      </g>
    </g>
  ),

  /* ---------- Xáo Bài Ngay: tia chớp + bài bay tung tóe ---------- */
  'cards/shuffle_now': () => (
    <g>
      <Backdrop y={62} curve={-20} fill="#f8a5c2" />
      {[
        [26, 58, -28],
        [74, 56, 24],
        [36, 92, 14],
        [66, 94, -16],
      ].map(([x, y, a]) => (
        <rect key={x} x={x - 8} y={y - 11} width="16" height="22" rx="2.5" fill="#fffdf8" stroke={INK} strokeWidth="1.1" transform={`rotate(${a} ${x} ${y})`} />
      ))}
      <polygon points="54,48 40,78 50,78 44,104 64,70 53,70 60,48" fill="#ffd166" stroke={INK} strokeWidth="1.6" strokeLinejoin="round" />
    </g>
  ),

  /* ---------- Tráo Tay: hai mèo đổi xấp bài ---------- */
  'cards/swap_hands': () => (
    <g>
      <Backdrop y={70} curve={-14} fill="#80cbc4" />
      <CatHead cx={24} cy={88} r={13} fur="#9e9e9e" eyes="smug" mouth="grin" lookX={2} />
      <CatHead cx={76} cy={88} r={13} fur="#f2a33a" stripes="#d9822a" eyes="wide" mouth="open" lookX={-2} />
      <g transform="rotate(-10 38 58)">
        <rect x="30" y="46" width="15" height="20" rx="2" fill="#fffdf8" stroke={INK} strokeWidth="1" />
        <rect x="34" y="48" width="15" height="20" rx="2" fill="#ffe0b2" stroke={INK} strokeWidth="1" />
      </g>
      <g transform="rotate(10 62 58)">
        <rect x="51" y="46" width="15" height="20" rx="2" fill="#fffdf8" stroke={INK} strokeWidth="1" />
        <rect x="55" y="48" width="15" height="20" rx="2" fill="#b2dfdb" stroke={INK} strokeWidth="1" />
      </g>
      <path d="M34,74 Q50,62 66,74" stroke={INK} strokeWidth="2" fill="none" />
      <polygon points="66,74 60,73 64,68" fill={INK} />
      <path d="M66,80 Q50,92 34,80" stroke={INK} strokeWidth="2" fill="none" />
      <polygon points="34,80 40,81 36,86" fill={INK} />
    </g>
  ),

  /* ---------- Mèo Thần: mèo vàng có vầng hào quang ---------- */
  'cards/godcat': () => (
    <g>
      <rect x="7" y="40" width="86" height="73" rx="6" fill="#fff3c4" />
      {Array.from({ length: 12 }, (_, i) => (
        <path key={i} d="M50,80 L50,44" stroke="#f7d774" strokeWidth="5" strokeLinecap="round" transform={`rotate(${i * 30} 50 80)`} opacity="0.7" />
      ))}
      <ellipse cx="50" cy="58" rx="16" ry="4.5" fill="none" stroke="#f1c40f" strokeWidth="3" />
      <path d="M30,113 C30,98 40,92 50,92 C60,92 70,98 70,113 Z" fill="#ffffff" stroke="#e5c55a" strokeWidth="1.2" />
      <CatHead cx={50} cy={78} r={15} fur="#fffaf0" earInner="#ffd6e0" eyes="happy" mouth="w" blush />
      {[
        [24, 56],
        [78, 60],
      ].map(([x, y]) => (
        <polygon key={x} points={starPoints(x, y, 4, 1.6, 4)} fill="#f1c40f" />
      ))}
    </g>
  ),

  'cards/cat_muop': () => (
    <g>
      <circle cx="52" cy="82" r="28" fill="#fff0c2" />
      <path d="M28,113 C28,99 38,93 52,93 C66,93 76,99 76,113 Z" fill="#d9954a" />
      <CatHead cx={50} cy={76} r={16} fur="#d9954a" stripes="#a8642a" eyes="happy" mouth="open" blush />
      <path d="M71,110 L85,52" stroke="#a1887f" strokeWidth="2" strokeLinecap="round" />
      <g transform="rotate(-76 80 70)">
        <path d="M66,70 Q78,60 92,70 Q78,80 66,70 Z" fill="#b08968" />
        <path d="M92,70 L99,64 L99,76 Z" fill="#b08968" />
        <path d="M72,66 l3,8 M78,65 l3,10 M84,66 l3,8" stroke="#6d4c41" strokeWidth="1.2" />
        <circle cx="70" cy="69" r="1.1" fill={INK} />
      </g>
      <circle cx="72" cy="96" r="5" fill="#d9954a" />
      <circle cx="30" cy="100" r="5" fill="#d9954a" />
    </g>
  ),
  'cards/cat_mun': () => (
    <g>
      <rect x="12" y="46" width="76" height="67" rx="5" fill="#2e3260" />
      <path d="M76,52 a9,9 0 1 0 6,15 a7,7 0 1 1 -6,-15 Z" fill="#fff3b0" />
      {[
        [22, 56],
        [38, 52],
        [62, 57],
        [84, 78],
        [20, 74],
      ].map(([x, y]) => (
        <polygon key={`${x}`} points={starPoints(x, y, 2.2, 0.9, 4)} fill="#fff3b0" />
      ))}
      <path d="M30,113 C30,99 40,93 52,93 C64,93 74,99 74,113 Z" fill="#2b2b33" />
      <CatHead cx={52} cy={77} r={16} fur="#2b2b33" shade="rgba(0,0,0,0.25)" earInner="#55506e" eyes="wide" iris="#ffd23f" mouth="flat" />
      <path d="M41,86 q3,2 6,0 M57,86 q3,2 6,0" stroke="#7d74a8" strokeWidth="1.1" fill="none" strokeLinecap="round" />
      <g transform="translate(70 98)">
        <path d="M-8,-8 L6,-8 L5,8 Q-1,10 -7,8 Z" fill="#fff" />
        <path d="M6,-4 q6,0 5,5 q-1,4 -6,3" stroke="#fff" strokeWidth="2" fill="none" />
        <rect x="-7.4" y="-6.6" width="12.6" height="3" fill="#795548" />
        <path d="M-4,-11 q-2,-3 0,-6 M1,-11 q2,-3 0,-6" stroke="#cfd8dc" strokeWidth="1.2" fill="none" strokeLinecap="round" />
      </g>
      <circle cx="62" cy="99" r="4.6" fill="#2b2b33" />
    </g>
  ),
  'cards/cat_tam_the': () => (
    <g>
      <circle cx="52" cy="82" r="28" fill="#ffe0ec" />
      {[
        [80, 48, 4],
        [24, 58, 3],
        [84, 86, 3],
      ].map(([x, y, r]) => (
        <polygon key={x} points={starPoints(x, y, r, r * 0.35, 4)} fill="#ff8fb8" />
      ))}
      <path d="M28,113 C28,99 38,93 50,93 C62,93 72,99 72,113 Z" fill="#fff7ec" />
      <path d="M28,113 C28,104 33,98 40,95 L44,113 Z" fill="#f28c28" />
      <CatHead cx={48} cy={77} r={16} fur="#fff7ec" shade="rgba(150,110,80,0.14)" patches={['#f28c28', '#3a3346']} eyes="lashes" mouth="smile" blush earFur="#fff7ec" />
      <g transform="translate(64 60) rotate(15)">
        <path d="M0,0 L-8,-5 L-8,5 Z M0,0 L8,-5 L8,5 Z" fill="#ff5fa2" />
        <circle r="2.4" fill="#ff86bb" />
      </g>
      <g transform="rotate(-12 76 92)">
        <rect x="69" y="80" width="14" height="24" rx="3" fill="#2b2238" />
        <rect x="70.6" y="83" width="10.8" height="17" rx="1.4" fill="#9fe3ff" />
        <path d="M76,93.5 c-1.6,-2.4 -4.6,-0.6 -2.8,1.8 l2.8,3 l2.8,-3 c1.8,-2.4 -1.2,-4.2 -2.8,-1.8 Z" fill="#ff5fa2" />
      </g>
      <circle cx="72" cy="102" r="4.6" fill="#fff7ec" />
    </g>
  ),
  'cards/cat_xiem': () => (
    <g>
      <circle cx="52" cy="82" r="28" fill="#efe4fa" />
      {[
        [26, 52],
        [80, 56],
        [82, 98],
      ].map(([x, y]) => (
        <circle key={x} cx={x} cy={y} r="1.6" fill="#e2b13c" />
      ))}
      <path d="M28,113 C28,99 38,93 52,93 C66,93 76,99 76,113 Z" fill="#f3e2c7" />
      <path d="M44,93 L52,101 L60,93 Z" fill="#7a3fb0" />
      <CatHead cx={52} cy={76} r={16} fur="#f3e2c7" earFur="#6b4a3a" earInner="#8a6650" mask="#8a6650" eyes="smug" iris="#4aa3df" mouth="none" whiskers />
      <path d="M48,85 q4,-1.6 8,0" stroke={INK} strokeWidth="0.9" fill="none" strokeLinecap="round" />
      <path d="M40,58 L42,49 L47,55 L52,46 L57,55 L62,49 L64,58 Z" fill="#ffd23f" stroke="#e2a700" strokeWidth="0.8" strokeLinejoin="round" />
      <circle cx="52" cy="54.6" r="1.4" fill="#ef476f" />
      <g>
        <ellipse cx="76" cy="104" rx="9" ry="2.2" fill="#fff" stroke="#d4c3a6" strokeWidth="0.6" />
        <path d="M70,95 L82,95 Q81,103 76,103 Q71,103 70,95 Z" fill="#fff" stroke="#d4c3a6" strokeWidth="0.6" />
        <path d="M82,97 q4,0 3,3 q-1,2 -3.6,1.6" stroke="#d4c3a6" strokeWidth="1" fill="none" />
        <path d="M74,91 q-1.4,-2 0,-4 M78,91 q1.4,-2 0,-4" stroke="#cfd8dc" strokeWidth="1" fill="none" strokeLinecap="round" />
      </g>
      <circle cx="68" cy="97" r="4.2" fill="#6b4a3a" />
    </g>
  ),
  'cards/cat_beo': () => (
    <g>
      <circle cx="52" cy="82" r="29" fill="#ffe1d6" />
      <ellipse cx="50" cy="98" rx="30" ry="18" fill="#f08c6c" />
      <ellipse cx="50" cy="101" rx="18" ry="11" fill="#ffc9b5" />
      <CatHead cx={50} cy={70} r={16} fur="#f08c6c" stripes="#d4664a" eyes="happy" mouth="open" blush />
      <path d="M22,98 C22,94 28,92 50,92 C72,92 78,94 78,98 L74,110 Q72,113 68,113 L32,113 Q28,113 26,110 Z" fill="#9aa5b1" />
      <ellipse cx="50" cy="96" rx="28" ry="4.6" fill="#ffd54f" />
      <path d="M30,95 q4,3 8,0 q4,3 8,0 q4,3 8,0 q4,3 8,0 q4,3 8,0" stroke="#f4b400" strokeWidth="1.1" fill="none" />
      <rect x="21" y="96.6" width="58" height="2.4" fill="#7d8896" />
      <path d="M40,90 q-2,-4 0,-7 M50,89 q2,-4 0,-8 M60,90 q-2,-4 0,-7" stroke="#cfd8dc" strokeWidth="1.2" fill="none" strokeLinecap="round" />
      <path d="M72,60 L60,90 M77,62 L63,91" stroke="#a1887f" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="68" cy="80" r="4.6" fill="#f08c6c" />
    </g>
  ),
};

/** Mặt trước lá bài: khung + tiêu đề + biệt danh + hình. */
/**
 * Ghi nhớ theo mã lá: định nghĩa lá đến mới mỗi lần cập nhật ván (online là JSON mới) nhưng nội dung không đổi
 * → không vẽ lại cả hình SVG của từng lá trên tay mỗi khi có sự kiện.
 */
export const CardFace = memo(
  CardFaceSvg,
  (a, b) => a.def.id === b.def.id && a.def.artKey === b.def.artKey && a.def.title === b.def.title && a.def.color === b.def.color,
);

function CardFaceSvg({ def }: { def: CardDefinition }) {
  const draw = ART[def.artKey];
  const color = def.color ?? '#888';
  const titleColor = def.titleColor ?? color;
  const isBomb = def.category === 'exploding';
  const lines = (def.title ?? def.displayName.toUpperCase()).split('\n');
  const longest = Math.max(...lines.map((l) => l.length));
  const fs = Math.min(15, 80 / (longest * 0.63));
  const flavor = def.flavor ?? [];
  const right = def.flavorAlign === 'right';
  const fx = right ? 86 : 14;
  const titleY = lines.length > 1 ? 18 : 21.5;
  const fy = titleY + (lines.length - 1) * fs * 0.92 + 9;
  return (
    <svg viewBox="0 0 100 120" className="card-face-svg" role="img" aria-label={def.displayName}>
      <rect x="0.6" y="0.6" width="98.8" height="118.8" rx="11" fill="#fff" />
      <rect x="3" y="3" width="94" height="114" rx="9.5" fill={color} />
      <rect x="7" y="7" width="86" height="106" rx="6" fill="#fffdf8" />
      {draw ? draw() : <text x="50" y="80" textAnchor="middle" fontSize="34">🐾</text>}
      {!isBomb &&
        lines.map((l, i) => (
          <text key={i} x="50" y={titleY + i * fs * 0.92} textAnchor="middle" fontSize={fs} fontWeight="800" fill={titleColor} className="card-title">
            {l}
          </text>
        ))}
      {flavor[0] && (
        <text x={fx} y={fy} textAnchor={right ? 'end' : 'start'} fontSize="7.2" fontWeight="600" className="card-flavor">
          {flavor[0]}
        </text>
      )}
      {flavor[1] && (
        <text x={fx} y={fy + 10} textAnchor={right ? 'end' : 'start'} fontSize="10.5" fontWeight="800" className="card-flavor">
          {flavor[1]}
        </text>
      )}
      {def.badge && (
        <g>
          <circle cx="83" cy={fy + 3} r="8" fill={titleColor} stroke="#fff" strokeWidth="1.6" />
          <text x="83" y={fy + 7} textAnchor="middle" fontSize="11" fontWeight="800" fill="#fff">
            {def.badge}
          </text>
        </g>
      )}
    </svg>
  );
}

/** Dấu chân mèo nhỏ (hoạ tiết mặt sau lá bài, mắt Che Mắt). */
function PawPrint({ x, y, s = 1, rot = 0, fill }: { x: number; y: number; s?: number; rot?: number; fill: string }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${s})`} fill={fill}>
      <ellipse cx="0" cy="2.2" rx="3.4" ry="2.8" />
      <circle cx="-3.4" cy="-2" r="1.4" />
      <circle cx="-1.2" cy="-3.6" r="1.4" />
      <circle cx="1.2" cy="-3.6" r="1.4" />
      <circle cx="3.4" cy="-2" r="1.4" />
    </g>
  );
}

/** Mặt sau lá bài: nền đỏ san hô, hoạ tiết dấu chân, khung chỉ khâu, mặt mèo cam cười híp trong huy hiệu tròn. */
/** Mặt sau lá bài: không có props → vẽ một lần, các lần sau dùng lại. */
export const CardBackArt = memo(CardBackSvg);

function CardBackSvg() {
  const paws: [number, number, number, number][] = [
    [22, 26, 0.9, -20],
    [78, 22, 0.8, 25],
    [16, 62, 0.75, 10],
    [84, 66, 0.85, -15],
    [26, 98, 0.8, 20],
    [74, 100, 0.9, -25],
    [50, 104, 0.6, 0],
    [50, 18, 0.6, 0],
  ];
  return (
    <svg viewBox="0 0 100 120" aria-hidden="true" className="card-back-svg">
      <defs>
        <linearGradient id="cb-bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ff8a72" />
          <stop offset="1" stopColor="#e2463a" />
        </linearGradient>
        <radialGradient id="cb-badge" cx="0.45" cy="0.4" r="0.7">
          <stop offset="0" stopColor="#fffaf0" />
          <stop offset="1" stopColor="#ffe8cc" />
        </radialGradient>
      </defs>
      <rect x="0.6" y="0.6" width="98.8" height="118.8" rx="11" fill="#fff" />
      <rect x="3.5" y="3.5" width="93" height="113" rx="9" fill="url(#cb-bg)" />
      {/* hoạ tiết dấu chân + chấm sao mờ */}
      {paws.map(([x, y, sc, r]) => (
        <PawPrint key={`${x}-${y}`} x={x} y={y} s={sc} rot={r} fill="#fff" />
      ))}
      <g fill="#fff">
        {[
          [36, 34],
          [66, 40],
          [30, 80],
          [70, 84],
        ].map(([x, y]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="1" opacity="0.7" />
        ))}
      </g>
      <rect x="3.5" y="3.5" width="93" height="113" rx="9" fill="url(#cb-bg)" opacity="0.78" />
      {/* khung chỉ khâu */}
      <rect x="8.5" y="8.5" width="83" height="103" rx="6.5" fill="none" stroke="#fff" strokeWidth="1.4" strokeDasharray="3.2 2.4" strokeLinecap="round" opacity="0.9" />
      {/* huy hiệu tròn + mặt mèo cười híp */}
      <circle cx="50" cy="60" r="25" fill="url(#cb-badge)" stroke="#fff" strokeWidth="2.5" />
      <circle cx="50" cy="60" r="25" fill="none" stroke="#f5b27a" strokeWidth="1" opacity="0.6" />
      <g>
        <path d="M33,57 L34,40 L44,49 Z" fill="#f4a44a" stroke="#d9822a" strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M67,57 L66,40 L56,49 Z" fill="#f4a44a" stroke="#d9822a" strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M36,52 L36.5,44 L41.5,48.5 Z" fill="#ffb3c4" />
        <path d="M64,52 L63.5,44 L58.5,48.5 Z" fill="#ffb3c4" />
        <ellipse cx="50" cy="63" rx="19" ry="16" fill="#f7a94d" stroke="#d9822a" strokeWidth="1.2" />
        <path d="M46,48.5 q1,3 0,5 M50,47.5 q0,3.5 0,5.5 M54,48.5 q-1,3 0,5" stroke="#d9822a" strokeWidth="1.3" fill="none" strokeLinecap="round" />
        {/* mắt cười híp */}
        <path d="M40,62 q3.5,-4 7,0 M53,62 q3.5,-4 7,0" stroke="#4a2b1a" strokeWidth="1.8" fill="none" strokeLinecap="round" />
        {/* má hồng */}
        <ellipse cx="39.5" cy="68" rx="3.4" ry="2.2" fill="#ff8fa8" opacity="0.75" />
        <ellipse cx="60.5" cy="68" rx="3.4" ry="2.2" fill="#ff8fa8" opacity="0.75" />
        {/* mũi + miệng chữ w */}
        <path d="M48.3,66 L51.7,66 L50,68 Z" fill="#ff7f9a" />
        <path d="M46.5,69.5 q1.75,2 3.5,0 q1.75,2 3.5,0" stroke="#4a2b1a" strokeWidth="1.2" fill="none" strokeLinecap="round" />
        {/* ria */}
        <path d="M30,64 L38,65.5 M30,69 L38,68.5 M70,64 L62,65.5 M70,69 L62,68.5" stroke="#d9822a" strokeWidth="0.9" strokeLinecap="round" />
      </g>
      {/* dấu chân nhỏ ở 4 góc */}
      <PawPrint x={16} y={17} s={0.7} rot={-30} fill="#fff" />
      <PawPrint x={84} y={17} s={0.7} rot={30} fill="#fff" />
      <PawPrint x={16} y={104} s={0.7} rot={-150} fill="#fff" />
      <PawPrint x={84} y={104} s={0.7} rot={150} fill="#fff" />
    </svg>
  );
}

/** Avatar mèo cho người chơi, màu theo id. */
/** Avatar chỉ phụ thuộc id + bị loại hay chưa → ghi nhớ, khỏi vẽ lại mỗi lần bàn chơi cập nhật. */
export const Avatar = memo(AvatarSvg);

function AvatarSvg({ id, eliminated }: { id: string; eliminated?: boolean }) {
  const furs = ['#c79a6b', '#3a3346', '#f2a5a5', '#f3e2c7', '#9bb7d4', '#b5d99c', '#ffd166'];
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const fur = furs[h % furs.length];
  return (
    <svg viewBox="0 0 100 100" className="avatar-svg" aria-hidden="true">
      <CatHead cx={50} cy={58} r={30} fur={fur} eyes={eliminated ? 'x' : h % 3 === 0 ? 'happy' : 'open'} stripes={h % 4 === 1 ? '#7a5230' : undefined} earInner="#f6b8c8" />
    </svg>
  );
}

/** Vòng tròn trên tròng mắt Che Mắt: bán kính + số dấu chân mèo nằm trên vòng + góc bắt đầu (độ). */
const EYE_RINGS = [
  { r: 20, paws: 3, start: 30 },
  { r: 33, paws: 4, start: -60 },
];
/** Số tia sáng mảnh toả ra trên tròng mắt. */
const EYE_STREAKS = 48;
const EYE_STREAK_LINES = Array.from({ length: EYE_STREAKS }, (_, i) => {
  const a = (i / EYE_STREAKS) * 2 * Math.PI;
  const r0 = 9 + (i % 3) * 3;
  return { x1: 50 + r0 * Math.cos(a), y1: 50 + r0 * Math.sin(a), x2: 50 + 44 * Math.cos(a), y2: 50 + 44 * Math.sin(a) };
});
/** Vị trí dấu chân mèo trên các vòng (tính sẵn một lần). */
const EYE_PAWS = EYE_RINGS.flatMap(({ r, paws, start }) =>
  Array.from({ length: paws }, (_, i) => {
    const deg = start + (i * 360) / paws;
    const a = (deg * Math.PI) / 180;
    return { x: 50 + r * Math.cos(a), y: 50 + r * Math.sin(a), rot: deg + 90 };
  }),
);

/**
 * Mắt tím của lá bị Che Mắt: tròng tròn tím có tia sáng, viền tối, hai vòng tròn mảnh có dấu chân mèo
 * nằm trên vòng (nét riêng của Mèo Nổ), con ngươi đen và một đốm sáng phản chiếu.
 */
function HypnoEyeSvg() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <radialGradient id="hypno-eye-iris">
          <stop offset="0" stopColor="#c9a6ff" />
          <stop offset="0.62" stopColor="#9b5cf0" />
          <stop offset="0.86" stopColor="#5b25a8" />
          <stop offset="1" stopColor="#1a0833" />
        </radialGradient>
      </defs>
      <circle cx="50" cy="50" r="48" fill="url(#hypno-eye-iris)" />
      <g stroke="#e9dcff" strokeWidth="0.5" opacity="0.28">
        {EYE_STREAK_LINES.map((l, i) => (
          <line key={i} {...l} />
        ))}
      </g>
      {EYE_RINGS.map(({ r }) => (
        <circle key={r} cx="50" cy="50" r={r} fill="none" stroke="#120624" strokeWidth="1.6" />
      ))}
      {EYE_PAWS.map((p, i) => (
        <PawPrint key={i} x={+p.x.toFixed(1)} y={+p.y.toFixed(1)} rot={Math.round(p.rot)} fill="#120624" />
      ))}
      <circle cx="50" cy="50" r="6.5" fill="#120624" />
      <ellipse cx="34" cy="22" rx="3.2" ry="2" fill="#fff" opacity="0.9" transform="rotate(-25 34 22)" />
    </svg>
  );
}
export const HypnoEye = memo(HypnoEyeSvg);
