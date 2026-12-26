import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { startServer, type RunningServer } from '../src/server';
import type { ServerOptions } from '../src/options';
import { autoPlay, TestClient } from './client';

const FAST: Partial<ServerOptions> = { port: 0, host: '127.0.0.1', dataDir: null, botDelayMs: [5, 25], botPaceScale: 0, lobbyGraceMs: 400, forfeitAfterMs: 400, heartbeatMs: 60_000, autoLobbyMs: 0, autopilotAfterMs: 0 };

let servers: RunningServer[] = [];
let clients: TestClient[] = [];
afterEach(async () => {
  for (const c of clients) if (!c.closed) c.ws.terminate();
  for (const s of servers) await s.close();
  servers = [];
  clients = [];
});

async function server(opts: Partial<ServerOptions> = {}) {
  const s = await startServer({ ...FAST, ...opts });
  servers.push(s);
  return s;
}
async function client(port: number, name: string, token?: string) {
  const c = await TestClient.connect(port, name, token);
  clients.push(c);
  return c;
}

/** Tạo phòng với n người thật, tất cả sẵn sàng. Trả về [host, ...guests]. */
async function roomWith(port: number, n: number, rules: Record<string, unknown> = {}, maxPlayers = 5) {
  const host = await client(port, 'Chủ');
  host.send({ t: 'create_room', maxPlayers, isPublic: false, rules });
  await host.until(() => !!host.room, 3000, 'room');
  const code = host.room!.code;
  const all = [host];
  for (let i = 1; i < n; i++) {
    const g = await client(port, `Khách ${i}`);
    g.send({ t: 'join_room', code });
    await g.until(() => g.room?.code === code, 3000, 'join');
    g.send({ t: 'set_ready', ready: true });
    all.push(g);
  }
  await host.until(() => host.room!.players.length === n && host.room!.players.every((p) => p.isHost || p.status === 'READY'), 3000, 'all ready');
  return all;
}

async function startGame(cs: TestClient[]) {
  cs[0].send({ t: 'start_game' });
  for (const c of cs) await c.until(() => c.view?.status === 'PLAYING', 3000, 'game start');
}

const current = (cs: TestClient[]) => cs.find((c) => c.playerId === cs[0].view!.currentPlayerId)!;

