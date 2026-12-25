import { toStageRect } from './stage';

/** Kéo quá ngưỡng này (px) mới tính là kéo — chạm / nhấp nhẹ vẫn là chạm. Dùng chung cho mọi thao tác kéo lá. */
export const DRAG_THRESHOLD = 10;

/** Mép trên các lá trong tay bài, theo hệ toạ độ sân khấu (đã tính xoay 90° trên điện thoại). */
export function handCardsTop(hand: HTMLElement): number {
  const r = toStageRect(hand.getBoundingClientRect());
  const pad = parseFloat(getComputedStyle(hand).paddingTop) || 0;
  return r.y + pad;
}

/**
 * Chặn cuộn / nảy trang của trình duyệt trong lúc đang cầm lá hoặc lướt tay bài.
 * iOS (Safari, Zalo…) không phải lúc nào cũng tôn trọng `touch-action` — trình duyệt tự cuộn sẽ làm đứt thao tác kéo.
 * Trả về hàm gỡ bỏ (gọi khi dọn effect).
 */
export function blockTouchScrollWhile(isActive: () => boolean): () => void {
  const onMove = (e: TouchEvent) => {
    if (isActive()) e.preventDefault();
  };
  window.addEventListener('touchmove', onMove, { passive: false });
  return () => window.removeEventListener('touchmove', onMove);
}

/** Chừa mép (px) khi cuộn một lá vào tầm nhìn của tay bài. */
const HAND_SCROLL_PAD = 16;

/**
 * Cuộn NGANG tay bài cho lá `slot` hiện hẳn ra. Không dùng `scrollIntoView` — hàm đó cuộn cả các khung bên ngoài
 * (kể cả bàn chơi `overflow: hidden`), làm cả bàn bị đẩy lên khi lá trong tay đang chìm dưới mép màn hình.
 */
export function scrollHandTo(hand: HTMLElement, slot: HTMLElement, behavior: ScrollBehavior = 'smooth') {
  const left = slot.offsetLeft - hand.offsetLeft;
  if (left < hand.scrollLeft + HAND_SCROLL_PAD) hand.scrollTo({ left: left - HAND_SCROLL_PAD, behavior });
  else if (left + slot.offsetWidth > hand.scrollLeft + hand.clientWidth - HAND_SCROLL_PAD)
    hand.scrollTo({ left: left + slot.offsetWidth - hand.clientWidth + HAND_SCROLL_PAD, behavior });
}
