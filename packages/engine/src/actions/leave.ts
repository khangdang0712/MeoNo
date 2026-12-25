import { emit, getActivePlayer, type Ctx } from '../context';
import { eliminate, enterActionWindow, passTurnsToNext } from '../turn';
import type { GameAction } from '../types';
import { insertKitten } from './defuse';
import { autoGiveFavor } from './favor';
import { maybeFinishGarbage } from './garbage';
import { maybeCloseEarly } from './reaction';

/**
 * Rời ván giữa chừng = bị loại (trạng thái LEFT). Trước khi loại, tự động hoàn tất mọi lựa chọn
 * đang chờ người này để ván không bị kẹt.
 */
export function leaveGame(ctx: Ctx, a: Extract<GameAction, { type: 'LEAVE' }>) {
  const s = ctx.state;
  const player = getActivePlayer(s, a.playerId);
  const wasCurrent = s.currentPlayerId === player.id;

  if (s.phase === 'AWAITING_FAVOR' && s.favor!.targetId === player.id) autoGiveFavor(ctx, { safeOnly: true });
  // Đang có bom đập trên avatar mà rời ván: bom không nổ, quay về chồng rút ở vị trí ngẫu nhiên
  if (s.phase === 'BOMB_TICKING' && s.bomb?.playerId === player.id) {
    s.drawPile.splice(ctx.rng.int(s.drawPile.length + 1), 0, s.bomb.kitten);
    s.bomb = null;
    if (!wasCurrent) enterActionWindow(ctx);
  }
  if (s.phase === 'DEFUSE_PLACEMENT' && s.defuse!.playerId === player.id) {
    insertKitten(ctx, ctx.rng.int(s.drawPile.length + 1), 'left');
    // Gỡ bom ngoài lượt (mất Giữ Boom / nhận bom): người đang có lượt chơi tiếp
    if (!wasCurrent) enterActionWindow(ctx);
  }
  // Đang Đào Sâu mà rời ván: bỏ lựa chọn, lá vẫn nằm nguyên trên cọc
  if (s.phase === 'AWAITING_DIG' && s.dig?.playerId === player.id) s.dig = null;
  if (s.phase === 'REACTION_WINDOW' && s.pending!.actorId === player.id) {
    emit(ctx, {
      type: 'ACTION_RESOLVED',
      data: { actionId: s.pending!.actionId, actorId: player.id, cardId: s.pending!.cardId, canceled: true, reason: 'actor_left' },
    });
    s.pending = null;
    // Lá đánh ngoài lượt (Xáo Bài Ngay) bị hủy vì người đánh rời ván → người đang có lượt chơi tiếp
    if (!wasCurrent) enterActionWindow(ctx);
  }

  // Dọn Rác: người rời ván không phải bỏ lá nữa (eliminate đã gỡ khỏi danh sách chờ)
  const inGarbage = s.phase === 'AWAITING_GARBAGE';
  if (eliminate(ctx, player.id, 'left')) return;
  if (wasCurrent) passTurnsToNext(ctx, 1, false);
  else if (inGarbage) maybeFinishGarbage(ctx);
  else maybeCloseEarly(ctx);
}
