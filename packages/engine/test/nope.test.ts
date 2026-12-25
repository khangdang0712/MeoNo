import { describe, expect, it } from 'vitest';
import { canNope, getPlayerView, type GameState } from '../src';
import { act, advance, ev, hand, iidOf, newGame, rig, T0, types } from './helpers';

const WINDOW = 4000;
const base = (rules = {}) => newGame(3, { nope: { enabled: true, reactionWindowMs: WINDOW }, ...rules }).state;
const nope = (s: GameState, pid: string, extra = {}) =>
  act(s, { type: 'NOPE', playerId: pid, cardIid: iidOf(s, pid, 'nope'), ...extra });

describe('Chặn (Nope)', () => {
  const setup = () =>
    rig(base(), { hands: { p1: ['attack_2', 'nope'], p2: ['nope', 'nope'], p3: ['nope'] }, draw: ['cat_mun', 'cat_beo'], current: 'p1' });

  it('đánh lá có thể bị Chặn → mở cửa sổ phản hồi, chưa giải quyết', () => {
    const s0 = setup();
    const { state, events } = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'attack_2') });
    expect(types(events)).toEqual(['CARD_PLAYED', 'ACTION_PENDING']);
    expect(state.phase).toBe('REACTION_WINDOW');
    expect(state.pending!.deadline).toBe(T0 + 100 + WINDOW);
    expect(state.currentPlayerId).toBe('p1');
    expect(() => act(state, { type: 'DRAW', playerId: 'p1' })).toThrow(/pha hiện tại/);
  });

  it('hết thời gian phản hồi mà không ai Chặn → hành động được giải quyết', () => {
    const s0 = setup();
    const s1 = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'attack_2') }).state;
    expect(advance(s1, s1.pending!.deadline - 1).events).toEqual([]);
    const { state } = advance(s1, s1.pending!.deadline);
    expect(state.currentPlayerId).toBe('p2');
    expect(state.turnsRemaining).toBe(2);
  });

  it('một lá Chặn → hành động gốc bị hủy, người đánh tiếp tục lượt', () => {
    const s0 = setup();
    let { state } = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'attack_2') });
    const r = nope(state, 'p2');
    expect(ev(r.events, 'NOPE_PLAYED')!.data).toMatchObject({ playerId: 'p2', depth: 1, originalCanceled: true });
    expect(r.state.pending!.deadline).toBe(T0 + 100 + WINDOW); // cửa sổ được làm mới
    const done = advance(r.state);
    expect(ev(done.events, 'ACTION_RESOLVED')!.data.canceled).toBe(true);
    state = done.state;
    expect(state.currentPlayerId).toBe('p1');
    expect(state.phase).toBe('ACTION_WINDOW');
    expect(state.discardPile.map((c) => c.cardId)).toEqual(['attack_2', 'nope']);
  });

  it('Chặn của Chặn → hành động gốc vẫn được thực hiện', () => {
    const s0 = setup();
    let { state } = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'attack_2') });
    ({ state } = nope(state, 'p2'));
    const r = nope(state, 'p1');
    expect(ev(r.events, 'NOPE_PLAYED')!.data.originalCanceled).toBe(false);
    ({ state } = advance(r.state));
    expect(state.currentPlayerId).toBe('p2');
    expect(state.turnsRemaining).toBe(2);
  });

  it('chuỗi 3 lá Chặn → hủy', () => {
    const s0 = setup();
    let { state } = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'attack_2') });
    ({ state } = nope(state, 'p2'));
    ({ state } = nope(state, 'p1'));
    ({ state } = nope(state, 'p3'));
    expect(state.pending!.nopes).toHaveLength(3);
    ({ state } = advance(state));
    expect(state.currentPlayerId).toBe('p1');
  });

  it('không thể Chặn lá do chính mình vừa đánh; người khác vẫn được', () => {
    const s0 = setup();
    const { state } = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'attack_2') });
    expect(() => nope(state, 'p1')).toThrow(/chính bạn/);
    const s2 = nope(state, 'p2').state;
    expect(() => nope(s2, 'p2')).toThrow(/chính bạn/);
    expect(canNope(getPlayerView(s2, 'p2'))).toBe(false);
    expect(canNope(getPlayerView(s2, 'p1'))).toBe(true);
  });

  it('Chặn đến trễ (độ sâu chuỗi đã đổi) bị từ chối để không hủy nhầm Chặn của người khác', () => {
    const s0 = setup();
    let { state } = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'attack_2') });
    const seen = { actionId: state.pending!.actionId, depth: 0 };
    ({ state } = nope(state, 'p2', seen)); // p2 Chặn trước
    expect(() => nope(state, 'p3', seen)).toThrow(/đã thay đổi/); // p3 gửi cùng lúc với depth cũ
    expect(state.pending!.nopes).toHaveLength(1);
  });

  it('không có lá Chặn hoặc ngoài cửa sổ thì không Chặn được', () => {
    const s0 = rig(base(), { hands: { p1: ['attack_2'], p2: ['cat_mun'], p3: ['nope'] }, draw: ['cat_mun'], current: 'p1' });
    const { state } = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'attack_2') });
    expect(() => act(state, { type: 'NOPE', playerId: 'p2', cardIid: hand(state, 'p2')[0].iid })).toThrow(/Chỉ lá Chặn/);
    expect(() => nope(s0, 'p3')).toThrow(/pha hiện tại/);
  });

  it('mọi người bỏ qua → đóng cửa sổ sớm', () => {
    const s0 = setup();
    let { state } = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'attack_2') });
    ({ state } = act(state, { type: 'PASS_REACTION', playerId: 'p2' }));
    expect(state.phase).toBe('REACTION_WINDOW');
    expect(getPlayerView(state, 'p2').pending!.youPassed).toBe(true);
    const r = act(state, { type: 'PASS_REACTION', playerId: 'p3' });
    expect(r.state.currentPlayerId).toBe('p2');
    // bỏ qua bị reset khi có lá Chặn mới
    ({ state } = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'attack_2') }));
    ({ state } = act(state, { type: 'PASS_REACTION', playerId: 'p3' }));
    ({ state } = nope(state, 'p2'));
    expect(state.pending!.passed).toEqual([]);
  });

  it('Chặn Xin Bài: mục tiêu không phải đưa bài', () => {
    const s0 = rig(base(), { hands: { p1: ['favor'], p2: ['nope', 'defuse'] }, draw: ['cat_mun'], current: 'p1' });
    let { state } = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'favor'), targetId: 'p2' });
    ({ state } = nope(state, 'p2'));
    ({ state } = advance(state));
    expect(state.phase).toBe('ACTION_WINDOW');
    expect(hand(state, 'p2').map((c) => c.cardId)).toEqual(['defuse']);
  });

  it('tắt Chặn bằng cấu hình → giải quyết ngay, không có cửa sổ', () => {
    const s0 = rig(base({ nope: { enabled: false } }), { hands: { p1: ['attack_2'] }, draw: ['cat_mun'], current: 'p1' });
    const { state } = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'attack_2') });
    expect(state.currentPlayerId).toBe('p2');
    expect(state.pending).toBeNull();
  });
});
