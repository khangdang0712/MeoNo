import { emit } from '../context';
import { targetAtResolve, validateTarget } from './target';
import type { EffectHandler } from './types';
import { emitResolved } from './resolved';

/**
 * Tráo Tay: đổi TOÀN BỘ bài trên tay với một người chơi (bom đang ôm cùng lá Giữ Boom cũng đổi theo,
 * nên không ai bị dư bom). Người khác chỉ biết số lá mỗi bên.
 */
export const swapHands: EffectHandler = {
  id: 'swap_hands',
  meta: { endsTurn: false, needsTarget: true, createsChoice: false },
  validate(ctx, input) {
    validateTarget(ctx, input.actorId, input.targetId, false);
  },
  resolve(ctx, input) {
    const s = ctx.state;
    const target = targetAtResolve(ctx, input.targetId);
    const actor = s.players.find((p) => p.id === input.actorId)!;
    emitResolved(ctx, input, { targetId: input.targetId, fizzled: !target });
    if (!target) return;
    [actor.hand, target.hand] = [target.hand, actor.hand];
    emit(ctx, { type: 'HANDS_SWAPPED', data: { actorId: actor.id, targetId: target.id, actorCount: actor.hand.length, targetCount: target.hand.length } });
  },
};
