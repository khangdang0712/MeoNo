import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { blockTouchScrollWhile, DRAG_THRESHOLD, handCardsTop } from './pointer';
import { haptic } from './sound';
import { toStagePoint, toStageRect } from './stage';

/** Chỉ coi là lướt tay bài khi đi ngang rõ rệt (ngang > 2 lần dọc) — kéo xiên về phía bàn vẫn là kéo lá. */
const PAN_RATIO = 2;
/** Đang lướt mà kéo ngón tay lên phía bàn quá ngần này (px) → chuyển sang kéo lá đó. */
const LIFT_TO_DRAG = 34;
/** Nới vùng thả cho dễ trúng, nhất là trên điện thoại. */
const DROP_SLOP = 24;
/** Ấn giữ lá đứng yên ngần này (ms) thì nhấc lá lên để kéo đi đâu cũng được (xếp lại thứ tự / đánh). */
const LONG_PRESS_MS = 350;

/** Xếp lại thứ tự lá trong tay bằng kéo thả (ấn giữ rồi kéo ngang). */
export interface ReorderHandlers {
  /** Lá đang được kéo trong vùng tay bài: x (toạ độ sân khấu) để vẽ vạch chèn; null = đã ra khỏi tay bài. */
  onHover: (x: number | null) => void;
  /** Thả trong vùng tay bài: xếp lá `iid` vào vị trí ứng với x. */
  onDrop: (iid: string, x: number) => void;
}

interface DragState {
  /** null: chạm vào chỗ trống của tay bài — chỉ lướt, không kéo lá. */
  iid: string | null;
  pointerId: number;
  startX: number;
  startY: number;
  /** Điểm bắt đầu trong hệ toạ độ sân khấu (đã tính xoay 90° trên điện thoại). */
  stageX: number;
  stageY: number;
  /** Vị trí con trỏ so với góc trên-trái lá bài lúc bắt đầu kéo. */
  offX: number;
  offY: number;
  /** pending: chưa rõ; drag: kéo lá; pan: lướt tay bài. */
  mode: 'pending' | 'drag' | 'pan';
  startScroll: number;
  lastX: number;
  lastT: number;
  /** Vận tốc lướt (px/ms) để trôi tiếp khi thả tay. */
  vel: number;
  /** Lá bài được chạm (để đo lại chỗ cầm khi chuyển từ lướt sang kéo). */
  el: HTMLElement;
  /** Hẹn giờ ấn giữ để nhấc lá. */
  pressTimer: ReturnType<typeof setTimeout> | null;
}

/**
 * Kéo lá bài trên tay thả vào một vùng (ô "Bài đã đánh") — dùng pointer events nên chạy cả chuột
 * lẫn cảm ứng. Lá "bóng" đi theo con trỏ được di chuyển trực tiếp qua DOM để không render lại cả
 * bàn chơi ở mỗi lần con trỏ di chuyển.
 */
