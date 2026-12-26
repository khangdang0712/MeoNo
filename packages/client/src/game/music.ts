import { isMuted, onMuteChange, sharedAudio } from './sound';

/**
 * Nhạc nền tự tổng hợp bằng WebAudio (không dùng file nhạc ngoài), có 2 bài để người chơi đổi qua lại:
 * - "Bossa quán cà phê": guitar gảy kiểu bossa nova, bass đi nhẹ, tiếng lắc rất khẽ.
 * - "8-bit dễ thương": nhạc máy chơi game đời cũ đã làm mềm, giai điệu tung tăng.
 * Cả hai chạy ở cùng tốc độ (người chơi chọn ~95 nhịp/phút ở trang nghe thử). Không dùng lớp nhiễu "đĩa than"
 * (nghe thành tiếng rè khi mở to); bộ gõ bằng nhiễu được giữ thật nhỏ.
 */

const BPM = 95;
/** Một bước = một nốt móc đơn (8 bước mỗi ô nhịp). */
const STEP = 60 / BPM / 2;
const STEPS_PER_BAR = 8;
const LOOKAHEAD = 1.2; // giây — đủ dài để không vấp khi tab chạy nền (setInterval bị chậm lại)
const VOLUME = 0.7;
/** Lượng gửi sang vang mặc định của mỗi nốt. */
const VERB_SEND = 0.3;

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

// ---------- Bài nhạc ----------

export type MusicTrack = 'bossa' | 'chip';

interface Chord {
  root: number;
  tones: number[];
}

interface Track {
  name: string;
  chords: Chord[];
  /** Chơi bước thứ `i` (0–7) của ô nhịp `bar` lúc `t`. */
  step(a: AudioContext, out: AudioNode, i: number, bar: number, chord: Chord, t: number): void;
}

export const TRACKS: Record<MusicTrack, Track> = {
  bossa: {
    name: 'Bossa quán cà phê',
    // Cmaj9 → Am9 → Dm9 → G13: vòng ii-V quen thuộc của bossa
    chords: [
      { root: 48, tones: [64, 67, 71, 74] },
      { root: 45, tones: [64, 67, 72, 76] },
      { root: 50, tones: [65, 69, 72, 77] },
      { root: 43, tones: [65, 67, 71, 74] },
    ],
    step(a, out, i, _bar, c, t) {
      if (i === 0 || i === 4) bass(a, out, c.root - 12, t, STEP * 2.5, i === 0 ? 0.12 : 0.1);
      if (i === 3) bass(a, out, c.root - 5, t, STEP * 1.5, 0.1);
      // Gảy cả hợp âm (hơi rải từng dây) ở nhịp đặc trưng của bossa, xen nốt gốc vút lên
      if (i === 0 || i === 3 || i === 5) c.tones.forEach((m, k) => pluck(a, out, m, t + k * 0.012, 0.5, 0.035));
      if (i === 2 || i === 6) pluck(a, out, c.root + 12, t, 0.4, 0.04);
      noiseHit(a, out, t, 'highpass', 6000, i % 2 ? 0.006 : 0.012, 0.05);
    },
  },
  chip: {
    name: '8-bit dễ thương',
    chords: [
      { root: 48, tones: [60, 64, 67] },
      { root: 45, tones: [57, 60, 64] },
      { root: 41, tones: [53, 57, 60] },
      { root: 43, tones: [55, 59, 62] },
    ],
    step(a, out, i, bar, c, t) {
      note(a, out, 'triangle', hz(c.root + (i % 2 ? 7 : 0)), t, STEP * 0.9, 0.08, 0.005, 0);
      const m = CHIP_MELODY[bar % CHIP_MELODY.length][i];
      if (m) chip(a, out, m, t, STEP * 0.9);
      if (i === 0 || i === 4) kick(a, out, t, 0.08);
    },
  },
};

/** Giai điệu 4 ô nhịp của bài 8-bit (0 = nghỉ). */
const CHIP_MELODY = [
  [72, 0, 76, 79, 76, 0, 72, 74],
  [76, 0, 72, 69, 72, 0, 76, 0],
  [77, 0, 72, 69, 72, 74, 76, 0],
  [74, 72, 71, 67, 71, 0, 74, 0],
];

