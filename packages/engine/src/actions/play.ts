import { def, emit, getActivePlayer, getPlayer, holdCapacity, isBlind, isExploding, takeFromHand, type Ctx } from '../context';
import { checkHeldBombs } from '../bombs';
import { effectHandlers, type EffectInput } from '../effects';
import { fail } from '../errors';
import type { CardDefinition, GameAction } from '../types';
import { requirePhase, requireTurn } from './guards';
import { startAction } from './reaction';

export function playCard(ctx: Ctx, a: Extract<GameAction, { type: 'PLAY_CARD' }>) {
  const s = ctx.state;
  const player = getActivePlayer(s, a.playerId);
  const card = player.hand.find((c) => c.iid === a.cardIid);
  if (!card) fail('CARD_NOT_IN_HAND', 'Lá bài không có trên tay bạn');
  const d = def(ctx, card.cardId);
  // Thấu Thị: đánh khi bom của NGƯỜI KHÁC đang đập / đang được đặt lại
  if (d.effectHandler === 'clairvoyance') return playClairvoyance(ctx, a.playerId, card.iid);
  requirePhase(s, 'ACTION_WINDOW');
  const ownTurn = s.currentPlayerId === a.playerId;
  // Lá đánh được ngoài lượt (Xáo Bài Ngay): trong lúc người khác đang đánh / rút bài
  if (!ownTurn && !d.playableOutOfTurn) fail('NOT_YOUR_TURN', 'Chưa đến lượt bạn');
  // Mèo Thần: hóa thân thành lá hành động được chọn (dùng luật / tham số của lá đó)
  let eff = d;
  if (d.effectHandler === 'wild') {
    if (!a.asCardId) {
      if (isBlind(s, a.playerId)) return wasteBlindCard(ctx, a.playerId, card.iid);
      fail('CARD_NOT_PLAYABLE', `Cần chọn lá ${d.displayName} hóa thân thành`);
    }
    eff = def(ctx, a.asCardId);
    if (!isWildChoice(eff)) fail('CARD_NOT_PLAYABLE', `${d.displayName} không hóa thân thành ${eff.displayName} được`);
  }
  const handler = effectHandlers[eff.effectHandler];
  if (!(ownTurn ? eff.playableDuringOwnTurn : eff.playableOutOfTurn) || !handler) {
    // Bị Che Mắt: lá nào cũng đánh ra được — lá không có tác dụng thì bị phí
    if (ownTurn && isBlind(s, a.playerId)) return wasteBlindCard(ctx, a.playerId, card.iid);
    fail('CARD_NOT_PLAYABLE', `Không thể đánh lá ${d.displayName} lúc này`);
  }
  const input: EffectInput = {
    actorId: a.playerId,
    cardId: eff.id,
    cards: [card],
    targetId: eff.targetType === 'player' ? a.targetId : undefined,
  };
  handler.validate?.(ctx, input);
  takeFromHand(player, card.iid);
  s.discardPile.push(card);
  emit(ctx, {
    type: 'CARD_PLAYED',
    data: { playerId: a.playerId, cardId: d.id, cards: [card], targetId: input.targetId, ...(eff !== d ? { asCardId: eff.id } : {}), ...(ownTurn ? {} : { outOfTurn: true }) },
  });
  startAction(ctx, input, 'card', handler.id, d.nopeable);
}

/** Mèo Thần hóa thân được thành lá hành động có hiệu ứng (không phải chính nó, lá Chặn, Gỡ Boom, lá mèo…). */
export function isWildChoice(d: CardDefinition): boolean {
  return d.category === 'action' && d.playableDuringOwnTurn && d.effectHandler !== 'wild' && d.effectHandler !== 'clairvoyance' && !!effectHandlers[d.effectHandler];
}

/**
 * Thấu Thị: khi bom của người khác đang đập (trước khi họ Gỡ Boom) hoặc họ đang đặt lại Mèo Nổ,
 * đánh lá này để được biết họ đặt Mèo Nổ vào vị trí nào. Không bị Chặn. Bom nổ luôn thì lá phí.
 */
