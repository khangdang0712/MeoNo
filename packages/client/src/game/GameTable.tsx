import {
  amAlive,
  amBlind,
  canDefuseNow,
  canNope,
  canPlaySingle,
  cardName,
  isMyTurn,
  nopeCardInHand,
  targetsFor,
  wildChoices,
  validTargets,
  viewDef,
  type CardDefinition,
  type CardInstance,
  type PlayerView,
} from '@meo-no/engine';
import { ExitButton } from './ExitButton';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { GameSession, Intent, SessionSnapshot } from '../session/types';
import { Avatar } from './art';
import { Card, CardBack } from './Card';
import { Countdown } from './Countdown';
import { playerName } from './describe';
import { CatPaw, FlightLayer, prefersReducedMotion, rectOf, type Flight, type Rect } from './Flights';
import {
  CardDetail,
  DigChoice,
  WildPicker,
  DefusePlacement,
  DiscardHistory,
  FuturePeek,
  GameResult,
  Modal,
  ReorderFuture,
  RulesModal,
} from './Modals';
import { PILE_FX_MAX, PILE_FX_S, type PileFxKind, type PileFxState } from './pileFx';
import { DEFLATE_AFTER_BOOM_S, haptic, sfx } from './sound';
import { MySeat, OpponentSeat, PileFx, Seconds, seatRowPositions } from './TableParts';
import { fillNewSlot, groupHand, NEW_CARD_SLOT } from './hand';
import { scrollHandTo } from './pointer';
import { Lbl } from './Lbl';
import { useTitleAlert, useWakeLock } from './useAttention';
import { useCardDrag } from './useCardDrag';
import { usePileDrag } from './usePileDrag';
import { PendingDraw } from './PendingDraw';
import { useEdgeGuard } from './useEdgeGuard';
import { SoundMenu } from './MusicToggle';
import { toStageRect } from './stage';
import { Stage } from './LandscapeStage';

interface Props {
  session: GameSession;
  roomCode?: string;
  /** Rời hẳn (nút ở bảng kết quả). */
  onExit: () => void;
  /** Nút rời ván trong bàn chơi: về phòng chờ (online: máy chơi thay, quay lại được; chơi với máy: ván kết thúc). */
  onBackToLobby: () => void;
  onPlayAgain?: () => void;
  playAgainLabel?: string;
  exitLabel?: string;
  /** Giải thích khi hỏi xác nhận rời ván giữa chừng (online: máy chơi thay; chơi với máy: ván kết thúc). */
  leaveNote?: string;
  /** Online: mốc (giờ server) phòng tự quay về phòng chờ sau khi ván kết thúc. */
  lobbyAt?: number | null;
}

type FlashKind = 'myturn' | 'blind' | 'defuse' | 'hold' | 'eliminated' | 'win' | 'nope' | 'shuffle' | 'attack' | 'reverse' | 'atomic' | 'implode' | 'take' | 'mark';
/** sound: phát đúng lúc hiệu ứng này hiện ra (không phải lúc nhận event). */
type Flash = { key: number; kind: FlashKind; text: string; sound?: () => void };
/** Thời gian hiện mỗi thông báo lớn giữa bàn (ms); "Tới lượt bạn" ngắn hơn để không làm chậm nhịp chơi. */
const FLASH_MS = 1100;
/** Thời gian hiệu ứng Vả trên avatar (ms) — khớp animation .slap-* trong styles.css. */
const SLAP_MS = 700;
/** Lá mình vừa rút bay từ chỗ chờ (sát tay bài) vào đúng vị trí trên tay (ms) — gần nên nhanh. */
const DRAW_LAND_MS = 420;
/** Các sự kiện cho biết lệnh rút của một người đã có kết quả (rút trúng bom thì không có CARD_DRAWN). */
/** Hết bị Che Mắt: các lá trong tay lần lượt tan sương, lá sau trễ hơn lá trước bấy nhiêu ms. */
const UNFOG_STAGGER_MS = 80;
const DRAW_RESULT_EVENTS = new Set(['CARD_DRAWN', 'EXPLODING_KITTEN_REVEALED', 'IMPLODING_REVEALED', 'PLAYER_IMPLODED']);
/** Lá chờ rút tự huỷ sau ngần này (ms) nếu server không trả lời. */
const PENDING_DRAW_TIMEOUT_MS = 4000;
/** Bề rộng khe trống mở ra trên tay bài khi kéo lá từ cọc vào (tính theo bề rộng lá). */
const DRAW_GAP_RATIO = 0.82;
/** Giữ dấu "lá đáp vào khe đã mở sẵn" đủ lâu cho lá bay xong (ms) — để chỗ của nó không tách ra lần nữa. */
const GAP_LANDING_MS = DRAW_LAND_MS + 400;
const FLASH_MS_BY_KIND: Partial<Record<FlashKind, number>> = { myturn: 900 };
/** Đang chọn người chơi làm mục tiêu cho lá vừa đánh. */
type Picking = { iid: string; title: string; asCardId?: string };

export function GameTable({ session, roomCode, onExit, onBackToLobby, onPlayAgain, playAgainLabel = 'Chơi lại', exitLabel = 'Rời phòng', leaveNote = 'Ván với máy sẽ kết thúc, bạn quay về phòng chờ.', lobbyAt }: Props) {
  const snap = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const v = snap.view;
  if (!v) return <div className="center-screen">Đang tải ván chơi…</div>;
  return <Stage>{<Table key={v.gameId} snap={snap} v={v} session={session} roomCode={roomCode} onExit={onExit} onBackToLobby={onBackToLobby} onPlayAgain={onPlayAgain} playAgainLabel={playAgainLabel} exitLabel={exitLabel} leaveNote={leaveNote} lobbyAt={lobbyAt} />}</Stage>;
}



