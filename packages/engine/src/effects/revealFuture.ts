import { def, emit } from '../context';
import type { EffectHandler } from './types';
import { emitResolved } from './resolved';

/** Lộ Thiên Cơ: lật N lá trên cùng (params.count, mặc định 3) cho CẢ BÀN cùng xem. */
export const revealFuture: EffectHandler = {
  id: 'reveal_future',
  meta: { endsTurn: false, needsTarget: false, createsChoice: false },
  resolve(ctx, input) {
    const count = def(ctx, input.cardId).params?.count ?? 3;
    const top = ctx.state.drawPile.slice(0, count).map((c) => ({ ...c }));
    emitResolved(ctx, input);
    emit(ctx, { type: 'FUTURE_SEEN', data: { playerId: input.actorId, count: top.length, reveal: true, cards: top } });
  },
};
