import { describe, expect, it } from 'vitest';
import { chooseBotAction, getPlayerView, projectEvent, seededRng, tick } from '../src';
import { act, ev, hand, handIds, iidOf, newGame, rig, types } from './helpers';

const base = (n = 3, rules = {}) => newGame(n, { nope: { enabled: false }, ...rules }).state;
const blind = (s: Parameters<typeof act>[0], target = 'p2') => act(s, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s, 'p1', 'blindfold'), targetId: target });

describe('Che Mắt', () => {
  it('úp toàn bộ bài trên tay mục tiêu (giữ thứ tự), không lộ tên lá', () => {
    const s0 = rig(base(), { hands: { p1: ['blindfold'], p2: ['defuse', 'skip', 'nope', 'hold_bomb'] }, draw: ['cat_mun', 'cat_beo'], current: 'p1' });
    const { state, events } = blind(s0);
    expect(types(events)).toEqual(['CARD_PLAYED', 'ACTION_RESOLVED', 'PLAYER_BLINDED']);
    expect(state.blinded).toEqual(['p2']);
    const v2 = getPlayerView(state, 'p2');
    expect(v2.hand.map((c) => c.iid)).toEqual(hand(state, 'p2').map((c) => c.iid)); // cùng thứ tự
    expect(v2.hand.every((c) => c.cardId === '__hidden')).toBe(true);
    const json = JSON.stringify(v2.hand);
    for (const id of ['defuse', 'skip', 'nope', 'hold_bomb']) expect(json).not.toContain(id);
    expect(v2.blinded).toEqual(['p2']);
    // người khác vẫn thấy bài của mình bình thường; ai cũng biết p2 bị che
    expect(getPlayerView(state, 'p3').blinded).toEqual(['p2']);
    expect(getPlayerView(state, 'p1').hand.every((c) => c.cardId !== '__hidden')).toBe(true);
    expect(state.currentPlayerId).toBe('p1'); // không kết thúc lượt người đánh
  });

  it('không che được chính mình; mục tiêu phải còn trong ván', () => {
    const s0 = rig(base(), { hands: { p1: ['blindfold'] }, draw: ['cat_mun'], current: 'p1' });
    expect(() => blind(s0, 'p1')).toThrow(/chính mình/);
    const dead = structuredClone(s0);
    dead.players[1].status = 'ELIMINATED';
    expect(() => blind(dead, 'p2')).toThrow(/không còn trong ván/);
  });

  it('lá rút được trong lúc bị che không được tiết lộ; hết lượt của người bị che thì hết che', () => {
    const s0 = rig(base(), { hands: { p1: ['blindfold'], p2: ['skip'] }, draw: ['cat_mun', 'cat_beo', 'cat_xiem'], current: 'p1' });
    let { state } = blind(s0);
    ({ state } = act(state, { type: 'DRAW', playerId: 'p1' })); // p1 hết lượt → p2 vẫn bị che
    expect(state.blinded).toEqual(['p2']);
    const r = act(state, { type: 'DRAW', playerId: 'p2' });
    const drawn = ev(r.events, 'CARD_DRAWN')!;
    expect(projectEvent(drawn, 'p2').data).not.toHaveProperty('card');
    expect(projectEvent(drawn, 'p2').data.hidden).toBe(true);
    expect(types(r.events)).toContain('PLAYER_UNBLINDED');
    expect(r.state.blinded).toEqual([]);
    expect(getPlayerView(r.state, 'p2').hand.map((c) => c.cardId).sort()).toEqual(['cat_beo', 'skip']);
  });

  it('bị che mắt thì lá nào cũng đánh được: lá có tác dụng thì có hiệu lực, lá không dùng được (Gỡ Boom…) thì bị phí', () => {
    const s0 = rig(base(), { hands: { p1: ['blindfold', 'cat_mun'], p2: ['defuse', 'skip'] }, draw: ['cat_mun', 'cat_beo'], current: 'p1' });
    let { state } = blind(s0);
    ({ state } = act(state, { type: 'DRAW', playerId: 'p1' }));
    const [first, second] = getPlayerView(state, 'p2').hand;
    const w = act(state, { type: 'PLAY_CARD', playerId: 'p2', cardIid: first.iid });
    expect(ev(w.events, 'CARD_PLAYED')!.data).toMatchObject({ cardId: 'defuse', wasted: true });
    expect(handIds(w.state, 'p2')).toEqual(['skip']);
    expect(w.state.discardPile.map((c) => c.cardId)).toContain('defuse');
    expect(w.state.currentPlayerId).toBe('p2'); // phí lá không kết thúc lượt
    const r = act(w.state, { type: 'PLAY_CARD', playerId: 'p2', cardIid: second.iid });
    expect(r.state.currentPlayerId).toBe('p3');
    // người không bị che vẫn không đánh được Gỡ Boom
    const s1 = rig(base(), { hands: { p1: ['defuse'] }, draw: ['cat_mun'], current: 'p1' });
    expect(() => act(s1, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s1, 'p1', 'defuse') })).toThrow(/Không thể đánh/);
  });

  it('đánh mò trúng quả bom đang ôm → bom quay lại cọc, không nổ', () => {
    const s0 = rig(base(), { hands: { p1: ['blindfold'], p2: ['hold_bomb', 'exploding_kitten', 'skip'] }, draw: ['cat_mun', 'cat_beo'], current: 'p1' });
    let { state } = blind(s0);
    ({ state } = act(state, { type: 'DRAW', playerId: 'p1' }));
    const bombIid = iidOf(state, 'p2', 'exploding_kitten');
    const r1 = act(state, { type: 'PLAY_CARD', playerId: 'p2', cardIid: bombIid });
    expect(ev(r1.events, 'CARD_PLAYED')!.data).toMatchObject({ wasted: true, returnedToPile: true });
    expect(r1.state.drawPile.some((c) => c.iid === bombIid)).toBe(true);
    expect(r1.state.players[1].status).toBe('PLAYING');
  });

  describe('đánh mò mất Giữ Boom khi đang ôm bom → bom đập, phải mò đúng Gỡ Boom', () => {
    const setup = () => {
      const s0 = rig(base(3, { timeouts: { bombMs: 7000 } }), {
        hands: { p1: ['blindfold'], p2: ['hold_bomb', 'exploding_kitten', 'skip', 'defuse', 'nope'] },
        draw: ['cat_mun', 'cat_beo', 'cat_xiem'],
        current: 'p1',
      });
      let { state } = blind(s0);
      ({ state } = act(state, { type: 'DRAW', playerId: 'p1' }));
      const bombIid = iidOf(state, 'p2', 'exploding_kitten');
      const r = act(state, { type: 'PLAY_CARD', playerId: 'p2', cardIid: iidOf(state, 'p2', 'hold_bomb') });
      return { ...r, bombIid };
    };

    it('bom lộ ra và đập trên avatar; người bị che không được biết mình có Gỡ Boom', () => {
      const { state, events, bombIid } = setup();
      expect(types(events)).toEqual(['CARD_PLAYED', 'EXPLODING_KITTEN_REVEALED']);
      expect(ev(events, 'EXPLODING_KITTEN_REVEALED')!.data).toMatchObject({ playerId: 'p2', reason: 'unprotected' });
      expect(state.phase).toBe('BOMB_TICKING');
      expect(state.bomb!.kitten.iid).toBe(bombIid);
      expect(handIds(state, 'p2')).toEqual(['skip', 'defuse', 'nope']);
      expect(getPlayerView(state, 'p2').bomb!.canDefuse).toBeFalsy();
      expect(() => act(state, { type: 'DEFUSE', playerId: 'p2' })).toThrow(/chọn một lá/);
    });

    it('chọn sai lá → lá bị phí, bom vẫn đập; chọn trúng Gỡ Boom → được đặt bom lại, lượt tiếp tục', () => {
      let { state } = setup();
      const wrong = act(state, { type: 'DEFUSE', playerId: 'p2', cardIid: iidOf(state, 'p2', 'skip') });
      expect(ev(wrong.events, 'CARD_PLAYED')!.data).toMatchObject({ wasted: true, cardId: 'skip' });
      expect(wrong.state.phase).toBe('BOMB_TICKING');
      expect(handIds(wrong.state, 'p2')).toEqual(['defuse', 'nope']);
      state = wrong.state;
      const right = act(state, { type: 'DEFUSE', playerId: 'p2', cardIid: iidOf(state, 'p2', 'defuse') });
      expect(types(right.events)).toContain('DEFUSE_USED');
      expect(right.state.phase).toBe('DEFUSE_PLACEMENT');
      ({ state } = act(right.state, { type: 'DEFUSE_PLACE', playerId: 'p2', position: 0 }));
      expect(state.phase).toBe('ACTION_WINDOW');
      expect(state.currentPlayerId).toBe('p2'); // vẫn là lượt của p2
      expect(state.players[1].status).toBe('PLAYING');
    });

    it('hết giờ mà chưa mò trúng → nổ', () => {
      const { state } = setup();
      const r = act(state, { type: 'DEFUSE', playerId: 'p2', cardIid: iidOf(state, 'p2', 'nope') });
      const t = tick(r.state, { rng: seededRng(1), now: r.state.bomb!.deadline! + 1 })!;
      expect(types(t.events)).toContain('BOMB_EXPLODED');
      expect(t.state.players[1].status).toBe('ELIMINATED');
    });

    it('không bị che mà chọn lá khác Gỡ Boom → bị từ chối', () => {
      const { state } = setup();
      const seen = structuredClone(state);
      seen.blinded = [];
      expect(() => act(seen, { type: 'DEFUSE', playerId: 'p2', cardIid: iidOf(seen, 'p2', 'skip') })).toThrow(/Chỉ lá Gỡ Boom/);
      expect(getPlayerView(seen, 'p2').bomb!.canDefuse).toBe(true);
    });

    it('bot bị che mắt khi bom đập thì mò một lá trên tay', () => {
      const { state } = setup();
      const a = chooseBotAction(getPlayerView(state, 'p2'), seededRng(3));
      expect(a).toMatchObject({ type: 'DEFUSE', playerId: 'p2' });
      expect(handIds(state, 'p2').length).toBeGreaterThan(0);
      expect(state.players[1].hand.some((c) => c.iid === (a as { cardIid: string }).cardIid)).toBe(true);
    });
  });

  it('bị che mắt mà "Chặn" bằng lá khác → lá bị phí, chuỗi Chặn không đổi', () => {
    const s0 = rig(newGame(3, { nope: { enabled: true, reactionWindowMs: 3000 } }).state, { hands: { p1: ['blindfold', 'skip'], p2: ['cat_mun', 'nope'] }, draw: ['cat_mun', 'cat_beo'], current: 'p1' });
    let { state } = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'blindfold'), targetId: 'p2' });
    expect(state.blinded).toEqual(['p2']);
    ({ state } = act(state, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(state, 'p1', 'skip') }));
    expect(state.phase).toBe('REACTION_WINDOW');
    const r = act(state, { type: 'NOPE', playerId: 'p2', cardIid: iidOf(state, 'p2', 'cat_mun') });
    expect(r.state.pending!.nopes).toHaveLength(0);
    expect(r.state.phase).toBe('REACTION_WINDOW');
    expect(handIds(r.state, 'p2')).toEqual(['nope']);
  });

  it('bị Cướp Bài khi đang bị che: đưa mò, không thấy mình đưa lá gì', () => {
    const s0 = rig(base(), { hands: { p1: ['blindfold', 'favor'], p2: ['skip', 'cat_mun'] }, draw: ['cat_mun'], current: 'p1' });
    let { state } = blind(s0);
    ({ state } = act(state, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(state, 'p1', 'favor'), targetId: 'p2' }));
    const r = act(state, { type: 'GIVE_FAVOR', playerId: 'p2', cardIid: getPlayerView(state, 'p2').hand[0].iid });
    const t = ev(r.events, 'CARD_TRANSFERRED')!;
    expect(projectEvent(t, 'p2').data).not.toHaveProperty('card');
    expect(projectEvent(t, 'p1').data.card).toMatchObject({ cardId: 'skip' });
  });

  it('che mắt có hiệu lực ngay, không mở cửa sổ Chặn', () => {
    const s0 = rig(newGame(3, { nope: { enabled: true, reactionWindowMs: 3000 } }).state, { hands: { p1: ['blindfold'], p2: ['nope'] }, draw: ['cat_mun'], current: 'p1' });
    const { state, events } = blind(s0);
    expect(types(events)).toEqual(['CARD_PLAYED', 'ACTION_RESOLVED', 'PLAYER_BLINDED']);
    expect(state.phase).toBe('ACTION_WINDOW');
    expect(state.blinded).toEqual(['p2']);
    expect(() => act(state, { type: 'NOPE', playerId: 'p2', cardIid: iidOf(state, 'p2', 'nope') })).toThrow();
  });

  it('bot bị che mắt thì rút bài; bot có lá Che Mắt có thể dùng', () => {
    const s0 = rig(base(), { hands: { p1: ['blindfold'], p2: ['skip', 'attack_2'] }, draw: ['cat_mun', 'cat_beo'], current: 'p1' });
    let { state } = blind(s0);
    ({ state } = act(state, { type: 'DRAW', playerId: 'p1' }));
    expect(chooseBotAction(getPlayerView(state, 'p2'), seededRng(1))).toEqual({ type: 'DRAW', playerId: 'p2' });
  });
});
