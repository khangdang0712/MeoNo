import { deadlineIn, emit } from '../context';
import { targetAtResolve, validateTarget } from './target';
import type { EffectHandler } from './types';
import { emitResolved } from './resolved';

/** Xin Bài: mục tiêu tự chọn một lá đưa cho người đánh (pha AWAITING_FAVOR). */
export const favor: EffectHandler = {
  id: 'favor',
  meta: { endsTurn: false, needsTarget: true, createsChoice: true },
  validate(ctx, input) {
    validateTarget(ctx, input.actorId, input.targetId, true);
  },
  resolve(ctx, input) {
    const s = ctx.state;
    const target = targetAtResolve(ctx, input.targetId);
    if (!target || target.hand.length === 0) {
      emitResolved(ctx, input, { fizzled: true, targetId: input.targetId });
      return;
    }
    emitResolved(ctx, input, { targetId: target.id });
    s.phase = 'AWAITING_FAVOR';
    s.turnDeadline = null;
    s.favor = { actorId: input.actorId, targetId: target.id, deadline: deadlineIn(ctx, s.config.rules.timeouts.favorMs) };
    emit(ctx, { type: 'FAVOR_REQUESTED', data: { actorId: input.actorId, targetId: target.id, deadline: s.favor.deadline } });
  },
};
