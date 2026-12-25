import { drawForCurrent, drawAction } from './actions/draw';
import { insertKitten, placeKitten } from './actions/defuse';
import { autoGiveFavor, giveFavor } from './actions/favor';
import { leaveGame } from './actions/leave';
import { playCard, playCombo } from './actions/play';
import { applyReorder, reorderFuture } from './actions/reorder';
import { closeReaction, passReaction, playNope } from './actions/reaction';
import { emit, type Ctx } from './context';
import { fail } from './errors';
import { afterDefusePlaced, bombTimeout, defuseNow, explodeNow } from './bombs';
import { digChoice, finishDig } from './actions/dig';
import { autoGarbage, giveGarbage } from './actions/garbage';
import type { ApplyOptions, ApplyResult, EngineContext, GameAction, GameState } from './types';

/**
 * Các action không kiểm tra version toàn cục: phản hồi Chặn tự kiểm tra bằng actionId/depth; Dọn Rác cho
 * nhiều người chọn cùng lúc (mỗi người chỉ bỏ được 1 lá — đã kiểm tra bằng danh sách chờ).
 */
const VERSIONLESS: ReadonlySet<GameAction['type']> = new Set(['NOPE', 'PASS_REACTION', 'LEAVE', 'GIVE_GARBAGE']);

/** Bản nháp để reducer sửa: chép sâu state (state đầu vào không bị đụng tới) + rng / giờ của lần chạy. */
function makeCtx(state: GameState, ec: EngineContext): Ctx {
  return { state: structuredClone(state), rng: ec.rng, now: ec.now, events: [] };
}

/**
 * Hàm thuần: nhận state + ý định, trả về state mới + danh sách event.
 * Ném RuleError nếu không hợp lệ (state đầu vào không bị thay đổi).
 */
export function applyAction(state: GameState, action: GameAction, ec: EngineContext, opts: ApplyOptions = {}): ApplyResult {
  if (state.status === 'FINISHED') fail('GAME_OVER', 'Ván đã kết thúc');
  if (!VERSIONLESS.has(action.type) && opts.expectedVersion !== undefined && opts.expectedVersion !== state.version)
    fail('STALE_VERSION', 'Trạng thái ván đã thay đổi, hành động này đã cũ');
  const ctx = makeCtx(state, ec);
  switch (action.type) {
    case 'PLAY_CARD': playCard(ctx, action); break;
    case 'PLAY_COMBO': playCombo(ctx, action); break;
    case 'NOPE': playNope(ctx, action); break;
    case 'PASS_REACTION': passReaction(ctx, action); break;
    case 'DRAW': drawAction(ctx, action); break;
    case 'DEFUSE_PLACE': placeKitten(ctx, action); break;
    case 'GIVE_FAVOR': giveFavor(ctx, action); break;
    case 'REORDER_FUTURE': reorderFuture(ctx, action); break;
    case 'DEFUSE': defuseNow(ctx, action); break;
    case 'EXPLODE_NOW': explodeNow(ctx, action); break;
    case 'DIG_CHOICE': digChoice(ctx, action); break;
    case 'GIVE_GARBAGE': giveGarbage(ctx, action); break;
    case 'LEAVE': leaveGame(ctx, action); break;
    default: fail('UNKNOWN_ACTION', 'Hành động không hợp lệ');
  }
  pruneMarks(ctx.state);
  ctx.state.version += 1;
  return { state: ctx.state, events: ctx.events };
}

/** Đánh Dấu chỉ còn hiệu lực khi lá vẫn nằm trên tay người bị đánh dấu. */
function pruneMarks(s: GameState) {
  if (!s.marks?.length) return;
  s.marks = s.marks.filter((m) => s.players.find((p) => p.id === m.playerId)?.hand.some((c) => c.iid === m.iid));
}

/** Mốc thời gian sớm nhất server cần gọi tick(), hoặc null. */
export function nextDeadline(state: GameState): number | null {
  if (state.status === 'FINISHED') return null;
  switch (state.phase) {
    case 'REACTION_WINDOW': return state.pending!.deadline;
    case 'AWAITING_FAVOR': return state.favor!.deadline;
    case 'AWAITING_REORDER': return state.reorder!.deadline;
    case 'BOMB_TICKING': return state.bomb?.deadline ?? null;
    case 'DEFUSE_PLACEMENT': return state.defuse!.deadline;
    case 'AWAITING_DIG': return state.dig?.deadline ?? null;
    case 'AWAITING_GARBAGE': return state.garbage?.deadline ?? null;
    case 'ACTION_WINDOW': return state.turnDeadline;
    default: return null;
  }
}

/**
 * Xử lý mọi deadline đã hết hạn tại thời điểm now (đóng cửa sổ Chặn, tự đưa bài, tự đặt Mèo Nổ,
 * tự rút khi hết giờ lượt). Trả về null nếu không có gì thay đổi.
 */
export function tick(state: GameState, ec: EngineContext): ApplyResult | null {
  const ctx = makeCtx(state, ec);
  for (let guard = 0; guard < 16; guard++) {
    const s = ctx.state;
    const d = nextDeadline(s);
    if (d === null || d > ec.now) break;
    switch (s.phase) {
      case 'REACTION_WINDOW':
        closeReaction(ctx);
        break;
      case 'AWAITING_FAVOR':
        emit(ctx, { type: 'TIMEOUT', data: { kind: 'favor', playerId: s.favor!.targetId } });
        autoGiveFavor(ctx);
        break;
      case 'BOMB_TICKING':
        bombTimeout(ctx);
        break;
      case 'AWAITING_REORDER':
        emit(ctx, { type: 'TIMEOUT', data: { kind: 'reorder', playerId: s.reorder!.playerId } });
        applyReorder(ctx, null);
        break;
      case 'DEFUSE_PLACEMENT': {
        const resume = s.defuse!.resume;
        emit(ctx, { type: 'TIMEOUT', data: { kind: 'defuse', playerId: s.defuse!.playerId } });
        insertKitten(ctx, ctx.rng.int(s.drawPile.length + 1), 'timeout');
        afterDefusePlaced(ctx, resume);
        break;
      }
      case 'AWAITING_DIG':
        emit(ctx, { type: 'TIMEOUT', data: { kind: 'dig', playerId: s.dig!.playerId } });
        finishDig(ctx, 'top', true);
        break;
      case 'AWAITING_GARBAGE':
        emit(ctx, { type: 'TIMEOUT', data: { kind: 'garbage', players: s.garbage!.waiting } });
        autoGarbage(ctx);
        break;
      case 'ACTION_WINDOW':
        emit(ctx, { type: 'TIMEOUT', data: { kind: 'turn', playerId: s.currentPlayerId } });
        drawForCurrent(ctx);
        break;
    }
  }
  if (ctx.events.length === 0) return null;
  pruneMarks(ctx.state);
  ctx.state.version += 1;
  return { state: ctx.state, events: ctx.events };
}
