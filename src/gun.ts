import * as THREE from 'three';
import { loft, rifle, tag, crease } from './models';
import { at, bx, cy, merge } from './world';
import { clamp, damp, lerp, PI, rnd, smooth } from './util';
/** Руки та зброя від першої особи. Живуть у просторі камери, зменшені, щоб не пірнали в стіни. */
const V3 = THREE.Vector3,
  cap = (a: number[], b: number[], r: number) => {
    const A = new V3(...(a as [number, number, number])),
      B = new V3(...(b as [number, number, number])),
      g = new THREE.CapsuleGeometry(r, A.distanceTo(B), 4, 9);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), B.clone().sub(A).normalize()));
    return g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2);
  };
const limb = (a: number[], b: number[], r0: number, r1: number, n = 5) => {
  const A = new V3(...(a as [number, number, number])),
    B = new V3(...(b as [number, number, number])),
    l = A.distanceTo(B),
    g = crease(
      loft(
        Array.from({ length: n + 1 }, (_, i) => ({
          y: (-l * i) / n,
          rx: lerp(r0, r1, i / n),
          rz: lerp(r0, r1, i / n),
        })),
        16,
      ),
      0.0034,
      1.6,
    );
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0, -1, 0), B.clone().sub(A).normalize()));
  return g.translate(A.x, A.y, A.z);
};
const strip = (a: THREE.BufferGeometry[]) =>
  merge(
    a.map((g) => {
      const q = g.index ? g.toNonIndexed() : g;
      q.deleteAttribute('uv');
      return q;
    }),
  );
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
  constructor(cam: THREE.PerspectiveCamera, clothT: any, metalT: any) {
    this.cam = cam;
    cam.add(this.root);
    this.root.scale.setScalar(0.34);
    this.root.add(this.sway);
    this.sway.add(this.ak, this.tube);
    const gm = new THREE.MeshStandardMaterial({
        normalMap: metalT.normalMap,
        normalScale: new THREE.Vector2(0.22, 0.22),
        vertexColors: true,
        roughness: 0.6,
        metalness: 0.3,
      }),
      cm = new THREE.MeshStandardMaterial({
        map: clothT.map,
        normalMap: clothT.normalMap,
        roughness: 1,
        vertexColors: true,
      }),
      r = rifle(true),
      M = (g: THREE.BufferGeometry, m: THREE.Material, p: THREE.Object3D) => {
        const e = new THREE.Mesh(g, m);
        e.receiveShadow = true;
        e.frustumCulled = false;
        p.add(e);
        return e;
      };
    M(r.body, gm, this.ak);
    this.mag = M(r.mag, gm, this.ak);
    const tube = new THREE.CylinderGeometry(0.0235, 0.0235, 0.085, 28, 1, true),
      inn = new THREE.CylinderGeometry(0.0205, 0.0205, 0.085, 28, 1, true);
    inn.scale(-1, 1, 1);
    const sg = strip([
      at(tube, 0, 0.118, -0.385, PI / 2),
      bx(0.034, 0.022, 0.06, 0, 0.088, -0.385),
      bx(0.04, 0.012, 0.07, 0, 0.078, -0.385),
      cy(0.008, 0.008, 0.014, 12, 0.028, 0.118, -0.38, 0, 0, PI / 2),
      cy(0.009, 0.009, 0.012, 12, 0, 0.146, -0.39),
    ]);
    M(tag(sg, false, 0x17191b, 1), gm, this.ak);
    M(
      inn.toNonIndexed(),
      new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 0.6, side: 2 }),
      this.ak,
    ).position.set(0, 0, 0);
    (this.ak.children[this.ak.children.length - 1] as THREE.Mesh).geometry.rotateX(PI / 2).translate(0, 0.118, -0.385);
    const gl = M(
      new THREE.CircleGeometry(0.0205, 24),
      new THREE.MeshStandardMaterial({
        color: 0x4a7a8a,
        transparent: true,
        opacity: 0.13,
        roughness: 0.05,
        metalness: 0.6,
        side: 2,
        depthWrite: false,
      }),
      this.ak,
    );
    gl.position.set(0, 0.118, -0.424);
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
    this.dot.position.set(0, 0.118, -0.42);
    // Ізострічка: жовто-синя, намотана на цівку
    M(tag(strip([bx(0.0445, 0.0545, 0.022, 0, 0.022, -0.645)]), false, 0xd9a520, 1), cm, this.ak);
    M(tag(strip([bx(0.0445, 0.0545, 0.014, 0, 0.022, -0.664)]), false, 0x2a5fa8, 1), cm, this.ak);
    const gv = 0x4a4838,
      pad = 0x2c2b24;
    {
      const R = new THREE.Group(),
        G: THREE.BufferGeometry[] = [];
      for (let i = 0; i < 3; i++) {
        const y = -0.035 - i * 0.023,
          z = -0.262 + i * 0.007;
        G.push(
          cap([0.022, y, z + 0.022], [0.02, y, z - 0.016], 0.0118),
          cap([0.02, y, z - 0.016], [-0.012, y - 0.002, z - 0.024], 0.0112),
          cap([-0.012, y - 0.002, z - 0.024], [-0.024, y, z - 0.002], 0.0105),
        );
      }
      G.push(
        cap([0.024, -0.012, -0.25], [0.023, -0.006, -0.292], 0.0112),
        cap([0.023, -0.006, -0.292], [0.008, -0.004, -0.304], 0.0098),
        cap([0.012, -0.012, -0.205], [-0.02, -0.004, -0.232], 0.0135),
        cap([-0.02, -0.004, -0.232], [-0.024, -0.006, -0.258], 0.0115),
        loft(
          [
            { y: -0.005, rx: 0.02, rz: 0.032, x: 0.016, z: -0.226 },
            { y: -0.05, rx: 0.022, rz: 0.036, x: 0.018, z: -0.218 },
            { y: -0.1, rx: 0.02, rz: 0.03, x: 0.022, z: -0.196 },
          ],
          12,
        ),
      );
      M(tag(strip(G), false, gv, 1.4), cm, R);
      M(
        tag(
          strip([
            bx(0.012, 0.034, 0.034, 0.0385, -0.034, -0.232, 0.2, 0, 0.1),
            limb([0.024, -0.09, -0.2], [0.04, -0.14, -0.14], 0.031, 0.034, 2),
          ]),
          false,
          pad,
          1.4,
        ),
        cm,
        R,
      );
      M(tag(limb([0.036, -0.125, -0.165], [0.17, -0.42, 0.2], 0.039, 0.06), true, 0xffffff, 0.9), cm, R);
      this.ak.add(R);
    }
    {
      const L = this.left,
        G: THREE.BufferGeometry[] = [];
      for (let i = 0; i < 4; i++) {
        const z = -0.535 - i * 0.0245;
        G.push(
          cap([-0.004, -0.03, z], [0.03, -0.018, z - 0.003], 0.0118),
          cap([0.03, -0.018, z - 0.003], [0.034, 0.012, z - 0.006], 0.011),
          cap([0.034, 0.012, z - 0.006], [0.02, 0.033, z - 0.008], 0.0098),
        );
      }
      G.push(
        cap([-0.018, -0.03, -0.53], [-0.034, 0.002, -0.562], 0.0135),
        cap([-0.034, 0.002, -0.562], [-0.03, 0.022, -0.588], 0.0115),
        loft(
          [
            { y: -0.02, rx: 0.03, rz: 0.05, x: -0.004, z: -0.572 },
            { y: -0.04, rx: 0.032, rz: 0.052, x: -0.006, z: -0.566 },
            { y: -0.058, rx: 0.026, rz: 0.04, x: -0.01, z: -0.55 },
          ],
          12,
        ),
      );
      M(tag(strip(G), false, gv, 1.4), cm, L);
      M(
        tag(
          strip([
            bx(0.03, 0.012, 0.045, 0.004, -0.062, -0.57, 0.1, 0, 0.1),
            limb([-0.012, -0.045, -0.54], [-0.034, -0.09, -0.47], 0.031, 0.035, 2),
          ]),
          false,
          pad,
          1.4,
        ),
        cm,
        L,
      );
      M(tag(limb([-0.03, -0.078, -0.485], [-0.21, -0.43, -0.07], 0.04, 0.062), true, 0xffffff, 0.9), cm, L);
      M(
        tag(
          loft(
            [
              { y: 0.012, rx: 0.0535, rz: 0.0535 },
              { y: -0.03, rx: 0.0545, rz: 0.0545 },
            ],
            16,
            false,
          ),
          false,
          0xffd83a,
          1,
        ),
        cm,
        L,
      ).position.set(-0.118, -0.25, -0.28);
      L.children[L.children.length - 1].quaternion.setFromUnitVectors(
        new V3(0, -1, 0),
        new V3(-0.18, -0.352, 0.415).normalize(),
      );
      this.ak.add(L);
    }
    {
      const ol = 0x4f5636,
        t = this.tube,
        A = strip([
          cy(0.041, 0.041, 0.72, 22, 0, 0, -0.38, PI / 2),
          cy(0.046, 0.046, 0.03, 22, 0, 0, -0.74, PI / 2),
          cy(0.046, 0.046, 0.03, 22, 0, 0, -0.02, PI / 2),
          cy(0.037, 0.037, 0.26, 22, 0, 0, 0.12, PI / 2),
        ]);
      M(tag(A, false, ol, 1), gm, t);
      M(
        tag(
          strip([
            bx(0.006, 0.07, 0.05, 0, 0.075, -0.68),
            bx(0.03, 0.012, 0.05, 0, 0.046, -0.5),
            bx(0.004, 0.05, 0.03, 0, 0.07, -0.3),
            bx(0.02, 0.035, 0.07, 0, 0.05, -0.42),
          ]),
          false,
          0x1c1d1e,
          1,
        ),
        gm,
        t,
      );
      M(tag(strip([cy(0.0418, 0.0418, 0.03, 22, 0, 0, -0.6, PI / 2)]), false, 0xc9a227, 1), gm, t);
      const hd = (x: number, z: number, s: number) => {
        const G: THREE.BufferGeometry[] = [];
        for (let i = 0; i < 4; i++)
          G.push(
            cap([x - s * 0.02, -0.038, z - i * 0.024], [x + s * 0.03, -0.03, z - i * 0.024], 0.0125),
            cap([x + s * 0.03, -0.03, z - i * 0.024], [x + s * 0.044, 0.006, z - i * 0.024], 0.0115),
          );
        G.push(
          loft(
            [
              { y: -0.03, rx: 0.034, rz: 0.052, x, z: z - 0.036 },
              { y: -0.066, rx: 0.03, rz: 0.046, x, z: z - 0.03 },
            ],
            12,
          ),
          cap([x - s * 0.03, -0.035, z], [x - s * 0.046, 0.0, z - 0.03], 0.0135),
        );
        M(tag(strip(G), false, gv, 1.4), cm, t);
        M(
          tag(
            limb([x, -0.06, z - 0.02], [x - s * -0.0 + (s > 0 ? -0.2 : 0.12), -0.42, z + 0.36], 0.04, 0.062),
            true,
            0xffffff,
            0.9,
          ),
          cm,
          t,
        );
      };
      hd(0, -0.2, -1);
      hd(0, -0.52, 1);
      t.visible = false;
    }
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