describe('phòng chơi', () => {
  it('tạo phòng 2 người, bắt đầu, mọi client thấy cùng trạng thái công khai', async () => {
    const { port } = await server();
    const cs = await roomWith(port, 2);
    await startGame(cs);
    const [a, b] = cs;
    expect(a.view!.gameId).toBe(b.view!.gameId);
    expect(a.view!.currentPlayerId).toBe(b.view!.currentPlayerId);
    expect(a.view!.players.map((p) => p.handCount)).toEqual([5, 5]);
    expect(a.view!.drawPileCount).toBe(b.view!.drawPileCount);
    expect(a.room!.status).toBe('PLAYING');
    expect(a.room!.players.every((p) => p.status === 'PLAYING')).toBe(true);
  });

  it('phòng 5 người; người thứ 6 bị từ chối (ROOM_FULL)', async () => {
    const { port } = await server();
    const cs = await roomWith(port, 5);
    const extra = await client(port, 'Thừa');
    const err = extra.nextError();
    extra.send({ t: 'join_room', code: cs[0].room!.code });
    expect((await err).code).toBe('ROOM_FULL');
    await startGame(cs);
    expect(cs[4].view!.players).toHaveLength(5);
  });

  it('giới hạn số người do chủ phòng chọn (maxPlayers = 3)', async () => {
    const { port } = await server();
    const cs = await roomWith(port, 3, {}, 3);
    const extra = await client(port, 'Thừa');
    const err = extra.nextError();
    extra.send({ t: 'join_room', code: cs[0].room!.code });
    expect((await err).code).toBe('ROOM_FULL');
  });

  it('không bắt đầu được khi: một mình, có người chưa sẵn sàng, không phải chủ phòng', async () => {
    const { port } = await server();
    const host = await client(port, 'Chủ');
    host.send({ t: 'create_room', maxPlayers: 4, isPublic: false, rules: {} });
    await host.until(() => !!host.room);
    let err = host.nextError();
    host.send({ t: 'start_game' });
    expect((await err).message).toMatch(/ít nhất 2/);
    const g = await client(port, 'Khách');
    g.send({ t: 'join_room', code: host.room!.code });
    await host.until(() => host.room!.players.length === 2);
    err = host.nextError();
    host.send({ t: 'start_game' });
    expect((await err).message).toMatch(/sẵn sàng/);
    const err2 = g.nextError();
    g.send({ t: 'start_game' });
    expect((await err2).code).toBe('NOT_HOST');
  });

  it('không cho người lạ vào giữa ván', async () => {
    const { port } = await server();
    const cs = await roomWith(port, 2);
    await startGame(cs);
    const late = await client(port, 'Trễ');
    const err = late.nextError();
    late.send({ t: 'join_room', code: cs[0].room!.code });
    expect((await err).code).toBe('ROOM_IN_PROGRESS');
  });

  it('chủ phòng rời trước khi bắt đầu → chuyển quyền chủ phòng; phòng trống thì bị xóa', async () => {
    const s = await server();
    const [host, g] = await roomWith(s.port, 2);
    const code = host.room!.code;
    host.send({ t: 'leave_room' });
    await g.until(() => g.room!.players.length === 1);
    expect(g.room!.hostId).toBe(g.playerId);
    g.send({ t: 'leave_room' });
    await g.until(() => g.room === null);
    expect(s.hub.rooms.has(code)).toBe(false);
  });

  it('ghép trận nhanh đưa người chơi vào cùng một phòng công khai', async () => {
    const { port } = await server();
    const a = await client(port, 'A');
    const b = await client(port, 'B');
    a.send({ t: 'quick_match' });
    await a.until(() => !!a.room);
    b.send({ t: 'quick_match' });
    await b.until(() => !!b.room);
    expect(b.room!.code).toBe(a.room!.code);
    expect(a.room!.isPublic).toBe(true);
  });

  it('chủ phòng thêm / bớt máy', async () => {
    const { port } = await server();
    const host = await client(port, 'Chủ');
    host.send({ t: 'create_room', maxPlayers: 3, isPublic: false, rules: {} });
    await host.until(() => !!host.room);
    host.send({ t: 'add_bot' });
    host.send({ t: 'add_bot' });
    await host.until(() => host.room!.players.length === 3);
    const err = host.nextError();
    host.send({ t: 'add_bot' });
    expect((await err).code).toBe('ROOM_FULL');
    const bot = host.room!.players.find((p) => p.isBot)!;
    host.send({ t: 'remove_bot', playerId: bot.id });
    await host.until(() => host.room!.players.length === 2);
  });
});

