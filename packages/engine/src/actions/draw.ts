import { resolveBomb } from '../bombs';
import { deadlineIn, def, emit, getPlayer, holdCapacity, isBlind, isBombHolder, isExploding, type Ctx } from '../context';
import { shuffleInPlace } from '../rng';
import { eliminate, finishOneTurn, passTurnsToNext } from '../turn';
import type { CardInstance } from '../types';
import type { GameAction } from '../types';
import { requirePhase, requireTurn } from './guards';

export function drawAction(ctx: Ctx, a: Extract<GameAction, { type: 'DRAW' }>) {
  requirePhase(ctx.state, 'ACTION_WINDOW');
  requireTurn(ctx.state, a.playerId);
  drawForCurrent(ctx);
}

/**
 * Chồng rút hết. Với luật mặc định điều này không xảy ra (đủ Mèo Nổ — xem validateConfig) và bộ bài
 * KHÔNG bao giờ được xáo lại. Chỉ khi bật luật tùy chọn emptyDrawPile = 'reshuffleDiscard':
 * - Mèo Nổ đang được ôm nhờ Giữ Boom bị trả về chồng rút, và lá Giữ Boom đi kèm hết tác dụng (bị bỏ).
 * - Chồng bỏ được xáo lại, NHƯNG Mèo Nổ đã nổ, Gỡ Boom và Giữ Boom đã dùng không bao giờ quay lại.
 */
function refillIfEmpty(ctx: Ctx) {
  const s = ctx.state;
  if (s.drawPile.length > 0 || s.config.rules.emptyDrawPile !== 'reshuffleDiscard') return;
  const held: CardInstance[] = [];
  let spent = 0;
  for (const p of s.players) {
    if (p.status !== 'PLAYING') continue;
    const bombs = p.hand.filter((c) => isExploding(ctx, c));
    if (!bombs.length) continue;
    held.push(...bombs);
    p.hand = p.hand.filter((c) => !isExploding(ctx, c));
    for (let i = 0; i < bombs.length; i++) {
      const holder = p.hand.find((c) => isBombHolder(ctx, c));
      if (!holder) break;
      p.hand = p.hand.filter((c) => c !== holder);
      s.discardPile.push(holder);
      spent++;
    }
  }
  const recyclable = (c: CardInstance) => !NEVER_RECYCLED.has(def(ctx, c.cardId).category);
  const pool = s.discardPile.filter(recyclable);
  s.discardPile = s.discardPile.filter((c) => !recyclable(c));
  if (pool.length === 0 && held.length === 0) return;
  s.drawPile = shuffleInPlace([...pool, ...held], ctx.rng);
  s.knownTopBombs = 0;
  emit(ctx, { type: 'DISCARD_RESHUFFLED', data: { count: pool.length + held.length, holdersSpent: spent } });
}

/** Các loại lá không bao giờ được xáo lại từ chồng bỏ. */
const NEVER_RECYCLED = new Set(['exploding', 'imploding', 'defuse', 'passive']);

/**
 * Người hiện tại rút 1 lá — từ trên cùng (mặc định), dưới cùng (Rút Lá Đít) hoặc lá thứ hai (Đào Sâu bỏ qua lá trên).
 * Dùng cho cả thao tác rút, tự động rút khi hết giờ và hiệu ứng bài.
 * Có người Hớt Tay Trên người rút → lá về tay người hớt (bom thì người hớt dính), người rút vẫn hết lượt.
 */