// ---------- Trạng thái + điều khiển ----------

const STORE_ON = 'meo-no:music';
const STORE_TRACK = 'meo-no:music-track';
const read = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* bỏ qua */
  }
};

let enabled = read(STORE_ON) !== '0';
let track: MusicTrack = read(STORE_TRACK) === 'chip' ? 'chip' : 'bossa';
let master: GainNode | null = null;
let verbIn: GainNode | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let nextTime = 0;
let step = 0; // số bước đã lên lịch
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((cb) => cb());

export const isMusicOn = () => enabled;
export const getMusicTrack = () => track;

/** Nghe thay đổi bật/tắt nhạc hoặc đổi bài. */
export function onMusicChange(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function setMusicOn(on: boolean) {
  enabled = on;
  write(STORE_ON, on ? '1' : '0');
  if (on) startMusic();
  else stopMusic();
  notify();
}

/** Đổi bài: đang phát thì chuyển êm sang bài mới (nhỏ dần bài cũ, to dần bài mới). */
export function setMusicTrack(next: MusicTrack) {
  if (next === track) return;
  track = next;
  write(STORE_TRACK, next);
  if (timer) {
    stopMusic();
    startMusic();
  }
  notify();
}

/** Trình duyệt chỉ cho phát âm thanh sau một cú chạm / click đầu tiên. */
export function startMusicOnFirstGesture() {
  const go = () => {
    window.removeEventListener('pointerdown', go, true);
    window.removeEventListener('keydown', go, true);
    if (enabled) startMusic();
  };
  window.addEventListener('pointerdown', go, true);
  window.addEventListener('keydown', go, true);
  onMuteChange((m) => (m ? stopMusic() : enabled && startMusic()));
}

function startMusic() {
  if (timer || isMuted()) return;
  const a = sharedAudio();
  if (!a) return;
  master = a.createGain();
  master.gain.setValueAtTime(0.0001, a.currentTime);
  master.gain.exponentialRampToValueAtTime(VOLUME, a.currentTime + 2.5); // vào nhẹ nhàng
  master.connect(outputChain(a, a.destination));
  verbIn = reverb(a, master);
  nextTime = a.currentTime + 0.1;
  step = 0;
  timer = setInterval(schedule, 200);
  schedule();
}

/**
 * Lọc cuối: cắt âm siêu trầm (loa điện thoại không phát nổi, rung thành tiếng rè), cắt bớt âm cao cho ấm,
 * và nén nhẹ để khi trùng tiếng hiệu ứng thì tổng không bị vỡ tiếng.
 */
function outputChain(a: BaseAudioContext, dest: AudioNode): AudioNode {
  const low = a.createBiquadFilter();
  low.type = 'highpass';
  low.frequency.value = 85;
  const warm = a.createBiquadFilter();
  warm.type = 'lowpass';
  warm.frequency.value = 2800;
  const comp = a.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.knee.value = 10;
  comp.ratio.value = 4;
  low.connect(warm).connect(comp).connect(dest);
  return low;
}

/** Vang mềm 2 giây (xung đáp ứng là nhiễu tắt dần, lọc bớt cao cho ấm); trả về nút để gửi tín hiệu vào. */
function reverb(a: AudioContext, out: AudioNode): GainNode {
  const ir = a.createBuffer(2, a.sampleRate * 2, a.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3;
  }
  const conv = a.createConvolver();
  conv.buffer = ir;
  const lp = a.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 2000;
  const input = a.createGain();
  input.connect(conv).connect(lp).connect(out);
  return input;
}

function stopMusic() {
  if (!timer) return;
  clearInterval(timer);
  timer = null;
  const a = sharedAudio();
  const m = master;
  if (a && m) {
    m.gain.cancelScheduledValues(a.currentTime);
    m.gain.setValueAtTime(m.gain.value, a.currentTime);
    m.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + 0.8);
    setTimeout(() => m.disconnect(), 1000);
  }
  master = null;
  verbIn = null;
}

