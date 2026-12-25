import { describe, expect, it } from 'vitest';
import { chooseBotAction, getPlayerView, observeEvent, projectEvent, seededRng, type BotMemory } from '../src';
import { act, advance, ev, handIds, iidOf, newGame, rig, types } from './helpers';

const base = (n = 3, rules = {}) => newGame(n, { nope: { enabled: false }, ...rules }).state;
const play = (s: Parameters<typeof act>[0], pid: string, cardId: string) => act(s, { type: 'PLAY_CARD', playerId: pid, cardIid: iidOf(s, pid, cardId) });

describe('Đổi Chiều (reverse)', () => {
  it('đảo chiều vòng chơi và kết thúc lượt không rút', () => {
    const s0 = rig(base(4), { hands: { p1: ['reverse'] }, draw: ['cat_mun', 'cat_beo', 'cat_xiem'], current: 'p1' });
    let { state, events } = play(s0, 'p1', 'reverse');
    expect(state.turnDirection).toBe(-1);
    expect(state.currentPlayerId).toBe('p4'); // ngược chiều: p1 → p4
    expect(state.drawPile).toHaveLength(3);
    expect(ev(events, 'ACTION_RESOLVED')!.data.turnDirection).toBe(-1);
    ({ state } = act(state, { type: 'DRAW', playerId: 'p4' }));
    expect(state.currentPlayerId).toBe('p3');
    expect(getPlayerView(state, 'p2').turnDirection).toBe(-1);
  });

  it('đánh lần nữa → trở lại chiều xuôi', () => {
    const s0 = rig(base(4), { hands: { p1: ['reverse'], p4: ['reverse'] }, draw: ['cat_mun'], current: 'p1' });
    let { state } = play(s0, 'p1', 'reverse');
    ({ state } = play(state, 'p4', 'reverse'));
    expect(state.turnDirection).toBe(1);
    expect(state.currentPlayerId).toBe('p1');
  });

  it('bỏ qua người đã bị loại theo chiều ngược', () => {
    const s0 = rig(base(4), { hands: { p1: ['reverse'] }, draw: ['cat_mun'], current: 'p1' });
    s0.players[3].status = 'ELIMINATED';
    const { state } = play(s0, 'p1', 'reverse');
    expect(state.currentPlayerId).toBe('p3');
  });

  it('đang bị Vả (2 lượt) → chỉ bỏ 1 lượt, chiều vẫn đổi', () => {
    const s0 = rig(base(3), { hands: { p1: ['reverse'] }, draw: ['cat_mun', 'cat_beo'], current: 'p1' });
    s0.turnsRemaining = 2;
    s0.underAttack = true;
    let { state } = play(s0, 'p1', 'reverse');
    expect(state.currentPlayerId).toBe('p1');
    expect(state.turnsRemaining).toBe(1);
    ({ state } = act(state, { type: 'DRAW', playerId: 'p1' }));
    expect(state.currentPlayerId).toBe('p3');
  });

  it('2 người: giống Qua Lượt', () => {
    const s0 = rig(base(2), { hands: { p1: ['reverse'] }, draw: ['cat_mun'], current: 'p1' });
    const { state } = play(s0, 'p1', 'reverse');
    expect(state.currentPlayerId).toBe('p2');
  });

  it('Vả sau khi đổi chiều đánh vào người kế tiếp theo chiều mới', () => {
    const s0 = rig(base(4), { hands: { p1: ['reverse'], p4: ['attack_2'] }, draw: ['cat_mun'], current: 'p1' });
    let { state } = play(s0, 'p1', 'reverse');
    ({ state } = play(state, 'p4', 'attack_2'));
    expect(state.currentPlayerId).toBe('p3');
    expect(state.turnsRemaining).toBe(2);
  });

  it('bị Chặn thì chiều không đổi', () => {
    const s0 = rig(newGame(3, { nope: { enabled: true, reactionWindowMs: 3000 } }).state, { hands: { p1: ['reverse'], p2: ['nope'] }, draw: ['cat_mun'], current: 'p1' });
    let { state } = play(s0, 'p1', 'reverse');
    ({ state } = act(state, { type: 'NOPE', playerId: 'p2', cardIid: iidOf(state, 'p2', 'nope') }));
    ({ state } = advance(state));
    expect(state.turnDirection).toBe(1);
    expect(state.currentPlayerId).toBe('p1');
  });
});

