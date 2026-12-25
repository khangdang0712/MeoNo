/** Âm thanh tổng hợp bằng WebAudio — không dùng file âm thanh bên ngoài. */
let ctx: AudioContext | null = null;
let muted = (() => {
  try {
    return localStorage.getItem('meo-no:muted') === '1';
  } catch {
    return false;
  }
})();

export const isMuted = () => muted;
const muteListeners = new Set<(m: boolean) => void>();
/** Nghe thay đổi tắt/bật âm thanh (nhạc nền dùng để dừng / phát lại). */
export function onMuteChange(cb: (m: boolean) => void): () => void {
  muteListeners.add(cb);
  return () => muteListeners.delete(cb);
}
export function setMuted(m: boolean) {
  muted = m;
  try {
    localStorage.setItem('meo-no:muted', m ? '1' : '0');
  } catch {
    /* bỏ qua */
  }
  muteListeners.forEach((cb) => cb(m));
}

/** Rung nhẹ (Android; iOS không hỗ trợ thì bỏ qua). Tắt âm thanh thì cũng không rung. */
export function haptic(pattern: number | number[]) {
  // Trình duyệt chặn rung (và ghi lỗi ra console) khi người dùng chưa chạm vào trang lần nào
  if (muted || navigator.userActivation?.hasBeenActive === false) return;
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* trình duyệt chặn khi chưa có thao tác người dùng — bỏ qua */
  }
}

const noiseCache = new Map<string, AudioBuffer>();

/**
 * Nguồn tiếng nhiễu trắng dài `dur` giây, tắt dần theo luỹ thừa `fade` (0 = không tắt dần) — dùng chung cho
 * tiếng quẹt bài, xáo bài, nổ… Bộ đệm được tạo một lần rồi dùng lại (khỏi sinh hàng nghìn mẫu ngẫu nhiên mỗi lần phát).
 */
