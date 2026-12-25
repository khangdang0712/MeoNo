import { defOf, isCardEnabled } from './config';
import type { CardDefinition, CardInstance, GameEvent, GameState, Phase, PlayerStatus, RuleSet } from './types';

export interface PublicPlayer {
  id: string;
  name: string;
  status: PlayerStatus;
  handCount: number;
  /** Số Mèo Nổ đang ôm nhờ Giữ Boom — việc ôm bom là BÍ MẬT nên chỉ có giá trị với chính người xem (người khác luôn 0). */
  heldBombs: number;
  /** Các lá trên tay người này đang bị Đánh Dấu (lật ngửa cho cả bàn thấy). */
  marked: CardInstance[];
  /** Có người đang Hớt Tay Trên người này: lá kế tiếp họ rút sẽ về tay người đó. */
  takenBy?: string;
}

/** Ảnh chụp trạng thái dành riêng cho một người xem — không chứa chồng rút hay bài của người khác. */
export interface PlayerView {
  gameId: string;
  version: number;
  turnNumber: number;
  status: GameState['status'];
  phase: Phase;
  you: string | null;
  hand: CardInstance[];
  players: PublicPlayer[];
  currentPlayerId: string;
  turnDirection: 1 | -1;
  turnsRemaining: number;
  underAttack: boolean;
  drawPileCount: number;
  /** Số lá trên cùng chồng rút ai cũng biết là Mèo Nổ (sau Boom Nguyên Tử). */
  knownTopBombs: number;
  /** Vị trí (0 = trên cùng) của Mèo Hố Đen đã bị lật ngửa trong cọc — ai cũng thấy; null nếu chưa lật. */
  implodingAt: number | null;
  /**
   * Số Mèo Nổ trong chồng rút THEO HIỂU BIẾT CỦA NGƯỜI XEM (dùng cho đồng hồ "% rủi ro"): bom người khác
   * đang lén ôm vẫn được tính như còn trong cọc, nên con số không làm lộ ai đang giữ bom.
   */
  bombsInPile: number;
  discardPile: CardInstance[];
  pending: null | {
    actionId: string;
    actorId: string;
    kind: 'card' | 'combo';
    cardId: string;
    cards: CardInstance[];
    targetId?: string;
    requestedCardId?: string;
    nopes: { playerId: string; iid: string }[];
    youPassed: boolean;
    deadline: number;
  };
  favor: GameState['favor'];
  /**
   * Đang đặt một lá vào lại cọc. kind: defuse (Mèo Nổ sau Gỡ Boom), bury (Chôn Bài), implode (Mèo Hố Đen — công khai).
   * card: lá đang được đặt — chỉ người đặt thấy (riêng Mèo Hố Đen thì ai cũng thấy).
   */
  defuse: null | { playerId: string; deadline: number | null; kind: 'defuse' | 'bury' | 'implode'; card?: CardInstance };
  /** Đào Sâu: card = lá trên cùng, chỉ người đang đào thấy. */
  dig: null | { playerId: string; deadline: number | null; card?: CardInstance };
  /** Dọn Rác: ai còn phải bỏ lá. */
  garbage: null | { actorId: string; waiting: string[]; deadline: number | null };
  /**
   * Bom đang đập trên avatar ai (ai cũng thấy). canDefuse chỉ có với chính người đó —
   * người khác không biết họ có Gỡ Boom hay không.
   */
  bomb: null | { playerId: string; deadline: number | null; reason: string; canDefuse?: boolean; autoDefuse?: boolean };
  /** Pha Xếp Lại: chỉ người đang xếp mới thấy các lá (cards). */
  reorder: null | { playerId: string; count: number; deadline: number | null; cards?: CardInstance[]; shareWith?: string };
  turnDeadline: number | null;
  winnerId: string | null;
  eliminationOrder: string[];
  rules: RuleSet;
  definitions: CardDefinition[];
  /** Các loại lá có trong bộ bài của ván này (để bảng luật chỉ liệt kê lá thật sự dùng). */
  deckCardIds: string[];
  /** Ai đang bị Che Mắt (công khai). */
  blinded: string[];
  /** Mình đã dùng Thấu Thị cho quả bom đang được gỡ (sẽ biết vị trí Mèo Nổ). */
  watching: boolean;
}

