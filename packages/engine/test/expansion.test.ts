import { describe, expect, it } from 'vitest';
import { getPlayerView, projectEvent, tick, seededRng } from '../src';
import { act, allCards, ev, handIds, iidOf, newGame, rig, types } from './helpers';

const base = (n = 3, rules = {}) => newGame(n, { nope: { enabled: false }, ...rules }).state;
const play = (s: Parameters<typeof act>[0], pid: string, cardId: string, targetId?: string) =>
  act(s, { type: 'PLAY_CARD', playerId: pid, cardIid: iidOf(s, pid, cardId), targetId });

describe('Vả Chỉ Định', () => {
  it('người bị chọn chịu 2 lượt, vòng chơi tiếp tục từ người đó', () => {
    const s0 = rig(base(4), { hands: { p1: ['targeted_attack'] }, draw: ['cat_mun', 'cat_beo', 'cat_xiem'], current: 'p1' });
    let { state } = play(s0, 'p1', 'targeted_attack', 'p3');
    expect(state.currentPlayerId).toBe('p3');
    expect(state.turnsRemaining).toBe(2);
    ({ state } = act(state, { type: 'DRAW', playerId: 'p3' }));
    ({ state } = act(state, { type: 'DRAW', playerId: 'p3' }));
    expect(state.currentPlayerId).toBe('p4');
  });

  it('phải chọn người; không chọn được chính mình', () => {
    const s0 = rig(base(3), { hands: { p1: ['targeted_attack'] }, draw: ['cat_mun'], current: 'p1' });
    expect(() => play(s0, 'p1', 'targeted_attack')).toThrow(/Cần chọn/);
    expect(() => play(s0, 'p1', 'targeted_attack', 'p1')).toThrow(/chính mình/);
  });
});

describe('Tự Vả', () => {
  it('tự chơi thêm 2 lượt (tổng 3)', () => {
    const s0 = rig(base(3), { hands: { p1: ['personal_attack'] }, draw: ['cat_mun', 'cat_beo', 'cat_xiem', 'cat_mun'], current: 'p1' });
    let { state, events } = play(s0, 'p1', 'personal_attack');
    expect(types(events)).toContain('TURNS_ADDED');
    expect(state.turnsRemaining).toBe(3);
    for (let i = 0; i < 3; i++) {
      expect(state.currentPlayerId).toBe('p1');
      ({ state } = act(state, { type: 'DRAW', playerId: 'p1' }));
    }
    expect(state.currentPlayerId).toBe('p2');
  });
});

describe('Hớt Tay Trên', () => {
  it('lá kế tiếp mục tiêu rút về tay người hớt; mục tiêu vẫn hết lượt; dấu công khai rồi mất', () => {
    const s0 = rig(base(3), { hands: { p1: ['ill_take_that'], p2: [] }, draw: ['cat_mun', 'skip', 'cat_beo'], current: 'p1' });
    let { state } = play(s0, 'p1', 'ill_take_that', 'p2');
    expect(getPlayerView(state, 'p3').players.find((p) => p.id === 'p2')!.takenBy).toBe('p1');
    ({ state } = act(state, { type: 'DRAW', playerId: 'p1' })); // p1 rút cat_mun
    const r = act(state, { type: 'DRAW', playerId: 'p2' }); // p2 rút "skip" → về tay p1
    expect(handIds(r.state, 'p1')).toContain('skip');
    expect(handIds(r.state, 'p2')).toEqual([]);
    expect(r.state.currentPlayerId).toBe('p3');
    expect(ev(r.events, 'CARD_DRAWN')!.data.takenBy).toBe('p1');
    expect(projectEvent(ev(r.events, 'CARD_DRAWN')!, 'p1').data.card).toMatchObject({ cardId: 'skip' });
    expect(projectEvent(ev(r.events, 'CARD_DRAWN')!, 'p2').data.card).toBeUndefined();
    expect(r.state.takers ?? {}).toEqual({});
  });

  it('lá đó là Mèo Nổ → người hớt dính bom; nổ xong lượt của người rút kết thúc', () => {
    const s0 = rig(base(3), { hands: { p1: ['ill_take_that'], p2: ['cat_mun'] }, draw: ['cat_beo', 'exploding_kitten', 'cat_xiem', 'exploding_kitten'], current: 'p1' });
    let { state } = play(s0, 'p1', 'ill_take_that', 'p2');
    ({ state } = act(state, { type: 'DRAW', playerId: 'p1' }));
    const r = act(state, { type: 'DRAW', playerId: 'p2' });
    expect(types(r.events)).toContain('BOMB_EXPLODED');
    expect(r.state.players[0].status).toBe('ELIMINATED');
    expect(r.state.currentPlayerId).toBe('p3');
  });

  it('mỗi người chỉ bị một dấu', () => {
    const s0 = rig(base(3), { hands: { p1: ['ill_take_that', 'ill_take_that'] }, draw: ['cat_mun'], current: 'p1' });
    const { state } = play(s0, 'p1', 'ill_take_that', 'p2');
    expect(() => play(state, 'p1', 'ill_take_that', 'p2')).toThrow(/Hớt Tay Trên rồi/);
  });
});

