import { describe, expect, it } from 'vitest';
import { canDefuseNow, chooseBotAction, getPlayerView, nextDeadline, seededRng } from '../src';
import { act, advance, allCards, ev, handIds, iidOf, newGame, rig, T0, types } from './helpers';

const BOMB = 7000;
const base = (n = 3, rules = {}) => newGame(n, { nope: { enabled: false }, timeouts: { bombMs: BOMB }, ...rules }).state;

describe('bom đập trên avatar (timeouts.bombMs > 0)', () => {
  it('rút trúng Mèo Nổ → bom đập trên avatar, chưa tự dùng Gỡ Boom; ai cũng thấy nhưng chỉ chủ bom biết có gỡ được không', () => {
    const s0 = rig(base(), { hands: { p1: ['defuse', 'cat_mun'] }, draw: ['exploding_kitten', 'cat_beo'], current: 'p1' });
    const { state, events } = act(s0, { type: 'DRAW', playerId: 'p1' });
    expect(types(events)).toEqual(['EXPLODING_KITTEN_REVEALED']);
    expect(ev(events, 'EXPLODING_KITTEN_REVEALED')!.data.deadline).toBe(T0 + 100 + BOMB);
    expect(state.phase).toBe('BOMB_TICKING');
    expect(handIds(state, 'p1')).toContain('defuse'); // chưa bị trừ
    expect(nextDeadline(state)).toBe(T0 + 100 + BOMB);
    expect(getPlayerView(state, 'p1').bomb).toMatchObject({ playerId: 'p1', canDefuse: true });
    expect(canDefuseNow(getPlayerView(state, 'p1'))).toBe(true);
    expect(getPlayerView(state, 'p2').bomb).toEqual({ playerId: 'p1', deadline: T0 + 100 + BOMB, reason: 'drawn', canDefuse: undefined });
    expect(JSON.stringify(getPlayerView(state, 'p2').bomb)).not.toContain('canDefuse');
    expect(() => act(state, { type: 'DRAW', playerId: 'p1' })).toThrow(/pha hiện tại/);
    expect(allCards(state)).toHaveLength(allCards(s0).length);
  });

  it('bấm Gỡ Boom kịp lúc → đặt bom lại, hết lượt', () => {
    const s0 = rig(base(), { hands: { p1: ['defuse'] }, draw: ['exploding_kitten', 'cat_beo'], current: 'p1' });
    let { state } = act(s0, { type: 'DRAW', playerId: 'p1' });
    const r = act(state, { type: 'DEFUSE', playerId: 'p1' }, T0 + 3000);
    expect(types(r.events)).toEqual(['DEFUSE_USED']);
    state = r.state;
    expect(state.phase).toBe('DEFUSE_PLACEMENT');
    expect(state.bomb).toBeNull();
    expect(handIds(state, 'p1')).toEqual([]);
    ({ state } = act(state, { type: 'DEFUSE_PLACE', playerId: 'p1', position: 0 }));
    expect(state.drawPile[0].cardId).toBe('exploding_kitten');
    expect(state.currentPlayerId).toBe('p2');
  });

  it('có Gỡ Boom nhưng không bấm kịp → hết giờ tự dùng Gỡ Boom, được đặt bom lại', () => {
    const s0 = rig(base(), { hands: { p1: ['defuse', 'skip'] }, draw: ['exploding_kitten', 'cat_beo'], current: 'p1' });
    const { state } = act(s0, { type: 'DRAW', playerId: 'p1' });
    expect(getPlayerView(state, 'p1').bomb!.autoDefuse).toBe(true);
    expect(getPlayerView(state, 'p2').bomb!.autoDefuse).toBeUndefined();
    expect(advance(state, state.bomb!.deadline! - 1).events).toEqual([]);
    const t = advance(state, state.bomb!.deadline!);
    expect(types(t.events)).toEqual(['DEFUSE_USED']);
    expect(ev(t.events, 'DEFUSE_USED')!.data.auto).toBe(true);
    expect(t.state.phase).toBe('DEFUSE_PLACEMENT');
    expect(handIds(t.state, 'p1')).toEqual(['skip']);
    expect(t.state.players[0].status).toBe('PLAYING');
    expect(t.state.bomb).toBeNull();
    const placed = act(t.state, { type: 'DEFUSE_PLACE', playerId: 'p1', position: 0 }, state.bomb!.deadline! + 100);
    expect(placed.state.drawPile[0].cardId).toBe('exploding_kitten');
    expect(placed.state.currentPlayerId).toBe('p2');
  });

  it('đang ôm bom nhờ Giữ Boom mà rút thêm bom → không tự gỡ, hết giờ là nổ', () => {
    const s0 = rig(base(), { hands: { p1: ['hold_bomb', 'exploding_kitten', 'defuse'] }, draw: ['exploding_kitten', 'cat_beo'], current: 'p1' });
    const { state } = act(s0, { type: 'DRAW', playerId: 'p1' });
    expect(state.phase).toBe('BOMB_TICKING');
    const v = getPlayerView(state, 'p1');
    expect(v.bomb!.canDefuse).toBe(true); // vẫn tự bấm gỡ được
    expect(v.bomb!.autoDefuse).toBe(false);
    const t = advance(state, state.bomb!.deadline!);
    expect(types(t.events)).toContain('BOMB_EXPLODED');
    expect(t.state.players[0].status).toBe('ELIMINATED');
  });

  it('không có Gỡ Boom: không gỡ được, bom đập tới khi nổ', () => {
    const s0 = rig(base(), { hands: { p1: ['cat_mun'] }, draw: ['exploding_kitten', 'cat_beo'], current: 'p1' });
    const { state } = act(s0, { type: 'DRAW', playerId: 'p1' });
    expect(getPlayerView(state, 'p1').bomb!.canDefuse).toBe(false);
    expect(() => act(state, { type: 'DEFUSE', playerId: 'p1' })).toThrow(/không có lá Gỡ Boom/);
    expect(() => act(state, { type: 'DEFUSE', playerId: 'p2' })).toThrow(/không phải quả bom của bạn/);
    expect(advance(state).state.players[0].status).toBe('ELIMINATED');
  });

  it('Gỡ Boom khi không có bom nào đang đập bị từ chối', () => {
    const s0 = rig(base(), { hands: { p1: ['defuse'] }, draw: ['cat_beo'], current: 'p1' });
    expect(() => act(s0, { type: 'DEFUSE', playerId: 'p1' })).toThrow(/Không có quả bom/);
  });

  it('bom lộ ra ngoài lượt (mất Giữ Boom) cũng đập; nổ xong người đang có lượt chơi tiếp', () => {
    const s0 = rig(base(), { hands: { p1: ['favor'], p2: ['hold_bomb', 'exploding_kitten', 'defuse'] }, draw: ['cat_mun'], current: 'p1' });
    let { state } = act(s0, { type: 'PLAY_CARD', playerId: 'p1', cardIid: iidOf(s0, 'p1', 'favor'), targetId: 'p2' });
    ({ state } = act(state, { type: 'GIVE_FAVOR', playerId: 'p2', cardIid: iidOf(state, 'p2', 'hold_bomb') }));
    expect(state.phase).toBe('BOMB_TICKING');
    expect(state.bomb).toMatchObject({ playerId: 'p2', resume: 'continue', reason: 'unprotected' });
    const t = advance(state, state.bomb!.deadline!);
    expect(t.state.players[1].status).toBe('ELIMINATED');
    expect(t.state.phase).toBe('ACTION_WINDOW');
    expect(t.state.currentPlayerId).toBe('p1');
  });

  it('người có bom đang đập rời ván → bom không nổ, quay về cọc; ván tiếp tục', () => {
    const s0 = rig(base(), { hands: { p1: ['cat_mun'] }, draw: ['exploding_kitten', 'cat_beo'], current: 'p1' });
    let { state } = act(s0, { type: 'DRAW', playerId: 'p1' });
    ({ state } = act(state, { type: 'LEAVE', playerId: 'p1' }));
    expect(state.bomb).toBeNull();
    expect(state.drawPile.filter((c) => c.cardId === 'exploding_kitten')).toHaveLength(1);
    expect(state.currentPlayerId).toBe('p2');
    expect(state.phase).toBe('ACTION_WINDOW');
  });

  it('đối thủ rời ván khi bom đang đập (2 người) → ván kết thúc, không mất lá', () => {
    const s0 = rig(base(2), { hands: { p1: ['cat_mun'] }, draw: ['exploding_kitten', 'cat_beo'], current: 'p1' });
    let { state } = act(s0, { type: 'DRAW', playerId: 'p1' });
    ({ state } = act(state, { type: 'LEAVE', playerId: 'p2' }));
    expect(state.winnerId).toBe('p1');
    expect(allCards(state)).toHaveLength(allCards(s0).length);
  });

  it('bot có Gỡ Boom thì gỡ; không có thì chờ', () => {
    const s0 = rig(base(), { hands: { p1: ['defuse'], p2: [] }, draw: ['exploding_kitten', 'cat_beo'], current: 'p1' });
    const { state } = act(s0, { type: 'DRAW', playerId: 'p1' });
    expect(chooseBotAction(getPlayerView(state, 'p1'), seededRng(1))).toEqual({ type: 'DEFUSE', playerId: 'p1' });
    expect(chooseBotAction(getPlayerView(state, 'p2'), seededRng(1))).toBeNull();
    const s1 = rig(base(), { hands: { p1: ['cat_mun'] }, draw: ['exploding_kitten', 'cat_beo'], current: 'p1' });
    expect(chooseBotAction(getPlayerView(act(s1, { type: 'DRAW', playerId: 'p1' }).state, 'p1'), seededRng(1))).toBeNull();
  });

  it('không còn Gỡ Boom: tự nổ luôn (không chờ hết giờ); người khác không bấm hộ được', () => {
    const s0 = rig(base(), { hands: { p1: ['cat_mun'] }, draw: ['exploding_kitten', 'cat_beo'], current: 'p1' });
    const { state } = act(s0, { type: 'DRAW', playerId: 'p1' });
    expect(() => act(state, { type: 'EXPLODE_NOW', playerId: 'p2' })).toThrow(/không phải quả bom của bạn/);
    const r = act(state, { type: 'EXPLODE_NOW', playerId: 'p1' });
    expect(types(r.events)).toContain('BOMB_EXPLODED');
    expect(ev(r.events, 'BOMB_EXPLODED')!.data.selfDestruct).toBe(true);
    expect(r.state.players[0].status).toBe('ELIMINATED');
    expect(r.state.currentPlayerId).toBe('p2');
    expect(() => act(s0, { type: 'EXPLODE_NOW', playerId: 'p1' })).toThrow(/Không có quả bom/);
  });
});
