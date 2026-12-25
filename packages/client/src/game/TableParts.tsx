import { viewDef, type CardInstance, type PlayerView, type PublicPlayer } from '@meo-no/engine';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { Avatar, CardBackArt } from './art';
import { Card, makeSparks, Sparks } from './Card';
import { CatPaw } from './Flights';
import { sfx } from './sound';
import { secondsLeft, TICK_FAST, useNow } from './useNow';

/**
 * Quả bom "đập như tim" trên avatar người vừa dính Mèo Nổ: vòng đếm ngược quanh avatar,
 * càng gần hết giờ đập càng nhanh. sound = phát tiếng thình thịch (chỉ bật ở một chỗ để không bị lặp).
 */
export function BombTicker({ deadline, total, offset, big, sound }: { deadline: number | null; total: number; offset: number; big?: boolean; sound?: boolean }) {
  const now = useNow(offset, true, TICK_FAST);
  const left = deadline === null ? total : Math.max(0, deadline - now);
  const frac = total > 0 ? Math.min(1, left / total) : 1;
  const beat = frac > 0.6 ? 0.95 : frac > 0.3 ? 0.6 : 0.36;
  // Âm thanh bom hẹn giờ: tích-tắc theo nhịp, 3 giây cuối chuyển sang bíp nhanh hơn (chỉ một chỗ bật sound)
  const critical = left > 0 && left <= 3000;
  useEffect(() => {
    if (!sound || left <= 0) return;
    let n = 0;
    const play = () => {
      if (critical) sfx.bombBeep(1 - left / 3000);
      else sfx.bombTick(n++ % 2 === 1);
    };
    play();
    // Nhịp thưa, nhẹ: mỗi nhịp tim một tiếng; 3 giây cuối cũng chỉ ~2,5 tiếng/giây
    const id = setInterval(play, critical ? 400 : beat * 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sound, beat, critical]);
  const r = 27;
  const c = 2 * Math.PI * r;
  return (
    <div
      className={`bomb-ticker ${big ? 'is-big' : ''} ${frac < 0.3 ? 'is-critical' : ''}`}
      style={{ '--beat': `${beat}s` } as CSSProperties}
      role="timer"
      aria-label={`Bom sắp nổ, còn ${Math.ceil(left / 1000)} giây`}
    >
      <svg viewBox="0 0 60 60" aria-hidden="true">
        <circle cx="30" cy="30" r={r} fill="none" stroke="rgba(0,0,0,0.3)" strokeWidth="3.5" />
        <circle cx="30" cy="30" r={r} fill="none" stroke="#ff4d2e" strokeWidth="3.5" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - frac)} transform="rotate(-90 30 30)" />
        <g className="bomb-beat">
          <circle cx="30" cy="33" r="12" fill="#2b2b33" stroke="#ff6a3c" strokeWidth="1.2" />
          <ellipse cx="25.5" cy="28.5" rx="3.4" ry="2" fill="#fff" opacity="0.4" transform="rotate(-35 25.5 28.5)" />
          <rect x="33.5" y="19" width="5" height="4.4" rx="0.8" fill="#55555f" transform="rotate(35 36 21)" />
          <path d="M38,18.5 q3,-5 7,-3" stroke="#8d6e63" strokeWidth="1.4" fill="none" strokeLinecap="round" />
          <circle cx="45.5" cy="15" r="2.6" fill="#ffb02e" className="bomb-spark" />
        </g>
      </svg>
      <span className="bomb-sec">{Math.ceil(left / 1000)}</span>
    </div>
  );
}

/** Đồng hồ bấm giờ đếm ngược theo deadline của server. */
export function Stopwatch({ deadline, offset }: { deadline: number | null; offset: number }) {
  const now = useNow(offset, deadline !== null);
  if (deadline === null) return null;
  const left = secondsLeft(deadline, now);
  return (
    <div className={`stopwatch ${left <= 5 ? 'is-urgent' : ''}`} role="timer" aria-label={`Còn ${left} giây`}>
      <svg viewBox="0 0 60 66" aria-hidden="true">
        <rect x="25" y="1" width="10" height="7" rx="2" fill="#2b2238" />
        <rect x="45" y="10" width="7" height="5" rx="1.5" fill="#2b2238" transform="rotate(40 48 12)" />
        <circle cx="30" cy="38" r="25" fill="#fff" stroke="#2b2238" strokeWidth="4" />
      </svg>
      <span>{left}</span>
    </div>
  );
}

