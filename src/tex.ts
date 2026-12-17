import * as THREE from 'three';
import { cells, clamp, fbm, lerp, noise, rng, smooth, TAU } from './util';
/** Усі матеріали гри намальовані тут: колір, рельєф і блиск кожного рахуються разом. */
export interface Px {
  r: number;
  g: number;
  b: number;
  h: number;
  ro: number;
}
export interface Surf {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
}
let aniso = 8;
export const setAniso = (n: number) => {
  aniso = n;
};
const tune = (t: THREE.Texture, srgb: boolean) => {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
};
export function surf(n: number, bump: number, f: (u: number, v: number, p: Px) => void): Surf {
  const c = new Uint8Array(n * n * 4),
    nm = new Uint8Array(n * n * 4),
    ro = new Uint8Array(n * n * 4),
    H = new Float32Array(n * n),
    p: Px = { r: 0, g: 0, b: 0, h: 0, ro: 0.9 };
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      p.ro = 0.9;
      p.h = 0;
      f(x / n, y / n, p);
      const i = (y * n + x) * 4;
      c[i] = clamp(p.r, 0, 255);
      c[i + 1] = clamp(p.g, 0, 255);
      c[i + 2] = clamp(p.b, 0, 255);
      c[i + 3] = 255;
      ro[i + 1] = clamp(p.ro) * 255;
      ro[i + 3] = 255;
      H[y * n + x] = p.h;
    }
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const a = H[y * n + ((x + n - 1) % n)],
        b = H[y * n + ((x + 1) % n)],
        d = H[((y + n - 1) % n) * n + x],
        e = H[((y + 1) % n) * n + x],
        dx = (a - b) * bump,
        dy = (d - e) * bump,
        l = 1 / Math.hypot(dx, dy, 1),
        i = (y * n + x) * 4;
      nm[i] = (dx * l * 0.5 + 0.5) * 255;
      nm[i + 1] = (dy * l * 0.5 + 0.5) * 255;
      nm[i + 2] = (l * 0.5 + 0.5) * 255;
      nm[i + 3] = 255;
    }
  const T = (d: Uint8Array, s: boolean) => tune(new THREE.DataTexture(d, n, n, THREE.RGBAFormat), s);
  return { map: T(c, true), normalMap: T(nm, false), roughnessMap: T(ro, false) };
}
const set = (p: Px, r: number, g: number, b: number) => {
  p.r = r;
  p.g = g;
  p.b = b;
};
const mul = (p: Px, k: number) => {
  p.r *= k;
  p.g *= k;
  p.b *= k;
};
const mixc = (p: Px, r: number, g: number, b: number, t: number) => {
  p.r = lerp(p.r, r, t);
  p.g = lerp(p.g, g, t);
  p.b = lerp(p.b, b, t);
};

export const mud = () =>
  surf(512, 5, (u, v, p) => {
    const a = fbm(u, v, 6, 5),
      b = fbm(u, v, 24, 3, 5),
      [e, id] = cells(u * 22, v * 22, 22, 3),
      st = smooth(0.72, 0.8, id) * smooth(0.06, 0.16, e);
    p.h = a * 0.9 + b * 0.35 + st * 0.5;
    set(p, 92, 76, 58);
    mul(p, 0.55 + a * 0.7 + (b - 0.5) * 0.4);
    mixc(p, 120, 114, 104, st * 0.6);
    p.ro = lerp(0.5, 0.95, a) - st * 0.1;
  });
export const grass = () =>
  surf(512, 4, (u, v, p) => {
    const a = fbm(u, v, 5, 5, 40),
      b = fbm(u * 1, v, 48, 2, 44),
      s = noise(u * 160, v * 26, 160, 3) * 0.5 + noise(u * 34, v * 150, 150, 8) * 0.5;
    p.h = a * 0.6 + s * 0.6 + b * 0.2;
    set(p, 104, 98, 62);
    mixc(p, 70, 72, 40, smooth(0.4, 0.65, a));
    mixc(p, 76, 60, 42, smooth(0.55, 0.75, b) * 0.5);
    mul(p, 0.55 + s * 0.75);
    p.ro = 0.97;
  });