/** Định nghĩa giả cho lá đang bị Che Mắt (người bị che chỉ thấy mặt sau). */
export const HIDDEN_CARD: CardDefinition = {
  id: '__hidden',
  name: 'Hidden',
  displayName: 'Lá bị che',
  description: 'Bạn đang bị Che Mắt nên không thấy lá này. Vẫn có thể chọn để đánh thử, Chặn thử hoặc đưa khi bị Cướp Bài.',
  category: 'hidden',
  targetType: 'none',
  playableDuringOwnTurn: false,
  playableOutOfTurn: false,
  nopeable: false,
  comboable: false,
  effectHandler: 'none',
  artKey: 'cards/hidden',
};

export function getPlayerView(state: GameState, viewerId: string | null): PlayerView {
  const blind = !!viewerId && (state.blinded ?? []).includes(viewerId);
  const heldOf = (pl: { hand: CardInstance[] }) => pl.hand.filter((c) => defOf(state.config, c.cardId).category === 'exploding').length;
  const me = viewerId ? state.players.find((p) => p.id === viewerId) : undefined;
  const p = state.pending;
  const marks = state.marks ?? [];
  const markedOf = (pl: { id: string; hand: CardInstance[] }) => pl.hand.filter((c) => marks.some((m) => m.iid === c.iid && m.playerId === pl.id)).map((c) => ({ ...c }));
  const isMarked = (pid: string, iid: string) => marks.some((m) => m.iid === iid && m.playerId === pid);
  const implodingAt = state.drawPile.findIndex((c) => c.faceUp);
  const d = state.defuse;
  return {
    gameId: state.gameId,
    version: state.version,
    turnNumber: state.turnNumber,
    status: state.status,
    phase: state.phase,
    you: me ? me.id : null,
    // Bị Che Mắt: chỉ biết vị trí từng lá (iid), không biết là lá gì — thứ tự giữ nguyên
    // (lá bị Đánh Dấu thì ai cũng thấy — kể cả chính người bị che mắt)
    hand: me ? me.hand.map((c) => (blind && !isMarked(me.id, c.iid) ? { iid: c.iid, cardId: HIDDEN_CARD.id } : { ...c })) : [],
    players: state.players.map((pl) => ({
      id: pl.id,
      name: pl.name,
      status: pl.status,
      handCount: pl.hand.length,
      heldBombs: pl.id === viewerId && !blind ? heldOf(pl) : 0,
      marked: markedOf(pl),
      ...(state.takers?.[pl.id] ? { takenBy: state.takers[pl.id] } : {}),
    })),
    currentPlayerId: state.currentPlayerId,
    turnDirection: state.turnDirection ?? 1,
    turnsRemaining: state.turnsRemaining,
    underAttack: state.underAttack,
    drawPileCount: state.drawPile.length,
    knownTopBombs: state.knownTopBombs ?? 0,
    implodingAt: implodingAt >= 0 ? implodingAt : null,
    // Bom người KHÁC đang lén ôm vẫn được tính như còn trong cọc — người xem không thể biết
    bombsInPile:
      state.drawPile.filter((c) => defOf(state.config, c.cardId).category === 'exploding').length +
      state.players.filter((pl) => pl.id !== viewerId || blind).reduce((n, pl) => n + heldOf(pl), 0),
    discardPile: state.discardPile.map((c) => ({ ...c })),
    pending: p
      ? {
          actionId: p.actionId,
          actorId: p.actorId,
          kind: p.kind,
          cardId: p.cardId,
          cards: p.cards,
          targetId: p.targetId,
          requestedCardId: p.requestedCardId,
          nopes: p.nopes,
          youPassed: !!viewerId && p.passed.includes(viewerId),
          deadline: p.deadline,
        }
      : null,
    favor: state.favor ? { ...state.favor } : null,
    // Không gửi lá Mèo Nổ đang chờ (dù ai cũng biết đó là Mèo Nổ) — chỉ gửi người đang đặt.
    defuse: d
      ? {
          playerId: d.playerId,
          deadline: d.deadline,
          kind: d.kind ?? 'defuse',
          ...(d.kind === 'implode' || d.kitten.faceUp || (d.kind === 'bury' && viewerId === d.playerId) ? { card: { ...d.kitten } } : {}),
        }
      : null,
    dig: state.dig
      ? { playerId: state.dig.playerId, deadline: state.dig.deadline, ...(viewerId === state.dig.playerId && state.drawPile[0] ? { card: { ...state.drawPile[0] } } : {}) }
      : null,
    garbage: state.garbage ? { actorId: state.garbage.actorId, waiting: [...state.garbage.waiting], deadline: state.garbage.deadline } : null,
    bomb: state.bomb
      ? {
          playerId: state.bomb.playerId,
          deadline: state.bomb.deadline,
          reason: state.bomb.reason,
          // Bị Che Mắt thì không được biết mình còn Gỡ Boom hay không — phải tự mò
          canDefuse:
            viewerId === state.bomb.playerId && !(state.blinded ?? []).includes(viewerId)
              ? (state.players.find((pl) => pl.id === viewerId)?.hand.some((c) => defOf(state.config, c.cardId).category === 'defuse') ?? false)
              : undefined,
          // Chỉ chủ quả bom: hết giờ sẽ tự dùng Gỡ Boom (xem canAutoDefuse)
          autoDefuse:
            viewerId === state.bomb.playerId && !(state.blinded ?? []).includes(viewerId) && state.bomb.reason !== 'unprotected'
              ? (() => {
                  const hand = state.players.find((pl) => pl.id === viewerId)?.hand ?? [];
                  const cat = (c: CardInstance) => defOf(state.config, c.cardId).category;
                  return hand.some((c) => cat(c) === 'defuse') && !hand.some((c) => cat(c) === 'exploding');
                })()
              : undefined,
        }
      : null,
    reorder: state.reorder
      ? {
          playerId: state.reorder.playerId,
          count: state.reorder.count,
          deadline: state.reorder.deadline,
          cards: viewerId === state.reorder.playerId ? state.drawPile.slice(0, state.reorder.count).map((c) => ({ ...c })) : undefined,
          ...(state.reorder.shareWith ? { shareWith: state.reorder.shareWith } : {}),
        }
      : null,
    turnDeadline: state.turnDeadline,
    winnerId: state.winnerId,
    eliminationOrder: [...state.eliminationOrder],
    rules: state.config.rules,
    definitions: blind ? [...state.config.definitions, HIDDEN_CARD] : state.config.definitions,
    blinded: [...(state.blinded ?? [])],
    watching: !!viewerId && (state.clairvoyants ?? []).includes(viewerId),
    // Chỉ các lá thực sự vào ván (ví dụ tắt combo thì không có lá mèo thường)
    deckCardIds: state.config.deck.cards.filter((e) => e.count > 0 && isCardEnabled(state.config, defOf(state.config, e.cardId))).map((e) => e.cardId),
  };
}