/** "⏱ 15s" — số giây còn lại của lượt (dạng chữ, dùng trên thanh "Lượt của bạn"). */
export function Seconds({ deadline, offset }: { deadline: number | null; offset: number }) {
  const now = useNow(offset, deadline !== null);
  if (deadline === null) return null;
  const left = secondsLeft(deadline, now);
  return <span className={left <= 5 ? 'is-urgent' : ''}>⏱ {left}s</span>;
}

/** Dấu Hớt Tay Trên: lá kế tiếp người này rút sẽ về tay takerId. */
function TakerBadge({ v, takerId }: { v: PlayerView; takerId: string }) {
  const name = v.players.find((p) => p.id === takerId)?.name ?? '?';
  return (
    <span className="badge badge-taker" title={`${takerId === v.you ? 'Bạn' : name} sẽ hớt lá kế tiếp người này rút`}>
      🫳
    </span>
  );
}

/** Lá bị Đánh Dấu: lật ngửa nhỏ cạnh quạt bài cho cả bàn thấy. */
function MarkedCards({ v, cards }: { v: PlayerView; cards: CardInstance[] }) {
  return (
    <div className="marked-cards" aria-label="Lá bị đánh dấu">
      {cards.map((c) => (
        <Card key={c.iid} def={viewDef(v, c.cardId)} size="sm" className="marked-card" />
      ))}
    </div>
  );
}

/** Quạt bài úp dưới avatar đối thủ — số lá = số lá trên tay. */
/** Mặt sau lá bị Che Mắt trong quạt bài: sương tím, mắt ma phát sáng. */
function FanFogSvg() {
  return (
    <svg viewBox="0 0 100 120" aria-hidden="true">
      <rect x="2" y="2" width="96" height="116" rx="12" fill="#24164d" stroke="#b296ff" strokeWidth="5" />
      <ellipse cx="50" cy="40" rx="60" ry="22" fill="#cdb9ff" opacity="0.28" />
      <ellipse cx="50" cy="88" rx="55" ry="18" fill="#a68cff" opacity="0.22" />
      <ellipse cx="36" cy="58" rx="9" ry="5" fill="#d6fbff" />
      <ellipse cx="64" cy="58" rx="9" ry="5" fill="#d6fbff" />
    </svg>
  );
}

export function Fan({ count, blind }: { count: number; blind?: boolean }) {
  const shown = Math.min(count, 9);
  const spread = Math.min(56, shown * 9);
  // Vừa hết bị Che Mắt: sương tím phủ trên quạt bài tan dần (từng lá một) chứ không đổi màu ngay
  const [unfog, setUnfog] = useState(false);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const fanSparks = useMemo(() => (unfog ? Array.from({ length: shown }, () => makeSparks(4, 30)) : []), [unfog]);
  const wasBlind = useRef(!!blind);
  useEffect(() => {
    if (wasBlind.current && !blind) {
      setUnfog(true);
      const t = setTimeout(() => setUnfog(false), 2200);
      wasBlind.current = false;
      return () => clearTimeout(t);
    }
    wasBlind.current = !!blind;
  }, [blind]);
  return (
    <div className={`fan ${blind ? 'is-blind' : ''}`} aria-label={`${count} lá${blind ? ' (đang bị Che Mắt)' : ''}`}>
      {Array.from({ length: shown }, (_, i) => {
        const a = shown === 1 ? 0 : -spread / 2 + (spread * i) / (shown - 1);
        return (
          <span key={i} className="fan-card" style={{ transform: `rotate(${a}deg)` }}>
            {blind ? (
              <FanFogSvg />
            ) : (
              <CardBackArt />
            )}
            {!blind && unfog && (
              <>
                <span className="fan-unfog" style={{ animationDelay: `${i * 110}ms` }}>
                  <FanFogSvg />
                </span>
                <Sparks sparks={fanSparks[i]} base={i * 110 + 200} />
              </>
            )}
          </span>
        );
      })}
      <span className="fan-count">{count}</span>
    </div>
  );
}

const bombTotal = (v: PlayerView) => v.rules.timeouts.bombMs ?? 7000;

