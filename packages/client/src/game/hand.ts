import { viewDef, type CardDefinition, type CardInstance, type PlayerView } from '@meo-no/engine';

/** Chỗ giữ trong thứ tự tự xếp cho lá sắp rút (kéo lá từ cọc thả vào giữa tay bài): lá mới chưa có vị trí sẽ nằm ở đây. */
export const NEW_CARD_SLOT = '__new__';

/** Thay chỗ giữ bằng khoá của lá vừa rút (đã có cùng loại trên tay → lá nhập vào chồng đó, bỏ chỗ giữ). */
export function fillNewSlot(order: string[] | null, key: string): string[] | null {
  if (!order?.includes(NEW_CARD_SLOT)) return order;
  return order.includes(key) ? order.filter((k) => k !== NEW_CARD_SLOT) : order.map((k) => (k === NEW_CARD_SLOT ? key : k));
}

export interface HandGroup {
  key: string;
  /** Khoá để lưu thứ tự tự xếp: theo loại lá (lá bị Che Mắt thì theo từng lá — không lộ là lá gì). */
  orderKey: string;
  def: CardDefinition;
  cards: CardInstance[];
  playable: boolean;
  marked: boolean;
}

/** (Trong lượt mình) lá đánh được trước; rồi theo nhóm: chức năng → Chặn → mèo → Gỡ Boom → lá giữ → bom. */
const CATEGORY_RANK: Record<string, number> = { action: 0, reaction: 1, cat: 2, defuse: 3, passive: 4, exploding: 5, imploding: 5, hidden: 6 };

/**
 * Sắp xếp tay bài và gộp các lá giống nhau thành một chồng ×N.
 * Lá bị Che Mắt không gộp, không xếp lại (giữ nguyên thứ tự để không lộ gì); lá bị lộ đứng riêng.
 * Chỉ đưa lá đánh được lên đầu trong lượt mình — ngoài lượt giữ thứ tự cố định để bài không nhảy qua lại mỗi lần có người đánh.
 */
export function groupHand(
  v: PlayerView,
  isPlayable: (c: CardInstance, d: CardDefinition) => boolean,
  marked: Set<string>,
  playableFirst: boolean,
  /** Thứ tự người chơi tự kéo thả (danh sách orderKey); null = tự sắp xếp. Lá chưa có trong danh sách (vừa rút) nằm ở chỗ giữ NEW_CARD_SLOT, không có thì xếp cuối. */
  custom: string[] | null = null,
): HandGroup[] {
  const order = new Map(v.deckCardIds.map((id, i) => [id, i]));
  const customIdx = new Map((custom ?? []).map((k, i) => [k, i]));
  const newIdx = customIdx.get(NEW_CARD_SLOT) ?? custom?.length ?? 0;
  const groups = new Map<string, HandGroup & { rank: number[] }>();
  v.hand.forEach((c, i) => {
    const def = viewDef(v, c.cardId);
    const playable = isPlayable(c, def);
    const isMarked = marked.has(c.iid);
    const blind = def.category === 'hidden';
    const key = blind ? c.iid : `${c.cardId}|${playable ? 1 : 0}|${isMarked ? 1 : 0}`;
    const orderKey = blind ? c.iid : c.cardId;
    const g = groups.get(key);
    if (g) g.cards.push(c);
    else
      groups.set(key, {
        key,
        orderKey,
        def,
        cards: [c],
        playable,
        marked: isMarked,
        rank: [
          // Đã tự xếp: theo đúng thứ tự đó trước, lá mới chưa có vị trí thì xếp cuối
          ...(custom ? [customIdx.get(orderKey) ?? newIdx] : []),
          ...(blind ? [0, 0, 0, i] : [playable && playableFirst && !custom ? 0 : 1, CATEGORY_RANK[def.category] ?? 9, order.get(c.cardId) ?? 999, i]),
        ],
      });
  });
  return [...groups.values()]
    .sort((a, b) => {
      for (let k = 0; k < a.rank.length; k++) if (a.rank[k] !== b.rank[k]) return a.rank[k] - b.rank[k];
      return 0;
    })
    .map(({ rank: _rank, ...g }) => g);
}
