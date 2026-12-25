import { describe, expect, it } from 'vitest';
import { effectHandlers, getPlayerView, projectEvent } from '../src';
import { act, advance, ev, hand, handIds, iidOf, newGame, rig, types } from './helpers';

const base = (n = 3, rules = {}) => newGame(n, { nope: { enabled: false }, ...rules }).state;

describe('registry hiệu ứng', () => {
  it('mọi effectHandler trong cấu hình bài mặc định đều có handler (trừ none/nope)', () => {
    for (const d of base().config.definitions)
      if (!['none', 'nope', 'hold_bomb', 'wild', 'clairvoyance'].includes(d.effectHandler)) expect(effectHandlers[d.effectHandler]).toBeDefined();
  });
});

describe('Xin Bài (Favor)', () => {
  const setup = () => rig(base(), { hands: { p1: ['favor'], p2: ['nope', 'cat_mun'], p3: [] }, draw: ['cat_beo'], current: 'p1' });

  it('mục tiêu chọn lá để đưa; chỉ người đưa và người nhận thấy lá đó', () => {
    const s0 = setup();
    let r = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'favor'), targetId: 'p2' });
    expect(r.state.phase).toBe('AWAITING_FAVOR');
    expect(r.state.favor).toMatchObject({ actorId: 'p1', targetId: 'p2' });
    expect(() => act(r.state, { type: 'DRAW', playerId: 'p1' })).toThrow(/pha hiện tại/);
    expect(() => act(r.state, { type: 'GIVE_FAVOR', playerId: 'p1', cardIid: iidOf(r.state, 'p2', 'cat_mun') })).toThrow(/không phải người được xin/);
    const cat = iidOf(r.state, 'p2', 'cat_mun');
    r = act(r.state, { type: 'GIVE_FAVOR', playerId: 'p2', cardIid: cat });
    expect(handIds(r.state, 'p1')).toEqual(['cat_mun']);
    expect(handIds(r.state, 'p2')).toEqual(['nope']);
    expect(r.state.phase).toBe('ACTION_WINDOW');
    expect(r.state.currentPlayerId).toBe('p1'); // Xin Bài không kết thúc lượt
    const t = ev(r.events, 'CARD_TRANSFERRED')!;
    expect(projectEvent(t, 'p1').data.card).toMatchObject({ cardId: 'cat_mun' });
    expect(projectEvent(t, 'p3').data).not.toHaveProperty('card');
  });

  it('không được chọn chính mình, người đã bị loại, hoặc người không còn bài', () => {
    const s0 = setup();
    const iid = iidOf(s0, 'p1', 'favor');
    expect(() => act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iid, targetId: 'p1' })).toThrow(/chính mình/);
    expect(() => act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iid, targetId: 'p3' })).toThrow(/không còn lá/);
    expect(() => act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iid })).toThrow(/Cần chọn/);
    const dead = structuredClone(s0);
    dead.players[1].status = 'ELIMINATED';
    expect(() => act(dead, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iid, targetId: 'p2' })).toThrow(/không còn trong ván/);
    // lỗi validate không làm mất lá
    expect(handIds(s0, 'p1')).toEqual(['favor']);
  });

  it('hết giờ đưa bài: server chọn ngẫu nhiên', () => {
    const s0 = setup();
    const r = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'favor'), targetId: 'p2' });
    const t = advance(r.state, r.state.favor!.deadline!);
    expect(types(t.events)).toEqual(['TIMEOUT', 'CARD_TRANSFERRED']);
    expect(hand(t.state, 'p1')).toHaveLength(1);
    expect(hand(t.state, 'p2')).toHaveLength(1);
    expect(t.state.phase).toBe('ACTION_WINDOW');
  });
});