/** Người này đang phải làm gì (thay cho bảng thông báo giữa bàn): biểu tượng + hạn chót, hiện ngay trên avatar. */
function doingOf(v: PlayerView, pid: string): { icon: string; label: string; deadline: number | null } | null {
  if (v.phase === 'AWAITING_FAVOR' && v.favor?.targetId === pid) return { icon: '🫳', label: 'Đang bị cướp bài — chọn lá để đưa', deadline: v.favor.deadline };
  if (v.phase === 'DEFUSE_PLACEMENT' && v.defuse?.playerId === pid)
    return v.defuse.kind === 'bury'
      ? { icon: '⛏️', label: 'Đang bí mật chôn lá vào cọc', deadline: v.defuse.deadline }
      : { icon: '✂️', label: 'Đang bí mật đặt lại Mèo Nổ', deadline: v.defuse.deadline };
  if (v.phase === 'AWAITING_REORDER' && v.reorder?.playerId === pid) return { icon: '🎩', label: 'Đang bí mật xếp lại bài', deadline: v.reorder.deadline };
  if (v.phase === 'AWAITING_DIG' && v.dig?.playerId === pid) return { icon: '⛏️', label: 'Đang Đào Sâu', deadline: v.dig.deadline };
  if (v.phase === 'AWAITING_GARBAGE' && v.garbage?.waiting.includes(pid)) return { icon: '🗑️', label: 'Đang chọn lá bỏ vào cọc', deadline: v.garbage.deadline };
  return null;
}

/** Trạng thái một ghế suy ra từ góc nhìn — dùng chung cho ghế đối thủ và ghế mình. */
function seatState(v: PlayerView, p: PublicPlayer) {
  return {
    isCurrent: v.status === 'PLAYING' && v.currentPlayerId === p.id,
    ticking: v.phase === 'BOMB_TICKING' && v.bomb?.playerId === p.id,
    dead: p.status === 'ELIMINATED' || p.status === 'LEFT',
  };
}

/** Avatar + các huy hiệu (bom đang đập, số lượt, việc đang làm, Che Mắt, ôm bom, bị hớt, thắng) — dùng chung cho mọi ghế. */
/**
 * Hiệu ứng Vả trên avatar: tay mèo vung từ bên cạnh tát vào, lúc chạm (26%) avatar giật lệch, má ửng đỏ, chữ "BỐP!" bật ra.
 * Chỉ dùng transform / opacity (xem CSS .slap-*). `key` đổi mỗi cú tát để chạy lại từ đầu.
 */
function SlapFx() {
  return (
    <span className="slap-fx" aria-hidden="true">
      <span className="slap-cheek" />
      <span className="slap-paw">
        <CatPaw />
      </span>
      <span className="slap-burst">BỐP!</span>
    </span>
  );
}

function SeatAvatar({ p, v, offset, doing, slapKey }: { p: PublicPlayer; v: PlayerView; offset: number; doing?: ReturnType<typeof doingOf>; slapKey?: number }) {
  const { isCurrent, ticking, dead } = seatState(v, p);
  return (
    <div className={`seat-avatar ${slapKey ? 'is-slapped' : ''}`} key={slapKey ? `slap-${slapKey}` : 'avatar'}>
      {slapKey && <SlapFx />}
      <Avatar id={p.id} eliminated={dead} />
      {ticking && <BombTicker deadline={v.bomb!.deadline} total={bombTotal(v)} offset={offset} sound />}
      {isCurrent && v.turnsRemaining > 1 && (
        <span className="badge badge-turns" title={`Còn ${v.turnsRemaining} lượt`}>
          ×{v.turnsRemaining}
        </span>
      )}
      {doing && (
        <span className="badge badge-acting" title={doing.label}>
          {doing.icon} <Seconds deadline={doing.deadline} offset={offset} />
        </span>
      )}
      {v.blinded.includes(p.id) && (
        <span className="badge badge-blind" title="Đang bị Che Mắt">
          🙈
        </span>
      )}
      {p.heldBombs > 0 && (
        <span className="badge badge-bomb" title={`Đang ôm ${p.heldBombs} Mèo Nổ`}>
          💣{p.heldBombs > 1 ? `×${p.heldBombs}` : ''}
        </span>
      )}
      {p.takenBy && <TakerBadge v={v} takerId={p.takenBy} />}
      {p.status === 'WINNER' && <span className="badge badge-crown">👑</span>}
    </div>
  );
}

