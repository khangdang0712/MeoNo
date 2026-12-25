import { emit, type Ctx } from '../context';
import { fail } from '../errors';
import type { GameAction } from '../types';
import { drawForCurrent } from './draw';
import { requirePhase } from './guards';

export function digChoice(ctx: Ctx, a: Extract<GameAction, { type: 'DIG_CHOICE' }>) {
  const s = ctx.state;
  requirePhase(s, 'AWAITING_DIG');
  if (s.dig!.playerId !== a.playerId) fail('NOT_YOUR_TURN', 'Bạn không phải người đang Đào Sâu');
  if (a.take !== 'top' && a.take !== 'next') fail('UNKNOWN_ACTION', 'Lựa chọn không hợp lệ');
  finishDig(ctx, a.take, false);
}

/** Lấy lá đã xem (top) hoặc lá kế tiếp (next). Hết giờ → lấy lá đã xem. */
export function finishDig(ctx: Ctx, take: 'top' | 'next', auto: boolean) {
  const s = ctx.state;
  const playerId = s.dig!.playerId;
  s.dig = null;
  emit(ctx, { type: 'DIG_CHOSEN', data: { playerId, take, auto } });
  drawForCurrent(ctx, take === 'next' ? 'second' : 'top');
}
