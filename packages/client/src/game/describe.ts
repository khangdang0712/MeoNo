import { cardName, type PlayerView, type ViewEvent } from '@meo-no/engine';
import type { LogEntry } from '../session/types';

export function playerName(v: PlayerView, id: unknown, lower = false): string {
  if (id === v.you) return lower ? 'bạn' : 'Bạn';
  return v.players.find((p) => p.id === id)?.name ?? '???';
}

/** Chuyển event thành dòng nhật ký tiếng Việt (null = không cần ghi). */
export function describeEvent(v: PlayerView, e: ViewEvent): Omit<LogEntry, 'id'> | null {
  const d = e.data as Record<string, any>;
  const n = (id: unknown) => playerName(v, id);
  const o = (id: unknown) => playerName(v, id, true);
  const c = (id: unknown) => cardName(v, String(id));
  const mine = (id: unknown) => id === v.you;
  switch (e.type) {
    case 'GAME_STARTED':
      return { text: `Ván mới bắt đầu! Chồng rút có ${d.drawPileCount} lá, trong đó ${d.explodingInPile} Mèo Nổ.`, tone: 'info' };
    case 'TURN_STARTED': {
      const extra = d.turnsRemaining > 1 ? ` (còn ${d.turnsRemaining} lượt)` : '';
      return mine(d.playerId) ? { text: `Đến lượt bạn${extra}.`, tone: 'me' } : { text: `Lượt của ${n(d.playerId)}${extra}.`, tone: 'info' };
    }
    case 'CARD_PLAYED': {
      const who = n(d.playerId);
      if (d.wasted) return null;
      const target = d.targetId ? ` vào ${o(d.targetId)}` : '';
      if (d.combo === 2) return { text: `${who} đánh cặp ${c(d.cardId)}${target}.`, tone: 'info' };
      if (d.combo === 3) return { text: `${who} đánh bộ ba ${c(d.cardId)}${target}, đòi ${c(d.requestedCardId)}.`, tone: 'info' };
      if (v.definitions.find((x) => x.id === d.cardId)?.effectHandler === 'clairvoyance')
        return { text: `👁️ ${who} dùng Thấu Thị — sẽ biết ${o(d.targetId)} giấu Mèo Nổ ở đâu.`, tone: mine(d.playerId) ? 'me' : 'info' };
      if (d.asCardId) return { text: `✨ ${who} đánh ${c(d.cardId)} hóa thân thành ${c(d.asCardId)}${target}.`, tone: 'info' };
      if (d.outOfTurn) return { text: `⚡ ${who} đánh ${c(d.cardId)} ngay trong lượt người khác${target}!`, tone: 'info' };
      return { text: `${who} đánh ${c(d.cardId)}${target}.`, tone: 'info' };
    }
    case 'NOPE_PLAYED':
      return {
        text: d.originalCanceled ? `${n(d.playerId)} Chặn! Hành động đang bị hủy.` : `${n(d.playerId)} Chặn lại! Hành động được khôi phục.`,
        tone: 'bad',
      };
    case 'ACTION_RESOLVED':
      if (d.canceled) return { text: d.reason === 'actor_left' ? 'Hành động bị hủy vì người đánh đã rời ván.' : `${c(d.cardId)} của ${o(d.actorId)} đã bị Chặn.`, tone: 'bad' };
      if (d.fizzled) return { text: `${c(d.cardId)} không có tác dụng.`, tone: 'info' };
      if (d.skippedTurns > 1) return { text: `⏭️ ${n(d.actorId)} qua hết ${d.skippedTurns} lượt — không phải rút lá nào!`, tone: mine(d.actorId) ? 'me' : 'info' };
      if (d.turnsForNext && d.targetId) return { text: `🎯 ${n(d.actorId)} vả thẳng vào ${o(d.targetId)}: ${d.turnsForNext} lượt!`, tone: mine(d.targetId) ? 'bad' : 'info' };
      if (d.turnDirection) return { text: `🔄 Vòng chơi đổi sang ${d.turnDirection === 1 ? 'thuận' : 'ngược'} chiều!`, tone: 'info' };
      return null; // TURN_STARTED sẽ nói số lượt
    case 'CARD_DRAWN': {
      if (d.empty) return { text: 'Chồng rút đã hết — kết thúc lượt không rút.', tone: 'info' };
      const where = d.fromBottom ? ' từ đáy cọc bài' : '';
      // Hớt Tay Trên: lá người này rút về tay người hớt
      if (d.takenBy) {
        if (d.bomb) return null; // EXPLODING_KITTEN_REVEALED sẽ báo
        if (mine(d.takenBy))
          return { text: d.card ? `🫳 Bạn hớt được ${c(d.card.cardId)} từ lượt rút của ${n(d.playerId)}!` : `🫳 Bạn hớt được một lá từ lượt rút của ${n(d.playerId)}.`, tone: 'good' };
        return mine(d.playerId)
          ? { text: `🫳 Lá bạn vừa rút bị ${n(d.takenBy)} hớt mất!`, tone: 'bad' }
          : { text: `🫳 ${n(d.takenBy)} hớt lá ${n(d.playerId)} vừa rút.`, tone: 'info' };
      }
      if (mine(d.playerId) && d.hidden) return { text: `🙈 Bạn rút một lá${where} (đang bị che mắt nên không biết là lá gì).`, tone: 'me' };
      if (mine(d.playerId) && d.held) return { text: `🤫 Bạn rút${where} phải Mèo Nổ nhưng nhờ Giữ Boom nên âm thầm ôm bom — người khác không biết!`, tone: 'me' };
      return mine(d.playerId) ? { text: `Bạn rút${where} được ${c(d.card?.cardId)}.`, tone: 'me' } : { text: `${n(d.playerId)} rút một lá${where}.`, tone: 'info' };
    }
    case 'EXPLODING_KITTEN_REVEALED': {
      const ticking = d.deadline ? ' — bom đang đập!' : '';
      if (d.reason === 'unprotected') return { text: `💣 ${n(d.playerId)} mất lá Giữ Boom — quả bom đang ôm lộ ra${ticking}`, tone: 'bad' };
      if (d.takenFrom) return { text: `💣 ${n(d.playerId)} hớt trúng Mèo Nổ của ${o(d.takenFrom)}${ticking}`, tone: 'bad' };
      if (d.reason === 'received') return { text: `💣 ${n(d.playerId)} nhận phải Mèo Nổ${ticking}`, tone: 'bad' };
      return { text: `💣 ${n(d.playerId)} rút phải Mèo Nổ${d.fromBottom ? ' từ đáy cọc bài' : ''}${ticking || '!'}`, tone: 'bad' };
    }
    case 'PLAYER_BLINDED':
      return { text: `🙈 ${n(d.actorId)} che mắt ${o(d.targetId)} — bài trên tay bị sương ma che kín tới hết lượt kế tiếp.`, tone: mine(d.targetId) ? 'me' : 'info' };
    case 'PLAYER_UNBLINDED':
      return { text: `👀 ${n(d.playerId)} đã hết bị che mắt.`, tone: 'info' };
    case 'BOMB_EXPLODED':
      if (d.selfDestruct) return { text: `💥 ${n(d.playerId)} không còn Gỡ Boom — chọn nổ luôn!`, tone: 'bad' };
      return { text: `💥 Bom của ${o(d.playerId)} đã nổ!`, tone: 'bad' };
    case 'DEFUSE_USED':
      if (d.auto) return { text: `✂️ Hết giờ — ${o(d.playerId)} tự động dùng ${c(d.card?.cardId)}!`, tone: 'good' };
      return { text: `✂️ ${n(d.playerId)} gỡ bom kịp lúc bằng ${c(d.card?.cardId)}!`, tone: 'good' };
    case 'BOMBS_ON_TOP':
      return { text: `☢️ ${n(d.actorId)} thả Boom Nguyên Tử: ${d.count} Mèo Nổ nằm trên cùng cọc bài!`, tone: 'bad' };
    case 'KITTEN_REINSERTED':
      if (d.kind === 'implode')
        return { text: `🕳️ ${n(d.playerId)} đặt Mèo Hố Đen (ngửa) ở vị trí ${positionLabel(d.position, d.drawPileCount - 1)}${d.auto ? ' (tự động)' : ''}.`, tone: 'bad' };
      if (d.kind === 'bury')
        return mine(d.playerId) && typeof d.position === 'number'
          ? { text: `⛏️ Bạn chôn lá đó ở vị trí ${positionLabel(d.position, d.drawPileCount - 1)}${d.auto ? ' (tự động)' : ''}.`, tone: 'me' }
          : { text: `⛏️ ${n(d.playerId)} đã bí mật chôn lá trên cùng vào cọc.`, tone: 'info' };
      if (d.watched && typeof d.position === 'number')
        return { text: `👁️ Thấu Thị: ${n(d.playerId)} giấu Mèo Nổ ở vị trí ${positionLabel(d.position, d.drawPileCount - 1)}.`, tone: 'me' };
      if (mine(d.playerId) && typeof d.position === 'number')
        return { text: `Bạn đặt Mèo Nổ ở vị trí ${positionLabel(d.position, d.drawPileCount - 1)}${d.auto ? ' (tự động)' : ''}.`, tone: 'me' };
      return { text: `${n(d.playerId)} đã bí mật đặt Mèo Nổ trở lại chồng rút.`, tone: 'info' };
    case 'PLAYER_ELIMINATED':
      return d.reason === 'left' ? { text: `${n(d.playerId)} đã rời ván.`, tone: 'bad' } : { text: `${n(d.playerId)} nổ tung và bị loại!`, tone: 'bad' };
    case 'FAVOR_REQUESTED':
      return mine(d.targetId) ? { text: `${n(d.actorId)} xin bài bạn — hãy chọn một lá để đưa.`, tone: 'me' } : { text: `Đang chờ ${n(d.targetId)} đưa bài cho ${o(d.actorId)}.`, tone: 'info' };
    case 'CARD_TRANSFERRED':
      if (mine(d.toId) && d.card && v.hand.some((x) => x.iid === d.card.iid) && v.definitions.find((x) => x.id === d.card.cardId)?.category === 'exploding')
        return { text: `🤫 Bạn nhận Mèo Nổ từ ${n(d.fromId)} — đang âm thầm ôm nhờ Giữ Boom.`, tone: 'me' };
      if (mine(d.toId)) return { text: d.card ? `Bạn nhận ${c(d.card.cardId)} từ ${n(d.fromId)}.` : `Bạn nhận một lá từ ${n(d.fromId)}.`, tone: 'good' };
      if (mine(d.fromId)) return { text: d.card ? `Bạn mất ${c(d.card.cardId)} vào tay ${n(d.toId)}.` : `Bạn đã đưa một lá cho ${n(d.toId)}.`, tone: 'bad' };
      return { text: `${n(d.fromId)} đưa một lá cho ${o(d.toId)}.`, tone: 'info' };
    case 'FUTURE_SEEN':
      if (d.reveal) return { text: `🔮 ${n(d.playerId)} lộ thiên cơ: ${(d.cards as { cardId: string }[]).map((x) => c(x.cardId)).join(' → ') || 'cọc trống'}.`, tone: 'info' };
      if (d.sharedBy) return mine(d.playerId) ? { text: `🔮 ${n(d.sharedBy)} chia sẻ ${d.count} lá trên cùng với bạn.`, tone: 'me' } : { text: `🔮 ${n(d.sharedBy)} cho ${o(d.playerId)} xem ${d.count} lá trên cùng.`, tone: 'info' };
      if (d.alter) return mine(d.playerId) ? { text: `Bạn đang xếp lại ${d.count} lá trên cùng…`, tone: 'me' } : null;
      return mine(d.playerId) ? { text: `Bạn đã xem ${d.count} lá trên cùng.`, tone: 'me' } : { text: `${n(d.playerId)} đã nhìn trước ${d.count} lá.`, tone: 'info' };
    case 'FUTURE_ALTERED':
      if (!d.count) return { text: 'Cọc bài trống — không có gì để xếp lại.', tone: 'info' };
      if (d.auto) return { text: `${n(d.playerId)} giữ nguyên thứ tự ${d.count} lá trên cùng.`, tone: 'info' };
      return mine(d.playerId) ? { text: `Bạn đã xếp lại ${d.count} lá trên cùng.`, tone: 'me' } : { text: `🎩 ${n(d.playerId)} đã bí mật xếp lại ${d.count} lá trên cùng!`, tone: 'info' };
    case 'DECK_SHUFFLED':
      return { text: '🔀 Chồng rút đã được xáo.', tone: 'info' };
    case 'DISCARD_RESHUFFLED':
      return { text: `Cọc bài hết — xáo lại ${d.count} lá (luật tùy chọn).`, tone: 'info' };
    case 'TIMEOUT':
      if (d.kind === 'turn') return { text: `⏰ ${n(d.playerId)} hết giờ — tự động rút bài.`, tone: 'info' };
      if (d.kind === 'favor') return { text: `⏰ ${n(d.playerId)} hết giờ — tự động đưa một lá.`, tone: 'info' };
      if (d.kind === 'dig') return { text: `⏰ ${n(d.playerId)} hết giờ Đào Sâu — lấy luôn lá trên cùng.`, tone: 'info' };
      if (d.kind === 'garbage') return { text: '⏰ Hết giờ Dọn Rác — ai chưa chọn bị lấy ngẫu nhiên 1 lá.', tone: 'info' };
      if (d.kind === 'reorder') return { text: `⏰ ${n(d.playerId)} hết giờ xếp lại — giữ nguyên thứ tự.`, tone: 'info' };
      return { text: `⏰ ${n(d.playerId)} hết giờ — Mèo Nổ được đặt ngẫu nhiên.`, tone: 'info' };
    case 'HANDS_SWAPPED':
      return {
        text: `🔄 ${n(d.actorId)} tráo toàn bộ bài với ${o(d.targetId)} (${d.actorCount} ↔ ${d.targetCount} lá).`,
        tone: mine(d.actorId) || mine(d.targetId) ? 'me' : 'info',
      };
    case 'TURNS_ADDED':
      return { text: `${n(d.playerId)} Tự Vả: phải chơi ${d.turnsRemaining} lượt liên tiếp.`, tone: mine(d.playerId) ? 'me' : 'info' };
    case 'TAKER_SET':
      return { text: `🫳 ${n(d.actorId)} sẽ hớt lá kế tiếp ${o(d.targetId)} rút.`, tone: mine(d.targetId) ? 'bad' : 'info' };
    case 'CARD_MARKED':
      return { text: `👁️ ${n(d.actorId)} đánh dấu ${o(d.targetId)}: lá ${c(d.card?.cardId)} bị lộ cho cả bàn.`, tone: mine(d.targetId) ? 'bad' : 'info' };
    case 'TOP_BOTTOM_SWAPPED':
      return { text: `↕️ ${n(d.playerId)} đổi chỗ lá trên cùng và dưới cùng của cọc.`, tone: 'info' };
    case 'BURY_STARTED':
      return mine(d.playerId) && d.card ? { text: `⛏️ Lá trên cùng là ${c(d.card.cardId)} — chọn chỗ chôn nó.`, tone: 'me' } : null;
    case 'DIG_STARTED':
      return mine(d.playerId) && d.card ? { text: `⛏️ Lá trên cùng là ${c(d.card.cardId)}. Lấy hay bỏ qua?`, tone: 'me' } : { text: `⛏️ ${n(d.playerId)} đang Đào Sâu…`, tone: 'info' };
    case 'DIG_CHOSEN':
      return d.take === 'next' ? { text: `⛏️ ${n(d.playerId)} bỏ qua lá trên cùng, lấy lá kế tiếp.`, tone: 'info' } : null;
    case 'GARBAGE_STARTED':
      return { text: `🗑️ ${n(d.actorId)} Dọn Rác: mỗi người bỏ 1 lá vào cọc.`, tone: 'info' };
    case 'GARBAGE_GIVEN':
      return mine(d.playerId) && d.card ? { text: `🗑️ Bạn bỏ ${c(d.card.cardId)} vào cọc.`, tone: 'me' } : null;
    case 'GARBAGE_COLLECTED':
      return { text: `🗑️ ${d.count} lá đã được xáo vào cọc rút.`, tone: 'info' };
    case 'IMPLODING_REVEALED':
      return { text: `🕳️ ${n(d.playerId)} rút phải Mèo Hố Đen — nó bị lật ngửa! Lần tới ai rút phải sẽ bị loại.`, tone: 'bad' };
    case 'PLAYER_IMPLODED':
      return { text: `🕳️ ${n(d.playerId)} rút phải Mèo Hố Đen đang ngửa — bị nuốt chửng!`, tone: 'bad' };
    case 'GAME_FINISHED':
      return { text: d.winnerId ? `🏆 ${n(d.winnerId)} thắng ván!` : 'Ván kết thúc.', tone: 'good' };
    default:
      return null;
  }
}

/** pos 0 = trên cùng; maxPos = vị trí dưới cùng. */
/** Nhãn ngắn vị trí lá khi xem trước cọc bài (Tiên Tri, Xếp Lại…): "Trên cùng", "Thứ 2"… */
export function futureSlotLabel(i: number): string {
  return i === 0 ? 'Trên cùng' : `Thứ ${i + 1}`;
}

export function positionLabel(pos: number, maxPos: number): string {
  if (pos === 0) return 'trên cùng';
  if (pos >= maxPos) return 'dưới cùng';
  return `thứ ${pos + 1} từ trên xuống`;
}
