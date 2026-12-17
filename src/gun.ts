import * as THREE from 'three';
import { A as AS, std } from './assets';
import { clamp, damp, lerp, PI, rnd, smooth } from './util';
/** Руки та зброя від першої особи. Живуть у просторі камери, зменшені, щоб не пірнали в стіни. */
const V3 = THREE.Vector3;
/** Метал і пластик зброї: темна основа, а ребра й дрібні деталі витерті до блиску. */
export const gunMaterial = (c: [number, number, number], metal: number, rough: number, wear: number) => {
  const m = std(AS.surf.enamel, {
    map: null,
    color: new THREE.Color(...c),
    metalness: metal,
    roughness: rough,
    normalScale: new THREE.Vector2(0.35, 0.35),
  });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aC;varying float vW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=aC.x;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vW;')
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>\nfloat wr=smoothstep(.55,1.,vW)*smoothstep(.42,.60,texelRoughness.b+.12)*${wear.toFixed(2)};diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.30,.31,.32),wr);roughnessFactor=mix(roughnessFactor,.34,wr);`,
      );
  };
  m.customProgramCacheKey = () => 'gun' + wear;
  return m;
};
export class Gun {
  root = new THREE.Group();
  sway = new THREE.Group();
  ak = new THREE.Group();
  tube = new THREE.Group();
  mag: THREE.Mesh;
  left = new THREE.Group();
  dot: THREE.Mesh;
  ads = 0;
  bobT = 0;
  kz = 0;
  kr = 0;
  kp = 0;
  ky = 0;
  lx = 0;
  ly = 0;
  rel = -1;
  relT = 2.3;
  draw = 1;
  thr = -1;
  which: 'ak' | 'tube' = 'ak';
  sprint = 0;
  land = 0;
  tip = new V3();
  dir = new V3();
  cam: THREE.PerspectiveCamera;
  shell = new V3();
  constructor(cam: THREE.PerspectiveCamera) {
    this.cam = cam;
    cam.add(this.root);
    this.root.scale.setScalar(0.34);
    this.root.add(this.sway);
    this.sway.add(this.ak, this.tube);
    const steel = gunMaterial([0.04, 0.042, 0.046], 0.7, 0.85, 0.75),
      poly = gunMaterial([0.026, 0.025, 0.022], 0, 1.15, 0.16),
      sleeve = std(AS.skin['p-bee']),
      M = (g: THREE.BufferGeometry, m: THREE.Material, p: THREE.Object3D) => {
        const e = new THREE.Mesh(g, m);
        e.receiveShadow = true;
        e.frustumCulled = false;
        p.add(e);
        return e;
      },
      F = (n: string) => AS.forge[n].geo;
    M(F('gun-metal'), steel, this.ak);
    M(F('gun-poly'), poly, this.ak);
    M(F('gun-sight'), steel, this.ak);
    this.mag = M(F('gun-mag'), poly, this.ak);
    const gl = M(
      new THREE.CircleGeometry(0.0207, 32),
      new THREE.MeshStandardMaterial({
        color: 0x4a7a8a,
        transparent: true,
        opacity: 0.1,
        roughness: 0.05,
        metalness: 0.6,
        side: 2,
        depthWrite: false,
      }),
      this.ak,
    );
    gl.position.set(0, 0.118, -0.42);
    this.dot = M(
      new THREE.CircleGeometry(0.0011, 14),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(9, 0.5, 0.25),
        transparent: true,
        depthWrite: false,
        fog: false,
        blending: THREE.AdditiveBlending,
      }),
      this.ak,
    );
    this.dot.position.set(0, 0.118, -0.419);
    // Ізострічка на цівці: жовта й синя
    for (const [c, z, w] of [
      [0xb58a14, -0.632, 0.016],
      [0x1f4a86, -0.647, 0.011],
    ]) {
      const g = new THREE.CylinderGeometry(0.0335, 0.0335, w, 28, 1, true).rotateX(PI / 2);
      g.scale(0.76, 1.24, 1).translate(0, 0.0275, z);
      M(g, std(AS.surf.sack, { map: null, color: c, normalScale: new THREE.Vector2(0.25, 0.25) }), this.ak);
    }
    M(F('arm-r'), sleeve, this.ak);
    M(F('arm-l'), sleeve, this.left);
    this.ak.add(this.left);
    // «Муха»: труба, що розкладається, з наплічником і прицілом
    const ol = std(AS.surf.enamel, { color: new THREE.Color(0.8, 0.82, 0.55), roughness: 1.2 }),
      dark = std(AS.surf.enamel, { map: null, color: 0x141516, roughness: 1 }),
      cy = (r0: number, r1: number, h: number, z: number, x = 0, y = 0, n = 32) =>
        new THREE.CylinderGeometry(r0, r1, h, n).rotateX(PI / 2).translate(x, y, z),
      bx = (w: number, h: number, d: number, x: number, y: number, z: number) =>
        new THREE.BoxGeometry(w, h, d).translate(x, y, z),
      t = this.tube;
    for (const g of [
      cy(0.04, 0.04, 0.46, -0.5),
      cy(0.036, 0.036, 0.4, -0.1),
      cy(0.0435, 0.0435, 0.022, -0.73),
      cy(0.0425, 0.0425, 0.03, -0.27),
      cy(0.041, 0.041, 0.02, 0.1),
    ])
      M(g, ol, t);
    for (const g of [
      bx(0.005, 0.07, 0.045, 0, 0.073, -0.68),
      bx(0.028, 0.012, 0.06, 0, 0.044, -0.5),
      bx(0.004, 0.05, 0.03, 0, 0.065, -0.3),
      bx(0.02, 0.03, 0.08, 0, 0.048, -0.42),
      cy(0.0382, 0.0382, 0.004, -0.742),
    ])
      M(g, dark, t);
    M(cy(0.0405, 0.0405, 0.026, -0.6), std(AS.surf.sack, { map: null, color: 0x9a7a12 }), t);
    const tr = M(F('arm-tr'), sleeve, t),
      tl = M(F('arm-tl'), sleeve, t);
    tr.position.set(0, 0.02, -0.05);
    tl.position.set(0, 0.012, 0.02);
    t.visible = false;
  }
  kick() {
    this.kz += this.which === 'ak' ? 0.03 : 0.12;
    this.kr += rnd(-0.02, 0.02);
    this.kp += this.which === 'ak' ? 0.011 : 0.09;
    this.ky += rnd(-0.008, 0.008);
  }
  reload(t: number) {
    this.rel = 0;
    this.relT = t;
  }
  swap(w: 'ak' | 'tube') {
    if (this.which === w) return;
    this.which = w;
    this.draw = 0;
    this.rel = -1;
  }
  get busy() {
    return this.draw < 0.95 || this.thr >= 0;
  }
  update(
    dt: number,
    o: {
      ads: boolean;
      speed: number;
      run: boolean;
      mx: number;
      my: number;
      strafe: number;
      air: boolean;
      crouch: number;
    },
  ) {
    const ok = this.rel < 0 && this.thr < 0 && this.draw > 0.8;
    this.ads = damp(this.ads, o.ads && ok && !o.run ? 1 : 0, 13, dt);
    this.sprint = damp(this.sprint, o.run ? 1 : 0, 8, dt);
    this.draw = Math.min(1, this.draw + dt * 2.8);
    const a = this.ads,
      e = a * a * (3 - 2 * a),
      n = 1 - e * 0.88;
    this.bobT += dt * (o.speed > 0.3 ? 4.6 + o.speed * 1.15 : 1.4);
    const w = Math.min(1, o.speed / 4) * (o.air ? 0.2 : 1);
    this.lx = damp(this.lx, clamp(-o.mx * 0.0011, -0.07, 0.07), 11, dt);
    this.ly = damp(this.ly, clamp(o.my * 0.0011, -0.06, 0.06), 11, dt);
    for (const k of ['kz', 'kr', 'kp', 'ky', 'land'] as const) this[k] = damp(this[k], 0, k === 'kz' ? 15 : 10, dt);
    const bx1 = Math.sin(this.bobT) * (0.0016 + w * 0.017) * n,
      by = -Math.abs(Math.cos(this.bobT)) * w * 0.017 * n + Math.sin(this.bobT * 0.5) * 0.0016 * n,
      s = this.sprint,
      d = 1 - this.draw,
      T = this.which === 'tube',
      g = this.sway;
    let px = lerp(T ? 0.19 : 0.148, T ? 0.03 : 0, e),
      py = lerp(T ? -0.17 : -0.212, T ? -0.085 : -0.118, e),
      pz = lerp(T ? -0.34 : -0.1, T ? -0.2 : 0.03, e),
      rx = lerp(0.015, 0, e),
      ry = lerp(0.035, 0, e),
      rz = lerp(-0.02, 0, e);
    px += s * 0.03;
    py += s * -0.02;
    pz += s * 0.0;
    rx += s * 0.1;
    ry += s * 0.74;
    rz += s * 0.34;
    py -= d * d * 0.34;
    rx -= d * 0.7;
    py -= this.land * 0.05 + o.crouch * 0.004 * n;
    this.left.position.set(0, 0, 0);
    this.left.rotation.set(0, 0, 0);
    this.mag.position.set(0, 0, 0);
    this.mag.rotation.set(0, 0, 0);
    this.mag.visible = true;
    if (this.rel >= 0) {
      this.rel += dt / this.relT;
      const r = this.rel;
      if (r >= 1) this.rel = -1;
      else {
        const k = smooth(0, 0.14, r) * (1 - smooth(0.86, 1, r));
        rz += k * 0.44;
        rx += k * 0.13;
        ry += k * 0.16;
        py += k * 0.03;
        px -= k * 0.05;
        const h = smooth(0.08, 0.2, r) * (1 - smooth(0.74, 0.88, r)),
          out = smooth(0.26, 0.42, r) * (1 - smooth(0.52, 0.7, r));
        this.left.position.set(-0.012 * h - out * 0.1, -0.135 * h - out * 0.34, 0.17 * h + out * 0.12);
        this.left.rotation.z = -h * 0.22;
        if (r > 0.22) {
          this.mag.position.set(
            -out * 0.1,
            -out * 0.34 - smooth(0.22, 0.27, r) * (1 - smooth(0.64, 0.7, r)) * 0.012,
            out * 0.12,
          );
          this.mag.rotation.x = out * 0.5;
        }
        const j = Math.exp(-(((r - 0.7) / 0.018) ** 2));
        py += j * 0.016;
        rx += j * 0.03;
      }
    }
    if (this.thr >= 0) {
      this.thr += dt / 0.62;
      if (this.thr >= 1) this.thr = -1;
      else {
        const k = Math.sin(this.thr * PI);
        py -= k * 0.12;
        px += k * 0.05;
        rx -= k * 0.42;
        ry += k * 0.35;
      }
    }
    g.position.set(
      px + bx1 + this.lx * n - o.strafe * 0.008 * n,
      py + by + this.ly * n - (T ? 0 : this.kp * 0.12 * n),
      pz + this.kz * lerp(1, 0.62, e),
    );
    g.rotation.set(
      rx + this.kp * lerp(1, 0.16, e) + this.ly * 0.8 * n,
      ry + this.lx * 1.5 * n + this.ky * n,
      rz + this.kr + this.lx * 1.2 * n - o.strafe * 0.045 * n,
    );
    this.ak.visible = !T;
    this.tube.visible = T;
    (this.dot.material as THREE.MeshBasicMaterial).opacity = smooth(0.55, 0.95, e);
    this.dot.visible = e > 0.5;
    this.root.updateWorldMatrix(true, true);
    const c = this.cam.position;
    this.tip
      .set(0, T ? 0 : 0.022, T ? -0.8 : -0.97)
      .applyMatrix4(g.matrixWorld)
      .sub(c)
      .multiplyScalar(1 / 0.34)
      .add(c);
    this.shell
      .set(0.03, 0.03, -0.36)
      .applyMatrix4(g.matrixWorld)
      .sub(c)
      .multiplyScalar(1 / 0.34)
      .add(c);
  }
}
