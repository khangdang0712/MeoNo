import { viewDef, type CardDefinition, type CardInstance, type PlayerView } from '@meo-no/engine';

export interface HandGroup {
  key: string;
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
export function groupHand(v: PlayerView, isPlayable: (c: CardInstance, d: CardDefinition) => boolean, marked: Set<string>, playableFirst: boolean): HandGroup[] {
  const order = new Map(v.deckCardIds.map((id, i) => [id, i]));
  const groups = new Map<string, HandGroup & { rank: number[] }>();
  v.hand.forEach((c, i) => {
    const def = viewDef(v, c.cardId);
    const playable = isPlayable(c, def);
    const isMarked = marked.has(c.iid);
    const blind = def.category === 'hidden';
    const key = blind ? c.iid : `${c.cardId}|${playable ? 1 : 0}|${isMarked ? 1 : 0}`;
    const g = groups.get(key);
    if (g) g.cards.push(c);
    else
      groups.set(key, {
        key,
        def,
        cards: [c],
        playable,
        marked: isMarked,
        rank: blind ? [0, 0, 0, i] : [playable && playableFirst ? 0 : 1, CATEGORY_RANK[def.category] ?? 9, order.get(c.cardId) ?? 999, i],
      });
  });
  return [...groups.values()]
    .sort((a, b) => {
      for (let k = 0; k < a.rank.length; k++) if (a.rank[k] !== b.rank[k]) return a.rank[k] - b.rank[k];
      return 0;
    })
    .map(({ rank: _rank, ...g }) => g);
}
