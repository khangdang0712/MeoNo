import {
  applyAction,
  createGame,
  createGameConfig,
  seededRng,
  tick,
  type ApplyResult,
  type GameAction,
  type GameEvent,
  type GameState,
  type RuleOverrides,
} from '../src';

export const T0 = 1_000_000;

/**
 * Ván test. Mặc định bombMs = 0 (bom xử lý ngay: tự Gỡ Boom nếu có) để các test luật khác ngắn gọn;
 * test cơ chế bom đập trên avatar tự truyền bombMs > 0.
 */
export function newGame(n: number, rules: RuleOverrides = {}, seed = 42) {
  const seats = Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, name: `Người ${i + 1}` }));
  const config = createGameConfig({ rules: { firstPlayer: 'firstSeat', ...rules, timeouts: { bombMs: 0, ...(rules.timeouts ?? {}) } } });
  return createGame(config, seats, { gameId: 'g1', rng: seededRng(seed), now: T0 });
}

let counter = 0;
const mk = (cardId: string) => ({ iid: `x${++counter}`, cardId });

/**
 * Dựng tình huống cụ thể: thay toàn bộ bài trên tay / chồng rút / chồng bỏ.
 * draw[0] là lá trên cùng.
 */
export function rig(
  state: GameState,
  opts: { hands?: Record<string, string[]>; draw?: string[]; discard?: string[]; current?: string },
): GameState {
  const s = structuredClone(state);
  if (opts.hands) for (const p of s.players) p.hand = (opts.hands[p.id] ?? []).map(mk);
  if (opts.draw) s.drawPile = opts.draw.map(mk);
  s.discardPile = (opts.discard ?? []).map(mk);
  s.removedFromGame = [];
  if (opts.current) s.currentPlayerId = opts.current;
  return s;
}

export function act(state: GameState, action: GameAction, now = T0 + 100, seed = 7): ApplyResult {
  return applyAction(state, action, { rng: seededRng(seed), now });
}

/** Chạy tick ở thời điểm now (mặc định rất xa để mọi deadline hết hạn). */
export function advance(state: GameState, now = T0 + 10_000_000, seed = 7): ApplyResult {
  return tick(state, { rng: seededRng(seed), now }) ?? { state, events: [] };
}

export const hand = (s: GameState, pid: string) => s.players.find((p) => p.id === pid)!.hand;
export const handIds = (s: GameState, pid: string) => hand(s, pid).map((c) => c.cardId);
export const iidOf = (s: GameState, pid: string, cardId: string) => {
  const c = hand(s, pid).find((x) => x.cardId === cardId);
  if (!c) throw new Error(`${pid} has no ${cardId}`);
  return c.iid;
};
export const types = (events: GameEvent[]) => events.map((e) => e.type);
export const ev = (events: GameEvent[], type: GameEvent['type']) => events.find((e) => e.type === type);

/** Tổng số lá trong ván (tay + rút + bỏ + loại khỏi ván + Mèo Nổ đang chờ đặt lại / đang đập trên avatar). */
export function allCards(s: GameState) {
  return [
    ...s.players.flatMap((p) => p.hand),
    ...s.drawPile,
    ...s.discardPile,
    ...s.removedFromGame,
    ...(s.defuse ? [s.defuse.kitten] : []),
    ...(s.bomb ? [s.bomb.kitten] : []),
    ...(s.garbage ? s.garbage.cards : []),
  ];
}
