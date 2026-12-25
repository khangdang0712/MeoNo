import type { RuleOverrides } from '@meo-no/engine';
import type { C2S, Intent } from '@meo-no/protocol';

/**
 * Kiểm tra hình dạng message từ client (dữ liệu không tin cậy). Trả về null nếu sai.
 * Luật chơi (đúng lượt, lá có trên tay…) do engine kiểm tra sau đó.
 */
export function parseC2S(raw: string): C2S | null {
  let m: any;
  try {
    m = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!m || typeof m !== 'object' || typeof m.t !== 'string') return null;
  const str = (x: unknown, max = 64) => typeof x === 'string' && x.length > 0 && x.length <= max;
  switch (m.t) {
    case 'hello':
      if (typeof m.name !== 'string' || m.name.length > 40) return null;
      if (m.token !== undefined && !str(m.token, 128)) return null;
      return { t: 'hello', name: m.name, token: m.token, protocol: Number(m.protocol) || 0 };
    case 'create_room':
      if (!Number.isInteger(m.maxPlayers)) return null;
      return { t: 'create_room', maxPlayers: m.maxPlayers, isPublic: !!m.isPublic, rules: sanitizeRules(m.rules) };
    case 'join_room':
      return str(m.code, 12) ? { t: 'join_room', code: String(m.code).toUpperCase().trim() } : null;
    case 'set_ready':
      return { t: 'set_ready', ready: !!m.ready };
    case 'set_rules':
      return { t: 'set_rules', rules: sanitizeRules(m.rules) };
    case 'set_bot_level':
      return m.level === 'normal' || m.level === 'hard' || m.level === 'brutal' ? { t: 'set_bot_level', level: m.level } : null;
    case 'remove_bot':
      return str(m.playerId) ? { t: 'remove_bot', playerId: m.playerId } : null;
    case 'action': {
      if (!str(m.requestId) || !Number.isInteger(m.expectedVersion)) return null;
      const action = parseIntent(m.action);
      return action ? { t: 'action', requestId: m.requestId, expectedVersion: m.expectedVersion, action } : null;
    }
    case 'quick_match':
    case 'leave_room':
    case 'add_bot':
    case 'start_game':
    case 'return_to_lobby':
    case 'sync':
    case 'ping':
      return { t: m.t };
    default:
      return null;
  }
}

function parseIntent(a: any): Intent | null {
  if (!a || typeof a !== 'object') return null;
  const id = (x: unknown) => typeof x === 'string' && x.length > 0 && x.length <= 64;
  const optId = (x: unknown) => x === undefined || id(x);
  const optInt = (x: unknown) => x === undefined || (Number.isInteger(x) && (x as number) >= 0);
  switch (a.type) {
    case 'PLAY_CARD':
      return id(a.cardIid) && optId(a.targetId) && optId(a.asCardId)
        ? { type: 'PLAY_CARD', cardIid: a.cardIid, targetId: a.targetId, ...(a.asCardId ? { asCardId: a.asCardId } : {}) }
        : null;
    case 'PLAY_COMBO':
      return Array.isArray(a.cardIids) && a.cardIids.length <= 5 && a.cardIids.every(id) && id(a.targetId) && optId(a.requestedCardId)
        ? { type: 'PLAY_COMBO', cardIids: a.cardIids, targetId: a.targetId, requestedCardId: a.requestedCardId }
        : null;
    case 'NOPE':
      return id(a.cardIid) && optId(a.actionId) && optInt(a.depth) ? { type: 'NOPE', cardIid: a.cardIid, actionId: a.actionId, depth: a.depth } : null;
    case 'PASS_REACTION':
      return optId(a.actionId) && optInt(a.depth) ? { type: 'PASS_REACTION', actionId: a.actionId, depth: a.depth } : null;
    case 'DRAW':
      return { type: 'DRAW' };
    case 'DEFUSE_PLACE':
      return a.position === 'random' || Number.isInteger(a.position) ? { type: 'DEFUSE_PLACE', position: a.position } : null;
    case 'GIVE_FAVOR':
      return id(a.cardIid) ? { type: 'GIVE_FAVOR', cardIid: a.cardIid } : null;
    case 'DEFUSE':
      return a.cardIid === undefined ? { type: 'DEFUSE' } : id(a.cardIid) ? { type: 'DEFUSE', cardIid: a.cardIid } : null;
    case 'EXPLODE_NOW':
      return { type: 'EXPLODE_NOW' };
    case 'DIG_CHOICE':
      return a.take === 'top' || a.take === 'next' ? { type: 'DIG_CHOICE', take: a.take } : null;
    case 'GIVE_GARBAGE':
      return id(a.cardIid) ? { type: 'GIVE_GARBAGE', cardIid: a.cardIid } : null;
    case 'REORDER_FUTURE':
      return Array.isArray(a.order) && a.order.length <= 10 && a.order.every(id) ? { type: 'REORDER_FUTURE', order: a.order } : null;
    // LEAVE không đi qua đây — client dùng message leave_room.
    default:
      return null;
  }
}

const clamp = (x: unknown, min: number, max: number, def: number) =>
  typeof x === 'number' && Number.isFinite(x) ? Math.min(max, Math.max(min, Math.round(x))) : def;

/** Chỉ cho phép client chỉnh một số luật trong phạm vi an toàn. */
export function sanitizeRules(r: any): RuleOverrides {
  const o: RuleOverrides = {};
  if (!r || typeof r !== 'object') return o;
  if (r.nope && typeof r.nope === 'object')
    o.nope = { enabled: r.nope.enabled !== false, reactionWindowMs: clamp(r.nope.reactionWindowMs, 2000, 15000, 4000) };
  if (r.combos && typeof r.combos === 'object') o.combos = { pair: !!r.combos.pair, threeOfAKind: !!r.combos.threeOfAKind };
  if (r.attack && typeof r.attack === 'object') o.attack = { stacking: !!r.attack.stacking };
  if (typeof r.extraBombs === 'number') o.extraBombs = clamp(r.extraBombs, 0, 2, 0);
  if (r.botLevel === 'normal' || r.botLevel === 'hard' || r.botLevel === 'brutal') o.botLevel = r.botLevel;
  if (typeof r.extraDefusesInDrawPile === 'number') o.extraDefusesInDrawPile = clamp(r.extraDefusesInDrawPile, 0, 5, 0);
  if (r.timeouts && typeof r.timeouts === 'object') {
    const turn = clamp(r.timeouts.turnMs, 0, 180000, 20000);
    o.timeouts = { turnMs: turn === 0 ? 0 : Math.max(10000, turn) };
    if (typeof r.timeouts.bombMs === 'number') o.timeouts.bombMs = clamp(r.timeouts.bombMs, 0, 15000, 7000);
  }
  return o;
}

export function sanitizeName(name: string): string {
  // eslint-disable-next-line no-control-regex
  const clean = name.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 20);
  return clean || 'Mèo ẩn danh';
}