export function OpponentSeat({
  p,
  v,
  online,
  style,
  hit,
  offset,
  onPick,
  autopilot,
  isNext,
  slapKey,
}: {
  p: PublicPlayer;
  v: PlayerView;
  online?: boolean;
  style: React.CSSProperties;
  hit?: boolean;
  offset: number;
  /** Đang chọn mục tiêu (Cướp Bài, Che Mắt…) và người này chọn được → bấm avatar để chọn. */
  onPick?: () => void;
  /** Mất kết nối và máy đang chơi thay. */
  autopilot?: boolean;
  /** Người đánh kế tiếp → vầng sáng xanh lá. */
  isNext?: boolean;
  /** Vừa bị Vả (mỗi cú tát một số mới) → hiệu ứng tay mèo tát. */
  slapKey?: number;
}) {
  const { ticking, isCurrent, dead } = seatState(v, p);
  const doing = doingOf(v, p.id);
  const status =
    p.status === 'WINNER'
      ? 'Thắng'
      : p.status === 'ELIMINATED'
        ? 'Đã nổ'
        : p.status === 'LEFT'
          ? 'Đã rời'
          : autopilot
            ? '🤖 Máy chơi thay'
            : online === false
              ? 'Mất kết nối'
              : '';
  return (
    <div
      className={`seat-slot ${onPick ? 'is-targetable' : ''}`}
      style={style}
      data-seat={p.id}
      role={onPick ? 'button' : undefined}
      tabIndex={onPick ? 0 : undefined}
      aria-label={onPick ? `Chọn ${p.name}` : undefined}
      onClick={onPick}
      onKeyDown={onPick ? (e) => (e.key === 'Enter' || e.key === ' ') && onPick() : undefined}
    >
      <div className={`seat ${isCurrent ? 'is-current' : ''} ${isNext && !isCurrent ? 'is-next' : ''} ${dead ? 'is-dead' : ''} ${p.status === 'WINNER' ? 'is-winner' : ''} ${online === false && !dead ? 'is-offline' : ''} ${hit ? 'is-hit' : ''} ${ticking ? 'has-bomb' : ''}`}>
        <div className="seat-name">{p.name}</div>
        <SeatAvatar p={p} v={v} offset={offset} doing={doing} slapKey={slapKey} />
        {!dead && <Fan count={p.handCount} blind={v.blinded.includes(p.id)} />}
        {!dead && p.marked.length > 0 && <MarkedCards v={v} cards={p.marked} />}
        {isCurrent && v.phase === 'ACTION_WINDOW' && <Stopwatch deadline={v.turnDeadline} offset={offset} />}
        {status && <span className={`seat-status ${online === false ? 'is-offline' : ''}`}>{status}</span>}
      </div>
    </div>
  );
}

/** Tới lượt mình: vòng vàng có vệt sáng chạy quanh + sóng lan nhẹ ra ngoài. */
function TurnHalo() {
  return (
    <span className="turn-halo" aria-hidden="true">
      <span className="halo-wave" />
      <span className="halo-wave is-late" />
      <span className="halo-track" />
      <span className="halo-sweep" />
    </span>
  );
}

export function MySeat({
  p,
  v,
  offset,
  hit,
  onSelfDestruct,
  isNext,
  slapKey,
}: {
  p: PublicPlayer;
  v: PlayerView;
  offset: number;
  hit?: boolean;
  /** Bom đang đập mà không còn Gỡ Boom: chạm avatar để nổ luôn. */
  onSelfDestruct?: () => void;
  /** Mình đánh kế tiếp → vầng sáng xanh lá. */
  isNext?: boolean;
  /** Vừa bị Vả → hiệu ứng tay mèo tát. */
  slapKey?: number;
}) {
  const { ticking, isCurrent, dead } = seatState(v, p);
  return (
    <div className={`my-seat ${isCurrent ? 'is-current' : ''} ${isNext && !isCurrent ? 'is-next' : ''} ${dead ? 'is-dead' : ''} ${hit ? 'is-hit' : ''} ${ticking ? 'has-bomb' : ''}`} data-seat={p.id}>
      <div className="seat-name">{p.name}</div>
      <div
        className={`my-avatar ${onSelfDestruct ? 'is-self-destruct' : ''}`}
        role={onSelfDestruct ? 'button' : undefined}
        tabIndex={onSelfDestruct ? 0 : undefined}
        aria-label={onSelfDestruct ? 'Nổ luôn (không còn Gỡ Boom)' : undefined}
        onClick={onSelfDestruct}
        onKeyDown={onSelfDestruct ? (e) => (e.key === 'Enter' || e.key === ' ') && onSelfDestruct() : undefined}
      >
        {onSelfDestruct && <span className="self-destruct-hint">💥 Chạm để nổ luôn</span>}
        {/* Vầng mây tròn phồng xẹp + sao lấp lánh: chỉ hiện khi tới lượt mình */}
        {isCurrent && <TurnHalo />}
        <SeatAvatar p={p} v={v} offset={offset} slapKey={slapKey} />
      </div>
      {isCurrent && v.phase === 'ACTION_WINDOW' && <Stopwatch deadline={v.turnDeadline} offset={offset} />}
    </div>
  );
}