function playClairvoyance(ctx: Ctx, playerId: string, iid: string) {
  const s = ctx.state;
  const owner = s.phase === 'BOMB_TICKING' ? s.bomb?.playerId : s.phase === 'DEFUSE_PLACEMENT' && (s.defuse?.kind ?? 'defuse') === 'defuse' ? s.defuse!.playerId : undefined;
  if (!owner) fail('CARD_NOT_PLAYABLE', 'Thấu Thị chỉ dùng được khi có người đang gỡ / đặt lại Mèo Nổ');
  if (owner === playerId) fail('CARD_NOT_PLAYABLE', 'Không dùng Thấu Thị cho quả bom của chính mình');
  if ((s.clairvoyants ?? []).includes(playerId)) fail('CARD_NOT_PLAYABLE', 'Bạn đã dùng Thấu Thị cho quả bom này rồi');
  const card = takeFromHand(getPlayer(s, playerId), iid);
  s.discardPile.push(card);
  s.clairvoyants = [...(s.clairvoyants ?? []), playerId];
  emit(ctx, { type: 'CARD_PLAYED', data: { playerId, cardId: card.cardId, cards: [card], targetId: owner, outOfTurn: true } });
}

export function playCombo(ctx: Ctx, a: Extract<GameAction, { type: 'PLAY_COMBO' }>) {
  const s = ctx.state;
  requirePhase(s, 'ACTION_WINDOW');
  const player = requireTurn(s, a.playerId);
  const n = a.cardIids.length;
  const { combos } = s.config.rules;
  if (n !== 2 && n !== 3) fail('INVALID_COMBO', 'Combo phải gồm 2 hoặc 3 lá');
  if ((n === 2 && !combos.pair) || (n === 3 && !combos.threeOfAKind)) fail('COMBO_DISABLED', 'Luật combo này đang tắt');
  if (new Set(a.cardIids).size !== n) fail('INVALID_COMBO', 'Các lá trong combo phải khác nhau');
  const cards = a.cardIids.map((iid) => {
    const c = player.hand.find((x) => x.iid === iid);
    if (!c) fail('CARD_NOT_IN_HAND', 'Lá bài không có trên tay bạn');
    return c;
  });
  const cardId = cards[0].cardId;
  if (!cards.every((c) => c.cardId === cardId)) fail('INVALID_COMBO', 'Các lá trong combo phải cùng loại');
  const d = def(ctx, cardId);
  if (!d.comboable) fail('INVALID_COMBO', `Lá ${d.displayName} không dùng được trong combo`);
  const handler = effectHandlers[n === 2 ? 'combo_pair' : 'combo_triple'];
  const input: EffectInput = {
    actorId: a.playerId,
    cardId,
    cards,
    targetId: a.targetId,
    requestedCardId: n === 3 ? a.requestedCardId : undefined,
  };
  handler.validate?.(ctx, input);
  for (const c of cards) s.discardPile.push(takeFromHand(player, c.iid));
  emit(ctx, {
    type: 'CARD_PLAYED',
    data: { playerId: a.playerId, cardId, cards, combo: n, targetId: a.targetId, requestedCardId: input.requestedCardId },
  });
  startAction(ctx, input, 'combo', handler.id, d.nopeable);
}

/**
 * Người bị Che Mắt đánh mò trúng lá không dùng được lúc đó: lá lộ ra và bị phí (vào chồng bỏ).
 * Trúng quả Mèo Nổ đang ôm bí mật → bom quay lại cọc ở vị trí ngẫu nhiên (không nổ).
 * Phí mất lá Giữ Boom trong lúc đang ôm bom vào lượt mình → quả bom lộ ra và đập ngay trên avatar:
 * phải mò đúng lá Gỡ Boom để tự cứu. (Ngoài lượt — đang chờ phản hồi hay đang có bom khác đập — thì
 * quả bom thừa lặng lẽ quay lại cọc để không làm gãy hành động đang dở.)
 */
export function wasteBlindCard(ctx: Ctx, playerId: string, iid: string) {
  const s = ctx.state;
  const player = getPlayer(s, playerId);
  const card = takeFromHand(player, iid);
  const toPile = (c: typeof card) => s.drawPile.splice(ctx.rng.int(s.drawPile.length + 1), 0, c);
  const bomb = isExploding(ctx, card);
  if (bomb) toPile(card);
  else s.discardPile.push(card);
  emit(ctx, { type: 'CARD_PLAYED', data: { playerId, cardId: card.cardId, cards: [card], wasted: true, returnedToPile: bomb } });
  if (holdCapacity(ctx, player) < 0 && s.phase === 'ACTION_WINDOW') return checkHeldBombs(ctx, playerId, 'unprotected');
  while (holdCapacity(ctx, player) < 0) {
    const extra = player.hand.find((c) => isExploding(ctx, c))!;
    toPile(takeFromHand(player, extra.iid));
  }
}
