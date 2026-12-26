import type { CardDefinition } from '@meo-no/engine';
import { useMemo, useState, type CSSProperties, type PointerEvent } from 'react';
import { CardBackArt, CardFace, HypnoEye } from './art';

interface CardProps {
  def: CardDefinition;
  size?: 'sm' | 'md' | 'lg';
  selected?: boolean;
  dim?: boolean;
  className?: string;
  onClick?: (e: React.MouseEvent<HTMLElement>) => void;
  onPointerDown?: (e: PointerEvent<HTMLElement>) => void;
  title?: string;
  /** Vừa hết bị Che Mắt: lớp sương tím phủ lên rồi tan dần sau `unfog` ms (trễ để các lá tan lần lượt). */
  unfog?: number;
}

/** Hạt bụi sao ngẫu nhiên (vị trí, hướng bay, cỡ, độ trễ) cho hiệu ứng sương tan. */
export function makeSparks(n: number, rise = 60): CSSProperties[] {
  return Array.from({ length: n }, () => ({
    '--x': `${8 + Math.random() * 84}%`,
    '--y': `${10 + Math.random() * 80}%`,
    '--dx': `${(Math.random() - 0.5) * 40}px`,
    '--dy': `${-(rise * 0.4 + Math.random() * rise)}px`,
    '--s': `${8 + Math.random() * 9}px`,
    '--d': `${Math.round(Math.random() * 260)}ms`,
  })) as CSSProperties[];
}

/** Lớp các hạt bụi sao bay lên (đặt chồng lên lá, không bị cắt mép). */
export function Sparks({ sparks, base }: { sparks: CSSProperties[]; base: number }) {
  return (
    <span className="sparks" style={{ '--base': `${base}ms` } as CSSProperties} aria-hidden="true">
      {sparks.map((st, i) => (
        <i key={i} style={st} />
      ))}
    </span>
  );
}

/** Số hạt sáng mỗi lá khi tan sương (ít cho nhẹ máy: tay bài có thể tới 10+ lá). */
const UNFOG_SPARKS = 5;

export function Card({ def, size = 'md', selected, dim, className = '', onClick, onPointerDown, title, unfog }: CardProps) {
  const Tag = onClick ? 'button' : 'div';
  const unfogging = unfog !== undefined && def.category !== 'hidden';
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const sparks = useMemo(() => (unfogging ? makeSparks(UNFOG_SPARKS) : []), [unfogging]);
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      className={`card card-${size} cat-${def.category} ${selected ? 'is-selected' : ''} ${dim ? 'is-dim' : ''} ${className}`}
      style={{ ['--card-color' as string]: def.color ?? '#888' }}
      onClick={onClick}
      onPointerDown={onPointerDown}
      title={title ?? `${def.displayName} — ${def.description}`}
      aria-pressed={onClick ? !!selected : undefined}
    >
      {def.category === 'hidden' ? <CardFog /> : <CardFace def={def} />}
      {unfogging && (
        <>
          {/* Sương trôi lên rồi tan, vệt sáng lướt qua, vài hạt sáng — chỉ transform / opacity cho mượt */}
          <div className="card-unfog" style={{ animationDelay: `${unfog}ms` }} aria-hidden="true">
            <CardFog still />
          </div>
          <div className="card-unfog-sheen" style={{ animationDelay: `${unfog! + 120}ms` }} aria-hidden="true" />
          <Sparks sparks={sparks} base={unfog! + 200} />
        </>
      )}
    </Tag>
  );
}

/**
 * Lá bị Che Mắt: không úp lại mà bị một màn sương ma mị phủ kín — sương tím trôi lững lờ,
 * đôi mắt ma lấp ló chớp chớp. Mỗi lá lệch nhịp một chút cho tự nhiên.
 */
/** Lớp sương che mặt lá + mắt tím. `still`: đứng yên, không làm mờ (dùng khi đang tan — đỡ vẽ lại từng khung hình). */
function CardFog({ still }: { still?: boolean }) {
  const [phase] = useState(() => -Math.random() * 6);
  return (
    <div className={`card-fog ${still ? 'is-still' : ''}`} style={{ '--fog-delay': `${phase}s` } as CSSProperties} aria-hidden="true">
      <span className="fog-mist m1" />
      <span className="fog-mist m2" />
      <span className="fog-mist m3" />
      <span className="fog-eye">
        <HypnoEye />
      </span>
    </div>
  );
}

export function CardBack({ size = 'md', className = '' }: { size?: 'sm' | 'md' | 'lg'; className?: string }) {
  return (
    <div className={`card card-back card-${size} ${className}`}>
      <CardBackArt />
    </div>
  );
}
