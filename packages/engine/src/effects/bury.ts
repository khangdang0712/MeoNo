import { deadlineIn, emit } from '../context';
import { finishOneTurn } from '../turn';
import type { EffectHandler } from './types';
import { emitResolved } from './resolved';

/**
 * Chôn Bài: thay cho việc rút bài — lấy lá trên cùng, bí mật xem rồi nhét lại vào cọc ở vị trí tùy ý.
 * Kết thúc một lượt. Lá đó dù là Mèo Nổ cũng không nổ (chỉ được chôn đi chỗ khác).
 */
export const bury: EffectHandler = {
  id: 'bury',
  meta: { endsTurn: true, needsTarget: false, createsChoice: true },
  resolve(ctx, input) {
    const s = ctx.state;
    const card = s.drawPile.shift();
    emitResolved(ctx, input, { fizzled: !card });
    if (!card) {
      finishOneTurn(ctx);
      return;
    }
    if ((s.knownTopBombs ?? 0) > 0) s.knownTopBombs -= 1;
    s.phase = 'DEFUSE_PLACEMENT';
    s.turnDeadline = null;
    s.defuse = { playerId: input.actorId, kitten: card, deadline: deadlineIn(ctx, s.config.rules.timeouts.defuseMs), resume: 'endTurn', kind: 'bury' };
    emit(ctx, {
      type: 'BURY_STARTED',
      data: { playerId: input.actorId, deadline: s.defuse.deadline, drawPileCount: s.drawPile.length, ...(card.faceUp ? { card } : {}) },
      private: { [input.actorId]: { card } },
    });
  },
};
