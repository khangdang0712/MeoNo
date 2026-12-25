import { afterDefusePlaced } from '../bombs';
import { emit, type Ctx } from '../context';
import { fail } from '../errors';
import type { GameAction } from '../types';
import { requirePhase } from './guards';

export function placeKitten(ctx: Ctx, a: Extract<GameAction, { type: 'DEFUSE_PLACE' }>) {
  const s = ctx.state;
  requirePhase(s, 'DEFUSE_PLACEMENT');
  if (s.defuse!.playerId !== a.playerId) fail('NOT_YOUR_TURN', 'Không phải bạn đang gỡ bom');
  const max = s.drawPile.length;
  let pos: number;
  if (a.position === 'random') pos = ctx.rng.int(max + 1);
  else if (Number.isInteger(a.position) && a.position >= 0 && a.position <= max) pos = a.position;
  else fail('INVALID_POSITION', `Vị trí phải từ 0 (trên cùng) đến ${max} (dưới cùng)`);
  const resume = s.defuse!.resume;
  insertKitten(ctx, pos, a.position === 'random' ? 'random' : 'chosen');
  afterDefusePlaced(ctx, resume);
}

/**
 * Chèn lá đang chờ đặt lại vào cọc. Mèo Nổ (sau Gỡ Boom) và Chôn Bài: bí mật — người khác chỉ biết đã đặt lại.
 * Mèo Hố Đen đã ngửa: công khai vị trí (lá nằm ngửa trong cọc, ai cũng thấy).
 */
export function insertKitten(ctx: Ctx, pos: number, how: 'chosen' | 'random' | 'timeout' | 'left') {
  const s = ctx.state;
  const { playerId, kitten, kind = 'defuse' } = s.defuse!;
  s.drawPile.splice(pos, 0, kitten);
  s.defuse = null;
  // Lá chen vào giữa các lá bom đã biết trên cùng → chỉ còn biết chắc các lá phía trên nó
  s.knownTopBombs = Math.min(s.knownTopBombs ?? 0, pos);
  const open = !!kitten.faceUp;
  emit(ctx, {
    type: 'KITTEN_REINSERTED',
    data: { playerId, kind, drawPileCount: s.drawPile.length, auto: how === 'timeout' || how === 'left', ...(open ? { position: pos, card: kitten } : {}) },
    private: {
      // Thấu Thị: người đã dùng cũng biết vị trí (chỉ với Mèo Nổ sau Gỡ Boom)
      ...Object.fromEntries((kind === 'defuse' ? (s.clairvoyants ?? []) : []).filter((id) => id !== playerId).map((id) => [id, { position: pos, watched: true }])),
      [playerId]: { position: pos, how },
    },
  });
  if (kind === 'defuse') s.clairvoyants = [];
}
