import { alivePlayers, def, emit, getActivePlayer, isBlind, newActionId, takeFromHand, type Ctx } from '../context';
import { wasteBlindCard } from './play';
import { effectHandlers, type EffectInput } from '../effects';
import { fail } from '../errors';
import { enterActionWindow } from '../turn';
import type { GameAction } from '../types';
import { requirePhase } from './guards';

/**
 * Bắt đầu một hành động đã được kiểm tra hợp lệ. Nếu có thể bị Chặn thì mở cửa sổ phản hồi,
 * ngược lại giải quyết ngay.
 */
export function startAction(ctx: Ctx, input: EffectInput, kind: 'card' | 'combo', handlerId: string, nopeable: boolean) {
  const s = ctx.state;
  const { nope } = s.config.rules;
  if (nopeable && nope.enabled && nope.reactionWindowMs > 0 && alivePlayers(s).length > 1) {
    s.phase = 'REACTION_WINDOW';
    s.turnDeadline = null;
    s.pending = {
      actionId: newActionId(s),
      actorId: input.actorId,
      kind,
      cardId: input.cardId,
      cards: input.cards,
      effectHandler: handlerId,
      targetId: input.targetId,
      requestedCardId: input.requestedCardId,
      nopes: [],
      passed: [],
      deadline: ctx.now + nope.reactionWindowMs,
    };
    emit(ctx, {
      type: 'ACTION_PENDING',
      data: {
        actionId: s.pending.actionId,
        actorId: input.actorId,
        cardId: input.cardId,
        kind,
        targetId: input.targetId,
        requestedCardId: input.requestedCardId,
        deadline: s.pending.deadline,
      },
    });
  } else {
    resolveEffect(ctx, input, handlerId);
  }
}

function resolveEffect(ctx: Ctx, input: EffectInput, handlerId: string) {
  enterActionWindow(ctx);
  effectHandlers[handlerId].resolve(ctx, input);
}

/** Đóng cửa sổ Chặn: chuỗi lẻ = hủy, chẵn = giải quyết hành động gốc. */
export function closeReaction(ctx: Ctx) {
  const s = ctx.state;
  const p = s.pending!;
  const input: EffectInput = {
    actorId: p.actorId,
    cardId: p.cardId,
    cards: p.cards,
    targetId: p.targetId,
    requestedCardId: p.requestedCardId,
  };
  if (p.nopes.length % 2 === 1) {
    enterActionWindow(ctx);
    emit(ctx, {
      type: 'ACTION_RESOLVED',
      data: { actionId: p.actionId, actorId: p.actorId, cardId: p.cardId, canceled: true, nopeCount: p.nopes.length },
    });
  } else {
    resolveEffect(ctx, input, p.effectHandler);
  }
}

/** Người đánh lá cuối cùng trong chuỗi (hành động gốc hoặc lá Chặn gần nhất). */
function chainTop(ctx: Ctx): string {
  const p = ctx.state.pending!;
  return p.nopes.length ? p.nopes[p.nopes.length - 1].playerId : p.actorId;
}

function checkFresh(ctx: Ctx, a: { actionId?: string; depth?: number }) {
  const p = ctx.state.pending!;
  if ((a.actionId !== undefined && a.actionId !== p.actionId) || (a.depth !== undefined && a.depth !== p.nopes.length))
    fail('STALE_VERSION', 'Chuỗi Chặn đã thay đổi, hãy xem lại trước khi phản hồi');
}

export function playNope(ctx: Ctx, a: Extract<GameAction, { type: 'NOPE' }>) {
  const s = ctx.state;
  if (!s.config.rules.nope.enabled) fail('NOPE_DISABLED', 'Ván này không dùng lá Chặn');
  requirePhase(s, 'REACTION_WINDOW');
  const player = getActivePlayer(s, a.playerId);
  checkFresh(ctx, a);
  const card = player.hand.find((c) => c.iid === a.cardIid);
  if (!card) fail('CARD_NOT_IN_HAND', 'Lá bài không có trên tay bạn');
  if (def(ctx, card.cardId).effectHandler !== 'nope') {
    // Bị Che Mắt mà "Chặn" bằng lá khác: lá đó bị phí, chuỗi Chặn không đổi
    if (isBlind(s, a.playerId)) return wasteBlindCard(ctx, a.playerId, card.iid);
    fail('CARD_NOT_PLAYABLE', 'Chỉ lá Chặn mới dùng để phản hồi');
  }
  if (chainTop(ctx) === a.playerId) fail('CANNOT_NOPE_SELF', 'Không thể Chặn lá do chính bạn vừa đánh');
  takeFromHand(player, card.iid);
  s.discardPile.push(card);
  const p = s.pending!;
  p.nopes.push({ playerId: a.playerId, iid: card.iid });
  p.passed = [];
  p.deadline = ctx.now + s.config.rules.nope.reactionWindowMs;
  emit(ctx, {
    type: 'NOPE_PLAYED',
    data: {
      actionId: p.actionId,
      playerId: a.playerId,
      card,
      depth: p.nopes.length,
      /** true = hành động gốc hiện đang bị hủy. */
      originalCanceled: p.nopes.length % 2 === 1,
      deadline: p.deadline,
    },
  });
}

export function passReaction(ctx: Ctx, a: Extract<GameAction, { type: 'PASS_REACTION' }>) {
  const s = ctx.state;
  requirePhase(s, 'REACTION_WINDOW');
  getActivePlayer(s, a.playerId);
  checkFresh(ctx, a);
  const p = s.pending!;
  if (!p.passed.includes(a.playerId)) p.passed.push(a.playerId);
  maybeCloseEarly(ctx);
}

/** Đóng sớm khi mọi người còn sống (trừ người đánh lá cuối chuỗi) đã bỏ qua. */
export function maybeCloseEarly(ctx: Ctx) {
  const s = ctx.state;
  if (s.phase !== 'REACTION_WINDOW' || !s.pending) return;
  const top = chainTop(ctx);
  const waiting = alivePlayers(s).filter((pl) => pl.id !== top && !s.pending!.passed.includes(pl.id));
  if (waiting.length === 0) closeReaction(ctx);
}