describe('Xáo Bài (Shuffle)', () => {
  it('xáo chồng rút, giữ nguyên tập lá', () => {
    const draw = ['cat_mun', 'cat_beo', 'cat_xiem', 'skip', 'attack', 'favor', 'nope', 'defuse', 'exploding_kitten', 'shuffle'];
    const s0 = rig(base(), { hands: { p1: ['shuffle'] }, draw, current: 'p1' });
    const { state, events } = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'shuffle') });
    expect(types(events)).toEqual(['CARD_PLAYED', 'ACTION_RESOLVED', 'DECK_SHUFFLED']);
    expect(state.drawPile.map((c) => c.iid).sort()).toEqual(s0.drawPile.map((c) => c.iid).sort());
    expect(state.drawPile.map((c) => c.iid)).not.toEqual(s0.drawPile.map((c) => c.iid));
    expect(state.currentPlayerId).toBe('p1');
  });
});

describe('Tiên Tri (See the Future)', () => {
  it('chỉ người đánh thấy 3 lá trên cùng theo đúng thứ tự, chồng rút không đổi', () => {
    const s0 = rig(base(), { hands: { p1: ['see_the_future'] }, draw: ['cat_mun', 'exploding_kitten', 'skip', 'cat_beo'], current: 'p1' });
    const { state, events } = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'see_the_future') });
    const seen = ev(events, 'FUTURE_SEEN')!;
    expect((projectEvent(seen, 'p1').data.cards as { cardId: string }[]).map((c) => c.cardId)).toEqual(['cat_mun', 'exploding_kitten', 'skip']);
    expect(projectEvent(seen, 'p2').data).not.toHaveProperty('cards');
    expect(seen.data.count).toBe(3);
    expect(state.drawPile.map((c) => c.iid)).toEqual(s0.drawPile.map((c) => c.iid));
    expect(state.currentPlayerId).toBe('p1');
  });

  it('chồng rút ít hơn 3 lá thì xem hết; số lá xem cấu hình bằng params.count', () => {
    const s0 = rig(base(), { hands: { p1: ['see_the_future'] }, draw: ['cat_mun'], current: 'p1' });
    let seen = ev(act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'see_the_future') }).events, 'FUTURE_SEEN')!;
    expect(seen.data.count).toBe(1);
    const s1 = rig(base(), { hands: { p1: ['see_the_future'] }, draw: ['cat_mun', 'cat_beo', 'skip', 'nope', 'favor', 'attack'], current: 'p1' });
    s1.config.definitions = s1.config.definitions.map((d) => (d.id === 'see_the_future' ? { ...d, params: { count: 5 } } : d));
    seen = ev(act(s1, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s1, 'p1', 'see_the_future') }).events, 'FUTURE_SEEN')!;
    expect(seen.data.count).toBe(5);
  });
});

