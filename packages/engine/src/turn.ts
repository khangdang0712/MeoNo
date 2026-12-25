import { alivePlayers, deadlineIn, emit, getPlayer, isExploding, nextAlivePlayerId, type Ctx } from './context';
import { shuffleInPlace } from './rng';

/** Bắt đầu (các) lượt cho một người chơi. */
export function beginTurn(ctx: Ctx, playerId: string, turns: number, underAttack: boolean): void {
  const s = ctx.state;
  // Hết một lượt của người đang bị Che Mắt → hết bị che
  const prev = s.currentPlayerId;
  if (s.turnNumber > 0 && (s.blinded ?? []).includes(prev)) {
    s.blinded = s.blinded!.filter((id) => id !== prev);
    emit(ctx, { type: 'PLAYER_UNBLINDED', data: { playerId: prev } });
  }
  s.currentPlayerId = playerId;
  s.turnsRemaining = turns;
  s.underAttack = underAttack;
  s.turnNumber += 1;
  enterActionWindow(ctx);
  emit(ctx, {
    type: 'TURN_STARTED',
    data: { playerId, turnNumber: s.turnNumber, turnsRemaining: turns, underAttack },
  });
}

/** Trở về pha người chơi hiện tại được đánh bài / rút bài; đặt lại đồng hồ lượt. */
export function enterActionWindow(ctx: Ctx): void {
  const s = ctx.state;
  s.phase = 'ACTION_WINDOW';
  s.pending = null;
  s.favor = null;
  s.defuse = null;
  s.reorder = null;
  s.bomb = null;
  s.dig = null;
  // Thấu Thị chỉ có tác dụng cho quả bom đang được gỡ; xong (hoặc bom nổ) thì hết
  s.clairvoyants = [];
  // Dọn Rác bị bỏ dở (người đánh rời ván): các lá đã nộp vẫn được xáo vào cọc, không mất lá nào
  if (s.garbage?.cards.length) {
    s.drawPile.push(...s.garbage.cards);
    shuffleInPlace(s.drawPile, ctx.rng);
    s.knownTopBombs = 0;
  }
  s.garbage = null;
  s.turnDeadline = deadlineIn(ctx, s.config.rules.timeouts.turnMs);
}

/** Kết thúc MỘT lượt (sau khi rút bài an toàn, gỡ bom xong, hoặc Bỏ Lượt). */
export function finishOneTurn(ctx: Ctx): void {
  const s = ctx.state;
  if (s.turnsRemaining > 1) {
    beginTurn(ctx, s.currentPlayerId, s.turnsRemaining - 1, s.underAttack);
  } else {
    beginTurn(ctx, nextAlivePlayerId(s, s.currentPlayerId), 1, false);
  }
}

/** Kết thúc toàn bộ lượt của người hiện tại và chuyển cho người kế tiếp với số lượt cho trước. */
export function passTurnsToNext(ctx: Ctx, turns: number, underAttack: boolean): void {
  const s = ctx.state;
  beginTurn(ctx, nextAlivePlayerId(s, s.currentPlayerId), turns, underAttack);
}

/**
 * Loại người chơi: bài trên tay vào chồng bỏ (hoặc bỏ khỏi ván theo cấu hình). Mèo Nổ người đó
 * đang ôm (Giữ Boom) được chèn ngẫu nhiên trở lại chồng rút để luôn còn đủ bom kết thúc ván.
 * Trả về true nếu ván kết thúc sau khi loại.
 */
export function eliminate(ctx: Ctx, playerId: string, reason: 'exploded' | 'left'): boolean {
  const s = ctx.state;
  const p = getPlayer(s, playerId);
  const all = p.hand.splice(0);
  const bombs = all.filter((c) => isExploding(ctx, c));
  const hand = all.filter((c) => !isExploding(ctx, c));
  for (const b of bombs) s.drawPile.splice(ctx.rng.int(s.drawPile.length + 1), 0, b);
  if (s.config.rules.eliminatedHand === 'discard') s.discardPile.push(...hand);
  else s.removedFromGame.push(...hand);
  p.status = reason === 'left' ? 'LEFT' : 'ELIMINATED';
  if (s.blinded) s.blinded = s.blinded.filter((id) => id !== playerId);
  // Hớt Tay Trên liên quan tới người này hết hiệu lực
  if (s.takers) for (const [t, by] of Object.entries(s.takers)) if (t === playerId || by === playerId) delete s.takers[t];
  if (s.garbage) s.garbage.waiting = s.garbage.waiting.filter((id) => id !== playerId);
  s.eliminationOrder.push(playerId);
  emit(ctx, {
    type: 'PLAYER_ELIMINATED',
    // Không công bố số bom đang ôm được trả về cọc — việc ôm bom là bí mật
    data: { playerId, reason, discardedCards: s.config.rules.eliminatedHand === 'discard' ? hand : [] },
  });
  return checkGameOver(ctx);
}

export function checkGameOver(ctx: Ctx): boolean {
  const s = ctx.state;
  const alive = alivePlayers(s);
  if (alive.length > 1) return false;
  const winner = alive[0];
  s.status = 'FINISHED';
  s.phase = 'GAME_OVER';
  // Ván kết thúc khi Mèo Nổ còn đang chờ đặt lại / đang đập (đối thủ rời ván) → trả lá về chồng rút.
  if (s.defuse) s.drawPile.unshift(s.defuse.kitten);
  if (s.bomb) s.drawPile.unshift(s.bomb.kitten);
  if (s.garbage) s.drawPile.push(...s.garbage.cards);
  s.bomb = null;
  s.dig = null;
  s.garbage = null;
  s.pending = null;
  s.favor = null;
  s.defuse = null;
  s.reorder = null;
  s.turnDeadline = null;
  s.winnerId = winner ? winner.id : null;
  if (winner) winner.status = 'WINNER';
  emit(ctx, { type: 'GAME_FINISHED', data: { winnerId: s.winnerId, ranking: ranking(ctx) } });
  return true;
}

/** Thứ hạng: người thắng, rồi người bị loại sau cùng → bị loại đầu tiên. */
export function ranking(ctx: Ctx): string[] {
  const s = ctx.state;
  const r = s.winnerId ? [s.winnerId] : [];
  return r.concat([...s.eliminationOrder].reverse());
}
