import * as THREE from 'three';
import { kit } from './models';
import { Space } from './space';
import { clamp, damp, dampAng, lerp, PI, rnd, smooth, TAU } from './util';
/** Люди: суглоби, хода, зброя в руках і падіння. Жодної записаної анімації, усе рахується на ходу. */
const V3 = THREE.Vector3,
  v = () => new V3(),
  UP = new V3(0, 1, 0),
  X = v(),
  Y = v(),
  Z = v(),
  A = v(),
  B = v(),
  C = v(),
  D = v(),
  E = v(),
  M = new THREE.Matrix4(),
  col = new THREE.Color();
const PARTS: [string, number][] = [
  ['pelvis', 1],
  ['torso', 1],
  ['pack', 1],
  ['arm', 2],
  ['fore', 2],
  ['thigh', 2],
  ['shin', 2],
  ['foot', 2],
  ['rifle', 1],
];
export class Rig {
  m: Record<string, THREE.InstancedMesh> = {};
  free: number[] = [];
  heads: string[];
  constructor(
    scene: THREE.Scene,
    side: 'ua' | 'ru',
    tex: any,
    public cap: number,
  ) {
    const k = kit(side),
      mat = new THREE.MeshStandardMaterial({
        map: tex.map,
        normalMap: tex.normalMap,
        roughnessMap: tex.roughnessMap,
        vertexColors: true,
        roughness: 1,
      }),
      z = new THREE.Matrix4().makeScale(0, 0, 0);
    this.heads = Object.keys(k.heads);
    const mk = (n: string, g: THREE.BufferGeometry, c: number) => {
      const i = new THREE.InstancedMesh(g, mat, c);
      i.frustumCulled = false;
      i.castShadow = i.receiveShadow = true;
      for (let q = 0; q < c; q++) {
        i.setMatrixAt(q, z);
        i.setColorAt(q, col.setRGB(1, 1, 1));
      }
      scene.add(i);
      this.m[n] = i;
    };
    for (const [n, c] of PARTS) mk(n, k.parts[n], c * cap);
    for (const h of this.heads) mk('h-' + h, k.heads[h], cap);
    for (let i = cap - 1; i >= 0; i--) this.free.push(i);
  }
  /** Порожні місця в комплекті не малюються взагалі. */
  flush() {
    let top = 0;
    for (let i = 0; i < this.cap; i++) if (!this.free.includes(i)) top = i + 1;
    for (const k in this.m) {
      const m = this.m[k],
        c = PARTS.find((p) => p[0] === k)?.[1] || 1;
      m.count = top * c;
      m.instanceMatrix.needsUpdate = true;
    }
  }
}
const J = ['P', 'C', 'H', 'SL', 'SR', 'EL', 'ER', 'HL', 'HR', 'TL', 'TR', 'KL', 'KR', 'AL', 'AR'] as const;
type Jn = (typeof J)[number];
const LINK: [Jn, Jn][] = [
  ['P', 'C'],
  ['C', 'H'],
  ['C', 'SL'],
  ['C', 'SR'],
  ['SL', 'SR'],
  ['P', 'SL'],
  ['P', 'SR'],
  ['SL', 'H'],
  ['SR', 'H'],
  ['SL', 'EL'],
  ['EL', 'HL'],
  ['SR', 'ER'],
  ['ER', 'HR'],
  ['P', 'TL'],
  ['P', 'TR'],
  ['TL', 'TR'],
  ['C', 'TL'],
  ['C', 'TR'],
  ['TL', 'KL'],
  ['KL', 'AL'],
  ['TR', 'KR'],
  ['KR', 'AR'],
  ['SL', 'TL'],
  ['SR', 'TR'],
];
const APART: [Jn, Jn, number][] = [
  ['KL', 'KR', 0.17],
  ['AL', 'AR', 0.16],
  ['HL', 'P', 0.2],
  ['HR', 'P', 0.2],
  ['H', 'P', 0.6],
  ['KL', 'C', 0.5],
  ['KR', 'C', 0.5],
  ['AL', 'TL', 0.4],
  ['AR', 'TR', 0.4],
  ['HL', 'SL', 0.24],
  ['HR', 'SR', 0.24],
  ['EL', 'P', 0.2],
  ['ER', 'P', 0.2],
];
const RAD: Record<Jn, number> = {
  P: 0.13,
  C: 0.13,
  H: 0.12,
  SL: 0.1,
  SR: 0.1,
  EL: 0.05,
  ER: 0.05,
  HL: 0.045,
  HR: 0.045,
  TL: 0.11,
  TR: 0.11,
  KL: 0.07,
  KR: 0.07,
  AL: 0.07,
  AR: 0.07,
};
const ik = (
  a: THREE.Vector3,
  t: THREE.Vector3,
  l1: number,
  l2: number,
  pole: THREE.Vector3,
  mid: THREE.Vector3,
  end: THREE.Vector3,
) => {
  D.subVectors(t, a);
  let d = D.length();
  const m = (l1 + l2) * 0.998;
  if (d < 1e-4) {
    D.set(0, -1, 0);
    d = 0.01;
  }
  D.multiplyScalar(1 / d);
  d = clamp(d, Math.abs(l1 - l2) + 0.02, m);
  end.copy(a).addScaledVector(D, d);
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d),
    h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  E.copy(pole).addScaledVector(D, -pole.dot(D)).normalize();
  mid.copy(a).addScaledVector(D, x).addScaledVector(E, h);
};

