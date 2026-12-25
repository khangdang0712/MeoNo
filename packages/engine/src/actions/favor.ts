import { afterTransfer } from '../bombs';
import { emit, getPlayer, isBlind, isBombHolder, isExploding, takeFromHand, type Ctx } from '../context';
import { fail } from '../errors';
import { enterActionWindow } from '../turn';
import type { GameAction } from '../types';
import { requirePhase } from './guards';

export function giveFavor(ctx: Ctx, a: Extract<GameAction, { type: 'GIVE_FAVOR' }>) {
  const s = ctx.state;
  requirePhase(s, 'AWAITING_FAVOR');
  if (s.favor!.targetId !== a.playerId) fail('NOT_YOUR_TURN', 'Bạn không phải người được xin bài');
  transferFavor(ctx, a.cardIid, false);
}

/**
 * Tự chọn ngẫu nhiên khi hết giờ hoặc người bị xin bài rời ván.
 * safeOnly: không đưa Mèo Nổ / Giữ Boom (dùng khi rời ván, để việc rời ván không làm ai nổ).
 */
export function autoGiveFavor(ctx: Ctx, opts: { safeOnly?: boolean } = {}) {
  const target = getPlayer(ctx.state, ctx.state.favor!.targetId);
  const pool = opts.safeOnly ? target.hand.filter((c) => !isExploding(ctx, c) && !isBombHolder(ctx, c)) : target.hand;
  if (pool.length === 0) {
    enterActionWindow(ctx);
    return;
  }
  transferFavor(ctx, pool[ctx.rng.int(pool.length)].iid, true);
}

function transferFavor(ctx: Ctx, iid: string, auto: boolean) {
  const s = ctx.state;
  const { actorId, targetId } = s.favor!;
  const card = takeFromHand(getPlayer(s, targetId), iid);
  getPlayer(s, actorId).hand.push(card);
  emit(ctx, {
    type: 'CARD_TRANSFERRED',
    data: { fromId: targetId, toId: actorId, reason: 'favor', auto },
    private: { [targetId]: isBlind(s, targetId) ? {} : { card }, [actorId]: isBlind(s, actorId) ? {} : { card } },
  });
  enterActionWindow(ctx);
  afterTransfer(ctx, targetId, actorId, card);
}
