import './style.css';
import * as THREE from 'three';
import { air } from './air';
import { A as AS, load, setAniso, std } from './assets';
import { World } from './world';
import { Post } from './post';
import { Fx } from './fx';
import { Gun } from './gun';
import { Rig } from './people';
import { Env, Nav, Soldier } from './ai';
import { Hero, keys, mouse, opt, tapped } from './hero';
import { Mission } from './mission';
import { cy, merge } from './world';
import { $, ui } from './ui';
import { deafen, ear, mix, music, musicTick, pauseAudio, setVol, snd, wake } from './audio';
import { clamp, damp, lerp, PI, rnd, smooth, TAU } from './util';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z),
  A = V(),
  B = V(),
  KEY = 'udosvita.v1';
try {
  Object.assign(opt, JSON.parse(localStorage.getItem(KEY) || '{}'));
} catch {
  /* без збереження */
}
const keep = () => {
  try {
    localStorage.setItem(KEY, JSON.stringify(opt));
  } catch {
    /* нічого */
  }
};
export class Game {
  r: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  cam = new THREE.PerspectiveCamera(72, 1, 0.035, 420);
  world: World;
  post!: Post;
  fx!: Fx;
  gun!: Gun;
  hero!: Hero;
  env!: Env;
  ua!: Rig;
  ru!: Rig;
  mis!: Mission;
  keys = keys;
  t = 0;
  mt = 0;
  dt = 0;
  state: 'load' | 'title' | 'play' | 'pause' | 'dead' | 'end' = 'load';
  fade = 1;
  fadeV = 1;
  cine: ((c: THREE.PerspectiveCamera, dt: number) => void) | null = null;
  q = 1;
  stamp = '';
  free = false;
  slow = 1;
  nm: THREE.Mesh[] = [];
  N: {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    t: number;
    m: THREE.Mesh;
    mine: boolean;
  }[] = [];
  Rk: { p: THREE.Vector3; d: THREE.Vector3; mine: boolean; m: THREE.Mesh; t: number; max: number }[] = [];
  rm: THREE.Mesh[] = [];
  tubePick = new THREE.Group();
  fl = { t: -1, x: 0, z: 0, spr: null as any };
  gunT = 4;
  chk = 0;
  env0!: THREE.Texture;
  bake!: () => void;
  baked = 0;
  ld = { x: 0, y: 0 };
  frames = 0;
  shadowI = 0;
  constructor() {
    const r = (this.r = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance',
      stencil: false,
    }));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.info.autoReset = false;
    setAniso(Math.min(8, r.capabilities.getMaxAnisotropy()));
    $('stage').append(r.domElement);
    this.scene.add(this.cam);
    this.world = new World(this.scene);
  }
  *boot(): Generator<number> {
    for (const p of this.world.build()) yield p;
    const s = this.scene,
      w = this.world;
    this.fx = new Fx(w, s);
    const gm = std(AS.surf.enamel, { color: 0x1b1c1d, metalness: 0.35, map: null });
    this.ua = new Rig(s, 'ua', gm, 4);
    yield 0.91;
    this.ru = new Rig(s, 'ru', gm, 26);
    this.gun = new Gun(this.cam);
    yield 0.94;
    this.hero = new Hero(this);
    const bag = (x: number, z: number) => ({ x, z });
    this.env = {
      space: w.space,
      nav: new Nav(w.space),
      fx: this.fx,
      hero: this.hero,
      all: [],
      nades: this.N as any,
      hard: [0.45, 0.66, 0.92][opt.diff],
      hot: false,
      covers: [
        bag(-2.2, -24.5),
        bag(2.1, -29.4),
        bag(-3.3, -33.5),
        bag(3.2, -19.2),
        bag(1.6, -43.6),
        bag(-1.9, -46.4),
        { x: 7.5, z: -45.1, hi: true },
        bag(9.8, -44.4),
        { x: 5.2, z: -55.5, hi: true },
        bag(-3.5, -60.5),
        bag(1.8, -66),
        { x: -2.6, z: -74.2 },
        bag(2.6, -81.5),
        bag(-5.4, -86.8),
        bag(1.4, -86.8),
        { x: -7.3, z: -57.9, hi: true },
        { x: 9, z: -35.4 },
        { x: -7.6, z: -20.2, hi: true },
        { x: 9, z: -70 },
        { x: 8.4, z: -78.2, hi: true },
        { x: -8.8, z: -72, hi: true },
      ],
      onKill: (e, head, by) => {
        if (by === 'hero') ui.mark(true, head);
      },
      chip: (i, d, x, y, z) => {
        if (w.blocks.chip(i, d, x, y, z)) this.env.nav.dirty = true;
      },
    };
    this.mis = new Mission(this);
    const M = new THREE.MeshStandardMaterial({ color: 0x3d4430, roughness: 0.6, metalness: 0.3 }),
      ng = merge([
        new THREE.SphereGeometry(0.036, 12, 9),
        cy(0.012, 0.012, 0.05, 8, 0, 0.045),
        cy(0.005, 0.005, 0.06, 6, 0.014, 0.03, 0, 0, 0, 0.3),
      ]);
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(ng, M);
      m.visible = false;
      m.castShadow = true;
      s.add(m);
      this.nm.push(m);
    }
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(
        merge([cy(0.03, 0.03, 0.34, 10, 0, 0, 0, PI / 2), cy(0, 0.03, 0.12, 10, 0, 0, -0.23, -PI / 2)]),
        M,
      );
      m.visible = false;
      s.add(m);
      this.rm.push(m);
    }
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(
        merge([
          cy(0.041, 0.041, 0.72, 16, 0, 0, 0, PI / 2),
          cy(0.047, 0.047, 0.04, 16, 0, 0, 0.34, PI / 2),
          cy(0.047, 0.047, 0.04, 16, 0, 0, -0.34, PI / 2),
        ]),
        M,
      );
      m.position.set(i * 0.1 - 0.1, 0.05 + (i === 1 ? 0.07 : 0), 0);
      m.castShadow = true;
      this.tubePick.add(m);
    }
    this.tubePick.position.set(0.4, 0, -28.6);
    this.tubePick.rotation.y = 0.6;
    this.tubePick.visible = false;
    s.add(this.tubePick);
    const sp = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: w.tex.glow,
        color: new THREE.Color(9, 7.4, 5),
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        transparent: true,
        fog: false,
      }),
    );
    sp.visible = false;
    s.add(sp);
    this.fl.spr = sp;
    w.blocks.onBreak = (x, y, z, b) => {
      this.env.nav.dirty = true;
      this.fx.dropHoles(b.i);
      if (Math.random() < 0.34) this.fx.dust(x, y, z, 1, 0.2, [0.22, 0.2, 0.18], 0.45, 2.2);
      if (Math.random() < 0.5)
        this.fx.bit(
          x,
          y,
          z,
          rnd(-2, 2),
          rnd(0, 3),
          rnd(-2, 2),
          [rnd(0.03, 0.09), rnd(0.02, 0.05), rnd(0.03, 0.07)],
          0x9a5640,
          6,
        );
      for (const q of w.wins) if (q.on && Math.hypot(q.x - x, q.y - y, q.z - z) < q.r + 0.22) this.breakWin(q);
    };
    w.blocks.onLand = (x, _y, z, v) => {
      if (v > 2) {
        snd.brick(x, z, v);
        if (Math.random() < 0.25) this.fx.dust(x, 0.1, z, 1, 0.2, [0.2, 0.18, 0.16], 0.34, 1.6);
      }
    };
    this.fx.onCase = (x, z) => {
      void x;
      void z;
    };
    const pm = new THREE.PMREMGenerator(this.r),
      es = new THREE.Scene();
    es.add(w.sky.clone());
    this.bake = () => {
      const old = this.env0;
      this.env0 = pm.fromScene(es, 0, 0.1, 10).texture;
      s.environment = this.env0;
      this.baked = w.dawn.value;
      old?.dispose();
    };
    this.bake();
    yield 0.97;
    this.resize(true);
    this.picture();
    this.mis.crew();
    this.place();
    this.gun.root.visible = false;
    this.r.compile(s, this.cam);
    yield 1;
  }
  breakWin(q: any) {
    q.on = false;
    q.m.visible = false;
    this.fx.shards(q.x, q.y, q.z, q.r, 0x9fb7bd, 14);
    this.fx.shards(q.x, q.y, q.z, q.r, 0x7d8fa0, 9);
    snd.glass(q.x, q.z);
  }
  /** Авто саме знаходить рівновагу, «Легка» й «Повна» фіксують вибір гравця. */
  picture() {
    this.q = opt.q === 'low' ? 0.72 : 1;
    this.post?.shade(opt.q !== 'low');
  }
  resize(force = false) {
    const W = innerWidth || 900,
      H = innerHeight || 540,
      k = `${W}x${H}x${devicePixelRatio}x${this.q}`;
    if (k === this.stamp && !force) return;
    this.stamp = k;
    const d = Math.min(devicePixelRatio || 1, 1.5) * this.q,
      w = Math.max(320, Math.round(W * d)),
      h = Math.max(180, Math.round(H * d));
    this.r.setPixelRatio(1);
    this.r.setSize(w, h, false);
    this.cam.aspect = W / H;
    this.cam.updateProjectionMatrix();
    if (!this.post) this.post = new Post(this.r, this.scene, this.cam, w, h, (globalThis as any).__noaa ? 0 : 4);
    else this.post.size(w, h);
  }
  place() {
    this.hero.pos.set(0.3, 0, 5);
    this.mis.bee.p.x = -1.7;
    this.mis.bee.p.z = -8.5;
    this.mis.ruta.p.x = 1.5;
    this.mis.ruta.p.z = -10.2;
    for (const [s, y] of [
      [this.mis.bee, 0.1],
      [this.mis.ruta, -0.2],
    ] as [Soldier, number][]) {
      s.p.yaw = s.p.aimYaw = y;
      s.order = { x: s.p.x, z: s.p.z, yaw: y };
    }
    this.mis.stud.p.lie(-8.5, 0.52, -101.5, PI / 2, 0);
  }
  // ── Бій
  bullet(o: THREE.Vector3, d: THREE.Vector3, tip: THREE.Vector3) {
    const S = this.world.space;
    let ox = o.x,
      oy = o.y,
      oz = o.z,
      dmg = 1,
      hit = false;
    for (let n = 0; n < 3; n++) {
      const h = S.ray(ox, oy, oz, d.x, d.y, d.z, 160);
      let t = h.t,
        who: Soldier | null = null,
        zone = 0;
      for (const s of this.env.all) {
        if (!s.alive || s.team === 'ua') continue;
        const q = s.p.hit(ox, oy, oz, d.x, d.y, d.z, t);
        if (q) {
          t = q[0];
          zone = q[1];
          who = s;
        }
      }
      const x = ox + d.x * t,
        y = oy + d.y * t,
        z = oz + d.z * t;
      if (n === 0) this.fx.tracer(tip, A.set(x, y, z));
      this.env.all.forEach((s) => {
        if (s.team === 'ru' && s.alive) s.fear(x, z, 1.5);
      });
      if (who) {
        hit = true;
        const k = who.hurt((zone === 2 ? 130 : zone === 1 ? 37 : 22) * dmg, d.x, d.y, d.z, y, 'hero', zone);
        this.fx.impact(x, y, z, -d.x, -d.y, -d.z, 'flesh');
        snd.hit('flesh', x, z);
        if (!k) ui.mark(false, zone === 2);
        snd.tick(k);
        break;
      }
      if (t > 159) break;
      const b = h.box,
        kd = b ? b.kind : 'ground';
      this.fx.impact(x, y, z, h.nx, h.ny, h.nz, kd, b?.block ?? -1);
      snd.hit(kd, x, z);
      if (b?.block !== undefined) this.env.chip(b.block, 16, d.x, d.y, d.z);
      for (const q of this.world.wins)
        if (
          q.on &&
          Math.abs((q.x - o.x) * d.z - (q.z - o.z) * d.x) < q.r * 0.7 &&
          Math.hypot(q.x - x, q.y - y, q.z - z) < 4 &&
          (q.m.getObjectByName('glass') as any)?.visible
        ) {
          const a = (q.x - o.x) * d.x + (q.z - o.z) * d.z,
            py = o.y + d.y * a;
          if (Math.abs(py - q.y) < q.r * 0.8) {
            (q.m.getObjectByName('glass') as any).visible = false;
            this.fx.shards(q.x, q.y, q.z, q.r, 0x9fb7bd, 12);
            snd.glass(q.x, q.z);
          }
        }
      if (b && b.kind === 'wood' && !h.box?.see) {
        const th = 0.35;
        ox = x + d.x * th;
        oy = y + d.y * th;
        oz = z + d.z * th;
        dmg *= 0.6;
        continue;
      }
      break;
    }
    if (hit) this.hero.hits++;
  }
  throwNade(x: number, y: number, z: number, vx: number, vy: number, vz: number) {
    const m = this.nm.find((m) => !m.visible) || this.nm[0];
    m.visible = true;
    this.N.push({ x, y, z, vx, vy, vz, t: 2.7, m, mine: true });
  }
  rocket(p: THREE.Vector3, d: THREE.Vector3, mine: boolean, max = 140) {
    const m = this.rm.find((m) => !m.visible) || this.rm[0];
    m.visible = true;
    this.Rk.push({ p: p.clone(), d: d.clone().normalize(), mine, m, t: 0, max });
    this.fx.dust(p.x - d.x * 2.6, p.y, p.z - d.z * 2.6, 7, 0.5, [0.3, 0.29, 0.27], 0.5, 2.4);
    this.fx.mz2.position.copy(p);
    this.fx.mz2.intensity = 26;
  }
  enemyRocket(a: THREE.Vector3, b: THREE.Vector3) {
    A.subVectors(b, a);
    snd.rocket(a.x, a.z);
    this.rocket(a, A, false, A.length());
  }
  explode(x: number, y: number, z: number, k: number, mine: boolean) {
    const w = this.world,
      h = this.hero;
    this.fx.boom(x, y, z, k);
    snd.boom(x, z, k);
    const n = w.blocks.blast(x, Math.max(y, 0.6), z, 1.5 * k + (k > 1.4 ? 1 : k > 1 ? 0.4 : 0), 6.5 * k);
    if (n > 4) this.fx.dust(x, y, z, 10, 1.4, [0.27, 0.25, 0.22], 0.62, 4.6);
    const R = 6.4 * k;
    for (const s of this.env.all) {
      if (!s.alive || s.team === 'ua') {
        if (s.team === 'ua') s.p.flinch = Math.max(s.p.flinch, smooth(9, 2, Math.hypot(s.p.x - x, s.p.z - z)));
        continue;
      }
      const d = Math.hypot(s.p.x - x, s.p.j.C.y - y, s.p.z - z);
      if (d > R) continue;
      const open = w.space.clear(A.set(x, y + 0.35, z), s.p.j.C) || w.space.clear(A, s.p.j.H) || d < 1.6;
      const dm = 175 * (1 - d / R) * (open ? 1 : 0.34) * k;
      s.fear(x, z, R * 1.3);
      const il = 1 / (d || 1);
      if (s.hurt(dm, (s.p.x - x) * il, 0.5, (s.p.z - z) * il, 1, 'boom', 1, 6.5 * (1 - d / R) + 1.5) && mine)
        ui.mark(true, false);
    }
    for (const b of w.brk)
      if (b.on && Math.hypot(b.x - x, b.z - z) < 2.5 * k + b.r * 0.5 && y < 2.4) {
        b.on = false;
        b.hide();
        w.space.remove(b.box);
        this.env.nav.dirty = true;
        for (let i = 0; i < 16; i++) {
          const u = rnd(-0.5, 0.5) * b.w,
            q = (5.5 * k) / (1 + Math.hypot(b.x - x, b.z - z));
          this.fx.bit(
            b.x,
            rnd(0.1, b.h),
            b.z + u,
            (b.x - x) * q * 0.5 + rnd(-2, 2),
            rnd(1, 5),
            (b.z - z) * q * 0.5 + rnd(-2, 2),
            [0.02, rnd(0.2, 0.7), rnd(0.05, 0.13)],
            b.col,
            9,
          );
        }
        snd.wood(b.x, b.z);
      }
    for (const q of w.wins) if (q.on && Math.hypot(q.x - x, q.y - y, q.z - z) < 3.6 * k) this.breakWin(q);
    const d = Math.hypot(h.eye.x - x, h.eye.y - y, h.eye.z - z);
    h.kick(clamp(1.35 * k - d * 0.045, 0, 1.3));
    if (d < 9 * k) {
      const c = smooth(9 * k, 2, d);
      h.daze = Math.max(h.daze, c * 0.85);
      deafen(c);
    }
    if (d < 5.2 * k && w.space.clear(A.set(x, y + 0.4, z), h.eye))
      h.hurt(88 * (1 - d / (5.2 * k)) * (mine ? 0.8 : this.env.hard * 0.7), x, z);
    this.chk = 0.25;
  }
  roofs() {
    const w = this.world;
    for (const r of w.roofs) {
      if (r.fall >= 0 || w.blocks.share(r.house) < r.lim) continue;
      w.collapse(r);
      snd.crash(r.x, r.z);
      for (let i = 0; i < 5; i++)
        setTimeout(
          () => {
            if (this.state === 'play')
              this.fx.dust(r.x + rnd(-3, 3), 0.5, r.z + rnd(-3, 3), 7, 2.2, [0.28, 0.26, 0.24], 0.72, 6);
          },
          250 + i * 120,
        );
      this.hero.kick(clamp(0.9 - Math.hypot(this.hero.pos.x - r.x, this.hero.pos.z - r.z) * 0.02));
      for (const s of this.env.all)
        if (s.alive && s.team === 'ru' && Math.abs(s.p.x - r.x) < r.w / 2 && Math.abs(s.p.z - r.z) < r.d / 2)
          setTimeout(() => {
            if (s.alive) {
              s.hurt(999, 0, -1, 0, 1.4, 'boom', 1, 2);
              ui.mark(true, false);
            }
          }, 420);
      if (Math.abs(this.hero.pos.x - r.x) > r.w / 2 + 0.3 || Math.abs(this.hero.pos.z - r.z) > r.d / 2 + 0.3)
        setTimeout(() => {
          w.space.box(r.x, 0, r.z, r.w - 2, 1.2, r.d - 2, 'wood', { see: false });
          this.env.nav.dirty = true;
        }, 900);
    }
  }
  launchFlare(x: number, z: number) {
    this.fl.t = 0;
    this.fl.x = x;
    this.fl.z = z;
  }
  things(dt: number) {
    const S = this.world.space;
    for (let i = this.N.length - 1; i >= 0; i--) {
      const n = this.N[i];
      n.t -= dt;
      n.vy -= 11.5 * dt;
      const l = Math.hypot(n.vx, n.vy, n.vz);
      if (l > 0.05) {
        const st = l * dt,
          h = S.ray(n.x, n.y, n.z, n.vx / l, n.vy / l, n.vz / l, st + 0.05);
        if (h.t < st + 0.045) {
          const k = n.vx * h.nx + n.vy * h.ny + n.vz * h.nz;
          if (k < 0) {
            n.vx = (n.vx - 1.42 * k * h.nx) * 0.62;
            n.vy = (n.vy - 1.42 * k * h.ny) * 0.62;
            n.vz = (n.vz - 1.42 * k * h.nz) * 0.62;
            if (-k > 1.4) snd.bounce(n.x, n.z);
          }
        } else {
          n.x += n.vx * dt;
          n.y += n.vy * dt;
          n.z += n.vz * dt;
        }
        if (n.y < 0.04) {
          n.y = 0.04;
          n.vy = Math.abs(n.vy) * 0.2;
          n.vx *= 0.86;
          n.vz *= 0.86;
        }
      }
      n.m.position.set(n.x, n.y, n.z);
      n.m.rotation.x += l * dt * 2;
      n.m.rotation.z += l * dt * 1.4;
      if (n.t <= 0) {
        n.m.visible = false;
        this.N.splice(i, 1);
        this.explode(n.x, n.y + 0.1, n.z, 1, n.mine);
      }
    }
    for (let i = this.Rk.length - 1; i >= 0; i--) {
      const r = this.Rk[i],
        v = 64;
      r.t += v * dt;
      let end = false;
      const h = S.ray(r.p.x, r.p.y, r.p.z, r.d.x, r.d.y, r.d.z, v * dt + 0.1);
      let st = v * dt;
      if (h.t < st) {
        st = h.t;
        end = true;
      }
      for (const s of this.env.all)
        if (r.mine && s.alive && s.team === 'ru' && s.p.hit(r.p.x, r.p.y, r.p.z, r.d.x, r.d.y, r.d.z, st)) end = true;
      r.p.addScaledVector(r.d, st);
      r.m.position.copy(r.p);
      r.m.lookAt(A.copy(r.p).sub(r.d));
      for (let k = 0; k < 3; k++)
        this.fx.smoke.add({
          x: r.p.x - r.d.x * rnd(0, 1.2),
          y: r.p.y - r.d.y * rnd(0, 1.2),
          z: r.p.z - r.d.z * rnd(0, 1.2),
          vx: rnd(-0.3, 0.3),
          vy: rnd(-0.1, 0.4),
          vz: rnd(-0.3, 0.3),
          s: 0.22,
          gs: 0.8,
          c: [0.3, 0.29, 0.28],
          a: 0.4,
          l: rnd(0.8, 1.8),
          dr: 2,
        });
      this.fx.hot.add({ x: r.p.x, y: r.p.y, z: r.p.z, s: 0.7, c: [4, 2, 0.8], l: 0.04, fi: 0.01 });
      if (r.mine === false && r.t >= r.max - 0.2) end = true;
      if (end || r.t > r.max) {
        r.m.visible = false;
        this.Rk.splice(i, 1);
        if (end) this.explode(r.p.x - r.d.x * 0.15, r.p.y, r.p.z - r.d.z * 0.15, r.mine ? 1.45 : 1.3, r.mine);
      }
    }
    const f = this.fl,
      L = this.world.flare;
    if (f.t >= 0) {
      f.t += dt;
      const u = f.t - 1.6;
      if (u > 0) {
        const k = smooth(0, 0.5, u) * (1 - smooth(10.5, 13, u)),
          fk = 0.9 + Math.sin(this.t * 31) * 0.06 + Math.sin(this.t * 17.3) * 0.05,
          y = 52 - u * 2.5,
          x = f.x + Math.sin(u * 0.7) * 3 - u * 0.9,
          z = f.z + Math.cos(u * 0.53) * 2;
        L.intensity = 3.4 * k * fk;
        L.position.set(x, y, z);
        L.target.position.set(x * 0.2, 0, z + 18);
        L.target.updateMatrixWorld();
        L.shadow.needsUpdate = (this.frames & 1) === 0;
        f.spr.visible = true;
        f.spr.position.set(x, y, z);
        f.spr.scale.setScalar(7 * k * fk + 0.01);
        if (Math.random() < dt * 9)
          this.fx.smoke.add({ x, y: y + 0.6, z, vx: 0.4, vy: 0.6, s: 0.8, gs: 0.7, c: [0.5, 0.46, 0.4], a: 0.2, l: 4 });
        if (u > 13) {
          f.t = -1;
          L.intensity = 0;
          f.spr.visible = false;
        }
      } else {
        const y = (f.t / 1.6) * 52;
        this.fx.hot.add({ x: f.x, y, z: f.z, s: 0.5, c: [5, 3.4, 1.6], l: 0.3, fi: 0.01 });
      }
    }
    this.gunT -= dt;
    if (this.gunT <= 0) {
      this.gunT = rnd(5, 15);
      const a = rnd(-1.4, 1.4) + PI;
      this.world.flashDir.value.set(Math.sin(a), 0.03, Math.cos(a)).normalize();
      this.world.flash.value = rnd(0.5, 1.3) * (1 - this.world.dawn.value * 0.7);
      setTimeout(() => snd.thunder(a), rnd(900, 2600));
    }
    if (Math.random() < dt * 5) {
      const d = Math.hypot(this.hero.pos.x - 14, this.hero.pos.z + 25);
      if (d < 26) snd.crackle(0.16 / (1 + d * 0.12));
    }
  }
  marks() {
    const c = this.cam,
      W = innerWidth,
      H = innerHeight,
      pr = (p: THREE.Vector3) => {
        A.copy(p).project(c);
        B.copy(p).applyMatrix4(c.matrixWorldInverse);
        return { x: (A.x * 0.5 + 0.5) * W, y: (-A.y * 0.5 + 0.5) * H, f: B.z < 0 };
      },
      m = this.mis,
      put = (id: string, p: THREE.Vector3 | null) => {
        if (!p || this.cine) {
          ui.mk(id, 0, 0, false);
          return;
        }
        const s = pr(p),
          d = Math.round(p.distanceTo(this.hero.eye));
        let { x, y } = s,
          e = false;
        if (!s.f) {
          x = W - x;
          y = H;
        }
        const px = Math.min(70, W * 0.1);
        if (x < px || x > W - px || y < 90 || y > H - 130 || !s.f) {
          e = true;
          x = clamp(x, px, W - px);
          y = clamp(y, 90, H - 130);
        }
        ui.mk(id, x, y, d > 2, d + ' м', e);
      };
    put('goal', m.goal);
    put('tube', m.pick.on ? V(m.pick.x, 0.8, m.pick.z) : null);
    for (const s of [m.bee, m.ruta, m.stud]) {
      const p = A.copy(s.p.j.H);
      p.y += 0.42;
      const q = V(p.x, p.y, p.z),
        d = q.distanceTo(this.hero.eye),
        o = pr(q),
        on = !this.cine && !s.p.hidden && o.f && d < 26 && d > 1.2 && this.gun.ads < 0.4 && o.y < H - 150 && o.y > 80;
      ui.mk('n-' + s.p.head, o.x, o.y, on, s.name);
    }
  }
  dead() {
    this.state = 'dead';
    snd.hurt();
    mix({ tense: 0 });
    deafen(1);
    this.mis.tries++;
    this.gun.root.visible = false;
    setTimeout(() => {
      if (this.state !== 'dead') return;
      document.exitPointerLock?.();
      $('deadt').textContent = this.mis.cp ? 'Почнеш з останнього рубежу.' : 'Почнеш від «Ластівки».';
      ui.hud(false);
      ui.show('dead', 'retry');
    }, 1500);
  }
  finish() {
    this.state = 'end';
    document.exitPointerLock?.();
    const h = this.hero,
      m = Math.round(this.mt - this.mis.t0),
      b = this.world.blocks;
    $('e1').textContent = `${(m / 60) | 0}:${String(m % 60).padStart(2, '0')}`;
    $('e2').textContent = h.shots ? Math.round((h.hits / h.shots) * 100) + '%' : '0%';
    let g = 0;
    for (const w of b.walls) g += w.gone;
    $('e3').textContent = String(g);
    $('e4').textContent = String(this.mis.tries);
    ui.show('end', 'again');
  }
  lock() {
    const s = $('stage');
    try {
      const p = (s as any).requestPointerLock?.();
      p?.catch?.(() => {
        this.noLock();
      });
      if (!(s as any).requestPointerLock) this.noLock();
    } catch {
      this.noLock();
    }
  }
  noLock() {
    if (document.pointerLockElement) return;
    this.free = true;
    if (this.state === 'play') ui.hint('Мишу не вдалося захопити. Веди її до краю екрана, щоб повернутися', 7);
  }
  play(cp = 0) {
    wake();
    setVol(opt.vol);
    pauseAudio(false);
    mix({ wind: 0.16 });
    music(false);
    this.state = 'play';
    this.cine = null;
    ui.show(null);
    ui.hud(true);
    this.gun.root.visible = true;
    this.world.van.position.set(1.2, 0, 8.5);
    this.world.van.rotation.set(0, -PI / 2 + 0.06, 0);
    if (!cp) {
      this.fadeV = 1;
      Object.assign(this.hero, { shots: 0, hits: 0, ammo: 150, nades: 3, tubes: 0 });
      this.mis.tries = 0;
      this.mis.spoke.clear();
    }
    this.env.hard = [0.45, 0.66, 0.92][opt.diff];
    this.fade = 0;
    this.mis.start(cp);
    this.lock();
  }
  pause() {
    if (this.state !== 'play') return;
    this.state = 'pause';
    pauseAudio(true);
    keys.clear();
    mouse.l = mouse.r = false;
    ui.show('pause', 'resume');
    ui.hud(false);
    document.exitPointerLock?.();
  }
  resume() {
    if (this.state !== 'pause') return;
    pauseAudio(false);
    this.state = 'play';
    ui.show(null);
    ui.hud(!this.cine);
    this.lock();
  }
  logic(dt: number) {
    // без картинки: так само ганяє й перевірка
    this.dt = dt;
    this.mt += dt;
    this.hero.update(dt, this.state === 'play' && !this.cine);
    if (this.free && this.state === 'play') {
      const W = innerWidth,
        e = W * 0.09,
        x = this.ld.x;
      if (x < e) this.hero.yaw += (1 - x / e) * 2.6 * dt;
      else if (x > W - e) this.hero.yaw -= (1 - (W - x) / e) * 2.6 * dt;
    }
    this.env.nav.tick(dt);
    for (const s of this.env.all) s.update(dt);
    this.mis.stud.p.lie(-8.5, 0.52, -101.5, PI / 2, this.mt);
    this.things(dt);
    this.world.blocks.update(dt);
    if (this.chk > 0 && (this.chk -= dt) <= 0) this.roofs();
    this.mis.update(dt);
    tapped.clear();
    mouse.dx = mouse.dy = 0;
    mouse.lc = false;
    mouse.wheel = 0;
  }
  frame(dt: number) {
    this.frames++;
    this.resize();
    this.t += dt;
    const h = this.hero,
      w = this.world,
      u = this.post.u;
    if (this.state === 'play' || this.state === 'dead' || this.state === 'end') this.logic(dt);
    else if (this.state === 'title') {
      const t = this.t * 0.05;
      this.cam.position.set(Math.sin(t) * 0.5 - 0.3, 1.5 + Math.sin(t * 1.7) * 0.06, -2.2 - Math.sin(t * 0.8) * 0.7);
      this.cam.rotation.set(0.045, -0.16 + Math.sin(t * 0.9) * 0.035, 0, 'YXZ');
      this.cam.fov = 56;
      this.cam.updateProjectionMatrix();
      for (const s of [this.mis.bee, this.mis.ruta]) s.update(dt);
      this.mis.stud.p.lie(-8.5, 0.52, -101.5, PI / 2, this.t);
      this.things(dt);
    }
    if (this.cine) this.cine(this.cam, dt);
    this.cam.updateMatrixWorld();
    if (this.state !== 'pause') {
      w.update(dt, this.t, this.cam.position);
      this.fx.dawn = w.dawn.value;
      this.fx.update(dt, this.t, this.cam.position);
    }
    this.ua.flush();
    this.ru.flush();
    ear.x = this.cam.position.x;
    ear.z = this.cam.position.z;
    ear.yaw = Math.atan2(-this.cam.matrixWorld.elements[8] * -1, this.cam.matrixWorld.elements[10]);
    musicTick();
    // Відбите світло неба перераховується, коли помітно посвітлішало
    if (Math.abs(w.dawn.value - this.baked) > 0.07) this.bake();
    this.scene.environmentIntensity = lerp(0.9, 1, smooth(0, 0.6, w.dawn.value));
    this.fadeV = damp(this.fadeV, this.fade, this.fade ? 14 : 1.5, dt);
    u.uT.value = this.t;
    u.uFade.value = this.fadeV;
    u.uHurt.value = this.state === 'dead' ? Math.min(1, u.uHurt.value + dt) : h.hurtV;
    u.uDaze.value = clamp(h.daze);
    u.uAim.value = this.gun.ads * (this.cine ? 0 : 1);
    u.uDawn.value = w.dawn.value;
    u.uExp.value = lerp(2.05, 1.12, smooth(0.1, 0.9, w.dawn.value));
    u.uBar.value = damp(u.uBar.value, this.cine ? 1 : 0, 3, dt);
    if (this.state === 'play') {
      ui.tick(dt);
      ui.ammo(h.mag, h.ammo, h.nades, h.tubes, this.gun.which, this.gun.rel >= 0);
      const g = this.gun,
        on = g.ads < 0.35 && g.sprint < 0.5 && !this.cine && g.rel < 0;
      let hot = false;
      if (on && (this.frames & 3) === 0) {
        const d = h.dir.clone(),
          r = w.space.ray(h.eye.x, h.eye.y, h.eye.z, d.x, d.y, d.z, 90);
        for (const s of this.env.all)
          if (s.alive && s.team === 'ru' && s.p.hit(h.eye.x, h.eye.y, h.eye.z, d.x, d.y, d.z, r.t)) hot = true;
        this.slow = hot ? 1 : 0;
      }
      ui.cross(5 + Math.hypot(h.vel.x, h.vel.z) * 2.1 + h.heat * 9 + (h.air ? 14 : 0) - h.crouch * 2, on, !!this.slow);
      ui.dirs(h.dirs, h.yaw);
      ui.dawn(w.dawn.value);
      ui.pulse(dt, h.beat, h.bpm, h.hp);
      this.marks();
      if (this.mis.prog < 0) ui.prog(null);
    } else if (this.state === 'end' || this.cine) ui.tick(dt);
    this.r.info.reset();
    this.post.render(dt);
  }
}
const start = () => {
  try {
    return new Game();
  } catch (e) {
    // Немає WebGL: кажемо про це словами, а не порожнім екраном
    $('load').hidden = true;
    $('nogl').hidden = false;
    $('play').hidden = true;
    document.documentElement.classList.add('ready');
    throw e;
  }
};
const G = start();
(window as any).__t = import.meta.env.MODE === 'test' ? { G, ui, keys, tapped, mouse, opt, THREE } : undefined;
// ── Запуск і меню
const DIFF = [
  ['Історія', 'прощає помилки'],
  ['Бій', 'так задумано'],
  ['Без пощади', 'одна черга, і все'],
];
const PIC = [
  ['low', 'Легка', 'для слабших комп’ютерів'],
  ['auto', 'Авто', 'гра сама тримає плавність'],
  ['full', 'Повна', 'найвища чіткість'],
];
const syncP = () =>
  document.querySelectorAll<HTMLElement>('.pic').forEach((d) => {
    d.innerHTML = `<span>Картинка</span><div role="group" aria-label="Картинка">${PIC.map((x) => `<button data-q="${x[0]}" aria-pressed="${opt.q === x[0]}">${x[1]}</button>`).join('')}</div><small>${PIC.find((x) => x[0] === opt.q)![2]}</small>`;
  });