function schedule() {
  const a = sharedAudio();
  if (!a || !master) return;
  // Tab bị treo lâu: bỏ các nốt đã lỡ, nhạc tiếp tục từ hiện tại
  if (nextTime < a.currentTime - 0.5) nextTime = a.currentTime + 0.05;
  const t = TRACKS[track];
  while (nextTime < a.currentTime + LOOKAHEAD) {
    const bar = Math.floor(step / STEPS_PER_BAR);
    t.step(a, master, step % STEPS_PER_BAR, bar, t.chords[bar % t.chords.length], nextTime);
    nextTime += STEP;
    step++;
  }
}

// ---------- Nhạc cụ ----------

function env(g: GainNode, t: number, peak: number, attack: number, dur: number) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
}

/** Gửi một phần tín hiệu sang vang (nếu đang có). */
function sendVerb(a: AudioContext, g: AudioNode, amount: number) {
  if (!verbIn || !amount) return;
  const s = a.createGain();
  s.gain.value = amount;
  g.connect(s).connect(verbIn);
}

function note(a: AudioContext, out: AudioNode, type: OscillatorType, freq: number, t: number, dur: number, peak: number, attack = 0.01, verb = VERB_SEND) {
  const o = a.createOscillator();
  o.type = type;
  o.frequency.value = freq;
  const g = a.createGain();
  env(g, t, peak, attack, dur);
  o.connect(g).connect(out);
  sendVerb(a, g, verb);
  o.start(t);
  o.stop(t + dur + 0.05);
}

/** Dây gảy (guitar): sóng tam giác qua bộ lọc đóng dần — sáng lúc gảy rồi ấm lại. */
function pluck(a: AudioContext, out: AudioNode, midi: number, t: number, dur: number, peak: number) {
  const f = a.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.setValueAtTime(2400, t);
  f.frequency.exponentialRampToValueAtTime(500, t + dur);
  f.connect(out);
  const o = a.createOscillator();
  o.type = 'triangle';
  o.frequency.value = hz(midi);
  const g = a.createGain();
  env(g, t, peak, 0.004, dur);
  o.connect(g).connect(f);
  sendVerb(a, g, 0.2);
  o.start(t);
  o.stop(t + dur + 0.05);
}

/** Bass: một quãng tám cao hơn nốt gốc — loa điện thoại phát được, không rung rè. */
const bass = (a: AudioContext, out: AudioNode, midi: number, t: number, dur: number, peak: number) => note(a, out, 'sine', hz(midi + 12), t, dur, peak, 0.02, 0);

/** Sóng vuông 8-bit, lọc bớt cao cho đỡ chói. */
function chip(a: AudioContext, out: AudioNode, midi: number, t: number, dur: number) {
  const f = a.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = 1800;
  f.connect(out);
  const o = a.createOscillator();
  o.type = 'square';
  o.frequency.value = hz(midi);
  const g = a.createGain();
  env(g, t, 0.035, 0.005, dur);
  o.connect(g).connect(f);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function kick(a: AudioContext, out: AudioNode, t: number, peak: number) {
  const o = a.createOscillator();
  o.frequency.setValueAtTime(140, t);
  o.frequency.exponentialRampToValueAtTime(70, t + 0.12);
  const g = a.createGain();
  env(g, t, peak, 0.005, 0.2);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + 0.3);
}

let noiseBuf: AudioBuffer | null = null;
function noise(a: AudioContext): AudioBuffer {
  if (noiseBuf && noiseBuf.sampleRate === a.sampleRate) return noiseBuf;
  noiseBuf = a.createBuffer(1, a.sampleRate, a.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noiseBuf;
}

/** Tiếng gõ bằng nhiễu (lắc / chổi), rất nhỏ. */
function noiseHit(a: AudioContext, out: AudioNode, t: number, type: BiquadFilterType, freq: number, peak: number, dur: number) {
  const src = a.createBufferSource();
  src.buffer = noise(a);
  const f = a.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  const g = a.createGain();
  env(g, t, peak, 0.003, dur);
  src.connect(f).connect(g).connect(out);
  src.start(t, Math.random() * 0.5);
  src.stop(t + dur + 0.02);
}