export const plaster = () =>
  surf(512, 3.2, (u, v, p) => {
    const a = fbm(u, v, 5, 5, 60),
      f = fbm(u, v, 64, 2, 66),
      [e] = cells(u * 5 + a * 0.8, v * 5 + a * 0.6, 5, 61),
      cr = (1 - smooth(0.0, 0.016, e)) * smooth(0.5, 0.62, fbm(u, v, 4, 3, 77)),
      ch = smooth(0.69, 0.72, fbm(u, v, 7, 4, 70));
    p.h = f * 0.25 + a * 0.25 - cr * 0.5 - ch * 0.55;
    const k = 232 * (0.82 + a * 0.24 + (f - 0.5) * 0.1);
    set(p, k, k * 0.985, k * 0.95);
    mixc(p, 96, 88, 78, cr * 0.55);
    mixc(p, 158, 138, 112, ch * 0.8);
    p.ro = 0.92;
  });
export const brick = () =>
  surf(512, 5, (u, v, p) => {
    const R = 16,
      C = 8,
      y = v * R,
      row = Math.floor(y),
      x = u * C + (row % 2) * 0.5,
      col = Math.floor(x),
      fx = x - col,
      fy = y - row,
      n = fbm(u, v, 20, 4, 80),
      m = Math.min(
        smooth(0, 0.05 + n * 0.03, fx) * smooth(0, 0.05 + n * 0.03, 1 - fx),
        smooth(0, 0.12 + n * 0.05, fy) * smooth(0, 0.12 + n * 0.05, 1 - fy),
      ),
      id = noise(((col % C) + 0.5) * 3.7, row * 5.3, 64, 5),
      w = noise((col % C) * 7.1, row * 2.9, 64, 11);
    p.h = m * 0.8 + n * 0.35;
    set(p, lerp(128, 176, id), lerp(62, 92, id), lerp(48, 66, id));
    if (w > 0.78) mixc(p, 196, 178, 150, 0.55);
    mul(p, 0.68 + n * 0.6);
    mixc(p, 150, 142, 130, (1 - m) * 0.9);
    p.ro = 0.93;
  });
export const paper = () =>
  surf(256, 0.6, (u, v, p) => {
    const f = fbm(u, v, 6, 5, 90),
      s = 0.5 + 0.5 * Math.cos(u * TAU * 8),
      a = u * 4 - 0.25,
      b = v * 4,
      fx = ((((a + (Math.floor(b) % 2) * 0.5) % 1) + 1) % 1) - 0.5,
      fy = (b % 1) - 0.5,
      d = Math.hypot(fx, fy),
      t = Math.atan2(fy, fx),
      fl = smooth(0.03, 0, d - (0.16 + 0.05 * Math.cos(t * 5))),
      le = smooth(0.03, 0, Math.abs(Math.hypot(fx - 0.2, fy + 0.22) - 0.12) - 0.015);
    set(p, 176, 166, 134);
    mul(p, 0.9 + s * 0.1);
    mixc(p, 148, 84, 70, fl * 0.75);
    mixc(p, 90, 110, 80, le * 0.6);
    mixc(p, 214, 190, 120, smooth(0.05, 0.03, d) * 0.8);
    mul(p, 0.62 + f * 0.55);
    p.ro = 0.95;
    p.h = fl * 0.1;
  });
export const planks = () =>
  surf(512, 5, (u, v, p) => {
    const n = 4,
      x = u * n,
      i = Math.floor(x),
      f = x - i,
      g = fbm(u, v * 0.12, 48, 4, 100 + i),
      k = noise(v * 3 + i * 9, i * 4.1, 64, 7),
      gap = smooth(0, 0.035, f) * smooth(0, 0.035, 1 - f),
      kn = smooth(0.1, 0.03, Math.hypot((f - 0.5) * 0.35, ((v * 2 + i * 0.37) % 1) - 0.5));
    p.h = gap * 1 + g * 0.5;
    set(p, 124, 108, 90);
    mul(p, 0.5 + g * 0.75 + k * 0.12);
    mixc(p, 48, 36, 28, kn * 0.7);
    mixc(p, 18, 15, 12, (1 - gap) * 0.95);
    p.ro = 0.9;
  });
