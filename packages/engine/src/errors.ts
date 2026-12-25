export type RuleErrorCode =
  | 'GAME_OVER'
  | 'STALE_VERSION'
  | 'NOT_A_PLAYER'
  | 'PLAYER_NOT_ACTIVE'
  | 'NOT_YOUR_TURN'
  | 'WRONG_PHASE'
  | 'CARD_NOT_IN_HAND'
  | 'CARD_NOT_PLAYABLE'
  | 'INVALID_TARGET'
  | 'INVALID_COMBO'
  | 'COMBO_DISABLED'
  | 'NOPE_DISABLED'
  | 'NOTHING_TO_NOPE'
  | 'CANNOT_NOPE_SELF'
  | 'INVALID_POSITION'
  | 'INVALID_ORDER'
  | 'UNKNOWN_ACTION'
  | 'INVALID_CONFIG';

export class RuleError extends Error {
  constructor(
    public readonly code: RuleErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'RuleError';
  }
}

export function fail(code: RuleErrorCode, message: string): never {
  throw new RuleError(code, message);
}
