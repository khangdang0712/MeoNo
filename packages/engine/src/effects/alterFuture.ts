import { deadlineIn, def, emit, nextAlivePlayerId } from '../context';
import type { EffectHandler } from './types';
import { emitResolved } from './resolved';

/**
 * Xếp Lại: bí mật xem N lá trên cùng (params.count, mặc định 3) rồi sắp xếp lại theo ý muốn.
 * Mở pha AWAITING_REORDER cho người đánh; xếp xong thì lượt vẫn tiếp tục.
 * params.share (Chia Sẻ Tương Lai): xếp xong thì người chơi kế tiếp cũng được xem thứ tự mới.
 */
export const alterFuture: EffectHandler = {
  id: 'alter_the_future',
  meta: { endsTurn: false, needsTarget: false, createsChoice: true },
  resolve(ctx, input) {
    const s = ctx.state;
    const count = Math.min(def(ctx, input.cardId).params?.count ?? 3, s.drawPile.length);
    emitResolved(ctx, input);
    if (count === 0) {
      emit(ctx, { type: 'FUTURE_ALTERED', data: { playerId: input.actorId, count: 0 } });
      return;
    }
    const top = s.drawPile.slice(0, count).map((c) => ({ ...c }));
    const t = s.config.rules.timeouts;
    s.phase = 'AWAITING_REORDER';
    s.turnDeadline = null;
    const share = def(ctx, input.cardId).params?.share ? nextAlivePlayerId(s, input.actorId) : undefined;
    s.reorder = { playerId: input.actorId, count, deadline: deadlineIn(ctx, t.reorderMs ?? t.favorMs), ...(share && share !== input.actorId ? { shareWith: share } : {}) };
    emit(ctx, {
      type: 'FUTURE_SEEN',
      data: { playerId: input.actorId, count, alter: true, deadline: s.reorder.deadline, ...(s.reorder.shareWith ? { shareWith: s.reorder.shareWith } : {}) },
      private: { [input.actorId]: { cards: top } },
    });
  },
};
