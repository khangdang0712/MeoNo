import { cardName, viewDef, type CardDefinition, type CardInstance, type PlayerView, type PublicPlayer, type RuleSet } from '@meo-no/engine';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Avatar } from './art';
import { Card } from './Card';
import { Countdown } from './Countdown';
import { futureSlotLabel } from './describe';
import { secondsLeft, useNow } from './useNow';

export function Modal({ title, children, onClose, wide, tone }: { title: ReactNode; children: ReactNode; onClose?: () => void; wide?: boolean; tone?: 'danger' | 'good' }) {
  useEffect(() => {
    if (!onClose) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className={`modal ${wide ? 'modal-wide' : ''} ${tone ? `modal-${tone}` : ''}`} role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>{title}</h2>
          {onClose && (
            <button className="icon-btn" onClick={onClose} aria-label="Đóng">
              ✕
            </button>
          )}
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

/** Bộ ba: chọn loại bài muốn đòi. */
export function RequestPicker({ definitions, onPick, onClose }: { definitions: CardDefinition[]; onPick: (cardId: string) => void; onClose: () => void }) {
  const options = definitions.filter((d) => d.category !== 'exploding');
  return (
    <Modal title="Bạn muốn đòi lá gì?" onClose={onClose} wide>
      <div className="card-grid">
        {options.map((d) => (
          <Card key={d.id} def={d} size="sm" onClick={() => onPick(d.id)} />
        ))}
      </div>
    </Modal>
  );
}

/** Đặt lại Mèo Nổ sau khi gỡ: chạm một nút là đặt luôn (vị trí là bí mật). */
export function DefusePlacement({ view, offset, onPlace }: { view: PlayerView; offset: number; onPlace: (pos: number | 'random') => void }) {
  const max = view.drawPileCount;
  const options: [string, number | 'random'][] = [
    ['Trên cùng', 0],
    ['Thứ 2', 1],
    ['Dưới cùng', max],
  ];
  const seen = new Set<number>();
  const buttons = options.filter(([, p]) => typeof p === 'number' && p <= max && !seen.has(p) && seen.add(p));
  const kind = view.defuse?.kind ?? 'defuse';
  const card = view.defuse?.card;
  const title = kind === 'implode' ? '🕳️ Đặt lại Mèo Hố Đen' : kind === 'bury' ? '⛏️ Chôn Bài' : '✂️ Đặt lại Mèo Nổ';
  return (
    <Modal title={title} tone="good">
      <Countdown deadline={view.defuse?.deadline ?? null} total={view.rules.timeouts.defuseMs} offset={offset} />
      {card && (
        <div className="place-card">
          <Card def={viewDef(view, card.cardId)} size="sm" />
          <span>
            {kind === 'implode'
              ? 'Lá này đã lật ngửa — cả bàn sẽ thấy bạn đặt nó ở đâu. Lần tới ai rút phải sẽ bị loại.'
              : `Lá trên cùng là ${viewDef(view, card.cardId).displayName}. Chọn chỗ chôn nó (chỉ bạn biết).`}
          </span>
        </div>
      )}
      <div className="place-quick">
        {buttons.map(([label, p]) => (
          <button key={label} className="btn" onClick={() => onPlace(p)}>
            {label}
          </button>
        ))}
        <button className="btn btn-primary btn-dice" onClick={() => onPlace('random')} title="Ngẫu nhiên" aria-label="Đặt ngẫu nhiên">
          🎲
        </button>
      </div>
      <PlaceAt max={max + 1} onPlace={(n) => onPlace(n - 1)} />
    </Modal>
  );
}

/** Đặt bom ở vị trí tùy chọn: gõ số hoặc bấm − / + (1 = trên cùng, lớn nhất = dưới cùng). */
function PlaceAt({ max, onPlace }: { max: number; onPlace: (n: number) => void }) {
  const [text, setText] = useState('4');
  const clamp = (n: number) => Math.min(max, Math.max(1, Math.round(n) || 1));
  const n = clamp(Number(text));
  const step = (d: number) => setText(String(clamp(n + d)));
  if (max < 2) return null;
  return (
    <form
      className="place-at"
      onSubmit={(e) => {
        e.preventDefault();
        onPlace(n);
      }}
    >
      <span>Thứ</span>
      <button type="button" className="btn btn-step" onClick={() => step(-1)} aria-label="Lên trên một lá">
        −
      </button>
      <input
        type="number"
        inputMode="numeric"
        min={1}
        max={max}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => setText(String(n))}
        onFocus={(e) => e.target.select()}
        aria-label="Vị trí đặt Mèo Nổ"
      />
      <button type="button" className="btn btn-step" onClick={() => step(1)} aria-label="Xuống dưới một lá">
        +
      </button>
      <span className="muted">/ {max}</span>
      <button type="submit" className="btn btn-primary">
        Đặt
      </button>
    </form>
  );
}

/** Mèo Thần: chọn lá hành động để hóa thân. */
export function WildPicker({ view, choices, onPick, onClose }: { view: PlayerView; choices: CardDefinition[]; onPick: (d: CardDefinition) => void; onClose: () => void }) {
  return (
    <Modal title="✨ Mèo Thần hóa thân thành lá nào?" onClose={onClose} wide>
      <div className="card-grid wild-grid">
        {choices.map((d) => (
          <button key={d.id} className="wild-choice" onClick={() => onPick(d)} title={d.description}>
            <Card def={viewDef(view, d.id)} size="sm" />
            <span>{d.displayName}</span>
          </button>
        ))}
      </div>
    </Modal>
  );
}

/** Đào Sâu: xem lá trên cùng rồi chọn lấy lá đó hay lá kế tiếp. */
export function DigChoice({ view, card, offset, onChoose }: { view: PlayerView; card: CardInstance; offset: number; onChoose: (take: 'top' | 'next') => void }) {
  return (
    <Modal title="⛏️ Đào Sâu — lá trên cùng" tone="good">
      <Countdown deadline={view.dig?.deadline ?? null} total={view.rules.timeouts.favorMs} offset={offset} />
      <div className="detail">
        <Card def={viewDef(view, card.cardId)} size="md" />
      </div>
      <div className="detail-actions">
        <button className="btn btn-primary" onClick={() => onChoose('top')}>
          Lấy lá này
        </button>
        <button className="btn" onClick={() => onChoose('next')}>
          Bỏ qua, lấy lá kế tiếp
        </button>
      </div>
      <p className="muted small">Hết giờ sẽ tự lấy lá này. Lá kế tiếp thì không được xem trước.</p>
    </Modal>
  );
}

export function FuturePeek({ view, cards, onClose, title }: { view: PlayerView; cards: CardInstance[]; onClose: () => void; title?: string }) {
  return (
    <Modal title={title ?? '🔮 Tiên Tri — các lá trên cùng'} onClose={onClose} wide>
      {cards.length === 0 ? (
        <p>Chồng rút đã hết.</p>
      ) : (
        <div className="future-row">
          {cards.map((c, i) => (
            <div key={c.iid} className="future-item">
              <span className="future-pos">{futureSlotLabel(i)}</span>
              <Card def={viewDef(view, c.cardId)} size="md" />
            </div>
          ))}
        </div>
      )}
      <button className="btn btn-primary btn-block" onClick={onClose}>
        Đã nhớ
      </button>
    </Modal>
  );
}

/** Lá Xếp Lại: sắp xếp lại các lá trên cùng (phần tử đầu = trên cùng). */
/** Lá Xếp Lại: kéo thả để sắp lại các lá trên cùng (trái = trên cùng). Thứ tự tự lưu sau lần kéo cuối. */
export function ReorderFuture({ view, offset, onConfirm }: { view: PlayerView; offset: number; onConfirm: (order: string[]) => void }) {
  const initial = view.reorder?.cards ?? [];
  const [order, setOrder] = useState<CardInstance[]>(initial);
  const [picked, setPicked] = useState<number | null>(null);
  const [draggingIid, setDraggingIid] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const slots = useRef<(HTMLDivElement | null)[]>([]);
  const dragState = useRef<{ iid: string; x: number; y: number; pointerId: number; moved: boolean } | null>(null);
  const orderRef = useRef(order);
  orderRef.current = order;
  const sent = useRef(false);

  // Không có nút xác nhận: thứ tự tự gửi sau 1,5 giây kể từ lần đổi cuối (không gửi khi đang kéo)
  useEffect(() => {
    if (!touched || draggingIid || sent.current) return;
    const t = setTimeout(() => {
      sent.current = true;
      onConfirm(orderRef.current.map((c) => c.iid));
    }, 1500);
    return () => clearTimeout(t);
  }, [order, touched, draggingIid, onConfirm]);

  // Chạm lá này rồi chạm lá khác để đổi chỗ (dự phòng cho ai không quen kéo)
  const tap = (i: number) => {
    if (picked === null) return setPicked(i);
    if (picked !== i) {
      const next = [...orderRef.current];
      [next[picked], next[i]] = [next[i], next[picked]];
      setOrder(next);
      setTouched(true);
    }
    setPicked(null);
  };

  // Kéo thả bằng listener trên window (không pointer capture) vì React di chuyển phần tử trong DOM khi đổi thứ tự
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const s = dragState.current;
      if (!s || e.pointerId !== s.pointerId) return;
      if (!s.moved) {
        if (Math.hypot(e.clientX - s.x, e.clientY - s.y) < 6) return;
        s.moved = true;
        setDraggingIid(s.iid);
        setPicked(null);
      }
      e.preventDefault();
      let best = -1;
      let bestD = Infinity;
      slots.current.forEach((el, i) => {
        if (!el) return;
        const r = el.getBoundingClientRect();
        const d = Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2));
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      });
      const cur = orderRef.current;
      const from = cur.findIndex((c) => c.iid === s.iid);
      if (best >= 0 && from >= 0 && best !== from) {
        const next = [...cur];
        const [card] = next.splice(from, 1);
        next.splice(best, 0, card);
        setOrder(next);
        setTouched(true);
      }
    };
    const up = (e: PointerEvent) => {
      const s = dragState.current;
      if (!s || e.pointerId !== s.pointerId) return;
      dragState.current = null;
      setDraggingIid(null);
      if (!s.moved) tap(orderRef.current.findIndex((c) => c.iid === s.iid));
    };
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  });

  return (
    <Modal
      title={view.reorder?.shareWith ? `🔮 Xếp lại — ${view.players.find((p) => p.id === view.reorder!.shareWith)?.name ?? '?'} sẽ được xem thứ tự này` : '🎩 Xếp lại các lá trên cùng'}
      wide
    >
      <Countdown deadline={view.reorder?.deadline ?? null} total={view.rules.timeouts.reorderMs ?? view.rules.timeouts.favorMs} offset={offset} />
      <div className="future-row reorder-row">
        {order.map((c, i) => (
          <div
            key={c.iid}
            ref={(el) => {
              slots.current[i] = el;
            }}
            className={`future-item ${picked === i ? 'is-picked' : ''} ${draggingIid === c.iid ? 'is-dragging' : ''}`}
          >
            <span className="future-pos">{futureSlotLabel(i)}</span>
            <div
              className="reorder-grab"
              role="button"
              tabIndex={0}
              aria-label={`${viewDef(view, c.cardId).displayName}, vị trí ${i + 1}. Kéo để đổi vị trí`}
              onPointerDown={(e) => {
                if (e.pointerType === 'mouse' && e.button !== 0) return;
                // Chặn kéo-chọn / kéo ảnh mặc định của trình duyệt, nếu không nó sẽ cắt ngang việc kéo lá
                e.preventDefault();
                dragState.current = { iid: c.iid, x: e.clientX, y: e.clientY, pointerId: e.pointerId, moved: false };
              }}
              onDragStart={(e) => e.preventDefault()}
            >
              <Card def={viewDef(view, c.cardId)} size="sm" selected={picked === i} />
            </div>
          </div>
        ))}
      </div>
      {/* Chưa đổi gì: cho xác nhận ngay thứ tự hiện tại (đổi rồi thì tự gửi sau 1,5 giây) */}
      {!touched && (
        <div className="detail-actions">
          <button
            className="btn"
            onClick={() => {
              if (sent.current) return;
              sent.current = true;
              onConfirm(orderRef.current.map((c) => c.iid));
            }}
          >
            ✋ Giữ nguyên
          </button>
        </div>
      )}
    </Modal>
  );
}

