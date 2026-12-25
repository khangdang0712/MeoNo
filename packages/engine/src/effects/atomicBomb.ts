import { def, emit, isExploding } from '../context';
import { shuffleInPlace } from '../rng';
import { finishOneTurn } from '../turn';
import type { EffectHandler } from './types';
import { emitResolved } from './resolved';

/**
 * Boom Nguyên Tử: rút hết Mèo Nổ khỏi chồng rút, xáo phần còn lại, rồi đặt TẤT CẢ Mèo Nổ lên trên cùng.
 * Sau đó kết thúc 1 lượt mà không rút (đặt params.endsTurn = 0 trên lá để tắt).
 * Cả bàn đều biết N lá trên cùng là bom (knownTopBombs).
 */
export const atomicBomb: EffectHandler = {
  id: 'atomic_bomb',
  meta: { endsTurn: true, needsTarget: false, createsChoice: false },
  resolve(ctx, input) {
    const s = ctx.state;
    const bombs = s.drawPile.filter((c) => isExploding(ctx, c));
    const rest = shuffleInPlace(
      s.drawPile.filter((c) => !isExploding(ctx, c)),
      ctx.rng,
    );
    s.drawPile = [...bombs, ...rest];
    s.knownTopBombs = bombs.length;
    emitResolved(ctx, input);
    emit(ctx, { type: 'BOMBS_ON_TOP', data: { actorId: input.actorId, count: bombs.length, drawPileCount: s.drawPile.length } });
    if (def(ctx, input.cardId).params?.endsTurn !== 0) finishOneTurn(ctx);
  },
};
