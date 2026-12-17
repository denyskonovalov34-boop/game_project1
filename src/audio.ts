import { clamp, pick, rnd } from './util';
/** Увесь звук синтезується: постріли, вибухи, кроки, вітер, вогонь і музика. */
let C: AudioContext | null = null,
  out: GainNode,
  sfx: GainNode,
  amb: GainNode,
  mus: GainNode,
  rev: ConvolverNode,
  duck: BiquadFilterNode,
  N: AudioBuffer,
  vol = 0.8,
  fireG: GainNode,
  windG: GainNode,
  droneG: GainNode,
  engG: GainNode,
  engO: OscillatorNode[] = [];
export const ear = { x: 0, z: 0, yaw: 0 };
export function wake() {
  if (C) {
    C.resume();
    return;
  }
  try {
    C = new AudioContext();
  } catch {
    return;
  }
  const c = C,
    sr = c.sampleRate;
  out = c.createGain();
  out.gain.value = vol;
  const cp = c.createDynamicsCompressor();
  cp.threshold.value = -16;
  cp.ratio.value = 5;
  cp.attack.value = 0.002;
  cp.release.value = 0.18;
  duck = c.createBiquadFilter();
  duck.type = 'lowpass';
  duck.frequency.value = 20000;
  duck.connect(cp).connect(out).connect(c.destination);
  const G = (v: number) => {
    const g = c.createGain();
    g.gain.value = v;
    g.connect(duck);
    return g;
  };
  sfx = G(0.9);
  amb = G(0.55);
  mus = G(0.5);
  N = c.createBuffer(1, sr * 2, sr);
  const d = N.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  rev = c.createConvolver();
  const L = Math.floor(sr * 2.2),
    ir = c.createBuffer(2, L, sr);
  for (let h = 0; h < 2; h++) {
    const b = ir.getChannelData(h);
    let lp = 0;
    for (let i = 0; i < L; i++) {
      const t = i / sr;
      lp += (Math.random() * 2 - 1 - lp) * clamp(0.75 - t * 0.5, 0.06, 1);
      b[i] = lp * Math.exp(-t * 2.7) * 0.5;
    }
    for (const t of [0.07, 0.13, 0.21, 0.34, 0.52]) {
      const k = Math.floor((t + h * 0.011) * sr);
      for (let i = 0; i < 500; i++) b[k + i] += (Math.random() * 2 - 1) * (1 - i / 500) * 0.55 * Math.exp(-t * 3);
    }
  }
  rev.buffer = ir;
  const rg = c.createGain();
  rg.gain.value = 0.55;
  rev.connect(rg).connect(duck);
  const loop = (type: BiquadFilterType, f: number, q: number, g: number, dest: AudioNode) => {
    const s = c.createBufferSource();
    s.buffer = N;
    s.loop = true;
    const b = c.createBiquadFilter();
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    const k = c.createGain();
    k.gain.value = g;
    s.connect(b).connect(k).connect(dest);
    s.start(0, Math.random());
    return [k, b] as [GainNode, BiquadFilterNode];
  };
  const [w, wb] = loop('bandpass', 330, 0.7, 0.16, amb);
  windG = w;
  const l = c.createOscillator(),
    lg = c.createGain();
  l.frequency.value = 0.09;
  lg.gain.value = 140;
  l.connect(lg).connect(wb.frequency);
  l.start();
  [fireG] = loop('bandpass', 620, 0.5, 0, amb);
  droneG = c.createGain();
  droneG.gain.value = 0;
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 260;
  droneG.connect(lp).connect(mus);
  for (const [f, t] of [
    [36.7, 'sawtooth'],
    [36.95, 'sawtooth'],
    [55.1, 'triangle'],
    [73.2, 'sine'],
  ] as [number, OscillatorType][]) {
    const o = c.createOscillator();
    o.type = t;
    o.frequency.value = f;
    const g = c.createGain();
    g.gain.value = 0.16;
    o.connect(g).connect(droneG);
    o.start();
  }
  engG = c.createGain();
  engG.gain.value = 0;
  const el = c.createBiquadFilter();
  el.type = 'lowpass';
  el.frequency.value = 340;
  engG.connect(el).connect(sfx);
  for (const [f, t] of [
    [27, 'sawtooth'],
    [54.6, 'square'],
    [40.4, 'sawtooth'],
  ] as [number, OscillatorType][]) {
    const o = c.createOscillator();
    o.type = t;
    o.frequency.value = f;
    o.connect(engG);
    o.start();
    engO.push(o);
  }
}
export const setVol = (v: number) => {
  vol = v;
  if (C) out.gain.setTargetAtTime(v, C.currentTime, 0.05);
};
export const pauseAudio = (p: boolean) => {
  if (C) p ? C.suspend() : C.resume();
};
/** Контузія: світ глухне й повертається. */
export const deafen = (k: number) => {
  if (!C) return;
  const t = C.currentTime;
  duck.frequency.cancelScheduledValues(t);
  duck.frequency.setValueAtTime(Math.max(260, 9000 * (1 - k)), t);
  duck.frequency.exponentialRampToValueAtTime(20000, t + 1 + k * 3.2);
  if (k > 0.5) tone(3100, 3100, 2.4, 0.035 * k, 'sine', 0, 0, 0.4);
};
interface P {
  d: number;
  pan: number;
  g: number;
  lp: number;
  t: number;
}
const place = (x?: number, z?: number): P => {
  if (x === undefined) return { d: 0, pan: 0, g: 1, lp: 18000, t: C!.currentTime };
  const dx = x - ear.x,
    dz = z! - ear.z,
    d = Math.hypot(dx, dz),
    a = dx * Math.cos(ear.yaw) - dz * Math.sin(ear.yaw);
  return {
    d,
    pan: clamp(a / (d + 1.5)) * 0.85 + (a < 0 ? Math.max(-0.85, a / (d + 1.5)) * 0.85 : 0),
    g: 1 / (1 + d / 9),
    lp: 15000 / (1 + d / 10) + 250,
    t: C!.currentTime + d / 340,
  };
};
const chain = (p: P, g: number, wet: number) => {
  const c = C!,
    k = c.createGain(),
    s = c.createStereoPanner(),
    b = c.createBiquadFilter();
  b.type = 'lowpass';
  b.frequency.value = p.lp;
  k.gain.value = g * p.g;
  s.pan.value = p.pan;
  b.connect(s).connect(k);
  k.connect(sfx);
  if (wet) {
    const r = c.createGain();
    r.gain.value = wet;
    k.connect(r).connect(rev);
  }
  return b;
};
const hiss = (
  o: AudioNode,
  t: number,
  dur: number,
  g: number,
  f0: number,
  f1 = f0,
  type: BiquadFilterType = 'bandpass',
  q = 0.8,
  att = 0.001,
) => {
  const c = C!,
    s = c.createBufferSource(),
    b = c.createBiquadFilter(),
    k = c.createGain();
  s.buffer = N;
  b.type = type;
  b.Q.value = q;
  b.frequency.setValueAtTime(f0, t);
  b.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  k.gain.setValueAtTime(0, t);
  k.gain.linearRampToValueAtTime(g, t + att);
  k.gain.exponentialRampToValueAtTime(0.0006, t + dur);
  s.connect(b).connect(k).connect(o);
  s.start(t, Math.random() * 1.2, dur + 0.05);
};
const sine = (
  o: AudioNode,
  t: number,
  dur: number,
  g: number,
  f0: number,
  f1: number,
  type: OscillatorType = 'sine',
  att = 0.002,
) => {
  const c = C!,
    s = c.createOscillator(),
    k = c.createGain();
  s.type = type;
  s.frequency.setValueAtTime(f0, t);
  s.frequency.exponentialRampToValueAtTime(Math.max(8, f1), t + dur);
  k.gain.setValueAtTime(0, t);
  k.gain.linearRampToValueAtTime(g, t + att);
  k.gain.exponentialRampToValueAtTime(0.0006, t + dur);
  s.connect(k).connect(o);
  s.start(t);
  s.stop(t + dur + 0.05);
};
const tone = (
  f0: number,
  f1: number,
  dur: number,
  g: number,
  type: OscillatorType = 'sine',
  pan = 0,
  wet = 0,
  att = 0.002,
) => {
  if (!C) return;
  const o = chain({ d: 0, pan, g: 1, lp: 18000, t: 0 }, 1, wet);
  sine(o, C.currentTime, dur, g, f0, f1, type, att);
};
const on = (f: (c: AudioContext) => void) => {
  if (C && C.state === 'running') f(C);
};
let lastThud = 0,
  lastGl = 0,
  nShot = 0;
