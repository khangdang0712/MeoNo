import { defOf } from './config';
import { fail } from './errors';
import type { CardDefinition, CardInstance, GameEvent, GameState, PlayerState, Rng } from './types';

/** Ngữ cảnh biến đổi trong một lần xử lý action: state đã được clone, được phép mutate. */
export interface Ctx {
  state: GameState;
  rng: Rng;
  now: number;
  events: GameEvent[];
}

export function emit(ctx: Ctx, event: GameEvent): void {
  ctx.events.push(event);
}

export function def(ctx: Ctx, cardId: string): CardDefinition {
  return defOf(ctx.state.config, cardId);
}

export function findPlayer(state: GameState, playerId: string): PlayerState | undefined {
  return state.players.find((p) => p.id === playerId);
}

export function getPlayer(state: GameState, playerId: string): PlayerState {
  const p = findPlayer(state, playerId);
  if (!p) fail('NOT_A_PLAYER', 'Người chơi không thuộc ván này');
  return p;
}

export function getActivePlayer(state: GameState, playerId: string): PlayerState {
  const p = getPlayer(state, playerId);
  if (p.status !== 'PLAYING') fail('PLAYER_NOT_ACTIVE', 'Bạn đã bị loại hoặc đã rời ván');
  return p;
}

export function alivePlayers(state: GameState): PlayerState[] {
  return state.players.filter((p) => p.status === 'PLAYING');
}

/** Người còn sống kế tiếp theo thứ tự ghế và chiều vòng chơi (bỏ qua người đã bị loại). */
export function nextAlivePlayerId(state: GameState, fromId: string): string {
  const n = state.players.length;
  const dir = state.turnDirection ?? 1; // state lưu từ bản cũ không có trường này
  const start = state.players.findIndex((p) => p.id === fromId);
  for (let k = 1; k <= n; k++) {
    const p = state.players[(((start + dir * k) % n) + n) % n];
    if (p.status === 'PLAYING') return p.id;
  }
  return fromId;
}

export function takeFromHand(player: PlayerState, iid: string): CardInstance {
  const idx = player.hand.findIndex((c) => c.iid === iid);
  if (idx < 0) fail('CARD_NOT_IN_HAND', 'Lá bài không có trên tay bạn');
  return player.hand.splice(idx, 1)[0];
}

export function handHasCategory(ctx: Ctx, player: PlayerState, category: CardDefinition['category']) {
  return player.hand.find((c) => def(ctx, c.cardId).category === category);
}

export const isExploding = (ctx: Ctx, c: CardInstance) => def(ctx, c.cardId).category === 'exploding';
/** Lá Giữ Boom: mỗi lá cho phép giữ 1 Mèo Nổ trên tay mà không nổ. */
export const isBombHolder = (ctx: Ctx, c: CardInstance) => def(ctx, c.cardId).effectHandler === 'hold_bomb';

/** Số Mèo Nổ người chơi còn có thể ôm thêm (âm = đang ôm quá số lá Giữ Boom). */
export function holdCapacity(ctx: Ctx, player: PlayerState): number {
  let n = 0;
  for (const c of player.hand) {
    if (isBombHolder(ctx, c)) n++;
    else if (isExploding(ctx, c)) n--;
  }
  return n;
}

export function newActionId(state: GameState): string {
  state.actionCounter += 1;
  return `${state.gameId}:a${state.actionCounter}`;
}

/** ms ≤ 0 = tắt giới hạn thời gian → null (an toàn khi serialize JSON). */
export function deadlineIn(ctx: Ctx, ms: number): number | null {
  return ms > 0 ? ctx.now + ms : null;
}

/** Người chơi đang bị Che Mắt (không được thấy bài trên tay mình). */
export const isBlind = (state: GameState, playerId: string) => (state.blinded ?? []).includes(playerId);
