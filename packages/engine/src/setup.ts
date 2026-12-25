import { deckFactor, defOf, explodingCountFor, holderCountIn, implodingCountIn, isCardEnabled, scaledCount } from './config';
import { emit, type Ctx } from './context';
import { RuleError } from './errors';
import { shuffleInPlace } from './rng';
import { beginTurn } from './turn';
import type { ApplyResult, CardInstance, GameConfig, GameState, Rng } from './types';
import { validateConfig } from './validate';

export interface SeatInput {
  id: string;
  name: string;
}

/**
 * Khởi tạo ván theo bộ luật nền (mục 4.3 tài liệu):
 * 1. tạo bộ bài từ cấu hình → 2. tách Mèo Nổ & Gỡ Bom → 3. chia mỗi người defusePerPlayer Gỡ Bom
 * → 4. xáo phần còn lại → 5. chia handSize lá → 6. thêm (số người − 1 + số lá Giữ Boom + bom thêm) Mèo Nổ
 * → 7. thêm Gỡ Bom còn lại theo cấu hình → 8. xáo chồng rút → 9. chọn người đi đầu.
 */
export function createGame(
  config: GameConfig,
  seats: SeatInput[],
  opts: { gameId: string; rng: Rng; now: number },
): ApplyResult {
  const errors = validateConfig(config, seats.length);
  if (new Set(seats.map((s) => s.id)).size !== seats.length) errors.push('Trùng id người chơi');
  if (errors.length) throw new RuleError('INVALID_CONFIG', errors.join('; '));
  const { rules } = config;
  const { rng } = opts;

  // 1. Bộ bài
  let n = 0;
  const all: CardInstance[] = [];
  for (const entry of config.deck.cards) {
    const d = defOf(config, entry.cardId);
    if (!isCardEnabled(config, d)) continue;
    for (let i = 0; i < entry.count; i++) all.push({ iid: `c${++n}`, cardId: d.id });
  }
  // 2. Tách
  const cat = (c: CardInstance) => defOf(config, c.cardId).category;
  const exploding = all.filter((c) => cat(c) === 'exploding');
  const imploding = all.filter((c) => cat(c) === 'imploding');
  const defuses = shuffleInPlace(all.filter((c) => cat(c) === 'defuse'), rng);
  // 2b. Co bộ bài theo số người: mỗi loại lá thường giữ theo tỉ lệ (ít nhất 1 lá), phần thừa để ngoài ván
  const factor = deckFactor(rules, seats.length);
  const rest: CardInstance[] = [];
  const unused: CardInstance[] = [];
  const byType = new Map<string, CardInstance[]>();
  for (const c of all) if (cat(c) !== 'exploding' && cat(c) !== 'imploding' && cat(c) !== 'defuse') byType.set(c.cardId, [...(byType.get(c.cardId) ?? []), c]);
  for (const [cardId, cards] of byType) {
    const keep = scaledCount(cards.length, factor, defOf(config, cardId).category === 'passive');
    rest.push(...cards.slice(0, keep));
    unused.push(...cards.slice(keep));
  }

  const players = seats.map((s) => ({ id: s.id, name: s.name, status: 'PLAYING' as const, hand: [] as CardInstance[] }));
  // 3. Gỡ Bom
  for (const p of players) p.hand.push(...defuses.splice(0, rules.defusePerPlayer));
  // 4-5. Xáo và chia
  shuffleInPlace(rest, rng);
  for (const p of players) p.hand.push(...rest.splice(0, rules.handSize));
  // 6. Mèo Nổ
  // Mèo Hố Đen thay chỗ cho Mèo Nổ: tổng số lá chết người vẫn = (số người − 1 + Giữ Boom + bom thêm)
  const lethal = explodingCountFor(rules, seats.length, holderCountIn(config));
  const implodingIn = imploding.splice(0, Math.min(implodingCountIn(config), Math.max(0, lethal - 1)));
  const kittenCount = lethal - implodingIn.length;
  const drawPile = [...rest, ...exploding.splice(0, kittenCount), ...implodingIn];
  // 7. Gỡ Bom thêm vào chồng rút: số lá do chủ phòng chọn (mặc định 0 → cả ván chỉ có mỗi người 1 lá);
  //    'all' = toàn bộ phần còn lại, co theo số người
  const extra =
    rules.extraDefusesInDrawPile === 'all'
      ? factor < 1 && defuses.length > 0
        ? Math.max(1, Math.round(defuses.length * factor))
        : defuses.length
      : Math.min(defuses.length, rules.extraDefusesInDrawPile);
  drawPile.push(...defuses.splice(0, extra));
  // 8. Xáo chồng rút
  shuffleInPlace(drawPile, rng);

  const state: GameState = {
    gameId: opts.gameId,
    version: 0,
    turnNumber: 0,
    status: 'PLAYING',
    phase: 'ACTION_WINDOW',
    players,
    currentPlayerId: players[0].id,
    turnDirection: 1,
    turnsRemaining: 1,
    underAttack: false,
    drawPile,
    knownTopBombs: 0,
    discardPile: [],
    // Lá không dùng trong ván này (Mèo Nổ / Gỡ Bom thừa, lá thường bị bớt khi ít người)
    removedFromGame: [...exploding, ...imploding, ...defuses, ...unused],
    pending: null,
    favor: null,
    defuse: null,
    bomb: null,
    reorder: null,
    turnDeadline: null,
    winnerId: null,
    eliminationOrder: [],
    actionCounter: 0,
    config,
  };
  const ctx: Ctx = { state, rng, now: opts.now, events: [] };
  // 9. Người đi đầu
  const first = rules.firstPlayer === 'random' ? players[rng.int(players.length)].id : players[0].id;
  emit(ctx, {
    type: 'GAME_STARTED',
    data: {
      gameId: state.gameId,
      playerIds: players.map((p) => p.id),
      firstPlayerId: first,
      drawPileCount: drawPile.length,
      explodingInPile: kittenCount,
      cardsInGame: drawPile.length + players.reduce((a, p) => a + p.hand.length, 0),
    },
  });
  beginTurn(ctx, first, 1, false);
  state.version = 1;
  return { state, events: ctx.events };
}