export class Person {
  x = 0;
  y = 0;
  z = 0;
  yaw = 0;
  vx = 0;
  vz = 0;
  crouch = 0;
  crouchT = 0;
  aimYaw = 0;
  aimPitch = 0;
  aim = 0;
  aimT = 0;
  ph = rnd();
  w = 0;
  reload = 0;
  kick = 0;
  flinch = 0;
  dead = false;
  rt = 0;
  still = false;
  mode: 'stand' | 'lie' | 'sit' = 'stand';
  reach: THREE.Vector3 | null = null;
  look: THREE.Vector3 | null = null;
  armed = true;
  hidden = false;
  j = {} as Record<Jn, THREE.Vector3>;
  private o = {} as Record<Jn, THREE.Vector3>;
  private len: number[] = [];
  gun = { p: v(), d: new V3(0, 0, -1), u: new V3(0, 1, 0) };
  private g2 = { p: v(), q: v(), op: v(), oq: v() };
  slot: number;
  f = v();
  r = v();
  ft = v();
  rt2 = v();
  sp = v();
  fl = [v(), v()];
  step = -1;
  onStep: (() => void) | null = null;
  acc = 0;
  constructor(
    public rig: Rig,
    public head: string,
    public s = 1,
    tint = 1,
  ) {
    this.slot = rig.free.pop()!;
    for (const k of J) {
      this.j[k] = v();
      this.o[k] = v();
    }
    for (const [n, c] of PARTS)
      for (let i = 0; i < c; i++) rig.m[n].setColorAt(this.slot * c + i, col.setRGB(tint, tint, tint * 0.98));
  }
  free() {
    M.makeScale(0, 0, 0);
    for (const [n, c] of PARTS) for (let i = 0; i < c; i++) this.rig.m[n].setMatrixAt(this.slot * c + i, M);
    this.rig.m['h-' + this.head].setMatrixAt(this.slot, M);
    this.rig.free.push(this.slot);
  }
  private put(n: string, i: number, a: THREE.Vector3, b: THREE.Vector3, fw: THREE.Vector3) {
    const c = PARTS.find((p) => p[0] === n)?.[1] || 1;
    Y.subVectors(a, b).normalize();
    Z.copy(fw).multiplyScalar(-1);
    Z.addScaledVector(Y, -Z.dot(Y));
    if (Z.lengthSq() < 1e-5) Z.set(0.01, 0, 1);
    Z.normalize();
    X.crossVectors(Y, Z);
    const s = this.hidden ? 0 : this.s;
    M.set(X.x * s, Y.x * s, Z.x * s, a.x, X.y * s, Y.y * s, Z.y * s, a.y, X.z * s, Y.z * s, Z.z * s, a.z, 0, 0, 0, 1);
    this.rig.m[n].setMatrixAt(this.slot * c + i, M);
  }
  /** Розкладає деталі тіла по суглобах. */
  private draw(hd: THREE.Vector3) {
    const j = this.j,
      ft = this.ft;
    this.put(
      'pelvis',
      0,
      A.copy(j.P).addScaledVector(this.sp, 0.03),
      B.copy(j.P).addScaledVector(this.sp, -0.2),
      this.f,
    );
    A.copy(j.P);
    B.copy(j.P).addScaledVector(this.sp, -1);
    this.put('torso', 0, A, B, ft);
    this.put('pack', 0, A, B, ft);
    C.copy(j.C).addScaledVector(this.sp, 0.05);
    E.subVectors(j.H, j.C).normalize();
    this.put('h-' + this.head, 0, C, B.copy(C).sub(E), hd);
    this.put('arm', 0, j.SL, j.EL, ft);
    this.put('arm', 1, j.SR, j.ER, ft);
    this.put('fore', 0, j.EL, j.HL, this.gun.d);
    this.put('fore', 1, j.ER, j.HR, this.gun.d);
    this.put('thigh', 0, j.TL, j.KL, this.f);
    this.put('thigh', 1, j.TR, j.KR, this.f);
    this.put('shin', 0, j.KL, j.AL, this.f);
    this.put('shin', 1, j.KR, j.AR, this.f);
    for (const i of [0, 1]) {
      const a = i ? j.AR : j.AL,
        d = this.fl[i];
      X.set(0, 1, 0).addScaledVector(d, -d.y).normalize();
      this.put('foot', i, a, B.copy(a).sub(X), d);
    }
    const G = this.gun;
    this.put('rifle', 0, G.p, B.copy(G.p).sub(G.u), G.d);
    if (!this.armed) {
      M.makeScale(0, 0, 0);
      this.rig.m.rifle.setMatrixAt(this.slot, M);
    }
  }
  pose(dt: number) {
    const j = this.j,
      s = this.s,
      sp = Math.hypot(this.vx, this.vz),
      run = smooth(2.2, 4.2, sp),
      w = (this.w = damp(this.w, smooth(0.12, 0.9, sp), 9, dt));
    this.crouch = damp(this.crouch, this.crouchT, 8, dt);
    this.aim = damp(this.aim, this.aimT * (1 - run * 0.9), 9, dt);
    this.kick = damp(this.kick, 0, 14, dt);
    this.flinch = damp(this.flinch, 0, 6, dt);
    const c = this.crouch,
      a = this.aim,
      t = (this.acc += dt);
    const L = lerp(1.25, 2.6, run) * s * (1 - c * 0.25);
    this.ph += (sp * dt) / L;
    const f = this.f.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)),
      r = this.r.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)),
      ty = this.aimYaw - 0.34 * a,
      ft = this.ft.set(-Math.sin(ty), 0, -Math.cos(ty)),
      rt = this.rt2.set(Math.cos(ty), 0, -Math.sin(ty));
    const bob = -Math.cos(this.ph * TAU * 2) * lerp(0.014, 0.04, run) * w,
      hp = (lerp(0.945, 0.56, c) - run * 0.045) * s + bob + Math.sin(t * 1.6) * 0.003;
    j.P.set(this.x, this.y + hp, this.z)
      .addScaledVector(r, Math.sin(this.ph * TAU) * 0.022 * w)
      .addScaledVector(f, -0.05 * c);
    const lean = 0.07 + 0.2 * c + run * 0.24 + a * 0.09 + this.flinch * 0.25;
    this.sp
      .copy(UP)
      .addScaledVector(ft, lean)
      .addScaledVector(rt, Math.sin(this.ph * TAU) * -0.02 * w + this.flinch * 0.12)
      .normalize();
    const S = this.sp;
    j.C.copy(j.P).addScaledVector(S, 0.5 * s);
    j.SL.copy(j.C)
      .addScaledVector(S, -0.065 * s)
      .addScaledVector(rt, -0.192 * s)
      .addScaledVector(ft, a * 0.03);
    j.SR.copy(j.C)
      .addScaledVector(S, -0.065 * s)
      .addScaledVector(rt, 0.192 * s);
    // Зброя
    const G = this.gun,
      ap = this.aimPitch,
      ca = Math.cos(ap),
      dx = -Math.sin(this.aimYaw) * ca,
      dy = Math.sin(ap),
      dz = -Math.cos(this.aimYaw) * ca,
      sw = Math.sin(this.ph * TAU) * 0.12 * w;
    A.copy(ft)
      .multiplyScalar(0.78)
      .addScaledVector(UP, -0.5 + run * 0.32 + sw * 0.4)
      .addScaledVector(rt, -0.42 - run * 0.3 + sw * 0.3)
      .normalize();
    const aa = a * (1 - smooth(0, 0.15, this.reload) * 0.45);
    G.d
      .set(dx, dy, dz)
      .lerp(A, 1 - aa)
      .normalize();
    X.crossVectors(G.d, UP).normalize();
    G.u.crossVectors(X, G.d).normalize();
    G.p
      .copy(j.SR)
      .addScaledVector(ft, 0.05 + 0.05 * (1 - a) - this.kick * 0.035)
      .addScaledVector(S, lerp(-0.14, 0.03, a))
      .addScaledVector(rt, lerp(-0.03, -0.07, a));
    const R = this.reload;
    B.copy(G.p)
      .addScaledVector(G.d, 0.25 * 1)
      .addScaledVector(G.u, -0.085);
    C.copy(rt).multiplyScalar(0.7).addScaledVector(UP, -0.75).addScaledVector(ft, -0.15);
    if (this.reach) {
      B.copy(this.reach).addScaledVector(rt, 0.07);
    }
    ik(j.SR, A.copy(B), 0.29 * s, 0.3 * s, X.copy(C), j.ER, j.HR);
    if (this.reach)
      B.copy(this.reach)
        .addScaledVector(rt, -0.08)
        .addScaledVector(UP, Math.sin(t * 3) * 0.02);
    else {
      B.copy(G.p).addScaledVector(G.d, 0.56).addScaledVector(G.u, -0.025);
      if (R > 0) {
        const q = Math.sin(clamp(R) * PI * 2) ** 2;
        B.lerp(
          A.copy(j.P).addScaledVector(ft, 0.2).addScaledVector(S, 0.22).addScaledVector(rt, -0.08),
          q * 0.9,
        ).addScaledVector(G.u, -0.12 * q);
      }
    }
    C.copy(rt).multiplyScalar(-0.55).addScaledVector(UP, -0.8);
    ik(j.SL, A.copy(B), 0.29 * s, 0.3 * s, X.copy(C), j.EL, j.HL);
    // Ноги
    const mx = sp > 0.05 ? this.vx / sp : f.x,
      mz = sp > 0.05 ? this.vz / sp : f.z,
      du = lerp(0.62, 0.4, run),
      SL = L * du;
    j.TL.copy(j.P)
      .addScaledVector(r, -0.095 * s)
      .addScaledVector(S, -0.05);
    j.TR.copy(j.P)
      .addScaledVector(r, 0.095 * s)
      .addScaledVector(S, -0.05);
    for (const i of [0, 1]) {
      const q = (((this.ph + i * 0.5) % 1) + 1) % 1;
      let o,
        lf = 0,
        tp = 0;
      if (q < du) {
        o = SL * (0.5 - q / du);
        tp = smooth(0.6, 1, q / du) * -0.5 * run;
        if (i !== this.step && q < 0.2 && w > 0.3) {
          this.step = i;
          this.onStep?.();
        }
      } else {
        const k = (q - du) / (1 - du);
        o = SL * (-0.5 + k * k * (3 - 2 * k));
        lf = Math.sin(k * PI) * lerp(0.09, 0.24, run);
        tp = lerp(-0.95, 0.28, k) * (0.5 + run * 0.5);
      }
      const sd = i ? 1 : -1,
        id = i ? -0.17 - c * 0.16 : 0.17 + c * 0.14;
      A.set(this.x, this.y + 0.085 * s + lf * w + (i ? c * 0.04 * (1 - w) : 0), this.z).addScaledVector(
        r,
        sd * lerp(0.125, 0.085, w),
      );
      A.x += lerp(f.x * id, mx * o, w);
      A.z += lerp(f.z * id, mz * o, w);
      C.copy(f).addScaledVector(r, sd * 0.16);
      const H = i ? j.TR : j.TL;
      ik(H, B.copy(A), 0.43 * s, 0.43 * s, X.copy(C), i ? j.KR : j.KL, i ? j.AR : j.AL);
      const yw = this.yaw - sd * 0.16,
        pt = tp * w - (i ? c * 0.7 * (1 - w) : 0);
      this.fl[i].set(-Math.sin(yw) * Math.cos(pt), Math.sin(pt), -Math.cos(yw) * Math.cos(pt));
    }
    j.H.copy(j.C)
      .addScaledVector(S, 0.06)
      .addScaledVector(UP, 0.12)
      .addScaledVector(ft, 0.015 + a * 0.03);
    if (this.look) {
      A.subVectors(this.look, j.H).normalize();
      const d = A.dot(ft);
      if (d < 0.25) A.lerp(ft, 0.6).normalize();
    } else A.set(dx, dy, dz);
    Z.copy(A);
    const hd = this.hd.lerp(Z, 1 - Math.exp(-dt * 7)).normalize();
    this.draw(C.copy(hd));
  }
  hd = new V3(0, 0, -1);
  /** Лежить горілиць: голова в бік −dir. */
  lie(x: number, y: number, z: number, yaw: number, t: number) {
    const j = this.j,
      f = this.f.set(0, 1, 0),
      d = A.set(Math.sin(yaw), 0, Math.cos(yaw)).clone(),
      r = B.set(Math.cos(yaw), 0, -Math.sin(yaw)).clone(),
      b = Math.sin(t * 2.1) * 0.006,
      P = (n: Jn, u: number, h: number, s: number) => j[n].set(x + d.x * u + r.x * s, y + h, z + d.z * u + r.z * s);
    P('P', 0, 0.13, 0);
    P('C', -0.5, 0.15 + b, 0);
    P('H', -0.66, 0.2, 0);
    P('SL', -0.44, 0.13, -0.2);
    P('SR', -0.44, 0.13, 0.2);
    P('EL', -0.2, 0.1, -0.32);
    P('ER', -0.22, 0.1, 0.33);
    P('HL', -0.02, 0.27 + b, -0.1);
    P('HR', 0.06, 0.08, 0.3);
    P('TL', 0.06, 0.12, -0.095);
    P('TR', 0.06, 0.12, 0.095);
    P('KL', 0.42, 0.3, -0.12);
    P('KR', 0.48, 0.12, 0.13);
    P('AL', 0.78, 0.08, -0.12);
    P('AR', 0.9, 0.09, 0.16);
    this.sp.copy(d).multiplyScalar(-1);
    this.ft.copy(f);
    this.gun.d.copy(d);
    this.fl[0].copy(d).multiplyScalar(0.3).addScaledVector(UP, 1).normalize();
    this.fl[1].copy(this.fl[0]);
    this.draw(
      C.set(d.x * 0.25, 1, d.z * 0.25)
        .addScaledVector(r, 0.25)
        .normalize(),
    );
  }
  die(ix: number, iy: number, iz: number, hy: number) {
    this.dead = true;
    this.rt = 0;
    const j = this.j;
    for (const k of J) {
      const p = j[k],
        q = this.o[k],
        n = Math.exp(-((p.y - hy) ** 2) * 9) * 0.9 + 0.15;
      q.copy(p);
      q.x -= this.vx * 0.016 + ix * n * 0.016;
      q.y -= iy * n * 0.016;
      q.z -= this.vz * 0.016 + iz * n * 0.016;
    }
    this.len = LINK.map(([a, b]) => j[a].distanceTo(j[b]));
    const g = this.g2;
    g.p.copy(this.gun.p);
    g.q.copy(g.p).addScaledVector(this.gun.d, 0.8);
    g.op.copy(g.p);
    g.oq.copy(g.q);
    g.op.x -= this.vx * 0.016 + rnd(-0.02, 0.02);
    g.oq.x -= this.vx * 0.016 + rnd(-0.03, 0.03);
    g.oq.y -= 0.02;
    g.op.z -= this.vz * 0.016;
    g.oq.z -= this.vz * 0.016;
  }
  fall(dt: number, space: Space) {
    if (this.still) return;
    this.rt += dt;
    if (this.rt > 5) {
      this.still = true;
      return;
    }
    const j = this.j,
      o = this.o;
    this.acc += Math.min(dt, 0.05);
    let n = 0;
    while (this.acc > 1 / 60 && n++ < 3) {
      this.acc -= 1 / 60;
      for (const k of J) {
        const p = j[k],
          q = o[k],
          g = p.y <= RAD[k] + this.y + 0.012 ? 0.72 : 0.992,
          vx = (p.x - q.x) * g,
          vy = (p.y - q.y) * 0.992,
          vz = (p.z - q.z) * g;
        q.copy(p);
        p.x += vx;
        p.y += vy - 9.8 / 3600;
        p.z += vz;
      }
      for (let i = 0; i < 7; i++) {
        LINK.forEach(([a, b], k) => {
          const p = j[a],
            q = j[b];
          A.subVectors(q, p);
          const d = A.length() || 1e-4;
          A.multiplyScalar(((d - this.len[k]) / d) * 0.5);
          p.add(A);
          q.sub(A);
        });
        for (const [a, b, m] of APART) {
          const p = j[a],
            q = j[b];
          A.subVectors(q, p);
          const d = A.length() || 1e-4;
          if (d < m) {
            A.multiplyScalar(((d - m) / d) * 0.5);
            p.add(A);
            q.sub(A);
          }
        }
        for (const k of J) {
          const p = j[k],
            y = this.y + RAD[k];
          if (p.y < y) p.y = y;
        }
      }
      if (this.rt < 2)
        for (const k of ['P', 'C', 'H', 'KL', 'KR'] as Jn[]) {
          const p = j[k];
          space.push(p, RAD[k] + 0.03, p.y - 0.1, p.y + 0.1);
        }
      const g = this.g2;
      for (const [p, q] of [
        [g.p, g.op],
        [g.q, g.oq],
      ]) {
        const k = p.y < 0.05 ? 0.6 : 0.995,
          vx = (p.x - q.x) * k,
          vy = p.y - q.y,
          vz = (p.z - q.z) * k;
        q.copy(p);
        p.x += vx;
        p.y = Math.max(0.035 + this.y, p.y + vy - 9.8 / 3600);
        p.z += vz;
      }
      A.subVectors(g.q, g.p);
      const d = A.length();
      A.multiplyScalar(((d - 0.8) / d) * 0.5);
      g.p.add(A);
      g.q.sub(A);
    }
    this.sp.subVectors(j.C, j.P).normalize();
    A.subVectors(j.SR, j.SL);
    this.ft.crossVectors(this.sp, A).normalize();
    A.subVectors(j.TR, j.TL);
    this.f.crossVectors(this.sp, A).normalize();
    this.gun.p.copy(this.g2.p);
    this.gun.d.subVectors(this.g2.q, this.g2.p).normalize();
    A.set(this.gun.d.z, 0.2, -this.gun.d.x);
    this.gun.u.copy(A).addScaledVector(this.gun.d, -A.dot(this.gun.d)).normalize();
    for (const i of [0, 1]) {
      A.subVectors(i ? j.AR : j.AL, i ? j.KR : j.KL).normalize();
      this.fl[i]
        .copy(this.f)
        .addScaledVector(A, -this.f.dot(A) + 0.5)
        .normalize();
    }
    this.draw(C.copy(this.ft).addScaledVector(this.sp, -0.1));
  }
  muzzle(o: THREE.Vector3) {
    return o.copy(this.gun.p).addScaledVector(this.gun.d, 0.95).addScaledVector(this.gun.u, 0.022);
  }
  /** Куди влучила куля: 2 голова, 1 тулуб, 0.6 ноги й руки; повертає відстань. */
  hit(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number): [number, number] | null {
    const j = this.j;
    let t = max,
      k = 0;
    const seg = (a: THREE.Vector3, b: THREE.Vector3, r: number, z: number) => {
      const ux = b.x - a.x,
        uy = b.y - a.y,
        uz = b.z - a.z,
        wx = ox - a.x,
        wy = oy - a.y,
        wz = oz - a.z,
        B = ux * dx + uy * dy + uz * dz,
        CC = ux * ux + uy * uy + uz * uz,
        D2 = dx * wx + dy * wy + dz * wz,
        E2 = ux * wx + uy * wy + uz * wz,
        den = CC - B * B;
      let s = den > 1e-6 ? (E2 - B * D2) / den : 0;
      s = clamp(s);
      const tt = B * s - D2;
      if (tt < 0 || tt > t) return;
      const px = wx + dx * tt - ux * s,
        py = wy + dy * tt - uy * s,
        pz = wz + dz * tt - uz * s;
      if (px * px + py * py + pz * pz < r * r) {
        t = Math.max(0, tt - r * 0.5);
        k = z;
      }
    };
    if (Math.hypot(this.x - ox, this.z - oz) > max + 1) return null;
    seg(j.P, j.C, 0.2, 1);
    seg(j.TL, j.KL, 0.1, 0.6);
    seg(j.KL, j.AL, 0.08, 0.6);
    seg(j.TR, j.KR, 0.1, 0.6);
    seg(j.KR, j.AR, 0.08, 0.6);
    seg(j.SR, j.ER, 0.07, 0.6);
    seg(j.SL, j.EL, 0.07, 0.6);
    seg(j.H, A.copy(j.H).addScaledVector(UP, 0.04), 0.135, 2);
    return k ? [t, k] : null;
  }
}