describe('Mèo Hố Đen', () => {
  it('lần đầu: lật ngửa, đặt lại công khai; lần hai: bị loại dù có Gỡ Boom', () => {
    const s0 = rig(base(3), { hands: { p1: ['defuse'], p2: ['defuse'] }, draw: ['imploding_kitten', 'cat_mun', 'cat_beo', 'cat_xiem'], current: 'p1' });
    let r = act(s0, { type: 'DRAW', playerId: 'p1' });
    expect(types(r.events)).toEqual(['IMPLODING_REVEALED']);
    expect(r.state.phase).toBe('DEFUSE_PLACEMENT');
    expect(getPlayerView(r.state, 'p3').defuse).toMatchObject({ kind: 'implode', card: { cardId: 'imploding_kitten' } });
    r = act(r.state, { type: 'DEFUSE_PLACE', playerId: 'p1', position: 0 });
    expect(ev(r.events, 'KITTEN_REINSERTED')!.data).toMatchObject({ kind: 'implode', position: 0 }); // công khai
    expect(getPlayerView(r.state, 'p3').implodingAt).toBe(0);
    expect(handIds(r.state, 'p1')).toEqual(['defuse']); // không tốn Gỡ Boom
    expect(r.state.currentPlayerId).toBe('p2');
    const r2 = act(r.state, { type: 'DRAW', playerId: 'p2' });
    expect(types(r2.events)).toContain('PLAYER_IMPLODED');
    expect(r2.state.players[1].status).toBe('ELIMINATED');
    expect(r2.state.currentPlayerId).toBe('p3');
  });

  it('Giữ Boom không ôm được Mèo Hố Đen; không ai hớt được', () => {
    const s0 = rig(base(3), { hands: { p1: ['hold_bomb', 'ill_take_that'] }, draw: ['cat_mun', 'imploding_kitten', 'cat_beo'], current: 'p1' });
    let { state } = play(s0, 'p1', 'ill_take_that', 'p2');
    ({ state } = act(state, { type: 'DRAW', playerId: 'p1' }));
    const r = act(state, { type: 'DRAW', playerId: 'p2' });
    expect(types(r.events)).toEqual(['IMPLODING_REVEALED']);
    expect(r.state.defuse!.playerId).toBe('p2');
  });
});

