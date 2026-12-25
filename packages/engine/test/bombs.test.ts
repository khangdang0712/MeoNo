import { describe, expect, it } from 'vitest';
import { chooseBotAction, getPlayerView, projectEvent, seededRng } from '../src';
import { act, advance, allCards, ev, hand, handIds, iidOf, newGame, rig, types } from './helpers';

const base = (n = 3, rules = {}) => newGame(n, { nope: { enabled: false }, ...rules }).state;
const count = (ids: string[], id: string) => ids.filter((x) => x === id).length;

describe('Giữ Boom', () => {
  it('rút trúng Mèo Nổ khi có Giữ Boom → ôm bom BÍ MẬT, không nổ, KHÔNG tốn Gỡ Boom, hết lượt', () => {
    const s0 = rig(base(), { hands: { p1: ['hold_bomb', 'defuse'] }, draw: ['exploding_kitten', 'cat_mun', 'exploding_kitten'], current: 'p1' });
    const { state, events } = act(s0, { type: 'DRAW', playerId: 'p1' });
    // người khác chỉ thấy "rút một lá"
    expect(types(events)).toEqual(['CARD_DRAWN', 'TURN_STARTED']);
    const drawn = ev(events, 'CARD_DRAWN')!;
    expect(drawn.data).not.toHaveProperty('card');
    expect(projectEvent(drawn, 'p3').data).not.toHaveProperty('held');
    expect(projectEvent(drawn, 'p1').data).toMatchObject({ held: true, card: { cardId: 'exploding_kitten' } });
    expect(handIds(state, 'p1').sort()).toEqual(['defuse', 'exploding_kitten', 'hold_bomb']);
    expect(state.players[0].status).toBe('PLAYING');
    expect(state.currentPlayerId).toBe('p2');
    expect(state.discardPile).toHaveLength(0);
    // chỉ p1 biết mình đang ôm bom; đồng hồ rủi ro của người khác vẫn tính quả bom đó như còn trong cọc
    expect(getPlayerView(state, 'p1').players[0].heldBombs).toBe(1);
    expect(getPlayerView(state, 'p3').players[0].heldBombs).toBe(0);
    expect(getPlayerView(state, 'p3').bombsInPile).toBe(2);
    expect(getPlayerView(state, 'p1').bombsInPile).toBe(1);
    expect(JSON.stringify(getPlayerView(state, 'p3'))).not.toContain('"held"');
  });

  it('Giữ Boom không thể đánh ra', () => {
    const s0 = rig(base(), { hands: { p1: ['hold_bomb'] }, draw: ['cat_mun'], current: 'p1' });
    expect(() => act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'hold_bomb') })).toThrow(/Không thể đánh/);
  });

  it('mỗi lá Giữ Boom chỉ ôm được 1 bom: quả thứ hai phải Gỡ Boom', () => {
    const s0 = rig(base(), { hands: { p1: ['hold_bomb', 'exploding_kitten', 'defuse'] }, draw: ['exploding_kitten', 'cat_mun'], current: 'p1' });
    const { state, events } = act(s0, { type: 'DRAW', playerId: 'p1' });
    expect(types(events)).toEqual(['EXPLODING_KITTEN_REVEALED', 'DEFUSE_USED']);
    expect(state.phase).toBe('DEFUSE_PLACEMENT');
    expect(count(handIds(state, 'p1'), 'exploding_kitten')).toBe(1);
  });

  it('hai lá Giữ Boom ôm được hai bom', () => {
    const s0 = rig(base(), { hands: { p1: ['hold_bomb', 'hold_bomb', 'exploding_kitten'] }, draw: ['exploding_kitten', 'cat_mun'], current: 'p1' });
    const { state } = act(s0, { type: 'DRAW', playerId: 'p1' });
    expect(count(handIds(state, 'p1'), 'exploding_kitten')).toBe(2);
    expect(state.currentPlayerId).toBe('p2');
  });

  it('quả bom thứ hai, không có Gỡ Boom → nổ; bom đang ôm được trả về chồng rút', () => {
    const s0 = rig(base(), { hands: { p1: ['hold_bomb', 'exploding_kitten', 'cat_beo'] }, draw: ['exploding_kitten', 'cat_mun'], current: 'p1' });
    const total = allCards(s0).length;
    const { state, events } = act(s0, { type: 'DRAW', playerId: 'p1' });
    expect(state.players[0].status).toBe('ELIMINATED');
    // quả bom đang ôm âm thầm quay về cọc, không công bố
    expect(ev(events, 'PLAYER_ELIMINATED')!.data).not.toHaveProperty('bombsReturned');
    expect(count(state.drawPile.map((c) => c.cardId), 'exploding_kitten')).toBe(1);
    expect(count(state.discardPile.map((c) => c.cardId), 'exploding_kitten')).toBe(1);
    expect(allCards(state)).toHaveLength(total);
  });

  it('bị Cướp Bài mất lá Giữ Boom khi đang ôm bom → Gỡ Boom ngoài lượt, xong người đánh chơi tiếp', () => {
    const s0 = rig(base(), { hands: { p1: ['favor'], p2: ['hold_bomb', 'exploding_kitten', 'defuse'] }, draw: ['cat_mun', 'cat_beo'], current: 'p1' });
    let { state } = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'favor'), targetId: 'p2' });
    const r = act(state, { type: 'GIVE_FAVOR', playerId: 'p2', cardIid: iidOf(state, 'p2', 'hold_bomb') });
    state = r.state;
    expect(types(r.events)).toEqual(['CARD_TRANSFERRED', 'EXPLODING_KITTEN_REVEALED', 'DEFUSE_USED']);
    expect(ev(r.events, 'EXPLODING_KITTEN_REVEALED')!.data.reason).toBe('unprotected');
    expect(state.phase).toBe('DEFUSE_PLACEMENT');
    expect(state.defuse).toMatchObject({ playerId: 'p2', resume: 'continue' });
    expect(state.currentPlayerId).toBe('p1');
    const turn = state.turnNumber;
    ({ state } = act(state, { type: 'DEFUSE_PLACE', playerId: 'p2', position: 0 }));
    expect(state.phase).toBe('ACTION_WINDOW');
    expect(state.currentPlayerId).toBe('p1'); // lượt p1 chưa kết thúc
    expect(state.turnNumber).toBe(turn);
    expect(state.drawPile[0].cardId).toBe('exploding_kitten');
    expect(handIds(state, 'p1')).toEqual(['hold_bomb']);
  });

  it('mất Giữ Boom, không có Gỡ Boom → nổ ngoài lượt; người đánh vẫn chơi tiếp', () => {
    const s0 = rig(base(), { hands: { p1: ['favor'], p2: ['hold_bomb', 'exploding_kitten'] }, draw: ['cat_mun'], current: 'p1' });
    let { state } = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'favor'), targetId: 'p2' });
    ({ state } = act(state, { type: 'GIVE_FAVOR', playerId: 'p2', cardIid: iidOf(state, 'p2', 'hold_bomb') }));
    expect(state.players[1].status).toBe('ELIMINATED');
    expect(state.currentPlayerId).toBe('p1');
    expect(state.phase).toBe('ACTION_WINDOW');
  });

  it('người ôm bom "tặng" quả bom cho người Cướp Bài: không có Giữ/Gỡ thì người cướp nổ, mất lượt', () => {
    const s0 = rig(base(), { hands: { p1: ['favor', 'cat_mun'], p2: ['hold_bomb', 'exploding_kitten'] }, draw: ['cat_mun'], current: 'p1' });
    let { state } = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'favor'), targetId: 'p2' });
    const r = act(state, { type: 'GIVE_FAVOR', playerId: 'p2', cardIid: iidOf(state, 'p2', 'exploding_kitten') });
    state = r.state;
    expect(ev(r.events, 'EXPLODING_KITTEN_REVEALED')!.data).toMatchObject({ playerId: 'p1', reason: 'received' });
    expect(state.players[0].status).toBe('ELIMINATED');
    expect(state.currentPlayerId).toBe('p2');
    expect(handIds(state, 'p2')).toEqual(['hold_bomb']);
  });

  it('người cướp có Giữ Boom → âm thầm ôm luôn quả bom nhận được (người ngoài không biết)', () => {
    const s0 = rig(base(), { hands: { p1: ['favor', 'hold_bomb'], p2: ['hold_bomb', 'exploding_kitten'] }, draw: ['cat_mun'], current: 'p1' });
    let { state } = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'favor'), targetId: 'p2' });
    const r = act(state, { type: 'GIVE_FAVOR', playerId: 'p2', cardIid: iidOf(state, 'p2', 'exploding_kitten') });
    expect(types(r.events)).toEqual(['CARD_TRANSFERRED']);
    const t = ev(r.events, 'CARD_TRANSFERRED')!;
    expect(projectEvent(t, 'p1').data.card).toMatchObject({ cardId: 'exploding_kitten' });
    expect(projectEvent(t, 'p3').data).not.toHaveProperty('card');
    expect(r.state.players[0].status).toBe('PLAYING');
    expect(handIds(r.state, 'p1')).toContain('exploding_kitten');
    expect(r.state.currentPlayerId).toBe('p1');
  });

  it('combo cặp cướp ngẫu nhiên trúng Giữ Boom của người đang ôm bom → người đó nổ', () => {
    const s0 = rig(base(3, { combos: { pair: true } }), { hands: { p1: ['cat_mun', 'cat_mun'], p2: ['hold_bomb', 'exploding_kitten'] }, draw: ['cat_beo'], current: 'p1' });
    // Thử nhiều seed tới khi lá bị rút ngẫu nhiên là Giữ Boom
    for (let seed = 1; seed < 50; seed++) {
      const r = act(s0, { type: 'PLAY_COMBO', playerId: 'p1', cardIids: hand(s0, 'p1').map((c) => c.iid), targetId: 'p2' }, undefined, seed);
      const got = handIds(r.state, 'p1');
      if (got.includes('hold_bomb')) {
        expect(r.state.players[1].status).toBe('ELIMINATED');
        return;
      }
      // rút trúng quả bom: p1 không có Giữ/Gỡ → p1 nổ
      expect(r.state.players[0].status).toBe('ELIMINATED');
    }
    throw new Error('không seed nào rút trúng Giữ Boom');
  });

  it('hết giờ đặt bom ngoài lượt → đặt ngẫu nhiên, người đánh chơi tiếp', () => {
    const s0 = rig(base(), { hands: { p1: ['favor'], p2: ['hold_bomb', 'exploding_kitten', 'defuse'] }, draw: ['cat_mun'], current: 'p1' });
    let { state } = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'favor'), targetId: 'p2' });
    ({ state } = act(state, { type: 'GIVE_FAVOR', playerId: 'p2', cardIid: iidOf(state, 'p2', 'hold_bomb') }));
    const t = advance(state, state.defuse!.deadline!);
    expect(t.state.phase).toBe('ACTION_WINDOW');
    expect(t.state.currentPlayerId).toBe('p1');
  });

  it('người đang gỡ bom ngoài lượt rời ván → bom về chồng rút, người đánh chơi tiếp', () => {
    const s0 = rig(base(), { hands: { p1: ['favor'], p2: ['hold_bomb', 'exploding_kitten', 'defuse'] }, draw: ['cat_mun'], current: 'p1' });
    let { state } = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'favor'), targetId: 'p2' });
    ({ state } = act(state, { type: 'GIVE_FAVOR', playerId: 'p2', cardIid: iidOf(state, 'p2', 'hold_bomb') }));
    ({ state } = act(state, { type: 'LEAVE', playerId: 'p2' }));
    expect(state.phase).toBe('ACTION_WINDOW');
    expect(state.currentPlayerId).toBe('p1');
    expect(count(state.drawPile.map((c) => c.cardId), 'exploding_kitten')).toBe(1);
  });

  it('người bị Cướp Bài rời ván → tự đưa lá "an toàn", không đưa bom / Giữ Boom', () => {
    const s0 = rig(base(), { hands: { p1: ['favor'], p2: ['hold_bomb', 'exploding_kitten', 'cat_beo'] }, draw: ['cat_mun'], current: 'p1' });
    let { state } = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'favor'), targetId: 'p2' });
    ({ state } = act(state, { type: 'LEAVE', playerId: 'p2' }));
    expect(handIds(state, 'p1')).toEqual(['cat_beo']);
    expect(state.players[0].status).toBe('PLAYING');
  });

  it('luật tùy chọn reshuffleDiscard: cọc hết → bom đang ôm về cọc, lá Giữ Boom đi kèm bị bỏ; Gỡ/Giữ Boom đã dùng không được xáo lại', () => {
    const s0 = rig(base(3, { emptyDrawPile: 'reshuffleDiscard' }), {
      hands: { p1: [], p2: ['hold_bomb', 'hold_bomb', 'exploding_kitten'] },
      draw: [],
      discard: ['skip', 'cat_mun', 'defuse', 'hold_bomb', 'exploding_kitten'],
      current: 'p1',
    });
    const { state, events } = act(s0, { type: 'DRAW', playerId: 'p1' });
    expect(ev(events, 'DISCARD_RESHUFFLED')!.data).toMatchObject({ count: 3, holdersSpent: 1 });
    expect(handIds(state, 'p2')).toEqual(['hold_bomb']);
    expect(state.discardPile.map((c) => c.cardId).sort()).toEqual(['defuse', 'exploding_kitten', 'hold_bomb', 'hold_bomb']);
    expect(allCards(state)).toHaveLength(allCards(s0).length);
  });

  it('bot đang ôm bom bị Cướp Bài sẽ "tặng" luôn quả bom', () => {
    const s0 = rig(base(), { hands: { p1: ['favor'], p2: ['hold_bomb', 'exploding_kitten', 'cat_beo'], p3: ['cat_mun'] }, draw: ['cat_mun'], current: 'p1' });
    const { state } = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'favor'), targetId: 'p2' });
    expect(chooseBotAction(getPlayerView(state, 'p2'), seededRng(1))).toMatchObject({ type: 'GIVE_FAVOR', cardIid: iidOf(state, 'p2', 'exploding_kitten') });
  });
});

