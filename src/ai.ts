import * as THREE from 'three';
import { Person, Rig } from './people';
import { Space } from './space';
import { clamp, damp, dampAng, lerp, pick, PI, rnd, wrap } from './util';
import { snd } from './audio';
import { Fx } from './fx';
/** Поведінка: шлях, укриття, вогонь короткими чергами, страх перед гранатою. */
const NX = 50,
  NZ = 126,
  X0 = -25,
  Z0 = 15;
const V = () => new THREE.Vector3(),
  a = V(),
  b = V(),
  d = V(),
  m = V();
export class Nav {
  g = new Uint8Array(NX * NZ);
  dirty = false;
  private t = 0;
  private cost = new Float32Array(NX * NZ);
  private from = new Int32Array(NX * NZ);
  constructor(private s: Space) {
    this.scan();
  }
  scan() {
    for (let j = 0; j < NZ; j++)
      for (let i = 0; i < NX; i++) this.g[j * NX + i] = this.s.head(X0 + i + 0.5, Z0 - j - 0.5, 0.4, 0.35, 1.6) ? 0 : 1;
    this.dirty = false;
  }
  tick(dt: number) {
    this.t -= dt;
    if (this.dirty && this.t <= 0) {
      this.t = 1.2;
      this.scan();
    }
  }
  idx(x: number, z: number) {
    const i = clamp(Math.floor(x - X0), 0, NX - 1),
      j = clamp(Math.floor(Z0 - z), 0, NZ - 1);
    return j * NX + i;
  }
  open(k: number) {
    if (!this.g[k]) return k;
    const i0 = k % NX,
      j0 = (k / NX) | 0;
    for (let r = 1; r < 6; r++)
      for (let j = -r; j <= r; j++)
        for (let i = -r; i <= r; i++) {
          if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
          const x = i0 + i,
            y = j0 + j;
          if (x >= 0 && y >= 0 && x < NX && y < NZ && !this.g[y * NX + x]) return y * NX + x;
        }
    return k;
  }
  path(x: number, z: number, tx: number, tz: number): number[][] {
    const s = this.open(this.idx(x, z)),
      e = this.open(this.idx(tx, tz));
    if (s === e) return [[tx, tz]];
    this.cost.fill(1e9);
    this.cost[s] = 0;
    this.from[s] = -1;
    const ex = e % NX,
      ez = (e / NX) | 0,
      H: [number, number][] = [[0, s]],
      push = (f: number, k: number) => {
        H.push([f, k]);
        let i = H.length - 1;
        while (i) {
          const p = (i - 1) >> 1;
          if (H[p][0] <= H[i][0]) break;
          [H[p], H[i]] = [H[i], H[p]];
          i = p;
        }
      },
      pop = () => {
        const r = H[0],
          l = H.pop()!;
        if (H.length) {
          H[0] = l;
          let i = 0;
          for (;;) {
            let c = i * 2 + 1;
            if (c >= H.length) break;
            if (c + 1 < H.length && H[c + 1][0] < H[c][0]) c++;
            if (H[i][0] <= H[c][0]) break;
            [H[c], H[i]] = [H[i], H[c]];
            i = c;
          }
        }
        return r;
      };
    let n = 0;
    while (H.length && n++ < 6000) {
      const [, k] = pop();
      if (k === e) break;
      const i = k % NX,
        j = (k / NX) | 0;
      for (let q = 0; q < 8; q++) {
        const di = [1, -1, 0, 0, 1, 1, -1, -1][q],
          dj = [0, 0, 1, -1, 1, -1, 1, -1][q],
          x1 = i + di,
          y1 = j + dj;
        if (x1 < 0 || y1 < 0 || x1 >= NX || y1 >= NZ) continue;
        const t = y1 * NX + x1;
        if (this.g[t] || (q > 3 && (this.g[j * NX + x1] || this.g[y1 * NX + i]))) continue;
        const c = this.cost[k] + (q > 3 ? 1.414 : 1);
        if (c < this.cost[t]) {
          this.cost[t] = c;
          this.from[t] = k;
          push(c + Math.hypot(x1 - ex, y1 - ez), t);
        }
      }
    }
    if (this.cost[e] > 1e8) return [];
    const P: number[][] = [];
    let k = e;
    while (k !== s && k >= 0 && P.length < 400) {
      P.push([X0 + (k % NX) + 0.5, Z0 - ((k / NX) | 0) - 0.5]);
      k = this.from[k];
    }
    P.reverse();
    if (P.length) P[P.length - 1] = this.g[this.idx(tx, tz)] ? P[P.length - 1] : [tx, tz];
    return P;
  }
}
export interface Cover {
  x: number;
  z: number;
  by?: Soldier | null;
  hi?: boolean;
}
export interface Env {
  space: Space;
  nav: Nav;
  fx: Fx;
  hero: {
    pos: THREE.Vector3;
    eye: THREE.Vector3;
    vel: THREE.Vector3;
    crouch: number;
    alive: boolean;
    hurt(d: number, x: number, z: number): void;
    near(s: number): void;
    kick(x: number): void;
    face: { x: number; z: number };
  };
  all: Soldier[];
  covers: Cover[];
  nades: { x: number; y: number; z: number; t: number }[];
  hard: number;
  hot: boolean;
  onKill(s: Soldier, head: boolean, by: 'hero' | 'npc' | 'boom'): void;
  chip(i: number, dmg: number, dx: number, dy: number, dz: number): void;
}
export class Soldier {
  p: Person;
  hp = 100;
  path: number[][] = [];
  cover: Cover | null = null;
  t = rnd(0.4, 1.4);
  up = false;
  seen = 0;
  burst = 0;
  cd = 0;
  look = 0;
  tgt: Soldier | 'hero' | null = null;
  see = false;
  lost = 9;
  sup = 0;
  flee = 0;
  mg = false;
  order: {
    x: number;
    z: number;
    yaw?: number;
    crouch?: number;
    reach?: THREE.Vector3 | null;
    look?: THREE.Vector3 | null;
    walk?: boolean;
  } | null = null;
  move = rnd(7, 14);
  press = false;
  run = 4.4;
  stuck = 0;
  lx = 0;
  lz = 0;
  aimX = 0;
  mag = 30;
  calm = false;
  off: [number, number] = [0, 0];
  by = 0;
  name = '';
  hold = false;
  quiet = 0;
  dly = 0;
  constructor(
    public e: Env,
    rig: Rig,
    head: string,
    public team: 'ua' | 'ru',
    x: number,
    z: number,
    yaw: number,
    o: any = {},
  ) {
    this.p = new Person(rig, head, o.s || 1, o.tint || rnd(0.82, 1.05));
    this.p.x = x;
    this.p.z = z;
    this.p.yaw = this.p.aimYaw = yaw;
    this.p.onStep = () => snd.stepAt(this.p.x, this.p.z);
    this.lx = x;
    this.lz = z;
  }
  get alive() {
    return !this.p.dead;
  }
  eye(o: THREE.Vector3) {
    return o.copy(this.p.j.H).setY(this.p.j.H.y + 0.05);
  }
  go(x: number, z: number) {
    this.path = this.e.nav.path(this.p.x, this.p.z, x, z);
    return this.path.length > 0;
  }
  take(c: Cover | null) {
    if (this.cover) this.cover.by = null;
    this.cover = c;
    if (c) c.by = this;
  }
  spot(c: Cover): [number, number] {
    const s = this.team === 'ru' ? -1 : 1;
    return c.hi ? [c.x, c.z] : [c.x, c.z + s * 0.82];
  }
  pickCover() {
    const P = this.p,
      h = this.e.hero.pos;
    let best: Cover | null = null,
      bs = 1e9;
    for (const c of this.e.covers) {
      if (c.by && c.by !== this && c.by.alive) continue;
      let s: number;
      if (this.team === 'ru') {
        const dz = h.z - c.z;
        if (dz < (this.press ? 8 : 12) || dz > 46) continue;
        s = Math.hypot(c.x - P.x, c.z - P.z) + Math.abs(dz - (this.press ? 14 : 24)) * 0.9 + rnd(6);
      } else {
        const dz = c.z - h.z;
        if (dz < -7 || dz > 12) continue;
        s = Math.hypot(c.x - P.x, c.z - P.z) + Math.abs(dz - 1) * 1.4 + Math.abs(c.x - h.x - this.off[0]) * 0.7;
      }
      if (s < bs) {
        bs = s;
        best = c;
      }
    }
    if (best && best !== this.cover) {
      this.take(best);
      const [x, z] = this.spot(best);
      this.go(x, z);
      this.up = false;
    }
    return best;
  }
  scan() {
    const E = this.e;
    this.eye(a);
    this.see = false;
    let bd = 1e9;
    const was = this.tgt;
    this.tgt = null;
    if (this.team === 'ru' && E.hero.alive) {
      const q = a.distanceTo(E.hero.eye);
      if (q < 75 && (E.space.clear(a, E.hero.eye) || E.space.clear(a, b.copy(E.hero.pos).setY(E.hero.pos.y + 0.8)))) {
        this.tgt = 'hero';
        bd = q * 0.72;
        this.see = true;
      }
    }
    for (const s of E.all) {
      if (s.team === this.team || !s.alive || s.calm) continue;
      const q = a.distanceTo(s.p.j.C);
      if (q >= bd || q > 75) continue;
      if (E.space.clear(a, s.p.j.H) || E.space.clear(a, s.p.j.C)) {
        bd = q;
        this.tgt = s;
        this.see = true;
      }
    }
    if (!this.tgt && was && (was === 'hero' ? E.hero.alive : was.alive)) this.tgt = was;
  }
  fire() {
    const E = this.e,
      P = this.p;
    if (!this.tgt) return;
    P.muzzle(m);
    const T =
      this.tgt === 'hero'
        ? b.copy(E.hero.pos).setY(E.hero.pos.y + lerp(1.2, 0.75, E.hero.crouch))
        : b.copy(this.tgt.p.j.C).setY(this.tgt.p.j.C.y - 0.12);
    d.subVectors(T, m);
    const L = d.length();
    d.multiplyScalar(1 / L);
    const mv = this.tgt === 'hero' ? Math.hypot(E.hero.vel.x, E.hero.vel.z) : 0;
    let sg =
      this.team === 'ua'
        ? 0.03
        : ((this.mg ? 0.036 : 0.034) / E.hard) * (1.75 - Math.min(1, this.seen / 2.6)) * (1 + mv * 0.09);
    if (this.tgt === 'hero' && this.seen < 0.55) sg += 0.05;
    const g = () => (Math.random() + Math.random() + Math.random() - 1.5) * 0.82;
    d.x += g() * sg;
    d.y += g() * sg * 0.75;
    d.z += g() * sg;
    d.normalize();
    const h = E.space.ray(m.x, m.y, m.z, d.x, d.y, d.z, 110);
    let t = h.t,
      who: Soldier | null = null,
      me = false;
    for (const s of E.all) {
      if (s === this || !s.alive || s.team === this.team) continue;
      const q = s.p.hit(m.x, m.y, m.z, d.x, d.y, d.z, t);
      if (q) {
        t = q[0];
        who = s;
      }
    }
    if (this.team === 'ru' && E.hero.alive) {
      const px = E.hero.pos.x - m.x,
        pz = E.hero.pos.z - m.z,
        hl = Math.hypot(d.x, d.z) || 1,
        al = (px * d.x + pz * d.z) / hl,
        sd = (px * d.z - pz * d.x) / hl,
        tt = al / hl,
        y = m.y + d.y * tt - E.hero.pos.y,
        top = lerp(1.78, 1.14, E.hero.crouch);
      if (al > 0 && tt < t && Math.abs(sd) < 0.27 && y > 0.05 && y < top) {
        t = tt;
        me = true;
        who = null;
      } else if (al > 0 && tt < t + 2 && Math.abs(sd) < 1.8 && y > -0.6 && y < top + 1) {
        E.hero.near(-Math.sign(sd) * Math.sign(1));
        snd.whiz(clamp(sd, -1, 1));
      }
    }
    P.kick = 1;
    E.fx.flash(m, d, this.mg ? 1.5 : 1, false);
    snd.far(m.x, m.z, this.mg);
    a.copy(m).addScaledVector(d, t);
    if (Math.random() < 0.6) E.fx.tracer(m, a);
    if (me) E.hero.hurt((this.mg ? 8 : 9) * E.hard, P.x, P.z);
    else if (who) {
      who.hurt(this.team === 'ua' ? 17 : 0, d.x, d.y, d.z, a.y, 'npc', 1);
      E.fx.impact(a.x, a.y, a.z, -d.x, -d.y, -d.z, 'flesh');
    } else if (t < 109) {
      E.fx.impact(a.x, a.y, a.z, h.nx, h.ny, h.nz, h.box ? h.box.kind : 'ground', h.box?.block ?? -1);
      snd.hit(h.box ? h.box.kind : 'ground', a.x, a.z);
      if (h.box?.block !== undefined) E.chip(h.box.block, this.mg ? 9 : 5, d.x, d.y, d.z);
    }
  }
  hurt(n: number, dx: number, dy: number, dz: number, y: number, by: 'hero' | 'npc' | 'boom', zone: number, f = 2.2) {
    if (!this.alive) return false;
    this.p.flinch = 1;
    this.sup = Math.max(this.sup, 0.7);
    if (this.team === 'ua') return false;
    this.hp -= n;
    this.quiet = 0;
    if (this.hp > 0) return false;
    this.take(null);
    this.p.die(dx * f, dy * f + (by === 'boom' ? 2.4 : 0.25), dz * f, y);
    this.e.onKill(this, zone > 1.5, by);
    return true;
  }
  fear(x: number, z: number, r: number) {
    if (Math.hypot(x - this.p.x, z - this.p.z) < r) this.sup = Math.max(this.sup, rnd(0.7, 1.5));
  }
  update(dt: number) {
    const P = this.p,
      E = this.e;
    if (P.dead) {
      P.fall(dt, E.space);
      return;
    }
    if (P.mode === 'lie') return;
    this.look -= dt;
    this.sup -= dt;
    this.cd -= dt;
    this.t -= dt;
    this.move -= dt;
    this.flee -= dt;
    if (this.look <= 0) {
      this.look = rnd(0.16, 0.28);
      if (E.hot && !this.calm) this.scan();
      else {
        this.see = false;
        this.tgt = null;
      }
    }
    this.seen = this.see ? this.seen + dt : Math.max(0, this.seen - dt * 1.4);
    this.lost = this.see ? 0 : this.lost + dt;
    let want = 0,
      cr = 0,
      aim = 0,
      spd = this.run;
    const O = this.order;
    P.reach = O?.reach || null;
    P.look = O?.look || null;
    for (const n of E.nades)
      if (this.flee <= 0 && this.team === 'ru' && !this.mg && n.t < 2.6 && Math.hypot(n.x - P.x, n.z - P.z) < 5.5) {
        const q = Math.atan2(P.z - n.z, P.x - n.x) + rnd(-0.5, 0.5);
        this.go(P.x + Math.cos(q) * 7, P.z + Math.sin(q) * 7);
        this.take(null);
        this.flee = 2.4;
      }
    if (O) {
      if (!this.path.length && Math.hypot(O.x - P.x, O.z - P.z) > 0.45) this.go(O.x, O.z);
      spd = O.walk ? 1.7 : 4;
      cr = this.path.length ? 0 : O.crouch || 0;
      if (!this.path.length && O.yaw !== undefined) {
        P.yaw = dampAng(P.yaw, O.yaw, 6, dt);
        P.aimYaw = dampAng(P.aimYaw, O.yaw, 6, dt);
        P.aimPitch = damp(P.aimPitch, 0, 6, dt);
      }
    } else if (this.mg) {
      cr = 0.12;
      aim = 1;
      if (this.sup > 0 && Math.random() < dt * 0.8) this.t = 1.1;
    } else if (this.flee > 0) {
      spd = 4.9;
    } else if (E.hot && !this.calm) {
      if (
        !this.cover ||
        (this.team === 'ru' && this.move <= 0 && !this.hold) ||
        (this.team === 'ua' && Math.abs(this.cover.z - E.hero.pos.z) > 11)
      ) {
        this.move = rnd(8, 16);
        this.pickCover();
        if (!this.cover && !this.path.length) this.move = 1.5;
      }
      if (!this.path.length) {
        if (this.t <= 0) {
          this.up = !this.up;
          this.t = this.up ? rnd(1.7, 3.6) : rnd(0.7, this.team === 'ru' ? 2.1 : 1.4);
        }
        if (this.sup > 0) {
          this.up = false;
          this.t = Math.max(this.t, 0.5);
        }
        const near = this.tgt === 'hero' && Math.hypot(E.hero.pos.x - P.x, E.hero.pos.z - P.z) < 7;
        aim = this.up || near ? 1 : 0.35;
        cr = this.up || near ? (this.cover?.hi ? 0.1 : 0.16) : 1.22;
        if (this.cover) {
          const [x, z] = this.spot(this.cover);
          if (Math.hypot(x - P.x, z - P.z) > 0.7) this.go(x, z);
        }
      } else aim = this.see && this.seen > 0.3 ? 0.6 : 0;
    } else if (this.team === 'ua') {
      const h = E.hero,
        tx = h.pos.x + this.off[0],
        tz = h.pos.z + this.off[1],
        q = Math.hypot(tx - P.x, tz - P.z);
      if (q > 3 || (this.path.length && q > 1.2)) {
        if (
          !this.path.length ||
          Math.hypot(this.path[this.path.length - 1][0] - tx, this.path[this.path.length - 1][1] - tz) > 2.4
        )
          this.go(tx, tz);
        spd = q > 6 ? 4.6 : 2;
      } else this.path.length = 0;
      cr = h.crouch > 0.6 ? 0.9 : 0;
      if (!this.path.length) {
        const y = Math.sin(P.acc * 0.23 + this.off[0]) * 0.6;
        P.aimYaw = dampAng(P.aimYaw, y, 2, dt);
        P.yaw = dampAng(P.yaw, y * 0.7, 2, dt);
      }
    } else {
      cr = 0.9;
    }
    P.crouchT = cr;
    if (this.path.length) {
      const [x, z] = this.path[0],
        dx = x - P.x,
        dz = z - P.z,
        l = Math.hypot(dx, dz);
      if (l < (this.path.length > 1 ? 0.55 : 0.16)) this.path.shift();
      else {
        want = spd * Math.min(1, this.path.length > 1 ? 1 : l * 2.2 + 0.25);
        P.vx = damp(P.vx, (dx / l) * want, 8, dt);
        P.vz = damp(P.vz, (dz / l) * want, 8, dt);
        P.crouchT = this.team === 'ua' && cr > 0.6 ? 0.5 : E.hot ? 0.18 : 0;
      }
      this.stuck += dt;
      if (this.stuck > 1.2) {
        if (Math.hypot(P.x - this.lx, P.z - this.lz) < 0.25) {
          const g = this.path[this.path.length - 1];
          P.x += rnd(-0.25, 0.25);
          P.z += rnd(-0.25, 0.25);
          if (g) this.go(g[0], g[1]);
        }
        this.stuck = 0;
        this.lx = P.x;
        this.lz = P.z;
      }
    }
    if (!want) {
      P.vx = damp(P.vx, 0, 10, dt);
      P.vz = damp(P.vz, 0, 10, dt);
    }
    for (const s of E.all)
      if (s !== this && s.alive) {
        const dx = P.x - s.p.x,
          dz = P.z - s.p.z,
          l = Math.hypot(dx, dz);
        if (l < 0.75 && l > 0.01) {
          P.x += (dx / l) * (0.75 - l) * dt * 5;
          P.z += (dz / l) * (0.75 - l) * dt * 5;
        }
      }
    {
      const dx = P.x - E.hero.pos.x,
        dz = P.z - E.hero.pos.z,
        l = Math.hypot(dx, dz),
        m = this.team === 'ua' && !O ? 1.25 : 0.85;
      if (l < m && l > 0.01 && !this.mg) {
        P.x += (dx / l) * (m - l) * dt * 7;
        P.z += (dz / l) * (m - l) * dt * 7;
      }
      if (this.team === 'ua' && !O && l < 4.5) {
        const f = E.hero.face,
          al = dx * f.x + dz * f.z,
          sd = dx * f.z - dz * f.x;
        if (al > 0 && Math.abs(sd) < 0.75) {
          const k = (sd >= 0 ? 1 : -1) * (0.75 - Math.abs(sd)) * dt * 5;
          P.x += f.z * k;
          P.z -= f.x * k;
        }
      }
    }
    P.x += P.vx * dt;
    P.z += P.vz * dt;
    if (want || Math.hypot(P.vx, P.vz) > 0.1) E.space.push(P, 0.3, P.y + 0.32, P.y + 1.5);
    P.y = damp(P.y, E.space.floor(P.x, P.z, 0.12, P.y + 0.42), 12, dt);
    if (P.reload > 0) {
      P.reload += dt / 2.5;
      if (P.reload >= 1) {
        P.reload = 0;
        this.mag = 30;
      }
    }
    if (this.tgt && E.hot && !O) {
      const T = this.tgt === 'hero' ? E.hero.eye : this.tgt.p.j.C;
      this.eye(a);
      const dx = T.x - a.x,
        dz = T.z - a.z,
        y = Math.atan2(-dx, -dz),
        l = Math.hypot(dx, dz);
      P.aimYaw = dampAng(P.aimYaw, y, this.mg ? 3.2 : 8, dt);
      P.aimPitch = damp(P.aimPitch, Math.atan2(T.y - 0.25 - a.y, l), 8, dt);
      const mv = Math.hypot(P.vx, P.vz);
      if (mv > 1 && !(aim > 0.5 && mv < 3)) P.yaw = dampAng(P.yaw, Math.atan2(-P.vx, -P.vz), 9, dt);
      else P.yaw = dampAng(P.yaw, y - 0.12, 6, dt);
      if (
        aim > 0.9 &&
        this.see &&
        P.reload <= 0 &&
        this.cd <= 0 &&
        Math.abs(wrap(P.aimYaw - y)) < 0.14 &&
        P.aim > 0.8 &&
        P.crouch < 0.55
      ) {
        if (this.burst <= 0) {
          this.burst = this.mg ? (8 + rnd(10)) | 0 : (2 + rnd(4)) | 0;
        }
        this.fire();
        this.burst--;
        this.cd = this.mg ? 0.085 : 0.1;
        if (--this.mag <= 0 && !this.mg) {
          P.reload = 0.01;
          this.up = false;
          this.t = 2.6;
        }
        if (this.burst <= 0)
          this.cd = this.mg ? rnd(0.5, 1.3) : rnd(0.35, 0.95) * (this.team === 'ua' ? 1.5 : 1.25 / E.hard);
      }
    } else if (want) {
      const y = Math.atan2(-P.vx, -P.vz);
      P.yaw = dampAng(P.yaw, y, 8, dt);
      P.aimYaw = dampAng(P.aimYaw, y, 8, dt);
      P.aimPitch = damp(P.aimPitch, 0, 5, dt);
    }
    P.aimT = aim > 0.5 ? 1 : 0;
    P.pose(dt);
  }
}
void pick;
void PI;
