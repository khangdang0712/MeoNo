import { emit, type Ctx } from '../context';
import { fail } from '../errors';
import { enterActionWindow } from '../turn';
import type { CardInstance, GameAction } from '../types';
import { requirePhase } from './guards';

export function reorderFuture(ctx: Ctx, a: Extract<GameAction, { type: 'REORDER_FUTURE' }>) {
  const s = ctx.state;
  requirePhase(s, 'AWAITING_REORDER');
  if (s.reorder!.playerId !== a.playerId) fail('NOT_YOUR_TURN', 'Bạn không phải người đang xếp lại bài');
  const n = s.reorder!.count;
  const top = s.drawPile.slice(0, n);
  const valid =
    Array.isArray(a.order) && a.order.length === n && new Set(a.order).size === n && a.order.every((iid) => top.some((c) => c.iid === iid));
  if (!valid) fail('INVALID_ORDER', `Thứ tự mới phải gồm đúng ${n} lá trên cùng, mỗi lá một lần`);
  applyReorder(
    ctx,
    a.order.map((iid) => top.find((c) => c.iid === iid)!),
  );
}

/** Đặt thứ tự mới (null = giữ nguyên, khi hết giờ) rồi trả lượt lại cho người đang chơi. */
export function applyReorder(ctx: Ctx, reordered: CardInstance[] | null) {
  const s = ctx.state;
  const { playerId, count, shareWith } = s.reorder!;
  if (reordered) {
    s.drawPile.splice(0, count, ...reordered);
    // Bom trong các lá vừa xếp có thể đã đổi chỗ → cả bàn không còn biết chắc (trừ khi toàn bộ đều là bom đã biết)
    if ((s.knownTopBombs ?? 0) < count) s.knownTopBombs = 0;
  }
  emit(ctx, {
    type: 'FUTURE_ALTERED',
    data: { playerId, count, auto: !reordered },
    private: { [playerId]: { cards: s.drawPile.slice(0, count).map((c) => ({ ...c })) } },
  });
  // Chia Sẻ Tương Lai: người kế tiếp cũng được xem các lá theo thứ tự mới
  if (shareWith && s.players.some((p) => p.id === shareWith && p.status === 'PLAYING'))
    emit(ctx, {
      type: 'FUTURE_SEEN',
      data: { playerId: shareWith, count, sharedBy: playerId },
      private: { [shareWith]: { cards: s.drawPile.slice(0, count).map((c) => ({ ...c })) } },
    });
  enterActionWindow(ctx);
}
