import { getActivePlayer } from '../context';
import { fail } from '../errors';
import type { GameState, Phase } from '../types';

export function requirePhase(state: GameState, phase: Phase) {
  if (state.phase !== phase) fail('WRONG_PHASE', `Không thể làm điều này lúc này (pha hiện tại: ${state.phase})`);
}

/** Người chơi phải còn sống và đang có lượt. */
export function requireTurn(state: GameState, playerId: string) {
  const p = getActivePlayer(state, playerId);
  if (state.currentPlayerId !== playerId) fail('NOT_YOUR_TURN', 'Chưa đến lượt bạn');
  return p;
}
