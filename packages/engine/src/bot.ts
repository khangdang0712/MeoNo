import type { CardInstance, GameAction, GameState, Rng } from './types';
import { canNope, canWatchBomb, comboOptions, nopeCardInHand, targetsFor, validTargets, viewDef, wildChoices, type PlayerView, type ViewEvent } from './view';

/**
 * Bot chỉ dùng PlayerView (giống người thật) — không nhìn trộm chồng rút hay bài người khác.
 * Trí nhớ duy nhất: các lá đã thấy bằng Tiên Tri.
 */
export interface BotMemory {
  future?: { cardIds: string[]; drawPileCount: number };
  /** Người khác vừa nhìn / xếp trước cọc bài → cơ hội dùng Xáo Bài Ngay phá kế hoạch của họ. */
  othersPeeked?: boolean;
  /** Vị trí (0 = trên cùng) của Mèo Nổ mà bot biết chắc — do chính nó giấu, hoặc nhờ Thấu Thị. */
  bombAt?: number;
  /** Hủy diệt: còn bao nhiêu lượt của chính bot nữa mới được nhìn lén lần tiếp theo. */
  peekCooldown?: number;
}

export function observeEvent(mem: BotMemory, ev: ViewEvent, botId: string): void {
  const d = ev.data as Record<string, any>;
  switch (ev.type) {
    case 'FUTURE_SEEN':
      // Lộ Thiên Cơ: ai cũng thấy; Tiên Tri / Chia Sẻ: chỉ người được xem
      if ((d.playerId === botId || d.reveal) && Array.isArray(d.cards))
        mem.future = { cardIds: d.cards.map((c: { cardId: string }) => c.cardId), drawPileCount: -1 };
      if (d.playerId !== botId && !d.reveal) mem.othersPeeked = true;
      break;
    case 'CARD_DRAWN':
    case 'EXPLODING_KITTEN_REVEALED':
    case 'IMPLODING_REVEALED':
    case 'PLAYER_IMPLODED':
      // Rút từ dưới đáy không làm thay đổi các lá trên cùng đã biết
      if (mem.future && !d.fromBottom) mem.future.cardIds.shift();
      if (mem.bombAt !== undefined && !d.fromBottom && !d.empty) mem.bombAt = mem.bombAt > 0 ? mem.bombAt - 1 : undefined;
      break;
    case 'FUTURE_ALTERED':
      mem.future =
        d.playerId === botId && Array.isArray(d.cards) ? { cardIds: d.cards.map((c: { cardId: string }) => c.cardId), drawPileCount: -1 } : undefined;
      if (d.playerId !== botId) mem.bombAt = undefined;
      break;
    case 'TURN_STARTED':
      mem.othersPeeked = false;
      if (d.playerId === botId && (mem.peekCooldown ?? 0) > 0) mem.peekCooldown! -= 1;
      break;
    case 'DECK_SHUFFLED':
      mem.othersPeeked = false;
      mem.future = undefined;
      mem.bombAt = undefined;
      break;
    case 'KITTEN_REINSERTED':
      mem.future = undefined;
      // Tự giấu bom, hoặc nhìn thấy nhờ Thấu Thị: nhớ vị trí quả bom
      mem.bombAt = (d.kind ?? 'defuse') === 'defuse' && typeof d.position === 'number' ? d.position : undefined;
      break;
    case 'TOP_BOTTOM_SWAPPED':
    case 'GARBAGE_COLLECTED':
    case 'DIG_CHOSEN':
    case 'BURY_STARTED':
    case 'DISCARD_RESHUFFLED':
    case 'BOMBS_ON_TOP':
      mem.future = undefined;
      mem.bombAt = undefined;
      break;
  }
}

const KEEP_PRIORITY: Record<string, number> = {
  cat: 0,
  action: 3,
  reaction: 6,
  passive: 9,
  defuse: 10,
  exploding: 11,
  imploding: 11,
};
const ACTION_VALUE: Record<string, number> = {
  blindfold: 2,
  shuffle: 1,
  favor: 2,
  see_the_future: 2,
  draw_bottom: 2,
  alter_the_future: 3,
  reverse: 3,
  skip: 3,
  attack: 4,
  atomic_bomb: 4,
  bury: 4,
  dig_deeper: 3,
  swap_top_bottom: 2,
  take_next_draw: 2,
  mark: 1,
  garbage_collection: 1,
  personal_attack: 0,
};

