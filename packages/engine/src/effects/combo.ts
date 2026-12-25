import { afterTransfer } from '../bombs';
import { def, emit, findPlayer, isBlind, type Ctx } from '../context';
import { fail } from '../errors';
import { targetAtResolve, validateTarget } from './target';
import type { EffectHandler, EffectInput } from './types';
import { emitResolved } from './resolved';

function transfer(ctx: Ctx, input: EffectInput, fromId: string, iid: string, reason: string) {
  const from = findPlayer(ctx.state, fromId)!;
  const to = findPlayer(ctx.state, input.actorId)!;
  const idx = from.hand.findIndex((c) => c.iid === iid);
  const [card] = from.hand.splice(idx, 1);
  to.hand.push(card);
  emit(ctx, {
    type: 'CARD_TRANSFERRED',
    data: { fromId, toId: to.id, reason },
    private: { [fromId]: isBlind(ctx.state, fromId) ? {} : { card }, [to.id]: isBlind(ctx.state, to.id) ? {} : { card } },
  });
  afterTransfer(ctx, fromId, to.id, card);
}

/** Cặp: rút ngẫu nhiên 1 lá từ tay mục tiêu. */
export const comboPair: EffectHandler = {
  id: 'combo_pair',
  meta: { endsTurn: false, needsTarget: true, createsChoice: false },
  validate(ctx, input) {
    validateTarget(ctx, input.actorId, input.targetId, true);
  },
  resolve(ctx, input) {
    const target = targetAtResolve(ctx, input.targetId);
    const fizzled = !target || target.hand.length === 0;
    emitResolved(ctx, input, { combo: 2, fizzled, targetId: input.targetId });
    if (fizzled) return;
    const card = target.hand[ctx.rng.int(target.hand.length)];
    transfer(ctx, input, target.id, card.iid, 'pair');
  },
};

/** Bộ ba: gọi tên một loại bài; nếu mục tiêu có thì phải đưa 1 lá loại đó. */
export const comboTriple: EffectHandler = {
  id: 'combo_triple',
  meta: { endsTurn: false, needsTarget: true, createsChoice: false },
  validate(ctx, input) {
    validateTarget(ctx, input.actorId, input.targetId, true);
    if (!input.requestedCardId) fail('INVALID_COMBO', 'Bộ ba cần chọn loại bài muốn lấy');
    def(ctx, input.requestedCardId);
  },
  resolve(ctx, input) {
    const target = targetAtResolve(ctx, input.targetId);
    const card = target?.hand.find((c) => c.cardId === input.requestedCardId);
    emitResolved(ctx, input, { combo: 3, fizzled: !card, targetId: input.targetId, requestedCardId: input.requestedCardId });
    if (target && card) transfer(ctx, input, target.id, card.iid, 'triple');
  },
};
