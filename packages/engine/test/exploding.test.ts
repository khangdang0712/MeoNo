import { describe, expect, it } from 'vitest';
import { getPlayerView, projectEvent } from '../src';
import { act, advance, allCards, ev, handIds, newGame, rig, T0, types } from './helpers';

const base = (n = 3, rules = {}) => newGame(n, { nope: { enabled: false }, ...rules }).state;

describe('Mèo Nổ & Gỡ Bom', () => {
  it('rút Mèo Nổ có Gỡ Bom: được cứu, Gỡ Bom bị trừ, chờ đặt lại', () => {
    const s0 = rig(base(), { hands: { p1: ['defuse', 'cat_mun'] }, draw: ['exploding_kitten', 'cat_beo', 'cat_xiem'], current: 'p1' });
    const { state, events } = act(s0, { type: 'DRAW', playerId: 'p1' });
    expect(types(events)).toEqual(['EXPLODING_KITTEN_REVEALED', 'DEFUSE_USED']);
    expect(state.phase).toBe('DEFUSE_PLACEMENT');
    expect(handIds(state, 'p1')).toEqual(['cat_mun']);
    expect(state.discardPile.map((c) => c.cardId)).toEqual(['defuse']);
    expect(state.players[0].status).toBe('PLAYING');
    expect(state.currentPlayerId).toBe('p1');
    expect(state.drawPile).toHaveLength(2);
    expect(allCards(state)).toHaveLength(allCards(s0).length);
  });

  it.each([0, 1, 2])('đặt Mèo Nổ vào vị trí %i rồi chuyển lượt', (pos) => {
    const s0 = rig(base(), { hands: { p1: ['defuse'] }, draw: ['exploding_kitten', 'cat_beo', 'cat_xiem'], current: 'p1' });
    const s1 = act(s0, { type: 'DRAW', playerId: 'p1' }).state;
    const { state, events } = act(s1, { type: 'DEFUSE_PLACE', playerId: 'p1', position: pos });
    expect(state.drawPile[pos].cardId).toBe('exploding_kitten');
    expect(state.drawPile).toHaveLength(3);
    expect(state.phase).toBe('ACTION_WINDOW');
    expect(state.currentPlayerId).toBe('p2');
    // vị trí chỉ người đặt biết
    const placed = ev(events, 'KITTEN_REINSERTED')!;
    expect(placed.data).not.toHaveProperty('position');
    expect(projectEvent(placed, 'p1').data.position).toBe(pos);
    expect(projectEvent(placed, 'p2').data).not.toHaveProperty('position');
    expect(JSON.stringify(getPlayerView(state, 'p2'))).not.toContain('exploding_kitten"},{'); // không lộ chồng rút
  });

  it('vị trí đặt lại ngoài phạm vi bị từ chối; người khác không được đặt', () => {
    const s0 = rig(base(), { hands: { p1: ['defuse'] }, draw: ['exploding_kitten', 'cat_beo'], current: 'p1' });
    const s1 = act(s0, { type: 'DRAW', playerId: 'p1' }).state;
    expect(() => act(s1, { type: 'DEFUSE_PLACE', playerId: 'p1', position: 2 })).toThrow(/Vị trí/);
    expect(() => act(s1, { type: 'DEFUSE_PLACE', playerId: 'p1', position: -1 })).toThrow(/Vị trí/);
    expect(() => act(s1, { type: 'DEFUSE_PLACE', playerId: 'p1', position: 0.5 })).toThrow(/Vị trí/);
    expect(() => act(s1, { type: 'DEFUSE_PLACE', playerId: 'p2', position: 0 })).toThrow(/gỡ bom/);
    expect(() => act(s1, { type: 'DRAW', playerId: 'p1' })).toThrow(/pha hiện tại/);
    expect(act(s1, { type: 'DEFUSE_PLACE', playerId: 'p1', position: 1 }).state.drawPile[1].cardId).toBe('exploding_kitten');
  });

  it('đặt ngẫu nhiên và hết giờ đặt lại đều chèn vào vị trí hợp lệ', () => {
    const s0 = rig(base(), { hands: { p1: ['defuse'] }, draw: ['exploding_kitten', 'cat_beo', 'cat_xiem', 'cat_mun'], current: 'p1' });
    const s1 = act(s0, { type: 'DRAW', playerId: 'p1' }).state;
    const r = act(s1, { type: 'DEFUSE_PLACE', playerId: 'p1', position: 'random' }).state;
    expect(r.drawPile.filter((c) => c.cardId === 'exploding_kitten')).toHaveLength(1);
    expect(s1.defuse!.deadline).toBe(T0 + 100 + s1.config.rules.timeouts.defuseMs);
    const t = advance(s1, s1.defuse!.deadline!);
    expect(types(t.events)).toEqual(['TIMEOUT', 'KITTEN_REINSERTED', 'TURN_STARTED']);
    expect(t.state.drawPile.filter((c) => c.cardId === 'exploding_kitten')).toHaveLength(1);
    expect(t.state.currentPlayerId).toBe('p2');
    // chưa tới giờ thì không có gì xảy ra
    expect(advance(s1, s1.defuse!.deadline! - 1).events).toEqual([]);
  });

  it('gỡ bom khi đang bị Tấn Công chỉ tiêu hao 1 lượt', () => {
    const s0 = rig(base(), { hands: { p1: ['defuse'] }, draw: ['exploding_kitten', 'cat_beo'], current: 'p1' });
    s0.turnsRemaining = 2;
    s0.underAttack = true;
    let { state } = act(s0, { type: 'DRAW', playerId: 'p1' });
    ({ state } = act(state, { type: 'DEFUSE_PLACE', playerId: 'p1', position: 1 }));
    expect(state.currentPlayerId).toBe('p1');
    expect(state.turnsRemaining).toBe(1);
  });

  it('rút Mèo Nổ không có Gỡ Bom: bị loại, bài trên tay vào chồng bỏ, chuyển lượt', () => {
    const s0 = rig(base(), { hands: { p1: ['skip', 'cat_mun'] }, draw: ['exploding_kitten', 'cat_beo'], current: 'p1' });
    s0.turnsRemaining = 2;
    s0.underAttack = true;
    const { state, events } = act(s0, { type: 'DRAW', playerId: 'p1' });
    expect(types(events)).toEqual(['EXPLODING_KITTEN_REVEALED', 'BOMB_EXPLODED', 'PLAYER_ELIMINATED', 'TURN_STARTED']);
    expect(state.players[0].status).toBe('ELIMINATED');
    expect(state.players[0].hand).toEqual([]);
    expect(state.discardPile.map((c) => c.cardId).sort()).toEqual(['cat_mun', 'exploding_kitten', 'skip']);
    expect(state.currentPlayerId).toBe('p2');
    expect(state.turnsRemaining).toBe(1); // lượt bổ sung không chuyển sang người sau
    expect(state.eliminationOrder).toEqual(['p1']);
  });

  it('luật eliminatedHand=removeFromGame: bài người bị loại bị bỏ khỏi ván', () => {
    const s0 = rig(base(3, { eliminatedHand: 'removeFromGame' }), { hands: { p1: ['skip'] }, draw: ['exploding_kitten', 'cat_beo'], current: 'p1' });
    const { state } = act(s0, { type: 'DRAW', playerId: 'p1' });
    expect(state.removedFromGame.map((c) => c.cardId)).toEqual(['skip']);
  });

  it('người bị loại không thể hành động nữa', () => {
    const s0 = rig(base(), { hands: { p1: ['skip'] }, draw: ['exploding_kitten', 'cat_beo'], current: 'p1' });
    const { state } = act(s0, { type: 'DRAW', playerId: 'p1' });
    state.currentPlayerId = 'p1'; // kể cả khi bằng cách nào đó "đến lượt"
    expect(() => act(state, { type: 'DRAW', playerId: 'p1' })).toThrow(/bị loại/);
    expect(() => act(state, { type: 'LEAVE', playerId: 'p1' })).toThrow(/bị loại/);
  });

  it('chỉ còn một người sống → kết thúc ván, xác định người thắng và thứ hạng', () => {
    const s0 = rig(base(3), { hands: { p1: ['skip'] }, draw: ['exploding_kitten', 'exploding_kitten', 'cat_beo'], current: 'p1' });
    let { state } = act(s0, { type: 'DRAW', playerId: 'p1' });
    expect(state.status).toBe('PLAYING');
    const r = act(state, { type: 'DRAW', playerId: 'p2' });
    state = r.state;
    expect(types(r.events)).toEqual(['EXPLODING_KITTEN_REVEALED', 'BOMB_EXPLODED', 'PLAYER_ELIMINATED', 'GAME_FINISHED']);
    expect(state.status).toBe('FINISHED');
    expect(state.phase).toBe('GAME_OVER');
    expect(state.winnerId).toBe('p3');
    expect(state.players[2].status).toBe('WINNER');
    expect(ev(r.events, 'GAME_FINISHED')!.data.ranking).toEqual(['p3', 'p2', 'p1']);
    expect(() => act(state, { type: 'DRAW', playerId: 'p3' })).toThrow(/kết thúc/);
    expect(advance(state).events).toEqual([]);
  });
});
