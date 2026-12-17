import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Blocks, Open, WallDef, wallMaterial } from './blocks';
import { Space } from './space';
import * as X from './tex';
import { clamp, lerp, PI, rnd, rng, smooth, TAU } from './util';
type G = THREE.BufferGeometry;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const at = (g: G, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
  const m = new THREE.Matrix4().compose(
    V(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    V(1, 1, 1),
  );
  return g.applyMatrix4(m);
};
export const bx = (w: number, h: number, d: number, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) =>
  at(new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz);
export const cy = (r0: number, r1: number, h: number, n = 12, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) =>
  at(new THREE.CylinderGeometry(r0, r1, h, n), x, y, z, rx, ry, rz);
export const merge = (a: G[]) => {
  const b = a.map((g) => (g.index ? g.toNonIndexed() : g));
  for (const g of b)
    for (const k of Object.keys(g.attributes))
      if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
  return mergeGeometries(b, false)!;
};
/** Розгортка «коробкою»: візерунок однакового масштабу на будь-якій деталі. */
export const boxUV = (g: G, k = 1) => {
  const q = g.index ? g.toNonIndexed() : g,
    p = q.attributes.position,
    n = q.attributes.normal,
    u = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const x = Math.abs(n.getX(i)),
      y = Math.abs(n.getY(i)),
      z = Math.abs(n.getZ(i));
    if (x > y && x > z) {
      u[i * 2] = p.getZ(i) * k;
      u[i * 2 + 1] = p.getY(i) * k;
    } else if (y > z) {
      u[i * 2] = p.getX(i) * k;
      u[i * 2 + 1] = p.getZ(i) * k;
    } else {
      u[i * 2] = p.getX(i) * k;
      u[i * 2 + 1] = p.getY(i) * k;
    }
  }
  q.setAttribute('uv', new THREE.BufferAttribute(u, 2));
  return q;
};
const std = (s: X.Surf | null, o: any = {}) =>
  new THREE.MeshStandardMaterial({
    ...(s ? { map: s.map, normalMap: s.normalMap, roughnessMap: s.roughnessMap } : {}),
    roughness: 1,
    ...o,
  });