describe('Đảo Đầu Đuôi', () => {
  it('đổi chỗ lá trên cùng và dưới cùng, lượt vẫn tiếp tục', () => {
    const s0 = rig(base(3), { hands: { p1: ['swap_top_bottom'] }, draw: ['exploding_kitten', 'cat_mun', 'cat_beo'], current: 'p1' });
    const { state } = play(s0, 'p1', 'swap_top_bottom');
    expect(state.drawPile.map((c) => c.cardId)).toEqual(['cat_beo', 'cat_mun', 'exploding_kitten']);
    expect(state.currentPlayerId).toBe('p1');
    expect(state.phase).toBe('ACTION_WINDOW');
  });
});

describe('Chôn Bài', () => {
  it('bí mật xem lá trên cùng rồi chôn vào vị trí tùy ý, hết lượt — bom không nổ', () => {
    const s0 = rig(base(3), { hands: { p1: ['bury'] }, draw: ['exploding_kitten', 'cat_mun', 'cat_beo'], current: 'p1' });
    let r = play(s0, 'p1', 'bury');
    const started = ev(r.events, 'BURY_STARTED')!;
    expect(projectEvent(started, 'p1').data.card).toMatchObject({ cardId: 'exploding_kitten' });
    expect(projectEvent(started, 'p2').data.card).toBeUndefined();
    expect(getPlayerView(r.state, 'p2').defuse).toEqual({ playerId: 'p1', deadline: r.state.defuse!.deadline, kind: 'bury' });
    r = act(r.state, { type: 'DEFUSE_PLACE', playerId: 'p1', position: 2 });
    expect(r.state.drawPile.map((c) => c.cardId)).toEqual(['cat_mun', 'cat_beo', 'exploding_kitten']);
    expect(r.state.currentPlayerId).toBe('p2');
    expect(r.state.players[0].status).toBe('PLAYING');
    expect(ev(r.events, 'KITTEN_REINSERTED')!.data.position).toBeUndefined(); // vị trí bí mật
  });
});

describe('Đào Sâu', () => {
  it('xem lá trên cùng (chỉ mình thấy), bỏ qua thì lấy lá kế tiếp', () => {
    const s0 = rig(base(3), { hands: { p1: ['dig_deeper'] }, draw: ['exploding_kitten', 'skip', 'cat_beo'], current: 'p1' });
    let r = play(s0, 'p1', 'dig_deeper');
    expect(r.state.phase).toBe('AWAITING_DIG');
    expect(getPlayerView(r.state, 'p1').dig!.card).toMatchObject({ cardId: 'exploding_kitten' });
    expect(getPlayerView(r.state, 'p2').dig!.card).toBeUndefined();
    r = act(r.state, { type: 'DIG_CHOICE', playerId: 'p1', take: 'next' });
    expect(handIds(r.state, 'p1')).toEqual(['skip']);
    expect(r.state.drawPile[0].cardId).toBe('exploding_kitten');
    expect(r.state.currentPlayerId).toBe('p2');
  });

  it('hết giờ thì lấy lá trên cùng', () => {
    const s0 = rig(base(3), { hands: { p1: ['dig_deeper'] }, draw: ['cat_mun', 'skip'], current: 'p1' });
    const r = play(s0, 'p1', 'dig_deeper');
    const t = tick(r.state, { rng: seededRng(1), now: r.state.dig!.deadline! + 1 })!;
    expect(handIds(t.state, 'p1')).toEqual(['cat_mun']);
  });
});

describe('Chia Sẻ Tương Lai', () => {
  it('xếp lại 3 lá trên cùng, người kế tiếp được xem đúng thứ tự mới; người khác không thấy', () => {
    const s0 = rig(base(3), { hands: { p1: ['share_the_future'] }, draw: ['cat_mun', 'exploding_kitten', 'cat_beo', 'skip'], current: 'p1' });
    let r = play(s0, 'p1', 'share_the_future');
    expect(r.state.reorder).toMatchObject({ count: 3, shareWith: 'p2' });
    const top = r.state.drawPile.slice(0, 3);
    const order = [top[1], top[0], top[2]].map((c) => c.iid);
    r = act(r.state, { type: 'REORDER_FUTURE', playerId: 'p1', order });
    const seen = r.events.filter((e) => e.type === 'FUTURE_SEEN');
    expect(seen).toHaveLength(1);
    expect(projectEvent(seen[0], 'p2').data.cards).toEqual(r.state.drawPile.slice(0, 3));
    expect(projectEvent(seen[0], 'p3').data.cards).toBeUndefined();
    expect(r.state.drawPile[0].cardId).toBe('exploding_kitten');
  });
});

