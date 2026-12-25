import { isMuted, onMuteChange, sharedAudio } from './sound';

/**
 * Nhạc nền lo-fi "chill" tự tổng hợp bằng WebAudio (không dùng file nhạc ngoài).
 * Vòng hợp âm jazz 4 ô nhịp, pad ấm, piano điện rải nốt ngẫu hứng, bass trầm, trống rất nhẹ có swing.
 * Không dùng lớp nhiễu "đĩa than" (nghe thành tiếng rè khi mở to); bộ gõ bằng nhiễu được giữ thật nhỏ và mềm.
 */

const BPM = 74;
const BEAT = 60 / BPM;
const EIGHTH = BEAT / 2;
/** Độ "swing" của nốt móc đơn thứ hai trong mỗi phách. */
const SWING = 0.16 * EIGHTH;
const LOOKAHEAD = 1.2; // giây — đủ dài để không vấp khi tab chạy nền (setInterval bị chậm lại)
const VOLUME = 0.8;

/** Vòng hợp âm (số MIDI). Fmaj9 → Em7 → Dm9 → Cmaj7(add9) — vòng xuống quen thuộc của lo-fi. */
const CHORDS: { root: number; tones: number[] }[] = [
  { root: 41, tones: [53, 57, 60, 64, 67] },
  { root: 40, tones: [52, 55, 59, 62, 66] },
  { root: 38, tones: [50, 53, 57, 60, 64] },
  { root: 36, tones: [48, 52, 55, 59, 62] },
];

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

let enabled = (() => {
  try {
    return localStorage.getItem('meo-no:music') !== '0';
  } catch {
    return true;
  }
})();
let master: GainNode | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let nextTime = 0;
let step = 0; // số nốt móc đơn đã lên lịch
const listeners = new Set<(on: boolean) => void>();

export const isMusicOn = () => enabled;

export function onMusicChange(cb: (on: boolean) => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function setMusicOn(on: boolean) {
  enabled = on;
  try {
    localStorage.setItem('meo-no:music', on ? '1' : '0');
  } catch {
    /* bỏ qua */
  }
  if (on) startMusic();
  else stopMusic();
  listeners.forEach((cb) => cb(on));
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
  warm.frequency.value = 2600;
  const comp = a.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.knee.value = 10;
  comp.ratio.value = 4;
  low.connect(warm).connect(comp).connect(dest);
  return low;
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
}

function schedule() {
  const a = sharedAudio();
  if (!a || !master) return;
  // Tab bị treo lâu: bỏ các nốt đã lỡ, nhạc tiếp tục từ hiện tại
  if (nextTime < a.currentTime - 0.5) nextTime = a.currentTime + 0.05;
  while (nextTime < a.currentTime + LOOKAHEAD) {
    playStep(a, master, step, nextTime + (step % 2 === 1 ? SWING : 0));
    nextTime += EIGHTH;
    step++;
  }
}

/** Một nốt móc đơn: 8 nốt mỗi ô nhịp, mỗi ô nhịp một hợp âm. */
function playStep(a: AudioContext, out: AudioNode, n: number, t: number) {
  const inBar = n % 8;
  const bar = Math.floor(n / 8);
  const chord = CHORDS[bar % CHORDS.length];
  if (inBar === 0) {
    pad(a, out, chord.tones.slice(0, 4), t, BEAT * 4);
    bass(a, out, chord.root, t, BEAT * 1.6);
  }
  if (inBar === 3 && Math.random() < 0.6) bass(a, out, chord.root + 7, t, BEAT * 0.8);
  if (inBar === 4) bass(a, out, chord.root, t, BEAT * 1.2);
  // Trống: kick phách 1 và "và" của phách 3, snare/rim phách 2 & 4, hi-hat mỗi móc đơn
  if (inBar === 0 || inBar === 5) kick(a, out, t);
  if (inBar === 2 || inBar === 6) snare(a, out, t);
  // Hi-hat thưa và rất nhỏ — tiếng nhiễu cao dễ nghe thành rè
  if (inBar % 2 === 0 || Math.random() < 0.4) hat(a, out, t, inBar % 2 === 0 ? 0.012 : 0.007);
  // Piano điện rải nốt ngẫu hứng (thưa dần ở cuối vòng cho có "hơi thở")
  const density = bar % 4 === 3 ? 0.35 : 0.55;
  if (Math.random() < density) {
    const note = chord.tones[Math.floor(Math.random() * chord.tones.length)] + 12;
    keys(a, out, note, t, EIGHTH * (Math.random() < 0.3 ? 3 : 1.6), 0.05 + Math.random() * 0.03);
  }
}

function env(a: AudioContext, g: GainNode, t: number, peak: number, attack: number, dur: number) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
}