describe('server authoritative', () => {
  it('chỉ gửi bài trên tay của chính mình; không lộ chồng rút', async () => {
    const s = await server();
    const cs = await roomWith(s.port, 3);
    await startGame(cs);
    const room = s.hub.rooms.get(cs[0].room!.code)!;
    const g = room.game!;
    for (const c of cs) {
      const mine = g.players.find((p) => p.id === c.playerId)!.hand.map((x) => x.iid).sort();
      expect(c.view!.hand.map((x) => x.iid).sort()).toEqual(mine);
      const everything = c.raw.join('');
      for (const p of g.players) if (p.id !== c.playerId) for (const card of p.hand) expect(everything).not.toContain(`"${card.iid}"`);
      for (const card of g.drawPile) expect(everything).not.toContain(`"${card.iid}"`);
    }
  });

  it('người không đúng lượt bị từ chối; người đúng lượt rút bài, mọi client nhận cùng seq', async () => {
    const { port } = await server();
    const cs = await roomWith(port, 3, { nope: { enabled: false } });
    await startGame(cs);
    const cur = current(cs);
    const other = cs.find((c) => c !== cur)!;
    const bad = await other.act({ type: 'DRAW' });
    expect(bad).toMatchObject({ ok: false, code: 'NOT_YOUR_TURN' });
    const v0 = cur.view!.version;
    const ok = await cur.act({ type: 'DRAW' });
    expect(ok.ok).toBe(true);
    for (const c of cs) await c.until(() => c.view!.version > v0);
    const seqs = cs.map((c) => c.seqs.join(','));
    expect(new Set(seqs).size).toBe(1);
    const pub = cs.map((c) => JSON.stringify({ cur: c.view!.currentPlayerId, n: c.view!.drawPileCount, v: c.view!.version, counts: c.view!.players.map((p) => p.handCount) }));
    expect(new Set(pub).size).toBe(1);
    // Lá vừa rút chỉ người rút thấy
    const drawn = cur.msgs.filter((m) => m.t === 'game').flatMap((m) => (m.t === 'game' ? m.events : [])).find((e) => e.type === 'CARD_DRAWN');
    const drawnOther = other.msgs.filter((m) => m.t === 'game').flatMap((m) => (m.t === 'game' ? m.events : [])).find((e) => e.type === 'CARD_DRAWN');
    if (drawn && (drawn.data as any).card) expect(drawnOther?.data).not.toHaveProperty('card');
  });

  it('gửi lặp cùng requestId không xử lý hai lần (không rút/cộng bài hai lần)', async () => {
    const { port } = await server();
    const cs = await roomWith(port, 2, { nope: { enabled: false } });
    await startGame(cs);
    const cur = current(cs);
    const v0 = cur.view!.version;
    const hand0 = cur.view!.hand.length;
    const pile0 = cur.view!.drawPileCount;
    const a1 = await cur.act({ type: 'DRAW' }, { requestId: 'same-1', expectedVersion: v0 });
    const a2 = await cur.act({ type: 'DRAW' }, { requestId: 'same-1', expectedVersion: v0 });
    expect(a1.ok).toBe(true);
    expect(a2).toEqual(a1);
    await new Promise((r) => setTimeout(r, 100));
    expect(cur.view!.version).toBe(v0 + 1);
    expect(cur.view!.drawPileCount).toBe(pile0 - 1);
    const drewKitten =
      cur.view!.hand.length === hand0 - 1 || cur.view!.phase === 'DEFUSE_PLACEMENT' || cur.view!.phase === 'BOMB_TICKING' || cur.view!.status === 'FINISHED';
    if (!drewKitten) expect(cur.view!.hand.length).toBe(hand0 + 1);
  });

  it('action cũ (expectedVersion lệch) bị từ chối', async () => {
    const { port } = await server();
    const cs = await roomWith(port, 2, { nope: { enabled: false } });
    await startGame(cs);
    const cur = current(cs);
    const stale = await cur.act({ type: 'DRAW' }, { expectedVersion: cur.view!.version - 1 });
    expect(stale).toMatchObject({ ok: false, code: 'STALE_VERSION' });
  });

  it('hai request gần như đồng thời: chỉ một được chấp nhận', async () => {
    const { port } = await server();
    const cs = await roomWith(port, 2, { nope: { enabled: false } });
    await startGame(cs);
    const cur = current(cs);
    const v = cur.view!.version;
    const [r1, r2] = await Promise.all([cur.act({ type: 'DRAW' }, { expectedVersion: v }), cur.act({ type: 'DRAW' }, { expectedVersion: v })]);
    expect([r1.ok, r2.ok].sort()).toEqual([false, true]);
    expect([r1, r2].find((r) => !r.ok)).toMatchObject({ code: 'STALE_VERSION' });
  });

  it('message sai định dạng hoặc LEAVE qua action bị từ chối', async () => {
    const { port } = await server();
    const cs = await roomWith(port, 2);
    await startGame(cs);
    let err = cs[0].nextError();
    cs[0].ws.send('không phải json');
    expect((await err).code).toBe('BAD_REQUEST');
    err = cs[0].nextError();
    cs[0].send({ t: 'action', requestId: 'x', expectedVersion: 1, action: { type: 'LEAVE' } });
    expect((await err).code).toBe('BAD_REQUEST');
    err = cs[0].nextError();
    cs[0].send({ t: 'action', requestId: 'y', expectedVersion: 1, action: { type: 'PLAY_COMBO', cardIids: 'abc', targetId: 'z' } } as Record<string, unknown>);
    expect((await err).code).toBe('BAD_REQUEST');
  });
});