describe('Đánh Dấu', () => {
  it('một lá trên tay mục tiêu lộ ra cho cả bàn, mất dấu khi lá rời tay', () => {
    const s0 = rig(base(3), { hands: { p1: ['mark', 'favor'], p2: ['skip'] }, draw: ['cat_mun'], current: 'p1' });
    let r = play(s0, 'p1', 'mark', 'p2');
    expect(ev(r.events, 'CARD_MARKED')!.data.card).toMatchObject({ cardId: 'skip' });
    expect(getPlayerView(r.state, 'p3').players.find((p) => p.id === 'p2')!.marked.map((c) => c.cardId)).toEqual(['skip']);
    r = play(r.state, 'p1', 'favor', 'p2');
    r = act(r.state, { type: 'GIVE_FAVOR', playerId: 'p2', cardIid: iidOf(r.state, 'p2', 'skip') });
    expect(getPlayerView(r.state, 'p3').players.every((p) => p.marked.length === 0)).toBe(true);
    expect(r.state.marks).toEqual([]);
  });

  it('người bị Che Mắt vẫn thấy lá bị đánh dấu của mình', () => {
    const s0 = rig(base(3), { hands: { p1: ['mark'], p2: ['skip', 'nope'] }, draw: ['cat_mun'], current: 'p1' });
    const r = play(s0, 'p1', 'mark', 'p2');
    const st = structuredClone(r.state);
    st.blinded = ['p2'];
    const hand = getPlayerView(st, 'p2').hand;
    expect(hand.filter((c) => c.cardId !== '__hidden')).toHaveLength(1);
  });
});

describe('Dọn Rác', () => {
  it('mọi người bỏ 1 lá úp, xáo vào cọc; lượt người đánh tiếp tục', () => {
    const s0 = rig(base(3), { hands: { p1: ['garbage_collection', 'skip'], p2: ['cat_mun'], p3: ['nope', 'favor'] }, draw: ['cat_beo'], current: 'p1' });
    const total = allCards(s0).length;
    let r = play(s0, 'p1', 'garbage_collection');
    expect(r.state.phase).toBe('AWAITING_GARBAGE');
    expect(r.state.garbage!.waiting).toEqual(['p1', 'p2', 'p3']);
    r = act(r.state, { type: 'GIVE_GARBAGE', playerId: 'p2', cardIid: iidOf(r.state, 'p2', 'cat_mun') });
    expect(() => act(r.state, { type: 'GIVE_GARBAGE', playerId: 'p2', cardIid: 'x' })).toThrow();
    r = act(r.state, { type: 'GIVE_GARBAGE', playerId: 'p3', cardIid: iidOf(r.state, 'p3', 'favor') });
    expect(allCards(r.state)).toHaveLength(total);
    r = act(r.state, { type: 'GIVE_GARBAGE', playerId: 'p1', cardIid: iidOf(r.state, 'p1', 'skip') });
    expect(types(r.events)).toContain('GARBAGE_COLLECTED');
    expect(r.state.drawPile).toHaveLength(4);
    expect(r.state.phase).toBe('ACTION_WINDOW');
    expect(r.state.currentPlayerId).toBe('p1');
    expect(allCards(r.state)).toHaveLength(total);
  });

  it('hết giờ: ai chưa bỏ thì bị lấy ngẫu nhiên; bỏ Giữ Boom khi đang ôm bom thì bom theo vào cọc', () => {
    const s0 = rig(base(3), { hands: { p1: ['garbage_collection'], p2: ['hold_bomb', 'exploding_kitten'], p3: ['nope'] }, draw: ['cat_beo'], current: 'p1' });
    let r = play(s0, 'p1', 'garbage_collection');
    r = act(r.state, { type: 'GIVE_GARBAGE', playerId: 'p2', cardIid: iidOf(r.state, 'p2', 'hold_bomb') });
    expect(handIds(r.state, 'p2')).toEqual([]);
    const t = tick(r.state, { rng: seededRng(2), now: r.state.garbage!.deadline! + 1 })!;
    expect(t.state.phase).toBe('ACTION_WINDOW');
    expect(handIds(t.state, 'p3')).toEqual([]);
    expect(t.state.drawPile.map((c) => c.cardId).sort()).toEqual(['cat_beo', 'exploding_kitten', 'hold_bomb', 'nope']);
  });
});

