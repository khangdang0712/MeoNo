import { emit, type Ctx } from '../context';
import type { EffectInput } from './types';

/**
 * Báo hành động đã có hiệu lực (không bị Chặn) — mọi hiệu ứng dùng chung.
 * `extra`: dữ liệu riêng của từng lá (targetId, fizzled, skippedTurns…).
 */
export function emitResolved(ctx: Ctx, input: EffectInput, extra: Record<string, unknown> = {}) {
  emit(ctx, { type: 'ACTION_RESOLVED', data: { actorId: input.actorId, cardId: input.cardId, canceled: false, ...extra } });
}
