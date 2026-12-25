import { deckFactor, explodingCountFor, holderCountIn, implodingCountIn, isCardEnabled, scaledCount } from './config';
import { effectHandlers } from './effects';
import type { GameConfig } from './types';

/** Handler không nằm trong registry hiệu ứng: không đánh được, hoặc xử lý riêng (Chặn, Giữ Boom, Mèo Thần, Thấu Thị). */
export const SPECIAL_HANDLERS = new Set(['none', 'nope', 'hold_bomb', 'wild', 'clairvoyance']);
/** Handler đặc biệt nhưng vẫn đánh ra được (engine xử lý riêng trong playCard). */
const PLAYABLE_SPECIAL = new Set(['wild', 'clairvoyance']);

/**
 * Kiểm tra cấu hình. Trả về danh sách lỗi (rỗng = hợp lệ).
 * Nếu truyền playerCount thì kiểm tra cả việc đủ bài để chia cho số người đó;
 * nếu không, kiểm tra với maxPlayers.
 */
export function validateConfig(config: GameConfig, playerCount?: number): string[] {
  const errors: string[] = [];
  const { rules, deck, definitions } = config;
  const ids = new Set<string>();
  for (const d of definitions) {
    if (ids.has(d.id)) errors.push(`Trùng id lá bài: ${d.id}`);
    ids.add(d.id);
    if (!SPECIAL_HANDLERS.has(d.effectHandler) && !effectHandlers[d.effectHandler])
      errors.push(`Lá ${d.id} dùng handler không tồn tại: ${d.effectHandler}`);
    if (d.playableDuringOwnTurn && SPECIAL_HANDLERS.has(d.effectHandler) && !PLAYABLE_SPECIAL.has(d.effectHandler))
      errors.push(`Lá ${d.id} được phép đánh nhưng không có handler`);
  }
  for (const e of deck.cards) {
    if (!ids.has(e.cardId)) errors.push(`Bộ bài tham chiếu lá không tồn tại: ${e.cardId}`);
    if (!Number.isInteger(e.count) || e.count < 0) errors.push(`Số lượng không hợp lệ cho ${e.cardId}`);
  }
  if (rules.minPlayers < 2) errors.push('minPlayers phải ≥ 2');
  if (rules.maxPlayers < rules.minPlayers) errors.push('maxPlayers phải ≥ minPlayers');
  if (rules.handSize < 0) errors.push('handSize phải ≥ 0');
  if (rules.attack.extraTurns < 1) errors.push('attack.extraTurns phải ≥ 1');
  if (errors.length) return errors;

  if (playerCount !== undefined && (playerCount < rules.minPlayers || playerCount > rules.maxPlayers))
    errors.push(`Số người chơi ${playerCount} ngoài khoảng ${rules.minPlayers}–${rules.maxPlayers}`);
  // Không chỉ định số người → kiểm tra mọi số người hợp lệ (bộ bài co theo số người)
  const counts = playerCount !== undefined ? [playerCount] : Array.from({ length: rules.maxPlayers - rules.minPlayers + 1 }, (_, i) => rules.minPlayers + i);
  const holders = holderCountIn(config);
  for (const n of counts) {
    const factor = deckFactor(rules, n);
    let exploding = 0;
    let defuse = 0;
    let others = 0;
    for (const e of deck.cards) {
      const d = definitions.find((x) => x.id === e.cardId)!;
      if (!isCardEnabled(config, d)) continue;
      if (d.category === 'exploding') exploding += e.count;
      else if (d.category === 'imploding') continue;
      else if (d.category === 'defuse') defuse += e.count;
      else others += scaledCount(e.count, factor, d.category === 'passive');
    }
    const needExploding = explodingCountFor(rules, n, holders);
    if (needExploding < 1) errors.push('Cần ít nhất 1 lá Mèo Nổ trong ván');
    // Mèo Hố Đen thay chỗ tối đa (tổng − 1) quả Mèo Nổ
    const needKittens = needExploding - Math.min(implodingCountIn(config), Math.max(0, needExploding - 1));
    if (exploding < needKittens) errors.push(`Cần ${needKittens} Mèo Nổ cho ${n} người nhưng bộ bài chỉ có ${exploding}`);
    // Đảm bảo ván luôn kết thúc mà không cần xáo lại bộ bài: cọc phải luôn còn ≥ (số người còn sống − 1) bom
    // dù tất cả lá Giữ Boom đều đang ôm bom.
    const minToFinish = n - 1 + holders;
    if (rules.emptyDrawPile !== 'reshuffleDiscard' && needExploding < minToFinish)
      errors.push(`Cần ít nhất ${minToFinish} Mèo Nổ (số người − 1 + ${holders} lá Giữ Boom) để ván chắc chắn kết thúc trước khi hết cọc bài, cấu hình hiện cho ${needExploding}`);
    if (defuse < rules.defusePerPlayer * n) errors.push(`Cần ${rules.defusePerPlayer * n} Gỡ Boom để chia cho ${n} người nhưng chỉ có ${defuse}`);
    if (others < rules.handSize * n) errors.push(`Cần ${rules.handSize * n} lá thường để chia cho ${n} người nhưng bộ bài (sau khi co) chỉ có ${others}`);
  }
  return [...new Set(errors)];
}

