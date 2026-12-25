import cardsJson from '../config/cards.json';
import deckJson from '../config/deck.classic.json';
import rulesJson from '../config/rules.default.json';
import { RuleError } from './errors';
import type { CardDefinition, DeckConfig, GameConfig, RuleOverrides, RuleSet } from './types';

export const DEFAULT_DEFINITIONS: CardDefinition[] = (cardsJson as { definitions: CardDefinition[] })
  .definitions;
export const DEFAULT_DECK: DeckConfig = { id: deckJson.id, name: deckJson.name, cards: deckJson.cards };
const { _note: _ignored, ...rulesOnly } = rulesJson as RuleSet & { _note?: string };
export const DEFAULT_RULES: RuleSet = rulesOnly as RuleSet;

export function mergeRules(base: RuleSet, o: RuleOverrides = {}): RuleSet {
  return {
    ...base,
    ...o,
    nope: { ...base.nope, ...o.nope },
    attack: { ...base.attack, ...o.attack },
    combos: { ...base.combos, ...o.combos },
    timeouts: { ...base.timeouts, ...o.timeouts },
    explodingCount: o.explodingCount ?? base.explodingCount,
  } as RuleSet;
}

export function createGameConfig(
  overrides: { rules?: RuleOverrides; deck?: DeckConfig; definitions?: CardDefinition[] } = {},
): GameConfig {
  return {
    definitions: overrides.definitions ?? DEFAULT_DEFINITIONS,
    deck: overrides.deck ?? DEFAULT_DECK,
    rules: mergeRules(DEFAULT_RULES, overrides.rules),
  };
}

export function defOf(config: GameConfig, cardId: string): CardDefinition {
  const d = config.definitions.find((x) => x.id === cardId);
  if (!d) throw new RuleError('INVALID_CONFIG', `Không có định nghĩa lá bài "${cardId}"`);
  return d;
}

/**
 * Số Mèo Nổ đưa vào ván: (số người − 1) + 1 cho mỗi lá Giữ Boom (nếu bật) + số bom thêm.
 * holders = số lá Giữ Boom có trong ván.
 */
export function explodingCountFor(rules: RuleSet, playerCount: number, holders = 0): number {
  const base = rules.explodingCount.mode === 'playersMinus' ? Math.max(0, playerCount - rules.explodingCount.value) : rules.explodingCount.value;
  return base + (rules.extraBombPerHolder === false ? 0 : holders) + Math.max(0, rules.extraBombs ?? 0);
}

/** Tỉ lệ bộ bài dùng cho số người chơi này (1 = cả bộ). */
export function deckFactor(rules: RuleSet, playerCount: number): number {
  if ((rules.deckScaling ?? 'byPlayers') === 'none') return 1;
  return Math.min(1, (playerCount + 1) / (rules.maxPlayers + 1));
}

/** Số lá giữ lại của một loại lá thường khi co bộ bài (lá bị động như Giữ Boom luôn giữ nguyên). */
export function scaledCount(count: number, factor: number, keepAll: boolean): number {
  if (keepAll || factor >= 1 || count === 0) return count;
  return Math.max(1, Math.round(count * factor));
}

/** Số lá Giữ Boom (lá bị động 'hold_bomb') thực sự vào ván theo bộ bài. */
export function holderCountIn(config: GameConfig): number {
  let n = 0;
  for (const e of config.deck.cards) {
    const d = config.definitions.find((x) => x.id === e.cardId);
    if (d && d.effectHandler === 'hold_bomb' && isCardEnabled(config, d)) n += e.count;
  }
  return n;
}

/** Lá nào thực sự vào ván (ví dụ tắt Chặn thì loại lá Chặn khỏi bộ bài; tắt combo thì bỏ lá mèo thường). */
export function isCardEnabled(config: GameConfig, def: CardDefinition): boolean {
  if (def.effectHandler === 'nope' && !config.rules.nope.enabled) return false;
  if (def.category === 'cat' && !config.rules.combos.pair && !config.rules.combos.threeOfAKind) return false;
  return true;
}

/**
 * Số Mèo Hố Đen trong ván. Mỗi lá thay chỗ cho 1 Mèo Nổ (nó cũng chắc chắn loại 1 người), nên tổng số
 * lá "chết người" vẫn = explodingCountFor(...) và ván vẫn chắc chắn kết thúc.
 */
export function implodingCountIn(config: GameConfig): number {
  let n = 0;
  for (const e of config.deck.cards) {
    const d = config.definitions.find((x) => x.id === e.cardId);
    if (d && d.category === 'imploding' && isCardEnabled(config, d)) n += e.count;
  }
  return n;
}
