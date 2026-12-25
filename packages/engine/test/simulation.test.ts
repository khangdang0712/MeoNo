import { describe, expect, it } from 'vitest';
import {
  applyAction,
  botPeek,
  chooseBotAction,
  getPlayerView,
  nextDeadline,
  observeEvent,
  projectEvent,
  RuleError,
  seededRng,
  tick,
  type BotMemory,
  type GameState,
  type RuleOverrides,
} from '../src';
import { allCards, newGame, T0 } from './helpers';

let lastDesc = '';
function checkInvariants(s: GameState, total: number) {
  const cards = allCards(s);
  if (cards.length !== total) throw new Error('mất/thừa lá sau: ' + lastDesc);
  expect(cards).toHaveLength(total);
  expect(new Set(cards.map((c) => c.iid)).size).toBe(total);
  const alive = s.players.filter((p) => p.status === 'PLAYING');
  if (s.status === 'PLAYING') {
    expect(alive.length).toBeGreaterThanOrEqual(2);
    expect(alive.map((p) => p.id)).toContain(s.currentPlayerId);
    expect(s.turnsRemaining).toBeGreaterThanOrEqual(1);
    // Luôn còn đủ lá chết người — Mèo Nổ / Mèo Hố Đen (trong chồng rút, đang ôm, hoặc đang chờ đặt lại / chờ xáo) để ván kết thúc được
    const lethal = (c: { cardId: string }) => c.cardId === 'exploding_kitten' || c.cardId === 'imploding_kitten';
    const held = alive.flatMap((p) => p.hand).filter(lethal).length;
    const inPile =
      s.drawPile.filter(lethal).length +
      (s.defuse && lethal(s.defuse.kitten) ? 1 : 0) +
      (s.bomb ? 1 : 0) +
      (s.garbage ? s.garbage.cards.filter(lethal).length : 0);
    expect(inPile + held).toBeGreaterThanOrEqual(alive.length - 1);
    // Luật mặc định (không xáo lại bộ bài): ngay cả khi mọi lá Giữ Boom đang ôm bom, CỌC vẫn còn đủ bom
    if (s.config.rules.emptyDrawPile !== 'reshuffleDiscard') {
      expect(inPile).toBeGreaterThanOrEqual(alive.length - 1);
      // (trong lúc đang đặt lại quả bom cuối cùng thì cọc trống tạm thời — hợp lệ)
      if (!s.defuse && !s.bomb) expect(s.drawPile.length).toBeGreaterThan(0);
    }
    // Thông tin công khai "N lá trên cùng là bom" luôn đúng
    for (let i = 0; i < (s.knownTopBombs ?? 0); i++) expect(s.drawPile[i].cardId).toBe('exploding_kitten');
    // Không ai ôm nhiều bom hơn số lá Giữ Boom
    for (const p of alive) {
      const bombs = p.hand.filter((c) => c.cardId === 'exploding_kitten').length;
      const holders = p.hand.filter((c) => c.cardId === 'hold_bomb').length;
      expect(bombs).toBeLessThanOrEqual(holders);
    }
    for (const p of s.players) if (p.status !== 'PLAYING') expect(p.hand).toHaveLength(0);
  } else {
    expect(s.phase).toBe('GAME_OVER');
    expect(s.players.filter((p) => p.status === 'WINNER')).toHaveLength(1);
    expect(alive).toHaveLength(0);
  }
}

