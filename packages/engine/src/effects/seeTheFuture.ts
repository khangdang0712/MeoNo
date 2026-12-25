import { def, emit } from '../context';
import type { EffectHandler } from './types';
import { emitResolved } from './resolved';

/** Tiên Tri: người đánh bí mật xem N lá trên cùng (N = params.count, mặc định 3). */
export const seeTheFuture: EffectHandler = {
  id: 'see_the_future',
  meta: { endsTurn: false, needsTarget: false, createsChoice: false },
  resolve(ctx, input) {
    const count = def(ctx, input.cardId).params?.count ?? 3;
    const top = ctx.state.drawPile.slice(0, count).map((c) => ({ ...c }));
    emitResolved(ctx, input);
    emit(ctx, {
      type: 'FUTURE_SEEN',
      data: { playerId: input.actorId, count: top.length },
      private: { [input.actorId]: { cards: top } },
    });
  },
};