export function useCardDrag(
  dropRef: RefObject<HTMLElement | null>,
  onDrop: (iid: string, ghostRect: DOMRect | null) => void,
  /** Tay bài (cuộn ngang): lướt dọc theo tay bài thì cuộn thay vì kéo lá. */
  scrollRef?: RefObject<HTMLElement | null>,
  /**
   * true: thả ở BẤT KỲ đâu phía trên tay bài là đánh (thả lại vào tay bài = huỷ) — khỏi phải nhắm đúng ô nhỏ,
   * không còn nhầm với cọc bài. false: phải thả trúng vùng dropRef (vd bàn tay mèo khi bị Cướp Bài).
   */
  anywhereAbove?: () => boolean,
  /** Cho phép xếp lại thứ tự lá trong tay: thả lá trong vùng tay bài = đặt lá vào chỗ đó. */
  reorder?: ReorderHandlers,
) {
  const anywhereRef = useRef(anywhereAbove);
  anywhereRef.current = anywhereAbove;
  const reorderRef = useRef(reorder);
  reorderRef.current = reorder;
  const [dragIid, setDragIid] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const ghostRef = useRef<HTMLDivElement | null>(null);
  const state = useRef<DragState | null>(null);
  const lastPos = useRef({ x: 0, y: 0 });
  /** Chặn cú click trình duyệt bắn ra ngay sau khi thả (để không bật/tắt chọn lá). */
  const suppressClick = useRef(false);
  const onDropRef = useRef(onDrop);
  onDropRef.current = onDrop;
  /** Vòng rAF đang cho tay bài trôi tiếp sau khi lướt. */
  const glide = useRef<number | null>(null);
  const stopGlide = () => {
    if (glide.current !== null) cancelAnimationFrame(glide.current);
    glide.current = null;
  };

  useEffect(() => {
    const isOver = (x: number, y: number) => {
      const hand = scrollRef?.current;
      if (hand && anywhereRef.current?.()) {
        // Phía trên mép trên các lá trong tay
        return toStagePoint(x, y).y < handCardsTop(hand) - 6;
      }
      const r = dropRef.current?.getBoundingClientRect();
      return !!r && x >= r.left - DROP_SLOP && x <= r.right + DROP_SLOP && y >= r.top - DROP_SLOP && y <= r.bottom + DROP_SLOP;
    };
    const placeGhost = () => {
      const s = state.current;
      if (!s || !ghostRef.current) return;
      // Lá bóng là position: fixed trong "sân khấu" (có thể đang xoay 90°) → đổi toạ độ con trỏ sang hệ đó
      const p = toStagePoint(lastPos.current.x, lastPos.current.y);
      ghostRef.current.style.transform = `translate(${p.x - s.offX}px, ${p.y - s.offY}px) rotate(-5deg)`;
    };
    const end = (s: DragState) => {
      if (s.pressTimer) clearTimeout(s.pressTimer);
      state.current = null;
      setDragIid(null);
      setOver(false);
      reorderRef.current?.onHover(null);
      if (s.mode === 'pending') return;
      suppressClick.current = true;
      setTimeout(() => (suppressClick.current = false), 0);
    };
    /** Thả tay khi đang lướt: tay bài trôi tiếp rồi chậm dần. */
    const startGlide = (v: number) => {
      const el = scrollRef?.current;
      if (!el || Math.abs(v) < 0.05) return;
      let last = performance.now();
      const step = (t: number) => {
        const dt = Math.min(32, t - last);
        last = t;
        el.scrollLeft -= v * dt;
        v *= Math.pow(0.94, dt / 16);
        glide.current = Math.abs(v) > 0.02 ? requestAnimationFrame(step) : null;
      };
      glide.current = requestAnimationFrame(step);
    };

    const move = (e: PointerEvent) => {
      const s = state.current;
      if (!s || e.pointerId !== s.pointerId) return;
      lastPos.current = { x: e.clientX, y: e.clientY };
      const p = toStagePoint(e.clientX, e.clientY);
      const dx = p.x - s.stageX;
      const dy = p.y - s.stageY;
      if (s.mode === 'pending') {
        if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
        // Đã di chuyển trước khi đủ thời gian ấn giữ → không nhấc lá nữa, xử lý như lướt / kéo thường
        if (s.pressTimer) clearTimeout(s.pressTimer);
        s.pressTimer = null;
        const el = scrollRef?.current;
        const scrollable = !!el && el.scrollWidth > el.clientWidth + 2;
        // Lướt dọc theo tay bài (và tay bài cuộn được) → cuộn; kéo lên / xiên → kéo lá
        if (s.iid === null || (scrollable && Math.abs(dx) > Math.abs(dy) * PAN_RATIO)) {
          s.mode = 'pan';
          s.startScroll = el?.scrollLeft ?? 0;
        } else {
          s.mode = 'drag';
          setDragIid(s.iid);
        }
      }
      e.preventDefault();
      // Đang lướt mà kéo lên phía bàn → cầm lá đó lên (lướt tìm lá rồi kéo luôn, không cần nhấc tay)
      if (s.mode === 'pan' && s.iid !== null && -dy > LIFT_TO_DRAG) {
        s.mode = 'drag';
        // Lá đã trôi theo tay bài → cầm lá ở giữa cho lá bóng nằm ngay dưới ngón tay
        const r = toStageRect(s.el.getBoundingClientRect());
        s.offX = r.w / 2;
        s.offY = r.h * 0.6;
        setDragIid(s.iid);
      }
      if (s.mode === 'pan') {
        const el = scrollRef?.current;
        if (el) el.scrollLeft = s.startScroll - dx;
        const now = performance.now();
        const dt = now - s.lastT;
        if (dt > 0) s.vel = 0.7 * ((p.x - s.lastX) / dt) + 0.3 * s.vel;
        s.lastX = p.x;
        s.lastT = now;
        return;
      }
      placeGhost();
      const inside = isOver(e.clientX, e.clientY);
      setOver((prev) => (prev === inside ? prev : inside));
      // Còn trong vùng tay bài → báo vị trí để vẽ vạch chèn (xếp lại thứ tự)
      reorderRef.current?.onHover(inside ? null : p.x);
    };
    const up = (e: PointerEvent) => {
      const s = state.current;
      if (!s || e.pointerId !== s.pointerId) return;
      if (s.mode === 'pan') {
        end(s);
        // Dừng tay một lúc rồi mới thả thì không trôi
        if (performance.now() - s.lastT < 80) startGlide(s.vel);
        return;
      }
      const dropped = s.mode === 'drag' && s.iid !== null && isOver(e.clientX, e.clientY);
      // Đo vị trí lá bóng trước khi nó bị gỡ khỏi DOM — lá đánh ra sẽ bay tiếp từ đúng chỗ thả
      const ghostRect = dropped ? (ghostRef.current?.querySelector('.card')?.getBoundingClientRect() ?? null) : null;
      // Thả lại trong tay bài = đặt lá vào chỗ đó (xếp lại thứ tự)
      const reorderAt = s.mode === 'drag' && s.iid !== null && !dropped ? toStagePoint(e.clientX, e.clientY).x : null;
      end(s);
      if (dropped) onDropRef.current(s.iid!, ghostRect);
      else if (reorderAt !== null) reorderRef.current?.onDrop(s.iid!, reorderAt);
    };
    const cancel = (e: PointerEvent) => {
      const s = state.current;
      if (s && e.pointerId === s.pointerId) end(s);
    };
    // Đang cầm lá / lướt tay bài: không để trình duyệt tự cuộn làm đứt thao tác
    const unblockTouch = blockTouchScrollWhile(() => state.current !== null);
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    return () => {
      unblockTouch();
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      stopGlide();
    };
  }, [dropRef, scrollRef]);

  // Lá bóng vừa được gắn vào DOM → đặt ngay vào vị trí con trỏ trước khi vẽ (không nháy ở góc màn hình)
  useLayoutEffect(() => {
    const s = state.current;
    if (dragIid && s && ghostRef.current) {
      const p = toStagePoint(lastPos.current.x, lastPos.current.y);
      ghostRef.current.style.transform = `translate(${p.x - s.offX}px, ${p.y - s.offY}px) rotate(-5deg)`;
    }
  }, [dragIid]);

  const start = (iid: string | null, e: ReactPointerEvent<HTMLElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (state.current) return; // đã bắt từ lá bài (sự kiện nổi lên tay bài) — không ghi đè
    stopGlide();
    const r = toStageRect(e.currentTarget.getBoundingClientRect());
    const p = toStagePoint(e.clientX, e.clientY);
    state.current = {
      iid,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      stageX: p.x,
      stageY: p.y,
      offX: p.x - r.x,
      offY: p.y - r.y,
      mode: 'pending',
      startScroll: scrollRef?.current?.scrollLeft ?? 0,
      lastX: p.x,
      lastT: performance.now(),
      vel: 0,
      el: e.currentTarget,
      pressTimer: null,
    };
    // Ấn giữ lá đứng yên → nhấc lá lên (rung nhẹ), kéo đi đâu cũng được: ngang để xếp lại, lên bàn để đánh
    const s = state.current;
    if (iid !== null && reorderRef.current)
      s.pressTimer = setTimeout(() => {
        if (state.current !== s || s.mode !== 'pending') return;
        s.mode = 'drag';
        setDragIid(iid);
        haptic(12);
      }, LONG_PRESS_MS);
    lastPos.current = { x: e.clientX, y: e.clientY };
  };

  return { dragIid, over, ghostRef, start, suppressClick };
}
