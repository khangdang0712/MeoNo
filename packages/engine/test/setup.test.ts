import { describe, expect, it } from 'vitest';
import {
  createGame,
  createGameConfig,
  DEFAULT_DECK,
  getPlayerView,
  RuleError,
  seededRng,
  validateConfig,
} from '../src';
import { allCards, newGame, T0 } from './helpers';

const count = (cards: { cardId: string }[], id: string) => cards.filter((c) => c.cardId === id).length;

describe('khởi tạo ván', () => {
  it.each([2, 3, 4, 5])('%i người: mỗi người 1 Gỡ Boom + 4 lá, Mèo Nổ = số người − 1 + số lá Giữ Boom', (n) => {
    const { state, events } = newGame(n);
    expect(state.players).toHaveLength(n);
    for (const p of state.players) {
      expect(p.hand).toHaveLength(5);
      expect(count(p.hand, 'defuse')).toBeGreaterThanOrEqual(1);
      expect(count(p.hand, 'exploding_kitten')).toBe(0);
    }
    const holders = count(allCards(state), 'hold_bomb');
    expect(holders).toBe(1); // mỗi ván đúng 1 lá Giữ Boom
    // Mèo Hố Đen thay chỗ 1 Mèo Nổ: tổng số lá chết người vẫn = số người − 1 + Giữ Boom
    expect(count(state.drawPile, 'imploding_kitten')).toBe(0); // Mèo Hố Đen đã bỏ khỏi bộ bài nền
    expect(count(state.drawPile, 'exploding_kitten') + count(state.drawPile, 'imploding_kitten')).toBe(n - 1 + holders);
    // Gỡ Boom thừa: mặc định không xáo vào cọc, toàn bộ để ngoài ván
    expect(count(state.drawPile, 'defuse')).toBe(0);
    expect(count(state.drawPile, 'defuse') + n + count(state.removedFromGame, 'defuse')).toBe(count(allCards(state), 'defuse'));
    expect(events.map((e) => e.type)).toEqual(['GAME_STARTED', 'TURN_STARTED']);
    expect(state.phase).toBe('ACTION_WINDOW');
    expect(state.turnNumber).toBe(1);
  });

  it('giữ đúng tổng số lá của bộ bài và id duy nhất', () => {
    const { state } = newGame(5);
    const all = allCards(state);
    // Lá mèo thường chỉ vào bộ bài khi bật combo
    const isCat = (id: string) => id.startsWith('cat_');
    const total = DEFAULT_DECK.cards.reduce((a, e) => a + (isCat(e.cardId) ? 0 : e.count), 0);
    expect(all).toHaveLength(total);
    expect(new Set(all.map((c) => c.iid)).size).toBe(total);
  });

  it('không cho tạo ván với 1 hoặc 6 người', () => {
    expect(() => newGame(1)).toThrow(RuleError);
    expect(() => newGame(6)).toThrow(/ngoài khoảng/);
  });

  it('mặc định: tổng Gỡ Boom trong ván = số người (mỗi người 1 lá, cọc không có thêm)', () => {
    for (const n of [2, 3, 4, 5]) {
      const { state } = newGame(n);
      expect(count(state.drawPile, 'defuse')).toBe(0);
      expect(state.players.every((p) => count(p.hand, 'defuse') === 1)).toBe(true);
    }
  });

  it('Gỡ Boom thêm trong cọc không vượt quá số lá còn lại của bộ bài', () => {
    expect(count(newGame(5, { extraDefusesInDrawPile: 3 }).state.drawPile, 'defuse')).toBe(1); // 6 lá − 5 người
    expect(count(newGame(3, { extraDefusesInDrawPile: 3 }).state.drawPile, 'defuse')).toBe(3);
  });

  it('giới hạn Gỡ Bom thừa theo cấu hình', () => {
    const { state } = newGame(2, { extraDefusesInDrawPile: 2 });
    expect(count(state.drawPile, 'defuse')).toBe(2);
    expect(count(state.removedFromGame, 'defuse')).toBe(2);
  });

  it('bom thêm (extraBombs) và tắt bù bom cho Giữ Boom', () => {
    const lethal = (st: { drawPile: { cardId: string }[] }) => count(st.drawPile, 'exploding_kitten') + count(st.drawPile, 'imploding_kitten');
    expect(lethal(newGame(4, { extraBombs: 2 }).state)).toBe(3 + 1 + 2);
    // tắt bù bom mà không cho xáo lại cọc → không đảm bảo ván kết thúc → bị từ chối
    expect(() => newGame(4, { extraBombPerHolder: false })).toThrow(/chắc chắn kết thúc/);
    // tắt bù bom nhưng bật luật xáo lại chồng bỏ → hợp lệ
    expect(lethal(newGame(4, { extraBombPerHolder: false, emptyDrawPile: 'reshuffleDiscard' }).state)).toBe(3);
  });

  it('số lá trong ván tùy số người: ít người thì bộ bài nhỏ hơn, loại lá nào cũng còn', () => {
    const inGame = (n: number, rules = {}) => {
      const st = newGame(n, rules).state;
      return [...st.drawPile, ...st.players.flatMap((p) => p.hand)];
    };
    const sizes = [2, 3, 4, 5].map((n) => inGame(n).length);
    expect(sizes[0]).toBeLessThan(sizes[3]);
    for (let i = 1; i < sizes.length; i++) expect(sizes[i]).toBeGreaterThanOrEqual(sizes[i - 1]);
    // ván 2 người vẫn có đủ mọi loại lá (mỗi loại ít nhất 1 lá) và đúng 1 lá Giữ Boom
    const two = inGame(2).map((c) => c.cardId);
    for (const e of newGame(2).state.config.deck.cards) if (e.cardId !== 'exploding_kitten' && !e.cardId.startsWith('cat_')) expect(two).toContain(e.cardId);
    expect(two.some((id) => id.startsWith('cat_'))).toBe(false); // tắt combo → không có lá mèo thường
    expect(inGame(2, { combos: { pair: true } }).some((c) => c.cardId.startsWith('cat_'))).toBe(true);
    expect(count(inGame(2), 'hold_bomb')).toBe(1);
    // tắt co giãn → 2 người cũng dùng cả bộ lá thường
    expect(inGame(2, { deckScaling: 'none' }).length).toBeGreaterThan(sizes[0]);
  });

  it('kích thước tay bài cấu hình được', () => {
    const { state } = newGame(3, { handSize: 4, defusePerPlayer: 1 });
    for (const p of state.players) expect(p.hand).toHaveLength(5);
  });

  it('tắt Chặn thì lá Chặn không vào ván', () => {
    const { state } = newGame(4, { nope: { enabled: false } });
    expect(count(allCards(state), 'nope')).toBe(0);
  });

  it('cùng seed → cùng kết quả xáo; khác seed → khác', () => {
    const a = newGame(3, {}, 1).state.drawPile.map((c) => c.iid);
    const b = newGame(3, {}, 1).state.drawPile.map((c) => c.iid);
    const c = newGame(3, {}, 2).state.drawPile.map((c) => c.iid);
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
  });

  it('chọn người đi đầu ngẫu nhiên khi cấu hình random', () => {
    const firsts = new Set<string>();
    for (let seed = 0; seed < 40; seed++) firsts.add(newGame(4, { firstPlayer: 'random' }, seed).state.currentPlayerId);
    expect(firsts.size).toBeGreaterThan(1);
  });

  it('validateConfig bắt lỗi thiếu Mèo Nổ / thiếu bài / handler lạ', () => {
    const cfg = createGameConfig({
      deck: { id: 'tiny', name: 'tiny', cards: [{ cardId: 'exploding_kitten', count: 1 }, { cardId: 'defuse', count: 2 }, { cardId: 'skip', count: 3 }] },
    });
    const errs = validateConfig(cfg, 3);
    expect(errs.join('\n')).toMatch(/Mèo Nổ/);
    expect(errs.join('\n')).toMatch(/Gỡ Boom/);
    expect(errs.join('\n')).toMatch(/lá thường/);
    const bad = createGameConfig({
      definitions: createGameConfig().definitions.map((d) => (d.id === 'skip' ? { ...d, effectHandler: 'teleport' } : d)),
    });
    expect(validateConfig(bad).join()).toMatch(/teleport/);
    expect(() => createGame(cfg, [{ id: 'a', name: 'a' }, { id: 'b', name: 'b' }, { id: 'c', name: 'c' }], { gameId: 'x', rng: seededRng(1), now: T0 })).toThrow(RuleError);
  });

  it('người chơi chỉ thấy bài của mình, không thấy chồng rút', () => {
    const { state } = newGame(3);
    const v = getPlayerView(state, 'p2');
    expect(v.hand.map((c) => c.iid)).toEqual(state.players[1].hand.map((c) => c.iid));
    const json = JSON.stringify(v);
    for (const p of [state.players[0], state.players[2]]) for (const c of p.hand) expect(json).not.toContain(`"${c.iid}"`);
    for (const c of state.drawPile) expect(json).not.toContain(`"${c.iid}"`);
    expect(v.players.map((p) => p.handCount)).toEqual([5, 5, 5]);
    expect(v.drawPileCount).toBe(state.drawPile.length);
    expect(v).not.toHaveProperty('drawPile');
  });
});