export const slate = () =>
  surf(512, 7, (u, v, p) => {
    const w = 0.5 + 0.5 * Math.cos(u * TAU * 8),
      r = v * 2,
      fr = r % 1,
      lap = smooth(0, 0.03, fr),
      a = fbm(u, v, 8, 5, 120),
      ms = smooth(0.56, 0.74, fbm(u, v, 12, 4, 130));
    p.h = w * 1.2 + lap * 0.4 + a * 0.15;
    set(p, 138, 140, 138);
    mul(p, 0.5 + w * 0.22 + a * 0.5);
    mixc(p, 84, 92, 52, ms * 0.62);
    mixc(p, 30, 30, 30, (1 - lap) * 0.7);
    p.ro = 0.9;
  });
export const metal = () =>
  surf(512, 2.4, (u, v, p) => {
    const a = fbm(u, v, 7, 5, 140),
      b = fbm(u, v, 40, 3, 141),
      rs = smooth(0.58, 0.68, a * 0.8 + b * 0.2);
    p.h = b * 0.2 + rs * 0.25;
    const k = 214 * (0.86 + b * 0.2);
    set(p, k, k, k);
    mixc(p, 112, 62, 36, rs * 0.9);
    p.ro = lerp(0.42, 0.92, rs) + b * 0.1;
  });
export const concrete = () =>
  surf(512, 2.6, (u, v, p) => {
    const a = fbm(u, v, 5, 5, 160),
      b = fbm(u, v, 80, 2, 161),
      [e] = cells(u * 3 + a, v * 3 + a, 3, 162),
      cr = 1 - smooth(0, 0.012, e);
    p.h = b * 0.25 + a * 0.2 - cr * 0.6;
    const k = 164 * (0.7 + a * 0.5 + (b - 0.5) * 0.16);
    set(p, k, k * 0.98, k * 0.94);
    mixc(p, 40, 38, 36, cr * 0.7);
    p.ro = 0.9;
  });
export const bark = () =>
  surf(256, 6, (u, v, p) => {
    const g = fbm(u, v * 0.25, 16, 4, 180),
      a = fbm(u, v, 6, 4, 181);
    p.h = g;
    set(p, 92, 82, 70);
    mul(p, 0.4 + g * 0.9 + a * 0.2);
    p.ro = 0.96;
  });

/** Атлас одягу: ліворуч камуфляж, праворуч гладка тканина, яку фарбує колір вершин. */
export function cloth(kind: 'ua' | 'ru') {
  const n = 512,
    px = kind === 'ua' ? 4 : 2,
    pal =
      kind === 'ua'
        ? [
            [126, 122, 92],
            [92, 98, 66],
            [74, 66, 48],
            [150, 144, 116],
          ]
        : [
            [84, 90, 60],
            [50, 62, 42],
            [40, 34, 26],
            [112, 100, 72],
          ];
  return surf(n, 2.2, (u, v, p) => {
    const w = noise(u * 256, v * 128, 256, 5) * 0.5 + noise(u * 128, v * 256, 256, 9) * 0.5,
      f = fbm(u, v, 12, 3, 210),
      weave = ((Math.floor((u * n) / 2) + Math.floor((v * n) / 2)) % 2) * 0.16;
    p.h = w * 0.4 + f * 1.1 + weave;
    if (u < 0.5) {
      const q = n / px,
        a = Math.floor(u * 2 * q) / q,
        b = Math.floor(v * q) / q,
        m = fbm(a, b, 7, 3, 200),
        o = fbm(a, b, 11, 3, 204),
        k = m > 0.56 ? 1 : o > 0.6 ? 2 : o < 0.38 ? 3 : 0,
        c = pal[k];
      set(p, c[0], c[1], c[2]);
    } else set(p, 205, 205, 205);
    mul(p, 0.72 + w * 0.28 + (f - 0.5) * 0.5);
    p.ro = 0.95;
  });
}
const canvasTex = (w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, srgb = true) => {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d')!);
  const t = new THREE.CanvasTexture(cv);
  t.anisotropy = aniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
};
export { canvasTex };

