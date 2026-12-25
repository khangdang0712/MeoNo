import { describe, expect, it } from 'vitest';
import { chooseBotAction, getPlayerView, projectEvent, seededRng } from '../src';
import { act, advance, ev, iidOf, newGame, rig, types } from './helpers';

const base = (n = 3, rules = {}) => newGame(n, { nope: { enabled: false }, ...rules }).state;
const pile = ['cat_mun', 'exploding_kitten', 'skip', 'cat_beo', 'favor', 'attack', 'cat_xiem'];
const play = (s: Parameters<typeof act>[0]) => act(s, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s, 'p1', 'alter_the_future') });

describe('Xếp Lại (5 lá)', () => {
  it('mở pha xếp lại; chỉ người đánh thấy 5 lá trên cùng', () => {
    const s0 = rig(base(), { hands: { p1: ['alter_the_future'] }, draw: pile, current: 'p1' });
    const { state, events } = play(s0);
    expect(state.phase).toBe('AWAITING_REORDER');
    expect(state.reorder).toMatchObject({ playerId: 'p1', count: 5 });
    const seen = ev(events, 'FUTURE_SEEN')!;
    expect((projectEvent(seen, 'p1').data.cards as { cardId: string }[]).map((c) => c.cardId)).toEqual(pile.slice(0, 5));
    expect(projectEvent(seen, 'p2').data).not.toHaveProperty('cards');
    expect(getPlayerView(state, 'p1').reorder!.cards).toHaveLength(5);
    expect(getPlayerView(state, 'p2').reorder!.cards).toBeUndefined();
    expect(() => act(state, { type: 'DRAW', playerId: 'p1' })).toThrow(/pha hiện tại/);
  });

  it('xếp theo thứ tự mới; phần dưới giữ nguyên; lượt vẫn của người đánh', () => {
    const s0 = rig(base(), { hands: { p1: ['alter_the_future'] }, draw: pile, current: 'p1' });
    let { state } = play(s0);
    const top = state.drawPile.slice(0, 5).map((c) => c.iid);
    const r = act(state, { type: 'REORDER_FUTURE', playerId: 'p1', order: [...top].reverse() });
    state = r.state;
    expect(state.drawPile.map((c) => c.cardId)).toEqual(['favor', 'cat_beo', 'skip', 'exploding_kitten', 'cat_mun', 'attack', 'cat_xiem']);
    expect(state.phase).toBe('ACTION_WINDOW');
    expect(state.currentPlayerId).toBe('p1');
    const altered = ev(r.events, 'FUTURE_ALTERED')!;
    expect(projectEvent(altered, 'p1').data.cards).toHaveLength(5);
    expect(projectEvent(altered, 'p3').data).not.toHaveProperty('cards');
  });

  it('thứ tự không hợp lệ / sai người bị từ chối', () => {
    const s0 = rig(base(), { hands: { p1: ['alter_the_future'] }, draw: pile, current: 'p1' });
    const { state } = play(s0);
    const top = state.drawPile.slice(0, 5).map((c) => c.iid);
    expect(() => act(state, { type: 'REORDER_FUTURE', playerId: 'p1', order: top.slice(0, 4) })).toThrow(/đúng 5 lá/);
    expect(() => act(state, { type: 'REORDER_FUTURE', playerId: 'p1', order: [top[0], top[0], top[1], top[2], top[3]] })).toThrow(/đúng 5 lá/);
    expect(() => act(state, { type: 'REORDER_FUTURE', playerId: 'p1', order: [...top.slice(0, 4), state.drawPile[6].iid] })).toThrow(/đúng 5 lá/);
    expect(() => act(state, { type: 'REORDER_FUTURE', playerId: 'p2', order: top })).toThrow(/không phải người/);
  });

  it('hết giờ → giữ nguyên thứ tự, lượt tiếp tục', () => {
    const s0 = rig(base(), { hands: { p1: ['alter_the_future'] }, draw: pile, current: 'p1' });
    const { state } = play(s0);
    const t = advance(state, state.reorder!.deadline!);
    expect(types(t.events)).toEqual(['TIMEOUT', 'FUTURE_ALTERED', ]);
    expect(t.state.drawPile.map((c) => c.cardId)).toEqual(pile);
    expect(t.state.phase).toBe('ACTION_WINDOW');
  });

  it('chồng rút ít hơn 5 lá → xếp số lá còn lại; chồng rút trống → không mở pha', () => {
    const s0 = rig(base(), { hands: { p1: ['alter_the_future'] }, draw: ['cat_mun', 'skip'], current: 'p1' });
    expect(play(s0).state.reorder!.count).toBe(2);
    const s1 = rig(base(), { hands: { p1: ['alter_the_future'] }, draw: [], current: 'p1' });
    const r = play(s1);
    expect(r.state.phase).toBe('ACTION_WINDOW');
    expect(ev(r.events, 'FUTURE_ALTERED')!.data.count).toBe(0);
  });

  it('sau Boom Nguyên Tử: xếp lại làm mất thông tin "bom trên cùng"', () => {
    const s0 = rig(base(), { hands: { p1: ['alter_the_future'] }, draw: ['exploding_kitten', ...pile.filter((c) => c !== 'exploding_kitten')], current: 'p1' });
    s0.knownTopBombs = 1;
    let { state } = play(s0);
    const top = state.drawPile.slice(0, 5).map((c) => c.iid);
    ({ state } = act(state, { type: 'REORDER_FUTURE', playerId: 'p1', order: [...top.slice(1), top[0]] }));
    expect(state.knownTopBombs).toBe(0);
    expect(state.drawPile[4].cardId).toBe('exploding_kitten');
  });

  it('bot xếp: 1 lá an toàn lên trên cho mình, bom ngay sau cho người kế tiếp', () => {
    const s0 = rig(base(), { hands: { p1: ['alter_the_future'] }, draw: ['exploding_kitten', 'cat_mun', 'skip', 'cat_beo', 'favor'], current: 'p1' });
    const { state } = play(s0);
    const a = chooseBotAction(getPlayerView(state, 'p1'), seededRng(1))!;
    expect(a.type).toBe('REORDER_FUTURE');
    const r = act(state, a);
    expect(r.state.drawPile.slice(0, 2).map((c) => c.cardId)).toEqual(['cat_mun', 'exploding_kitten']);
  });

  it('người đang xếp rời ván → pha kết thúc, lượt chuyển', () => {
    const s0 = rig(base(), { hands: { p1: ['alter_the_future'] }, draw: pile, current: 'p1' });
    let { state } = play(s0);
    ({ state } = act(state, { type: 'LEAVE', playerId: 'p1' }));
    expect(state.phase).toBe('ACTION_WINDOW');
    expect(state.reorder).toBeNull();
    expect(state.currentPlayerId).toBe('p2');
  });
});