describe('luật phòng', () => {
  it('chủ phòng bấm ổ khoá đổi công khai, khoá / mở ghế; không khoá ghế đang có người; người khác không đổi được', async () => {
    const { port } = await server();
    const [host, b] = await roomWith(port, 2);
    host.send({ t: 'set_room', isPublic: true });
    await b.until(() => b.room!.isPublic, 3000, 'công khai');
    host.send({ t: 'set_room', maxPlayers: 3 });
    await b.until(() => b.room!.maxPlayers === 3, 3000, 'khoá ghế');
    host.send({ t: 'set_room', maxPlayers: 1 });
    await b.until(() => b.room!.maxPlayers === 2, 3000, 'không khoá ghế có người');
    host.send({ t: 'set_room', maxPlayers: 9 });
    await b.until(() => b.room!.maxPlayers === 5, 3000, 'mở hết ghế');
    const err = b.nextError();
    b.send({ t: 'set_room', isPublic: false });
    expect((await err).code).toBe('NOT_HOST');
    expect(host.room!.isPublic).toBe(true);
  });

  it('chủ phòng đổi luật ở phòng chờ → mọi người thấy luật mới, người khác phải sẵn sàng lại', async () => {
    const { port } = await server();
    const [host, b] = await roomWith(port, 2);
    b.send({ t: 'set_ready', ready: true });
    await host.until(() => host.room!.players.find((p) => p.id === b.playerId)!.status === 'READY', 3000, 'ready');
    host.send({ t: 'set_rules', rules: { nope: { enabled: false }, extraBombs: 1, timeouts: { turnMs: 30000 } } });
    await b.until(() => b.room!.rules.nope.enabled === false, 3000, 'luật mới');
    // Luật không còn cho chỉnh (số bom thêm…) bị bỏ qua → giữ mặc định
    expect(b.room!.rules.extraBombs).toBe(0);
    expect(b.room!.rules.timeouts.turnMs).toBe(30000);
    expect(b.room!.players.find((p) => p.id === b.playerId)!.status).toBe('WAITING');
    const err = b.nextError();
    b.send({ t: 'set_rules', rules: {} });
    expect((await err).code).toBe('NOT_HOST');
  });
});

