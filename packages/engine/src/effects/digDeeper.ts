import { drawForCurrent } from '../actions/draw';
import { deadlineIn, emit } from '../context';
import type { EffectHandler } from './types';
import { emitResolved } from './resolved';

/**
 * Đào Sâu: thay cho việc rút bài — bí mật xem lá trên cùng rồi chọn: lấy lá đó, hoặc bỏ qua (để nguyên
 * trên cọc) và lấy lá kế tiếp (không được xem trước). Kết thúc một lượt như rút bài bình thường.
 */
export const digDeeper: EffectHandler = {
  id: 'dig_deeper',
  meta: { endsTurn: true, needsTarget: false, createsChoice: true },
  resolve(ctx, input) {
    const s = ctx.state;
    emitResolved(ctx, input);
    // Còn 0–1 lá: không có gì để chọn → rút bình thường
    if (s.drawPile.length < 2) {
      drawForCurrent(ctx, 'top');
      return;
    }
    s.phase = 'AWAITING_DIG';
    s.turnDeadline = null;
    s.dig = { playerId: input.actorId, deadline: deadlineIn(ctx, s.config.rules.timeouts.favorMs) };
    emit(ctx, {
      type: 'DIG_STARTED',
      data: { playerId: input.actorId, deadline: s.dig.deadline },
      private: { [input.actorId]: { card: { ...s.drawPile[0] } } },
    });
  },
};
