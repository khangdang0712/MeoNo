import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import type { Rect } from './Flights';
import { blockTouchScrollWhile, DRAG_THRESHOLD, handCardsTop } from './pointer';
import { toStagePoint, toStageRect } from './stage';

interface PileDragState {
  pointerId: number;
  startX: number;
  startY: number;
  /** Chỗ cầm so với góc trên-trái lá (hệ toạ độ sân khấu). */
  offX: number;
  offY: number;
  /** Lá trên cùng của cọc lúc bắt đầu (để trượt về khi thả hụt). */
  pile: Rect;
  active: boolean;
}

/**
 * Kéo lá trên cùng từ cọc bài thả vào tay để rút. Lá "bóng" (úp) đi theo ngón tay — di chuyển trực tiếp qua DOM;
 * thả trong vùng tay bài → onDraw (kèm vị trí lá bóng để lá rút được bay tiếp từ đó, và toạ độ x để chèn đúng chỗ), thả chỗ khác → trượt về cọc.
 * onHover: toạ độ x (sân khấu) khi lá đang lơ lửng trên tay bài, null khi ra ngoài — để tay bài mở sẵn khe chờ.
 */
export function usePileDrag(
  handRef: RefObject<HTMLElement | null>,
  onDraw: (from: Rect | null, x: number) => void,
  onHover?: (x: number | null) => void,
) {
  const [dragging, setDragging] = useState(false);
  const [over, setOver] = useState(false);
  const ghostRef = useRef<HTMLDivElement | null>(null);
  const state = useRef<PileDragState | null>(null);
  const lastPos = useRef({ x: 0, y: 0 });
  /** Chặn cú click ngay sau khi thả (để không rút thêm lần nữa). */
  const suppressClick = useRef(false);
  const onDrawRef = useRef(onDraw);
  onDrawRef.current = onDraw;
  const onHoverRef = useRef(onHover);
  onHoverRef.current = onHover;

  useEffect(() => {
    /** Đã kéo xuống tới vùng tay bài (ngang mép trên các lá trở xuống, nới thêm một chút). */
    const isOver = (x: number, y: number) => {
      const hand = handRef.current;
      if (!hand) return false;
      return toStagePoint(x, y).y > handCardsTop(hand) - 8;
    };
    const place = () => {
      const s = state.current;
      const g = ghostRef.current;
      if (!s || !g) return;
      const p = toStagePoint(lastPos.current.x, lastPos.current.y);
      // Nghiêng nhẹ theo hướng kéo cho có cảm giác cầm lá
      const tilt = Math.max(-12, Math.min(12, (p.x - (s.pile.x + s.offX)) * 0.06));
      g.style.transform = `translate(${p.x - s.offX}px, ${p.y - s.offY}px) rotate(${tilt}deg)`;
    };
    const finish = (s: PileDragState) => {
      state.current = null;
      if (!s.active) return;
      suppressClick.current = true;
      setTimeout(() => (suppressClick.current = false), 0);
    };
    const move = (e: PointerEvent) => {
      const s = state.current;
      if (!s || e.pointerId !== s.pointerId) return;
      lastPos.current = { x: e.clientX, y: e.clientY };
      if (!s.active) {
        if (Math.hypot(e.clientX - s.startX, e.clientY - s.startY) < DRAG_THRESHOLD) return;
        s.active = true;
        setDragging(true);
      }
      e.preventDefault();
      place();
      const inside = isOver(e.clientX, e.clientY);
      setOver((prev) => (prev === inside ? prev : inside));
      onHoverRef.current?.(inside ? toStagePoint(e.clientX, e.clientY).x : null);
    };
    const up = (e: PointerEvent) => {
      const s = state.current;
      if (!s || e.pointerId !== s.pointerId) return;
      finish(s);
      if (!s.active) return;
      const g = ghostRef.current;
      if (isOver(e.clientX, e.clientY)) {
        const r = g?.querySelector('.card')?.getBoundingClientRect();
        setDragging(false);
        setOver(false);
        onDrawRef.current(r ? toStageRect(r) : null, toStagePoint(e.clientX, e.clientY).x);
        return;
      }
      // Thả hụt: lá trượt về lại cọc rồi mới biến mất
      setOver(false);
      onHoverRef.current?.(null);
      if (g) {
        const anim = g.animate([{ transform: g.style.transform }, { transform: `translate(${s.pile.x}px, ${s.pile.y}px) rotate(0deg)` }], {
          duration: 260,
          easing: 'cubic-bezier(0.3, 0.9, 0.4, 1)',
          fill: 'forwards',
        });
        anim.onfinish = () => setDragging(false);
      } else setDragging(false);
    };
    const cancel = (e: PointerEvent) => {
      const s = state.current;
      if (!s || e.pointerId !== s.pointerId) return;
      finish(s);
      setDragging(false);
      setOver(false);
      onHoverRef.current?.(null);
    };
    const unblockTouch = blockTouchScrollWhile(() => state.current !== null);
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    return () => {
      unblockTouch();
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
    };
  }, [handRef]);

  // Lá bóng vừa gắn vào DOM → đặt ngay dưới ngón tay trước khi vẽ
  useLayoutEffect(() => {
    const s = state.current;
    const g = ghostRef.current;
    if (dragging && s && g) {
      const p = toStagePoint(lastPos.current.x, lastPos.current.y);
      g.style.transform = `translate(${p.x - s.offX}px, ${p.y - s.offY}px)`;
    }
  }, [dragging]);

  const start = (e: ReactPointerEvent<HTMLElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const r = toStageRect(e.currentTarget.getBoundingClientRect());
    const p = toStagePoint(e.clientX, e.clientY);
    state.current = { pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, offX: p.x - r.x, offY: p.y - r.y, pile: r, active: false };
    lastPos.current = { x: e.clientX, y: e.clientY };
  };

  return { dragging, over, ghostRef, start, suppressClick };
}
