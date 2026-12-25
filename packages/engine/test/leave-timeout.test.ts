import { describe, expect, it } from 'vitest';
import { nextDeadline } from '../src';
import { act, advance, ev, hand, iidOf, newGame, rig, T0, types } from './helpers';

const base = (n = 3, rules = {}) => newGame(n, rules).state;

describe('rời ván giữa chừng', () => {
  it('người đang có lượt rời → bị loại (LEFT), lượt chuyển cho người kế', () => {
    const s0 = rig(base(), { hands: { p1: ['skip'] }, draw: ['cat_mun'], current: 'p1' });
    const { state, events } = act(s0, { type: 'LEAVE', playerId: 'p1' });
    expect(state.players[0].status).toBe('LEFT');
    expect(state.currentPlayerId).toBe('p2');
    expect(types(events)).toEqual(['PLAYER_ELIMINATED', 'TURN_STARTED']);
    expect(ev(events, 'PLAYER_ELIMINATED')!.data.reason).toBe('left');
  });

  it('người không có lượt rời → lượt không đổi', () => {
    const s0 = rig(base(), { hands: {}, draw: ['cat_mun'], current: 'p1' });
    const { state } = act(s0, { type: 'LEAVE', playerId: 'p3' });
    expect(state.currentPlayerId).toBe('p1');
    expect(state.turnNumber).toBe(s0.turnNumber);
  });

  it('2 người, một người rời → người còn lại thắng', () => {
    const s0 = rig(base(2), { hands: {}, draw: ['cat_mun'], current: 'p1' });
    const { state } = act(s0, { type: 'LEAVE', playerId: 'p1' });
    expect(state.status).toBe('FINISHED');
    expect(state.winnerId).toBe('p2');
  });

  it('người bị Xin Bài rời → tự đưa 1 lá ngẫu nhiên trước khi rời', () => {
    const s0 = rig(base(3, { nope: { enabled: false } }), { hands: { p1: ['favor'], p2: ['skip', 'cat_mun'] }, draw: ['cat_mun'], current: 'p1' });
    let { state } = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'favor'), targetId: 'p2' });
    ({ state } = act(state, { type: 'LEAVE', playerId: 'p2' }));
    expect(hand(state, 'p1')).toHaveLength(1);
    expect(state.phase).toBe('ACTION_WINDOW');
    expect(state.currentPlayerId).toBe('p1');
  });

  it('người đang đặt Mèo Nổ rời → Mèo Nổ được chèn ngẫu nhiên, không bị mất', () => {
    const s0 = rig(base(), { hands: { p1: ['defuse'] }, draw: ['exploding_kitten', 'cat_mun'], current: 'p1' });
    let { state } = act(s0, { type: 'DRAW', playerId: 'p1' });
    ({ state } = act(state, { type: 'LEAVE', playerId: 'p1' }));
    expect(state.drawPile.filter((c) => c.cardId === 'exploding_kitten')).toHaveLength(1);
    expect(state.currentPlayerId).toBe('p2');
    expect(state.defuse).toBeNull();
  });

  it('người vừa đánh bài rời trong cửa sổ Chặn → hành động bị hủy', () => {
    const s0 = rig(base(), { hands: { p1: ['attack_2'] }, draw: ['cat_mun'], current: 'p1' });
    let { state } = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'attack_2') });
    ({ state } = act(state, { type: 'LEAVE', playerId: 'p1' }));
    expect(state.currentPlayerId).toBe('p2');
    expect(state.turnsRemaining).toBe(1);
  });

  it('người cuối cùng chưa bỏ qua rời → cửa sổ Chặn đóng ngay', () => {
    const s0 = rig(base(), { hands: { p1: ['attack_2'] }, draw: ['cat_mun'], current: 'p1' });
    let { state } = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'attack_2') });
    ({ state } = act(state, { type: 'PASS_REACTION', playerId: 'p2' }));
    ({ state } = act(state, { type: 'LEAVE', playerId: 'p3' }));
    expect(state.phase).toBe('ACTION_WINDOW');
    expect(state.currentPlayerId).toBe('p2');
  });
});

describe('hết giờ lượt', () => {
  it('không thao tác trong turnMs → server tự rút bài cho người chơi', () => {
    const s0 = rig(base(3, { timeouts: { turnMs: 30_000 } }), { hands: {}, draw: ['cat_mun', 'cat_beo'], current: 'p1' });
    s0.turnDeadline = T0 + 30_000;
    expect(nextDeadline(s0)).toBe(T0 + 30_000);
    const { state, events } = advance(s0, T0 + 30_000);
    expect(types(events)).toEqual(['TIMEOUT', 'CARD_DRAWN', 'TURN_STARTED']);
    expect(hand(state, 'p1')).toHaveLength(1);
    expect(state.currentPlayerId).toBe('p2');
    expect(state.version).toBe(s0.version + 1);
  });

  it('turnMs = 0 → không giới hạn thời gian', () => {
    const { state } = newGame(3, { timeouts: { turnMs: 0 } });
    expect(state.turnDeadline).toBeNull();
    expect(nextDeadline(state)).toBeNull();
    expect(advance(state).events).toEqual([]);
  });

  it('state luôn serialize JSON được (không có Infinity/undefined quan trọng)', () => {
    const { state } = newGame(3, { timeouts: { turnMs: 0, favorMs: 0, defuseMs: 0 } });
    expect(JSON.parse(JSON.stringify(state))).toEqual(JSON.parse(JSON.stringify(structuredClone(state))));
  });
});

describe('hồi quy', () => {
  it('đối thủ rời ván khi mình đang đặt Mèo Nổ (2 người) → ván kết thúc, không mất lá', () => {
    const s0 = rig(base(2), { hands: { p1: ['defuse'] }, draw: ['exploding_kitten', 'cat_mun'], current: 'p1' });
    let { state } = act(s0, { type: 'DRAW', playerId: 'p1' });
    ({ state } = act(state, { type: 'LEAVE', playerId: 'p2' }));
    expect(state.winnerId).toBe('p1');
    expect(state.drawPile.filter((c) => c.cardId === 'exploding_kitten')).toHaveLength(1);
  });
});