export interface Roof {
  g: THREE.Group;
  house: number;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  fall: number;
  v: number;
  lim: number;
}
export interface Win {
  m: THREE.Object3D;
  x: number;
  y: number;
  z: number;
  r: number;
  on: boolean;
}
export interface Brk {
  x: number;
  z: number;
  r: number;
  box: any;
  hide: () => void;
  on: boolean;
  h: number;
  w: number;
  ax: 'x' | 'z';
  col: number;
}
export class World {
  space = new Space();
  blocks: Blocks;
  roofs: Roof[] = [];
  wins: Win[] = [];
  brk: Brk[] = [];
  mats: Record<string, THREE.Material> = {};
  tex: Record<string, any> = {};
  time = { value: 0 };
  dawn = { value: 0 };
  flash = { value: 0 };
  flashDir = { value: V(0, 0.05, -1) };
  moon: THREE.DirectionalLight;
  flare: THREE.SpotLight;
  hemi: THREE.HemisphereLight;
  fires: { l: THREE.PointLight; i: number; x: number; y: number; z: number }[] = [];
  sky: THREE.Mesh;
  flames: THREE.InstancedMesh;
  van: THREE.Group;
  head = new THREE.MeshStandardMaterial({ color: 0xc9cfcb, emissive: 0xfff0d0, emissiveIntensity: 0, roughness: 0.3 });
  lamp: THREE.PointLight;
  fog: THREE.FogExp2;
  constructor(public scene: THREE.Scene) {
    this.fog = scene.fog = new THREE.FogExp2(0x0b1220, 0.014);
  }
  /** Будується кроками, щоб заставка не завмирала. */
  *build(): Generator<number> {
    const S = this.scene,
      T = this.tex;
    T.mud = X.mud();
    yield 0.06;
    T.grass = X.grass();
    yield 0.12;
    T.plaster = X.plaster();
    yield 0.2;
    T.brick = X.brick();
    yield 0.28;
    T.paper = X.paper();
    T.planks = X.planks();
    yield 0.36;
    T.slate = X.slate();
    yield 0.42;
    T.metal = X.metal();
    yield 0.46;
    T.concrete = X.concrete();
    T.bark = X.bark();
    yield 0.52;
    T.puff = X.puff();
    T.glow = X.glow();
    T.star = X.star();
    T.hole = X.hole();
    T.scorch = X.scorch();
    T.mosaic = X.mosaic();
    yield 0.56;
    const M = this.mats;
    M.wood = std(T.planks, { color: 0x9a8d80 });
    M.blue = std(T.planks, { color: 0x3f78a8 });
    M.green = std(T.planks, { color: 0x4f7a62 });
    M.slate = std(T.slate, { color: 0xa9adab, side: 2 });
    M.concrete = std(T.concrete, { color: 0xb4b2aa });
    M.bark = std(T.bark, { color: 0x8a7f74 });
    M.rust = std(T.metal, { color: 0x6a5348, metalness: 0.35 });
    M.steel = std(T.metal, { color: 0x8d989c, metalness: 0.6 });
    M.white = std(T.metal, { color: 0xc9cfcb });
    M.glass = new THREE.MeshStandardMaterial({
      color: 0x0c1418,
      roughness: 0.06,
      metalness: 0.2,
      transparent: true,
      opacity: 0.72,
    });
    M.dark = new THREE.MeshStandardMaterial({ color: 0x0b0c0d, roughness: 0.9 });
    M.sand = std(T.concrete, { color: 0x9a8c6a });
    M.cloth = std(null, { color: 0x6b5a48 });
    this.blocks = new Blocks(this.space, S, wallMaterial(T.plaster, T.brick, T.paper.map));
    this.lights();
    this.makeSky();
    this.ground();
    yield 0.62;
    this.houses();
    yield 0.7;
    this.props();
    yield 0.78;
    this.trees();
    yield 0.84;
    this.far();
    this.fire();
    this.blocks.ready();
    yield 0.88;
  }
  lights() {
    const S = this.scene;
    this.hemi = new THREE.HemisphereLight(0x3d567e, 0x1c1510, 1);
    S.add(this.hemi);
    const m = (this.moon = new THREE.DirectionalLight(0x9dbbe8, 1.25));
    m.castShadow = true;
    m.shadow.mapSize.set(2048, 2048);
    const c = m.shadow.camera;
    c.left = -34;
    c.right = 34;
    c.top = 34;
    c.bottom = -34;
    c.near = 1;
    c.far = 120;
    m.shadow.bias = -0.0006;
    m.shadow.normalBias = 0.035;
    m.shadow.radius = 3;
    S.add(m, m.target);
    const f = (this.flare = new THREE.SpotLight(0xffe2b0, 0, 0, 1.2, 0.4, 0));
    f.castShadow = true;
    f.shadow.mapSize.set(1024, 1024);
    f.shadow.camera.near = 4;
    f.shadow.camera.far = 150;
    f.shadow.bias = -0.0012;
    f.shadow.normalBias = 0.05;
    f.position.set(6, 60, -50);
    f.target.position.set(0, 0, -40);
    f.shadow.autoUpdate = false;
    f.shadow.needsUpdate = true;
    S.add(f, f.target);
  }
  makeSky() {
    const u = {
      uT: this.time,
      uD: this.dawn,
      uF: this.flash,
      uFD: this.flashDir,
      uM: { value: V(0.42, 0.46, -0.78).normalize() },
    };
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: u,
      vertexShader:
        'varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.);gl_Position=p.xyww;}',
      fragmentShader: `varying vec3 d;uniform float uT,uD,uF;uniform vec3 uM,uFD;
      float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}float F(vec2 p){float a=0.,s=.5;for(int i=0;i<5;i++){a+=n(p)*s;p=p*2.03+7.1;s*=.5;}return a;}
      void main(){ vec3 v=normalize(d);float y=max(v.y,0.);float az=dot(normalize(v.xz),vec2(.22,-.975));
        vec3 c=mix(vec3(.020,.036,.070),vec3(.004,.009,.024),smoothstep(0.,.65,y));
        vec3 dw=mix(mix(vec3(1.15,.42,.13),vec3(.62,.34,.30),smoothstep(0.,.13,y)),vec3(.10,.17,.30),smoothstep(.08,.5,y));float e=pow(max(az*.5+.5,0.),3.5);c=mix(c,dw*mix(.22,1.,e),uD);
        c+=vec3(.62,.20,.05)*pow(max(dot(normalize(v.xz),vec2(.75,-.66)),0.),10.)*exp(-y*9.)*.20*(1.-uD);
        vec2 g=v.xz/(v.y+.14);float cl=F(g*.9+vec2(uT*.006,0.)),cov=smoothstep(.42,.74,cl);
        vec3 sp=normalize(v)*170.;vec2 sq=vec2(atan(v.x,v.z)*110.*sqrt(1.-v.y*v.y),v.y*130.);float st=step(.9955,h(floor(sq)))*pow(max(1.-length(fract(sq)-.5)*3.4,0.),2.)*1.6*(.5+.5*sin(uT*2.+h(floor(sq)+3.)*40.));c+=st*vec3(.7,.8,1.)*smoothstep(.02,.3,y)*(1.-cov)*(1.-uD)*.8;
        float m=dot(v,uM);float disc=smoothstep(.99945,.9996,m);c+=disc*vec3(1.5,1.6,1.75)*(.72+.28*n(v.xy*90.))*(1.-cov*.75)*(1.-uD*.8);c+=vec3(.16,.24,.42)*(pow(max(m,0.),90.)*.9+pow(max(m,0.),12.)*.18)*(1.-uD);
        vec3 cc=mix(vec3(.011,.018,.034)+vec3(.05,.075,.12)*pow(max(m,0.),7.),mix(vec3(.16,.17,.24),vec3(1.0,.42,.22),e*smoothstep(.55,.05,y)),uD);c=mix(c,cc,cov*.88*smoothstep(.0,.12,y));
        float q=max(dot(v,uFD),0.);c+=uF*vec3(1.,.62,.34)*(pow(q,14.)*.9+pow(q,3.)*.10*cov);gl_FragColor=vec4(c,1.);}`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), mat);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -10;
    this.scene.add(this.sky);
  }
  ground() {
    const T = this.tex,
      m = std(T.mud),
      U = { uT: this.time, tG: { value: T.grass.map }, nG: { value: T.grass.normalMap } };
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, U);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 wP;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nwP=(modelMatrix*vec4(position,1.)).xyz;');
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying vec3 wP;uniform sampler2D tG,nG;uniform float uT;float gW,gP,gO;',
        )
        .replace(
          '#include <map_pars_fragment>',
          '#include <map_pars_fragment>\nfloat lo(vec2 p){return pow(texture2D(map,p).g,.4545);}',
        )
        .replace(
          '#include <opaque_fragment>',
          'outgoingLight=min(outgoingLight,vec3(3.2));\n#include <opaque_fragment>',
        )
        .replace(
          '#include <map_fragment>',
          `vec2 q=vec2(wP.x,-wP.z);float big=lo(q*.021)*.55+lo(q*.083+.3)*.45;float cx=sin(wP.z*.045)*.5;float ax=abs(wP.x-cx);gW=smoothstep(4.2,2.7,ax+(big-.27)*9.);float yard=smoothstep(.27,.33,big)*.7;gW=max(gW,yard*step(4.,ax));
          float rut=smoothstep(.55,.0,abs(ax-1.05))*smoothstep(3.4,2.8,ax);gP=smoothstep(.252,.236,lo(q*.047+.61)*.62+lo(q*.16)*.38-rut*.022)*gW*smoothstep(5.,3.,ax);
          vec3 a=texture2D(map,q*.31).rgb,b=texture2D(tG,q*.36).rgb;vec3 c=mix(b,a*(1.-rut*.32),gW);c*=.55+big*1.7;c=mix(c,vec3(.020,.019,.017),gP*.86);diffuseColor.rgb*=c;`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          'float roughnessFactor=mix(mix(.97,texture2D(roughnessMap,q*.31).g,gW),.035,gP);',
        )
        .replace(
          '#include <normal_fragment_maps>',
          'vec3 mN=mix(texture2D(nG,q*.36).xyz,texture2D(normalMap,q*.31).xyz,gW)*2.-1.;mN.xy*=(1.-gP);mN.xy+=gP*.05*vec2(sin(q.x*9.+uT*1.3+sin(q.y*7.)),cos(q.y*11.-uT*1.1+sin(q.x*6.)));normal=normalize(mat3(viewMatrix)*normalize(vec3(mN.x,mN.z,-mN.y)));',
        );
    };
    const g = new THREE.Mesh(at(new THREE.PlaneGeometry(420, 420, 1, 1), 0, 0, 0, -PI / 2), m);
    g.position.z = -60;
    g.receiveShadow = true;
    this.scene.add(g);
    this.mats.ground = m;
    // Суха трава пучками вздовж парканів і дворів
    const R = rng(4),
      bl: G[] = [];
    for (let i = 0; i < 11; i++) {
      const a = R() * TAU,
        h = 0.28 + R() * 0.42,
        w = 0.012 + R() * 0.014,
        l = 0.1 + R() * 0.22,
        r = R() * 0.16,
        p = new THREE.BufferGeometry(),
        c = Math.cos(a),
        s = Math.sin(a),
        x = c * r,
        z = s * r;
      p.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(
          [
            x - s * w,
            0,
            z + c * w,
            x + s * w,
            0,
            z - c * w,
            x + c * l * 0.4 + s * w * 0.7,
            h * 0.6,
            z + s * l * 0.4 - c * w * 0.7,
            x - s * w,
            0,
            z + c * w,
            x + c * l * 0.4 + s * w * 0.7,
            h * 0.6,
            z + s * l * 0.4 - c * w * 0.7,
            x + c * l,
            h,
            z + s * l,
          ],
          3,
        ),
      );
      p.setAttribute(
        'normal',
        new THREE.Float32BufferAttribute(
          Array(6)
            .fill([c * 0.3, 0.9, s * 0.3])
            .flat(),
          3,
        ),
      );
      bl.push(p);
    }
    const gm = new THREE.MeshStandardMaterial({ color: 0xa39668, roughness: 1, side: 2 });
    gm.onBeforeCompile = (s) => {
      s.uniforms.uT = this.time;
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uT;')
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvec4 iw=instanceMatrix*vec4(0.,0.,0.,1.);transformed.xz+=vec2(sin(uT*1.7+iw.x*.6+iw.z*.4),cos(uT*1.3+iw.z*.5))*position.y*position.y*.16;',
        );
      s.fragmentShader = s.fragmentShader.replace(
        '#include <normal_fragment_begin>',
        '#include <normal_fragment_begin>\nnormal=normalize(mat3(viewMatrix)*vec3(0.,1.,.15));',
      );
    };
    const N = 3000,
      im = new THREE.InstancedMesh(mergeGeometries(bl)!, gm, N),
      o = new THREE.Object3D(),
      col = new THREE.Color();
    let k = 0;
    for (let i = 0; i < 12000 && k < N; i++) {
      const z = 14 - R() * 126,
        side = R() < 0.5 ? -1 : 1,
        x = side * (3.6 + R() ** 1.6 * 20);
      if (Math.abs(x) < 5 && R() < 0.55) continue;
      if (this.inside(x, z)) continue;
      o.position.set(x, 0, z);
      o.rotation.y = R() * TAU;
      const s = 0.6 + R() * 0.9;
      o.scale.set(s, s * (0.7 + R() * 0.6), s);
      o.updateMatrix();
      im.setMatrixAt(k, o.matrix);
      im.setColorAt(k, col.setRGB(0.55 + R() * 0.45, 0.5 + R() * 0.42, 0.38 + R() * 0.3));
      k++;
    }
    im.count = k;
    im.receiveShadow = true;
    im.frustumCulled = false;
    this.scene.add(im);
  }
  lots = [
    [-13, -16, 9, 7],
    [14, -25, 8, 7],
    [-12, -53, 8, 8],
    [12.8, -50, 9, 8],
    [13.5, -74, 8, 7],
    [-2, -98, 20, 12],
    [-7.2, -3.4, 2.6, 4.4],
  ];
  inside(x: number, z: number) {
    return this.lots.some((l) => Math.abs(x - l[0]) < l[2] / 2 + 0.2 && Math.abs(z - l[1]) < l[3] / 2 + 0.2);
  }
  add(g: G, m: THREE.Material, p?: THREE.Object3D, uv = 1) {
    const e = new THREE.Mesh(uv ? boxUV(g, uv) : g, m);
    e.castShadow = e.receiveShadow = true;
    (p || this.scene).add(e);
    return e;
  }
  window(x: number, y: number, z: number, w: number, h: number, ax: 'x' | 'z', mat: THREE.Material, broken = false) {
    const g = new THREE.Group(),
      f = 0.075,
      fr: G[] = [
        bx(w + f * 2, f, 0.14, 0, h / 2 + f / 2),
        bx(w + f * 2, f, 0.2, 0, -h / 2 - f / 2, 0.02),
        bx(f, h, 0.14, -w / 2 - f / 2),
        bx(f, h, 0.14, w / 2 + f / 2),
        bx(0.05, h, 0.06, 0, 0),
        bx(w, 0.05, 0.06, 0, h * 0.18),
      ];
    fr.push(
      bx(w + 0.5, 0.1, 0.06, 0, h / 2 + 0.2, 0.16),
      bx(0.13, h + 0.3, 0.05, -w / 2 - 0.17, 0, 0.15),
      bx(0.13, h + 0.3, 0.05, w / 2 + 0.17, 0, 0.15),
      at(new THREE.ConeGeometry(0.2, 0.16, 4), 0, h / 2 + 0.31, 0.16, 0, PI / 4),
      bx(w + 0.4, 0.09, 0.1, 0, -h / 2 - 0.17, 0.16),
    );
    for (const s of [-1, 1])
      for (let i = 0; i < 3; i++)
        fr.push(bx(0.075, 0.075, 0.07, s * (w / 2 + 0.17), (i - 1) * h * 0.36, 0.17, 0, 0, PI / 4));
    this.add(merge(fr), mat, g);
    if (!broken) {
      const gl = new THREE.Mesh(new THREE.PlaneGeometry(w, h), this.mats.glass);
      gl.name = 'glass';
      g.add(gl);
    }
    g.position.set(x, y, z);
    if (ax === 'z') g.rotation.y = x < 0 === Math.abs(x) > 0 ? PI / 2 : -PI / 2;
    this.scene.add(g);
    this.wins.push({ m: g, x, y, z, r: Math.max(w, h) / 2 + 0.3, on: true });
    return g;
  }
  house(
    id: number,
    cx: number,
    cz: number,
    w: number,
    d: number,
    h: number,
    o: {
      outer: number;
      inner: number;
      soot?: number;
      S?: Open[];
      N?: Open[];
      E?: Open[];
      W?: Open[];
      ruin?: (s: string) => WallDef['ruin'];
      mid?: boolean;
    },
  ) {
    const B = this.blocks,
      a = { h, outer: o.outer, inner: o.inner, soot: o.soot || 0, house: id },
      t = 0.26,
      rr = (s: string) => (o.ruin ? { ruin: o.ruin(s) } : {});
    B.wall({ ...a, x: cx - w / 2, z: cz + d / 2 - t / 2, axis: 'x', len: w, out: 1, open: o.S, ...rr('S') });
    B.wall({ ...a, x: cx - w / 2, z: cz - d / 2 + t / 2, axis: 'x', len: w, out: -1, open: o.N, ...rr('N') });
    B.wall({
      ...a,
      x: cx + w / 2 - t / 2,
      z: cz - d / 2 + t,
      axis: 'z',
      len: d - 2 * t,
      out: 1,
      open: o.E,
      ...rr('E'),
    });
    B.wall({
      ...a,
      x: cx - w / 2 + t / 2,
      z: cz - d / 2 + t,
      axis: 'z',
      len: d - 2 * t,
      out: -1,
      open: o.W,
      ...rr('W'),
    });
    this.add(bx(w - 0.3, 0.06, d - 0.3, cx, 0.03, cz), this.mats.wood, undefined, 0.5);
  }
  gable(
    id: number,
    cx: number,
    cz: number,
    w: number,
    d: number,
    h: number,
    rise: number,
    along: 'x' | 'z',
    gm: THREE.Material,
  ) {
    const g = new THREE.Group(),
      L = along === 'x' ? w : d,
      D = along === 'x' ? d : w,
      ov = 0.5,
      sl = Math.atan2(rise, D / 2),
      len = Math.hypot(rise, D / 2) + ov,
      parts: G[] = [];
    for (const s of [-1, 1]) {
      const p = new THREE.BoxGeometry(L + ov * 1.6, 0.05, len, 1, 1, 1);
      const uv = p.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * (L + 1)) / 1.6, (uv.getY(i) * len) / 1.75);
      at(p, 0, rise / 2 - (ov / 2) * Math.sin(sl) + 0.05, s * (D / 4 + (ov / 2) * Math.cos(sl)), s * sl);
      parts.push(p);
    }
    this.add(merge(parts), this.mats.slate, g, 0);
    this.add(cy(0.1, 0.1, L + ov * 1.6, 8, 0, rise + 0.07, 0, 0, 0, PI / 2), this.mats.slate, g, 1);
    const tri = new THREE.Shape();
    tri.moveTo(-D / 2, 0);
    tri.lineTo(D / 2, 0);
    tri.lineTo(0, rise);
    tri.closePath();
    const ge: G[] = [];
    for (const s of [-1, 1])
      ge.push(
        at(new THREE.ExtrudeGeometry(tri, { depth: 0.08, bevelEnabled: false }), s * (L / 2 - 0.08), 0, 0, 0, PI / 2),
      );
    this.add(merge(ge), gm, g, 0.7);
    const raf: G[] = [];
    for (let i = 0; i <= Math.round(L / 1.1); i++)
      for (const s of [-1, 1])
        raf.push(at(new THREE.BoxGeometry(0.07, 0.12, len), -L / 2 + i * 1.1, rise / 2 - 0.1, (s * D) / 4, s * sl));
    raf.push(bx(L, 0.1, 0.1, 0, 0, -D / 2 + 0.1), bx(L, 0.1, 0.1, 0, 0, D / 2 - 0.1));
    this.add(merge(raf), this.mats.wood, g);
    if (along === 'z') g.rotation.y = PI / 2;
    g.position.set(cx, h, cz);
    this.scene.add(g);
    this.roofs.push({ g, house: id, x: cx, z: cz, w, d, h, fall: -1, v: 0, lim: 0.2 });
    return g;
  }
  houses() {
    const M = this.mats,
      win = (a: number, w = 1.1): Open => ({ a, b: a + w, y0: 0.95, y1: 2.2 }),
      door = (a: number, w = 1): Open => ({ a, b: a + w, y0: -1, y1: 2.1 });
    // 1. Біла хата: цвіт шпалер усередині, блакитні наличники
    this.house(1, -13, -16, 9, 7, 2.75, {
      outer: 0,
      inner: 0,
      S: [win(1.6), win(5.9)],
      E: [win(1.1), door(3.2), win(4.9)],
      W: [win(2.5)],
      N: [win(4)],
    });
    for (const x of [-15.35, -11.05]) this.window(x, 1.575, -12.6, 1.1, 1.25, 'x', M.blue);
    for (const z of [-17.6, -13.8]) {
      const g = this.window(-8.6, 1.575, z, 1.1, 1.25, 'z', M.blue);
      g.rotation.y = PI / 2;
    }
    this.gable(1, -13, -16, 9, 7, 2.75, 2.5, 'z', M.blue);
    {
      const d = this.add(bx(0.06, 2.05, 0.95, -8.62, 1.05, -15.54), M.blue);
      this.space.box(-8.62, 0, -15.54, 0.2, 2.1, 1, 'wood', { see: true, shot: false });
      void d;
      this.add(bx(1.2, 0.16, 1.6, -7.95, 0.08, -15.5), M.concrete);
      this.space.box(-7.95, 0, -15.5, 1.2, 0.16, 1.6);
    }
    // 2. Згорілий цегляний дім, у ньому ще горить
    const R = rng(17),
      nz = (s: string) => {
        const k = s.charCodeAt(0);
        return (u: number, y: number) =>
          y >
          1.35 + Math.sin(u * 1.3 + k) * 0.75 + Math.sin(u * 3.1 + k * 2) * 0.35 + (s === 'N' || s === 'E' ? 0.9 : 0);
      };
    this.house(2, 14, -25, 8, 7, 3, {
      outer: 1,
      inner: 2,
      soot: 1.15,
      S: [win(1.4), win(5)],
      W: [win(1), door(3.3), win(5)],
      E: [win(2.6)],
      N: [win(3)],
      ruin: nz,
    });
    const beams: G[] = [];
    for (let i = 0; i < 7; i++)
      beams.push(
        bx(0.16, 0.16, 3 + R() * 3, 11.5 + R() * 5, 0.5 + R() * 1.1, -27 + R() * 4, (R() - 0.5) * 0.9, R() * TAU),
      );
    this.add(merge(beams), new THREE.MeshStandardMaterial({ color: 0x0d0b0a, roughness: 0.9 }));
    // 3. Вохристий дім на перехресті: тут сидить кулемет
    this.house(3, -12, -53, 8, 8, 2.75, {
      outer: 2,
      inner: 0,
      soot: 0.12,
      S: [win(1.2), win(5.4, 1.35)],
      E: [win(1.3), win(4.9)],
      W: [door(3)],
      N: [win(3)],
    });
    this.window(-14.25, 1.575, -49.1, 1.1, 1.25, 'x', M.green);
    for (const z of [-55.15 + 0.3, -51.2]) {
      const g = this.window(-8.1, 1.575, z, 1.1, 1.25, 'z', M.green);
      g.rotation.y = PI / 2;
    }
    this.gable(3, -12, -53, 8, 8, 2.75, 2.7, 'z', M.wood);
    // 4. Крамниця
    this.house(4, 12.8, -50, 9, 8, 3.25, {
      outer: 4,
      inner: 1,
      soot: 0.1,
      W: [{ a: 0.9, b: 2.9, y0: 0.9, y1: 2.4 }, door(3.5, 1.2), { a: 5, b: 7, y0: 0.9, y1: 2.4 }],
      S: [win(2), win(5.8)],
      N: [door(6)],
      E: [],
    });
    {
      const g = new THREE.Group();
      this.add(bx(9.7, 0.22, 8.7, 0, 0.11, 0), M.concrete, g, 0.4);
      this.add(
        merge([
          bx(9.7, 0.3, 0.16, 0, 0.36, 4.27),
          bx(9.7, 0.3, 0.16, 0, 0.36, -4.27),
          bx(0.16, 0.3, 8.7, -4.77, 0.36),
          bx(0.16, 0.3, 8.7, 4.77, 0.36),
        ]),
        M.steel,
        g,
        0.5,
      );
      g.position.set(12.8, 3.25, -50);
      this.scene.add(g);
      this.roofs.push({ g, house: 4, x: 12.8, z: -50, w: 9, d: 8, h: 3.25, fall: -1, v: 0, lim: 0.24 });
      const sg = X.canvasTex(1024, 160, (c) => {
        c.fillStyle = '#27566b';
        c.fillRect(0, 0, 1024, 160);
        c.fillStyle = '#e9e4d2';
        c.font = '700 112px Geo,Arial';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText('ПРОДУКТИ', 512, 88);
        const q = rng(9);
        for (let i = 0; i < 700; i++) {
          c.fillStyle = `rgba(${(40 + q() * 60) | 0},${(30 + q() * 40) | 0},${(20 + q() * 20) | 0},${q() * 0.5})`;
          c.fillRect(q() * 1024, q() * 160, 2 + q() * 14, 1 + q() * 5);
        }
      });
      const s = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.66, 4.6),
        [0, 1, 2, 3, 4, 5].map((i) => (i === 1 ? std(null, { map: sg, roughness: 0.6 }) : (M.steel as any))),
      );
      s.position.set(8.2, 2.83, -50);
      s.castShadow = true;
      this.scene.add(s);
      this.wins.push({ m: s, x: 8.3, y: 2.8, z: -50, r: 1.2, on: true });
      const bars: G[] = [];
      for (const z of [-52.35 + 0.25, -48.05 + 0.05]) {
        for (let i = 0; i < 9; i++) bars.push(cy(0.012, 0.012, 1.5, 5, 8.22, 1.65, z - 0.9 + i * 0.225));
        bars.push(bx(0.02, 0.03, 2, 8.22, 1.2, z), bx(0.02, 0.03, 2, 8.22, 2.1, z));
      }
      this.add(merge(bars), M.steel);
    }
    // 5. Розбита хата праворуч
    this.house(5, 13.5, -74, 8, 7, 2.75, {
      outer: 3,
      inner: 0,
      soot: 0.35,
      W: [win(1), door(3), win(4.8)],
      S: [win(1.5), win(5)],
      N: [win(3)],
      E: [win(2.5)],
      ruin: (s) =>
        s === 'W' || s === 'S'
          ? (u, y) => y > 1 + Math.abs((s === 'S' ? 8 - u : u) - 6.2) * 0.62 + Math.sin(u * 4) * 0.22
          : undefined,
    });
    // 6. Клуб у кінці вулиці: там підвал із пораненим
    const B = this.blocks;
    B.wall({
      x: -12,
      z: -92.13,
      axis: 'x',
      len: 20,
      h: 4.5,
      out: 1,
      outer: 3,
      inner: 1,
      soot: 0.08,
      house: 6,
      open: [
        { a: 1.6, b: 3, y0: 1, y1: 3 },
        { a: 4.6, b: 6, y0: 1, y1: 3 },
        { a: 9, b: 11, y0: -1, y1: 2.5 },
        { a: 14, b: 15.4, y0: 1, y1: 3 },
        { a: 17, b: 18.4, y0: 1, y1: 3 },
      ],
    });
    const sol = (
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      code: number,
      st: number,
      inn: number,
      kind = 'plaster',
    ) => {
      this.solid(x, y, z, w, h, d, code, st, inn);
      this.space.box(x, y, z, w, h, d, kind);
    };
    sol(-11.87, 0, -98.2, 0.26, 4.5, 11.8, 1, 3, 1);
    sol(7.87, 0, -98.2, 0.26, 4.5, 11.8, 0, 3, 1);
    sol(-2, 0, -103.9, 20, 4.5, 0.26, 3, 3, 1);
    sol(-5.9, 0, -96.6, 11.8, 4.5, 0.2, 2, 4, 1);
    sol(4.5, 0, -96.6, 6.6, 4.5, 0.2, 2, 4, 1);
    this.solid(0.6, 2.3, -96.6, 1.2, 2.2, 0.2, 2, 4, 1);
    sol(3.1, 0, -100.2, 0.2, 4.5, 7.2, 0, 1, 1);
    this.add(bx(20, 0.06, 12, -2, 0.03, -98), M.concrete, undefined, 0.4);
    this.gable(6, -2, -98, 20, 12, 4.5, 3, 'x', M.wood);
    this.roofs[this.roofs.length - 1].lim = 9;
    this.add(bx(19.6, 0.14, 11.6, -2, 4.45, -98), M.wood, undefined, 0.5);
    const col: G[] = [];
    for (const x of [-6.4, -3.6, -0.4, 2.4]) {
      col.push(
        cy(0.24, 0.3, 3.9, 16, x, 2.15, -89.7),
        bx(0.75, 0.2, 0.75, x, 0.2, -89.7),
        bx(0.7, 0.22, 0.7, x, 4.15, -89.7),
      );
      this.space.box(x, 0, -89.7, 0.6, 4.3, 0.6, 'stone');
    }
    col.push(bx(10.6, 0.42, 2.9, -2, 4.46, -90.7), bx(10.4, 0.12, 3.4, -2, 0.06, -90.4));
    const pd = new THREE.Shape();
    pd.moveTo(-5.3, 0);
    pd.lineTo(5.3, 0);
    pd.lineTo(0, 1.6);
    col.push(at(new THREE.ExtrudeGeometry(pd, { depth: 2.6, bevelEnabled: false }), -2, 4.67, -92));
    this.add(merge(col), std(this.tex.plaster, { color: 0xcfc8b4 }), undefined, 0.4);
    const ct = X.canvasTex(1024, 128, (c) => {
      c.clearRect(0, 0, 1024, 128);
      c.fillStyle = '#3a2f26';
      c.font = '700 74px Geo,Arial';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      (c as any).letterSpacing = '14px';
      c.fillText('БУДИНОК КУЛЬТУРИ', 512, 68);
    });
    const cm = new THREE.Mesh(
      new THREE.PlaneGeometry(6.6, 0.82),
      std(null, { map: ct, transparent: true, alphaTest: 0.3 }),
    );
    cm.position.set(-2, 4.98, -89.36);
    this.scene.add(cm);
    for (const x of [-9.7, -6.7, 2.7, 5.7]) this.window(x, 2, -92.02, 1.4, 2, 'x', M.white, x === 2.7);
  }
  solid(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    code: number,
    st: number,
    inn: number,
    soot = 0,
  ) {
    const B: any = this.blocks,
      i = B.n++;
    B.list[i] = { alive: false, i };
    B.home.set([x, y + h / 2, z], i * 3);
    B.size.set([w, h, d], i * 3);
    B.data.set([code, st, inn, soot], i * 4);
    B.mesh.setMatrixAt(i, new THREE.Matrix4().compose(V(x, y + h / 2, z), new THREE.Quaternion(), V(w, h, d)));
    B.mesh.count = B.n;
  }
  fence(x: number, z0: number, z1: number, mat: THREE.Material, h = 1.5, gaps: [number, number][] = []) {
    const R = rng(Math.round(x * 31 + z0));
    for (let z = z0; z > z1 + 0.5; z -= 2.2) {
      if (gaps.some((g) => z < g[0] && z > g[1])) continue;
      const p: G[] = [
        bx(0.1, h + 0.1, 0.1, 0, h / 2, 0),
        bx(0.045, 0.09, 2.2, 0.04, h * 0.28, -1.1),
        bx(0.045, 0.09, 2.2, 0.04, h * 0.78, -1.1),
      ];
      for (let i = 0; i < 14; i++) {
        if (R() < 0.07) continue;
        const H = h * (0.94 + R() * 0.1);
        p.push(bx(0.022, H, 0.135, -0.01, H / 2 + 0.05, -0.11 - i * 0.153, (R() - 0.5) * 0.05, 0, (R() - 0.5) * 0.05));
      }
      const m = this.add(merge(p), mat, undefined, 0.8);
      m.position.set(x, 0, z);
      m.rotation.z = (R() - 0.5) * 0.09;
      const b = this.space.add({
        x0: x - 0.08,
        x1: x + 0.08,
        y0: 0,
        y1: h,
        z0: z - 2.2,
        z1: z,
        kind: 'wood',
        see: true,
        shot: false,
      });
      const k: Brk = {
        x,
        z: z - 1.1,
        r: 1.1,
        box: b,
        on: true,
        h,
        w: 2.2,
        ax: 'z',
        col: (mat as any).color.getHex(),
        hide: () => {
          m.visible = false;
        },
      };
      this.brk.push(k);
    }
  }
  gate(x: number, z: number, w: number, col: string) {
    const t = X.canvasTex(512, 320, (c) => {
      c.fillStyle = col;
      c.fillRect(0, 0, 512, 320);
      c.strokeStyle = '#e8e2cf';
      c.lineWidth = 7;
      for (const s of [0, 256]) {
        c.strokeRect(s + 14, 14, 228, 292);
        c.beginPath();
        c.moveTo(s + 128, 26);
        c.lineTo(s + 228, 160);
        c.lineTo(s + 128, 294);
        c.lineTo(s + 28, 160);
        c.closePath();
        c.stroke();
      }
      c.fillStyle = '#e8e2cf';
      for (const [x, f] of [
        [128, 1],
        [384, -1],
      ]) {
        c.save();
        c.translate(x, 170);
        c.scale(f, 1);
        c.beginPath();
        c.moveTo(-52, 4);
        c.quadraticCurveTo(-36, 40, 10, 38);
        c.quadraticCurveTo(46, 34, 44, 4);
        c.quadraticCurveTo(20, 14, 8, 2);
        c.quadraticCurveTo(-8, -20, -30, -4);
        c.quadraticCurveTo(-44, 4, -52, 4);
        c.fill();
        c.lineWidth = 11;
        c.strokeStyle = '#e8e2cf';
        c.beginPath();
        c.moveTo(38, 14);
        c.bezierCurveTo(70, -8, 24, -38, 46, -58);
        c.stroke();
        c.beginPath();
        c.ellipse(52, -58, 11, 7, 0.3, 0, TAU);
        c.fill();
        c.restore();
      }
      const R = rng(44);
      for (let i = 0; i < 900; i++) {
        c.fillStyle = `rgba(90,48,26,${R() * 0.4})`;
        c.fillRect(R() * 512, R() ** 0.5 * 320, 1 + R() * 6, 1 + R() * 14);
      }
    });
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 1.75, w),
      [0, 1]
        .map(() => std(null, { map: t, normalMap: this.tex.metal.normalMap, roughness: 0.55, metalness: 0.3 }))
        .concat([2, 3, 4, 5].map(() => this.mats.steel as any)) as any,
    );
    m.position.set(x, 1, z);
    m.castShadow = m.receiveShadow = true;
    this.scene.add(m);
    const b = this.space.box(x, 0, z, 0.12, 1.9, w, 'metal', { see: true, shot: false });
    this.brk.push({
      x,
      z,
      r: w / 2,
      box: b,
      on: true,
      h: 1.8,
      w,
      ax: 'z',
      col: 0x40637a,
      hide: () => {
        m.visible = false;
      },
    });
    for (const s of [-1, 1]) {
      this.add(bx(0.36, 2.1, 0.36, x, 1.05, z + s * (w / 2 + 0.2)), std(this.tex.brick, { color: 0xb0a49a }));
      this.space.box(x, 0, z + s * (w / 2 + 0.2), 0.36, 2.1, 0.36, 'brick');
    }
  }
  fbs(x: number, z: number, ry = 0, y = 0) {
    const w = 2.38,
      h = 0.58,
      d = 0.42,
      m = this.add(
        merge([bx(w, h, d), bx(w - 0.3, 0.07, d - 0.16, 0, h / 2 + 0.02)]),
        this.mats.concrete,
        undefined,
        0.5,
      );
    m.position.set(x, y + h / 2, z);
    m.rotation.y = ry;
    const c = Math.abs(Math.cos(ry)),
      s = Math.abs(Math.sin(ry));
    this.space.box(x, y, z, w * c + d * s, h, w * s + d * c, 'stone');
  }
  bags(x: number, z: number, n: number, rows: number, ax: 'x' | 'z') {
    const g: G[] = [],
      R = rng((x * 13 + z) | 0);
    for (let r = 0; r < rows; r++)
      for (let i = 0; i < n - (r % 2); i++) {
        const e = new THREE.SphereGeometry(0.5, 10, 7);
        e.scale(0.6, 0.2, 0.34);
        const u = (i - (n - 1) / 2 + (r % 2) * 0.5) * 0.52;
        at(
          e,
          ax === 'x' ? u : 0,
          0.1 + r * 0.17,
          ax === 'x' ? 0 : u,
          (R() - 0.5) * 0.1,
          (ax === 'x' ? 0 : PI / 2) + (R() - 0.5) * 0.24,
          (R() - 0.5) * 0.12,
        );
        g.push(e);
      }
    const m = this.add(merge(g), this.mats.sand, undefined, 1.6);
    m.position.set(x, 0, z);
    const L = n * 0.52;
    this.space.box(x, 0, z, ax === 'x' ? L : 0.42, rows * 0.17 + 0.05, ax === 'x' ? 0.42 : L, 'sand');
  }
  car(x: number, z: number, ry: number, burnt: boolean) {
    const g = new THREE.Group(),
      s = new THREE.Shape();
    s.moveTo(-2.02, 0.32);
    s.lineTo(-2.04, 0.78);
    s.quadraticCurveTo(-2, 0.9, -1.25, 0.93);
    s.lineTo(-0.62, 1.36);
    s.quadraticCurveTo(-0.5, 1.42, -0.3, 1.42);
    s.lineTo(0.62, 1.4);
    s.quadraticCurveTo(0.78, 1.4, 0.9, 1.3);
    s.lineTo(1.34, 0.95);
    s.lineTo(1.92, 0.9);
    s.quadraticCurveTo(2.02, 0.86, 2.02, 0.7);
    s.lineTo(2, 0.32);
    s.lineTo(1.62, 0.3);
    s.absarc(1.26, 0.3, 0.36, 0, PI, false);
    s.lineTo(-0.9, 0.3);
    s.absarc(-1.26, 0.3, 0.36, 0, PI, false);
    s.closePath();
    const M = burnt ? this.mats.rust : std(this.tex.metal, { color: 0x6f8a86, metalness: 0.3 });
    const b = new THREE.ExtrudeGeometry(s, {
      depth: 1.5,
      bevelEnabled: true,
      bevelSize: 0.05,
      bevelThickness: 0.06,
      bevelSegments: 2,
    });
    at(b, 0, 0, -0.75);
    this.add(b, M, g, 0.6);
    const D = this.mats.dark;
    for (const q of [-1, 1]) {
      const w = new THREE.Shape();
      w.moveTo(-1.02, 0.98);
      w.lineTo(-0.52, 1.33);
      w.lineTo(0.1, 1.34);
      w.lineTo(0.1, 0.98);
      const w2 = new THREE.Shape();
      w2.moveTo(0.18, 0.98);
      w2.lineTo(0.18, 1.34);
      w2.lineTo(0.66, 1.32);
      w2.lineTo(1.08, 0.98);
      this.add(
        merge(
          [new THREE.ShapeGeometry(w, 1), new THREE.ShapeGeometry(w2, 1)].map((e) =>
            at(e, 0, 0, q * 0.822, 0, q < 0 ? PI : 0).applyMatrix4(
              q < 0 ? new THREE.Matrix4().makeScale(-1, 1, 1) : new THREE.Matrix4(),
            ),
          ),
        ),
        new THREE.MeshStandardMaterial({ color: 0x050607, roughness: 0.25, side: 2 }),
        g,
        0,
      );
      for (const u of [-1.26, 1.26]) this.add(cy(0.31, 0.31, 0.2, 18, u, burnt ? 0.24 : 0.31, q * 0.66, PI / 2), D, g);
    }
    this.add(
      merge([bx(0.05, 0.42, 1.3, -0.98, 1.14, 0, 0, 0, -0.98), bx(0.05, 0.4, 1.3, 1.12, 1.12, 0, 0, 0, 0.85)]),
      new THREE.MeshStandardMaterial({ color: 0x050607, roughness: 0.2 }),
      g,
      0,
    );
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    this.scene.add(g);
    const c = Math.abs(Math.cos(ry)),
      n = Math.abs(Math.sin(ry));
    this.space.box(x, 0, z, 4 * c + 1.65 * n, 0.95, 4 * n + 1.65 * c, 'metal');
    this.space.box(x, 0.9, z, 1.9 * c + 1.4 * n, 0.5, 1.9 * n + 1.4 * c, 'metal');
    return g;
  }
  makeVan() {
    const g = (this.van = new THREE.Group()),
      s = new THREE.Shape();
    s.moveTo(-2.3, 0.42);
    s.lineTo(-2.34, 1.1);
    s.quadraticCurveTo(-2.3, 1.72, -2.02, 2.02);
    s.quadraticCurveTo(-1.86, 2.16, -1.5, 2.17);
    s.lineTo(1.98, 2.17);
    s.quadraticCurveTo(2.2, 2.16, 2.24, 1.9);
    s.lineTo(2.26, 0.5);
    s.quadraticCurveTo(2.24, 0.42, 2.1, 0.42);
    s.lineTo(1.72, 0.42);
    s.absarc(1.28, 0.42, 0.44, 0, PI, false);
    s.lineTo(-0.92, 0.42);
    s.absarc(-1.36, 0.42, 0.44, 0, PI, false);
    s.closePath();
    const side = X.canvasTex(1024, 512, (c) => {
      c.fillStyle = '#5b6350';
      c.fillRect(0, 0, 1024, 512);
      const R = rng(3);
      for (let i = 0; i < 240; i++) {
        c.fillStyle = ['#474f3c', '#6f7560', '#3a3c2e'][(R() * 3) | 0];
        c.fillRect(((R() * 64) | 0) * 16, ((R() * 32) | 0) * 16, 16 * ((1 + R() * 5) | 0), 16 * ((1 + R() * 3) | 0));
      }
      for (let i = 0; i < 2600; i++) {
        c.fillStyle = `rgba(74,58,40,${R() * 0.55})`;
        const y = R() ** 0.45 * 512;
        c.fillRect(R() * 1024, y, 2 + R() * 12, 1 + R() * 6);
      }
      c.save();
      c.translate(650, 196);
      c.scale(5.2, 5.2);
      c.fillStyle = '#e6e0ce';
      c.beginPath();
      c.moveTo(15, -1);
      c.quadraticCurveTo(8, -5, 3, -3);
      c.quadraticCurveTo(-4, -17, -18, -19);
      c.quadraticCurveTo(-10, -10, -6, -1);
      c.quadraticCurveTo(-14, 2, -24, -1);
      c.lineTo(-16, 3);
      c.lineTo(-25, 8);
      c.quadraticCurveTo(-12, 8, -3, 5);
      c.quadraticCurveTo(0, 15, 10, 19);
      c.quadraticCurveTo(7, 10, 6, 4);
      c.quadraticCurveTo(12, 4, 15, -1);
      c.fill();
      c.restore();
      c.fillStyle = '#e6e0ce';
      c.font = '700 54px Caveat,cursive';
      c.textAlign = 'center';
      c.fillText('Ластівка', 650, 368);
    });
    const b = new THREE.ExtrudeGeometry(s, {
      depth: 1.72,
      bevelEnabled: true,
      bevelSize: 0.07,
      bevelThickness: 0.09,
      bevelSegments: 4,
    });
    at(b, 0, 0, -0.86);
    const p = b.attributes.position,
      u = b.attributes.uv;
    const bn = b.attributes.normal;
    for (let i = 0; i < p.count; i += 3) {
      let nz = 0,
        ny = 0;
      for (let k = i; k < i + 3; k++) {
        nz += Math.abs(bn.getZ(k)) / 3;
        ny += Math.abs(bn.getY(k)) / 3;
      }
      for (let k = i; k < i + 3; k++)
        nz > 0.5
          ? u.setXY(k, (p.getX(k) + 2.4) / 4.8, (p.getY(k) - 0.3) / 2.2)
          : u.setXY(k, (p.getZ(k) + 1) / 5.6, ny > 0.7 ? (p.getX(k) + 2.4) / 4.8 : (p.getY(k) - 0.3) / 2.2);
    }
    const body = this.add(
      b,
      std(null, { map: side, roughness: 0.62, metalness: 0.25, normalMap: this.tex.metal.normalMap }),
      g,
      0,
    );
    body.name = 'body';
    const gl = this.mats.glass,
      D = this.mats.dark;
    for (const q of [-1, 1]) {
      const w: G[] = [
        bx(0.62, 0.46, 0.02, -1.62, 1.6, q * 0.955),
        bx(0.66, 0.42, 0.02, -0.72, 1.62, q * 0.955),
        bx(0.66, 0.42, 0.02, 1.5, 1.62, q * 0.955),
      ];
      this.add(merge(w), gl, g, 0);
      this.add(
        merge([
          bx(0.02, 1.45, 0.02, -1.16, 1.28, q * 0.96),
          bx(0.02, 1.45, 0.02, -0.2, 1.28, q * 0.96),
          bx(0.12, 0.03, 0.03, -1.28, 1.12, q * 0.97),
        ]),
        D,
        g,
        0,
      );
      for (const x of [-1.36, 1.28]) {
        this.add(cy(0.4, 0.4, 0.26, 22, x, 0.4, q * 0.78, PI / 2), D, g);
        this.add(cy(0.2, 0.2, 0.03, 14, x, 0.4, q * 0.92, PI / 2), this.mats.steel, g);
      }
      this.add(cy(0.12, 0.12, 0.05, 16, -2.36, 0.98, q * 0.6, 0, 0, PI / 2), this.head, g);
    }
    this.add(
      merge([bx(0.03, 0.6, 0.8, -2.322, 1.6, -0.43, 0, 0, -0.3), bx(0.03, 0.6, 0.8, -2.322, 1.6, 0.43, 0, 0, -0.3)]),
      gl,
      g,
      0,
    );
    this.add(
      merge([bx(0.1, 0.16, 1.8, -2.38, 0.5, 0), bx(0.1, 0.16, 1.8, 2.3, 0.48, 0), bx(1.6, 0.05, 1.3, 0.6, 2.24, 0)]),
      D,
      g,
    );
    this.add(
      merge([
        bx(0.03, 1.5, 0.03, 2.34, 1.3, 0),
        bx(0.02, 0.5, 0.7, 2.345, 1.62, -0.42),
        bx(0.02, 0.5, 0.7, 2.345, 1.62, 0.42),
      ]),
      D,
      g,
    );
    this.add(
      merge([bx(0.03, 0.1, 0.16, 2.35, 0.78, -0.72), bx(0.03, 0.1, 0.16, 2.35, 0.78, 0.72)]),
      new THREE.MeshStandardMaterial({ color: 0x220000, emissive: 0xff2010, emissiveIntensity: 2.6 }),
      g,
      0,
    );
    const cl = new THREE.PointLight(0xffc890, 7, 10, 1.5);
    cl.position.set(-1.4, 1.7, 0);
    g.add(cl);
    this.add(
      bx(0.5, 0.03, 0.12, -1.5, 2.02, 0.9),
      new THREE.MeshStandardMaterial({ color: 0x332211, emissive: 0xffc080, emissiveIntensity: 3 }),
      g,
      0,
    );
    g.traverse((e) => {
      e.castShadow = true;
    });
    return g;
  }
  props() {
    const M = this.mats,
      T = this.tex;
    this.makeVan();
    this.van.position.set(1.2, 0, 8.5);
    this.van.rotation.y = -PI / 2 + 0.06;
    this.scene.add(this.van);
    this.space.box(1.2, 0, 8.5, 1.95, 2.2, 4.7, 'metal');
    // Зупинка з мозаїкою
    const bs: G[] = [
      bx(0.22, 2.5, 4, -8.2, 1.25, -3.4),
      bx(1.9, 2.5, 0.22, -7.3, 1.25, -5.3),
      bx(1.9, 2.5, 0.22, -7.3, 1.25, -1.5),
      bx(2.6, 0.2, 4.5, -7.2, 2.6, -3.4, 0, 0, 0.06),
    ];
    this.add(merge(bs), M.concrete, undefined, 0.5);
    const mo = new THREE.Mesh(
      new THREE.PlaneGeometry(3.56, 1.78),
      std(null, { map: T.mosaic, roughness: 0.34, normalMap: T.concrete.normalMap }),
    );
    mo.position.set(-8.08, 1.42, -3.4);
    mo.rotation.y = PI / 2;
    mo.receiveShadow = true;
    this.scene.add(mo);
    this.space.box(-8.2, 0, -3.4, 0.22, 2.6, 4);
    this.space.box(-7.3, 0, -5.3, 1.9, 2.6, 0.22);
    this.space.box(-7.3, 0, -1.5, 1.9, 2.6, 0.22);
    this.add(
      merge([
        bx(0.4, 0.07, 3, -7.7, 0.48, -3.4),
        bx(0.34, 0.46, 0.1, -7.7, 0.23, -4.6),
        bx(0.34, 0.46, 0.1, -7.7, 0.23, -2.2),
      ]),
      M.wood,
    );
    this.space.box(-7.7, 0, -3.4, 0.4, 0.5, 3, 'wood');
    // Паркани, ворота
    this.fence(-5.6, -6, -34, M.blue, 1.45, [[-13.6, -18]]);
    this.gate(-5.6, -19.5, 2.9, '#3c6f94');
    this.fence(5.8, 6, -20, M.green, 1.4, [[-9, -12]]);
    this.fence(6, -31, -40, M.wood, 1.5);
    this.fence(-5.8, -60, -84, M.wood, 1.5, [[-69, -73]]);
    this.fence(6.2, -58, -68, M.green, 1.4);
    this.gate(6.1, -82, 2.9, '#4a6b50');
    // Криниця
    {
      const a: G[] = [];
      for (let i = 0; i < 4; i++)
        a.push(
          bx(i % 2 ? 0.16 : 1.5, 0.9, i % 2 ? 1.5 : 0.16, i % 2 ? (i - 2) * 0.68 : 0, 0.45, i % 2 ? 0 : (i - 1) * 0.68),
        );
      a.push(
        bx(0.12, 1.5, 0.12, -0.7, 1.5, 0),
        bx(0.12, 1.5, 0.12, 0.7, 1.5, 0),
        cy(0.09, 0.09, 1.4, 10, 0, 1.55, 0, 0, 0, PI / 2),
        bx(2, 0.05, 0.95, 0, 2.42, 0.36, 0.72),
        bx(2, 0.05, 0.95, 0, 2.42, -0.36, -0.72),
      );
      const m = this.add(merge(a), M.blue, undefined, 0.8);
      m.position.set(7.8, 0, -14.5);
      this.space.box(7.8, 0, -14.5, 1.6, 0.95, 1.6, 'wood');
      this.add(cy(0.15, 0.11, 0.26, 12, 7.5, 1.03, -14.2), M.steel);
    }
    // Укриття на вулиці
    this.car(2.1, -30.5, 0.42, true);
    this.fbs(-2.2, -24.5, 0.12);
    this.fbs(-2.1, -24.45, 0.1, 0.58);
    this.fbs(3.2, -19.2, -0.2);
    this.bags(-3.3, -33.5, 5, 5, 'x');
    this.bags(1.6, -43.6, 6, 5, 'x');
    this.fbs(-1.9, -46.4, 0.06);
    this.fbs(-1.9, -46.4, 0.04, 0.58);
    this.fbs(4.6, -55.5, 1.4);
    this.bags(-3.5, -60.5, 5, 5, 'x');
    this.fbs(1.8, -66, 0.2);
    this.fbs(1.85, -66, 0.18, 0.58);
    this.car(-2.6, -75.5, 1.9, true);
    this.bags(2.6, -81.5, 6, 5, 'x');
    this.bags(-5.4, -86.8, 5, 5, 'x');
    this.bags(1.4, -86.8, 5, 5, 'x');
    {
      const h: G[] = [];
      for (const [x, z, r] of [
        [-1.2, -38.4, 0.3],
        [4.3, -38, 1.1],
        [-4, -40.2, 0.7],
      ]) {
        for (const a of [
          [0.9, 0, 0.8],
          [-0.9, 0.6, 0.6],
          [0, 1.2, -0.9],
        ])
          h.push(at(bx(0.12, 2, 0.12), x, 0.72, z, a[0], a[1] + r, a[2]));
        this.space.box(x, 0, z, 0.7, 1.1, 0.7, 'metal', { see: true, shot: false });
      }
      this.add(merge(h), M.rust);
    }
    this.add(
      merge([
        bx(0.9, 0.6, 0.6, 9.3, 0.3, -44.3),
        bx(0.8, 0.5, 0.6, 9.4, 0.85, -44.35, 0, 0.2),
        bx(0.9, 0.6, 0.6, 10.4, 0.3, -44.6, 0, 0.1),
      ]),
      M.wood,
    );
    this.space.box(9.8, 0, -44.4, 2, 1, 0.7, 'wood');
    for (const [x, z] of [
      [-16, -27],
      [-17.4, -27.6],
      [9, -33.5],
    ]) {
      this.add(cy(0.75, 0.75, 1.3, 20, x, 0.75, z, 0, x, PI / 2), std(T.grass, { color: 0xd8c27a }));
      this.space.box(x, 0, z, 1.5, 1.5, 1.5, 'sand');
    }
    // Стовпи та дроти, що провисли
    const P = [
        [-4.9, -1, 0],
        [-4.8, -29, 0.02],
        [-4.9, -57, -0.2],
        [-4.9, -84, 0.03],
      ],
      pl: G[] = [],
      wr: G[] = [];
    P.forEach(([x, z, t]) => {
      pl.push(
        at(new THREE.CylinderGeometry(0.11, 0.17, 7.6, 8), x + Math.sin(t) * -3.8, 3.8, z, 0, 0, t),
        bx(1.5, 0.09, 0.09, x - Math.sin(t) * 7, 7.1, z, 0, 0, t),
      );
      this.space.box(x, 0, z, 0.34, 6, 0.34);
    });
    this.add(merge(pl), M.concrete, undefined, 0.6);
    for (let i = 0; i < 3; i++)
      for (const o of [-0.62, 0, 0.62]) {
        const a = P[i],
          b = P[i + 1],
          cut = i === 1 && o > -0.3,
          A = V(a[0] + o - Math.sin(a[2]) * 7, 7.2, a[1]),
          B = cut
            ? V(a[0] + o * 2 + 2.6, 0.05, a[1] - 11 - o * 3)
            : V(b[0] + o - Math.sin(b[2]) * 7, 7.2 - Math.abs(b[2]) * 2, b[1]),
          C = A.clone().lerp(B, 0.5);
        C.y -= cut ? -0.6 : 1.1 + i * 0.3;
        wr.push(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(A, C, B), 18, 0.012, 3));
      }
    this.add(merge(wr), M.dark, undefined, 0);
    // Підвал клубу: ліжко, лампа, ковдри
    this.add(
      merge([
        bx(2, 0.16, 0.95, -8.6, 0.38, -101.5),
        bx(0.08, 0.5, 0.08, -9.5, 0.25, -101.1),
        bx(0.08, 0.5, 0.08, -7.7, 0.25, -101.1),
        bx(0.08, 0.5, 0.08, -9.5, 0.25, -101.9),
        bx(0.08, 0.5, 0.08, -7.7, 0.25, -101.9),
      ]),
      M.wood,
    );
    this.add(bx(2, 0.1, 0.9, -8.6, 0.5, -101.5), M.cloth);
    this.add(
      merge([
        bx(1.2, 0.06, 0.7, -5.6, 0.74, -102.8),
        bx(0.06, 0.74, 0.06, -6.1, 0.37, -102.6),
        bx(0.06, 0.74, 0.06, -5.1, 0.37, -102.6),
        bx(0.06, 0.74, 0.06, -6.1, 0.37, -103),
        bx(0.06, 0.74, 0.06, -5.1, 0.37, -103),
      ]),
      M.wood,
    );
    this.space.box(-8.6, 0, -101.5, 2, 0.5, 0.95, 'wood');
    this.space.box(-5.6, 0, -102.8, 1.2, 0.8, 0.7, 'wood');
    const lm = cy(0.05, 0.07, 0.2, 10, -5.6, 0.87, -102.8);
    const le = new THREE.Mesh(
      lm,
      new THREE.MeshStandardMaterial({ color: 0x332211, emissive: 0xffa040, emissiveIntensity: 9 }),
    );
    this.scene.add(le);
    this.lamp = new THREE.PointLight(0xffa860, 14, 11, 1.7);
    this.lamp.position.set(-5.6, 1.35, -102.4);
    this.scene.add(this.lamp);
    this.add(
      merge([
        bx(0.9, 0.42, 0.5, -4.6, 0.21, -93.4),
        bx(0.94, 0.05, 0.54, -4.6, 0.44, -93.4),
        bx(0.04, 0.1, 0.3, -4.1, 0.24, -93.4),
        bx(0.04, 0.1, 0.3, -5.1, 0.24, -93.4),
      ]),
      M.green,
    );
    this.space.box(-4.6, 0, -93.4, 0.95, 0.46, 0.55, 'wood');
    const ben: G[] = [];
    for (let r = 0; r < 3; r++)
      for (const s of [0, 1])
        ben.push(
          bx(2.6, 0.06, 0.4, -8.6 + s * 3.4, 0.45, -98.2 - r * 0.9 + r * s * 0.2, 0, (r - 1) * 0.06),
          bx(2.6, 0.4, 0.05, -8.6 + s * 3.4, 0.72, -98.42 - r * 0.9),
        );
    void ben;
    this.add(
      merge([
        bx(2.6, 0.06, 0.4, -10, 0.45, -93.6),
        bx(2.6, 0.4, 0.05, -10, 0.72, -93.8),
        bx(2.4, 0.06, 0.4, 4.2, 0.25, -94.2, 0.5, 0.3),
      ]),
      M.green,
    );
  }
  trees() {
    const make = (seed: number, tall: boolean) => {
      const R = rng(seed),
        o: G[] = [];
      const br = (p: THREE.Vector3, d: THREE.Vector3, l: number, r: number, n: number) => {
        const e = p.clone().addScaledVector(d, l),
          g = new THREE.CylinderGeometry(r * 0.62, r, l, n > 3 ? 7 : n > 1 ? 5 : 3, 1, true);
        g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d));
        g.translate((p.x + e.x) / 2, (p.y + e.y) / 2, (p.z + e.z) / 2);
        o.push(g);
        if (!n) return;
        const c = n > 3 ? 4 : 3;
        for (let i = 0; i < c; i++) {
          const s = tall ? 0.42 : 0.85,
            q = d
              .clone()
              .add(V((R() - 0.5) * 2 * s, (R() - 0.2) * 0.5 + (tall ? 0.5 : 0.1), (R() - 0.5) * 2 * s))
              .normalize();
          br(
            p.clone().lerp(e, n > 3 ? 0.55 + R() * 0.45 : 0.75 + R() * 0.25),
            q,
            l * (0.62 + R() * 0.22),
            r * (n > 2 ? 0.56 : 0.46),
            n - 1,
          );
        }
      };
      br(V(0, 0, 0), V((R() - 0.5) * 0.12, 1, (R() - 0.5) * 0.12).normalize(), tall ? 4.6 : 2.3, tall ? 0.24 : 0.2, 4);
      return merge(o);
    };
    const L: [number, number, number, number][] = [
      [-8.2, -24, 1, 0],
      [-18, -8, 1.1, 1],
      [9.5, -8.5, 0.95, 1],
      [17, -12, 1.2, 0],
      [-9, -39, 1.15, 1],
      [10, -39.5, 0.9, 0],
      [-19, -38, 1.2, 0],
      [20, -36, 1.2, 1],
      [-9.5, -66, 1, 0],
      [-16, -70, 1.2, 1],
      [9.4, -62.5, 1.1, 1],
      [20, -64, 1.2, 0],
      [-9, -80, 0.95, 1],
      [10.5, -84, 1.15, 0],
      [-17, -88, 1.3, 1],
      [18, -90, 1.2, 1],
      [-20, -22, 1.3, 0],
      [22, -50, 1.3, 1],
    ];
    for (const t of [0, 1]) {
      const A = L.filter((l) => l[3] === t),
        im = new THREE.InstancedMesh(boxUV(make(5 + t * 9, false), 1.2), this.mats.bark, A.length),
        o = new THREE.Object3D();
      A.forEach((l, i) => {
        o.position.set(l[0], 0, l[1]);
        o.rotation.y = i * 2.1;
        o.scale.setScalar(l[2] * 1.25);
        o.updateMatrix();
        im.setMatrixAt(i, o.matrix);
        this.space.box(l[0], 0, l[1], 0.42, 4, 0.42, 'wood');
      });
      im.castShadow = im.receiveShadow = true;
      im.frustumCulled = false;
      this.scene.add(im);
    }
    const R = rng(71),
      n = 70,
      pm = new THREE.InstancedMesh(boxUV(make(33, true), 1), this.mats.bark, n),
      o = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      const s = i % 2 ? 1 : -1;
      if (i < 46) o.position.set(s * (30 + R() * 26), 0, 10 - R() * 150);
      else o.position.set((R() - 0.5) * 110, 0, -122 - R() * 34);
      o.rotation.y = R() * TAU;
      o.scale.setScalar(0.9 + R() * 0.7);
      o.updateMatrix();
      pm.setMatrixAt(i, o.matrix);
    }
    pm.frustumCulled = false;
    this.scene.add(pm);
  }
  far() {
    const R = rng(91),
      g: G[] = [];
    for (let i = 0; i < 22; i++) {
      const s = i % 2 ? 1 : -1,
        x = i < 14 ? s * (34 + R() * 22) : (R() - 0.5) * 120,
        z = i < 14 ? 8 - R() * 130 : -135 - R() * 20,
        w = 7 + R() * 3,
        d = 6 + R() * 2,
        a = R() * 0.3;
      g.push(at(bx(w, 2.7, d, 0, 1.35), x, 0, z, 0, a));
      const t = new THREE.CylinderGeometry(0.01, d * 0.74, 2.6, 4, 1);
      at(t, 0, 4, 0, 0, PI / 4);
      t.scale(w / d, 1, 1);
      g.push(at(t, x, 0, z, 0, a));
    }
    this.add(merge(g), std(this.tex.plaster, { color: 0x77746a }), undefined, 0.3).castShadow = false;
    for (const [x0, x1, z0, z1] of [
      [-30, -26, -110, 20],
      [26, 30, -110, 20],
      [-30, 30, -112, -108],
      [-30, 30, 14, 18],
    ])
      this.space.add({ x0, x1, z0, z1, y0: 0, y1: 9, kind: 'none', see: false, shot: false });
  }
  fire() {
    const u = { uT: this.time },
      F: number[][] = [];
    const R = rng(12);
    for (let i = 0; i < 16; i++) F.push([11.2 + R() * 5.6, 0.1 + R() * 0.7, -27.6 + R() * 5, 1 + R() * 1.5]);
    F.push([14.8, 1.1, -21.6, 1.2], [12.3, 1.1, -21.6, 1], [2.4, 0.85, -30.4, 0.8], [1.6, 0.8, -30.8, 0.6]);
    const g = new THREE.PlaneGeometry(1, 1.7);
    g.translate(0, 0.85, 0);
    const m = new THREE.ShaderMaterial({
      uniforms: u,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: 2,
      vertexShader:
        'varying vec2 v;varying float s;void main(){v=uv;vec4 c=instanceMatrix*vec4(0.,0.,0.,1.);s=fract(c.x*7.31+c.z*3.7)*9.;float k=length(instanceMatrix[0].xyz);vec4 w=viewMatrix*modelMatrix*c;vec3 up=(viewMatrix*vec4(0.,1.,0.,0.)).xyz;w.xyz+=vec3(1.,0.,0.)*position.x*k+up*position.y*k;gl_Position=projectionMatrix*w;}',
      fragmentShader: `varying vec2 v;varying float s;uniform float uT;float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
      void main(){vec2 p=v;float t=uT*1.7+s;float a=n(vec2(p.x*3.5+s,p.y*2.4-t))*.6+n(vec2(p.x*8.+s,p.y*5.-t*1.9))*.4;float x=(p.x-.5)*2.+(a-.5)*p.y*1.5;float b=1.-smoothstep(.0,.82-p.y*.72,abs(x));float f=b*smoothstep(0.,.07,p.y)*smoothstep(1.,.25,p.y+(1.-a)*.55);f=pow(max(f,0.),1.25);vec3 c=mix(vec3(1.4,.16,.02),vec3(2.6,1.15,.28),smoothstep(.12,.6,f));c=mix(c,vec3(3.2,2.4,1.1),smoothstep(.6,.95,f));gl_FragColor=vec4(c*f*1.25,1.);}`,
    });
    const im = (this.flames = new THREE.InstancedMesh(g, m, F.length)),
      o = new THREE.Object3D();
    F.forEach((f, i) => {
      o.position.set(f[0], f[1], f[2]);
      o.scale.setScalar(f[3]);
      o.updateMatrix();
      im.setMatrixAt(i, o.matrix);
    });
    im.frustumCulled = false;
    this.scene.add(im);
    for (const [x, y, z, i] of [
      [13.6, 2.3, -24.6, 150],
      [2, 1.9, -30.3, 16],
    ]) {
      const l = new THREE.PointLight(0xff7a2a, i, i > 50 ? 46 : 14, 1.75);
      l.position.set(x, y, z);
      this.scene.add(l);
      this.fires.push({ l, i, x, y, z });
    }
  }
  collapse(r: Roof) {
    if (r.fall >= 0) return;
    r.fall = 0;
    r.v = 0;
  }
  update(dt: number, t: number, cam: THREE.Vector3) {
    this.time.value = t;
    this.flash.value *= Math.exp(-dt * 5);
    const D = this.dawn.value;
    this.hemi.intensity = lerp(1.75, 1.7, D) + this.flash.value * 0.5;
    this.hemi.color.setRGB(lerp(0.24, 0.62, D), lerp(0.34, 0.58, D), lerp(0.5, 0.72, D));
    this.hemi.groundColor.setRGB(lerp(0.11, 0.24, D), lerp(0.083, 0.18, D), lerp(0.063, 0.14, D));
    const m = this.moon,
      a = V(0.42, 0.46, -0.78)
        .lerp(V(0.22, 0.17, -0.96), smooth(0.35, 1, D))
        .normalize(),
      k = 2,
      cx = Math.round(clamp(cam.x, -8, 8) / k) * k,
      cz = Math.round((cam.z - 16) / k) * k;
    m.target.position.set(cx, 0, cz);
    m.position.set(cx + a.x * 62, a.y * 62, cz + a.z * 62);
    m.color.setRGB(
      lerp(0.62, 1, smooth(0.3, 0.8, D)),
      lerp(0.73, 0.55, smooth(0.3, 0.8, D)),
      lerp(0.92, 0.28, smooth(0.3, 0.8, D)),
    );
    m.intensity = 2 * (1 - smooth(0.25, 0.6, D)) + 3.2 * smooth(0.42, 1, D) + 0.12;
    this.fog.color.setRGB(lerp(0.016, 0.3, D), lerp(0.026, 0.215, D), lerp(0.048, 0.2, D));
    this.fog.color.r += this.flash.value * 0.05;
    this.fog.density = lerp(0.0135, 0.0095, D);
    for (const f of this.fires) {
      const q = Math.sin(t * 11 + f.x) * 0.1 + Math.sin(t * 23.7 + f.z) * 0.08 + Math.sin(t * 5.1) * 0.1;
      f.l.intensity = f.i * (1 + q) * (1 - D * 0.45);
      f.l.position.set(f.x + Math.sin(t * 7) * 0.12, f.y + q * 0.5, f.z + Math.cos(t * 9) * 0.12);
    }
    this.lamp.intensity = 14 * (1 + Math.sin(t * 13) * 0.04 + Math.sin(t * 3.1) * 0.03);
    for (const r of this.roofs)
      if (r.fall >= 0 && r.fall < 2.4) {
        r.fall += dt;
        r.v += 11 * dt;
        r.g.position.y = Math.max(r.h * 0.12, r.g.position.y - r.v * dt * 0.55);
        r.g.rotation.z = Math.min(0.34, r.fall * 0.42);
        r.g.rotation.x = Math.min(0.16, r.fall * 0.2);
      }
  }
}
