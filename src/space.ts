/** Фізичний простір: усе тверде складене з коробок, розкладених по сітці 2×2 м. */
export interface Box {
  x0: number;
  y0: number;
  z0: number;
  x1: number;
  y1: number;
  z1: number;
  see?: boolean;
  shot?: boolean;
  kind: string;
  block?: number;
  dead?: boolean;
  mark?: number;
}
export interface Hit {
  t: number;
  box: Box | null;
  nx: number;
  ny: number;
  nz: number;
}
const S = 2,
  key = (i: number, j: number) => (i + 500) * 1000 + j + 500;
let stamp = 1;
export class Space {
  cells = new Map<number, Box[]>();
  all: Box[] = [];
  private each(b: Box, f: (k: number) => void) {
    for (let i = Math.floor(b.x0 / S); i <= Math.floor(b.x1 / S); i++)
      for (let j = Math.floor(b.z0 / S); j <= Math.floor(b.z1 / S); j++) f(key(i, j));
  }
  add(b: Box) {
    this.all.push(b);
    this.each(b, (k) => {
      const c = this.cells.get(k);
      if (c) c.push(b);
      else this.cells.set(k, [b]);
    });
    return b;
  }
  remove(b: Box) {
    b.dead = true;
    this.each(b, (k) => {
      const c = this.cells.get(k);
      if (c) {
        const i = c.indexOf(b);
        if (i >= 0) {
          c[i] = c[c.length - 1];
          c.pop();
        }
      }
    });
  }
  box(x: number, y: number, z: number, w: number, h: number, d: number, kind = 'stone', o: Partial<Box> = {}) {
    return this.add({
      x0: x - w / 2,
      x1: x + w / 2,
      y0: y,
      y1: y + h,
      z0: z - d / 2,
      z1: z + d / 2,
      kind,
      see: false,
      shot: true,
      ...o,
    });
  }
  /** Промінь по клітинках. see: чи зважати на те, крізь що видно (паркан, скло). */
  ray(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, see = false): Hit {
    const st = ++stamp,
      r: Hit = { t: max, box: null, nx: 0, ny: 1, nz: 0 };
    if (dy < 0) {
      const t = -oy / dy;
      if (t < r.t) {
        r.t = t;
        r.box = null;
      }
    }
    let i = Math.floor(ox / S),
      j = Math.floor(oz / S);
    const si = dx > 0 ? 1 : -1,
      sj = dz > 0 ? 1 : -1,
      ix = 1 / (dx || 1e-9),
      iy = 1 / (dy || 1e-9),
      iz = 1 / (dz || 1e-9);
    let tx = ((i + (dx > 0 ? 1 : 0)) * S - ox) * ix,
      tz = ((j + (dz > 0 ? 1 : 0)) * S - oz) * iz,
      t = 0;
    const ax = Math.abs(S * ix),
      az = Math.abs(S * iz);
    while (t <= r.t) {
      const c = this.cells.get(key(i, j));
      if (c)
        for (const b of c) {
          if (b.mark === st || (see ? b.see : !b.shot)) continue;
          b.mark = st;
          const a0 = (b.x0 - ox) * ix,
            a1 = (b.x1 - ox) * ix,
            b0 = (b.y0 - oy) * iy,
            b1 = (b.y1 - oy) * iy,
            c0 = (b.z0 - oz) * iz,
            c1 = (b.z1 - oz) * iz,
            ex = Math.min(a0, a1),
            ey = Math.min(b0, b1),
            ez = Math.min(c0, c1),
            en = Math.max(ex, ey, ez),
            lv = Math.min(Math.max(a0, a1), Math.max(b0, b1), Math.max(c0, c1));
          if (en > lv || lv < 0 || en < 0 || en >= r.t) continue;
          r.t = en;
          r.box = b;
          r.nx = en === ex ? -Math.sign(dx) : 0;
          r.ny = en === ey && en !== ex ? -Math.sign(dy) : 0;
          r.nz = en === ez && en !== ex && en !== ey ? -Math.sign(dz) : 0;
        }
      if (tx < tz) {
        t = tx;
        tx += ax;
        i += si;
      } else {
        t = tz;
        tz += az;
        j += sj;
      }
    }
    return r;
  }
  clear(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) {
    const dx = b.x - a.x,
      dy = b.y - a.y,
      dz = b.z - a.z,
      l = Math.hypot(dx, dy, dz);
    if (l < 0.01) return true;
    const h = this.ray(a.x, a.y, a.z, dx / l, dy / l, dz / l, l - 0.05, true);
    return h.t >= l - 0.06;
  }
  near(x: number, z: number, r: number, f: (b: Box) => void) {
    const st = ++stamp;
    for (let i = Math.floor((x - r) / S); i <= Math.floor((x + r) / S); i++)
      for (let j = Math.floor((z - r) / S); j <= Math.floor((z + r) / S); j++) {
        const c = this.cells.get(key(i, j));
        if (c)
          for (let k = c.length - 1; k >= 0; k--) {
            const b = c[k];
            if (b && b.mark !== st) {
              b.mark = st;
              f(b);
            }
          }
      }
  }
  /** Виштовхує коло з коробок, що перетинають стовп y0…y1. */
  push(p: { x: number; z: number }, r: number, y0: number, y1: number) {
    let hit = false;
    for (let n = 0; n < 2; n++)
      this.near(p.x, p.z, r, (b) => {
        if (b.y1 <= y0 || b.y0 >= y1) return;
        const cx = Math.max(b.x0, Math.min(b.x1, p.x)),
          cz = Math.max(b.z0, Math.min(b.z1, p.z));
        let dx = p.x - cx,
          dz = p.z - cz;
        const d = Math.hypot(dx, dz);
        if (d >= r) return;
        hit = true;
        if (d > 1e-5) {
          p.x = cx + (dx / d) * r;
          p.z = cz + (dz / d) * r;
        } else {
          const a = p.x - b.x0,
            c = b.x1 - p.x,
            e = p.z - b.z0,
            f = b.z1 - p.z,
            m = Math.min(a, c, e, f);
          if (m === a) p.x = b.x0 - r;
          else if (m === c) p.x = b.x1 + r;
          else if (m === e) p.z = b.z0 - r;
          else p.z = b.z1 + r;
        }
      });
    return hit;
  }
  floor(x: number, z: number, r: number, y: number) {
    let h = 0;
    this.near(x, z, r, (b) => {
      if (b.y1 <= y && b.y1 > h && x + r > b.x0 && x - r < b.x1 && z + r > b.z0 && z - r < b.z1) h = b.y1;
    });
    return h;
  }
  head(x: number, z: number, r: number, y0: number, y1: number) {
    let free = true;
    this.near(x, z, r, (b) => {
      if (b.y0 < y1 && b.y1 > y0 && x + r > b.x0 && x - r < b.x1 && z + r > b.z0 && z - r < b.z1) free = false;
    });
    return free;
  }
}
