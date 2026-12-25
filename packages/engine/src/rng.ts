import type { Rng } from './types';

/** Fisher–Yates, xáo tại chỗ. */
export function shuffleInPlace<T>(arr: T[], rng: Rng): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** RNG có seed (mulberry32) — chỉ dùng cho test/mô phỏng, KHÔNG dùng cho ván thật. */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return {
    int(maxExclusive: number) {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      const r = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      return Math.floor(r * maxExclusive);
    },
  };
}

/** RNG an toàn dùng Web Crypto (có trong cả Node ≥19 và trình duyệt). */
export function cryptoRng(): Rng {
  const buf = new Uint32Array(1);
  return {
    int(maxExclusive: number) {
      if (maxExclusive <= 1) return 0;
      // rejection sampling để tránh lệch phân phối
      const limit = Math.floor(0x100000000 / maxExclusive) * maxExclusive;
      for (;;) {
        globalThis.crypto.getRandomValues(buf);
        if (buf[0] < limit) return buf[0] % maxExclusive;
      }
    },
  };
}
