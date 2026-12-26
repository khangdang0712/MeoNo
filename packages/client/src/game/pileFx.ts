/**
 * Hiệu ứng trên cọc bài — mọi tác động lên cọc đều có hình + tiếng riêng (dùng chung cho PileFx, sfx.deck, GameTable).
 * Thời lượng ở đây phải khớp keyframes .pfx-* trong styles.css.
 */
export type PileFxKind =
  | 'shuffle' // xáo: tách đôi, lá rơi xen kẽ, gõ gọn
  | 'bottom' // Rút Lá Đít: lá dưới đáy trượt ra
  | 'swap' // Đảo Đầu Đuôi: lá trên cùng vòng xuống đáy, lá đáy vòng lên
  | 'peek' // Tiên Tri / Lộ Thiên Cơ / Đào Sâu: vài lá trên cùng xoè lên rồi úp lại
  | 'reorder' // Xếp Lại: xoè lên, đổi chỗ cho nhau, úp lại
  | 'insert' // đặt bom lại / chôn lá: nửa trên nhấc lên, lá trượt vào giữa
  | 'stack'; // Boom Nguyên Tử: bom rơi chồng lên đầu cọc

/** Thời lượng mỗi loại (giây). */
export const PILE_FX_S: Record<PileFxKind, number> = {
  shuffle: 0.9,
  bottom: 0.5,
  swap: 0.9,
  peek: 0.9,
  reorder: 1.1,
  insert: 0.8,
  stack: 0.9,
};

/** Số lá tối đa vẽ trong hiệu ứng (đủ gợi ý, không nặng máy). */
export const PILE_FX_MAX = 5;

export interface PileFxState {
  key: number;
  kind: PileFxKind;
  /** Số lá liên quan (Tiên Tri 3, Xếp Lại 5, số bom…), đã giới hạn PILE_FX_MAX. */
  n: number;
}