describe('Rút Lá Đít (draw_bottom)', () => {
  it('rút lá dưới cùng rồi chuyển lượt; lá trên cùng giữ nguyên', () => {
    const s0 = rig(base(), { hands: { p1: ['draw_bottom'] }, draw: ['exploding_kitten', 'cat_beo', 'skip'], current: 'p1' });
    const { state, events } = play(s0, 'p1', 'draw_bottom');
    expect(handIds(state, 'p1')).toEqual(['skip']);
    expect(state.drawPile.map((c) => c.cardId)).toEqual(['exploding_kitten', 'cat_beo']);
    expect(state.currentPlayerId).toBe('p2');
    const drawn = ev(events, 'CARD_DRAWN')!;
    expect(drawn.data.fromBottom).toBe(true);
    expect(projectEvent(drawn, 'p2').data).not.toHaveProperty('card');
    expect(projectEvent(drawn, 'p1').data.card).toMatchObject({ cardId: 'skip' });
  });

  it('lá dưới cùng là Mèo Nổ, có Gỡ Boom → đặt lại', () => {
    const s0 = rig(base(), { hands: { p1: ['draw_bottom', 'defuse'] }, draw: ['cat_beo', 'exploding_kitten'], current: 'p1' });
    let { state, events } = play(s0, 'p1', 'draw_bottom');
    expect(types(events)).toContain('DEFUSE_USED');
    expect(ev(events, 'EXPLODING_KITTEN_REVEALED')!.data.fromBottom).toBe(true);
    expect(state.phase).toBe('DEFUSE_PLACEMENT');
    ({ state } = act(state, { type: 'DEFUSE_PLACE', playerId: 'p1', position: 0 }));
    expect(state.drawPile.map((c) => c.cardId)).toEqual(['exploding_kitten', 'cat_beo']);
    expect(state.currentPlayerId).toBe('p2');
  });

  it('lá dưới cùng là Mèo Nổ, không có Gỡ Boom → bị loại', () => {
    const s0 = rig(base(), { hands: { p1: ['draw_bottom', 'cat_mun'] }, draw: ['cat_beo', 'exploding_kitten'], current: 'p1' });
    const { state } = play(s0, 'p1', 'draw_bottom');
    expect(state.players[0].status).toBe('ELIMINATED');
    expect(state.currentPlayerId).toBe('p2');
  });

  it('đang bị Vả: chỉ tiêu hao 1 lượt', () => {
    const s0 = rig(base(), { hands: { p1: ['draw_bottom'] }, draw: ['cat_beo', 'cat_mun'], current: 'p1' });
    s0.turnsRemaining = 2;
    s0.underAttack = true;
    const { state } = play(s0, 'p1', 'draw_bottom');
    expect(state.currentPlayerId).toBe('p1');
    expect(state.turnsRemaining).toBe(1);
  });

  it('luật tùy chọn reshuffleDiscard: chồng rút hết → xáo lại chồng bỏ rồi rút', () => {
    const s0 = rig(base(3, { emptyDrawPile: 'reshuffleDiscard' }), { hands: { p1: ['draw_bottom'] }, draw: [], discard: ['skip', 'cat_mun'], current: 'p1' });
    const { state, events } = play(s0, 'p1', 'draw_bottom');
    expect(types(events)).toContain('DISCARD_RESHUFFLED');
    expect(handIds(state, 'p1')).toHaveLength(1);
  });

  it('bot nhớ Tiên Tri: rút từ đáy không làm lệch trí nhớ các lá trên cùng', () => {
    const mem: BotMemory = { future: { cardIds: ['exploding_kitten', 'cat_mun'], drawPileCount: -1 } };
    observeEvent(mem, { type: 'CARD_DRAWN', data: { playerId: 'p2', fromBottom: true } }, 'p1');
    expect(mem.future!.cardIds).toEqual(['exploding_kitten', 'cat_mun']);
    observeEvent(mem, { type: 'CARD_DRAWN', data: { playerId: 'p2' } }, 'p1');
    expect(mem.future!.cardIds).toEqual(['cat_mun']);
  });

  it('bot biết lá trên là Mèo Nổ sẽ dùng Rút Lá Đít để né', () => {
    const s0 = rig(base(), { hands: { p1: ['draw_bottom', 'cat_mun'] }, draw: ['exploding_kitten', 'cat_beo'], current: 'p1' });
    const a = chooseBotAction(getPlayerView(s0, 'p1'), seededRng(1), { future: { cardIds: ['exploding_kitten', 'cat_beo'], drawPileCount: -1 } });
    expect(a).toMatchObject({ type: 'PLAY_CARD', cardIid: iidOf(s0, 'p1', 'draw_bottom') });
  });
});

