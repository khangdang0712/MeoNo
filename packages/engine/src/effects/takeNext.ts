import { emit } from '../context';
import { fail } from '../errors';
import { targetAtResolve, validateTarget } from './target';
import type { EffectHandler } from './types';
import { emitResolved } from './resolved';

/**
 * Hớt Tay Trên: đặt dấu lên một người — lá KẾ TIẾP người đó rút (kể cả Mèo Nổ!) sẽ về tay người đánh.
 * Dấu công khai, giữ tới khi người đó rút bài. Mỗi người chỉ bị một dấu cùng lúc.
 */
export const takeNext: EffectHandler = {
  id: 'take_next_draw',
  meta: { endsTurn: false, needsTarget: true, createsChoice: false },
  validate(ctx, input) {
    validateTarget(ctx, input.actorId, input.targetId, false);
    if (ctx.state.takers?.[input.targetId!]) fail('INVALID_TARGET', 'Người này đã bị Hớt Tay Trên rồi');
  },
  resolve(ctx, input) {
    const s = ctx.state;
    const target = targetAtResolve(ctx, input.targetId);
    const fizzled = !target || !!s.takers?.[target.id];
    emitResolved(ctx, input, { targetId: input.targetId, fizzled });
    if (fizzled) return;
    s.takers = { ...(s.takers ?? {}), [target.id]: input.actorId };
    emit(ctx, { type: 'TAKER_SET', data: { actorId: input.actorId, targetId: target.id } });
  },
};
