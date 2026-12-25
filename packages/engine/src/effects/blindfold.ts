import { emit } from '../context';
import { targetAtResolve, validateTarget } from './target';
import type { EffectHandler } from './types';
import { emitResolved } from './resolved';

/**
 * Che Mắt: bài trên tay mục tiêu bị úp với chính họ (giữ nguyên thứ tự) tới hết lượt kế tiếp của họ.
 * Họ vẫn đánh / đưa bài được nhưng phải chọn "mò".
 */
export const blindfold: EffectHandler = {
  id: 'blindfold',
  meta: { endsTurn: false, needsTarget: true, createsChoice: false },
  validate(ctx, input) {
    validateTarget(ctx, input.actorId, input.targetId, false);
  },
  resolve(ctx, input) {
    const s = ctx.state;
    const target = targetAtResolve(ctx, input.targetId);
    emitResolved(ctx, input, { targetId: input.targetId, fizzled: !target });
    if (!target) return;
    s.blinded = [...new Set([...(s.blinded ?? []), target.id])];
    emit(ctx, { type: 'PLAYER_BLINDED', data: { actorId: input.actorId, targetId: target.id } });
  },
};