/** Chơi một ván hoàn toàn bằng bot. Thỉnh thoảng cho thời gian trôi để kích hoạt timeout / rời ván. */
function simulate(n: number, rules: RuleOverrides, seed: number) {
  const rng = seededRng(seed);
  let { state } = newGame(n, { firstPlayer: 'random', ...rules }, seed);
  const total = allCards(state).length;
  const mem: Record<string, BotMemory> = {};
  let now = T0;
  let steps = 0;
  let timeouts = 0;
  while (state.status === 'PLAYING') {
    if (++steps > 2000) throw new Error('ván không kết thúc (quá 2000 bước)');
    now += 50;
    // 3%: để hết giờ; 0.3%: một người ngẫu nhiên rời ván
    const roll = rng.int(1000);
    if (roll < 30) {
      const d = nextDeadline(state);
      if (d !== null) {
        lastDesc = 'tick ' + state.phase;
        const r = tick(state, { rng, now: Math.max(now, d) })!;
        now = Math.max(now, d);
        state = r.state;
        timeouts++;
        feed(r.events);
        checkInvariants(state, total);
        continue;
      }
    }
    if (roll >= 30 && roll < 33) {
      const alive = state.players.filter((p) => p.status === 'PLAYING');
      lastDesc = 'leave in ' + state.phase + ' ' + JSON.stringify(state.favor) + JSON.stringify(state.pending);
      const r = applyAction(state, { type: 'LEAVE', playerId: alive[rng.int(alive.length)].id }, { rng, now });
      state = r.state;
      feed(r.events);
      checkInvariants(state, total);
      continue;
    }
    // Hỏi bot theo thứ tự ngẫu nhiên; bot nào có việc thì làm
    const order = state.players.map((p) => p.id).sort(() => rng.int(3) - 1);
    let acted = false;
    for (const pid of order) {
      const v = getPlayerView(state, pid);
      const a = chooseBotAction(v, rng, (mem[pid] ??= {}), botPeek(state));
      if (!a) continue;
      try {
        lastDesc = JSON.stringify(a);
        const r = applyAction(state, a, { rng, now }, { expectedVersion: state.version });
        state = r.state;
        feed(r.events);
        acted = true;
        break;
      } catch (e) {
        if (!(e instanceof RuleError)) throw e;
        throw new Error(`bot ${pid} gửi action không hợp lệ ${JSON.stringify(a)}: ${e.message}`);
      }
    }
    if (!acted) {
      const d = nextDeadline(state);
      expect(d).not.toBeNull(); // không bao giờ kẹt: nếu không ai làm gì thì phải có deadline
      const r = tick(state, { rng, now: d! });
      if (r) { state = r.state; feed(r.events); }
      now = d!;
    }
    checkInvariants(state, total);
  }
  return { state, steps, timeouts };

  function feed(events: ReturnType<typeof applyAction>['events']) {
    if (state.config.rules.emptyDrawPile !== 'reshuffleDiscard')
      for (const e of events) {
        expect(e.type).not.toBe('DISCARD_RESHUFFLED');
        if (e.type === 'CARD_DRAWN') expect(e.data.empty).toBeFalsy();
      }
    for (const e of events) for (const p of state.players) {
      observeEvent((mem[p.id] ??= {}), projectEvent(e, p.id), p.id);
    }
  }
}

describe('mô phỏng nhiều ván bằng bot', () => {
  const variants: [string, RuleOverrides][] = [
    ['luật nền', {}],
    ['tắt Chặn', { nope: { enabled: false } }],
    ['bật combo', { combos: { pair: true, threeOfAKind: true } }],
    ['Tấn Công cộng dồn', { attack: { stacking: true } }],
    ['máy Khó', { botLevel: 'hard' }],
    ['máy Hủy diệt (nhìn lén 1 lá, có hồi chiêu)', { botLevel: 'brutal' }],
    ['ít Gỡ Boom, tay nhỏ', { extraDefusesInDrawPile: 0, handSize: 4 }],
    ['thêm 2 Mèo Nổ', { extraBombs: 2 }],
    ['bom đập trên avatar (phải tự Gỡ Boom)', { timeouts: { bombMs: 7000 } }],
    ['luật tùy chọn xáo lại cọc', { emptyDrawPile: 'reshuffleDiscard', extraBombPerHolder: false }],
    ['không giới hạn thời gian', { timeouts: { turnMs: 0, favorMs: 0, defuseMs: 0 } }],
  ];
  for (const [name, rules] of variants) {
    it(`${name}: 2–5 người, 60 ván đều kết thúc với đúng 1 người thắng`, () => {
      const winners = new Set<string>();
      for (let seed = 1; seed <= 60; seed++) {
        const n = 2 + (seed % 4);
        const { state } = simulate(n, rules, seed * 7919);
        expect(state.status).toBe('FINISHED');
        winners.add(state.winnerId!);
      }
      expect(winners.size).toBeGreaterThan(1);
    });
  }
});
