import * as THREE from 'three';
import { Box, Space } from './space';
import { clamp, rnd, rng } from './util';
import { Surf } from './tex';
/** Стіни з блоків. Поки стіна ціла, вона виглядає суцільною: візерунок рахується від місця в стіні, а не від блока. */
export interface Open {
  a: number;
  b: number;
  y0: number;
  y1: number;
}
export interface WallDef {
  x: number;
  z: number;
  axis: 'x' | 'z';
  len: number;
  h: number;
  out: 1 | -1;
  open?: Open[];
  outer: number;
  inner: number;
  soot?: number;
  ruin?: (u: number, y: number) => boolean;
  house?: number;
}
interface Block {
  i: number;
  a: number;
  b: number;
  row: number;
  wall: number;
  box: Box;
  alive: boolean;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  hp: number;
}
const MAX = 5600,
  DEB = 900,
  H = 0.25,
  L = 0.5,
  T = 0.26,
  m4 = new THREE.Matrix4(),
  q = new THREE.Quaternion(),
  v = new THREE.Vector3(),
  sc = new THREE.Vector3(),
  q0 = new THREE.Quaternion(),
  ax = new THREE.Vector3();

export function wallMaterial(P: Surf, B: Surf, W: THREE.Texture) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  const U: any = {
    tP: { value: P.map },
    nP: { value: P.normalMap },
    tB: { value: B.map },
    nB: { value: B.normalMap },
    tW: { value: W },
  };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\nattribute vec3 aHome,aSize;attribute vec4 aData;varying vec3 vH,vON,vT,vB;varying vec4 vD;`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>\nvON=normal;vD=aData;vH=aHome+position*aSize;vec3 tT=abs(normal.x)>.5?vec3(0.,0.,1.):vec3(1.,0.,0.);vec3 tB2=abs(normal.y)>.5?vec3(0.,0.,1.):vec3(0.,1.,0.);mat3 iR=mat3(instanceMatrix);vT=normalize(normalMatrix*(iR*(tT/aSize)));vB=normalize(normalMatrix*(iR*(tB2/aSize)));`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nuniform sampler2D tP,nP,tB,nB,tW;varying vec3 vH,vON,vT,vB;varying vec4 vD;
      vec3 gN;float gR;
      vec3 outer(float st,vec2 uv,float y,out float k){ vec3 pl=texture2D(tP,uv*.42).rgb;float big=texture2D(tP,uv*.071+.37).r*.6+texture2D(tP,uv*.19).r*.4;float low=smoothstep(1.1,.05,y);k=smoothstep(.60,.585,big-low*.07);
        vec3 c=vec3(.86,.86,.82);if(st<.5){c=mix(vec3(.15,.31,.46),c,smoothstep(.53,.545,y));}else if(st<1.5){k=1.;}else if(st<2.5)c=vec3(.74,.60,.36);else if(st<3.5)c=vec3(.80,.69,.45);else c=vec3(.42,.52,.50);
        return pl*c*mix(.62,1.,smoothstep(0.,1.2,y+big*.8)); }`,
      )
      .replace(
        '#include <map_fragment>',
        `
      vec2 uv=abs(vON.x)>.5?vH.zy:abs(vON.y)>.5?vH.xz:vH.xy; vec3 br=texture2D(tB,uv*.5).rgb; float o=vD.x<.5?vON.x:vD.x<1.5?-vON.x:vD.x<2.5?vON.z:-vON.z; float bk=1.; vec3 col=br; 
      if(o>.5){ vec3 c=outer(vD.y,uv,vH.y,bk); col=mix(c,br,bk); }
      else if(o<-.5){ float y=vH.y; if(vD.z<.5){ col=texture2D(tW,uv*.8).rgb; bk=0.; col*=smoothstep(.0,.3,y)*.4+.6; } else if(vD.z<1.5){ vec3 pl=texture2D(tP,uv*.42).rgb; col=pl*mix(vec3(.24,.44,.42),vec3(.80,.82,.76),smoothstep(1.49,1.5,y)); bk=0.; } }
      float soot=clamp(vD.w*(.55+.9*texture2D(tP,uv*.09).r)*smoothstep(-.6,2.6,vH.y+(texture2D(tP,uv*.13).r-.7)*5.),0.,1.); col=mix(col,vec3(.018,.016,.015),soot*.93);
      diffuseColor.rgb*=col; gN=mix(texture2D(nP,uv*.42).xyz,texture2D(nB,uv*.5).xyz,bk)*2.-1.; gR=mix(.93,.9,bk);`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gR;')
      .replace('#include <normal_fragment_maps>', 'normal=normalize(vT*gN.x+vB*gN.y+normal*gN.z);');
  };
  return m;
}
export class Blocks {
  mesh: THREE.InstancedMesh;
  deb: THREE.InstancedMesh;
  list: Block[] = [];
  walls: { def: WallDef; rows: Block[][]; total: number; gone: number }[] = [];
  n = 0;
  private home: Float32Array;
  private size: Float32Array;
  private data: Float32Array;
  private dh: THREE.InstancedBufferAttribute;
  private ds: THREE.InstancedBufferAttribute;
  private dd: THREE.InstancedBufferAttribute;
  D: {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    q: THREE.Quaternion;
    ax: THREE.Vector3;
    w: number;
    sx: number;
    sy: number;
    sz: number;
    live: boolean;
    on: boolean;
    wait: number;
    hit: boolean;
  }[] = [];
  di = 0;
  heap = new Map<number, number>();
  onBreak: (x: number, y: number, z: number, b: Block) => void = () => {};
  onLand: (x: number, y: number, z: number, v: number) => void = () => {};
  constructor(
    public space: Space,
    scene: THREE.Scene,
    mat: THREE.Material,
  ) {
    const geo = (n: number) => {
      const g = new THREE.BoxGeometry(1, 1, 1);
      const h = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3),
        s = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3),
        d = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
      g.setAttribute('aHome', h);
      g.setAttribute('aSize', s);
      g.setAttribute('aData', d);
      return { g, h, s, d };
    };
    const A = geo(MAX),
      B = geo(DEB);
    this.home = A.h.array as Float32Array;
    this.size = A.s.array as Float32Array;
    this.data = A.d.array as Float32Array;
    this.dh = B.h;
    this.ds = B.s;
    this.dd = B.d;
    this.mesh = new THREE.InstancedMesh(A.g, mat, MAX);
    this.deb = new THREE.InstancedMesh(B.g, mat, DEB);
    for (const m of [this.mesh, this.deb]) {
      m.frustumCulled = false;
      m.castShadow = m.receiveShadow = true;
      scene.add(m);
    }
    this.mesh.count = 0;
    this.deb.count = DEB;
    m4.makeScale(0, 0, 0);
    for (let i = 0; i < DEB; i++) {
      this.deb.setMatrixAt(i, m4);
      this.ds.setXYZ(i, 1, 1, 1);
      this.D.push({
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        q: new THREE.Quaternion(),
        ax: new THREE.Vector3(0, 1, 0),
        w: 0,
        sx: 1,
        sy: 1,
        sz: 1,
        live: false,
        on: false,
        wait: 0,
        hit: false,
      });
    }
  }
  wall(d: WallDef) {
    const rows: Block[][] = [],
      wi = this.walls.length,
      nr = Math.round(d.h / H);
    let total = 0;
    for (let r = 0; r < nr; r++) {
      const y0 = r * H,
        yc = y0 + H / 2,
        row: Block[] = [],
        cuts = (d.open || []).filter((o) => yc > o.y0 && yc < o.y1).sort((a, b) => a.a - b.a);
      let s = 0;
      const segs: [number, number][] = [];
      for (const c of cuts) {
        if (c.a > s) segs.push([s, c.a]);
        s = Math.max(s, c.b);
      }
      if (s < d.len) segs.push([s, d.len]);
      for (const [p, e] of segs) {
        let a = p;
        while (a < e - 0.01) {
          let b = Math.min(e, (Math.floor((a + (r % 2 ? 0.25 : 0)) / L + 1e-4) + 1) * L - (r % 2 ? 0.25 : 0));
          if (e - b < 0.13) b = e;
          const u = (a + b) / 2;
          if (!d.ruin || !d.ruin(u, yc)) {
            const w = b - a,
              X = d.axis === 'x' ? d.x + u : d.x,
              Z = d.axis === 'x' ? d.z : d.z + u,
              sx = d.axis === 'x' ? w : T,
              sz = d.axis === 'x' ? T : w,
              i = this.n++;
            if (i >= MAX) throw new Error('забагато блоків');
            const box = this.space.add({
                x0: X - sx / 2,
                x1: X + sx / 2,
                y0,
                y1: y0 + H,
                z0: Z - sz / 2,
                z1: Z + sz / 2,
                kind: d.outer === 1 ? 'brick' : 'plaster',
                see: false,
                shot: true,
                block: i,
              }),
              bl: Block = {
                i,
                a,
                b,
                row: r,
                wall: wi,
                box,
                alive: true,
                x: X,
                y: yc,
                z: Z,
                w: sx,
                h: H,
                d: sz,
                hp: 100,
              };
            this.list[i] = bl;
            row.push(bl);
            total++;
            this.home.set([X, yc, Z], i * 3);
            this.size.set([sx, H, sz], i * 3);
            this.data.set(
              [d.axis === 'x' ? (d.out > 0 ? 2 : 3) : d.out > 0 ? 0 : 1, d.outer, d.inner, d.soot || 0],
              i * 4,
            );
            this.mesh.setMatrixAt(i, m4.compose(v.set(X, yc, Z), q0, sc.set(sx, H, sz)));
          }
          a = b;
        }
      }
      rows.push(row);
    }
    this.walls.push({ def: d, rows, total, gone: 0 });
    this.mesh.count = this.n;
    return wi;
  }
  ready() {
    for (const k of ['aHome', 'aSize', 'aData']) (this.mesh.geometry.getAttribute(k) as any).needsUpdate = true;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  private kill(b: Block, ix: number, iy: number, iz: number, force: number, wait = 0) {
    if (!b.alive) return;
    b.alive = false;
    this.walls[b.wall].gone++;
    this.space.remove(b.box);
    this.mesh.setMatrixAt(b.i, m4.makeScale(0, 0, 0));
    this.mesh.instanceMatrix.needsUpdate = true;
    this.onBreak(b.x, b.y, b.z, b);
    const k = force > 3 && Math.random() < 0.5 ? 2 : 1;
    for (let n = 0; n < k; n++) {
      const i = this.di++ % DEB,
        D = this.D[i],
        f = k > 1 ? 0.5 : 1;
      let dx = b.x - ix,
        dy = b.y - iy + 0.35,
        dz = b.z - iz;
      const l = Math.hypot(dx, dy, dz) || 1;
      dx /= l;
      dy /= l;
      dz /= l;
      const p = (force * rnd(0.45, 1.15)) / (0.6 + l * 0.5);
      const lx = b.w > b.d;
      D.sx = b.w * (lx ? f : 1) * rnd(0.82, 0.98);
      D.sy = b.h * rnd(0.85, 1);
      D.sz = b.d * (lx ? 1 : f) * rnd(0.82, 0.98);
      D.x = b.x + (k > 1 && lx ? (n - 0.5) * b.w * 0.5 : 0);
      D.y = b.y;
      D.z = b.z + (k > 1 && !lx ? (n - 0.5) * b.d * 0.5 : 0);
      D.vx = dx * p + rnd(-0.5, 0.5);
      D.vy = dy * p + rnd(0, force * 0.22);
      D.vz = dz * p + rnd(-0.5, 0.5);
      D.q.identity();
      D.ax.set(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).normalize();
      D.w = rnd(1, 4) + force * 0.7;
      D.live = D.on = true;
      D.wait = wait;
      D.hit = false;
      this.dh.setXYZ(i, D.x, b.y, D.z);
      this.ds.setXYZ(i, D.sx, D.sy, D.sz);
      this.dd.setXYZW(i, this.data[b.i * 4], this.data[b.i * 4 + 1], this.data[b.i * 4 + 2], this.data[b.i * 4 + 3]);
    }
    this.dh.needsUpdate = this.ds.needsUpdate = this.dd.needsUpdate = true;
  }
  /** Вибух вириває блоки в радіусі, а потім падає те, що лишилося без опори. */
  blast(x: number, y: number, z: number, r: number, force: number) {
    const touched = new Set<number>(),
      out: Block[] = [];
    this.space.near(x, z, r + 0.5, (b) => {
      if (b.block === undefined) return;
      const k = this.list[b.block];
      if (!k.alive) return;
      const d = Math.hypot(k.x - x, (k.y - y) * 0.9, k.z - z) + rnd(-0.22, 0.3);
      if (d < r) out.push(k);
    });
    for (const k of out) {
      touched.add(k.wall);
      this.kill(k, x, y, z, force);
    }
    for (const w of touched) this.settle(w);
    return out.length;
  }
  chip(i: number, dmg: number, dx: number, dy: number, dz: number) {
    const b = this.list[i];
    if (!b?.alive) return false;
    b.hp -= dmg;
    if (b.hp > 0) return false;
    this.kill(b, b.x - dx, b.y - dy, b.z - dz, 2.2);
    this.settle(b.wall);
    return true;
  }
  settle(w: number) {
    const W = this.walls[w];
    let wait = 0.06;
    for (let r = 1; r < W.rows.length; r++) {
      const lo = W.rows[r - 1],
        row = W.rows[r],
        ok = row.map((b) => b.alive && lo.some((c) => c.alive && c.b > b.a + 0.04 && c.a < b.b - 0.04));
      for (let p = 0; p < 3; p++) {
        const was = ok.slice();
        row.forEach((b, i) => {
          if (!b.alive || was[i]) return;
          const l = row[i - 1],
            n = row[i + 1];
          if (
            (l && was[i - 1] && l.alive && Math.abs(l.b - b.a) < 0.03) ||
            (n && was[i + 1] && n.alive && Math.abs(n.a - b.b) < 0.03)
          )
            ok[i] = true;
        });
      }
      row.forEach((b, i) => {
        if (b.alive && !ok[i])
          this.kill(b, b.x + rnd(-0.2, 0.2), b.y + 0.5, b.z + rnd(-0.2, 0.2), 0.6, wait + Math.random() * 0.12);
      });
      wait += 0.03;
    }
  }
  share(house: number) {
    let t = 0,
      g = 0;
    for (const w of this.walls)
      if (w.def.house === house) {
        t += w.total;
        g += w.gone;
      }
    return t ? g / t : 0;
  }
  heapAt(x: number, z: number) {
    return this.heap.get(Math.floor(x * 2) * 4096 + Math.floor(z * 2)) || 0;
  }
  update(dt: number) {
    let any = false;
    for (let i = 0; i < DEB; i++) {
      const D = this.D[i];
      if (!D.on) continue;
      if (D.live) {
        if (D.wait > 0) {
          D.wait -= dt;
        } else {
          D.vy -= 12.5 * dt;
          D.x += D.vx * dt;
          D.y += D.vy * dt;
          D.z += D.vz * dt;
          D.q.premultiply(q.setFromAxisAngle(D.ax, D.w * dt));
          const e = Math.min(D.sx, D.sy, D.sz) * 0.42,
            fl = this.heapAt(D.x, D.z) + e;
          if (D.y < fl && D.vy < 0) {
            if (!D.hit) {
              D.hit = true;
              this.onLand(D.x, fl, D.z, -D.vy);
            }
            D.y = fl;
            if (D.vy < -1.6) {
              D.vy *= -0.24;
              D.vx *= 0.55;
              D.vz *= 0.55;
              D.w *= 0.6;
            } else {
              D.live = false;
              const k = Math.floor(D.x * 2) * 4096 + Math.floor(D.z * 2);
              this.heap.set(k, clamp((this.heap.get(k) || 0) + D.sx * D.sy * D.sz * 1.5, 0, 0.55));
              v.set(0, 1, 0).applyQuaternion(D.q);
              ax.copy(v).set(0, v.y > 0 ? 1 : -1, 0);
              q.setFromUnitVectors(v, ax);
              if (Math.abs(v.y) > 0.5) {
                q.slerp(q0, 0.25);
                D.q.premultiply(q);
              }
            }
          }
          if (D.live && Math.abs(D.vx) + Math.abs(D.vz) > 0.4) {
            const y = D.y;
            this.space.near(D.x, D.z, 0.12, (b) => {
              if (
                b.y1 < y - 0.05 ||
                b.y0 > y ||
                D.x < b.x0 - 0.1 ||
                D.x > b.x1 + 0.1 ||
                D.z < b.z0 - 0.1 ||
                D.z > b.z1 + 0.1
              )
                return;
              const px = Math.min(D.x - b.x0, b.x1 - D.x),
                pz = Math.min(D.z - b.z0, b.z1 - D.z);
              if (px < pz) {
                D.vx *= -0.3;
                D.x += D.vx * dt * 2;
              } else {
                D.vz *= -0.3;
                D.z += D.vz * dt * 2;
              }
            });
          }
        }
      } else D.on = false;
      this.deb.setMatrixAt(i, m4.compose(v.set(D.x, D.y, D.z), D.q, sc.set(D.sx, D.sy, D.sz)));
      any = true;
    }
    if (any) this.deb.instanceMatrix.needsUpdate = true;
  }
}