export const snd = {
  shot: () =>
    on((c) => {
      const p = place(),
        o = chain(p, 0.62, 0.5),
        t = p.t;
      hiss(o, t, 0.02, 1.1, 3800, 1600, 'highpass', 0.6);
      hiss(o, t, 0.1, 0.95, 1300 * rnd(0.92, 1.08), 260, 'bandpass', 0.55);
      sine(o, t, 0.12, 0.9, 168 * rnd(0.95, 1.05), 46);
      hiss(o, t + 0.012, 0.34, 0.22, 900, 160, 'lowpass', 0.5);
      hiss(o, t + 0.042, 0.014, 0.2, 4200, 3000, 'bandpass', 5);
      hiss(o, t + 0.07, 0.016, 0.14, 2500, 2500, 'bandpass', 6);
    }),
  far: (x: number, z: number, heavy = false) =>
    on(() => {
      const p = place(x, z);
      if (nShot > 9) return;
      nShot++;
      setTimeout(() => nShot--, 160);
      const o = chain(p, heavy ? 1.35 : 1.05, clamp(p.d / 45) * 1.1 + 0.25),
        t = p.t;
      hiss(o, t, 0.016, 0.9, 3400, 1500, 'highpass', 0.6);
      hiss(o, t, heavy ? 0.13 : 0.09, 1, heavy ? 850 : 1200, 220, 'bandpass', 0.6);
      sine(o, t, 0.11, 0.85, heavy ? 130 : 165, 44);
    }),
  tube: () =>
    on(() => {
      const p = place(),
        o = chain(p, 1, 0.7),
        t = p.t;
      hiss(o, t, 0.05, 1.5, 2200, 500, 'bandpass', 0.4);
      sine(o, t, 0.35, 1.2, 130, 30);
      hiss(o, t + 0.03, 0.9, 0.5, 1600, 260, 'bandpass', 0.7);
    }),
  rocket: (x: number, z: number) =>
    on(() => {
      const p = place(x, z),
        o = chain(p, 1.2, 0.5);
      hiss(o, p.t, 0.8, 0.7, 700, 1500, 'bandpass', 1.2, 0.1);
    }),
  boom: (x: number, z: number, k = 1) =>
    on(() => {
      const p = place(x, z);
      p.g = 1 / (1 + p.d / 22);
      const o = chain(p, 1.25 * k, 0.9),
        t = p.t;
      hiss(o, t, 0.06, 1.6, 2600, 700, 'highpass', 0.4);
      hiss(o, t, 1.7, 1.25, 1100, 46, 'lowpass', 0.6);
      sine(o, t, 1, 1.6, 92, 22);
      sine(o, t, 0.22, 1.1, 190, 40, 'triangle');
      for (let i = 0; i < 16; i++)
        hiss(o, t + 0.25 + Math.random() ** 1.6 * 2, 0.05, rnd(0.04, 0.17), rnd(400, 2600), 300, 'bandpass', 2);
    }),
  thunder: (a: number) =>
    on((c) => {
      const o = chain({ d: 0, pan: Math.sin(a) * 0.7, g: 1, lp: 240, t: 0 }, 0.5, 0.6),
        t = c.currentTime;
      sine(o, t, 1.5, 0.7, 52, 22, 'sine', 0.03);
      hiss(o, t, 2.2, 0.7, 170, 50, 'lowpass', 0.5, 0.05);
    }),
  whiz: (s: number) =>
    on((c) => {
      const o = chain({ d: 0, pan: s * 0.8, g: 1, lp: 16000, t: 0 }, 0.55, 0.15),
        t = c.currentTime;
      hiss(o, t, 0.012, 1, 5200, 3000, 'highpass', 0.7);
      hiss(o, t + 0.01, 0.16, 0.32, 4200, 1300, 'bandpass', 5);
    }),
  hit: (k: string, x: number, z: number) =>
    on(() => {
      const p = place(x, z),
        o = chain(p, 0.8, 0.15),
        t = p.t;
      if (k === 'metal') {
        sine(o, t, 0.2, 0.3, rnd(1400, 2600), rnd(900, 1500), 'triangle');
        hiss(o, t, 0.03, 0.5, 3400, 2000);
      } else if (k === 'flesh') {
        hiss(o, t, 0.06, 0.7, 520, 160, 'lowpass', 0.6);
      } else if (k === 'ground' || k === 'sand') hiss(o, t, 0.07, 0.5, 620, 200, 'lowpass', 0.6);
      else {
        hiss(o, t, 0.06, 0.5, 1500, 420);
        if (Math.random() < 0.22) sine(o, t + 0.01, 0.28, 0.1, rnd(2200, 3400), rnd(700, 1200));
      }
    }),
  tick: (head: boolean) =>
    on((c) => {
      const o = chain({ d: 0, pan: 0, g: 1, lp: 16000, t: 0 }, 0.34, 0),
        t = c.currentTime;
      hiss(o, t, 0.018, 0.8, head ? 3600 : 2300, 1600, 'bandpass', 5);
      if (head) sine(o, t, 0.09, 0.22, 1900, 1500);
    }),
  step: (run: boolean, wet: boolean) =>
    on((c) => {
      const o = chain({ d: 0, pan: rnd(-0.12, 0.12), g: 1, lp: 7000, t: 0 }, run ? 0.3 : 0.18, 0.06),
        t = c.currentTime,
        f = rnd(0.85, 1.15);
      hiss(o, t, 0.07, 0.9, 260 * f, 120, 'lowpass', 0.8, 0.004);
      hiss(o, t + 0.018, 0.06, wet ? 0.85 : 0.32, (wet ? 1500 : 900) * f, 500, 'bandpass', 0.9, 0.008);
      if (run) hiss(o, t + 0.03, 0.05, 0.12, 3000, 2200, 'bandpass', 2);
    }),
  stepAt: (x: number, z: number) =>
    on(() => {
      const p = place(x, z);
      if (p.d > 22) return;
      const o = chain(p, 0.5, 0.06);
      hiss(o, p.t, 0.07, 0.5, 300, 120, 'lowpass', 0.8, 0.004);
      hiss(o, p.t + 0.02, 0.05, 0.25, 1000, 500);
    }),
  land: () =>
    on((c) => {
      const o = chain({ d: 0, pan: 0, g: 1, lp: 4000, t: 0 }, 0.5, 0.05);
      hiss(o, c.currentTime, 0.13, 1, 260, 90, 'lowpass', 0.7);
    }),
  reload: (T: number) =>
    on((c) => {
      const o = chain({ d: 0, pan: 0.1, g: 1, lp: 14000, t: 0 }, 0.42, 0.05),
        t = c.currentTime;
      const ck = (q: number, f: number, g: number) => {
        hiss(o, t + q * T, 0.022, g, f, f * 0.7, 'bandpass', 4);
        sine(o, t + q * T, 0.03, g * 0.4, f * 0.22, f * 0.12, 'triangle');
      };
      hiss(o, t + 0.06 * T, 0.1, 0.1, 900, 1600, 'bandpass', 1, 0.04);
      ck(0.23, 2300, 0.7);
      hiss(o, t + 0.42 * T, 0.12, 0.12, 1200, 800, 'bandpass', 1, 0.04);
      ck(0.64, 1700, 0.6);
      ck(0.705, 2600, 1);
    }),
  dry: () =>
    on((c) => {
      const o = chain({ d: 0, pan: 0, g: 1, lp: 14000, t: 0 }, 0.4, 0);
      hiss(o, c.currentTime, 0.016, 0.9, 2900, 2200, 'bandpass', 6);
    }),
  pin: () =>
    on((c) => {
      const o = chain({ d: 0, pan: -0.1, g: 1, lp: 14000, t: 0 }, 0.34, 0),
        t = c.currentTime;
      hiss(o, t, 0.014, 0.9, 4300, 3600, 'bandpass', 7);
      sine(o, t + 0.02, 0.2, 0.12, 3300, 3100);
      hiss(o, t + 0.22, 0.12, 0.2, 700, 1500, 'bandpass', 0.9, 0.05);
    }),
  bounce: (x: number, z: number) =>
    on(() => {
      const p = place(x, z),
        o = chain(p, 0.9, 0.1);
      hiss(o, p.t, 0.03, 0.8, 1300, 600, 'bandpass', 3);
      sine(o, p.t, 0.06, 0.3, 520, 260, 'triangle');
    }),
  brick: (x: number, z: number, v: number) =>
    on((c) => {
      if (c.currentTime - lastThud < 0.028) return;
      lastThud = c.currentTime;
      const p = place(x, z),
        o = chain(p, clamp(v / 7) * 0.9, 0.12);
      hiss(o, p.t, 0.07, 0.9, rnd(380, 900), 180, 'bandpass', 1.1);
      sine(o, p.t, 0.07, 0.4, rnd(110, 180), 60);
    }),
  glass: (x: number, z: number) =>
    on((c) => {
      if (c.currentTime - lastGl < 0.1) return;
      lastGl = c.currentTime;
      const p = place(x, z),
        o = chain(p, 0.9, 0.25);
      hiss(o, p.t, 0.12, 0.6, 5200, 3000, 'highpass', 0.8);
      for (let i = 0; i < 12; i++)
        sine(o, p.t + Math.random() * 0.4, rnd(0.05, 0.16), rnd(0.03, 0.1), rnd(2600, 6800), rnd(2400, 5200));
    }),
  wood: (x: number, z: number) =>
    on(() => {
      const p = place(x, z),
        o = chain(p, 1.1, 0.2);
      for (let i = 0; i < 7; i++)
        hiss(o, p.t + Math.random() * 0.2, 0.04, rnd(0.3, 0.9), rnd(500, 1800), 300, 'bandpass', 3);
    }),
  crash: (x: number, z: number) =>
    on(() => {
      const p = place(x, z);
      p.g = 1 / (1 + p.d / 22);
      const o = chain(p, 1.3, 0.6);
      hiss(o, p.t, 2.2, 0.8, 700, 80, 'lowpass', 0.6, 0.25);
      sine(o, p.t + 0.5, 0.9, 1, 68, 26, 'sine', 0.06);
      for (let i = 0; i < 34; i++)
        hiss(o, p.t + Math.random() * 1.9, 0.06, rnd(0.1, 0.5), rnd(300, 2200), 200, 'bandpass', 2.4);
    }),
  flare: (x: number, z: number) =>
    on(() => {
      const p = place(x, z),
        o = chain(p, 2.4, 0.7);
      hiss(o, p.t, 0.03, 1, 1800, 700);
      hiss(o, p.t + 0.03, 1.5, 0.4, 900, 3400, 'bandpass', 5, 0.2);
      hiss(o, p.t + 1.6, 0.05, 0.8, 2400, 900);
      hiss(o, p.t + 1.65, 10, 0.09, 3100, 2200, 'bandpass', 2, 0.4);
    }),
  radio: (end = false) =>
    on((c) => {
      const o = chain({ d: 0, pan: -0.25, g: 1, lp: 5200, t: 0 }, 0.3, 0),
        t = c.currentTime;
      hiss(o, t, end ? 0.12 : 0.07, 0.5, 2400, 2000, 'bandpass', 1.2);
      if (!end) sine(o, t + 0.05, 0.05, 0.2, 1250, 1250, 'square');
    }),
  hurt: () =>
    on((c) => {
      const o = chain({ d: 0, pan: rnd(-0.3, 0.3), g: 1, lp: 3000, t: 0 }, 0.8, 0),
        t = c.currentTime;
      hiss(o, t, 0.09, 1, 420, 110, 'lowpass', 0.7);
      sine(o, t, 0.16, 0.7, 120, 46);
    }),
  heart: () =>
    on((c) => {
      const o = chain({ d: 0, pan: 0, g: 1, lp: 500, t: 0 }, 0.6, 0),
        t = c.currentTime;
      sine(o, t, 0.12, 0.9, 62, 36);
      sine(o, t + 0.19, 0.12, 0.6, 54, 32);
    }),
  wrap: () =>
    on((c) => {
      const o = chain({ d: 0, pan: 0, g: 1, lp: 9000, t: 0 }, 0.3, 0.05);
      hiss(o, c.currentTime, 0.22, 0.6, 1500, 3200, 'bandpass', 1.4, 0.06);
    }),
  horn: (x: number, z: number) =>
    on(() => {
      const p = place(x, z);
      p.g = 0.5;
      const o = chain(p, 0.5, 0.6);
      for (const d of [0, 0.28]) for (const f of [392, 494]) sine(o, p.t + d, 0.2, 0.3, f, f * 0.995, 'sawtooth', 0.01);
    }),
  ui: () =>
    on((c) => {
      const o = chain({ d: 0, pan: 0, g: 1, lp: 9000, t: 0 }, 0.2, 0);
      hiss(o, c.currentTime, 0.02, 0.9, 1800, 1200, 'bandpass', 4);
    }),
  tape: () =>
    on((c) => {
      const o = chain({ d: 0, pan: 0, g: 1, lp: 9000, t: 0 }, 0.26, 0);
      hiss(o, c.currentTime, 0.16, 0.5, 2200, 5200, 'bandpass', 1.6, 0.05);
    }),
  crackle: (g: number) =>
    on((c) => {
      const o = chain({ d: 0, pan: rnd(-0.5, 0.5), g: 1, lp: 8000, t: 0 }, g, 0.1);
      hiss(o, c.currentTime, rnd(0.008, 0.03), 1, rnd(900, 4200), 700, 'bandpass', 3);
    }),
};
export const mix = (o: { fire?: number; tense?: number; wind?: number; engine?: number; rpm?: number }) => {
  if (!C) return;
  const t = C.currentTime,
    S = (g: GainNode, v: number, k = 0.4) => g.gain.setTargetAtTime(v, t, k);
  if (o.fire !== undefined) S(fireG, o.fire);
  if (o.tense !== undefined) S(droneG, o.tense, 1.6);
  if (o.wind !== undefined) S(windG, o.wind, 1);
  if (o.engine !== undefined) S(engG, o.engine, 0.3);
  if (o.rpm) engO.forEach((e, i) => e.frequency.setTargetAtTime([27, 54.6, 40.4][i] * o.rpm!, t, 0.25));
};
// Бандура: струна Карплуса — Стронґа
const strings = new Map<number, AudioBuffer>();
const string = (f: number) => {
  let b = strings.get(f);
  if (b) return b;
  const c = C!,
    sr = c.sampleRate,
    n = Math.floor(sr * 2.8),
    L = Math.max(2, Math.round(sr / f));
  b = c.createBuffer(1, n, sr);
  const d = b.getChannelData(0),
    r = new Float32Array(L);
  let lp = 0;
  for (let i = 0; i < L; i++) {
    lp += (Math.random() * 2 - 1 - lp) * 0.62;
    r[i] = lp;
  }
  for (let i = 0; i < n; i++) {
    const k = i % L,
      v = r[k];
    d[i] = v * 0.8;
    r[k] = (v * 0.52 + r[(k + 1) % L] * 0.48) * 0.9965;
  }
  strings.set(f, b);
  return b;
};
const HZ = (n: number) => 440 * 2 ** ((n - 69) / 12);
let songT = 0,
  songI = 0,
  songOn = false;