const syncD = () =>
  document.querySelectorAll<HTMLElement>('.diff:not(.pic)').forEach((d) => {
    d.innerHTML = `<span>Складність</span><div role="group" aria-label="Складність">${DIFF.map((x, i) => `<button data-d="${i}" aria-pressed="${opt.diff === i}">${x[0]}</button>`).join('')}</div><small>${DIFF[opt.diff][1]}</small>`;
  });
document.addEventListener('click', (e) => {
  const p = (e.target as HTMLElement).closest<HTMLElement>('[data-q]');
  if (p) {
    opt.q = p.dataset.q!;
    G.picture();
    keep();
    syncP();
    wake();
    snd.ui();
  }
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-d]');
  if (b) {
    opt.diff = +b.dataset.d!;
    G.env && (G.env.hard = [0.45, 0.66, 0.92][opt.diff]);
    keep();
    syncD();
    wake();
    snd.ui();
  }
});
if (!PIC.some((x) => x[0] === opt.q)) opt.q = 'auto';
syncP();
syncD();
$('play').onclick = () => {
  if (G.state !== 'title') return;
  wake();
  snd.ui();
  ui.card('Одна вулиця', 'Вигадане село. Вигадані люди. Ніч справжня.');
  G.fadeV = 1;
  G.fade = 1;
  setTimeout(() => G.play(0), 2600);
  G.lock();
};
$('resume').onclick = () => G.resume();
$('retry').onclick = () => {
  snd.ui();
  G.play(G.mis.cp);
};
$('restart').onclick = () => location.reload();
$('again').onclick = () => location.reload();
const sl = (id: string, k: 'sens' | 'vol', f: (v: number) => void) => {
  const e = $<HTMLInputElement>(id);
  e.value = String(opt[k]);
  e.oninput = () => {
    opt[k] = +e.value;
    f(+e.value);
    keep();
  };
};
sl('sens', 'sens', () => {});
sl('vol', 'vol', (v) => setVol(v));
addEventListener('keydown', (e) => {
  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (G.state === 'play') G.pause();
    else if (G.state === 'pause') G.resume();
    return;
  }
  if (G.state === 'play') {
    if (
      [
        'Space',
        'Tab',
        'ControlLeft',
        'KeyC',
        'KeyG',
        'Digit1',
        'Digit2',
        'KeyR',
        'KeyE',
        'KeyW',
        'KeyS',
        'KeyA',
        'KeyD',
      ].includes(e.code) &&
      !e.metaKey
    )
      e.preventDefault();
    if (!e.repeat) tapped.add(e.code);
    keys.add(e.code);
  }
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => {
  keys.clear();
  if (G.state === 'play') G.pause();
});
addEventListener('mousemove', (e) => {
  G.ld.x = e.clientX;
  G.ld.y = e.clientY;
  if (G.state === 'play' && (document.pointerLockElement || G.free)) {
    const m = 260;
    mouse.dx += clamp(e.movementX, -m, m);
    mouse.dy += clamp(e.movementY, -m, m);
  }
});
addEventListener('mousedown', (e) => {
  if (G.state !== 'play') return;
  if (!document.pointerLockElement) {
    G.lock();
    if (!G.free) return;
  }
  if (e.button === 0) {
    mouse.l = true;
    mouse.lc = true;
  }
  if (e.button === 2) mouse.r = true;
});
addEventListener('mouseup', (e) => {
  if (e.button === 0) mouse.l = false;
  if (e.button === 2) mouse.r = false;
});
addEventListener('contextmenu', (e) => {
  if (G.state === 'play') e.preventDefault();
});
addEventListener(
  'wheel',
  (e) => {
    if (G.state === 'play') mouse.wheel = Math.sign(e.deltaY);
  },
  { passive: true },
);
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement) G.free = false;
  else if (G.state === 'play' && !G.free && !G.cine) G.pause();
});
let gen: Generator<number>;
const bar = (v: number) => $('load').style.setProperty('--v', String(v)),
  step = () => {
    const t = performance.now();
    try {
      do {
        const n = gen.next();
        if (n.done) {
          ready();
          return;
        }
        bar(0.8 + (n.value as number) * 0.2);
      } while (performance.now() - t < 24);
    } catch (e) {
      console.error(e);
      $('load').hidden = true;
      $('nogl').hidden = false;
      $('play').hidden = true;
      return;
    }
    requestAnimationFrame(step);
  };
