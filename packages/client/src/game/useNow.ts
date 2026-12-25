import { useSyncExternalStore } from 'react';

/** Nhịp cập nhật đồng hồ (ms). Component cùng nhịp dùng chung MỘT bộ đếm giờ. */
export const TICK_FAST = 100; // vòng bom đập quanh avatar — cần mượt
export const TICK_NORMAL = 250; // số giây, thanh đếm ngược

interface Ticker {
  now: number;
  subs: Set<() => void>;
  id: ReturnType<typeof setInterval> | null;
  subscribe: (cb: () => void) => () => void;
  getSnapshot: () => number;
}

const tickers = new Map<number, Ticker>();

function ticker(ms: number): Ticker {
  let t = tickers.get(ms);
  if (t) return t;
  const created: Ticker = {
    now: Date.now(),
    subs: new Set(),
    id: null,
    subscribe(cb) {
      created.subs.add(cb);
      if (created.id === null) {
        created.now = Date.now();
        created.id = setInterval(() => {
          created.now = Date.now();
          created.subs.forEach((f) => f());
        }, ms);
      }
      return () => {
        created.subs.delete(cb);
        if (created.subs.size === 0 && created.id !== null) {
          clearInterval(created.id);
          created.id = null;
        }
      };
    },
    // Chưa ai đăng ký (bộ đếm đang nghỉ) → làm mới giờ, nhưng giữ nguyên trong cùng một nhịp để snapshot ổn định
    getSnapshot() {
      if (created.id === null && Date.now() - created.now >= ms) created.now = Date.now();
      return created.now;
    },
  };
  tickers.set(ms, created);
  t = created;
  return t;
}

const noopSubscribe = () => () => undefined;
const zeroSnapshot = () => 0;

/**
 * Giờ hiện tại theo đồng hồ server (`Date.now() + offset`), tự cập nhật mỗi `ms`.
 * Mọi component cùng nhịp dùng chung một setInterval → cả bàn vẽ lại cùng lúc một lần,
 * thay vì mỗi đồng hồ (ghế, thanh đếm ngược, bom…) tự chạy một bộ đếm lệch nhịp nhau.
 * `active = false` (vd chưa có hạn chót) thì không đăng ký bộ đếm.
 */
export function useNow(offset: number, active = true, ms = TICK_NORMAL): number {
  const t = active ? ticker(ms) : null;
  const now = useSyncExternalStore(t ? t.subscribe : noopSubscribe, t ? t.getSnapshot : zeroSnapshot);
  return (t ? now : Date.now()) + offset;
}

/** Số giây (làm tròn lên) còn lại tới hạn chót; 0 nếu đã hết. */
export function secondsLeft(deadline: number, now: number): number {
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}