describe('Lá mèo thường', () => {
  it('chỉ vào ván khi bật combo', () => {
    const inGame = (rules = {}) => {
      const s = newGame(4, rules).state;
      return [...s.drawPile, ...s.players.flatMap((p) => p.hand)].filter((c) => c.cardId.startsWith('cat_')).length;
    };
    expect(inGame()).toBe(0);
    expect(inGame({ combos: { pair: true, threeOfAKind: true } })).toBeGreaterThan(0);
  });
});

describe('Lộ Thiên Cơ', () => {
  it('cả bàn cùng thấy 3 lá trên cùng, thứ tự giữ nguyên', () => {
    const s0 = rig(base(3), { hands: { p1: ['reveal_future'] }, draw: ['cat_mun', 'exploding_kitten', 'cat_beo', 'skip'], current: 'p1' });
    const r = play(s0, 'p1', 'reveal_future');
    const seen = ev(r.events, 'FUTURE_SEEN')!;
    for (const pid of ['p1', 'p2', 'p3']) expect(projectEvent(seen, pid).data.cards).toHaveLength(3);
    expect(r.state.drawPile.map((c) => c.cardId)).toEqual(['cat_mun', 'exploding_kitten', 'cat_beo', 'skip']);
    expect(r.state.currentPlayerId).toBe('p1');
  });
});

describe('Xáo Bài Ngay', () => {
  it('đánh được trong lượt người khác; xong thì người đang có lượt chơi tiếp', () => {
    const s0 = rig(base(3), { hands: { p2: ['shuffle_now'] }, draw: ['exploding_kitten', 'cat_mun', 'cat_beo', 'skip', 'nope'], current: 'p1' });
    s0.knownTopBombs = 1;
    const r = play(s0, 'p2', 'shuffle_now');
    expect(types(r.events)).toContain('DECK_SHUFFLED');
    expect(ev(r.events, 'CARD_PLAYED')!.data.outOfTurn).toBe(true);
    expect(r.state.currentPlayerId).toBe('p1');
    expect(r.state.phase).toBe('ACTION_WINDOW');
    expect(r.state.knownTopBombs).toBe(0);
  });

  it('lá thường thì không đánh được ngoài lượt; ngoài lượt cũng không đánh được lúc đang chờ lựa chọn', () => {
    const s0 = rig(base(3), { hands: { p2: ['shuffle', 'shuffle_now'], p1: ['favor'] }, draw: ['cat_mun'], current: 'p1' });
    expect(() => play(s0, 'p2', 'shuffle')).toThrow(/Chưa đến lượt/);
    const r = play(s0, 'p1', 'favor', 'p2');
    expect(r.state.phase).toBe('AWAITING_FAVOR');
    expect(() => play(r.state, 'p2', 'shuffle_now')).toThrow(/pha hiện tại/);
  });

  it('bị Chặn được (kể cả bởi người đang có lượt)', () => {
    const s0 = rig(newGame(3, { nope: { enabled: true, reactionWindowMs: 3000 } }).state, { hands: { p1: ['nope'], p2: ['shuffle_now'] }, draw: ['cat_mun', 'cat_beo'], current: 'p1' });
    let r = play(s0, 'p2', 'shuffle_now');
    expect(r.state.phase).toBe('REACTION_WINDOW');
    r = act(r.state, { type: 'NOPE', playerId: 'p1', cardIid: iidOf(r.state, 'p1', 'nope') });
    const t = tick(r.state, { rng: seededRng(1), now: r.state.pending!.deadline + 1 })!;
    expect(types(t.events)).not.toContain('DECK_SHUFFLED');
    expect(t.state.currentPlayerId).toBe('p1');
  });
});

