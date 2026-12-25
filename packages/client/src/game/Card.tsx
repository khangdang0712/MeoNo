import type { CardDefinition } from '@meo-no/engine';
import { useMemo, useState, type CSSProperties, type PointerEvent } from 'react';
import { CardBackArt, CardFace } from './art';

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

export function Card({ def, size = 'md', selected, dim, className = '', onClick, onPointerDown, title, unfog }: CardProps) {
  const Tag = onClick ? 'button' : 'div';
  const unfogging = unfog !== undefined && def.category !== 'hidden';
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const sparks = useMemo(() => (unfogging ? makeSparks(18) : []), [unfogging]);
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
          {/* Sương lóe sáng rồi vỡ thành bụi sao bay lên */}
          <div className="card-unfog" style={{ animationDelay: `${unfog}ms` }} aria-hidden="true">
            <CardFog />
          </div>
          <Sparks sparks={sparks} base={unfog! + 250} />
        </>
      )}
    </Tag>
  );
}

/**
 * Lá bị Che Mắt: không úp lại mà bị một màn sương ma mị phủ kín — sương tím trôi lững lờ,
 * đôi mắt ma lấp ló chớp chớp. Mỗi lá lệch nhịp một chút cho tự nhiên.
 */
function CardFog() {
  const [phase] = useState(() => -Math.random() * 6);
  return (
    <div className="card-fog" style={{ '--fog-delay': `${phase}s` } as CSSProperties} aria-hidden="true">
      <span className="fog-mist m1" />
      <span className="fog-mist m2" />
      <span className="fog-mist m3" />
      <span className="fog-eyes">
        <i />
        <i />
      </span>
      <span className="fog-q">?</span>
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