function Table({ snap, v, session, roomCode, onExit, onBackToLobby, onPlayAgain, playAgainLabel, exitLabel, leaveNote, lobbyAt }: Props & { snap: SessionSnapshot; v: PlayerView; playAgainLabel: string; exitLabel: string; leaveNote: string }) {
  const [selected, setSelected] = useState<string | null>(null);
  const [picking, setPicking] = useState<Picking | null>(null);
  /** Đang chọn mục tiêu: bấm thẳng vào avatar đối thủ (không mở popup). */
  const pickingTarget = picking;
  /** Ai chọn được: Che Mắt chọn được cả người hết bài; các lá khác theo luật của lá. */
  const pickingDef = pickingTarget ? v.hand.find((c) => c.iid === pickingTarget.iid) : undefined;
  const pickTargets = pickingTarget
    ? pickingDef && viewDef(v, pickingDef.cardId).category !== 'hidden'
      ? targetsFor(v, viewDef(v, pickingTarget.asCardId ?? pickingDef.cardId))
      : validTargets(v, false)
    : [];
  const [future, setFuture] = useState<CardInstance[] | null>(null);
  /** Lúc vừa hết bị Che Mắt (để chạy hiệu ứng sương tan trên bài); null = không có. */
  const [unfogKey, setUnfogKey] = useState<number | null>(null);
  useEffect(() => {
    if (unfogKey === null) return;
    const t = setTimeout(() => setUnfogKey(null), 2600);
    return () => clearTimeout(t);
  }, [unfogKey]);
  /** Mèo Thần đang chờ chọn hóa thân (iid của lá). */
  const [wildFor, setWildFor] = useState<string | null>(null);
  /** Tiêu đề hộp xem bài (Chia Sẻ Tương Lai / Lộ Thiên Cơ); null = Tiên Tri của chính mình. */
  const [futureTitle, setFutureTitle] = useState<string | null>(null);
  const [showDiscard, setShowDiscard] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const [showResult, setShowResult] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  // Lỡ vuốt "quay lại" (mép trái, nút back): không rời trang mà hỏi xác nhận rời ván
  useEdgeGuard(() => {
    if (v.status === 'PLAYING' && amAlive(v)) setConfirmLeave(true);
  });
  const [toast, setToast] = useState<string | null>(null);
  const [flashes, setFlashes] = useState<Flash[]>([]);
  const [hits, setHits] = useState<Set<string>>(new Set());
  /** Người vừa bị Vả → số thứ tự cú tát (đổi số để hiệu ứng chạy lại khi bị tát liên tiếp). */
  const [slaps, setSlaps] = useState<Record<string, number>>({});
  /** Hiệu ứng đang chạy trên cọc bài (xáo, rút đáy, đảo đầu đuôi…); null = không. */
  const [pileFx, setPileFx] = useState<PileFxState | null>(null);
  const pileFxSeq = useRef(0);
  /** Mọi tác động lên cọc bài: chạy hình + tiếng (sau `delayMs`, vd chờ lá bay vào cọc xong). */
  const playPileFx = (kind: PileFxKind, n = 1, delayMs = 0) => {
    const run = () => {
      const key = ++pileFxSeq.current;
      setPileFx({ key, kind, n: Math.max(1, Math.min(PILE_FX_MAX, n)) });
      sfx.deck(kind, n);
      setTimeout(() => setPileFx((f) => (f?.key === key ? null : f)), PILE_FX_S[kind] * 1000 + 100);
    };
    if (delayMs) setTimeout(run, delayMs);
    else run();
  };
  const slapSeq = useRef(0);
  const [busy, setBusy] = useState(false);
  const [freshIids, setFreshIids] = useState<Set<string>>(new Set());
  const [flights, setFlights] = useState<Flight[]>([]);
  /** Lá đang chờ lá bay đáp xuống (trên tay hoặc trên chồng bỏ) thì mới hiện. */
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const flightIids = useRef<Set<string>>(new Set());
  const flightId = useRef(0);
  /** Vị trí lá trên tay lúc bấm đánh (lá biến khỏi tay trước khi kịp đo). */
  const playedFrom = useRef<Map<string, Rect>>(new Map());
  const drawPileRef = useRef<HTMLButtonElement>(null);
  /** Vị trí lá bóng lúc thả khi kéo lá từ cọc vào tay — lá rút được sẽ bay tiếp từ đó. */
  const drawDropRef = useRef<Rect | null>(null);
  /** Lá úp đang "đón trước" trên tay bài trong lúc chờ server trả lời lệnh rút. */
  const [pendingDraw, setPendingDraw] = useState<{ key: number; from: Rect; to: Rect } | null>(null);
  /** Thứ tự lá người chơi tự kéo thả (orderKey của từng nhóm); null = tự sắp xếp. Chỉ trên máy mình, ván mới thì bỏ. */
  const [handOrder, setHandOrder] = useState<string[] | null>(null);
  /** Đang kéo lá trong tay bài: chèn vào trước nhóm có orderKey này ('' = cuối tay bài); null = không vẽ vạch chèn. */
  const [insertBefore, setInsertBefore] = useState<string | null>(null);
  useEffect(() => setHandOrder(null), [v.gameId]);
  /** Khe trống trên tay bài cho lá đang kéo từ cọc: trước nhóm `before` ('' = cuối); chỉ mở khi tay bài chưa nhận lá (handLen). */
  const [drawGap, setDrawGap] = useState<{ before: string; handLen: number } | null>(null);
  /** Lá sắp đáp vào khe đã mở sẵn (kéo thả) → chỗ của nó không cần tách ra thêm lần nữa. */
  const [gapLanding, setGapLanding] = useState(false);
  useEffect(() => {
    if (!gapLanding || drawGap) return;
    const t = setTimeout(() => setGapLanding(false), GAP_LANDING_MS);
    return () => clearTimeout(t);
  }, [gapLanding, drawGap]);
  /** Bỏ lá chờ + khe trống (server đã trả lời, lỗi, hết giờ, hết lượt). */
  const clearPendingDraw = () => {
    drawDropRef.current = null;
    setPendingDraw(null);
    setDrawGap(null);
    setHandOrder((o) => (o?.includes(NEW_CARD_SLOT) ? o.filter((k) => k !== NEW_CARD_SLOT) : o));
  };
  // Dự phòng: không còn ở lượt rút của mình (bom đang đập, đã qua lượt…) thì lá chờ không còn ý nghĩa
  const inMyDrawWindow = v.status === 'PLAYING' && v.currentPlayerId === v.you && v.phase === 'ACTION_WINDOW';
  useEffect(() => {
    if (!inMyDrawWindow) clearPendingDraw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inMyDrawWindow]);
  // An toàn: server không trả lời (mất mạng…) thì lá chờ tự biến mất, không treo mãi trên tay bài
  useEffect(() => {
    if (!pendingDraw) return;
    const t = setTimeout(clearPendingDraw, PENDING_DRAW_TIMEOUT_MS);
    return () => clearTimeout(t);
  }, [pendingDraw]);
  const discardPileRef = useRef<HTMLButtonElement>(null);
  const flashKey = useRef(0);
  const prevHand = useRef<Set<string>>(new Set(v.hand.map((c) => c.iid)));
  const me = v.players.find((p) => p.id === v.you);
  const offset = snap.clockOffset;

  const send = (intent: Intent, onError?: () => void) => {
    if (busy) return Promise.resolve();
    setBusy(true);
    return session
      .send(intent)
      .catch((e: Error) => {
        setToast(e.message);
        onError?.();
      })
      .finally(() => setBusy(false));
  };

  // Lá mới vào tay → animation bay vào
  useEffect(() => {
    const now = new Set(v.hand.map((c) => c.iid));
    const fresh = new Set([...now].filter((iid) => !prevHand.current.has(iid) && !flightIids.current.has(iid)));
    prevHand.current = now;
    if (fresh.size) {
      setFreshIids(fresh);
      const t = setTimeout(() => setFreshIids(new Set()), 700);
      return () => clearTimeout(t);
    }
  }, [v.hand]);

  useEffect(() => {
    if (selected && !v.hand.some((c) => c.iid === selected)) setSelected(null);
  }, [v.hand, selected]);

  // ---- Lá bay: rút bài, đánh bài, gỡ bom, cướp bài… (đo DOM trước khi vẽ để ẩn lá chưa "đáp") ----
  useLayoutEffect(() => {
    if (prefersReducedMotion() || snap.lastBatch.events.length === 0) return;
    const cardW = () => rectOf(document.querySelector('.hand .card'))?.w ?? 80;
    const handCenter = (): Rect | null => {
      const h = rectOf(document.querySelector('.hand'));
      if (!h) return null;
      const w = cardW();
      return { x: h.x + h.w / 2 - w / 2, y: h.y + 28, w, h: w * 1.2 };
    };
    const handCard = (iid: string): Rect | null => {
      const slot = document.querySelector<HTMLElement>(`.hand-slot[data-iids~="${iid}"]`);
      const hand = slot?.closest<HTMLElement>('.hand');
      if (slot && hand) scrollHandTo(hand, slot, 'instant');
      return rectOf(slot?.querySelector('.card'));
    };
    const seat = (pid: string): Rect | null =>
      pid === v.you ? (rectOf(document.querySelector('.my-seat .seat-avatar')) ?? handCenter()) : rectOf(document.querySelector(`[data-seat="${pid}"] .seat-avatar`));
    /** Lá nhỏ ở chỗ quạt bài của một người. */
    const fanOf = (pid: string): Rect | null => {
      if (pid === v.you) return handCenter();
      const r = seat(pid);
      return r ? { x: r.x + r.w / 2 - 15, y: r.y + r.h - 16, w: 30, h: 36 } : null;
    };
    const pile = rectOf(drawPileRef.current);
    const discard = rectOf(discardPileRef.current);
    /** Chỗ "trình diễn" lá vừa đánh: giữa bàn, lá phóng to; nhiều lá (combo) thì xếp cạnh nhau. */
    const showcase = (i: number, n: number): Rect | null => {
      const c = rectOf(document.querySelector('.center-row'));
      if (!c) return null;
      const w = Math.min(190, Math.max(110, (discard?.w ?? 90) * 1.8));
      const h = w * 1.2;
      const gap = w * 0.62;
      return { x: c.x + c.w / 2 - w / 2 + (i - (n - 1) / 2) * gap, y: c.y + c.h / 2 - h / 2, w, h };
    };
    const add: Flight[] = [];
    const hide = new Set<string>();
    let delay = 0;
    const push = (f: Omit<Flight, 'id' | 'delay'>) => {
      add.push({ ...f, id: ++flightId.current, delay });
      delay += 120;
      if (f.revealIid) hide.add(f.revealIid);
    };
    for (const e of snap.lastBatch.events) {
      const d = e.data as Record<string, any>;
      switch (e.type) {
        case 'CARD_DRAWN': {
          // d.bomb: lá bị Hớt Tay Trên là Mèo Nổ → lá bay lộ mặt ở EXPLODING_KITTEN_REVEALED
          if (d.empty || d.bomb || !pile) break;
          // Hớt Tay Trên: lá về tay người hớt
          const receiver = (d.takenBy as string | undefined) ?? d.playerId;
          if (receiver === v.you && d.card) {
            const to = handCard(d.card.iid);
            // Vừa kéo lá từ cọc thả vào tay → bay tiếp (và lật mặt) từ đúng chỗ thả
            const waiting = d.playerId === v.you ? drawDropRef.current : null;
            if (to) push({ from: waiting ?? pile, to, face: viewDef(v, d.card.cardId), flip: true, duration: waiting ? DRAW_LAND_MS : 650, revealIid: d.card.iid });
            // Lá vừa rút chiếm đúng chỗ giữ trong thứ tự tự xếp (lá bị che thì khoá theo từng lá, như groupHand)
            const key = viewDef(v, d.card.cardId).category === 'hidden' ? d.card.iid : d.card.cardId;
            setHandOrder((o) => fillNewSlot(o, key));
          } else {
            const to = fanOf(receiver);
            if (to) push({ from: pile, to, duration: 540, paw: !!d.takenBy });
          }
          break;
        }
        case 'IMPLODING_REVEALED':
        case 'PLAYER_IMPLODED': {
          const to = seat(d.playerId);
          if (pile && to) push({ from: pile, to, face: viewDef(v, d.card.cardId), flip: true, duration: 600 });
          break;
        }
        case 'BURY_STARTED': {
          const to = fanOf(d.playerId);
          if (pile && to) push({ from: pile, to, face: d.card ? viewDef(v, d.card.cardId) : undefined, flip: !!d.card, duration: 500 });
          break;
        }
        case 'HANDS_SWAPPED': {
          const a = fanOf(d.actorId);
          const b = fanOf(d.targetId);
          if (a && b)
            for (let i = 0; i < 3; i++) {
              push({ from: a, to: b, duration: 560 });
              push({ from: b, to: a, duration: 560 });
            }
          break;
        }
        case 'GARBAGE_GIVEN': {
          const from = fanOf(d.playerId);
          if (from && pile) push({ from, to: pile, duration: 520 });
          break;
        }
        case 'EXPLODING_KITTEN_REVEALED': {
          if ((d.reason !== 'drawn' && !d.takenFrom) || !pile) break;
          const to = seat(d.playerId);
          // Mình rút trúng bom: bay lộ mặt từ chỗ lá đang chờ (nếu có)
          const waiting = d.playerId === v.you ? drawDropRef.current : null;
          if (to) push({ from: waiting ?? pile, to, face: viewDef(v, d.card.cardId), flip: true, duration: 600 });
          break;
        }
        case 'KITTEN_REINSERTED': {
          const from = fanOf(d.playerId);
          // Mèo Hố Đen nằm ngửa: cả bàn thấy mặt lá khi nó quay lại cọc
          if (from && pile) push({ from, to: pile, face: d.card ? viewDef(v, d.card.cardId) : undefined, duration: 500 });
          // Lá bay tới cọc rồi mới "chèn" vào giữa
          playPileFx('insert', 1, 450);
          break;
        }
        case 'CARD_PLAYED':
        case 'NOPE_PLAYED':
        case 'DEFUSE_USED': {
          if (!discard) break;
          const cards = ((e.type === 'CARD_PLAYED' ? d.cards : [d.card]) as CardInstance[] | undefined)?.filter(Boolean) ?? [];
          const who = playerName(v, d.playerId);
          const caption =
            e.type === 'NOPE_PLAYED'
              ? `${who}: CHẶN!`
              : e.type === 'DEFUSE_USED'
                ? `${who} gỡ bom!`
                : `${who}: ${cardName(v, cards[0]?.cardId ?? '')}${d.asCardId ? ` → ${cardName(v, d.asCardId)}` : ''}${d.combo ? ` ×${d.combo}` : ''}`;
          cards.forEach((c, i) => {
            const from = d.playerId === v.you ? (playedFrom.current.get(c.iid) ?? handCenter()) : fanOf(d.playerId);
            playedFrom.current.delete(c.iid);
            const via = showcase(i, cards.length);
            if (from)
              push({
                from,
                // Đánh mò trúng bom: lá bay về cọc bài thay vì chồng bỏ
                to: d.returnedToPile ? (pile ?? discard) : discard,
                via: via ?? undefined,
                hold: 850,
                outDuration: 380,
                face: viewDef(v, c.cardId),
                duration: 430,
                revealIid: c.iid,
                caption: i === cards.length - 1 ? caption : undefined,
              });
          });
          break;
        }
        case 'CARD_TRANSFERRED': {
          // Mình vừa đưa lá cho người Cướp Bài: bàn tay mèo đang chìa ra nắm lá rồi rút về (không bay lá nữa)
          if (d.fromId === v.you && d.reason === 'favor') {
            setPawRetract({ key: Date.now(), card: d.card as CardInstance | undefined });
            sfx.grab();
            break;
          }
          const toMe = d.toId === v.you;
          const known = toMe && d.card;
          const from = fanOf(d.fromId);
          const to = known ? handCard(d.card.iid) : fanOf(d.toId);
          // Bàn tay mèo của người cướp vươn tới chộp lá bài rồi kéo về
          if (from && to) {
            push({ from, to, face: known ? viewDef(v, d.card.cardId) : undefined, flip: !!known, duration: 650, revealIid: known ? d.card.iid : undefined, paw: true });
            sfx.grab();
          }
          break;
        }
        case 'DISCARD_RESHUFFLED': {
          if (discard && pile) for (let i = 0; i < 3; i++) push({ from: discard, to: pile, duration: 420 });
          // Lá bay vào cọc xong thì xáo
          playPileFx('shuffle', 1, 500);
          break;
        }
      }
    }
    // Server đã trả lời lệnh rút của mình (lá thường, Mèo Nổ hay Hố Đen) → bỏ lá chờ, lá thật đã bay tiếp từ chỗ đó
    if (snap.lastBatch.events.some((e) => DRAW_RESULT_EVENTS.has(e.type) && (e.data as { playerId?: string }).playerId === v.you)) clearPendingDraw();
    if (!add.length) return;
    for (const iid of hide) flightIids.current.add(iid);
    setFlights((f) => [...f, ...add]);
    if (hide.size) setHidden((h) => new Set([...h, ...hide]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap.lastBatch.id]);

  const onFlightDone = (f: Flight) => {
    setFlights((list) => list.filter((x) => x.id !== f.id));
    if (f.revealIid) {
      const iid = f.revealIid;
      flightIids.current.delete(iid);
      setHidden((h) => {
        const n = new Set(h);
        n.delete(iid);
        return n;
      });
    }
  };

  /** Ghi lại vị trí lá trên tay ngay trước khi gửi lệnh đánh, để lá bay từ đúng chỗ đó. */
  const rememberFrom = (iid: string) => {
    const r = rectOf(document.querySelector(`.hand-slot[data-iids~="${iid}"] .card`));
    if (r) playedFrom.current.set(iid, r);
  };

  // Animation + âm thanh theo lô event mới nhất (chỉ trình diễn, không ảnh hưởng logic)
  useEffect(() => {
    const add: Flash[] = [];
    const hit = new Set<string>();
    /** Người bị Vả trong lô sự kiện này. */
    const slapped = new Set<string>();
    const push = (kind: FlashKind, text: string, sound?: () => void) => add.push({ key: ++flashKey.current, kind, text, sound });
    for (const e of snap.lastBatch.events) {
      const d = e.data as Record<string, any>;
      switch (e.type) {
        case 'CARD_PLAYED':
          sfx.play();
          break;
        case 'ACTION_RESOLVED': {
          if (d.canceled) break;
          const h = d.cardId ? viewDef(v, d.cardId).effectHandler : '';
          if (h === 'attack') {
            push('attack', `${cardName(v, d.cardId)}!`);
            // Vả Chỉ Định: người được chọn; Vả thường: người nhận lượt kế tiếp (TURN_STARTED cùng lô)
            const next = snap.lastBatch.events.find((x) => x.type === 'TURN_STARTED')?.data as { playerId?: string } | undefined;
            const victim = (d.targetId as string | undefined) ?? next?.playerId ?? v.currentPlayerId;
            if (victim) slapped.add(victim);
          }
          if (h === 'reverse') push('reverse', 'Đổi chiều!');
          break;
        }
        case 'CARD_DRAWN':
          // Rút Lá Đít: lá dưới đáy trượt ra (thay tiếng rút thường)
          if (!d.empty && d.fromBottom) playPileFx('bottom');
          else if (!d.empty) sfx.draw();
          if (!d.empty && ((d.takenBy as string | undefined) ?? d.playerId) === v.you) haptic(15);
          // Ôm bom bí mật: chỉ mình thấy hiệu ứng này
          if (d.playerId === v.you && d.held) push('hold', '🤫 Ôm bom bí mật nhờ Giữ Boom!', sfx.defuse);
          break;
        case 'NOPE_PLAYED':
          push('nope', `${playerName(v, d.playerId)}: CHẶN!`, sfx.nope);
          break;
        case 'EXPLODING_KITTEN_REVEALED':
          // Bom chỉ "đập" ngay trên avatar người đó (xem BombTicker) — không có hiệu ứng toàn màn hình
          sfx.fuse();
          break;
        case 'BOMB_EXPLODED':
          // Nổ: bùng lửa ngay trên avatar
          hit.add(d.playerId);
          sfx.explode();
          if (d.playerId === v.you) haptic([140, 70, 320]);
          break;
        case 'DEFUSE_USED':
          push('defuse', `${playerName(v, d.playerId)} đã gỡ bom!`, sfx.defuse);
          break;
        case 'IMPLODING_REVEALED':
          push('implode', '🕳️ Mèo Hố Đen lật ngửa!', sfx.fuse);
          break;
        case 'PLAYER_IMPLODED':
          hit.add(d.playerId);
          push('implode', d.playerId === v.you ? '🕳️ Bạn bị Hố Đen nuốt chửng!' : `🕳️ ${playerName(v, d.playerId)} bị Hố Đen nuốt chửng!`, sfx.explode);
          break;
        case 'TURNS_ADDED':
          push('attack', `Tự Vả! Còn ${d.turnsRemaining} lượt`);
          slapped.add(d.playerId);
          break;
        case 'TAKER_SET':
          push('take', `🫳 ${playerName(v, d.actorId)} sẽ hớt lá kế tiếp của ${playerName(v, d.targetId, true)}`, sfx.grab);
          break;
        case 'CARD_MARKED':
          push('mark', `👁️ Lá ${cardName(v, d.card.cardId)} của ${playerName(v, d.targetId, true)} bị lộ!`);
          break;
        case 'TOP_BOTTOM_SWAPPED':
          push('shuffle', '↕️ Đảo đầu đuôi cọc bài!');
          playPileFx('swap');
          break;
        case 'GARBAGE_STARTED':
          push('shuffle', '🗑️ Dọn Rác! Mỗi người bỏ 1 lá vào cọc', sfx.play);
          break;
        case 'GARBAGE_COLLECTED':
          playPileFx('shuffle');
          break;
        case 'HANDS_SWAPPED':
          push('take', `🔄 ${playerName(v, d.actorId)} tráo tay với ${playerName(v, d.targetId, true)}!`, sfx.shuffle);
          break;
        case 'KITTEN_REINSERTED':
          if (d.watched && typeof d.position === 'number') push('mark', `👁️ Mèo Nổ ở vị trí thứ ${d.position + 1}!`);
          break;
        case 'BOMBS_ON_TOP':
          push('atomic', `☢️ ${d.count} Mèo Nổ lên đầu cọc bài!`);
          playPileFx('stack', d.count);
          break;
        case 'PLAYER_ELIMINATED':
          // Bị loại vì nổ bom trong cùng lô: bùm… rồi mới xì hơi (không đè lên nhau)
          {
            const afterBoom = snap.lastBatch.events.some((x) => x.type === 'BOMB_EXPLODED' || x.type === 'PLAYER_IMPLODED');
            push('eliminated', d.playerId === v.you ? 'Bạn đã bị loại!' : `${playerName(v, d.playerId)} bị loại!`, () => sfx.eliminated(afterBoom ? DEFLATE_AFTER_BOOM_S : 0));
          }
          break;
        case 'DECK_SHUFFLED':
          // Tiếng xáo phát ngay cùng hiệu ứng trên cọc (không chờ tới lượt chữ "Xáo bài!" hiện)
          push('shuffle', 'Xáo bài!');
          playPileFx('shuffle');
          break;
        case 'PLAYER_BLINDED':
          if (d.targetId === v.you) {
            sfx.nope();
            haptic(40);
          }
          break;
        case 'PLAYER_UNBLINDED':
          // Hết bị Che Mắt: sương tím trên bài tan dần chứ không biến mất ngay
          if (d.playerId === v.you) setUnfogKey(Date.now());
          break;
        case 'FUTURE_SEEN':
          // Ai đó xem trước / sắp xếp lại vài lá trên cùng: cả bàn thấy cọc xoè lên (chia sẻ lại thì không lặp)
          if (!d.sharedBy && d.count > 0) playPileFx('peek', d.count);
          // Lộ Thiên Cơ: cả bàn cùng xem
          if (d.reveal && Array.isArray(d.cards)) {
            setFuture(d.cards as CardInstance[]);
            setFutureTitle(`🔮 ${playerName(v, d.playerId)} lộ thiên cơ — 3 lá trên cùng`);
          } else if (d.playerId === v.you && Array.isArray(d.cards) && !d.alter) {
            setFuture(d.cards as CardInstance[]);
            setFutureTitle(d.sharedBy ? `🔮 ${playerName(v, d.sharedBy)} chia sẻ tương lai với bạn` : null);
          }
          break;
        case 'FUTURE_ALTERED':
          // Xếp lại xong: các lá đổi chỗ rồi úp lại (tự xếp do hết giờ cũng vậy)
          if (d.count > 0) playPileFx('reorder', d.count);
          break;
        case 'DIG_STARTED':
          playPileFx('peek', 2);
          break;
        case 'TURN_STARTED':
          // Tới lượt mình: chữ lớn giữa bàn (iPhone không rung, đang tắt tiếng cũng không lỡ lượt)
          if (d.playerId === v.you) {
            push('myturn', d.turnsRemaining > 1 ? `Tới lượt bạn! ×${d.turnsRemaining}` : 'Tới lượt bạn!', sfx.myTurn);
            haptic([30, 50, 30]);
          }
          break;
        case 'GAME_FINISHED':
          push('win', d.winnerId === v.you ? 'Bạn thắng!' : `${playerName(v, d.winnerId)} thắng!`, d.winnerId === v.you ? sfx.win : () => sfx.eliminated());
          setTimeout(() => setShowResult(true), 2400);
          break;
      }
    }
    if (add.length) setFlashes((f) => [...f, ...add]);
    if (slapped.size) {
      sfx.slap();
      if (v.you && slapped.has(v.you)) haptic([20, 40, 70]);
      setSlaps((prev) => {
        const next = { ...prev };
        for (const pid of slapped) next[pid] = ++slapSeq.current;
        return next;
      });
      const ids = [...slapped];
      setTimeout(
        () =>
          setSlaps((prev) => {
            const next = { ...prev };
            for (const pid of ids) delete next[pid];
            return next;
          }),
        SLAP_MS,
      );
    }
    if (hit.size) {
      setHits(hit);
      const t = setTimeout(() => setHits(new Set()), 1300);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap.lastBatch.id]);

  // Hiệu ứng đứng đầu hàng đợi: phát âm thanh của nó, hiện trong một khoảng rồi tới hiệu ứng kế tiếp
  const headKey = flashes[0]?.key;
  useEffect(() => {
    const head = flashes[0];
    if (!head) return;
    head.sound?.();
    const ms = FLASH_MS_BY_KIND[head.kind] ?? FLASH_MS;
    const t = setTimeout(() => setFlashes((f) => f.slice(1)), ms);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [headKey]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  // Không có lá Chặn → tự động "bỏ qua" sau một khoảng ngẫu nhiên ngắn để cửa sổ phản hồi đóng sớm
  const p = v.pending;
  useEffect(() => {
    if (v.phase !== 'REACTION_WINDOW' || !p || p.youPassed || !amAlive(v) || canNope(v) || amBlind(v)) return;
    const t = setTimeout(() => void session.send({ type: 'PASS_REACTION', actionId: p.actionId, depth: p.nopes.length }).catch(() => {}), 1100 + Math.random() * 800);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v.phase, p?.actionId, p?.nopes.length, p?.youPassed]);

  useEffect(() => {
    if (v.status !== 'FINISHED') setShowResult(false);
  }, [v.status]);

  // Phím tắt: D / Space = rút bài, N = Chặn
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if ((e.key === 'd' || e.key === ' ') && isMyTurn(v)) {
        e.preventDefault();
        drawCard();
      }
      if (e.key === 'n' && canNope(v)) void doNope();
      if (e.key === 'Escape' && picking) setPicking(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const myTurn = isMyTurn(v);
  // Đang trong ván: giữ màn hình sáng; tới lượt mà đang ở tab khác thì đổi tiêu đề tab
  useWakeLock(v.status === 'PLAYING');
  useTitleAlert(myTurn, '🐾 Tới lượt bạn! · Mèo Nổ');
  // Đối thủ theo thứ tự lượt bắt đầu từ người ngồi sau mình → xếp trái sang phải trên hàng ghế trên cùng
  const opponents = useMemo(() => {
    const i = v.players.findIndex((x) => x.id === v.you);
    return i < 0 ? v.players : [...v.players.slice(i + 1), ...v.players.slice(0, i)];
  }, [v.players, v.you]);
  /** Người đánh kế tiếp (theo thứ tự ghế + chiều chơi, bỏ qua người đã nổ) — có vầng sáng xanh lá. */
  const nextId = useMemo(() => {
    if (v.status !== 'PLAYING' || !v.currentPlayerId) return null;
    const n = v.players.length;
    const start = v.players.findIndex((x) => x.id === v.currentPlayerId);
    for (let k = 1; k < n; k++) {
      const p = v.players[(((start + v.turnDirection * k) % n) + n) % n];
      if (p.status === 'PLAYING') return p.id === v.currentPlayerId ? null : p.id;
    }
    return null;
  }, [v.status, v.currentPlayerId, v.players, v.turnDirection]);
  const seatPos = useMemo(() => seatRowPositions(opponents.length), [opponents.length]);
  const selCard = v.hand.find((c) => c.iid === selected);
  const selDef = selCard ? viewDef(v, selCard.cardId) : null;
  const discards = v.discardPile.slice(-4);

  /**
   * Đánh lá cần chọn người chơi: chỉ còn đúng một người chọn được (ví dụ ván 2 người) thì tự chọn
   * luôn người đó; nhiều người thì bật chế độ bấm avatar để chọn.
   * d = null khi lá đang bị Che Mắt (không biết là lá gì).
   */
  function playTargeted(iid: string, d: CardDefinition | null, title: string, asCardId?: string) {
    const targets = d ? targetsFor(v, d) : validTargets(v, false);
    const as = asCardId ? { asCardId } : {};
    if (targets.length === 1) {
      void send({ type: 'PLAY_CARD', cardIid: iid, targetId: targets[0].id, ...as }).then(() => setSelected(null));
      return;
    }
    setPicking({ iid, title, ...as });
  }

  /** Đánh một lá (đã kiểm tra đánh được): Mèo Thần thì hỏi hóa thân thành gì, lá chọn người thì chọn avatar. */
  function playOne(iid: string, d: CardDefinition) {
    rememberFrom(iid);
    if (d.effectHandler === 'wild') {
      setSelected(null);
      setWildFor(iid);
      return;
    }
    if (d.targetType === 'player') playTargeted(iid, d, d.displayName.toLowerCase());
    else void send({ type: 'PLAY_CARD', cardIid: iid }).then(() => setSelected(null));
  }

  /** Mèo Thần đã chọn hóa thân thành `as`. */
  function playWild(iid: string, as: CardDefinition) {
    setWildFor(null);
    if (as.targetType === 'player') playTargeted(iid, as, `${as.displayName.toLowerCase()} (Mèo Thần)`, as.id);
    else void send({ type: 'PLAY_CARD', cardIid: iid, asCardId: as.id }).then(() => setSelected(null));
  }

  function playSelected() {
    if (!selCard || !selDef) return;
    playOne(selCard.iid, selDef);
  }
  /** Bỏ qua cửa sổ Chặn (không chặn) — đủ mọi người bỏ qua thì lá có hiệu lực ngay. */
  function doPass() {
    const pend = v.pending;
    if (!pend) return Promise.resolve();
    return send({ type: 'PASS_REACTION', actionId: pend.actionId, depth: pend.nopes.length });
  }
  function doNope() {
    const card = nopeCardInHand(v);
    if (!card || !v.pending) return Promise.resolve();
    rememberFrom(card.iid);
    return send({ type: 'NOPE', cardIid: card.iid, actionId: v.pending.actionId, depth: v.pending.nopes.length });
  }
  function onPickTarget(targetId: string) {
    if (!picking) return;
    rememberFrom(picking.iid);
    void send({ type: 'PLAY_CARD', cardIid: picking.iid, targetId, ...(picking.asCardId ? { asCardId: picking.asCardId } : {}) });
    setPicking(null);
    setSelected(null);
  }


  /** Đang bị Cướp Bài: chọn một lá trên tay rồi bấm "Đưa" (không mở popup). */
  const iAmFavorTarget = v.phase === 'AWAITING_FAVOR' && v.favor?.targetId === v.you;
  // Bị Cướp Bài: rung nhắc (đang nhìn chỗ khác cũng biết phải đưa bài)
  useEffect(() => {
    if (iAmFavorTarget) haptic([40, 40, 40]);
  }, [iAmFavorTarget]);
  /** Lá của mình đang bị Đánh Dấu (cả bàn đều thấy). */
  const myMarked = new Set(v.players.find((p) => p.id === v.you)?.marked.map((c) => c.iid) ?? []);
  /** Dọn Rác: mình còn phải chọn 1 lá bỏ vào cọc. */
  const iAmGarbage = v.phase === 'AWAITING_GARBAGE' && !!v.you && !!v.garbage?.waiting.includes(v.you);
  /** Đang phải chọn 1 lá trên tay để đưa đi: bị Cướp Bài (đưa cho người cướp) hoặc Dọn Rác (bỏ vào cọc). */
  const giving = iAmFavorTarget || iAmGarbage;
  const favorActorName = v.favor ? playerName(v, v.favor.actorId) : '';
  /** Bom đang đập trên avatar mình và có Gỡ Boom để gỡ. */
  const defuseNow = canDefuseNow(v);
  /** Bị Che Mắt: bài trên tay bị sương ma che kín, đánh mò theo vị trí. */
  const blind = amBlind(v);
  const reactionOpen = v.phase === 'REACTION_WINDOW' && !!v.pending && amAlive(v);
  /** Bom đang đập trên avatar mình mà không còn Gỡ Boom → cho tự nổ luôn, đỡ mất thời gian của cả bàn. */
  const canSelfDestruct = v.phase === 'BOMB_TICKING' && v.bomb?.playerId === v.you && v.bomb.canDefuse === false;
  const selfDestruct = () => void send({ type: 'EXPLODE_NOW' });
  /** Bom đang đập trên avatar mình lúc bị che: phải mò đúng lá Gỡ Boom. */
  const blindBomb = blind && v.phase === 'BOMB_TICKING' && v.bomb?.playerId === v.you;
  const canTryHidden = blind && amAlive(v) && (myTurn || reactionOpen || giving || blindBomb);

  /** Tay bài đã sắp xếp + gộp các lá giống nhau thành chồng (lá bị Che Mắt / bị lộ thì để riêng). */
  const handGroups = groupHand(v, (c, d) =>
    giving ||
    (d.category === 'hidden' && canTryHidden) ||
    canPlaySingle(v, c) ||
    (canNope(v) && d.effectHandler === 'nope') ||
    (d.category === 'defuse' && defuseNow),
  myMarked,
  myTurn && v.phase === 'ACTION_WINDOW',
  handOrder);
  /** Khe trống đang mở (đóng ngay khi lá rút về tới tay — chỗ của lá thay vào khe). */
  const gapOn = drawGap !== null && v.hand.length === drawGap.handLen;
  /** Đánh mò một lá bị che: lượt mình → đánh thử; cửa sổ phản hồi → Chặn thử. Server quyết định. */
  const tryHidden = (iid: string) => {
    rememberFrom(iid);
    const intent: Intent | null = blindBomb
      ? { type: 'DEFUSE', cardIid: iid }
      : iAmGarbage
      ? { type: 'GIVE_GARBAGE', cardIid: iid }
      : myTurn
      ? { type: 'PLAY_CARD', cardIid: iid }
      : reactionOpen && v.pending
        ? { type: 'NOPE', cardIid: iid, actionId: v.pending.actionId, depth: v.pending.nopes.length }
        : null;
    if (!intent) return;
    session
      .send(intent)
      .then(() => setSelected(null))
      .catch((e: Error) => {
        // Lá cần chọn mục tiêu (Cướp Bài, Che Mắt…) → mở bảng chọn người rồi đánh lại
        if (myTurn && /Cần chọn/.test(e.message)) playTargeted(iid, null, 'chọn mục tiêu cho lá này');
        else setToast(e.message);
      });
  };

  /** Lý do một lá không đánh được lúc này (rỗng = đánh được). */
  function reasonFor(d: CardDefinition): string {
    if (giving) return '';
    if (d.category === 'hidden') return canTryHidden ? '' : 'Bạn đang bị Che Mắt — chờ tới lượt mình hoặc khi có người đánh bài để đánh mò.';
    if (d.category === 'exploding') return 'Quả bom bạn đang ôm. Đừng để mất lá Giữ Boom — mất là nổ!';
    if (d.effectHandler === 'clairvoyance')
      return v.watching ? 'Bạn đã dùng Thấu Thị cho quả bom này rồi.' : 'Dùng khi bom đang đập trên avatar người khác, hoặc lúc họ đang đặt lại Mèo Nổ: bạn sẽ biết họ giấu bom ở đâu.';
    if (d.category === 'defuse') return defuseNow ? '' : `Dùng khi bạn rút phải Mèo Nổ: bom đập trên avatar thì bấm ${d.displayName} trước khi hết giờ.`;
    if (d.category === 'passive') return 'Lá bị động: chỉ cần giữ trên tay, không cần đánh.';
    if (d.effectHandler === 'nope') return 'Dùng khi có người vừa đánh bài (trong lúc chờ phản hồi).';
    if (!amAlive(v)) return 'Bạn đã bị loại.';
    if (v.phase !== 'ACTION_WINDOW') return 'Chờ hành động hiện tại được giải quyết.';
    if (!myTurn) return 'Chưa đến lượt bạn.';
    if (d.targetType === 'player' && validTargets(v, true).length === 0) return 'Không có người chơi nào còn bài để chọn.';
    return '';
  }
  // Lá đánh được ngay (kể cả ngoài lượt như Xáo Bài Ngay, Thấu Thị) thì không cần lý do
  const reasonNotPlayable = selDef && selCard && !canPlaySingle(v, selCard) ? reasonFor(selDef) : '';

  const giveCard = (iid: string) => {
    rememberFrom(iid);
    void send(iAmGarbage ? { type: 'GIVE_GARBAGE', cardIid: iid } : { type: 'GIVE_FAVOR', cardIid: iid }).then(() => setSelected(null));
  };
  const doDefuse = () => {
    const card = v.hand.find((c) => viewDef(v, c.cardId).category === 'defuse');
    if (card) rememberFrom(card.iid);
    return send({ type: 'DEFUSE' });
  };

  /** Lá có thể "đánh" bằng cách thả vào ô Bài đã đánh: đánh đơn, Chặn, Gỡ Boom, đưa khi bị Cướp Bài. */
  const droppable = (c: CardInstance) =>
    giving ||
    (viewDef(v, c.cardId).category === 'hidden' && canTryHidden) ||
    canPlaySingle(v, c) ||
    (viewDef(v, c.cardId).effectHandler === 'nope' && canNope(v)) ||
    (viewDef(v, c.cardId).category === 'defuse' && defuseNow);

  function dropCard(iid: string, ghostRect: DOMRect | null) {
    const card = v.hand.find((c) => c.iid === iid);
    if (!card) return;
    const d = viewDef(v, card.cardId);
    if (ghostRect) playedFrom.current.set(iid, toStageRect(ghostRect));
    if (giving) {
      giveCard(iid);
      return;
    }
    if (d.category === 'defuse' && defuseNow) {
      void send({ type: 'DEFUSE' });
      return;
    }
    if (d.category === 'hidden') {
      if (canTryHidden) tryHidden(iid);
      else setToast(reasonFor(d));
      return;
    }
    if (canPlaySingle(v, card)) {
      playOne(iid, d);
      return;
    }
    if (d.effectHandler === 'nope' && canNope(v) && v.pending) {
      void send({ type: 'NOPE', cardIid: iid, actionId: v.pending.actionId, depth: v.pending.nopes.length });
      return;
    }
    setToast(reasonFor(d) || 'Không thể đánh lá này lúc này.');
  }

  const dropRef = useRef<HTMLDivElement>(null);
  /** Bị Cướp Bài: bàn tay mèo chìa ra chờ — kéo lá thả vào đó thay vì vào ô Bài đã đánh. */
  const favorPawRef = useRef<HTMLDivElement>(null);
  const favorPawOn = useRef(false);
  /** Vừa đưa lá vào bàn tay mèo: bàn tay nắm lá rút lên (hiệu ứng ngắn). */
  const [pawRetract, setPawRetract] = useState<{ key: number; card?: CardInstance } | null>(null);
  useEffect(() => {
    if (!pawRetract) return;
    const t = setTimeout(() => setPawRetract(null), 1000);
    return () => clearTimeout(t);
  }, [pawRetract]);
  favorPawOn.current = iAmFavorTarget;
  const dropTarget = useMemo(
    () => ({
      get current() {
        return favorPawOn.current ? favorPawRef.current : dropRef.current;
      },
    }),
    [],
  );
  const handRef = useRef<HTMLDivElement>(null);
  /**
   * Rút bài — dùng chung cho bấm cọc, nút góc, phím tắt, kéo lá từ cọc. Lá úp bay ngay tới chờ trên tay bài
   * (không phải đợi server), server trả về thì lá thật bay tiếp từ đó.
   */
  const drawCard = (from?: Rect | null, x?: number) => {
    if (!isMyTurn(v) || busy) return;
    // Kéo thả: lá mới nằm đúng chỗ thả → giữ chỗ trong thứ tự tự xếp, khe trống mở sẵn tới khi lá về
    const before = x === undefined ? null : (drawGap?.before ?? insertionAt(x, null));
    if (before !== null) {
      const keys = [...new Set(handGroups.map((g) => g.orderKey))];
      const at = before === '' ? keys.length : keys.indexOf(before);
      keys.splice(at < 0 ? keys.length : at, 0, NEW_CARD_SLOT);
      setHandOrder(keys);
      setDrawGap({ before, handLen: v.hand.length });
      setGapLanding(true);
    }
    const start = from ?? rectOf(drawPileRef.current);
    const hand = rectOf(handRef.current);
    if (start && hand && !prefersReducedMotion()) {
      const w = rectOf(document.querySelector('.hand .card'))?.w ?? start.w;
      const to = (before !== null && gapRect(before, w)) || { x: hand.x + hand.w / 2 - w / 2, y: hand.y - w * 0.2, w, h: w * 1.2 };
      drawDropRef.current = to;
      setPendingDraw({ key: Date.now(), from: start, to });
    }
    void send({ type: 'DRAW' }, clearPendingDraw);
  };
  /** Chỗ lá chờ nằm trong khe trống (khe mở bên trái nhóm `before`, '' = sau lá cuối), hơi nhô lên trên tay bài. */
  const gapRect = (before: string, w: number): Rect | null => {
    const slots = [...(handRef.current?.querySelectorAll<HTMLElement>('.hand-slot') ?? [])];
    const slot = before === '' ? slots[slots.length - 1] : slots.find((s) => s.dataset.orderKey === before);
    const r = rectOf(slot?.querySelector('.card'));
    if (!r) return null;
    const gap = w * DRAW_GAP_RATIO;
    const x = before === '' ? r.x + r.w + gap / 2 - w / 2 : r.x - gap / 2 - w / 2;
    return { x, y: r.y - w * 0.12, w, h: w * 1.2 };
  };
  /** Lá kéo từ cọc lơ lửng trên tay bài: mở khe trống ở chỗ sẽ chèn. */
  const hoverDraw = (x: number | null) => {
    const before = x === null || !isMyTurn(v) || busy ? null : insertionAt(x, null);
    setDrawGap((prev) => (before === null ? null : prev?.before === before ? prev : { before, handLen: v.hand.length }));
  };
  const pileDrag = usePileDrag(handRef, drawCard, hoverDraw);
  /** Nhóm lá chứa lá iid → orderKey (để xếp lại cả chồng ×N cùng lúc). */
  const orderKeyOf = (iid: string) => handGroups.find((g) => g.cards.some((c) => c.iid === iid))?.orderKey ?? null;
  /** Vị trí chèn ứng với toạ độ x (sân khấu): trước lá đầu tiên có tâm nằm bên phải x; '' = cuối tay bài. */
  const insertionAt = (x: number, dragged: string | null): string => {
    const slots = handRef.current?.querySelectorAll<HTMLElement>('.hand-slot') ?? [];
    for (const slot of slots) {
      const key = slot.dataset.orderKey ?? '';
      if (key === dragged) continue;
      const r = rectOf(slot.querySelector('.card'));
      if (r && r.x + r.w / 2 > x) return key;
    }
    return '';
  };
  const reorder = {
    onHover: (x: number | null) => {
      const next = x === null ? null : insertionAt(x, drag.dragIid ? orderKeyOf(drag.dragIid) : null);
      setInsertBefore((prev) => (prev === next ? prev : next));
    },
    onDrop: (iid: string, x: number) => {
      const dragged = orderKeyOf(iid);
      if (!dragged) return;
      const keys = [...new Set(handGroups.map((g) => g.orderKey))].filter((k) => k !== dragged);
      const before = insertionAt(x, dragged);
      const at = before === '' ? keys.length : keys.indexOf(before);
      keys.splice(at < 0 ? keys.length : at, 0, dragged);
      setHandOrder(keys);
    },
  };
  const drag = useCardDrag(dropTarget, dropCard, handRef, () => !favorPawOn.current, reorder);
  /** Nhãn nút Bỏ qua (nút nhỏ phía trên nút Chặn và nút góc khi không có lá Chặn dùng chung). */
  const passLabel = (passed: boolean) => <Lbl long={passed ? 'Đã bỏ qua' : 'Bỏ qua'} short={passed ? 'Đã qua' : 'Bỏ qua'} />;
  const dragCard = drag.dragIid ? v.hand.find((c) => c.iid === drag.dragIid) : undefined;
  const dragOk = dragCard ? droppable(dragCard) : false;

  const presence = snap.presence;
  const flash = flashes[0];
  const iAmDefusing = v.phase === 'DEFUSE_PLACEMENT' && v.defuse?.playerId === v.you;
  const iAmReordering = v.phase === 'AWAITING_REORDER' && v.reorder?.playerId === v.you && !!v.reorder.cards;
  const lastLog = snap.log[snap.log.length - 1];

  return (
    <div className={`table wood ${pileDrag.dragging ? 'is-pile-drag' : ''} ${pileDrag.over ? 'is-pile-over' : ''} ${myTurn ? 'is-my-turn' : ''} ${dragCard ? 'is-dragging-card' : ''} ${dragCard && !iAmFavorTarget ? 'is-drag-play' : ''} ${drag.over && !iAmFavorTarget ? 'is-drag-over' : ''} ${dragCard && !dragOk ? 'is-drag-bad' : ''}`}>
      {/* Rời ván: góc trên bên trái, tách khỏi các nút bên phải để khỏi bấm nhầm */}
      <ExitButton
        className="hud-exit"
        label="Rời ván"
        title="Rời ván, về phòng chờ"
        onClick={() => (v.status === 'FINISHED' || !amAlive(v) ? onBackToLobby() : setConfirmLeave(true))}
      />
      {/* ---- Nút điều khiển ---- */}
      <div className="hud">
        {roomCode && <span className="chip chip-room">Phòng {roomCode}</span>}
        <button className="hud-btn hud-rules" onClick={() => setShowRules(true)} aria-label="Luật chơi" title="Luật chơi">
          ?
        </button>
        <SoundMenu className="hud-btn hud-sound" />
      </div>

      {/* ---- Đối thủ: một hàng ngang trên cùng ---- */}
      <section className="arc" aria-label="Người chơi khác">
        {opponents.map((pl, i) => (
          <OpponentSeat
            key={pl.id}
            p={pl}
            v={v}
            online={presence[pl.id]}
            autopilot={!!snap.autopilot?.[pl.id]}
            style={seatPos[i]}
            hit={hits.has(pl.id)}
            isNext={pl.id === nextId}
            slapKey={slaps[pl.id]}
            offset={offset}
            onPick={pickTargets.some((t) => t.id === pl.id) ? () => onPickTarget(pl.id) : undefined}
          />
        ))}
      </section>

      {/* ---- Giữa bàn ---- */}
      <section className="center-row">
        {/* Thảm chơi hình mèo ôm sát cọc bài + bài đã đánh, nằm giữa bàn */}
        <div className="mat-zone">
        {/* Đang cầm lá: cả bàn là vùng thả — gợi ý đổi theo vị trí lá */}
        {dragCard && !iAmFavorTarget && (
          <span className={`mat-drop-hint ${drag.over ? 'is-over' : ''} ${dragOk ? '' : 'is-bad'}`} role="status">
            {!dragOk
              ? reasonFor(viewDef(v, dragCard.cardId)) || 'Lá này chưa đánh được'
              : drag.over
                ? iAmGarbage
                  ? 'Thả để bỏ vào cọc'
                  : 'Thả để đánh ✓'
                : 'Kéo lên bàn để đánh'}
          </span>
        )}
        <span className="table-mat-ear l" aria-hidden="true" />
        <span className="table-mat-ear r" aria-hidden="true" />
        <div className="table-mat" aria-hidden="true" />
        <div className="tray draw-tray">
          <span className="tray-label">Cọc bài</span>
          <button
            ref={drawPileRef}
            className={`pile draw-pile ${myTurn ? 'is-ready' : ''} ${pileDrag.dragging ? 'is-lifting' : ''} ${pileFx ? `has-fx fx-${pileFx.kind}` : ''}`}
            onPointerDown={(e) => myTurn && v.phase === 'ACTION_WINDOW' && !busy && pileDrag.start(e)}
            onClick={() => !pileDrag.suppressClick.current && drawCard()} disabled={!myTurn || busy} aria-label={`Cọc bài, còn ${v.drawPileCount} lá${myTurn ? '. Bấm để rút' : ''}`}>
            {v.knownTopBombs > 0 && <span className="pile-bombs">💣×{v.knownTopBombs} trên cùng</span>}
            {v.implodingAt !== null && (
              <span className={`pile-implode ${v.implodingAt === 0 ? 'is-top' : ''}`} title="Mèo Hố Đen đang nằm ngửa trong cọc">
                🕳️ {v.implodingAt === 0 ? 'Hố Đen trên cùng!' : `Hố Đen: lá thứ ${v.implodingAt + 1}`}
              </span>
            )}
            {v.drawPileCount > 2 && <CardBack className="stack-3" />}
            {v.drawPileCount > 1 && <CardBack className="stack-2" />}
            {v.drawPileCount > 0 ? <CardBack className="stack-1" /> : <div className="card-empty">Hết bài</div>}
            {pileFx && <PileFx key={pileFx.key} kind={pileFx.kind} n={pileFx.n} />}
            <span className="pile-count">{v.drawPileCount}</span>
          </button>
        </div>
        <div
          ref={dropRef}
          className={`tray discard-tray ${drag.over && !iAmFavorTarget ? 'is-drop-over' : ''} ${dragCard && !dragOk ? 'is-drop-bad' : ''}`}
        >
          <span className="tray-label">Bài đã đánh</span>
          {/* Đang chờ Chặn: thay bảng thông báo bằng đồng hồ mảnh dưới ô + dấu Chặn trên lá vừa đánh (thảm không co giãn) */}
          {v.status === 'PLAYING' && v.phase === 'REACTION_WINDOW' && v.pending && (
            <>
              <div className="react-timer">
                <Countdown deadline={v.pending.deadline} total={v.rules.nope.reactionWindowMs} offset={offset} compact />
              </div>
              {v.pending.nopes.length > 0 && (
                <span className={`nope-stamp ${v.pending.nopes.length % 2 === 1 ? 'is-cancel' : 'is-ok'}`}>
                  ✋{v.pending.nopes.length > 1 ? `×${v.pending.nopes.length}` : ''} {v.pending.nopes.length % 2 === 1 ? 'Bị chặn' : 'Hiệu lực'}
                </span>
              )}
            </>
          )}
          <button ref={discardPileRef} className="pile discard-pile" onClick={() => setShowDiscard(true)} aria-label={`Bài đã đánh, ${v.discardPile.length} lá. Kéo lá bài vào đây để đánh`}>
            {discards.length === 0 && <div className="card-empty">Trống</div>}
            {discards.map((c, i) => (
              <Card
                key={c.iid}
                def={viewDef(v, c.cardId)}
                className={`messy m${(c.iid.charCodeAt(c.iid.length - 1) + i) % 4} ${i === discards.length - 1 && !flightIids.current.has(c.iid) ? 'drop-in' : ''} ${hidden.has(c.iid) ? 'is-hidden' : ''}`}
              />
            ))}
          </button>
        </div>
        </div>
        {lastLog && (
          <div className={`ticker ticker-${lastLog.tone}`} key={lastLog.id}>
            {lastLog.text}
          </div>
        )}
      </section>

      {/* Bị Cướp Bài: cả bàn tối lại, chỉ còn bàn tay mèo và tay bài của mình */}
      {(iAmFavorTarget || pawRetract) && <div className={`favor-dim ${pawRetract ? 'is-leaving' : ''}`} aria-hidden="true" />}
      {/* ---- Tay bài của mình ---- */}
      <section className="me">
        {(iAmFavorTarget || pawRetract) && (
          <div
            key={pawRetract?.key ?? 'paw'}
            ref={favorPawRef}
            className={`favor-paw ${pawRetract ? 'is-retracting' : ''} ${dragCard ? 'is-waiting' : ''} ${drag.over ? 'is-over' : ''}`}
            aria-label={pawRetract ? undefined : `Bàn tay mèo của ${favorActorName}: kéo một lá vào đây để đưa`}
          >
            <div className="favor-paw-art">
              <CatPaw />
            </div>
            {/* Lá vừa đưa: hút vào tay mèo — mèo cầm lá từ phía sau (lá che các ngón) rồi kéo đi */}
            {pawRetract && (
              <div className="favor-paw-card">{pawRetract.card ? <Card def={viewDef(v, pawRetract.card.cardId)} size="sm" /> : <CardBack size="sm" />}</div>
            )}
            {!pawRetract && (
              <span className="favor-paw-label">
                🫳 Kéo 1 lá vào tay mèo cho <b>{favorActorName}</b>
              {v.favor?.deadline != null && (
                <span className="favor-paw-time">
                  <Seconds deadline={v.favor.deadline} offset={offset} />
                </span>
              )}
              </span>
            )}
          </div>
        )}
        {me && <MySeat p={me} v={v} offset={offset} hit={hits.has(me.id)} isNext={me.id === nextId} slapKey={slaps[me.id]} onSelfDestruct={canSelfDestruct ? selfDestruct : undefined} />}
        {iAmGarbage && (
          <div className="turn-pill is-garbage" role="status">
            <b>🗑️ Dọn Rác: chọn 1 lá bỏ vào cọc</b>
            <span className="turn-pill-time">
              <Seconds deadline={v.garbage?.deadline ?? null} offset={offset} />
            </span>
          </div>
        )}
        {myTurn && v.phase === 'ACTION_WINDOW' && (
          <div className="turn-pill" role="status">
            <b>Lượt của bạn</b>
            {v.turnsRemaining > 1 && <span className="turn-pill-count">còn {v.turnsRemaining} lượt</span>}
            <span className="turn-pill-time">
              <Seconds deadline={v.turnDeadline} offset={offset} />
            </span>
          </div>
        )}
        <div className="hand-wrap">
          {handOrder && (
            <button type="button" className="hand-autosort" onClick={() => setHandOrder(null)} title="Quay lại tự sắp xếp tay bài">
              ↺ Tự xếp
            </button>
          )}
          {pileDrag.dragging && <span className={`hand-draw-hint ${pileDrag.over ? 'is-over' : ''}`}>{pileDrag.over ? 'Thả để rút ✓' : 'Kéo xuống tay để rút'}</span>}
          <span className="hand-count" aria-hidden="true">
            {v.hand.length}
          </span>
          {/* Nhiều chồng: xếp sát hơn để vừa một hàng mà không phải cuộn */}
          <div
            ref={handRef}
            // Ấn giữ là để nhấc lá xếp lại — không bật menu ấn giữ của trình duyệt (Android)
            onContextMenu={(e) => e.preventDefault()}
            onPointerDown={(e) => drag.start(null, e)}
            role="list"
            aria-label={`Bài trên tay (${v.hand.length} lá)`}
            className={`hand ${pileDrag.dragging ? 'is-gapping' : ''}`}
            style={{ '--overlap': -Math.min(0.24, 0.06 + Math.max(0, handGroups.length - 6) * 0.04), '--draw-gap': DRAW_GAP_RATIO } as React.CSSProperties}
          >
            {v.hand.length === 0 && <div className="hand-empty">{amAlive(v) ? 'Bạn không còn lá nào trên tay.' : 'Bạn đang xem ván đấu.'}</div>}
            {handGroups.map((g, gi) => {
              const { def: d, playable } = g;
              // Lá đại diện của chồng: lá đang chọn nếu có, không thì lá đầu đã "đáp" xuống tay
              const shown = g.cards.filter((c) => !hidden.has(c.iid));
              const c = g.cards.find((x) => x.iid === selected) ?? shown[0] ?? g.cards[0];
              const n = shown.length;
              const iids = g.cards.map((x) => x.iid);
              return (
                <div
                  role="listitem"
                  key={g.key}
                  data-iid={c.iid}
                  data-iids={iids.join(' ')}
                  data-order-key={g.orderKey}
                  className={`hand-slot ${n === 0 ? `is-arriving ${gapLanding ? 'from-gap' : ''}` : ''} ${n > 1 ? 'is-stack' : ''} ${gapOn && drawGap.before === g.orderKey ? 'gap-before' : ''} ${gapOn && drawGap.before === '' && gi === handGroups.length - 1 ? 'gap-after' : ''} ${insertBefore === g.orderKey ? 'insert-before' : ''} ${insertBefore === '' && gi === handGroups.length - 1 ? 'insert-after' : ''}`}
                  aria-label={n > 1 ? `${d.displayName} ×${n}` : undefined}
                >
                  {n > 1 && <span className="stack-back b1" style={{ ['--card-color' as string]: d.color ?? '#888' }} aria-hidden="true" />}
                  {n > 2 && <span className="stack-back b2" style={{ ['--card-color' as string]: d.color ?? '#888' }} aria-hidden="true" />}
                  {d.category === 'passive' && <span className="hand-tag">🛡️ Giữ trên tay</span>}
                  {d.category === 'exploding' && <span className="hand-tag hand-tag-bomb">🤫 Đang ôm</span>}
                  {g.marked && <span className="hand-tag hand-tag-mark">👁️ Bị lộ</span>}
                  <Card
                    unfog={unfogKey !== null ? gi * UNFOG_STAGGER_MS : undefined}
                    def={d}
                    selected={selected === c.iid}
                    dim={!playable && d.category !== 'exploding'}
                    className={`${iids.some((x) => freshIids.has(x)) ? 'fly-in' : ''} ${playable ? 'is-playable' : ''} ${d.category === 'exploding' ? 'is-held-bomb' : ''} ${drag.dragIid && iids.includes(drag.dragIid) ? 'is-dragging' : ''}`}
                    onPointerDown={(e) => drag.start(c.iid, e)}
                    onClick={(e) => {
                      if (drag.suppressClick.current) return;
                      // Bị Che Mắt: chạm là đánh luôn (không có gì để xem trước); khi bị Cướp Bài vẫn chọn rồi bấm Đưa
                      if (d.category === 'hidden' && canTryHidden && !giving) return tryHidden(c.iid);
                      setSelected(selected === c.iid ? null : c.iid);
                      // Lá được chọn đang khuất ở mép tay bài → cuộn êm cho hiện hẳn ra
                      const slot = (e.currentTarget as HTMLElement).closest<HTMLElement>('.hand-slot');
                      if (handRef.current && slot && selected !== c.iid) scrollHandTo(handRef.current, slot);
                    }}
                  />
                  {n > 1 && (
                    <span className="stack-count" aria-hidden="true">
                      ×{n}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        {/* Bom đang đập trên avatar mình / đang có thể Chặn: nút rút bài biến thành nút đó để bấm một chạm */}
        <div className="corner-actions">
        {/* Đang chờ Chặn và mình còn có thể Chặn: thêm nút "Bỏ qua" nhỏ phía trên nút Chặn */}
        {canNope(v) && v.pending && !defuseNow && !blindBomb && !canSelfDestruct && (
          <button className="btn btn-sm btn-pass" onClick={() => void doPass()} disabled={v.pending.youPassed}>
            {passLabel(v.pending.youPassed)}
          </button>
        )}
        {defuseNow ? (
          <button className="btn btn-danger btn-draw btn-draw-defuse" onClick={() => void doDefuse()} disabled={busy}>
            <Lbl long="✂️ Gỡ Boom!" short="✂️ Gỡ" />
            <small className="btn-draw-sub">bom sắp nổ</small>
          </button>
        ) : blindBomb ? (
          <button className="btn btn-danger btn-draw btn-draw-defuse" disabled>
            <Lbl long="🙈 Mò Gỡ Boom" short="🙈 Mò" />
            <small className="btn-draw-sub">chạm một lá trên tay</small>
          </button>
        ) : canSelfDestruct ? (
          <button className="btn btn-danger btn-draw btn-draw-defuse" onClick={selfDestruct} disabled={busy}>
            <Lbl long="💥 Nổ luôn" short="💥 Nổ" />
            <small className="btn-draw-sub">không còn Gỡ Boom</small>
          </button>
        ) : canNope(v) && v.pending ? (
          <button className="btn btn-danger btn-draw btn-draw-nope" onClick={() => void doNope()}>
            <Lbl long="✋ Chặn!" short="✋ Chặn" />
            <small className="btn-draw-sub">{cardName(v, v.pending.nopes.length ? 'nope' : v.pending.cardId)}</small>
          </button>
        ) : reactionOpen && v.pending ? (
          // Không có lá Chặn: bấm Bỏ qua cho lá có hiệu lực luôn, khỏi bắt cả bàn chờ
          <button className="btn btn-draw btn-draw-pass" onClick={() => void doPass()} disabled={v.pending.youPassed}>
            {passLabel(v.pending.youPassed)}
            <small className="btn-draw-sub">{v.pending.youPassed ? 'chờ người khác…' : 'để lá có hiệu lực'}</small>
          </button>
        ) : (
          <button className="btn btn-primary btn-draw" disabled={!myTurn || busy} onClick={() => drawCard()}>
            <Lbl long={myTurn ? 'Rút bài' : 'Chờ lượt'} short={myTurn ? 'Rút' : 'Chờ'} />
            {myTurn && v.turnsRemaining > 1 && <small className="btn-draw-sub">còn {v.turnsRemaining} lượt</small>}
          </button>
        )}
        </div>
      </section>

      <FlightLayer flights={flights} onFinish={onFlightDone} />
      {pendingDraw && <PendingDraw key={pendingDraw.key} from={pendingDraw.from} to={pendingDraw.to} />}
      {pileDrag.dragging && (
        <div ref={pileDrag.ghostRef} className={`draw-ghost ${pileDrag.over ? 'is-over' : ''}`} aria-hidden="true">
          <CardBack />
        </div>
      )}
      {dragCard && (
        <div ref={drag.ghostRef} className={`drag-ghost ${dragOk ? '' : 'is-bad'} ${drag.over ? 'is-over' : ''}`} aria-hidden="true">
          <Card def={viewDef(v, dragCard.cardId)} />
        </div>
      )}
      {flash && (
        <div key={flash.key} className={`flash flash-${flash.kind}`} aria-hidden="true">
          <div className="flash-inner">
            <div className="flash-text">{flash.text}</div>
          </div>
          {flash.kind === 'win' && <Confetti />}
        </div>
      )}
      {toast && (
        <div className="toast" role="alert">
          {toast}
        </div>
      )}

      {pickingTarget && (
        <div className="target-hint" role="status">
          <span>👆 Bấm vào avatar người chơi để {pickingTarget.title}</span>
          <button className="btn btn-ghost btn-sm" onClick={() => setPicking(null)}>
            Hủy
          </button>
        </div>
      )}
      {/* Bấm một lá → popup chi tiết kèm nút đánh/đưa; bấm ra ngoài để tắt */}
      {selDef && selCard && !picking && (selDef.category !== 'hidden' || giving) && (
        <CardDetail def={selDef} onClose={() => setSelected(null)}>
          {iAmFavorTarget && <em className="detail-note is-ok">{favorActorName} xin bài bạn — bấm "Đưa" để đưa lá này.</em>}
          {iAmGarbage && <em className="detail-note is-ok">Dọn Rác: lá bạn chọn sẽ bị xáo vào cọc rút.</em>}
          {reasonNotPlayable && <em className="detail-note">{reasonNotPlayable}</em>}
          <div className="detail-actions">
          {giving && (
            <button className="btn btn-primary" onClick={() => giveCard(selCard.iid)} disabled={busy}>
              {iAmGarbage ? '🗑️ Bỏ lá này vào cọc' : `🎁 Đưa lá này cho ${favorActorName}`}
            </button>
          )}
          {!giving && selDef.category === 'defuse' && defuseNow && (
            <button className="btn btn-danger" onClick={() => void doDefuse()} disabled={busy}>
              ✂️ Gỡ bom ngay!
            </button>
          )}
          {!giving && canPlaySingle(v, selCard) && (
            <button className="btn btn-primary" onClick={playSelected} disabled={busy}>
              Đánh lá này
            </button>
          )}
          {canNope(v) && selDef.effectHandler === 'nope' && (
            <button className="btn btn-danger" onClick={() => void doNope()}>
              Chặn!
            </button>
          )}
          </div>
        </CardDetail>
      )}
      {iAmDefusing && <DefusePlacement view={v} offset={offset} onPlace={(position) => void send({ type: 'DEFUSE_PLACE', position })} />}
      {iAmReordering && <ReorderFuture key={v.version} view={v} offset={offset} onConfirm={(order) => void send({ type: 'REORDER_FUTURE', order })} />}
      {future && (
        <FuturePeek
          view={v}
          cards={future}
          title={futureTitle ?? undefined}
          onClose={() => setFuture(null)}
        />
      )}
      {wildFor && isMyTurn(v) && (
        <WildPicker view={v} choices={wildChoices(v)} onPick={(d) => playWild(wildFor, d)} onClose={() => setWildFor(null)} />
      )}
      {v.phase === 'AWAITING_DIG' && v.dig?.playerId === v.you && v.dig.card && (
        <DigChoice view={v} card={v.dig.card} offset={offset} onChoose={(take) => void send({ type: 'DIG_CHOICE', take })} />
      )}
      {showDiscard && <DiscardHistory view={v} onClose={() => setShowDiscard(false)} />}
      {showRules && <RulesModal definitions={v.definitions} rules={v.rules} deckCardIds={v.deckCardIds} onClose={() => setShowRules(false)} />}
      {confirmLeave && (
        <Modal title="Rời ván?" onClose={() => setConfirmLeave(false)}>
          <p>{leaveNote}</p>
          <div className="row-gap">
            <button className="btn btn-danger" onClick={onBackToLobby}>
              Rời ván
            </button>
            <button className="btn" onClick={() => setConfirmLeave(false)}>
              Ở lại
            </button>
          </div>
        </Modal>
      )}
      {showResult && v.status === 'FINISHED' && <GameResult view={v} lobbyAt={lobbyAt} offset={offset} onPlayAgain={onPlayAgain} playAgainLabel={playAgainLabel} onExit={onExit} exitLabel={exitLabel} onClose={() => setShowResult(false)} />}
    </div>
  );
}

/** Bảng kẹp giấy bên phải: lượt của ai, số lượt phải thực hiện, chiều chơi, phản hồi Chặn… */
function Confetti() {
  const pieces = useMemo(
    () =>
      Array.from({ length: 60 }, (_, i) => ({
        left: Math.random() * 100,
        delay: Math.random() * 0.8,
        color: ['#ffd166', '#ef476f', '#06d6a0', '#118ab2', '#c77dff'][i % 5],
        rot: Math.random() * 360,
      })),
    [],
  );
  return (
    <div className="confetti">
      {pieces.map((c, i) => (
        <span key={i} style={{ left: `${c.left}%`, animationDelay: `${c.delay}s`, background: c.color, transform: `rotate(${c.rot}deg)` }} />
      ))}
    </div>
  );
}