describe('mất kết nối & kết nối lại', () => {
  it('mất kết nối → người khác thấy DISCONNECTED; kết nối lại bằng token → khôi phục đúng trạng thái', async () => {
    const { port } = await server({ forfeitAfterMs: 5000 });
    const [a, b] = await roomWith(port, 2);
    await startGame([a, b]);
    const handBefore = b.view!.hand.map((c) => c.iid);
    const token = b.token;
    await b.close();
    await a.until(() => a.room!.players.find((p) => p.id === b.playerId)!.status === 'DISCONNECTED', 3000, 'disconnected');
    const b2 = await client(port, '', token);
    expect(b2.playerId).toBe(b.playerId);
    await b2.until(() => !!b2.view && !!b2.room, 3000, 'snapshot');
    expect(b2.view!.hand.map((c) => c.iid)).toEqual(handBefore);
    expect(b2.view!.version).toBe(a.view!.version);
    await a.until(() => a.room!.players.find((p) => p.id === b.playerId)!.status === 'PLAYING', 3000, 'reconnected');
  });

  it('mở kết nối thứ hai cùng token → kết nối cũ bị đóng', async () => {
    const { port } = await server();
    const a = await client(port, 'A');
    const a2 = await client(port, 'A', a.token);
    await a.until(() => a.closed, 2000, 'old closed');
    expect(a2.playerId).toBe(a.playerId);
  });

  it('mất kết nối quá lâu giữa ván → bị xử thua; 2 người thì người còn lại thắng', async () => {
    const { port } = await server({ forfeitAfterMs: 300 });
    const [a, b] = await roomWith(port, 2);
    await startGame([a, b]);
    await b.close();
    await a.until(() => a.view!.status === 'FINISHED', 3000, 'forfeit');
    expect(a.view!.winnerId).toBe(a.playerId);
    expect(a.view!.players.find((p) => p.id === b.playerId)!.status).toBe('LEFT');
  });

  it('bật máy chơi thay: mất kết nối giữa ván → máy chơi thay (không xử thua), ván chơi tới cùng', async () => {
    const { port } = await server({ autopilotAfterMs: 150, forfeitAfterMs: 300 });
    const [a, b] = await roomWith(port, 2, { timeouts: { bombMs: 300 } });
    await startGame([a, b]);
    await b.close();
    await a.until(() => !!a.room!.players.find((p) => p.id === b.playerId)!.autopilot, 3000, 'autopilot');
    // a tự chơi; b do máy chơi thay → ván phải kết thúc bình thường, b không bị xử thua vì mất kết nối
    const stop = autoPlay(a, 5);
    await a.until(() => a.view!.status === 'FINISHED', 60_000, 'kết thúc ván');
    stop();
    expect(a.view!.players.find((p) => p.id === b.playerId)!.status).not.toBe('LEFT');
  }, 70_000);

  it('máy chơi thay rồi người chơi quay lại → lấy lại quyền điều khiển', async () => {
    const { port } = await server({ autopilotAfterMs: 150 });
    const [a, b] = await roomWith(port, 2);
    await startGame([a, b]);
    const token = b.token;
    await b.close();
    await a.until(() => !!a.room!.players.find((p) => p.id === b.playerId)!.autopilot, 3000, 'autopilot');
    const b2 = await client(port, '', token);
    await a.until(() => !a.room!.players.find((p) => p.id === b.playerId)!.autopilot, 3000, 'hết chơi thay');
    expect(b2.playerId).toBe(b.playerId);
    expect(a.room!.players.find((p) => p.id === b.playerId)!.status).toBe('PLAYING');
  });

  it('mất kết nối ở phòng chờ quá lâu → bị đưa ra khỏi phòng', async () => {
    const { port } = await server({ lobbyGraceMs: 200 });
    const [a, b] = await roomWith(port, 2);
    await b.close();
    await a.until(() => a.room!.players.length === 1, 3000, 'kicked');
  });

  it('rời phòng giữa ván → bị loại, ván tiếp tục với người còn lại', async () => {
    const { port } = await server();
    const cs = await roomWith(port, 3, { nope: { enabled: false } });
    await startGame(cs);
    const leaver = cs[2];
    leaver.send({ t: 'leave_room' });
    await leaver.until(() => leaver.room === null);
    await cs[0].until(() => cs[0].view!.players.find((p) => p.id === leaver.playerId)!.status === 'LEFT');
    expect(cs[0].view!.status).toBe('PLAYING');
    expect(cs[0].view!.currentPlayerId).not.toBe(leaver.playerId);
  });

  it('rời bàn giữa ván → không bị loại, máy chơi thay; quay lại bàn thì tự chơi tiếp', async () => {
    const { port } = await server();
    const cs = await roomWith(port, 2, { nope: { enabled: false } });
    await startGame(cs);
    const [stay, away] = cs;
    away.send({ t: 'step_away', away: true });
    await stay.until(() => !!stay.room!.players.find((p) => p.id === away.playerId)!.autopilot, 3000, 'máy chơi thay');
    expect(stay.view!.players.find((p) => p.id === away.playerId)!.status).toBe('PLAYING');
    // Tới lượt người vắng thì máy đánh thay → ván vẫn chạy (lượt quay về người ở lại hoặc ván kết thúc)
    if (stay.view!.currentPlayerId === stay.playerId) await stay.act({ type: 'DRAW' });
    await stay.until(() => stay.view!.status === 'FINISHED' || stay.view!.currentPlayerId === stay.playerId, 5000, 'máy đánh thay');
    away.send({ t: 'step_away', away: false });
    await stay.until(() => !stay.room!.players.find((p) => p.id === away.playerId)!.autopilot, 3000, 'quay lại tự chơi');
    expect(away.room).not.toBeNull();
  });

  it('server khởi động lại giữa ván → khôi phục ván từ đĩa, người chơi kết nối lại bằng token', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'meo-no-'));
    try {
      const s1 = await server({ dataDir });
      const cs = await roomWith(s1.port, 2, { nope: { enabled: false } });
      await startGame(cs);
      const cur = current(cs);
      await cur.act({ type: 'DRAW' });
      await new Promise((r) => setTimeout(r, 50));
      const before = cs.map((c) => ({ token: c.token, id: c.playerId, hand: c.view!.hand.map((x) => x.iid), version: c.view!.version }));
      const code = cs[0].room!.code;
      await s1.close();
      servers = servers.filter((s) => s !== s1);

      const s2 = await server({ dataDir });
      expect(s2.hub.rooms.has(code)).toBe(true);
      for (const b of before) {
        const c = await client(s2.port, '', b.token);
        await c.until(() => !!c.view, 3000, 'restored view');
        expect(c.playerId).toBe(b.id);
        expect(c.view!.hand.map((x) => x.iid)).toEqual(b.hand);
        expect(c.view!.version).toBe(b.version);
        expect(c.room!.code).toBe(code);
      }
    } finally {
      rmSync(dataDir, { recursive: true, force: true });
    }
  });
});

