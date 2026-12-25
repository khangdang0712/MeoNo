import { findPlayer, type Ctx } from '../context';
import { fail } from '../errors';

/** Mục tiêu phải là người khác, còn sống, và (tùy chọn) đang có bài trên tay. */
export function validateTarget(ctx: Ctx, actorId: string, targetId: string | undefined, requireCards: boolean) {
  if (!targetId) fail('INVALID_TARGET', 'Cần chọn một người chơi làm mục tiêu');
  if (targetId === actorId) fail('INVALID_TARGET', 'Không thể chọn chính mình');
  const t = findPlayer(ctx.state, targetId);
  if (!t || t.status !== 'PLAYING') fail('INVALID_TARGET', 'Mục tiêu không còn trong ván');
  if (requireCards && t.hand.length === 0) fail('INVALID_TARGET', 'Mục tiêu không còn lá bài nào');
  return t;
}

/** Mục tiêu tại thời điểm giải quyết: có thể đã rời ván trong lúc chờ Chặn. */
export function targetAtResolve(ctx: Ctx, targetId: string | undefined) {
  const t = targetId ? findPlayer(ctx.state, targetId) : undefined;
  return t && t.status === 'PLAYING' ? t : undefined;
}
