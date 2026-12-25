import { emit } from '../context';
import { finishOneTurn } from '../turn';
import type { EffectHandler } from './types';
import { emitResolved } from './resolved';

/**
 * Đổi Chiều: đảo chiều vòng chơi và kết thúc MỘT lượt mà không rút bài
 * (đang phải chơi nhiều lượt do bị Tấn Công thì chỉ bỏ được 1 lượt, như Bỏ Lượt).
 * Với 2 người chơi, hiệu ứng tương đương Bỏ Lượt.
 */
export const reverse: EffectHandler = {
  id: 'reverse',
  meta: { endsTurn: true, needsTarget: false, createsChoice: false },
  resolve(ctx, input) {
    const s = ctx.state;
    s.turnDirection = (s.turnDirection ?? 1) === 1 ? -1 : 1;
    emitResolved(ctx, input, { turnDirection: s.turnDirection });
    finishOneTurn(ctx);
  },
};
