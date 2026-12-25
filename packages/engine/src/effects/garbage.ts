import { deadlineIn, emit } from '../context';
import { alivePlayers } from '../context';
import type { EffectHandler } from './types';
import { emitResolved } from './resolved';

/**
 * Dọn Rác: mọi người còn bài trên tay (kể cả người đánh) chọn 1 lá úp xuống; tất cả được xáo vào cọc rút.
 * Ai chưa chọn kịp thì bị lấy ngẫu nhiên. Xong thì lượt của người đánh tiếp tục.
 */
export const garbageCollection: EffectHandler = {
  id: 'garbage_collection',
  meta: { endsTurn: false, needsTarget: false, createsChoice: true },
  resolve(ctx, input) {
    const s = ctx.state;
    const waiting = alivePlayers(s)
      .filter((p) => p.hand.length > 0)
      .map((p) => p.id);
    emitResolved(ctx, input, { fizzled: waiting.length === 0 });
    if (waiting.length === 0) return;
    s.phase = 'AWAITING_GARBAGE';
    s.turnDeadline = null;
    s.garbage = { actorId: input.actorId, waiting, cards: [], deadline: deadlineIn(ctx, s.config.rules.timeouts.favorMs) };
    emit(ctx, { type: 'GARBAGE_STARTED', data: { actorId: input.actorId, waiting, deadline: s.garbage.deadline } });
  },
};
