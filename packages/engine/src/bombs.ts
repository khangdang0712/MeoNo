import { def, deadlineIn, emit, findPlayer, getActivePlayer, getPlayer, handHasCategory, holdCapacity, isBlind, isExploding, takeFromHand, type Ctx } from './context';
import { wasteBlindCard } from './actions/play';
import { fail } from './errors';
import { eliminate, enterActionWindow, finishOneTurn, passTurnsToNext } from './turn';
import type { CardInstance, GameAction, GameState } from './types';

export type BombReason = 'drawn' | 'received' | 'unprotected';

/**
 * Một lá Mèo Nổ vừa lộ ra với người chơi không còn chỗ "ôm" (rút trúng, nhận từ người khác,
 * hoặc mất lá Giữ Boom). Bom lộ công khai rồi "đập" trên avatar người đó (BOMB_TICKING): họ phải
 * tự Gỡ Boom trước hạn, hết giờ là nổ. Với timeouts.bombMs = 0 thì xử lý ngay (tự gỡ nếu có, không thì nổ).
 * Ôm bom bí mật bằng Giữ Boom được xử lý trước đó, không qua hàm này.
 * resume: 'endTurn' nếu do rút bài (xử lý xong là hết một lượt), 'continue' nếu xảy ra giữa lượt.
 */
export function resolveBomb(
  ctx: Ctx,
  playerId: string,
  kitten: CardInstance,
  resume: 'endTurn' | 'continue',
  reason: BombReason,
  extra: Record<string, unknown> = {},
) {
  const s = ctx.state;
  const ms = s.config.rules.timeouts.bombMs ?? 0;
  const deadline = ms > 0 ? ctx.now + ms : null;
  emit(ctx, {
    type: 'EXPLODING_KITTEN_REVEALED',
    data: { playerId, card: kitten, reason, drawPileCount: s.drawPile.length, deadline, ...extra },
  });
  if (deadline !== null) {
    s.phase = 'BOMB_TICKING';
    s.turnDeadline = null;
    s.bomb = { playerId, kitten, deadline, resume, reason };
    return;
  }
  const p = getPlayer(s, playerId);
  const defuse = handHasCategory(ctx, p, 'defuse');
  if (defuse) startDefusePlacement(ctx, playerId, defuse, kitten, resume, reason);
  else explode(ctx, playerId, kitten, resume);
}

/** Quả bom đang đập của người này (dùng chung cho Gỡ Boom / Nổ luôn); không có hoặc không phải của họ thì báo lỗi. */
function ownBomb(s: GameState, playerId: string): NonNullable<GameState['bomb']> {
  if (s.phase !== 'BOMB_TICKING' || !s.bomb) fail('WRONG_PHASE', 'Không có quả bom nào đang đập');
  if (s.bomb.playerId !== playerId) fail('NOT_YOUR_TURN', 'Đây không phải quả bom của bạn');
  return s.bomb;
}

/**
 * Lệnh DEFUSE: người có bom đang đập dùng Gỡ Boom. Bị Che Mắt thì phải chọn mò một lá (cardIid):
 * trúng Gỡ Boom là gỡ được, trúng lá khác thì lá đó bị phí và bom vẫn tiếp tục đập.
 */
export function defuseNow(ctx: Ctx, a: Extract<GameAction, { type: 'DEFUSE' }>) {
  const s = ctx.state;
  const bomb = ownBomb(s, a.playerId);
  const p = getActivePlayer(s, a.playerId);
  const blind = isBlind(s, a.playerId);
  let defuse: CardInstance | undefined;
  if (a.cardIid !== undefined) {
    const card = p.hand.find((c) => c.iid === a.cardIid);
    if (!card) fail('CARD_NOT_IN_HAND', 'Lá bài không có trên tay bạn');
    if (def(ctx, card.cardId).category === 'defuse') defuse = card;
    else if (blind) return wasteBlindCard(ctx, a.playerId, card.iid);
    else fail('CARD_NOT_PLAYABLE', 'Chỉ lá Gỡ Boom mới gỡ được bom');
  } else {
    if (blind) fail('CARD_NOT_PLAYABLE', 'Bạn đang bị Che Mắt — hãy chọn một lá trên tay');
    defuse = handHasCategory(ctx, p, 'defuse');
  }
  if (!defuse) fail('CARD_NOT_IN_HAND', 'Bạn không có lá Gỡ Boom');
  const { kitten, resume, reason } = bomb;
  s.bomb = null;
  startDefusePlacement(ctx, a.playerId, defuse, kitten, resume, reason);
}

/** Lệnh EXPLODE_NOW: chủ quả bom đang đập chọn nổ luôn (không chờ hết giờ, không tự dùng Gỡ Boom). */
export function explodeNow(ctx: Ctx, a: Extract<GameAction, { type: 'EXPLODE_NOW' }>) {
  const s = ctx.state;
  const bomb = ownBomb(s, a.playerId);
  const { playerId, kitten, resume } = bomb;
  s.bomb = null;
  explode(ctx, playerId, kitten, resume, true);
}