export function CardDetail({ def, onClose, children }: { def: CardDefinition; onClose: () => void; children?: ReactNode }) {
  return (
    <Modal title={def.displayName} onClose={onClose}>
      <div className="detail">
        <Card def={def} size="lg" />
        <p>{def.description}</p>
        {children}
      </div>
    </Modal>
  );
}

export function DiscardHistory({ view, onClose }: { view: PlayerView; onClose: () => void }) {
  const recent = [...view.discardPile].reverse().slice(0, 24);
  return (
    <Modal title={`Chồng bỏ (${view.discardPile.length} lá)`} onClose={onClose} wide>
      {recent.length === 0 ? (
        <p>Chưa có lá nào.</p>
      ) : (
        <div className="card-grid">
          {recent.map((c) => (
            <Card key={c.iid} def={viewDef(view, c.cardId)} size="sm" />
          ))}
        </div>
      )}
    </Modal>
  );
}

export function GameResult({
  view,
  onPlayAgain,
  playAgainLabel,
  onExit,
  exitLabel,
  onClose,
  lobbyAt,
  offset = 0,
}: {
  view: PlayerView;
  onPlayAgain?: () => void;
  playAgainLabel: string;
  onExit: () => void;
  exitLabel: string;
  onClose: () => void;
  lobbyAt?: number | null;
  offset?: number;
}) {
  const ranking = [view.winnerId, ...[...view.eliminationOrder].reverse()].filter(Boolean) as string[];
  const name = (id: string) => {
    const n = view.players.find((p) => p.id === id)?.name ?? '?';
    return id === view.you && n !== 'Bạn' ? `${n} (bạn)` : n;
  };
  const iWon = view.winnerId === view.you;
  return (
    <Modal title={iWon ? '🏆 Bạn thắng rồi!' : '🏁 Kết thúc ván'} tone={iWon ? 'good' : undefined} onClose={onClose}>
      <ol className="ranking">
        {ranking.map((id, i) => {
          const p = view.players.find((x) => x.id === id);
          return (
            <li key={id} className={i === 0 ? 'is-winner' : ''}>
              <span className="rank-no">{i + 1}</span>
              <Avatar id={id} eliminated={i > 0} />
              <span className="rank-name">{name(id)}</span>
              <span className="chip">{i === 0 ? 'Thắng' : p?.status === 'LEFT' ? 'Rời ván' : 'Nổ tung'}</span>
            </li>
          );
        })}
      </ol>
      {lobbyAt != null && <LobbyIn at={lobbyAt} offset={offset} />}
      <div className="row-gap">
        {onPlayAgain && (
          <button className="btn btn-primary" onClick={onPlayAgain}>
            {playAgainLabel}
          </button>
        )}
        <button className="btn" onClick={onExit}>
          {exitLabel}
        </button>
      </div>
    </Modal>
  );
}