function ready() {
  G.state = 'title';
  $('load').hidden = true;
  $('play').removeAttribute('aria-disabled');
  G.fade = 0;
  document.documentElement.classList.add('ready');
  let last = performance.now(),
    n = 0,
    acc = 0;
  if ((window as any).__manual) return;
  const loop = (t: number) => {
    requestAnimationFrame(loop);
    const d = (t - last) / 1000;
    last = t;
    G.frame(Math.min(0.05, Math.max(0.001, d)));
    n++;
    acc += d;
    if (acc > 1.6) {
      const f = n / acc;
      n = 0;
      acc = 0;
      if (opt.q === 'auto' && f < 46 && !document.hidden && G.t > 4) {
        if (G.q < 0.8 && G.post.ao.enabled) G.post.shade(false);
        else if (G.q > 0.5) G.q = Math.max(0.5, G.q * 0.86);
      }
    }
  };
  requestAnimationFrame(loop);
}
if (matchMedia('(hover:none) and (pointer:coarse)').matches) document.documentElement.classList.add('touch');
const fonts = Promise.race([
  Promise.all([document.fonts.load('700 54px Caveat', 'Ластівка'), document.fonts.load('700 90px Geo', 'ПРОДУКТИ')]),
  new Promise((r) => setTimeout(r, 2500)),
]).catch(() => {});
Promise.all([load((v) => bar(v * 0.8)), fonts])
  .then(() => {
    gen = G.boot();
    requestAnimationFrame(step);
  })
  .catch((e) => {
    console.error(e);
    $('load').hidden = true;
    $('nonet').hidden = false;
    $('play').hidden = true;
  });
void TAU;