describe('Thấu Thị', () => {
  it('người khác dùng khi bom đang đập → biết vị trí Mèo Nổ được đặt lại; người thứ ba không biết', () => {
    const s0 = rig(base(3, { timeouts: { bombMs: 7000 } }), { hands: { p1: ['defuse'], p2: ['clairvoyance'] }, draw: ['exploding_kitten', 'cat_mun', 'cat_beo'], current: 'p1' });
    let r = act(s0, { type: 'DRAW', playerId: 'p1' });
    expect(() => play(r.state, 'p1', 'defuse')).toThrow();
    r = play(r.state, 'p2', 'clairvoyance');
    expect(getPlayerView(r.state, 'p2').watching).toBe(true);
    expect(() => act(r.state, { type: 'PLAY_CARD', playerId: 'p2', cardIid: 'x' })).toThrow();
    r = act(r.state, { type: 'DEFUSE', playerId: 'p1' });
    r = act(r.state, { type: 'DEFUSE_PLACE', playerId: 'p1', position: 1 });
    const ins = ev(r.events, 'KITTEN_REINSERTED')!;
    expect(projectEvent(ins, 'p2').data).toMatchObject({ position: 1, watched: true });
    expect(projectEvent(ins, 'p3').data.position).toBeUndefined();
    expect(r.state.clairvoyants).toEqual([]);
  });

  it('không dùng được lúc bình thường hoặc cho bom của chính mình', () => {
    const s0 = rig(base(3, { timeouts: { bombMs: 7000 } }), { hands: { p1: ['clairvoyance', 'defuse'] }, draw: ['exploding_kitten', 'cat_mun'], current: 'p1' });
    expect(() => play(s0, 'p1', 'clairvoyance')).toThrow(/có người đang gỡ/);
    const r = act(s0, { type: 'DRAW', playerId: 'p1' });
    expect(() => play(r.state, 'p1', 'clairvoyance')).toThrow(/chính mình/);
  });
});

describe('Tráo Tay', () => {
  it('đổi toàn bộ bài trên tay (kể cả bom đang ôm và Giữ Boom)', () => {
    const s0 = rig(base(3), { hands: { p1: ['swap_hands', 'skip'], p2: ['hold_bomb', 'exploding_kitten', 'nope'] }, draw: ['cat_mun'], current: 'p1' });
    const r = play(s0, 'p1', 'swap_hands', 'p2');
    expect(handIds(r.state, 'p1').sort()).toEqual(['exploding_kitten', 'hold_bomb', 'nope']);
    expect(handIds(r.state, 'p2')).toEqual(['skip']);
    expect(ev(r.events, 'HANDS_SWAPPED')!.data).toMatchObject({ actorCount: 3, targetCount: 1 });
    expect(r.state.phase).toBe('ACTION_WINDOW');
  });
});