export function drawForCurrent(ctx: Ctx, from: 'top' | 'bottom' | 'second' = 'top') {
  const s = ctx.state;
  const player = getPlayer(s, s.currentPlayerId);
  const fromBottom = from === 'bottom';
  refillIfEmpty(ctx);
  const idx = from === 'bottom' ? s.drawPile.length - 1 : from === 'second' && s.drawPile.length > 1 ? 1 : 0;
  const card = s.drawPile.length ? s.drawPile.splice(idx, 1)[0] : undefined;
  // Lá đã biết là bom vừa rời các lá trên cùng → bớt 1; luôn giữ số đã biết ≤ số lá còn lại
  if (card && !fromBottom && idx < (s.knownTopBombs ?? 0)) s.knownTopBombs -= 1;
  s.knownTopBombs = Math.min(s.knownTopBombs ?? 0, s.drawPile.length);
  if (!card) {
    emit(ctx, { type: 'CARD_DRAWN', data: { playerId: player.id, empty: true, fromBottom, drawPileCount: 0 } });
    finishOneTurn(ctx);
    return;
  }
  const category = def(ctx, card.cardId).category;
  // Mèo Hố Đen: không ai hớt được, Gỡ Boom / Giữ Boom không cứu được
  if (category === 'imploding') return drawImploding(ctx, player.id, card, fromBottom);

  const takerId = s.takers?.[player.id];
  const taker = takerId ? s.players.find((p) => p.id === takerId && p.status === 'PLAYING') : undefined;
  if (takerId) delete s.takers![player.id];
  const receiver = taker ?? player;
  const takenBy = taker ? { takenBy: taker.id } : {};

  if (category !== 'exploding') {
    receiver.hand.push(card);
    emit(ctx, {
      type: 'CARD_DRAWN',
      data: { playerId: player.id, fromBottom, drawPileCount: s.drawPile.length, ...takenBy },
      private: { [receiver.id]: isBlind(s, receiver.id) ? { hidden: true } : { card } },
    });
    finishOneTurn(ctx);
    return;
  }
  // Có Giữ Boom còn trống: ôm bom BÍ MẬT — người khác chỉ thấy "rút một lá"
  if (holdCapacity(ctx, receiver) > 0) {
    receiver.hand.push(card);
    emit(ctx, {
      type: 'CARD_DRAWN',
      data: { playerId: player.id, fromBottom, drawPileCount: s.drawPile.length, ...takenBy },
      private: { [receiver.id]: isBlind(s, receiver.id) ? { hidden: true } : { card, held: true } },
    });
    finishOneTurn(ctx);
    return;
  }
  // Mèo Nổ: lộ công khai, bom đập trên avatar (hoặc xử lý ngay nếu bombMs = 0)
  if (taker) {
    emit(ctx, { type: 'CARD_DRAWN', data: { playerId: player.id, fromBottom, drawPileCount: s.drawPile.length, takenBy: taker.id, bomb: true } });
    resolveBomb(ctx, taker.id, card, 'endTurn', 'received', { takenFrom: player.id });
    return;
  }
  resolveBomb(ctx, player.id, card, 'endTurn', 'drawn', { fromBottom });
}

/**
 * Mèo Hố Đen. Lần đầu (úp): lật ngửa, người rút đặt nó lại cọc ở vị trí tùy ý — CẢ BÀN thấy vị trí, hết lượt.
 * Lần hai (đã ngửa): người rút bị loại ngay, không gì cứu được.
 */
function drawImploding(ctx: Ctx, playerId: string, card: CardInstance, fromBottom: boolean) {
  const s = ctx.state;
  if (card.faceUp) {
    s.discardPile.push(card);
    emit(ctx, { type: 'PLAYER_IMPLODED', data: { playerId, card, fromBottom, drawPileCount: s.drawPile.length } });
    if (eliminate(ctx, playerId, 'exploded')) return;
    passTurnsToNext(ctx, 1, false);
    return;
  }
  card.faceUp = true;
  s.phase = 'DEFUSE_PLACEMENT';
  s.turnDeadline = null;
  s.defuse = { playerId, kitten: card, deadline: deadlineIn(ctx, s.config.rules.timeouts.defuseMs), resume: 'endTurn', kind: 'implode' };
  emit(ctx, { type: 'IMPLODING_REVEALED', data: { playerId, card, fromBottom, deadline: s.defuse.deadline, drawPileCount: s.drawPile.length } });
}