describe('ván đầy đủ qua mạng', () => {
  it('2 người + 2 máy chơi đến hết: mọi client cùng kết quả, chơi lại được', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'meo-no-'));
    try {
      const { port } = await server({ dataDir });
      const cs = await roomWith(port, 2, { nope: { enabled: true, reactionWindowMs: 2000 }, timeouts: { bombMs: 300 } });
      cs[0].send({ t: 'add_bot' });
      cs[0].send({ t: 'add_bot' });
      await cs[0].until(() => cs[0].room!.players.length === 4);
      await startGame(cs);
      const stops = cs.map((c, i) => autoPlay(c, 100 + i));
      for (const c of cs) await c.until(() => c.view?.status === 'FINISHED', 60_000, 'kết thúc ván');
      stops.forEach((s) => s());
      const [a, b] = cs;
      expect(a.view!.winnerId).toBeTruthy();
      expect(a.view!.winnerId).toBe(b.view!.winnerId);
      expect(a.view!.eliminationOrder).toEqual(b.view!.eliminationOrder);
      // seq tăng chặt, không trùng, không thiếu đối với client online suốt ván
      for (const c of cs) expect(c.seqs).toEqual(Array.from({ length: c.seqs.length }, (_, i) => i + 1));
      await a.until(() => a.room!.status === 'FINISHED');
      const statuses = a.room!.players.map((p) => p.status);
      expect(statuses.filter((s) => s === 'WINNER')).toHaveLength(1);
      // Kết quả + event log được ghi ra đĩa
      const results = readFileSync(join(dataDir, 'results.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
      expect(results.at(-1).winnerId).toBe(a.view!.winnerId);
      expect(readdirSync(join(dataDir, 'games'))).toContain(`${a.view!.gameId}.jsonl`);

      // Chơi lại
      const oldGame = a.view!.gameId;
      a.send({ t: 'return_to_lobby' });
      await a.until(() => a.room!.status === 'LOBBY');
      b.send({ t: 'set_ready', ready: true });
      await a.until(() => a.room!.players.every((p) => p.isHost || p.status === 'READY'));
      a.send({ t: 'start_game' });
      await b.until(() => b.view!.gameId !== oldGame && b.view!.status === 'PLAYING', 3000, 'ván mới');
      expect(b.seqs).toEqual([1]);
    } finally {
      rmSync(dataDir, { recursive: true, force: true });
    }
  }, 70_000);

  it('ván kết thúc → cả phòng tự quay về phòng chờ sau autoLobbyMs', async () => {
    const { port } = await server({ autoLobbyMs: 400 });
    const cs = await roomWith(port, 2, { timeouts: { bombMs: 300 } });
    await startGame(cs);
    const stops = cs.map((c, i) => autoPlay(c, 50 + i));
    for (const c of cs) await c.until(() => c.view?.status === 'FINISHED', 60_000, 'kết thúc ván');
    stops.forEach((s) => s());
    const [a, b] = cs;
    await a.until(() => a.room!.status === 'FINISHED');
    expect(a.room!.lobbyAt).toBeGreaterThan(0);
    for (const c of cs) await c.until(() => c.room!.status === 'LOBBY', 3000, 'tự về phòng chờ');
    expect(a.room!.code).toBe(b.room!.code);
    expect(a.room!.players).toHaveLength(2);
    expect(a.room!.lobbyAt ?? null).toBeNull();
  }, 70_000);

  it('5 người thật chơi đến hết, không lệch trạng thái', async () => {
    const { port } = await server();
    const cs = await roomWith(port, 5, { nope: { enabled: true, reactionWindowMs: 2000 }, timeouts: { bombMs: 300 } });
    await startGame(cs);
    const stops = cs.map((c, i) => autoPlay(c, 7 + i));
    for (const c of cs) await c.until(() => c.view?.status === 'FINISHED', 60_000, 'kết thúc ván');
    stops.forEach((s) => s());
    const winners = new Set(cs.map((c) => c.view!.winnerId));
    expect(winners.size).toBe(1);
    const finals = new Set(cs.map((c) => JSON.stringify({ v: c.view!.version, e: c.view!.eliminationOrder, d: c.view!.discardPile.length })));
    expect(finals.size).toBe(1);
  }, 70_000);
});
