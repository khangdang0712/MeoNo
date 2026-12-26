import type { PileFxKind } from './pileFx';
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
/** Âm lượng chung của tiếng nổ / bị loại (người chơi muốn nhẹ nhàng, không chói, không căng thẳng). */
const SOFT_LEVEL = 0.35;
/** Mọi âm trên khoảng này bị cắt bớt: không rít, không lách tách sắc. */
const SOFT_LOWPASS_HZ = 3000;

/** Đường ra "êm" dùng chung (theo từng AudioContext): lọc cắt âm cao + nén nhẹ + vang mềm 2,4 giây. */
const softOuts = new WeakMap<AudioContext, { dry: GainNode; verb: GainNode }>();
function softOut(a: AudioContext) {
  let o = softOuts.get(a);
  if (o) return o;
  const lp = a.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = SOFT_LOWPASS_HZ;
  const comp = a.createDynamicsCompressor();
  comp.threshold.value = -16;
  comp.ratio.value = 6;
  const level = a.createGain();
  level.gain.value = SOFT_LEVEL;
  lp.connect(comp).connect(level).connect(a.destination);
  // Vang: xung đáp ứng là nhiễu tắt dần, lọc bớt cao cho ấm
  const ir = a.createBuffer(2, Math.floor(a.sampleRate * 2.4), a.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3;
  }
  const conv = a.createConvolver();
  conv.buffer = ir;
  const verbLp = a.createBiquadFilter();
  verbLp.type = 'lowpass';
  verbLp.frequency.value = 1800;
  conv.connect(verbLp).connect(lp);
  const dry = a.createGain();
  dry.connect(lp);
  const verb = a.createGain();
  verb.connect(conv);
  o = { dry, verb };
  softOuts.set(a, o);
  return o;
}

/** Nút vào cho một âm "êm": đi thẳng + gửi `verbAmt` sang vang. */
function softInput(a: AudioContext, verbAmt: number): GainNode {
  const { dry, verb } = softOut(a);
  const input = a.createGain();
  const send = a.createGain();
  send.gain.value = verbAmt;
  input.connect(dry);
  input.connect(send).connect(verb);
  return input;
}

function envelope(a: AudioContext, t: number, peak: number, attack: number, dur: number): GainNode {
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  return g;
}

/** Bom nổ — "Bùm mềm vang": một tiếng bùm tròn, mềm, vang nhẹ như trong hội trường lớn. */
function softBoom() {
  const a = ac();
  if (!a) return;
  const t = a.currentTime;
  const out = softInput(a, 0.6);
  const o = a.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(140, t);
  o.frequency.exponentialRampToValueAtTime(48, t + 0.6);
  o.connect(envelope(a, t, 0.75, 0.012, 0.6)).connect(out);
  o.start(t);
  o.stop(t + 0.65);
  const n = noiseSource(a, 0.5, 2.2);
  const f = a.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.setValueAtTime(900, t);
  f.frequency.exponentialRampToValueAtTime(140, t + 0.5);
  n.connect(f).connect(envelope(a, t, 0.45, 0.005, 0.5)).connect(out);
  n.start(t);
}

/** Bị loại — "Bóng bay xì hơi": bóng xì "phìu phìu" bay vòng rồi xẹp. `delay` để nối sau tiếng nổ. */
function balloonDeflate(delay = 0) {
  const a = ac();
  if (!a) return;
  const t = a.currentTime + delay;
  const out = softInput(a, 0.2);
  const o = a.createOscillator();
  o.type = 'triangle';
  o.frequency.setValueAtTime(420, t);
  o.frequency.linearRampToValueAtTime(620, t + 0.4);
  o.frequency.linearRampToValueAtTime(380, t + 0.8);
  o.frequency.exponentialRampToValueAtTime(160, t + 1.3);
  const lfo = a.createOscillator();
  lfo.frequency.value = 18;
  const depth = a.createGain();
  depth.gain.value = 40;
  lfo.connect(depth).connect(o.frequency);
  o.connect(envelope(a, t, 0.14, 0.05, 1.35)).connect(out);
  o.start(t);
  o.stop(t + 1.4);
  lfo.start(t);
  lfo.stop(t + 1.4);
  const n = noiseSource(a, 1.3, 0.5);
  const f = a.createBiquadFilter();
  f.type = 'bandpass';
  f.Q.value = 1.2;
  f.frequency.setValueAtTime(900, t);
  f.frequency.exponentialRampToValueAtTime(500, t + 1.3);
  n.connect(f).connect(envelope(a, t, 0.12, 0.005, 1.3)).connect(out);
  n.start(t);
}

/** Số tiếng "lật lá" trong một lần xào. */
const RIFFLE_TICKS = 22;