/** "Tự về phòng chờ sau Ns" — đếm theo giờ server. */
function LobbyIn({ at, offset }: { at: number; offset: number }) {
  const now = useNow(offset);
  return <p className="muted lobby-in">Tự về phòng chờ sau {secondsLeft(at, now)}s…</p>;
}

export function RulesModal({ definitions, rules, deckCardIds, onClose }: { definitions: CardDefinition[]; rules: RuleSet; deckCardIds?: string[]; onClose: () => void }) {
  return (
    <Modal title="Luật chơi Mèo Nổ" onClose={onClose} wide>
      <div className="rules">
        <p className="note">
          Tên lá và cách bố trí tham khảo ảnh chụp game thật; còn <b>hiệu ứng</b> của từng lá là bộ luật nền tự cấu hình (ảnh không có mô tả luật), nên có thể khác phiên bản Làng DuuDuu.
        </p>
        <h3>Mục tiêu</h3>
        <p>Đừng rút phải Mèo Nổ. Người cuối cùng còn sống thắng.</p>
        <h3>Một lượt</h3>
        <ol>
          <li>Đánh 0, 1 hoặc nhiều lá hành động (tùy chọn).</li>
          <li>Kết thúc lượt bằng cách <b>rút 1 lá</b> từ chồng rút (trừ khi lá bài đã kết thúc lượt cho bạn).</li>
          <li>
            Rút phải Mèo Nổ: có Giữ Boom thì bí mật ôm luôn quả bom. Nếu không, bom đập ngay trên avatar bạn{' '}
            {rules.timeouts.bombMs ? `${Math.round(rules.timeouts.bombMs / 1000)} giây` : ''} — bấm Gỡ Boom kịp thì được bí mật đặt bom lại cọc bài; hết giờ là nổ và bị loại.
          </li>
        </ol>
        <h3>Thiết lập ván này</h3>
        <ul>
          <li>{rules.minPlayers}–{rules.maxPlayers} người, mỗi người {rules.defusePerPlayer} Gỡ Boom + {rules.handSize} lá.</li>
          <li>
            Gỡ Boom trong cọc:{' '}
            {rules.extraDefusesInDrawPile === 'all' ? 'toàn bộ phần còn lại (co theo số người)' : rules.extraDefusesInDrawPile ? `thêm ${rules.extraDefusesInDrawPile} lá` : 'không có — cả ván chỉ có số Gỡ Boom bằng số người'}.
          </li>
          <li>
            Số Mèo Nổ: {rules.explodingCount.mode === 'playersMinus' ? `số người − ${rules.explodingCount.value}` : rules.explodingCount.value}
            {rules.extraBombPerHolder !== false && ', +1 cho mỗi lá Giữ Boom'}
            {rules.extraBombs ? `, thêm ${rules.extraBombs} quả` : ''}.
          </li>
          <li>Số lá trong ván tùy số người: bộ bài đầy đủ dành cho {rules.maxPlayers} người, ít người hơn thì mỗi loại lá được bớt theo tỉ lệ (ván 2 người dùng khoảng một nửa).</li>
          <li>Mỗi ván có 1 lá Giữ Boom: ai cầm nó thì rút trúng Mèo Nổ sẽ bí mật ôm bom thay vì nổ — người khác không biết.</li>
          <li>
            {rules.emptyDrawPile === 'reshuffleDiscard'
              ? 'Cọc bài hết thì xáo lại chồng bài đã đánh (luật tùy chọn).'
              : 'Cọc bài không bao giờ được xáo lại: luôn đủ Mèo Nổ để ván kết thúc trước khi hết cọc.'}
          </li>
          <li>Lá Chặn: {rules.nope.enabled ? `bật, cửa sổ phản hồi ${rules.nope.reactionWindowMs / 1000}s` : 'tắt'}.</li>
          <li>Lá Vả: người sau phải thực hiện số lượt ghi trên lá{rules.attack.stacking ? ', cộng dồn với số lượt bạn còn nợ' : ''}.</li>
          {(rules.combos.pair || rules.combos.threeOfAKind) && (
            <li>
              <b>Lá mèo thường</b> (Mèo Mướp, Mèo Mun, Tam Thể, Mèo Xiêm, Mèo Béo) đánh lẻ không có tác dụng, phải ghép lá giống nhau:
              {rules.combos.pair && <> <b>cặp</b> 2 lá = rút ngẫu nhiên 1 lá của người bạn chọn;</>}
              {rules.combos.threeOfAKind && <> <b>bộ ba</b> 3 lá = gọi tên 1 lá, người bị chọn có thì phải đưa.</>} Bấm vào lá mèo → "Đánh cặp" / "Đánh bộ ba" → bấm avatar
              người muốn lấy bài. Combo cũng bị Chặn được.
            </li>
          )}
          <li>Độ thông minh của máy: {rules.botLevel === 'brutal' ? 'Hủy diệt (nhìn lén lá trên cùng, hồi chiêu 3 lượt)' : rules.botLevel === 'hard' ? 'Khó' : 'Vừa'}.</li>
          <li>Thời gian lượt: {rules.timeouts.turnMs ? `${rules.timeouts.turnMs / 1000}s (hết giờ tự rút bài)` : 'không giới hạn'}.</li>
        </ul>
        <h3>Các lá bài</h3>
        <div className="rules-cards">
          {definitions
            .filter((d) => d.effectHandler !== 'nope' || rules.nope.enabled)
            .filter((d) => !deckCardIds || deckCardIds.includes(d.id))
            .map((d) => (
              <div key={d.id} className="rules-card">
                <Card def={d} size="sm" />
                <div>
                  <b>{d.displayName}</b>
                  <p>{d.description}</p>
                </div>
              </div>
            ))}
        </div>
      </div>
    </Modal>
  );
}

export { cardName };
