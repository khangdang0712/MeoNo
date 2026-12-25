import { describe, expect, it } from 'vitest';
import { applyAction, RuleError, seededRng, type GameAction, type GameState } from '../src';
import { act, ev, handIds, iidOf, newGame, rig, types } from './helpers';

const base = (rules = {}) => newGame(3, { nope: { enabled: false }, ...rules }).state;

describe('lượt chơi', () => {
  it('Vả 1 Cái: người kế tiếp thực hiện 1 lượt; đang nợ 2 lượt mà Vả 1 → người sau nợ 3 (cộng dồn)', () => {
    const s0 = rig(base(), { hands: { p1: ['attack'], p2: ['attack'] }, draw: ['cat_mun'], current: 'p1' });
    let { state } = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'attack') });
    expect(state.currentPlayerId).toBe('p2');
    expect(state.turnsRemaining).toBe(1);
    state.turnsRemaining = 2;
    state.underAttack = true;
    ({ state } = act(state, { type: 'PLAY_CARD', playerId: 'p2', cardIid: iidOf(state, 'p2', 'attack') }));
    expect(state.currentPlayerId).toBe('p3');
    expect(state.turnsRemaining).toBe(3);
  });

  it('rút lá thường: thêm vào tay, chuyển lượt cho người kế tiếp', () => {
    const s0 = rig(base(), { hands: { p1: ['skip'] }, draw: ['cat_mun', 'cat_beo'], current: 'p1' });
    const { state, events } = act(s0, { type: 'DRAW', playerId: 'p1' });
    expect(handIds(state, 'p1')).toEqual(['skip', 'cat_mun']);
    expect(state.drawPile).toHaveLength(1);
    expect(state.currentPlayerId).toBe('p2');
    expect(state.turnNumber).toBe(s0.turnNumber + 1);
    expect(types(events)).toEqual(['CARD_DRAWN', 'TURN_STARTED']);
    // lá rút được chỉ gửi riêng cho người rút
    const drawn = ev(events, 'CARD_DRAWN')!;
    expect(drawn.data).not.toHaveProperty('card');
    expect(drawn.private!.p1).toHaveProperty('card');
    expect(state.version).toBe(s0.version + 1);
  });

  it('người không đúng lượt không thể đánh / rút', () => {
    const s0 = rig(base(), { hands: { p2: ['skip'] }, draw: ['cat_mun'], current: 'p1' });
    expect(() => act(s0, { type: 'DRAW', playerId: 'p2' })).toThrow(/Chưa đến lượt/);
    expect(() => act(s0, { type: 'PLAY_CARD', playerId: 'p2', cardIid: iidOf(s0, 'p2', 'skip') })).toThrow(/Chưa đến lượt/);
  });

  it('không thể đánh lá không thuộc tay mình', () => {
    const s0 = rig(base(), { hands: { p1: ['cat_mun'], p2: ['skip'] }, draw: ['cat_mun'], current: 'p1' });
    try {
      act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p2', 'skip') });
      expect.unreachable();
    } catch (e) {
      expect((e as RuleError).code).toBe('CARD_NOT_IN_HAND');
    }
  });

  it('không thể đánh Mèo thường / Gỡ Bom đơn lẻ', () => {
    const s0 = rig(base(), { hands: { p1: ['cat_mun', 'defuse'] }, draw: ['cat_mun'], current: 'p1' });
    expect(() => act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'cat_mun') })).toThrow(/Không thể đánh/);
    expect(() => act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'defuse') })).toThrow(/Không thể đánh/);
  });

  it('action cũ (sai version) bị từ chối; state gốc không đổi', () => {
    const s0 = rig(base(), { hands: { p1: [] }, draw: ['cat_mun', 'cat_beo'], current: 'p1' });
    const snapshot = JSON.stringify(s0);
    const { state } = act(s0, { type: 'DRAW', playerId: 'p1' });
    expect(JSON.stringify(s0)).toBe(snapshot); // thuần, không mutate
    expect(() =>
      require_apply(state, { type: 'DRAW', playerId: 'p2' }, s0.version),
    ).toThrow(/đã cũ/);
  });

  it('Bỏ Lượt: kết thúc lượt không rút', () => {
    const s0 = rig(base(), { hands: { p1: ['skip'] }, draw: ['cat_mun'], current: 'p1' });
    const { state, events } = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'skip') });
    expect(state.currentPlayerId).toBe('p2');
    expect(state.drawPile).toHaveLength(1);
    expect(handIds(state, 'p1')).toEqual([]);
    expect(state.discardPile.map((c) => c.cardId)).toEqual(['skip']);
    expect(types(events)).toEqual(['CARD_PLAYED', 'ACTION_RESOLVED', 'TURN_STARTED']);
  });

  it('Tấn Công: người kế tiếp phải chơi 2 lượt; Bỏ Lượt chỉ bỏ 1 trong 2', () => {
    const s0 = rig(base(), { hands: { p1: ['attack_2'], p2: ['skip'] }, draw: ['cat_mun', 'cat_beo', 'cat_xiem'], current: 'p1' });
    let { state } = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'attack_2') });
    expect(state.currentPlayerId).toBe('p2');
    expect(state.turnsRemaining).toBe(2);
    expect(state.underAttack).toBe(true);
    expect(state.drawPile).toHaveLength(3); // p1 không rút
    ({ state } = act(state, { type: 'PLAY_CARD', playerId: 'p2', cardIid: iidOf(state, 'p2', 'skip') }));
    expect(state.currentPlayerId).toBe('p2');
    expect(state.turnsRemaining).toBe(1);
    ({ state } = act(state, { type: 'DRAW', playerId: 'p2' }));
    expect(state.currentPlayerId).toBe('p3');
    expect(state.turnsRemaining).toBe(1);
    expect(state.underAttack).toBe(false);
  });

  it('Tấn Công khi đang bị tấn công (không cộng dồn): người sau chơi 2 lượt', () => {
    const s0 = rig(base({ attack: { stacking: false } }), { hands: { p1: ['attack_2'], p2: ['attack_2'] }, draw: ['cat_mun'], current: 'p1' });
    let { state } = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'attack_2') });
    ({ state } = act(state, { type: 'PLAY_CARD', playerId: 'p2', cardIid: iidOf(state, 'p2', 'attack_2') }));
    expect(state.currentPlayerId).toBe('p3');
    expect(state.turnsRemaining).toBe(2);
  });

  it('Tấn Công cộng dồn khi bật attack.stacking: 2 + 2 = 4', () => {
    const s0 = rig(base({ attack: { stacking: true } }), { hands: { p1: ['attack_2'], p2: ['attack_2'] }, draw: ['cat_mun'], current: 'p1' });
    let { state } = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'attack_2') });
    ({ state } = act(state, { type: 'PLAY_CARD', playerId: 'p2', cardIid: iidOf(state, 'p2', 'attack_2') }));
    expect(state.turnsRemaining).toBe(4);
  });

  it('lá Vả không có params.extraTurns → dùng luật chung attack.extraTurns', () => {
    const s0 = rig(base({ attack: { extraTurns: 3 } }), { hands: { p1: ['attack_2'] }, draw: ['cat_mun'], current: 'p1' });
    s0.config.definitions = s0.config.definitions.map((d) => (d.id === 'attack_2' ? { ...d, params: undefined } : d));
    const { state } = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'attack_2') });
    expect(state.turnsRemaining).toBe(3);
  });

  it('thứ tự lượt bỏ qua người đã bị loại', () => {
    const s0 = rig(base(), { hands: {}, draw: ['cat_mun', 'cat_mun'], current: 'p1' });
    s0.players[1].status = 'ELIMINATED';
    const { state } = act(s0, { type: 'DRAW', playerId: 'p1' });
    expect(state.currentPlayerId).toBe('p3');
  });

  it('luật tùy chọn reshuffleDiscard: chồng rút hết thì xáo lại chồng bỏ (trừ Mèo Nổ, Gỡ Boom đã dùng)', () => {
    const s0 = rig(base({ emptyDrawPile: 'reshuffleDiscard' }), { hands: {}, draw: [], discard: ['skip', 'exploding_kitten', 'defuse', 'cat_mun'], current: 'p1' });
    const { state, events } = act(s0, { type: 'DRAW', playerId: 'p1' });
    expect(types(events)[0]).toBe('DISCARD_RESHUFFLED');
    expect(state.discardPile.map((c) => c.cardId)).toEqual(['exploding_kitten', 'defuse']);
    expect(handIds(state, 'p1')).toHaveLength(1);
    expect(state.drawPile).toHaveLength(1);
  });

  it('mặc định không bao giờ xáo lại bộ bài: cọc trống thì kết thúc lượt không rút', () => {
    const s0 = rig(base(), { hands: {}, draw: [], discard: ['skip'], current: 'p1' });
    const { state, events } = act(s0, { type: 'DRAW', playerId: 'p1' });
    expect(ev(events, 'CARD_DRAWN')!.data.empty).toBe(true);
    expect(state.currentPlayerId).toBe('p2');
  });
});

function require_apply(s: GameState, a: GameAction, expectedVersion: number) {
  return applyAction(s, a, { rng: seededRng(1), now: 0 }, { expectedVersion });
}