describe('Mèo Thần', () => {
  it('hóa thân thành lá được chọn (dùng đúng tham số của lá đó)', () => {
    const s0 = rig(base(3), { hands: { p1: ['godcat'] }, draw: ['cat_mun', 'cat_beo'], current: 'p1' });
    const r = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'godcat'), asCardId: 'attack_2' });
    expect(ev(r.events, 'CARD_PLAYED')!.data).toMatchObject({ cardId: 'godcat', asCardId: 'attack_2' });
    expect(r.state.currentPlayerId).toBe('p2');
    expect(r.state.turnsRemaining).toBe(2);
  });

  it('hóa thân thành lá cần chọn người; không hóa thành Gỡ Boom / Chặn / chính nó', () => {
    const s0 = rig(base(3), { hands: { p1: ['godcat'], p2: ['skip'] }, draw: ['cat_mun'], current: 'p1' });
    const iid = iidOf(s0, 'p1', 'godcat');
    expect(() => act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iid })).toThrow(/hóa thân/);
    for (const bad of ['defuse', 'nope', 'godcat', 'clairvoyance']) expect(() => act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iid, asCardId: bad })).toThrow();
    const r = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iid, asCardId: 'favor', targetId: 'p2' });
    expect(r.state.phase).toBe('AWAITING_FAVOR');
  });
});

describe('Rời ván khi đang chờ Chặn lá đánh ngoài lượt', () => {
  it('người đánh Xáo Bài Ngay rời ván → hủy, người đang có lượt chơi tiếp (không kẹt ván)', () => {
    const s0 = rig(newGame(3, { nope: { enabled: true, reactionWindowMs: 3000 } }).state, { hands: { p2: ['shuffle_now'] }, draw: ['cat_mun', 'cat_beo'], current: 'p1' });
    let r = play(s0, 'p2', 'shuffle_now');
    expect(r.state.phase).toBe('REACTION_WINDOW');
    r = act(r.state, { type: 'LEAVE', playerId: 'p2' });
    expect(r.state.phase).toBe('ACTION_WINDOW');
    expect(r.state.pending).toBeNull();
    expect(r.state.currentPlayerId).toBe('p1');
  });
});

describe('Độ thông minh của máy', () => {
  it('Hủy diệt: máy nhìn lén 1 lá trên cùng là bom → tránh rút; sau đó phải hồi chiêu', async () => {
    const { botPeek, chooseBotAction, observeEvent, BOT_PEEK_COOLDOWN } = await import('../src');
    const s0 = rig(base(3, { botLevel: 'brutal' }), { hands: { p1: ['skip', 'skip', 'defuse'] }, draw: ['exploding_kitten', 'cat_mun'], current: 'p1' });
    expect(botPeek(s0)!.map((c) => c.cardId)).toEqual(['exploding_kitten']); // chỉ 1 lá
    const mem = {};
    const a = chooseBotAction(getPlayerView(s0, 'p1'), seededRng(1), mem, botPeek(s0));
    expect(a).toMatchObject({ type: 'PLAY_CARD', cardIid: iidOf(s0, 'p1', 'skip') });
    expect(mem).toMatchObject({ peekCooldown: BOT_PEEK_COOLDOWN });
    // Đang hồi chiêu: lá vừa thấy bị xáo mất → không được nhìn lại
    observeEvent(mem, { type: 'DECK_SHUFFLED', data: {} }, 'p1');
    chooseBotAction(getPlayerView(s0, 'p1'), seededRng(1), mem, botPeek(s0));
    expect(mem).toMatchObject({ peekCooldown: BOT_PEEK_COOLDOWN, future: undefined });
    // Qua đủ số lượt của chính bot thì được nhìn lại
    for (let i = 0; i < BOT_PEEK_COOLDOWN; i++) observeEvent(mem, { type: 'TURN_STARTED', data: { playerId: 'p1' } }, 'p1');
    chooseBotAction(getPlayerView(s0, 'p1'), seededRng(1), mem, botPeek(s0));
    expect(mem).toMatchObject({ future: { cardIds: ['exploding_kitten'] } });
    expect(botPeek(base(3, { botLevel: 'hard' }))).toBeUndefined();
  });
});
