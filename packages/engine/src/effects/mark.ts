import { emit } from '../context';
import { targetAtResolve, validateTarget } from './target';
import type { EffectHandler } from './types';
import { emitResolved } from './resolved';

/**
 * Đánh Dấu: một lá ngẫu nhiên (chưa bị đánh dấu) trên tay mục tiêu bị lật ngửa cho CẢ BÀN thấy,
 * tới khi lá đó rời khỏi tay người này (đánh ra, bị cướp, bỏ vào cọc…).
 */
export const mark: EffectHandler = {
  id: 'mark',
  meta: { endsTurn: false, needsTarget: true, createsChoice: false },
  validate(ctx, input) {
    validateTarget(ctx, input.actorId, input.targetId, true);
  },
  resolve(ctx, input) {
    const s = ctx.state;
    const target = targetAtResolve(ctx, input.targetId);
    const marked = new Set((s.marks ?? []).filter((m) => m.playerId === target?.id).map((m) => m.iid));
    const pool = target ? target.hand.filter((c) => !marked.has(c.iid)) : [];
    emitResolved(ctx, input, { targetId: input.targetId, fizzled: pool.length === 0 });
    if (!target || pool.length === 0) return;
    const card = pool[ctx.rng.int(pool.length)];
    s.marks = [...(s.marks ?? []), { iid: card.iid, playerId: target.id }];
    emit(ctx, { type: 'CARD_MARKED', data: { actorId: input.actorId, targetId: target.id, card: { ...card } } });
  },
};
