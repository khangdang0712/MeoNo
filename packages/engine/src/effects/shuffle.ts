import { emit } from '../context';
import { shuffleInPlace } from '../rng';
import type { EffectHandler } from './types';
import { emitResolved } from './resolved';

/** Xáo Bài: xáo ngẫu nhiên chồng rút (phía server). */
export const shuffle: EffectHandler = {
  id: 'shuffle',
  meta: { endsTurn: false, needsTarget: false, createsChoice: false },
  resolve(ctx, input) {
    shuffleInPlace(ctx.state.drawPile, ctx.rng);
    ctx.state.knownTopBombs = 0;
    emitResolved(ctx, input);
    emit(ctx, { type: 'DECK_SHUFFLED', data: { actorId: input.actorId } });
  },
};
