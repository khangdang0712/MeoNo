import { emit, getActivePlayer, getPlayer, holdCapacity, isExploding, takeFromHand, type Ctx } from '../context';
import { fail } from '../errors';
import { shuffleInPlace } from '../rng';
import { enterActionWindow } from '../turn';
import type { GameAction } from '../types';
import { requirePhase } from './guards';

export function giveGarbage(ctx: Ctx, a: Extract<GameAction, { type: 'GIVE_GARBAGE' }>) {
  const s = ctx.state;
  requirePhase(s, 'AWAITING_GARBAGE');
  if (!s.garbage!.waiting.includes(a.playerId)) fail('NOT_YOUR_TURN', 'Bạn không cần (hoặc đã) bỏ lá vào cọc');
  const player = getActivePlayer(s, a.playerId);
  if (!player.hand.some((c) => c.iid === a.cardIid)) fail('CARD_NOT_IN_HAND', 'Lá bài không có trên tay bạn');
  collect(ctx, player.id, a.cardIid, false);
  maybeFinishGarbage(ctx);
}

/** Hết giờ: ai chưa chọn thì bị lấy ngẫu nhiên 1 lá, rồi xáo vào cọc. */
export function autoGarbage(ctx: Ctx) {
  const s = ctx.state;
  for (const id of [...s.garbage!.waiting]) {
    const p = getPlayer(s, id);
    if (p.hand.length > 0) collect(ctx, id, p.hand[ctx.rng.int(p.hand.length)].iid, true);
  }
  s.garbage!.waiting = [];
  maybeFinishGarbage(ctx);
}

/** Lấy lá khỏi tay người chơi bỏ vào đống chờ xáo (lá úp — chỉ người bỏ biết là lá gì). */
function collect(ctx: Ctx, playerId: string, iid: string, auto: boolean) {
  const s = ctx.state;
  const g = s.garbage!;
  const p = getPlayer(s, playerId);
  const card = takeFromHand(p, iid);
  g.cards.push(card);
  g.waiting = g.waiting.filter((x) => x !== playerId);
  // Bỏ mất Giữ Boom khi đang ôm bom → quả bom thừa lặng lẽ theo vào cọc (không lộ ai đang ôm bom)
  while (holdCapacity(ctx, p) < 0) g.cards.push(takeFromHand(p, p.hand.find((x) => isExploding(ctx, x))!.iid));
  emit(ctx, { type: 'GARBAGE_GIVEN', data: { playerId, remaining: g.waiting.length, auto }, private: { [playerId]: { card } } });
}

/** Mọi người đã bỏ lá (hoặc không còn ai phải bỏ) → xáo tất cả vào cọc, lượt người đánh tiếp tục. */
export function maybeFinishGarbage(ctx: Ctx) {
  const s = ctx.state;
  const g = s.garbage;
  if (!g || g.waiting.length > 0) return;
  s.drawPile.push(...g.cards);
  shuffleInPlace(s.drawPile, ctx.rng);
  s.knownTopBombs = 0;
  emit(ctx, { type: 'GARBAGE_COLLECTED', data: { actorId: g.actorId, count: g.cards.length, drawPileCount: s.drawPile.length } });
  s.garbage = null;
  enterActionWindow(ctx);
}