/**
 * Xếp ghế đối thủ ngồi vòng quanh thảm: người đầu / cuối ngồi hai bên thảm, những người khác vòng phía trên.
 * Đo thảm thật (offset* — không bị ảnh hưởng khi cả sân khấu xoay ngang) và đo lại khi đổi kích thước.
 * Màn hẹp không đủ chỗ hai bên thảm → quay về kiểu cung tròn phía trên như cũ.
 */
export function useSeatLayout(k: number, arcRef: RefObject<HTMLElement | null>, matRef: RefObject<HTMLElement | null>): CSSProperties[] {
  const [pos, setPos] = useState<CSSProperties[] | null>(null);
  useLayoutEffect(() => {
    const arc = arcRef.current;
    const mat = matRef.current;
    if (!arc || !mat) return;
    const measure = () => {
      const row = mat.offsetParent as HTMLElement | null; // .center-row
      if (!row) return;
      const W = arc.offsetWidth;
      const H = arc.offsetHeight;
      const mx = row.offsetLeft - arc.offsetLeft + mat.offsetLeft;
      const my = row.offsetTop - arc.offsetTop + mat.offsetTop;
      const mw = mat.offsetWidth;
      const mh = mat.offsetHeight;
      const slot = arc.querySelector<HTMLElement>('.seat-slot');
      const sw = slot?.offsetWidth || 110;
      const sh = slot?.offsetHeight || 110;
      const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
      if (Math.min(mx, W - mx - mw) < sw + 6) {
        // Không đủ chỗ hai bên thảm: cung tròn trong phần phía trên thảm
        const rowH = row.offsetTop - arc.offsetTop;
        setPos(
          arcPositions(k).map((p) => ({ left: (W * parseFloat(p.left)) / 100, top: (rowH * parseFloat(p.top)) / 100 })),
        );
        return;
      }
      // Vòng cung (nửa elip) quanh thảm: hai đầu ngang giữa thảm, đỉnh phía trên thảm
      const cx = mx + mw / 2;
      const cy = my + mh / 2;
      // Chừa khoảng thở giữa ghế và thảm: lấy một phần chỗ trống còn dư hai bên / phía trên
      const gapX = clamp((Math.min(mx, W - mx - mw) - sw) * 0.6, 14, 80);
      const gapY = clamp((my - sh) * 0.7, 6, 44);
      const rx = mw / 2 + sw / 2 + gapX;
      const ry = mh / 2 + sh / 2 + gapY;
      // Ghế không được đè lên thảm: vùng cấm = thảm nới thêm nửa ghế
      const hx = mw / 2 + sw / 2 + 6;
      const hy = mh / 2 + sh / 2 + 4;
      const degs = k === 1 ? [270] : k === 2 ? [205, 335] : Array.from({ length: k }, (_, i) => 180 + (i * 180) / (k - 1));
      setPos(
        degs.map((d) => {
          const a = (d * Math.PI) / 180;
          let dx = rx * Math.cos(a);
          let dy = ry * Math.sin(a);
          // Lỡ rơi vào góc thảm → đẩy ra ngoài theo hướng từ tâm (giữ dáng vòng cung)
          if (Math.abs(dx) < hx && Math.abs(dy) < hy) {
            const t = Math.min(Math.abs(dx) > 0.01 ? hx / Math.abs(dx) : Infinity, Math.abs(dy) > 0.01 ? hy / Math.abs(dy) : Infinity);
            dx *= t;
            dy *= t;
          }
          return { left: clamp(cx + dx, sw / 2 + 4, W - sw / 2 - 4), top: clamp(cy + dy - sh / 2, 2, H - sh - 2) };
        }),
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(arc);
    ro.observe(mat);
    return () => ro.disconnect();
  }, [k, arcRef, matRef]);
  return pos ?? arcPositions(k);
}

/** Vị trí các đối thủ trên cung tròn phía trên bàn (theo thứ tự lượt, từ trái sang phải). */
export function arcPositions(k: number): { left: string; top: string }[] {
  return Array.from({ length: k }, (_, i) => {
    const deg = 180 + ((i + 1) * 180) / (k + 1);
    const a = (deg * Math.PI) / 180;
    return { left: `${50 + 40 * Math.cos(a)}%`, top: `${82 + 76 * Math.sin(a)}%` };
  });
}
