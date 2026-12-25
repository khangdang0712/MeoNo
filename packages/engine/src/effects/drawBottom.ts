import { drawForCurrent } from '../actions/draw';
import { emit } from '../context';
import type { EffectHandler } from './types';
import { emitResolved } from './resolved';

/**
 * Rút Lá Đít: kết thúc lượt bằng cách rút lá DƯỚI CÙNG của chồng rút thay vì lá trên cùng.
 * Mọi luật rút bài vẫn áp dụng (rút phải Mèo Nổ thì phải Gỡ Boom hoặc bị loại).
 */
export const drawBottom: EffectHandler = {
  id: 'draw_bottom',
  meta: { endsTurn: true, needsTarget: false, createsChoice: false },
  resolve(ctx, input) {
    emitResolved(ctx, input);
    drawForCurrent(ctx, 'bottom');
  },
};