describe('Vả (attack) theo tham số lá', () => {
  it('params.extraTurns của lá ghi đè luật chung (ví dụ lá tùy biến "Vả 2 Cái")', () => {
    const s0 = rig(base(), { hands: { p1: ['attack_2'] }, draw: ['cat_mun'], current: 'p1' });
    s0.config.definitions = s0.config.definitions.map((d) => (d.id === 'attack_2' ? { ...d, params: { extraTurns: 3 } } : d));
    const { state } = play(s0, 'p1', 'attack_2');
    expect(state.turnsRemaining).toBe(3);
  });
});

import { botPauseAfter, botThinkRange } from '../src';
describe('nhịp độ bot', () => {
  it('chờ lâu nhất theo hiệu ứng lớn nhất trong lô event', () => {
    expect(botPauseAfter([])).toBe(0);
    expect(botPauseAfter([{ type: 'CARD_DRAWN' }, { type: 'TURN_STARTED' }])).toBe(700);
    expect(botPauseAfter([{ type: 'CARD_PLAYED' }, { type: 'ACTION_PENDING' }])).toBe(1300);
    expect(botPauseAfter([{ type: 'EXPLODING_KITTEN_REVEALED' }, { type: 'DEFUSE_USED' }])).toBe(1600);
    expect(botPauseAfter([{ type: 'BOMB_EXPLODED' }, { type: 'PLAYER_ELIMINATED' }])).toBe(2000);
    const [min, max] = botThinkRange('REACTION_WINDOW');
    expect(max).toBeLessThan(4000); // luôn kịp phản hồi trong cửa sổ Chặn mặc định
    expect(min).toBeGreaterThan(0);
  });
});

describe('Qua Hết Lượt (skip_all)', () => {
  it('đang bị Vả 5 cái → bỏ hết 5 lượt, người kế tiếp chơi 1 lượt bình thường', () => {
    const s0 = rig(base(3), { hands: { p1: ['skip_all', 'skip'] }, draw: ['cat_mun', 'cat_beo', 'cat_xiem'], current: 'p1' });
    s0.turnsRemaining = 5;
    s0.underAttack = true;
    const pile = s0.drawPile.length;
    const { state, events } = play(s0, 'p1', 'skip_all');
    expect(ev(events, 'ACTION_RESOLVED')!.data.skippedTurns).toBe(5);
    expect(state.currentPlayerId).toBe('p2');
    expect(state.turnsRemaining).toBe(1);
    expect(state.underAttack).toBe(false);
    expect(state.drawPile).toHaveLength(pile); // không rút lá nào
    expect(handIds(state, 'p1')).toEqual(['skip']);
  });

  it('Qua Lượt thường chỉ bỏ 1 lượt khi đang bị Vả', () => {
    const s0 = rig(base(3), { hands: { p1: ['skip'] }, draw: ['cat_mun'], current: 'p1' });
    s0.turnsRemaining = 5;
    s0.underAttack = true;
    const { state } = play(s0, 'p1', 'skip');
    expect(state.currentPlayerId).toBe('p1');
    expect(state.turnsRemaining).toBe(4);
  });

  it('không bị Vả: như Qua Lượt', () => {
    const s0 = rig(base(3), { hands: { p1: ['skip_all'] }, draw: ['cat_mun'], current: 'p1' });
    const { state } = play(s0, 'p1', 'skip_all');
    expect(state.currentPlayerId).toBe('p2');
    expect(state.turnsRemaining).toBe(1);
  });

  it('bị Chặn thì vẫn phải chơi đủ các lượt', () => {
    const s0 = rig(newGame(3, { nope: { enabled: true, reactionWindowMs: 3000 } }).state, { hands: { p1: ['skip_all'], p2: ['nope'] }, draw: ['cat_mun'], current: 'p1' });
    s0.turnsRemaining = 3;
    s0.underAttack = true;
    let { state } = play(s0, 'p1', 'skip_all');
    ({ state } = act(state, { type: 'NOPE', playerId: 'p2', cardIid: iidOf(state, 'p2', 'nope') }));
    state = advance(state).state;
    expect(state.currentPlayerId).toBe('p1');
    expect(state.turnsRemaining).toBe(3);
  });

  it('bot đang nợ nhiều lượt thì dùng Qua Hết Lượt', () => {
    const s0 = rig(base(3), { hands: { p1: ['skip_all', 'defuse'] }, draw: ['exploding_kitten', 'cat_beo'], current: 'p1' });
    s0.turnsRemaining = 4;
    s0.underAttack = true;
    s0.knownTopBombs = 1; // ai cũng biết lá trên cùng là bom
    const a = chooseBotAction(getPlayerView(s0, 'p1'), seededRng(1));
    expect(a).toMatchObject({ type: 'PLAY_CARD', cardIid: iidOf(s0, 'p1', 'skip_all') });
  });
});