/** Event dành cho một người xem: data công khai + phần riêng tư của chính người đó. */
export interface ViewEvent {
  type: GameEvent['type'];
  data: Record<string, unknown>;
}

export function projectEvent(e: GameEvent, viewerId: string | null): ViewEvent {
  const extra = viewerId && e.private ? e.private[viewerId] : undefined;
  return { type: e.type, data: extra ? { ...e.data, ...extra } : e.data };
}

// ---------- Trợ giúp cho UI (chỉ để bật/tắt nút; server vẫn kiểm tra lại) ----------

export function viewDef(v: PlayerView, cardId: string): CardDefinition {
  const d = v.definitions.find((x) => x.id === cardId);
  if (!d) throw new Error(`unknown card ${cardId}`);
  return d;
}

export function isMyTurn(v: PlayerView): boolean {
  return v.status === 'PLAYING' && v.you === v.currentPlayerId && v.phase === 'ACTION_WINDOW' && amAlive(v);
}

export function amBlind(v: PlayerView): boolean {
  return !!v.you && v.blinded.includes(v.you);
}

export function amAlive(v: PlayerView): boolean {
  return !!v.you && v.players.find((p) => p.id === v.you)?.status === 'PLAYING';
}

export function canPlaySingle(v: PlayerView, card: CardInstance): boolean {
  const d = viewDef(v, card.cardId);
  if (d.effectHandler === 'clairvoyance') return canWatchBomb(v);
  // Lá đánh ngoài lượt (Xáo Bài Ngay): lúc người khác đang đánh / rút bài
  if (!isMyTurn(v)) return d.playableOutOfTurn && v.status === 'PLAYING' && v.phase === 'ACTION_WINDOW' && amAlive(v) && v.currentPlayerId !== v.you;
  if (!d.playableDuringOwnTurn || d.effectHandler === 'none') return false;
  if (d.effectHandler === 'wild') return wildChoices(v).length > 0;
  if (d.targetType === 'player') return targetsFor(v, d).length > 0;
  return true;
}