function cardValue(v: PlayerView, cardId: string): number {
  const d = viewDef(v, cardId);
  return (KEEP_PRIORITY[d.category] ?? 1) + (ACTION_VALUE[d.effectHandler] ?? 0);
}

const pick = <T>(arr: T[], rng: Rng): T => arr[rng.int(arr.length)];
const chance = (p: number, rng: Rng) => rng.int(1000) < p * 1000;

/**
 * Thời gian bot "xem" hiệu ứng của lô event vừa xảy ra trước khi hành động tiếp (ms),
 * để nhịp ván không quá nhanh so với hoạt ảnh trên màn hình. Chỉ ảnh hưởng nhịp độ, không ảnh hưởng luật.
 */
export function botPauseAfter(events: { type: string }[]): number {
  let ms = 0;
  const at = (x: number) => (ms = Math.max(ms, x));
  for (const e of events) {
    switch (e.type) {
      case 'BOMB_EXPLODED':
      case 'PLAYER_IMPLODED':
        at(2000);
        break;
      case 'IMPLODING_REVEALED':
        at(1400);
        break;
      case 'TAKER_SET':
      case 'CARD_MARKED':
      case 'GARBAGE_COLLECTED':
      case 'TURNS_ADDED':
        at(1000);
        break;
      case 'TOP_BOTTOM_SWAPPED':
      case 'GARBAGE_GIVEN':
        at(700);
        break;
      case 'EXPLODING_KITTEN_REVEALED':
        at(1200);
        break;
      case 'BOMBS_ON_TOP':
        at(1900);
        break;
      case 'DEFUSE_USED':
      case 'BOMB_HELD':
      case 'PLAYER_ELIMINATED':
        at(1600);
        break;
      case 'CARD_PLAYED':
      case 'NOPE_PLAYED':
        at(1300);
        break;
      case 'CARD_DRAWN':
      case 'CARD_TRANSFERRED':
      case 'KITTEN_REINSERTED':
      case 'DECK_SHUFFLED':
        at(700);
        break;
      case 'TURN_STARTED':
        at(450);
        break;
    }
  }
  return ms;
}

/** Thời gian "suy nghĩ" ngẫu nhiên của bot theo pha (ms, trước khi nhân hệ số tốc độ). */
export function botThinkRange(phase: string): [number, number] {
  if (phase === 'REACTION_WINDOW') return [900, 2000];
  if (phase === 'BOMB_TICKING') return [700, 1600];
  if (phase === 'ACTION_WINDOW') return [1500, 2600];
  return [1300, 2300];
}

/** Độ thông minh mặc định của máy khi luật phòng không ghi (mọi ván, kể cả ghép trận nhanh). */
export const DEFAULT_BOT_LEVEL = 'hard' as const;

