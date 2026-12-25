import { emit } from '../context';
import type { EffectHandler } from './types';
import { emitResolved } from './resolved';

/** Đảo Đầu Đuôi: đổi chỗ lá trên cùng và lá dưới cùng của cọc rút (không ai được xem). */
export const swapTopBottom: EffectHandler = {
  id: 'swap_top_bottom',
  meta: { endsTurn: false, needsTarget: false, createsChoice: false },
  resolve(ctx, input) {
    const s = ctx.state;
    const n = s.drawPile.length;
    emitResolved(ctx, input, { fizzled: n < 2 });
    if (n < 2) return;
    [s.drawPile[0], s.drawPile[n - 1]] = [s.drawPile[n - 1], s.drawPile[0]];
    // Lá trên cùng đã đổi → không còn biết chắc chuỗi bom trên cùng (trừ khi cả cọc đều là bom đã biết)
    if ((s.knownTopBombs ?? 0) < n) s.knownTopBombs = 0;
    emit(ctx, { type: 'TOP_BOTTOM_SWAPPED', data: { playerId: input.actorId, drawPileCount: n } });
  },
};