function noiseSource(a: AudioContext, dur: number, fade: number): AudioBufferSourceNode {
  const key = `${a.sampleRate}:${dur}:${fade}`;
  let buf = noiseCache.get(key);
  if (!buf) {
    buf = a.createBuffer(1, Math.floor(a.sampleRate * dur), a.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (fade ? (1 - i / data.length) ** fade : 1);
    noiseCache.set(key, buf);
  }
  const src = a.createBufferSource();
  src.buffer = buf;
  return src;
}

/** AudioContext dùng chung (kể cả cho nhạc nền); null nếu trình duyệt không hỗ trợ. */
export function sharedAudio(): AudioContext | null {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function ac(): AudioContext | null {
  if (muted) return null;
  return sharedAudio();
}

function tone(freq: number, dur: number, type: OscillatorType = 'sine', gain = 0.15, delay = 0, slideTo?: number) {
  const a = ac();
  if (!a) return;
  const t = a.currentTime + delay;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(dur: number, gain = 0.3, lowpass = 800) {
  const a = ac();
  if (!a) return;
  const src = noiseSource(a, dur, 2);
  const f = a.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = lowpass;
  const g = a.createGain();
  g.gain.value = gain;
  src.connect(f).connect(g).connect(a.destination);
  src.start();
}

/** Lúc tay mèo chạm má trong hiệu ứng Vả (giây, khớp với keyframes .slap-* trong styles.css: 26% của 700ms). */
export const SLAP_IMPACT_S = 0.18;

/** Tiếng "bốp" của cú tát: nhiễu rất ngắn qua dải ~1,8kHz (giòn) + tiếng "thịch" trầm, phát lúc `delay` giây. */
function slapHit(delay = 0) {
  const a = ac();
  if (!a) return;
  const t = a.currentTime + delay;
  const src = noiseSource(a, 0.09, 3);
  const f = a.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = 1800;
  f.Q.value = 0.8;
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.45, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
  src.connect(f).connect(g).connect(a.destination);
  src.start(t);
  tone(150, 0.12, 'sine', 0.14, delay, 60);
}

/** Tiếng "vút" mềm của lá bài lướt qua: nhiễu qua bộ lọc dải quét từ trầm lên cao, to dần rồi tắt. */
function swoosh(dur = 0.22, gain = 0.07, delay = 0) {
  const a = ac();
  if (!a) return;
  const t = a.currentTime + delay;
  const src = noiseSource(a, dur, 0);
  const f = a.createBiquadFilter();
  f.type = 'bandpass';
  f.Q.value = 1.2;
  f.frequency.setValueAtTime(700, t);
  f.frequency.exponentialRampToValueAtTime(2600, t + dur);
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + dur * 0.55);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(a.destination);
  src.start(t);
}

/** Tiếng nổ lớn: nhiễu trầm quét xuống + tiếng "thùm" + lách tách, qua compressor cho "dày". */
function bigBoom() {
  const a = ac();
  if (!a) return;
  const t = a.currentTime;
  const comp = a.createDynamicsCompressor();
  comp.threshold.value = -18;
  comp.ratio.value = 8;
  // Âm lượng tổng của tiếng nổ (giảm mạnh cho đỡ chói tai)
  const master = a.createGain();
  master.gain.value = 0.12;
  comp.connect(master).connect(a.destination);
  const burst = (start: number, dur: number, gain: number, fFrom: number, fTo: number) => {
    const src = noiseSource(a, dur, 1.6);
    const f = a.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(fFrom, t + start);
    f.frequency.exponentialRampToValueAtTime(fTo, t + start + dur);
    const g = a.createGain();
    g.gain.value = gain;
    src.connect(f).connect(g).connect(comp);
    src.start(t + start);
  };
  burst(0, 1.6, 1.2, 2400, 90);
  burst(0.05, 0.9, 0.7, 6000, 400);
  const o = a.createOscillator();
  const og = a.createGain();
  o.type = 'sine';
  o.frequency.setValueAtTime(120, t);
  o.frequency.exponentialRampToValueAtTime(28, t + 0.9);
  og.gain.setValueAtTime(0.0001, t);
  og.gain.exponentialRampToValueAtTime(0.9, t + 0.02);
  og.gain.exponentialRampToValueAtTime(0.0001, t + 1.0);
  o.connect(og).connect(comp);
  o.start(t);
  o.stop(t + 1.05);
  for (let i = 0; i < 7; i++) burst(0.15 + Math.random() * 0.7, 0.05, 0.35, 8000, 3000);
}

export const sfx = {
  draw: () => tone(520, 0.09, 'triangle', 0.12, 0, 780),
  /** Đánh bài: "vút" nhẹ rồi một tiếng "tinh" trong khi lá đáp xuống bàn. */
  play: () => { swoosh(); tone(1046, 0.18, 'sine', 0.06, 0.16); tone(1568, 0.12, 'sine', 0.025, 0.16); },
  /** Lá Vả: tay mèo vung "vút" tới rồi "bốp" đúng lúc chạm má (khớp hiệu ứng SlapFx). */
  slap: () => { swoosh(0.16, 0.06); slapHit(SLAP_IMPACT_S); },
  /** Cướp Bài: tay mèo "vút" ra, "chộp" một cái rồi kéo về. */
  grab: () => { swoosh(0.3, 0.06); tone(300, 0.08, 'triangle', 0.08, 0.48, 180); swoosh(0.35, 0.05, 0.74); },
  myTurn: () => { tone(660, 0.12, 'sine', 0.12); tone(990, 0.16, 'sine', 0.1, 0.1); },
  nope: () => { tone(180, 0.22, 'square', 0.08); tone(140, 0.25, 'square', 0.07, 0.08); },
  explode: bigBoom,
  defuse: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.14, 'triangle', 0.12, i * 0.07)),
  shuffle: () => { for (let i = 0; i < 5; i++) setTimeout(() => noise(0.05, 0.08, 4000), i * 45); },
  eliminated: () => tone(300, 0.7, 'sawtooth', 0.1, 0, 60),
  win: () => [523, 659, 784, 659, 784, 1046].forEach((f, i) => tone(f, 0.18, 'triangle', 0.13, i * 0.11)),
  tick: () => tone(1200, 0.03, 'square', 0.04),
  /** Lộ Mèo Nổ: tiếng "bùm" trầm nhẹ + ngòi xèo khẽ, không còi báo động chói tai. */
  fuse: () => {
    tone(220, 0.35, 'sine', 0.1, 0, 110);
    tone(330, 0.3, 'triangle', 0.05, 0.12, 247);
    noise(0.6, 0.05, 1800);
  },
  /** Đồng hồ bom: "tích" / "tắc" gỗ nhẹ, xen kẽ. */
  bombTick: (tock: boolean) => tone(tock ? 520 : 700, 0.05, 'sine', 0.05),
  /** Những giây cuối: nhịp dồn hơn, cao dần nhẹ. */
  bombBeep: (urgency: number) => tone(660 + urgency * 220, 0.07, 'sine', 0.06),
};