function pad(a: AudioContext, out: AudioNode, notes: number[], t: number, dur: number) {
  const f = a.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.setValueAtTime(700, t);
  f.frequency.linearRampToValueAtTime(1100, t + dur / 2);
  f.frequency.linearRampToValueAtTime(700, t + dur);
  const g = a.createGain();
  env(a, g, t, 0.05, 0.8, dur + 0.6);
  f.connect(g).connect(out);
  for (const n of notes)
    for (const detune of [-7, 7]) {
      const o = a.createOscillator();
      o.type = 'triangle';
      o.frequency.value = hz(n);
      o.detune.value = detune;
      o.connect(f);
      o.start(t);
      o.stop(t + dur + 0.7);
    }
}

function keys(a: AudioContext, out: AudioNode, note: number, t: number, dur: number, peak: number) {
  const g = a.createGain();
  env(a, g, t, peak, 0.01, dur);
  g.connect(out);
  // Tiếng "Rhodes": sóng sin + một chút họa âm bậc 2 tắt nhanh
  const o = a.createOscillator();
  o.type = 'sine';
  o.frequency.value = hz(note);
  o.connect(g);
  const o2 = a.createOscillator();
  const g2 = a.createGain();
  o2.type = 'sine';
  o2.frequency.value = hz(note) * 2;
  env(a, g2, t, 0.4, 0.005, 0.25);
  o2.connect(g2).connect(g);
  for (const x of [o, o2]) {
    x.start(t);
    x.stop(t + dur + 0.05);
  }
}

function bass(a: AudioContext, out: AudioNode, note: number, t: number, dur: number) {
  const o = a.createOscillator();
  o.type = 'sine';
  // Một quãng tám cao hơn nốt gốc: loa điện thoại phát được, không rung rè
  o.frequency.value = hz(note + 12);
  const g = a.createGain();
  env(a, g, t, 0.13, 0.02, dur);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function kick(a: AudioContext, out: AudioNode, t: number) {
  const o = a.createOscillator();
  o.frequency.setValueAtTime(140, t);
  o.frequency.exponentialRampToValueAtTime(70, t + 0.12);
  const g = a.createGain();
  env(a, g, t, 0.14, 0.005, 0.2);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + 0.32);
}

let noiseBuf: AudioBuffer | null = null;
function noise(a: AudioContext): AudioBuffer {
  if (noiseBuf && noiseBuf.sampleRate === a.sampleRate) return noiseBuf;
  noiseBuf = a.createBuffer(1, a.sampleRate, a.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noiseBuf;
}

function burst(a: AudioContext, out: AudioNode, t: number, type: BiquadFilterType, freq: number, peak: number, dur: number) {
  const src = a.createBufferSource();
  src.buffer = noise(a);
  const f = a.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  const g = a.createGain();
  env(a, g, t, peak, 0.003, dur);
  src.connect(f).connect(g).connect(out);
  src.start(t, Math.random() * 0.5);
  src.stop(t + dur + 0.02);
}

/** Snare kiểu "chổi quét" mềm: nhiễu dải trầm-trung, nhỏ và ngắn. */
const snare = (a: AudioContext, out: AudioNode, t: number) => burst(a, out, t, 'bandpass', 1200, 0.03, 0.12);
const hat = (a: AudioContext, out: AudioNode, t: number, peak: number) => burst(a, out, t, 'highpass', 8000, peak, 0.035);


/** Dựng thử `seconds` giây nhạc vào bộ đệm (không phát ra loa) — để kiểm tra âm lượng / lỗi khi phát triển. */
export async function renderMusicOffline(seconds = 8): Promise<AudioBuffer> {
  const a = new OfflineAudioContext(1, Math.ceil(44100 * seconds), 44100);
  const out = a.createGain();
  out.gain.value = VOLUME;
  out.connect(outputChain(a, a.destination));
  for (let n = 0, t = 0.05; t < seconds; n++, t += EIGHTH) playStep(a as unknown as AudioContext, out, n, t + (n % 2 === 1 ? SWING : 0));
  return a.startRendering();
}