/** Tiếng lật một lá bài: nhiễu rất ngắn qua dải ~2,2kHz. */
function deckTick(a: AudioContext, out: AudioNode, t: number, peak = 0.32) {
  const n = noiseSource(a, 0.015, 2);
  const f = a.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = 2200 + Math.random() * 400;
  f.Q.value = 1.2;
  n.connect(f).connect(envelope(a, t, peak * (0.85 + Math.random() * 0.3), 0.001, 0.015)).connect(out);
  n.start(t);
}

/** Tiếng "cộp" gõ cọc bài xuống bàn (low = trầm hơn, nặng hơn — vd bom rơi). */
function deckTap(a: AudioContext, out: AudioNode, t: number, peak = 0.45, low = 1) {
  const o = a.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(170 / low, t);
  o.frequency.exponentialRampToValueAtTime(90 / low, t + 0.09 * low);
  o.connect(envelope(a, t, peak, 0.003, 0.1 * low)).connect(out);
  o.start(t);
  o.stop(t + 0.12 * low + 0.02);
  const n = noiseSource(a, 0.05, 2);
  const f = a.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = 900 / low;
  n.connect(f).connect(envelope(a, t, peak * 0.55, 0.002, 0.05)).connect(out);
  n.start(t);
}

/**
 * Tiếng cho mỗi loại tác động lên cọc bài — khớp nhịp với hiệu ứng PileFx (xem pileFx.ts, keyframes .pfx-*).
 * `n` = số lá liên quan. Đi qua đường ra êm (lọc cắt âm cao) nên không chói.
 */
function deck(kind: PileFxKind, n = 1) {
  const a = ac();
  if (!a) return;
  const out = softInput(a, 0.08);
  const t0 = a.currentTime;
  const ticks = (from: number, to: number, count: number, peak?: number) => {
    for (let k = 0; k < count; k++) deckTick(a, out, t0 + from + (to - from) * (count > 1 ? (k / (count - 1)) ** 0.75 : 0), peak);
  };
  switch (kind) {
    case 'shuffle': // tách cọc → lá rơi xen kẽ nhanh dần → gõ gọn
      swoosh(0.22, 0.03);
      ticks(0.32, 0.72, RIFFLE_TICKS);
      deckTap(a, out, t0 + 0.8);
      break;
    case 'bottom': // lá dưới đáy trượt ra
      deckTick(a, out, t0 + 0.02, 0.2);
      swoosh(0.3, 0.035, 0.05);
      break;
    case 'swap': // lá trên vòng xuống, lá dưới vòng lên
      swoosh(0.3, 0.035);
      swoosh(0.3, 0.035, 0.3);
      deckTap(a, out, t0 + 0.82, 0.35);
      break;
    case 'peek': // xoè lên rồi úp lại
      ticks(0.08, 0.08 + n * 0.06, n, 0.22);
      ticks(0.62, 0.62 + n * 0.04, n, 0.18);
      break;
    case 'reorder': // xoè lên, đổi chỗ, úp lại
      ticks(0.08, 0.08 + n * 0.06, n, 0.22);
      swoosh(0.35, 0.03, 0.38);
      ticks(0.8, 0.8 + n * 0.04, n, 0.18);
      deckTap(a, out, t0 + 1.0, 0.3);
      break;
    case 'insert': // nhấc nửa trên, lá trượt vào giữa, khép lại
      swoosh(0.25, 0.03);
      ticks(0.3, 0.45, 3, 0.2);
      deckTap(a, out, t0 + 0.7, 0.35);
      break;
    case 'stack': // từng quả bom rơi "thịch" lên đầu cọc
      for (let k = 0; k < n; k++) deckTap(a, out, t0 + 0.18 + k * 0.18, 0.5, 1.6);
      break;
  }
}

/** Bị loại ngay sau tiếng nổ: chờ tiếng bùm vang xong rồi mới xì hơi (giây). */
export const DEFLATE_AFTER_BOOM_S = 0.55;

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
  /** Bom nổ: "Bùm mềm vang" (người chơi chọn ở trang nghe thử). */
  explode: softBoom,
  defuse: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.14, 'triangle', 0.12, i * 0.07)),
  /** Mọi tác động lên cọc bài (xáo, rút đáy, đảo đầu đuôi, xem trước, xếp lại, chèn, bom chồng) — khớp PileFx. */
  deck,
  shuffle: () => { for (let i = 0; i < 5; i++) setTimeout(() => noise(0.05, 0.08, 4000), i * 45); },
  /** Bị loại / thua: "Bóng bay xì hơi" — nhẹ nhàng, hơi hài, không căng thẳng. */
  eliminated: (delay = 0) => balloonDeflate(delay),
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