export function chooseBotAction(v: PlayerView, rng: Rng, mem: BotMemory = {}, peek?: CardInstance[]): GameAction | null {
  const me = v.you;
  if (!me || v.status !== 'PLAYING') return null;
  const self = v.players.find((p) => p.id === me);
  if (!self || self.status !== 'PLAYING') return null;
  // Độ thông minh: Khó = tận dụng mọi thông tin, giấu bom hiểm; Hủy diệt = như Khó + nhìn lén lá trên cùng (có hồi chiêu)
  const level = v.rules.botLevel ?? DEFAULT_BOT_LEVEL;
  const brutal = level === 'brutal';
  const hard = level === 'hard' || brutal;
  // Nhìn lén chỉ dùng lúc tới lượt mình quyết định; dùng xong phải chờ hồi chiêu
  if (brutal && peek?.length && v.phase === 'ACTION_WINDOW' && v.currentPlayerId === me && (mem.peekCooldown ?? 0) <= 0) {
    mem.future = { cardIds: [peek[0].cardId], drawPileCount: -1 };
    mem.peekCooldown = BOT_PEEK_COOLDOWN;
  }

  // Thấu Thị: bom của người khác đang đập / đang được đặt lại → xem họ giấu bom ở đâu
  const seer = v.hand.find((c) => viewDef(v, c.cardId).effectHandler === 'clairvoyance');
  if (seer && canWatchBomb(v) && chance(hard ? 1 : 0.7, rng)) return { type: 'PLAY_CARD', playerId: me, cardIid: seer.iid };

  if (v.phase === 'DEFUSE_PLACEMENT') {
    if (v.defuse?.playerId !== me) return null;
    // Chôn Bài trúng bom / đặt lại Mèo Hố Đen: để ngay trên cùng cho người kế tiếp
    const placing = v.defuse.card ? viewDef(v, v.defuse.card.cardId).category : null;
    if (v.defuse.kind === 'implode' || (v.defuse.kind === 'bury' && placing === 'exploding'))
      return { type: 'DEFUSE_PLACE', playerId: me, position: Math.min(pick([0, 0, 1], rng), v.drawPileCount) };
    if (v.defuse.kind === 'bury') return { type: 'DEFUSE_PLACE', playerId: me, position: 'random' };
    // Khó: giấu bom ngay trên cùng / thứ 2 — người kế tiếp lãnh đủ
    if (hard) return { type: 'DEFUSE_PLACE', playerId: me, position: Math.min(pick([0, 0, 0, 1], rng), v.drawPileCount) };
    const options: (number | 'random')[] = [0, 1, 'random', v.drawPileCount];
    const position = pick(options, rng);
    return { type: 'DEFUSE_PLACE', playerId: me, position: typeof position === 'number' ? Math.min(position, v.drawPileCount) : position };
  }

  if (v.phase === 'BOMB_TICKING') {
    // Bom đập trên avatar mình: có Gỡ Boom thì gỡ, không thì đành chờ nổ
    if (v.bomb?.playerId !== me) return null;
    // Bị Che Mắt: mò bừa một lá, cầu trời trúng Gỡ Boom
    if (v.blinded.includes(me)) return v.hand.length ? { type: 'DEFUSE', playerId: me, cardIid: pick(v.hand, rng).iid } : null;
    return v.bomb.canDefuse ? { type: 'DEFUSE', playerId: me } : null;
  }

  if (v.phase === 'AWAITING_REORDER') {
    if (v.reorder?.playerId !== me || !v.reorder.cards) return null;
    // Mình sắp rút: đặt 1 lá an toàn lên trên cho mình, bom ngay sau đó cho người kế tiếp
    const cards = v.reorder.cards;
    const bombs = cards.filter((c) => viewDef(v, c.cardId).category === 'exploding');
    const safe = cards.filter((c) => viewDef(v, c.cardId).category !== 'exploding');
    const order = safe.length ? [safe[0], ...bombs, ...safe.slice(1)] : cards;
    return { type: 'REORDER_FUTURE', playerId: me, order: order.map((c) => c.iid) };
  }

  if (v.phase === 'AWAITING_DIG') {
    if (v.dig?.playerId !== me) return null;
    const c = v.dig.card ? viewDef(v, v.dig.card.cardId).category : null;
    return { type: 'DIG_CHOICE', playerId: me, take: c === 'exploding' || c === 'imploding' ? 'next' : 'top' };
  }

  if (v.phase === 'AWAITING_GARBAGE') {
    if (!v.garbage?.waiting.includes(me) || v.hand.length === 0) return null;
    // Đang ôm bom → nhân tiện tống bom vào cọc; không thì bỏ lá ít giá trị nhất
    const bomb = v.hand.find((c) => viewDef(v, c.cardId).category === 'exploding');
    const worst = bomb ?? [...v.hand].sort((a, b) => cardValue(v, a.cardId) - cardValue(v, b.cardId))[0];
    return { type: 'GIVE_GARBAGE', playerId: me, cardIid: worst.iid };
  }

  if (v.phase === 'AWAITING_FAVOR') {
    if (v.favor?.targetId !== me || v.hand.length === 0) return null;
    // Đang ôm bom → "tặng" luôn quả bom cho người xin bài
    const bomb = v.hand.find((c) => viewDef(v, c.cardId).category === 'exploding');
    if (bomb) return { type: 'GIVE_FAVOR', playerId: me, cardIid: bomb.iid };
    const worst = [...v.hand].sort((a, b) => cardValue(v, a.cardId) - cardValue(v, b.cardId))[0];
    return { type: 'GIVE_FAVOR', playerId: me, cardIid: worst.iid };
  }

  if (v.phase === 'REACTION_WINDOW') {
    const p = v.pending;
    if (!p || p.youPassed) return null;
    const depth = p.nopes.length;
    if (canNope(v)) {
      const canceled = depth % 2 === 1;
      const nextId = nextAlive(v, p.actorId);
      const hurtsMe = p.targetId === me || (viewDef(v, p.cardId).effectHandler === 'attack' && nextId === me);
      const k = brutal ? 2 : hard ? 1.3 : 1;
      const want = (p.actorId === me && canceled && chance(0.75 * k, rng)) || (hurtsMe && !canceled && chance(0.6 * k, rng)) || chance(hard ? 0.02 : 0.04, rng);
      if (want) return { type: 'NOPE', playerId: me, cardIid: nopeCardInHand(v)!.iid, actionId: p.actionId, depth };
    }
    return { type: 'PASS_REACTION', playerId: me, actionId: p.actionId, depth };
  }

  // Ngoài lượt: người khác vừa nhìn / xếp trước cọc → Xáo Bài Ngay phá kế hoạch
  if (v.phase === 'ACTION_WINDOW' && v.currentPlayerId !== me) {
    const now = v.hand.find((c) => viewDef(v, c.cardId).playableOutOfTurn && viewDef(v, c.cardId).category === 'action');
    if (now && mem.othersPeeked) {
      mem.othersPeeked = false;
      if (chance(hard ? 0.9 : 0.6, rng)) return { type: 'PLAY_CARD', playerId: me, cardIid: now.iid };
    }
    return null;
  }
  if (v.phase !== 'ACTION_WINDOW' || v.currentPlayerId !== me) return null;
  // Bị che mắt: không biết lá gì → cứ rút
  if (v.blinded.includes(me)) return { type: 'DRAW', playerId: me };

  const byHandler = (h: string) => v.hand.find((c) => viewDef(v, c.cardId).effectHandler === h);
  const hasDefuse = v.hand.some((c) => viewDef(v, c.cardId).category === 'defuse');
  const known = mem.future?.cardIds[0];
  const topIsKitten =
    (v.knownTopBombs ?? 0) > 0 ||
    v.implodingAt === 0 ||
    mem.bombAt === 0 ||
    (known ? ['exploding', 'imploding'].includes(viewDef(v, known).category) : false);
  const play = (iid: string, targetId?: string, asCardId?: string): GameAction => {
    // Lá cần chọn người mà chưa chọn (Vả Chỉ Định…): chọn ngẫu nhiên một đối thủ hợp lệ
    const d = viewDef(v, asCardId ?? v.hand.find((c) => c.iid === iid)!.cardId);
    if (d.targetType === 'player' && !targetId) targetId = pick(targetsFor(v, d), rng)?.id;
    return { type: 'PLAY_CARD', playerId: me, cardIid: iid, targetId, ...(asCardId ? { asCardId } : {}) };
  };
  // Mèo Thần: bom trên cùng → hóa thành lá thoát thân; không thì thỉnh thoảng hóa thành Tiên Tri
  const god = byHandler('wild');
  if (god) {
    const choices = wildChoices(v);
    const as = (h: string) => choices.find((d) => d.effectHandler === h);
    const escapeAs = as('skip') ?? as('attack') ?? as('bury') ?? as('reverse');
    if (topIsKitten && escapeAs) return play(god.iid, undefined, escapeAs.id);
    const peek = as('see_the_future');
    if (peek && !known && chance(0.15, rng)) return play(god.iid, undefined, peek.id);
  }

  // Đang nợ nhiều lượt (bị Vả) mà có Qua Hết Lượt → thoát hết một lần
  const skipAll = v.hand.find((c) => viewDef(v, c.cardId).params?.all);
  if (skipAll && v.currentPlayerId === me && v.turnsRemaining >= 2 && (topIsKitten || chance(0.7, rng))) return play(skipAll.iid);

  if (topIsKitten) {
    const escape =
      byHandler('bury') ??
      byHandler('dig_deeper') ??
      byHandler('attack') ??
      byHandler('skip') ??
      byHandler('reverse') ??
      byHandler('atomic_bomb') ??
      byHandler('alter_the_future') ??
      byHandler('draw_bottom') ??
      byHandler('shuffle');
    if (escape) return play(escape.iid);
    return { type: 'DRAW', playerId: me };
  }
  if (known) return { type: 'DRAW', playerId: me }; // biết lá trên an toàn

  const alive = v.players.filter((p) => p.status === 'PLAYING').length;
  const risk = v.drawPileCount > 0 ? (alive - 1) / v.drawPileCount : 0;
  const alter = byHandler('alter_the_future');
  if (alter && chance(0.35, rng)) return play(alter.iid);
  const stf = byHandler('see_the_future');
  if (stf && chance(hard ? (risk > 0.1 ? 0.85 : 0.4) : hasDefuse ? 0.3 : 0.6, rng)) return play(stf.iid);
  const escape = byHandler('attack') ?? byHandler('skip') ?? byHandler('reverse') ?? byHandler('atomic_bomb');
  if (escape && !hasDefuse && risk > (hard ? 0.08 : 0.12) && chance(hard ? 1 : 0.75, rng)) return play(escape.iid);
  if (escape && risk > 0.3 && chance(0.5, rng)) return play(escape.iid);

  const targets = validTargets(v, true);
  const held = v.hand.some((c) => viewDef(v, c.cardId).category === 'exploding');
  const garbage = byHandler('garbage_collection');
  if (garbage && chance(held ? (hard ? 0.9 : 0.6) : 0.08, rng)) return play(garbage.iid);
  const takeCard = v.hand.find((c) => viewDef(v, c.cardId).effectHandler === 'take_next_draw');
  const takeTargets = takeCard ? targetsFor(v, viewDef(v, takeCard.cardId)) : [];
  if (takeCard && takeTargets.length && chance(0.25, rng)) return play(takeCard.iid, pick(takeTargets, rng).id);
  const markCard = byHandler('mark');
  if (markCard && targets.length && chance(0.2, rng)) return play(markCard.iid, pick(targets, rng).id);
  const swap = byHandler('swap_hands');
  const richest = [...validTargets(v, true)].sort((a, b) => b.handCount - a.handCount)[0];
  if (swap && richest && richest.handCount >= v.hand.length + 3 && chance(0.4, rng)) return play(swap.iid, richest.id);
  const reveal = byHandler('reveal_future');
  if (reveal && !known && chance(0.25, rng)) return play(reveal.iid);
  const selfAttack = byHandler('personal_attack');
  if (selfAttack && hasDefuse && risk < 0.1 && chance(0.15, rng)) return play(selfAttack.iid);
  const blindCard = byHandler('blindfold');
  const blindTargets = validTargets(v, false).filter((t) => !v.blinded.includes(t.id));
  if (blindCard && blindTargets.length && chance(0.3, rng)) return play(blindCard.iid, pick(blindTargets, rng).id);
  const favor = byHandler('favor');
  // Khó: cướp của người nhiều bài nhất (dễ có Gỡ Boom)
  const favTarget = hard ? [...targets].sort((a, b) => b.handCount - a.handCount)[0] : pick(targets, rng);
  if (favor && targets.length && chance(hard ? 0.55 : 0.35, rng)) return play(favor.iid, favTarget.id);
  const combos = comboOptions(v);
  if (combos.length && chance(0.5, rng)) {
    const c = pick(combos, rng);
    const size = pick(c.sizes, rng);
    const defuseDef = v.definitions.find((d) => d.category === 'defuse');
    return {
      type: 'PLAY_COMBO',
      playerId: me,
      cardIids: c.iids.slice(0, size),
      targetId: pick(targets, rng).id,
      requestedCardId: size === 3 ? defuseDef?.id : undefined,
    };
  }
  return { type: 'DRAW', playerId: me };
}

function nextAlive(v: PlayerView, fromId: string): string {
  const n = v.players.length;
  const dir = v.turnDirection ?? 1;
  const start = v.players.findIndex((p) => p.id === fromId);
  for (let k = 1; k <= n; k++) {
    const p = v.players[(((start + dir * k) % n) + n) % n];
    if (p.status === 'PLAYING') return p.id;
  }
  return fromId;
}

/** Hủy diệt: nhìn lén xong thì phải qua chừng này lượt của chính bot mới được nhìn tiếp. */
export const BOT_PEEK_COOLDOWN = 3;

/**
 * Hủy diệt: lá trên cùng mà máy có thể nhìn lén (chỉ khi botLevel = 'brutal'). Truyền vào chooseBotAction —
 * bot chỉ thực sự nhìn khi hết hồi chiêu (xem BotMemory.peekCooldown).
 */
export function botPeek(state: GameState): CardInstance[] | undefined {
  return state.config.rules.botLevel === 'brutal' ? state.drawPile.slice(0, 1).map((c) => ({ ...c })) : undefined;
}
