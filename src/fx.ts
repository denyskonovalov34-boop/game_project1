import * as THREE from 'three';
import { World } from './world';
import { clamp, PI, rnd, TAU } from './util';
/** Дим, іскри, трасери, сліди куль, гільзи, спалахи. */
interface Pt {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  s: number;
  gs: number;
  r: number;
  vr: number;
  c: [number, number, number];
  a: number;
  l: number;
  m: number;
  g: number;
  dr: number;
  t: number;
  warm: number;
  fi: number;
}
class Sprites {
  P: Pt[] = [];
  mesh: THREE.Mesh;
  pa: THREE.InstancedBufferAttribute;
  pb: THREE.InstancedBufferAttribute;
  pc: THREE.InstancedBufferAttribute;
  g: THREE.InstancedBufferGeometry;
  constructor(
    scene: THREE.Scene,
    public cap: number,
    tex: THREE.Texture[],
    add: boolean,
  ) {
    const g = (this.g = new THREE.InstancedBufferGeometry()),
      q = new THREE.PlaneGeometry(1, 1);
    g.index = q.index;
    g.setAttribute('position', q.attributes.position);
    g.setAttribute('uv', q.attributes.uv);
    const A = (n: number) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * n), n);
      a.setUsage(THREE.DynamicDrawUsage);
      return a;
    };
    g.setAttribute('a', (this.pa = A(4)));
    g.setAttribute('b', (this.pb = A(4)));
    g.setAttribute('c', (this.pc = A(2)));
    g.instanceCount = 0;
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: add ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { t0: { value: tex[0] }, t1: { value: tex[1] || tex[0] } },
      vertexShader:
        'attribute vec4 a,b;attribute vec2 c;varying vec2 v;varying vec4 k;varying float t,d;void main(){v=uv;k=b;t=c.y;float s=sin(c.x),q=cos(c.x);vec4 w=viewMatrix*vec4(a.xyz,1.);w.xy+=mat2(q,s,-s,q)*position.xy*a.w;d=-w.z;gl_Position=projectionMatrix*w;}',
      fragmentShader: `uniform sampler2D t0,t1;varying vec2 v;varying vec4 k;varying float t,d;void main(){vec4 q=t<.5?texture2D(t0,v):texture2D(t1,v);float n=smoothstep(.15,${add ? '.4' : '1.4'},d);${add ? 'gl_FragColor=vec4(k.rgb*q.rgb*q.a*k.a*n,1.);' : 'gl_FragColor=vec4(k.rgb*q.rgb,q.a*k.a*n);'}}`,
    });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = add ? 6 : 5;
    scene.add(this.mesh);
  }
  add(p: Partial<Pt>) {
    if (this.P.length >= this.cap) this.P.shift();
    this.P.push({
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      s: 1,
      gs: 0,
      r: rnd(TAU),
      vr: 0,
      c: [1, 1, 1],
      a: 1,
      l: 1,
      m: p.l || 1,
      g: 0,
      dr: 0,
      t: 0,
      warm: 0,
      fi: 0.1,
      ...p,
    });
  }
  update(dt: number, cam: THREE.Vector3, lit?: (p: Pt) => number) {
    const P = this.P;
    for (let i = P.length - 1; i >= 0; i--) {
      const p = P[i];
      p.l -= dt;
      if (p.l <= 0) {
        P.splice(i, 1);
        continue;
      }
      const k = Math.exp(-p.dr * dt);
      p.vx *= k;
      p.vy = p.vy * k - p.g * dt;
      p.vz *= k;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.03 && p.g > 0) {
        p.y = 0.03;
        p.vy *= -0.3;
        p.vx *= 0.6;
        p.vz *= 0.6;
      }
      p.s += p.gs * dt;
      p.r += p.vr * dt;
    }
    if (lit) P.sort((a, b) => (b.x - cam.x) ** 2 + (b.z - cam.z) ** 2 - (a.x - cam.x) ** 2 - (a.z - cam.z) ** 2);
    for (let i = 0; i < P.length; i++) {
      const p = P[i],
        u = 1 - p.l / p.m,
        al = p.a * Math.min(1, u / p.fi) * (1 - u) ** 0.8,
        w = lit ? lit(p) : 1;
      this.pa.setXYZW(i, p.x, p.y, p.z, p.s);
      this.pb.setXYZW(
        i,
        p.c[0] * (lit ? 0.55 + w * 2.6 : 1),
        p.c[1] * (lit ? 0.55 + w * 1.15 : 1),
        p.c[2] * (lit ? 0.55 + w * 0.42 : 1),
        al,
      );
      this.pc.setXY(i, p.r, p.t);
    }
    this.g.instanceCount = P.length;
    this.pa.needsUpdate = this.pb.needsUpdate = this.pc.needsUpdate = true;
  }
}
const m4 = new THREE.Matrix4(),
  q = new THREE.Quaternion(),
  A = new THREE.Vector3(),
  B = new THREE.Vector3(),
  S = new THREE.Vector3(),
  Zp = new THREE.Vector3(0, 0, 1),
  col = new THREE.Color(),
  zero = new THREE.Matrix4().makeScale(0, 0, 0);