/**
 * Hết giờ bom đập mà chưa gỡ: còn Gỡ Boom thì tự dùng, không thì nổ.
 * Không tự gỡ (phải tự tay gỡ, hết giờ là nổ) khi:
 * - đang bị Che Mắt — phải tự mò đúng lá Gỡ Boom;
 * - quả bom lộ ra do mất lá Giữ Boom, hoặc trên tay vẫn đang ôm bom nhờ Giữ Boom.
 */
export function bombTimeout(ctx: Ctx) {
  const s = ctx.state;
  const { playerId, kitten, resume, reason } = s.bomb!;
  s.bomb = null;
  const p = getPlayer(s, playerId);
  const defuse = handHasCategory(ctx, p, 'defuse');
  if (defuse && canAutoDefuse(ctx, playerId, reason)) startDefusePlacement(ctx, playerId, defuse, kitten, resume, reason, true);
  else explode(ctx, playerId, kitten, resume);
}

export function canAutoDefuse(ctx: Ctx, playerId: string, reason: BombReason): boolean {
  const s = ctx.state;
  if (isBlind(s, playerId) || reason === 'unprotected') return false;
  return !getPlayer(s, playerId).hand.some((c) => isExploding(ctx, c));
}

function startDefusePlacement(ctx: Ctx, playerId: string, defuse: CardInstance, kitten: CardInstance, resume: 'endTurn' | 'continue', reason: BombReason, auto = false) {
  const s = ctx.state;
  const p = getPlayer(s, playerId);
  s.discardPile.push(takeFromHand(p, defuse.iid));
  s.phase = 'DEFUSE_PLACEMENT';
  s.turnDeadline = null;
  s.defuse = { playerId, kitten, deadline: deadlineIn(ctx, s.config.rules.timeouts.defuseMs), resume };
  emit(ctx, {
    type: 'DEFUSE_USED',
    data: { playerId, card: defuse, deadline: s.defuse.deadline, drawPileCount: s.drawPile.length, reason, ...(auto ? { auto: true } : {}) },
  });
}

function explode(ctx: Ctx, playerId: string, kitten: CardInstance, resume: 'endTurn' | 'continue' = 'continue', selfDestruct = false) {
  const s = ctx.state;
  emit(ctx, { type: 'BOMB_EXPLODED', data: { playerId, card: kitten, ...(selfDestruct ? { selfDestruct: true } : {}) } });
  s.discardPile.push(kitten);
  const wasCurrent = s.currentPlayerId === playerId;
  if (eliminate(ctx, playerId, 'exploded')) return;
  if (wasCurrent) passTurnsToNext(ctx, 1, false);
  // Bom từ lá rút của người đang có lượt (Hớt Tay Trên) → người đó hết một lượt
  else if (resume === 'endTurn') finishOneTurn(ctx);
  // Nổ ngoài lượt (mất Giữ Boom / nhận bom): người đang có lượt chơi tiếp
  else enterActionWindow(ctx);
}

/** Sau khi Gỡ Boom và đặt bom xong: hết lượt (nếu do rút bài) hoặc người có lượt chơi tiếp. */
export function afterDefusePlaced(ctx: Ctx, resume: 'endTurn' | 'continue' = 'endTurn') {
  if (resume === 'endTurn') finishOneTurn(ctx);
  else enterActionWindow(ctx);
}

/** Người chơi đang ôm nhiều bom hơn số lá Giữ Boom → quả bom thừa phát nổ (hoặc được gỡ). */
export function checkHeldBombs(ctx: Ctx, playerId: string, reason: BombReason) {
  const s = ctx.state;
  const p = findPlayer(s, playerId);
  if (s.status !== 'PLAYING' || !p || p.status !== 'PLAYING' || holdCapacity(ctx, p) >= 0) return;
  const bombs = p.hand.filter((c) => isExploding(ctx, c));
  const kitten = takeFromHand(p, bombs[bombs.length - 1].iid);
  resolveBomb(ctx, playerId, kitten, 'continue', reason);
}

/**
 * Gọi sau mỗi lần một lá đổi chủ (Cướp Bài, combo). Nhận Mèo Nổ mà còn chỗ Giữ Boom thì âm thầm ôm
 * (CARD_TRANSFERRED vốn chỉ hai bên thấy lá); hết chỗ thì bom lộ ra và nổ / được gỡ.
 */
export function afterTransfer(ctx: Ctx, fromId: string, toId: string, card: CardInstance) {
  checkHeldBombs(ctx, toId, 'received');
  checkHeldBombs(ctx, fromId, 'unprotected');
}

export function heldCount(ctx: Ctx, playerId: string): number {
  return getPlayer(ctx.state, playerId).hand.filter((c) => isExploding(ctx, c)).length;
}

/** Chèn bom vào các vị trí ngẫu nhiên của chồng rút. */
export function returnBombsToPile(ctx: Ctx, bombs: CardInstance[]) {
  for (const b of bombs) ctx.state.drawPile.splice(ctx.rng.int(ctx.state.drawPile.length + 1), 0, b);
}