describe('Combo (tùy chọn)', () => {
  const on = { combos: { pair: true, threeOfAKind: true } };

  it('combo bị tắt mặc định', () => {
    const s0 = rig(base(), { hands: { p1: ['cat_mun', 'cat_mun'], p2: ['skip'] }, draw: ['cat_beo'], current: 'p1' });
    const iids = hand(s0, 'p1').map((c) => c.iid);
    expect(() => act(s0, { type: 'PLAY_COMBO', playerId: 'p1', cardIids: iids, targetId: 'p2' })).toThrow(/đang tắt/);
  });

  it('cặp: lấy ngẫu nhiên 1 lá của mục tiêu', () => {
    const s0 = rig(base(3, on), { hands: { p1: ['cat_mun', 'cat_mun'], p2: ['skip', 'nope'] }, draw: ['cat_beo'], current: 'p1' });
    const iids = hand(s0, 'p1').map((c) => c.iid);
    const { state, events } = act(s0, { type: 'PLAY_COMBO', playerId: 'p1', cardIids: iids, targetId: 'p2' });
    expect(hand(state, 'p1')).toHaveLength(1);
    expect(hand(state, 'p2')).toHaveLength(1);
    expect(state.discardPile).toHaveLength(2);
    expect(ev(events, 'CARD_TRANSFERRED')!.data.reason).toBe('pair');
  });

  it('bộ ba: đòi đúng loại bài; mục tiêu không có thì không mất gì', () => {
    const s0 = rig(base(3, on), { hands: { p1: ['cat_beo', 'cat_beo', 'cat_beo'], p2: ['skip', 'defuse'] }, draw: ['cat_beo'], current: 'p1' });
    const iids = hand(s0, 'p1').map((c) => c.iid);
    let r = act(s0, { type: 'PLAY_COMBO', playerId: 'p1', cardIids: iids, targetId: 'p2', requestedCardId: 'defuse' });
    expect(handIds(r.state, 'p1')).toEqual(['defuse']);
    expect(handIds(r.state, 'p2')).toEqual(['skip']);
    r = act(s0, { type: 'PLAY_COMBO', playerId: 'p1', cardIids: iids, targetId: 'p2', requestedCardId: 'nope' });
    expect(handIds(r.state, 'p1')).toEqual([]);
    expect(ev(r.events, 'ACTION_RESOLVED')!.data.fizzled).toBe(true);
    expect(() => act(s0, { type: 'PLAY_COMBO', playerId: 'p1', cardIids: iids, targetId: 'p2' })).toThrow(/chọn loại/);
  });

  it('combo không hợp lệ: khác loại, lá không comboable, trùng lá, sai số lượng', () => {
    const s0 = rig(base(3, on), { hands: { p1: ['cat_mun', 'cat_beo', 'skip', 'skip'], p2: ['skip'] }, draw: ['cat_beo'], current: 'p1' });
    const [a, b, c, d] = hand(s0, 'p1').map((x) => x.iid);
    expect(() => act(s0, { type: 'PLAY_COMBO', playerId: 'p1', cardIids: [a, b], targetId: 'p2' })).toThrow(/cùng loại/);
    expect(() => act(s0, { type: 'PLAY_COMBO', playerId: 'p1', cardIids: [c, d], targetId: 'p2' })).toThrow(/không dùng được/);
    expect(() => act(s0, { type: 'PLAY_COMBO', playerId: 'p1', cardIids: [a, a], targetId: 'p2' })).toThrow(/khác nhau/);
    expect(() => act(s0, { type: 'PLAY_COMBO', playerId: 'p1', cardIids: [a], targetId: 'p2' })).toThrow(/2 hoặc 3/);
  });
});

describe('view helpers', () => {
  it('trạng thái chờ đặt Mèo Nổ không lộ lá đang chờ', () => {
    const s0 = rig(base(), { hands: { p1: ['defuse'] }, draw: ['exploding_kitten', 'cat_beo'], current: 'p1' });
    const s1 = act(s0, { type: 'DRAW', playerId: 'p1' }).state;
    expect(getPlayerView(s1, 'p2').defuse).toEqual({ playerId: 'p1', deadline: s1.defuse!.deadline, kind: 'defuse' });
  });
});

describe('Tiên Tri 5 lá', () => {
  it('lá Tiên Tri (5 lá) cho xem 5 lá trên cùng; lá thường xem 3 lá', () => {
    const draw = ['cat_mun', 'cat_beo', 'skip', 'nope', 'favor', 'attack', 'cat_xiem'];
    const s0 = rig(base(), { hands: { p1: ['see_the_future_5', 'see_the_future'] }, draw, current: 'p1' });
    const r5 = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'see_the_future_5') });
    const seen5 = projectEvent(ev(r5.events, 'FUTURE_SEEN')!, 'p1').data.cards as { cardId: string }[];
    expect(seen5.map((c) => c.cardId)).toEqual(draw.slice(0, 5));
    const r3 = act(r5.state, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(r5.state, 'p1', 'see_the_future') });
    expect(ev(r3.events, 'FUTURE_SEEN')!.data.count).toBe(3);
  });
});
