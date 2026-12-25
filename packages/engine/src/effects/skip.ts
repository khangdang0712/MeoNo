import { def } from '../context';
import { finishOneTurn, passTurnsToNext } from '../turn';
import type { EffectHandler } from './types';
import { emitResolved } from './resolved';

/**
 * Qua Lượt: kết thúc MỘT lượt mà không rút bài.
 * Lá có params.all (Qua Hết Lượt): kết thúc TẤT CẢ các lượt đang nợ (kể cả khi bị Vả nhiều cái);
 * người kế tiếp chơi 1 lượt bình thường.
 */
export const skip: EffectHandler = {
  id: 'skip',
  meta: { endsTurn: true, needsTarget: false, createsChoice: false },
  resolve(ctx, input) {
    const s = ctx.state;
    const all = !!def(ctx, input.cardId).params?.all;
    const skippedTurns = all ? s.turnsRemaining : 1;
    emitResolved(ctx, input, { skippedTurns });
    if (all) passTurnsToNext(ctx, 1, false);
    else finishOneTurn(ctx);
  },
};
