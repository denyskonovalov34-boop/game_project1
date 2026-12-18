import * as THREE from 'three';
import { clamp, fbm, rng, smooth, TAU } from './util';
/** Те, що малює сам код: плями, мозаїка, дим, сліди. Поверхні, люди й речі лежать у public/a. */
const aniso = 8;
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
/** Плями різного розміру в одній картинці: за ними змішуються ґрунт, тиньк, калюжі й бруд. */
export const spots = () => {
  const n = 256,
    d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const u = x / n,
        v = y / n,
        i = (y * n + x) * 4;
      d[i] = clamp((fbm(u, v, 4, 6, 60) - 0.5) * 1.7 + 0.5) * 255;
      d[i + 1] = clamp((fbm(u, v, 9, 5, 70) - 0.5) * 1.7 + 0.5) * 255;
      d[i + 2] = clamp((fbm(u, v, 24, 4, 80) - 0.5) * 1.7 + 0.5) * 255;
      d[i + 3] = 255;
    }
  return tune(new THREE.DataTexture(d, n, n, THREE.RGBAFormat), false);
};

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
