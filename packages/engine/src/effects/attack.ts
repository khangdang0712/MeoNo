import { def } from '../context';
import { beginTurn, passTurnsToNext } from '../turn';
import { targetAtResolve, validateTarget } from './target';
import type { EffectHandler } from './types';
import { emitResolved } from './resolved';

/**
 * Tấn Công: kết thúc mọi lượt còn lại mà không rút; người kế tiếp chơi extraTurns lượt.
 * Số lượt lấy từ params.extraTurns của lá (nếu có), nếu không thì từ luật attack.extraTurns.
 * Lá chọn người (Vả Chỉ Định, targetType 'player'): người bị chọn chịu các lượt đó thay cho người kế tiếp,
 * vòng chơi tiếp tục từ người đó.
 */
export const attack: EffectHandler = {
  id: 'attack',
  meta: { endsTurn: true, needsTarget: false, createsChoice: false },
  validate(ctx, input) {
    if (def(ctx, input.cardId).targetType === 'player') validateTarget(ctx, input.actorId, input.targetId, false);
  },
  resolve(ctx, input) {
    const s = ctx.state;
    const { stacking } = s.config.rules.attack;
    const extraTurns = def(ctx, input.cardId).params?.extraTurns ?? s.config.rules.attack.extraTurns;
    const turns = stacking && s.underAttack ? s.turnsRemaining + extraTurns : extraTurns;
    const target = def(ctx, input.cardId).targetType === 'player' ? targetAtResolve(ctx, input.targetId) : undefined;
    emitResolved(ctx, input, { turnsForNext: turns, ...(target ? { targetId: target.id } : {}) });
    if (target) beginTurn(ctx, target.id, turns, true);
    else passTurnsToNext(ctx, turns, true);
  },
};