describe('Boom Nguyên Tử', () => {
  const pile = ['cat_mun', 'exploding_kitten', 'skip', 'cat_beo', 'exploding_kitten', 'favor', 'cat_xiem'];

  it('đưa tất cả Mèo Nổ lên trên cùng, xáo phần còn lại, kết thúc lượt không rút', () => {
    const s0 = rig(base(), { hands: { p1: ['atomic_bomb'] }, draw: pile, current: 'p1' });
    const { state, events } = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'atomic_bomb') });
    expect(state.drawPile.slice(0, 2).map((c) => c.cardId)).toEqual(['exploding_kitten', 'exploding_kitten']);
    expect(state.drawPile.map((c) => c.iid).sort()).toEqual(s0.drawPile.map((c) => c.iid).sort());
    expect(state.drawPile).toHaveLength(7);
    expect(ev(events, 'BOMBS_ON_TOP')!.data.count).toBe(2);
    expect(state.knownTopBombs).toBe(2);
    expect(getPlayerView(state, 'p3').knownTopBombs).toBe(2);
    expect(state.currentPlayerId).toBe('p2');
  });

  it('người sau rút trúng bom; số bom đã biết giảm dần; Gỡ Boom đặt lại không làm sai thông tin', () => {
    const s0 = rig(base(), { hands: { p1: ['atomic_bomb'], p2: ['defuse'] }, draw: pile, current: 'p1' });
    let { state } = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'atomic_bomb') });
    ({ state } = act(state, { type: 'DRAW', playerId: 'p2' }));
    expect(state.phase).toBe('DEFUSE_PLACEMENT');
    expect(state.knownTopBombs).toBe(1);
    ({ state } = act(state, { type: 'DEFUSE_PLACE', playerId: 'p2', position: 4 }));
    expect(state.knownTopBombs).toBe(1);
    expect(state.drawPile[0].cardId).toBe('exploding_kitten');
  });

  it('Xáo Bài xóa thông tin bom trên cùng', () => {
    const s0 = rig(base(), { hands: { p1: ['atomic_bomb'], p2: ['shuffle'] }, draw: pile, current: 'p1' });
    let { state } = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'atomic_bomb') });
    ({ state } = act(state, { type: 'PLAY_CARD', playerId: 'p2', cardIid: iidOf(state, 'p2', 'shuffle') }));
    expect(state.knownTopBombs).toBe(0);
  });

  it('Rút Lá Đít không đổi số bom đã biết (trừ khi chồng rút chỉ còn bom)', () => {
    const s0 = rig(base(), { hands: { p1: ['atomic_bomb'], p2: ['draw_bottom'] }, draw: ['exploding_kitten', 'cat_mun'], current: 'p1' });
    let { state } = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'atomic_bomb') });
    ({ state } = act(state, { type: 'PLAY_CARD', playerId: 'p2', cardIid: iidOf(state, 'p2', 'draw_bottom') }));
    expect(handIds(state, 'p2')).toEqual(['cat_mun']);
    expect(state.knownTopBombs).toBe(1);
  });

  it('đang bị Vả: chỉ kết thúc 1 lượt — chính mình phải đối mặt với bom', () => {
    const s0 = rig(base(), { hands: { p1: ['atomic_bomb'] }, draw: pile, current: 'p1' });
    s0.turnsRemaining = 2;
    s0.underAttack = true;
    const { state } = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'atomic_bomb') });
    expect(state.currentPlayerId).toBe('p1');
    expect(state.turnsRemaining).toBe(1);
  });

  it('params.endsTurn = 0 → không kết thúc lượt', () => {
    const s0 = rig(base(), { hands: { p1: ['atomic_bomb'] }, draw: pile, current: 'p1' });
    s0.config.definitions = s0.config.definitions.map((d) => (d.id === 'atomic_bomb' ? { ...d, params: { endsTurn: 0 } } : d));
    const { state } = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'atomic_bomb') });
    expect(state.currentPlayerId).toBe('p1');
    expect(state.knownTopBombs).toBe(2);
  });

  it('bị Chặn → chồng rút giữ nguyên', () => {
    const s0 = rig(newGame(3, { nope: { enabled: true, reactionWindowMs: 3000 } }).state, { hands: { p1: ['atomic_bomb'], p2: ['nope'] }, draw: pile, current: 'p1' });
    let { state } = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'atomic_bomb') });
    ({ state } = act(state, { type: 'NOPE', playerId: 'p2', cardIid: iidOf(state, 'p2', 'nope') }));
    ({ state } = advance(state));
    expect(state.drawPile.map((c) => c.iid)).toEqual(s0.drawPile.map((c) => c.iid));
    expect(state.knownTopBombs).toBe(0);
  });

  it('bot thấy bom trên cùng sẽ tìm cách né thay vì rút', () => {
    const s0 = rig(base(), { hands: { p1: ['atomic_bomb'], p2: ['skip', 'cat_mun'] }, draw: pile, current: 'p1' });
    const { state } = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'atomic_bomb') });
    expect(chooseBotAction(getPlayerView(state, 'p2'), seededRng(3))).toMatchObject({ type: 'PLAY_CARD', cardIid: iidOf(state, 'p2', 'skip') });
  });
});