/** Мозаїка на зупинці: ластівка над сонцем, що сходить. Складена з дрібної смальти. */
export function mosaic() {
  const W = 1024,
    H = 512,
    src = document.createElement('canvas');
  src.width = 128;
  src.height = 64;
  const s = src.getContext('2d')!;
  s.fillStyle = '#1f5f86';
  s.fillRect(0, 0, 128, 64);
  for (let i = 0; i < 5; i++) {
    s.fillStyle = ['#2a769c', '#3f93ad', '#7fb5a8', '#e0b451', '#e88b34'][i];
    s.fillRect(0, 22 + i * 6, 128, 64);
  }
  s.fillStyle = '#f6d565';
  s.beginPath();
  s.arc(64, 56, 19, Math.PI, 0);
  s.fill();
  s.fillStyle = '#e2552c';
  s.beginPath();
  s.arc(64, 56, 13, Math.PI, 0);
  s.fill();
  s.strokeStyle = '#f3c64d';
  s.lineWidth = 2.4;
  for (let i = 0; i < 13; i++) {
    const a = Math.PI + (i / 12) * Math.PI;
    s.beginPath();
    s.moveTo(64 + Math.cos(a) * 22, 56 + Math.sin(a) * 22);
    s.lineTo(64 + Math.cos(a) * (i % 2 ? 29 : 34), 56 + Math.sin(a) * (i % 2 ? 29 : 34));
    s.stroke();
  }
  s.fillStyle = '#3f7a3c';
  s.fillRect(0, 55, 128, 9);
  s.fillStyle = '#2c5c33';
  for (let i = 0; i < 22; i++) s.fillRect(i * 6, 52 + (i % 3), 3, 12);
  for (const [x, y, r] of [
    [14, 44, 6],
    [30, 49, 5],
    [100, 48, 5],
    [115, 43, 6.5],
  ]) {
    s.fillStyle = '#f0b429';
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU;
      s.beginPath();
      s.ellipse(x + Math.cos(a) * r, y + Math.sin(a) * r, 2.6, 1.7, a, 0, TAU);
      s.fill();
    }
    s.fillStyle = '#5a3219';
    s.beginPath();
    s.arc(x, y, r * 0.55, 0, TAU);
    s.fill();
    s.fillStyle = '#3f7a3c';
    s.fillRect(x - 0.8, y + r + 1, 1.8, 20);
  }
  const bird = (x: number, y: number, k: number, f: number) => {
    s.save();
    s.translate(x, y);
    s.scale(k * f, k);
    s.fillStyle = '#14233a';
    s.beginPath();
    s.moveTo(15, -1);
    s.quadraticCurveTo(8, -5, 3, -3);
    s.quadraticCurveTo(-4, -17, -18, -19);
    s.quadraticCurveTo(-10, -10, -6, -1);
    s.quadraticCurveTo(-14, 2, -24, -1);
    s.lineTo(-16, 3);
    s.lineTo(-25, 8);
    s.quadraticCurveTo(-12, 8, -3, 5);
    s.quadraticCurveTo(0, 15, 10, 19);
    s.quadraticCurveTo(7, 10, 6, 4);
    s.quadraticCurveTo(12, 4, 15, -1);
    s.fill();
    s.fillStyle = '#f2ead6';
    s.beginPath();
    s.ellipse(1, 2, 7, 2.2, 0.1, 0, TAU);
    s.fill();
    s.fillStyle = '#c8452c';
    s.beginPath();
    s.ellipse(9.5, 0.6, 2.6, 1.8, 0, 0, TAU);
    s.fill();
    s.restore();
  };
  bird(62, 17, 0.92, 1);
  bird(104, 15, 0.42, -1);
  bird(22, 14, 0.36, 1);
  const d = s.getImageData(0, 0, 128, 64).data,
    R = rng(5);
  return canvasTex(W, H, (c) => {
    c.fillStyle = '#5d5a52';
    c.fillRect(0, 0, W, H);
    for (let y = 0; y < 64; y++)
      for (let x = 0; x < 128; x++) {
        if (R() < 0.035 || (x > 96 && y > 38 && R() < 0.4)) continue;
        const i = (y * 128 + x) * 4,
          k = 0.68 + R() * 0.5;
        c.fillStyle = `rgb(${(d[i] * k) | 0},${(d[i + 1] * k) | 0},${(d[i + 2] * k) | 0})`;
        c.save();
        c.translate(x * 8 + 4, y * 8 + 4);
        c.rotate((R() - 0.5) * 0.34);
        c.fillRect(-3.4, -3.4, 6.8, 6.8);
        c.restore();
      }
  });
}
/** М’яка пляма диму з рваними краями: альфа в каналі a. */
export const puff = () => {
  const n = 256;
  return canvasTex(n, n, (c) => {
    const d = c.createImageData(n, n);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const u = x / n - 0.5,
          v = y / n - 0.5,
          r = Math.hypot(u, v) * 2,
          f = fbm(x / n, y / n, 4, 5, 300),
          a = smooth(1, 0.15, r + (f - 0.5) * 0.9) * (0.35 + f * 0.8),
          i = (y * n + x) * 4,
          k = 170 + (f - 0.5) * 170;
        d.data[i] = d.data[i + 1] = d.data[i + 2] = k;
        d.data[i + 3] = clamp(a) * 255;
      }
    c.putImageData(d, 0, 0);
  });
};
export const glow = () =>
  canvasTex(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.2, 'rgba(255,255,255,.5)');
    g.addColorStop(0.5, 'rgba(255,255,255,.12)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });
export const star = () =>
  canvasTex(256, 256, (c) => {
    const R = rng(8);
    c.translate(128, 128);
    for (let i = 0; i < 17; i++) {
      const a = R() * TAU,
        l = 40 + R() * 84,
        w = 5 + R() * 11,
        g = c.createLinearGradient(0, 0, Math.cos(a) * l, Math.sin(a) * l);
      g.addColorStop(0, 'rgba(255,255,255,.95)');
      g.addColorStop(0.45, 'rgba(255,200,120,.6)');
      g.addColorStop(1, 'rgba(255,120,40,0)');
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(Math.cos(a + 1.57) * w, Math.sin(a + 1.57) * w);
      c.lineTo(Math.cos(a) * l, Math.sin(a) * l);
      c.lineTo(Math.cos(a - 1.57) * w, Math.sin(a - 1.57) * w);
      c.fill();
    }
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 60);
    g.addColorStop(0, 'rgba(255,250,230,1)');
    g.addColorStop(1, 'rgba(255,170,80,0)');
    c.fillStyle = g;
    c.fillRect(-128, -128, 256, 256);
  });
