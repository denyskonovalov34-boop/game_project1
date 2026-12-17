export const TAU = Math.PI * 2,
  PI = Math.PI;
export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const damp = (a: number, b: number, k: number, dt: number) => lerp(a, b, 1 - Math.exp(-k * dt));
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export const dampAng = (a: number, b: number, k: number, dt: number) => a + wrap(b - a) * (1 - Math.exp(-k * dt));
export const rnd = (a = 1, b?: number) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
export const pick = <T>(a: T[]) => a[(Math.random() * a.length) | 0];
export const rng = (s: number) => () => {
  s |= 0;
  s = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const hash = (x: number, y: number, s: number) => {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 974711)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** Плавний шум, що повторюється кожні p клітинок: текстури з нього не мають швів. */
export const noise = (x: number, y: number, p: number, s = 0) => {
  const xi = Math.floor(x),
    yi = Math.floor(y),
    u = x - xi,
    v = y - yi,
    a = u * u * (3 - 2 * u),
    b = v * v * (3 - 2 * v),
    m = (n: number) => ((n % p) + p) % p,
    x0 = m(xi),
    x1 = m(xi + 1),
    y0 = m(yi),
    y1 = m(yi + 1);
  return lerp(lerp(hash(x0, y0, s), hash(x1, y0, s), a), lerp(hash(x0, y1, s), hash(x1, y1, s), a), b);
};
export const fbm = (u: number, v: number, p: number, o: number, s = 0) => {
  let r = 0,
    a = 0.5,
    n = 0;
  for (let i = 0; i < o; i++) {
    r += noise(u * p, v * p, p, s + i * 17) * a;
    n += a;
    a *= 0.5;
    p *= 2;
  }
  return r / n;
};
/** Тріщини: відстань до межі клітинок Вороного. */
export const cells = (x: number, y: number, p: number, s = 0): [number, number, number] => {
  const xi = Math.floor(x),
    yi = Math.floor(y);
  let d1 = 9,
    d2 = 9,
    id = 0;
  for (let j = -1; j <= 1; j++)
    for (let i = -1; i <= 1; i++) {
      const cx = (((xi + i) % p) + p) % p,
        cy = (((yi + j) % p) + p) % p,
        dx = xi + i + hash(cx, cy, s) - x,
        dy = yi + j + hash(cx, cy, s + 9) - y,
        d = Math.hypot(dx, dy);
      if (d < d1) {
        d2 = d1;
        d1 = d;
        id = hash(cx, cy, s + 31);
      } else if (d < d2) d2 = d;
    }
  return [d2 - d1, id, d1];
};