const pluck = (n: number, t: number, g: number, pan: number) => {
  const c = C!,
    s = c.createBufferSource(),
    k = c.createGain(),
    p = c.createStereoPanner(),
    r = c.createGain();
  s.buffer = string(HZ(n));
  k.gain.value = g;
  p.pan.value = pan;
  r.gain.value = 0.5;
  s.connect(k).connect(p).connect(mus);
  k.connect(r).connect(rev);
  s.start(t);
};
// Ре мінор: тиха мелодія, що до світанку розкривається в мажор
const SONG: [number[], number[]][] = [
  [
    [50, 57, 62],
    [69, -1, 72, 69],
  ],
  [
    [46, 53, 62],
    [65, -1, 67, 65],
  ],
  [
    [43, 50, 58],
    [62, 65, 67, 70],
  ],
  [
    [45, 52, 61],
    [69, -1, 67, 64],
  ],
  [
    [50, 57, 62],
    [69, 72, 74, 72],
  ],
  [
    [48, 55, 64],
    [76, -1, 74, 72],
  ],
  [
    [46, 53, 62],
    [70, 69, 67, 65],
  ],
  [
    [41, 53, 60],
    [69, -1, 65, -1],
  ],
];
export const music = (onOff: boolean) => {
  songOn = onOff;
  if (C && onOff) {
    songT = C.currentTime + 0.4;
    songI = 0;
  }
};
export const musicTick = () => {
  if (!C || !songOn) return;
  while (songT < C.currentTime + 0.3) {
    const bar = Math.floor(songI / 8) % 8,
      s = songI % 8,
      [ch, me] = SONG[bar];
    if (s < 6 && s % 2 === 0) pluck(ch[s / 2], songT, 0.3, -0.25);
    if (s === 5) pluck(ch[1] + 12, songT, 0.12, 0.2);
    if (s % 2 === 0 && me[s / 2] > 0) {
      pluck(me[s / 2], songT + 0.01, 0.34, 0.18);
      if (s === 0) pluck(me[0] + 12, songT + 0.03, 0.1, 0.4);
    }
    songT += 0.31 * rnd(0.985, 1.02);
    songI++;
  }
};
void pick;