/** Thấu Thị dùng được: bom của người khác đang đập hoặc họ đang đặt lại Mèo Nổ sau Gỡ Boom. */
export function canWatchBomb(v: PlayerView): boolean {
  if (!amAlive(v) || v.watching) return false;
  if (v.phase === 'BOMB_TICKING') return !!v.bomb && v.bomb.playerId !== v.you;
  if (v.phase === 'DEFUSE_PLACEMENT') return !!v.defuse && v.defuse.kind === 'defuse' && v.defuse.playerId !== v.you;
  return false;
}

/** Các lá hành động Mèo Thần có thể hóa thân (có trong bộ bài của ván này). */
export function wildChoices(v: PlayerView): CardDefinition[] {
  return v.definitions.filter(
    (d) =>
      v.deckCardIds.includes(d.id) &&
      d.category === 'action' &&
      d.playableDuringOwnTurn &&
      !['wild', 'clairvoyance', 'none'].includes(d.effectHandler) &&
      (d.targetType !== 'player' || targetsFor(v, d).length > 0),
  );
}

/** Lá chọn người này có cần mục tiêu còn bài trên tay không (Cướp Bài, Đánh Dấu: cần; Che Mắt, Vả Chỉ Định, Hớt Tay Trên: không). */
export function targetNeedsCards(d: CardDefinition): boolean {
  return d.effectHandler === 'favor' || d.effectHandler === 'mark';
}

/** Những người có thể chọn làm mục tiêu cho lá này. */
export function targetsFor(v: PlayerView, d: CardDefinition): PublicPlayer[] {
  const list = validTargets(v, targetNeedsCards(d));
  // Hớt Tay Trên: mỗi người chỉ bị một dấu
  return d.effectHandler === 'take_next_draw' ? list.filter((p) => !p.takenBy) : list;
}

export function validTargets(v: PlayerView, requireCards: boolean): PublicPlayer[] {
  return v.players.filter((p) => p.id !== v.you && p.status === 'PLAYING' && (!requireCards || p.handCount > 0));
}

/** Nhóm lá có thể ghép combo (cùng loại, comboable) theo luật đang bật. */
export function comboOptions(v: PlayerView): { cardId: string; iids: string[]; sizes: number[] }[] {
  if (!isMyTurn(v) || validTargets(v, true).length === 0) return [];
  const groups = new Map<string, string[]>();
  for (const c of v.hand) {
    if (!viewDef(v, c.cardId).comboable) continue;
    groups.set(c.cardId, [...(groups.get(c.cardId) ?? []), c.iid]);
  }
  const out: { cardId: string; iids: string[]; sizes: number[] }[] = [];
  for (const [cardId, iids] of groups) {
    const sizes: number[] = [];
    if (v.rules.combos.pair && iids.length >= 2) sizes.push(2);
    if (v.rules.combos.threeOfAKind && iids.length >= 3) sizes.push(3);
    if (sizes.length) out.push({ cardId, iids, sizes });
  }
  return out;
}

/** Mình đang có bom đập trên avatar và có thể Gỡ Boom ngay. */
export function canDefuseNow(v: PlayerView): boolean {
  return v.phase === 'BOMB_TICKING' && v.bomb?.playerId === v.you && !!v.bomb.canDefuse;
}

export function nopeCardInHand(v: PlayerView): CardInstance | undefined {
  return v.hand.find((c) => viewDef(v, c.cardId).effectHandler === 'nope');
}

export function canNope(v: PlayerView): boolean {
  if (v.phase !== 'REACTION_WINDOW' || !v.pending || !amAlive(v)) return false;
  const top = v.pending.nopes.length ? v.pending.nopes[v.pending.nopes.length - 1].playerId : v.pending.actorId;
  return top !== v.you && !!nopeCardInHand(v);
}

/** Xác suất (0–1) lá trên cùng là Mèo Nổ theo thông tin công khai. */
export function bombRisk(v: PlayerView): number {
  if (v.drawPileCount === 0) return 0;
  if (v.knownTopBombs > 0) return 1;
  return v.bombsInPile / v.drawPileCount;
}

export function cardName(v: { definitions: CardDefinition[] }, cardId: string): string {
  return v.definitions.find((d) => d.id === cardId)?.displayName ?? cardId;
}

export { defOf };