export const hole = () =>
  canvasTex(128, 128, (c) => {
    const R = rng(21);
    c.translate(64, 64);
    for (let i = 0; i < 9; i++) {
      const a = R() * TAU,
        l = 22 + R() * 34;
      c.strokeStyle = 'rgba(40,34,28,.55)';
      c.lineWidth = 1 + R() * 2;
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(Math.cos(a) * l, Math.sin(a) * l);
      c.stroke();
    }
    c.fillStyle = 'rgba(176,160,138,.9)';
    c.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU,
        r = 20 + R() * 13;
      c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    c.fill();
    const g = c.createRadialGradient(0, 0, 3, 0, 0, 15);
    g.addColorStop(0, 'rgba(6,5,4,1)');
    g.addColorStop(1, 'rgba(50,40,32,.2)');
    c.fillStyle = g;
    c.beginPath();
    c.arc(0, 0, 15, 0, TAU);
    c.fill();
  });
export const scorch = () =>
  canvasTex(256, 256, (c) => {
    const R = rng(31);
    c.translate(128, 128);
    for (let i = 0; i < 70; i++) {
      const a = R() * TAU,
        d = R() * 74,
        r = 14 + R() * 34,
        g = c.createRadialGradient(Math.cos(a) * d, Math.sin(a) * d, 0, Math.cos(a) * d, Math.sin(a) * d, r);
      g.addColorStop(0, 'rgba(10,8,7,.3)');
      g.addColorStop(1, 'rgba(10,8,7,0)');
      c.fillStyle = g;
      c.fillRect(-128, -128, 256, 256);
    }
  });