interface Bit {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  q: THREE.Quaternion;
  ax: THREE.Vector3;
  w: number;
  l: number;
  s: [number, number, number];
  on: boolean;
  snd: boolean;
}
export class Fx {
  smoke: Sprites;
  hot: Sprites;
  tr: {
    m: THREE.InstancedMesh;
    L: { a: THREE.Vector3; d: THREE.Vector3; p: number; len: number; v: number; hot: boolean }[];
  };
  holes: THREE.InstancedMesh;
  hi = 0;
  hb: number[] = [];
  burn: THREE.InstancedMesh;
  bi = 0;
  chips: THREE.InstancedMesh;
  C: Bit[] = [];
  ci = 0;
  cas: THREE.InstancedMesh;
  K: Bit[] = [];
  ki = 0;
  mz: THREE.PointLight;
  mz2: THREE.PointLight;
  boomL: THREE.PointLight;
  col = 0;
  embers = 0;
  onCase: (x: number, z: number) => void = () => {};
  dawn = 0;
  constructor(
    public w: World,
    public scene: THREE.Scene,
  ) {
    const T = w.tex;
    this.smoke = new Sprites(scene, 420, [T.puff], false);
    this.hot = new Sprites(scene, 420, [T.glow, T.star], true);
    const tg = new THREE.CylinderGeometry(0.011, 0.011, 1, 5).rotateX(PI / 2);
    this.tr = {
      m: new THREE.InstancedMesh(
        tg,
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(5, 2.6, 0.9),
          blending: THREE.AdditiveBlending,
          transparent: true,
          depthWrite: false,
          fog: false,
        }),
        48,
      ),
      L: [],
    };
    this.tr.m.frustumCulled = false;
    scene.add(this.tr.m);
    const dm = (t: THREE.Texture, o = 1) =>
      new THREE.MeshStandardMaterial({
        map: t,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
        roughness: 1,
        opacity: o,
      });
    const I = (g: THREE.BufferGeometry, m: THREE.Material, n: number, sh = false) => {
      const e = new THREE.InstancedMesh(g, m, n);
      e.frustumCulled = false;
      e.receiveShadow = true;
      e.castShadow = sh;
      for (let i = 0; i < n; i++) e.setMatrixAt(i, zero);
      scene.add(e);
      return e;
    };
    this.holes = I(new THREE.PlaneGeometry(0.17, 0.17), dm(T.hole), 170);
    this.burn = I(new THREE.PlaneGeometry(1, 1), dm(T.scorch), 20);
    this.chips = I(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.9 }), 320, true);
    this.cas = I(
      new THREE.CylinderGeometry(0.0034, 0.0042, 0.032, 10),
      new THREE.MeshStandardMaterial({ color: 0xc79a4a, metalness: 0.85, roughness: 0.34 }),
      40,
    );
    const nb = (): Bit => ({
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      q: new THREE.Quaternion(),
      ax: new THREE.Vector3(1, 0, 0),
      w: 0,
      l: 0,
      s: [1, 1, 1],
      on: false,
      snd: false,
    });
    for (let i = 0; i < 320; i++) {
      this.C.push(nb());
      this.chips.setColorAt(i, col.set(0xffffff));
    }
    for (let i = 0; i < 40; i++) this.K.push(nb());
    const L = (c: number, r: number) => {
      const l = new THREE.PointLight(c, 0, r, 1.8);
      scene.add(l);
      return l;
    };
    this.mz = L(0xffb066, 16);
    this.mz2 = L(0xffa558, 20);
    this.boomL = L(0xff9a4a, 60);
  }
  bit(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    s: [number, number, number],
    c: number,
    l = 5,
  ) {
    const i = this.ci++ % 320,
      b = this.C[i];
    b.x = x;
    b.y = y;
    b.z = z;
    b.vx = vx;
    b.vy = vy;
    b.vz = vz;
    b.s = s;
    b.l = l;
    b.on = true;
    b.ax.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize();
    b.w = rnd(4, 16);
    this.chips.setColorAt(i, col.set(c).multiplyScalar(rnd(0.6, 1.1)));
    this.chips.instanceColor!.needsUpdate = true;
  }
  casing(x: number, y: number, z: number, vx: number, vy: number, vz: number) {
    const b = this.K[this.ki++ % 40];
    Object.assign(b, { x, y, z, vx, vy, vz, l: 14, on: true, snd: false, w: rnd(12, 26) });
    b.ax.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize();
  }
  tracer(a: THREE.Vector3, b: THREE.Vector3, hot = true) {
    if (this.tr.L.length > 46) return;
    const d = B.subVectors(b, a),
      l = d.length();
    if (l < 3) return;
    this.tr.L.push({ a: a.clone(), d: d.clone().multiplyScalar(1 / l), p: 1.5, len: l, v: 300, hot });
  }
  flash(p: THREE.Vector3, d: THREE.Vector3, k: number, mine: boolean) {
    const s = (mine ? 0.2 : 0.34) * k;
    this.hot.add({
      x: p.x + d.x * 0.05,
      y: p.y + d.y * 0.05,
      z: p.z + d.z * 0.05,
      s: s * rnd(0.8, 1.25),
      c: [3.2, 1.9, 0.9],
      l: 0.05,
      m: 0.05,
      t: 1,
      fi: 0.01,
      a: mine ? 0.6 : 1.3,
    });
    this.hot.add({
      x: p.x + d.x * 0.16,
      y: p.y + d.y * 0.16,
      z: p.z + d.z * 0.16,
      s: s * 1.5,
      c: mine ? [0.7, 0.34, 0.13] : [1.6, 0.8, 0.3],
      l: 0.06,
      m: 0.06,
      fi: 0.01,
    });
    if (Math.random() < 0.7)
      this.smoke.add({
        x: p.x + d.x * 0.2,
        y: p.y,
        z: p.z + d.z * 0.2,
        vx: d.x * 1.6,
        vy: 0.35,
        vz: d.z * 1.6,
        s: 0.14,
        gs: 0.9,
        c: [0.1, 0.11, 0.13],
        a: 0.14,
        l: 0.7,
        m: 0.7,
        dr: 3,
      });
    const L = mine ? this.mz : this.mz2;
    L.position.copy(p).addScaledVector(d, 0.25);
    L.intensity = mine ? 7 : 22 * k;
  }
  /** Слід кулі: діра, пил, іскри. Матеріал вирішує, що саме летить. */
  impact(x: number, y: number, z: number, nx: number, ny: number, nz: number, kind: string, block = -1) {
    if (kind !== 'ground' && kind !== 'flesh') {
      const i = this.hi++ % 170;
      q.setFromUnitVectors(Zp, A.set(nx, ny, nz));
      m4.compose(
        B.set(x + nx * 0.006, y + ny * 0.006, z + nz * 0.006),
        q,
        S.setScalar(rnd(0.6, 1.15) * (kind === 'metal' ? 0.45 : 1)),
      );
      this.holes.setMatrixAt(i, m4);
      this.holes.instanceMatrix.needsUpdate = true;
      this.hb[i] = block;
    }
    const dust: any = {
      plaster: [0.3, 0.3, 0.3],
      brick: [0.26, 0.15, 0.11],
      stone: [0.2, 0.2, 0.2],
      wood: [0.16, 0.12, 0.08],
      ground: [0.11, 0.09, 0.07],
      sand: [0.26, 0.22, 0.15],
      metal: [0.1, 0.1, 0.1],
      flesh: [0.1, 0.03, 0.025],
    }[kind] || [0.2, 0.2, 0.2];
    for (let i = 0; i < (kind === 'flesh' ? 2 : 4); i++)
      this.smoke.add({
        x: x + nx * 0.08,
        y: y + ny * 0.08,
        z: z + nz * 0.08,
        vx: nx * rnd(0.5, 2.6) + rnd(-0.5, 0.5),
        vy: ny * rnd(0.5, 2.4) + rnd(0, 0.8),
        vz: nz * rnd(0.5, 2.6) + rnd(-0.5, 0.5),
        s: 0.1,
        gs: rnd(0.7, 1.5),
        c: dust,
        a: kind === 'flesh' ? 0.4 : 0.5,
        l: rnd(0.4, 1),
        dr: 3.4,
      });
    if (kind === 'metal' || (kind !== 'flesh' && kind !== 'sand' && Math.random() < 0.3))
      for (let i = 0; i < 6; i++)
        this.hot.add({
          x,
          y,
          z,
          vx: nx * rnd(2, 6) + rnd(-2, 2),
          vy: ny * 4 + rnd(0, 4),
          vz: nz * rnd(2, 6) + rnd(-2, 2),
          s: 0.035,
          c: [4, 2, 0.7],
          l: rnd(0.12, 0.4),
          g: 10,
          fi: 0.01,
        });
    const c: any = {
      plaster: 0xbdb7a8,
      brick: 0x9a5640,
      stone: 0x8c8c88,
      wood: 0x7a6852,
      ground: 0x4a3c2c,
      sand: 0x9a8c6a,
    }[kind];
    if (c)
      for (let i = 0; i < 3; i++) {
        const s = rnd(0.012, 0.04);
        this.bit(
          x + nx * 0.03,
          y + ny * 0.03,
          z + nz * 0.03,
          nx * rnd(1, 4) + rnd(-1, 1),
          ny * rnd(1, 4) + rnd(0.5, 3),
          nz * rnd(1, 4) + rnd(-1, 1),
          [s, s * rnd(0.4, 1), s * (kind === 'wood' ? 3 : 1)],
          c,
          3,
        );
      }
  }
  dropHoles(block: number) {
    for (let i = 0; i < 170; i++)
      if (this.hb[i] === block) {
        this.holes.setMatrixAt(i, zero);
        this.hb[i] = -1;
        this.holes.instanceMatrix.needsUpdate = true;
      }
  }
  dust(
    x: number,
    y: number,
    z: number,
    n: number,
    r: number,
    c: [number, number, number] = [0.24, 0.22, 0.2],
    a = 0.5,
    l = 3.4,
  ) {
    for (let i = 0; i < n; i++) {
      const t = rnd(TAU),
        d = Math.sqrt(Math.random()) * r;
      this.smoke.add({
        x: x + Math.cos(t) * d,
        y: y + rnd(0, r * 0.5),
        z: z + Math.sin(t) * d,
        vx: Math.cos(t) * rnd(0.4, 2.2),
        vy: rnd(0.1, 1.2),
        vz: Math.sin(t) * rnd(0.4, 2.2),
        s: rnd(0.6, 1.3),
        gs: rnd(0.5, 1.2),
        vr: rnd(-0.3, 0.3),
        c,
        a,
        l: rnd(l * 0.5, l * 1.2),
        dr: 1.7,
        fi: 0.06,
      });
    }
  }
  boom(x: number, y: number, z: number, k: number) {
    this.boomL.position.set(x, y + 0.8, z);
    this.boomL.intensity = 900 * k;
    this.hot.add({ x, y: y + 0.3, z, s: 3.4 * k, gs: 9, c: [4, 2.6, 1.2], l: 0.09, fi: 0.01 });
    this.hot.add({ x, y: y + 0.4, z, s: 2.4 * k, gs: 3, c: [3, 1.3, 0.4], l: 0.22, t: 1, fi: 0.01 });
    for (let i = 0; i < 15 * k; i++) {
      const t = rnd(TAU),
        v = rnd(2, 8) * k;
      this.hot.add({
        x,
        y: y + 0.2,
        z,
        vx: Math.cos(t) * v,
        vy: rnd(1, 7) * k,
        vz: Math.sin(t) * v,
        s: rnd(0.5, 1.1) * k,
        gs: rnd(0.5, 2),
        c: [2.6, 0.85, 0.2],
        a: 0.8,
        l: rnd(0.16, 0.42),
        dr: 5,
        fi: 0.02,
        t: 0,
      });
    }
    for (let i = 0; i < 46 * k; i++) {
      const t = rnd(TAU),
        v = rnd(4, 19) * k;
      this.hot.add({
        x,
        y: y + 0.2,
        z,
        vx: Math.cos(t) * v,
        vy: rnd(1, 13) * k,
        vz: Math.sin(t) * v,
        s: rnd(0.03, 0.075),
        c: [5, 2.3, 0.7],
        l: rnd(0.3, 1.3),
        g: 11,
        dr: 0.9,
        fi: 0.01,
      });
    }
    for (let i = 0; i < 20 * k; i++) {
      const t = rnd(TAU),
        v = rnd(0.6, 5) * k;
      this.smoke.add({
        x,
        y: y + rnd(0, 0.8),
        z,
        vx: Math.cos(t) * v,
        vy: rnd(0.4, 4.6) * k,
        vz: Math.sin(t) * v,
        s: rnd(0.7, 1.5) * k,
        gs: rnd(0.7, 1.6),
        vr: rnd(-0.5, 0.5),
        c: Math.random() < 0.5 ? [0.06, 0.055, 0.05] : [0.13, 0.115, 0.1],
        a: 0.72,
        l: rnd(1.6, 5.2),
        dr: 2.2,
        fi: 0.03,
      });
    }
    for (let i = 0; i < 34 * k; i++) {
      const t = rnd(TAU),
        v = rnd(1, 7) * k,
        s = rnd(0.02, 0.07);
      this.bit(
        x,
        y + 0.15,
        z,
        Math.cos(t) * v,
        rnd(3, 10) * k,
        Math.sin(t) * v,
        [s, s * rnd(0.5, 1), s],
        i % 3 ? 0x3f3325 : 0x6a625a,
        6,
      );
    }
    if (y < 1.2) {
      const i = this.bi++ % 20;
      m4.compose(
        A.set(x, 0.012 + (i % 20) * 0.0006, z),
        q.setFromEuler(new THREE.Euler(-PI / 2, 0, rnd(TAU))),
        S.setScalar(4.4 * k),
      );
      this.burn.setMatrixAt(i, m4);
      this.burn.instanceMatrix.needsUpdate = true;
    }
  }
  shards(x: number, y: number, z: number, r: number, c: number, n: number) {
    for (let i = 0; i < n; i++) {
      const s = rnd(0.02, 0.09);
      this.bit(
        x + rnd(-r, r) * 0.6,
        y + rnd(-r, r) * 0.6,
        z + rnd(-r, r) * 0.6,
        rnd(-2.5, 2.5),
        rnd(0.5, 3.5),
        rnd(-2.5, 2.5),
        c === 0x9fb7bd ? [s, s * 1.3, 0.004] : [s * 0.5, s * rnd(2, 6), s * 0.35],
        c,
        6,
      );
    }
  }
  update(dt: number, t: number, cam: THREE.Vector3) {
    this.mz.intensity *= Math.exp(-dt * 34);
    this.mz2.intensity *= Math.exp(-dt * 30);
    this.boomL.intensity *= Math.exp(-dt * 9);
    const F = this.w.fires,
      amb = 0.12 + this.dawn * 0.5;
    this.col += dt;
    while (this.col > 0.13) {
      this.col -= 0.13;
      this.smoke.add({
        x: rnd(11.5, 16.5),
        y: rnd(1.6, 2.6),
        z: rnd(-27, -23),
        vx: rnd(0.3, 0.9),
        vy: rnd(1.5, 2.6),
        vz: rnd(-0.2, 0.4),
        s: rnd(1.1, 1.9),
        gs: rnd(0.7, 1.1),
        vr: rnd(-0.25, 0.25),
        c: [0.045, 0.042, 0.042],
        a: 0.5,
        l: rnd(5, 8),
        dr: 0.12,
        fi: 0.12,
      });
    }
    this.embers += dt;
    while (this.embers > 0.07) {
      this.embers -= 0.07;
      this.hot.add({
        x: rnd(11, 17),
        y: rnd(0.6, 2.4),
        z: rnd(-28, -22),
        vx: rnd(-0.2, 1),
        vy: rnd(1.4, 3.6),
        vz: rnd(-0.5, 0.5),
        s: rnd(0.022, 0.05),
        c: [3.6, 1.2, 0.25],
        l: rnd(1.2, 3.6),
        dr: 0.2,
        fi: 0.05,
      });
    }
    this.smoke.update(dt, cam, (p) => {
      let w = amb * 0.25;
      for (const f of F) {
        const d = (p.x - f.x) ** 2 + (p.y - f.y) ** 2 + (p.z - f.z) ** 2;
        w += (f.l.intensity * 0.011) / (1.2 + d * 0.55);
      }
      const b = this.boomL;
      if (b.intensity > 2)
        w +=
          (b.intensity * 0.012) /
          (1 + (p.x - b.position.x) ** 2 + (p.y - b.position.y) ** 2 + (p.z - b.position.z) ** 2);
      return Math.min(w, 3);
    });
    this.hot.update(dt, cam);
    const L = this.tr.L;
    for (let i = L.length - 1; i >= 0; i--) {
      L[i].p += L[i].v * dt;
      if (L[i].p > L[i].len) L.splice(i, 1);
    }
    for (let i = 0; i < 48; i++) {
      const r = L[i];
      if (!r) {
        this.tr.m.setMatrixAt(i, zero);
        continue;
      }
      const ln = Math.min(7, r.len - r.p, r.p);
      A.copy(r.a).addScaledVector(r.d, r.p - ln * 0.5);
      const ds = A.distanceTo(cam);
      m4.compose(A, q.setFromUnitVectors(Zp, r.d), S.set(clamp(ds * 0.05, 0.5, 3), clamp(ds * 0.05, 0.5, 3), ln));
      this.tr.m.setMatrixAt(i, m4);
    }
    this.tr.m.instanceMatrix.needsUpdate = true;
    const step = (Q: Bit[], im: THREE.InstancedMesh, k: boolean) => {
      let any = false;
      for (let i = 0; i < Q.length; i++) {
        const b = Q[i];
        if (!b.on) continue;
        any = true;
        b.l -= dt;
        if (b.l <= 0) {
          b.on = false;
          im.setMatrixAt(i, zero);
          continue;
        }
        if (b.w > 0.05) {
          b.vy -= 9.8 * dt;
          b.x += b.vx * dt;
          b.y += b.vy * dt;
          b.z += b.vz * dt;
          b.q.premultiply(q.setFromAxisAngle(b.ax, b.w * dt));
          if (b.y < 0.012) {
            b.y = 0.012;
            if (k && !b.snd) {
              b.snd = true;
              this.onCase(b.x, b.z);
            }
            if (b.vy < -1) {
              b.vy *= -0.35;
              b.vx *= 0.5;
              b.vz *= 0.5;
              b.w *= 0.5;
            } else {
              b.w = 0;
              b.vx = b.vy = b.vz = 0;
            }
          }
        }
        const f = Math.min(1, b.l * 2);
        im.setMatrixAt(
          i,
          m4.compose(A.set(b.x, b.y, b.z), b.q, k ? S.setScalar(1) : S.set(b.s[0] * f, b.s[1] * f, b.s[2] * f)),
        );
      }
      if (any) im.instanceMatrix.needsUpdate = true;
    };
    step(this.C, this.chips, false);
    step(this.K, this.cas, true);
  }
}
