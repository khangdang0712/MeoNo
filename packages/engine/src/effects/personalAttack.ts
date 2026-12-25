import { def, emit } from '../context';
import type { EffectHandler } from './types';
import { emitResolved } from './resolved';

/** Tự Vả: tự chơi thêm (params.turns − 1) lượt liên tiếp ngay sau lượt này — tổng cộng params.turns lượt (mặc định 3). */
export const personalAttack: EffectHandler = {
  id: 'personal_attack',
  meta: { endsTurn: false, needsTarget: false, createsChoice: false },
  resolve(ctx, input) {
    const s = ctx.state;
    const added = Math.max(1, (def(ctx, input.cardId).params?.turns ?? 3) - 1);
    s.turnsRemaining += added;
    emitResolved(ctx, input);
    emit(ctx, { type: 'TURNS_ADDED', data: { playerId: input.actorId, added, turnsRemaining: s.turnsRemaining } });
  },
};
