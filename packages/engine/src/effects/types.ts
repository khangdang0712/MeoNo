import type { Ctx } from '../context';
import type { CardInstance } from '../types';

export interface EffectInput {
  actorId: string;
  cardId: string;
  cards: CardInstance[];
  targetId?: string;
  requestedCardId?: string;
}

/**
 * Một hiệu ứng bài. Hợp đồng:
 * - validate(): chạy lúc đánh (trước cửa sổ Chặn), ném RuleError nếu không hợp lệ.
 * - resolve(): chạy khi hành động KHÔNG bị Chặn. Trước khi gọi, engine đã đưa ván về
 *   ACTION_WINDOW của người đánh; handler có thể kết thúc lượt hoặc mở pha lựa chọn mới.
 */
export interface EffectHandler {
  id: string;
  /** Metadata mô tả (dùng cho tài liệu / UI). */
  meta: { endsTurn: boolean; needsTarget: boolean; createsChoice: boolean };
  validate?(ctx: Ctx, input: EffectInput): void;
  resolve(ctx: Ctx, input: EffectInput): void;
}
