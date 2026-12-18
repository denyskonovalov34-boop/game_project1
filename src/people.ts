import * as THREE from 'three';
import { A as AS, std } from './assets';
import { Space } from './space';
import { clamp, damp, lerp, PI, rnd, smooth, TAU } from './util';
/** Люди: справжні моделі на простому скелеті. Ходу, прицілювання й падіння гра рахує сама, тож рухи ніколи не повторюються. */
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
  M2 = new THREE.Matrix4();
const NB = 17; // таз, поперек, груди, шия, голова, по три кістки на руку й ногу
/** Хто на яку модель схожий. Імена ліворуч стоять у сценарії. */
const WHO: Record<string, string> = { bee: 'bee', rutha: 'ruta', student: 'student', a: 'a', b: 'b' };
interface Body {
  mesh: THREE.Mesh;
  inv: THREE.Matrix4[];
  j: Record<string, THREE.Vector3>;
}
/** Рамка кістки: вісь Y уздовж, X якомога ближче до підказки. */
const frame = (m: THREE.Matrix4, o: THREE.Vector3, y: THREE.Vector3, x: THREE.Vector3, sy = 1, s = 1) => {
  Y.copy(y).normalize();
  X.copy(x).addScaledVector(Y, -x.dot(Y));
  if (X.lengthSq() < 1e-6) X.set(Y.z, 0.001, -Y.x);
  X.normalize();
  Z.crossVectors(X, Y);
  return m.set(
    X.x * s, Y.x * sy * s, Z.x * s, o.x,
    X.y * s, Y.y * sy * s, Z.y * s, o.y,
    X.z * s, Y.z * sy * s, Z.z * s, o.z,
    0, 0, 0, 1,
  );
};
const GLSL = {
  pars: `attribute vec4 bI,bW;attribute float bS;uniform highp sampler2D uB;varying vec2 vTp;
  mat4 bn(float i){int x=int(i+.5)*3,y=int(bS+.5);vec4 a=texelFetch(uB,ivec2(x,y),0),b=texelFetch(uB,ivec2(x+1,y),0),c=texelFetch(uB,ivec2(x+2,y),0);return mat4(a.x,b.x,c.x,0.,a.y,b.y,c.y,0.,a.z,b.z,c.z,0.,a.w,b.w,c.w,1.);}
  mat4 bones(){return bn(bI.x)*bW.x+bn(bI.y)*bW.y+bn(bI.z)*bW.z+bn(bI.w)*bW.w;}`,
};
export class Rig {
  bodies: Record<string, Body> = {};
  free: number[] = [];
  data: Float32Array;
  tex: THREE.DataTexture;
  gun: THREE.InstancedMesh;
  who: string[] = [];
  constructor(
    scene: THREE.Scene,
    side: 'ua' | 'ru',
    gunMat: THREE.Material,
    public cap: number,
  ) {
    this.data = new Float32Array(NB * 3 * 4 * cap);
    this.tex = new THREE.DataTexture(this.data, NB * 3, cap, THREE.RGBAFormat, THREE.FloatType);
    const U = { uB: { value: this.tex } },
      skin = (s: any, lit: boolean) => {
        Object.assign(s.uniforms, U);
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + GLSL.pars);
        if (lit)
          s.vertexShader = s.vertexShader
            .replace('#include <beginnormal_vertex>', 'mat4 bM=bones();vec3 objectNormal=mat3(bM)*normal;')
            .replace(
              '#include <begin_vertex>',
              'vec3 transformed=(bM*vec4(position,1.)).xyz;vTp=vec2((1.43-position.y)*step(.2,abs(position.x)),step(4.5,bI.x)*step(bI.x,5.5)+step(7.5,bI.x)*step(bI.x,8.5));',
            );
        else s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed=(bones()*vec4(position,1.)).xyz;vTp=vec2(0.);');
      };
    for (const n of side === 'ua' ? ['bee', 'ruta', 'student'] : ['a', 'b']) {
      const src = AS.people[n],
        g = new THREE.InstancedBufferGeometry();
      for (const k in src.geo.attributes) g.setAttribute(k, src.geo.attributes[k]);
      g.setIndex(src.geo.index);
      g.setAttribute('bS', new THREE.InstancedBufferAttribute(new Float32Array(cap), 1));
      g.instanceCount = 0;
      const m = std(AS.skin['p-' + n]);
      m.onBeforeCompile = (s) => {
        skin(s, true);
        // Ізострічка на рукавах: у наших жовта, у чужих біла
        s.fragmentShader = s.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying vec2 vTp;')
          .replace(
            '#include <map_fragment>',
            `#include <map_fragment>\nfloat tp=smoothstep(.098,.1,vTp.x)*smoothstep(.132,.13,vTp.x)*smoothstep(.7,.95,vTp.y);diffuseColor.rgb=mix(diffuseColor.rgb,${side === 'ua' ? 'vec3(.50,.36,.03)' : 'vec3(.42,.41,.38)'}*(.45+dot(diffuseColor.rgb,vec3(2.2))),tp*.85);`,
          );
      };
      m.customProgramCacheKey = () => 'body-' + side;
      const mesh = new THREE.Mesh(g, m),
        dm = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
      dm.onBeforeCompile = (s) => skin(s, false);
      mesh.customDepthMaterial = dm;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      scene.add(mesh);
      const j: Record<string, THREE.Vector3> = {};
      for (const k in src.j) j[k] = new V3(...src.j[k]);
      j.P = new V3(0, j.TL.y + 0.05, (j.TL.z + j.TR.z) / 2);
      j.C = new V3(0, j.SL.y + 0.065, (j.SL.z + j.SR.z) / 2);
      j.H = new V3(0, j.C.y + 0.18, j.C.z - 0.03);
      const inv = Array.from({ length: NB }, () => new THREE.Matrix4()),
        R = new V3(1, 0, 0),
        hinge = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) =>
          new V3().crossVectors(new V3().subVectors(b, a), new V3().subVectors(c, b)).normalize(),
        d = (a: THREE.Vector3, b: THREE.Vector3) => new V3().subVectors(a, b);
      frame(inv[0], j.P, UP, R);
      frame(inv[1], new V3().lerpVectors(j.P, j.C, 0.5), UP, R);
      frame(inv[2], j.C, UP, R);
      frame(inv[3], new V3().copy(j.C).addScaledVector(UP, 0.03), UP, R);
      frame(inv[4], j.H, UP, R);
      for (const [i, s] of [
        [5, 'L'],
        [8, 'R'],
      ] as [number, string][]) {
        const S = j['S' + s],
          L = j['E' + s],
          H = j['H' + s],
          n = hinge(S, L, H),
          f = d(j['F' + s], H).normalize(),
          p = new V3().crossVectors(new V3(0, 0, -1), f).multiplyScalar(s === 'L' ? -1 : 1);
        frame(inv[i], S, d(S, L), n);
        frame(inv[i + 1], L, d(L, H), n);
        // Долоня: X упоперек пальців, тож рамку задаємо через нормаль долоні
        frame(inv[i + 2], H, f.clone().negate(), new V3().crossVectors(f.clone().negate(), p));
      }
      for (const [i, s] of [
        [11, 'L'],
        [14, 'R'],
      ] as [number, string][]) {
        frame(inv[i], j['T' + s], d(j['T' + s], j['K' + s]), R);
        frame(inv[i + 1], j['K' + s], d(j['K' + s], j['A' + s]), R);
        frame(inv[i + 2], j['A' + s], UP, R);
      }
      inv.forEach((m) => m.invert());
      this.bodies[n] = { mesh, inv, j };
    }
    this.gun = new THREE.InstancedMesh(AS.forge['gun-far'].geo, gunMat, cap);
    this.gun.frustumCulled = false;
    this.gun.castShadow = this.gun.receiveShadow = true;
    this.gun.count = 0;
    scene.add(this.gun);
    for (let i = cap - 1; i >= 0; i--) this.free.push(i);
  }
  /** Кого зараз малювати: вільні місця й сховані не витрачають нічого. */
  flush() {
    for (const n in this.bodies) {
      const g = this.bodies[n].mesh.geometry as THREE.InstancedBufferGeometry,
        a = g.attributes.bS as THREE.InstancedBufferAttribute;
      let k = 0;
      for (let i = 0; i < this.cap; i++) if (this.who[i] === n && !this.free.includes(i)) a.setX(k++, i);
      g.instanceCount = k;
      a.needsUpdate = true;
      this.bodies[n].mesh.visible = k > 0;
    }
    let top = 0;
    for (let i = 0; i < this.cap; i++) if (!this.free.includes(i)) top = i + 1;
    this.gun.count = top;
    this.gun.instanceMatrix.needsUpdate = true;
    this.tex.needsUpdate = true;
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

const E2 = v(),
  E3 = v(),
  E4 = v(),
  E5 = v(),
  X2 = v(),
  Z2 = v(),
  Z3 = v();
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
  body: Body;
  /** Довжини кісток узято з моделі, щоб руки й ноги не розтягувались. */
  L: { th: number; sh: number; ua: number; fa: number; hip: number; hw: number; sw: number; ank: number };
  private hL = new V3(1, 0, 0);
  private hR = new V3(1, 0, 0);
  constructor(
    public rig: Rig,
    public head: string,
    public s = 1,
    tint = 1,
  ) {
    void tint;
    this.s = 1;
    this.slot = rig.free.pop()!;
    rig.who[this.slot] = WHO[head];
    this.body = rig.bodies[WHO[head]];
    const j = this.body.j;
    this.L = {
      th: j.TL.distanceTo(j.KL),
      sh: j.KL.distanceTo(j.AL),
      ua: j.SL.distanceTo(j.EL) * 1.03,
      fa: j.EL.distanceTo(j.HL) * 1.06,
      hip: j.TL.y,
      hw: Math.abs(j.TL.x),
      sw: Math.abs(j.SL.x) * 0.95,
      ank: j.AL.y,
    };
    for (const k of J) {
      this.j[k] = v();
      this.o[k] = v();
    }
  }
  free() {
    this.rig.free.push(this.slot);
    this.rig.gun.setMatrixAt(this.slot, M.makeScale(0, 0, 0));
  }
  private put(i: number, o: THREE.Vector3, y: THREE.Vector3, x: THREE.Vector3, sy = 1) {
    frame(M, o, y, x, sy, this.hidden ? 0 : 1).multiply(this.body.inv[i]);
    const d = this.rig.data,
      k = (this.slot * NB + i) * 12,
      e = M.elements;
    for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) d[k + r * 4 + c] = e[c * 4 + r];
  }
  /** Ставить кістки моделі за суглобами. */
  private draw(hd: THREE.Vector3) {
    const j = this.j,
      S = this.sp,
      ft = this.ft,
      W = this.L,
      rt = E2.crossVectors(ft, S).normalize(),
      rp = E3.crossVectors(this.f, S).normalize(),
      // Хто мертвий чи лежить, той зброю не тримає: кисть продовжує передпліччя
      grip = this.armed && !this.dead && !this.reach && this.mode !== 'lie';
    this.put(0, j.P, S, rp);
    this.put(1, A.lerpVectors(j.P, j.C, 0.5), S, B.addVectors(rp, rt));
    this.put(2, j.C, S, rt);
    const nk = E4.subVectors(j.H, j.C).normalize(),
      hr = E5.crossVectors(hd, nk).normalize();
    this.put(3, A.copy(j.C).addScaledVector(S, 0.03), B.addVectors(nk, S), C.addVectors(hr, rt));
    this.put(4, j.H, A.crossVectors(hr, hd), hr);
    for (const q of [0, 1]) {
      const s = q ? j.SR : j.SL,
        e = q ? j.ER : j.EL,
        h = q ? j.HR : j.HL,
        n = q ? this.hR : this.hL,
        i = q ? 8 : 5;
      A.subVectors(e, s);
      B.subVectors(h, e);
      const la = A.length() / W.ua,
        lf = B.length() / W.fa;
      C.crossVectors(A, B);
      if (C.length() > 0.004) n.copy(C).normalize();
      const u = A.negate().clone(),
        f = B.negate().clone();
      this.put(i, s, u, n, la * 1.03);
      const G = this.gun;
      if (grip) {
        const gr = Z2.crossVectors(G.d, G.u).normalize();
        // Права кисть обхоплює руків’я, ліва лежить під цівкою
        if (q) A.copy(G.d).multiplyScalar(0.8).addScaledVector(G.u, -0.42).addScaledVector(gr, -0.2);
        else A.copy(G.d).multiplyScalar(0.62).addScaledVector(gr, 0.62).addScaledVector(G.u, 0.18);
        A.normalize();
        const palm = q ? Z3.copy(gr).negate() : Z3.copy(G.u),
          hx = X2.crossVectors(A.clone().negate(), palm).normalize();
        this.put(i + 1, e, f, C.copy(n).addScaledVector(hx, 0.5), lf * 1.06);
        this.put(i + 2, h, A.negate(), hx);
      } else {
        this.put(i + 1, e, f, n, lf * 1.06);
        // Поворот кисті відносно передпліччя такий самий, як у спокої
        frame(M, h, f, n).multiply(M2.copy(this.body.inv[i + 1]));
        M2.copy(this.body.inv[i + 2]).invert();
        M.multiply(M2);
        A.setFromMatrixColumn(M, 1);
        B.setFromMatrixColumn(M, 0);
        this.put(i + 2, h, A.clone(), B.clone());
      }
    }
    for (const q of [0, 1]) {
      const t = q ? j.TR : j.TL,
        k = q ? j.KR : j.KL,
        a = q ? j.AR : j.AL,
        i = q ? 14 : 11,
        d = this.fl[q];
      A.subVectors(t, k);
      this.put(i, t, A, rp, A.length() / W.th);
      B.subVectors(k, a);
      this.put(i + 1, k, B, rp, B.length() / W.sh);
      X2.crossVectors(d, UP);
      if (X2.lengthSq() < 0.02) X2.copy(rp);
      X2.normalize();
      this.put(i + 2, a, C.crossVectors(X2, d), X2);
    }
    const G = this.gun,
      s = this.armed && !this.hidden ? 1 : 0;
    X.crossVectors(G.d, G.u).normalize();
    M.set(X.x * s, G.u.x * s, -G.d.x * s, G.p.x, X.y * s, G.u.y * s, -G.d.y * s, G.p.y, X.z * s, G.u.z * s, -G.d.z * s, G.p.z, 0, 0, 0, 1);
    this.rig.gun.setMatrixAt(this.slot, M);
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
      hp = lerp(this.L.hip + 0.03, 0.56, c) - run * 0.045 + bob + Math.sin(t * 1.6) * 0.003;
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
    j.C.copy(j.P).addScaledVector(S, this.body.j.C.y - this.body.j.P.y);
    j.SL.copy(j.C)
      .addScaledVector(S, -0.065 * s)
      .addScaledVector(rt, -this.L.sw)
      .addScaledVector(ft, a * 0.03);
    j.SR.copy(j.C)
      .addScaledVector(S, -0.065 * s)
      .addScaledVector(rt, this.L.sw);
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
    if (!this.reach) B.addScaledVector(G.d, -0.075).addScaledVector(G.u, 0.03).addScaledVector(rt, 0.02);
    ik(j.SR, A.copy(B), this.L.ua, this.L.fa, X.copy(C), j.ER, j.HR);
    if (this.reach)
      B.copy(this.reach)
        .addScaledVector(rt, -0.08)
        .addScaledVector(UP, Math.sin(t * 3) * 0.02);
    else {
      B.copy(G.p).addScaledVector(G.d, 0.5).addScaledVector(G.u, -0.065).addScaledVector(rt, -0.045);
      if (R > 0) {
        const q = Math.sin(clamp(R) * PI * 2) ** 2;
        B.lerp(
          A.copy(j.P).addScaledVector(ft, 0.2).addScaledVector(S, 0.22).addScaledVector(rt, -0.08),
          q * 0.9,
        ).addScaledVector(G.u, -0.12 * q);
      }
    }
    C.copy(rt).multiplyScalar(-0.55).addScaledVector(UP, -0.8);
    ik(j.SL, A.copy(B), this.L.ua, this.L.fa, X.copy(C), j.EL, j.HL);
    // Ноги
    const mx = sp > 0.05 ? this.vx / sp : f.x,
      mz = sp > 0.05 ? this.vz / sp : f.z,
      du = lerp(0.62, 0.4, run),
      SL = L * du;
    j.TL.copy(j.P)
      .addScaledVector(r, -this.L.hw)
      .addScaledVector(S, -0.05);
    j.TR.copy(j.P)
      .addScaledVector(r, this.L.hw)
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
      A.set(this.x, this.y + this.L.ank * 0.98 + lf * w + (i ? c * 0.04 * (1 - w) : 0), this.z).addScaledVector(
        r,
        sd * lerp(0.125, 0.085, w),
      );
      A.x += lerp(f.x * id, mx * o, w);
      A.z += lerp(f.z * id, mz * o, w);
      C.copy(f).addScaledVector(r, sd * 0.16);
      const H = i ? j.TR : j.TL;
      ik(H, B.copy(A), this.L.th, this.L.sh, X.copy(C), i ? j.KR : j.KL, i ? j.AR : j.AL);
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
