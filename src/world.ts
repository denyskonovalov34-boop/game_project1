import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Blocks, Open, WallDef, wallMaterial } from './blocks';
import { Space } from './space';
import * as X from './tex';
import { air } from './air';
import { A as AS, prop, std } from './assets';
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
const tint = (r: number, g: number, b: number) => new THREE.Color(r, g, b);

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
  forest!: THREE.MeshBasicMaterial;
  fog: THREE.FogExp2;
  constructor(public scene: THREE.Scene) {
    this.fog = scene.fog = new THREE.FogExp2(0x0b1220, 0.014);
  }
  /** Будується кроками, щоб заставка не завмирала. */
  *build(): Generator<number> {
    const S = this.scene,
      T = this.tex;
    Object.assign(T, AS.surf);
    T.spots = X.spots();
    yield 0.2;
    T.puff = X.puff();
    T.glow = X.glow();
    T.star = X.star();
    T.hole = X.hole();
    T.scorch = X.scorch();
    T.mosaic = X.mosaic();
    yield 0.56;
    const M = this.mats;
    M.wood = std(T.planks, { color: tint(1.15, 1.08, 1) });
    M.blue = std(T.paint, { color: tint(0.5, 0.86, 1.15) });
    M.green = std(T.paint, { color: tint(0.5, 0.78, 0.55) });
    M.slate = std(T.slate, { color: tint(1.1, 1.12, 1.12), side: 2 });
    M.concrete = std(T.concrete, { color: tint(1.15, 1.13, 1.06) });
    M.bark = std(T.bark, { color: tint(1.1, 1.0, 0.92) });
    M.rust = std(T.metal, { color: tint(0.8, 0.72, 0.66), metalness: 0.25 });
    M.steel = std(T.metal, { color: tint(1.1, 1.25, 1.35), metalness: 0.5 });
    M.white = std(T.paint, { color: tint(2.1, 2.05, 1.95) });
    M.glass = new THREE.MeshStandardMaterial({
      color: 0x0c1418,
      roughness: 0.06,
      metalness: 0.2,
      transparent: true,
      opacity: 0.72,
    });
    M.dark = new THREE.MeshStandardMaterial({ color: 0x0b0c0d, roughness: 0.75 });
    M.sand = std(T.sack, { color: tint(0.95, 0.88, 0.74) });
    M.cloth = std(T.sack, { color: tint(0.5, 0.46, 0.42) });
    M.floor = std(T.floor, { color: tint(0.85, 0.8, 0.75) });
    this.blocks = new Blocks(this.space, S, wallMaterial(T.plaster, T.brick, T.wall, T.paper.map, T.spots));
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
  /** Небо з двох фотографій: місячна ніч і світанок. Зірки, далекі спалахи й перехід додає шейдер. */
  makeSky() {
    const u = {
      uT: this.time,
      uD: this.dawn,
      uF: this.flash,
      uFD: this.flashDir,
      tN: { value: AS.sky.night },
      tD: { value: AS.sky.dawn },
    };
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: u,
      vertexShader:
        'varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.);gl_Position=p.xyww;}',
      fragmentShader: `varying vec3 d;uniform float uT,uD,uF;uniform vec3 uFD;uniform sampler2D tN,tD;
      float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
      vec3 sk(sampler2D t,vec3 v,float az){vec2 q=vec2(.5+(atan(v.x,-v.z)-az)/6.28318,clamp(asin(clamp(v.y,-1.,1.))/1.5708,.002,.998));vec3 x=pow(textureLod(t,q,0.).rgb,vec3(2.2));return x/max(vec3(.012),1.-x);}
      void main(){ vec3 v=normalize(d);float y=max(v.y,0.);
        vec3 n=sk(tN,v,.494);float ln=dot(n,vec3(.3,.5,.2));n=mix(vec3(ln),n,.55);n=min(n,vec3(60.));n*=vec3(.0085,.0145,.027);
        vec2 sq=vec2(atan(v.x,v.z)*150.*sqrt(1.-v.y*v.y),v.y*180.);float st=step(.9945,h(floor(sq)))*pow(max(1.-length(fract(sq)-.5)*3.,0.),2.)*(.35+h(floor(sq)+7.)*1.3)*(.6+.4*sin(uT*2.+h(floor(sq)+3.)*40.));
        n+=st*vec3(.5,.6,.8)*smoothstep(.06,.35,y)*smoothstep(1.3,.5,ln);
        n+=vec3(.50,.17,.045)*pow(max(dot(normalize(v.xz+1e-5),vec2(.75,-.66)),0.),10.)*exp(-y*9.)*.16;
        vec3 w=min(sk(tD,v,.225),vec3(13.));float lw=dot(w,vec3(.3,.5,.2));w=mix(vec3(lw),w,1.25)*vec3(.40,.315,.30);w*=mix(.62,1.,pow(max(dot(normalize(v.xz+1e-5),vec2(.223,-.975))*.5+.5,0.),1.5));
        w=mix(w,w*vec3(1.7,.92,.55),exp(-y*7.)*.75);
        float k=smoothstep(0.,1.,uD);vec3 c=mix(n*(1.-k*.6),w,k*k*.35+k*.65);
        float q=max(dot(v,uFD),0.);c+=uF*vec3(1.,.62,.34)*(pow(q,14.)*.7+pow(q,3.)*.05);
        c=mix(c,c*vec3(.085,.078,.068),smoothstep(.0,-.12,v.y));gl_FragColor=vec4(c,1.);}`,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), mat);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -10;
    this.scene.add(this.sky);
  }
  ground() {
    const T = this.tex,
      m = std(T.mud),
      t = (x: THREE.Texture) => ({ value: x }),
      U = {
        uT: this.time,
        tN: t(T.spots),
        tA: t(T.asphalt.map),
        nA: t(T.asphalt.normalMap),
        tG: t(T.grass.map),
        nG: t(T.grass.normalMap),
        tL: t(T.leaves.map),
        nL: t(T.leaves.normalMap),
      };
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, U);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 wP;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nwP=(modelMatrix*vec4(position,1.)).xyz;');
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\nvarying vec3 wP;uniform sampler2D tN,tA,nA,tG,nG,tL,nL;uniform float uT;float gP,gWet;vec4 gQ;vec4 gW;
          const vec4 K=vec4(.333,.62,.5,.385);`,
        )
        .replace('#include <opaque_fragment>', 'outgoingLight=min(outgoingLight,vec3(2.6));\n#include <opaque_fragment>')
        .replace(
          '#include <map_fragment>',
          `vec2 q=vec2(wP.x,-wP.z);vec3 s1=texture2D(tN,q*.019).rgb,s2=texture2D(tN,q*.061+.3).rgb,s3=texture2D(tN,q*.21+.7).rgb;
          float cx=sin(wP.z*.045)*.5,ax=abs(wP.x-cx),rut=smoothstep(.62,.0,abs(ax-1.02));
          vec3 a=texture2D(tA,q*K.x).rgb*.82,b=texture2D(map,q*K.y).rgb,g=texture2D(tG,q*K.z).rgb,l=texture2D(tL,q*K.w).rgb;
          b=mix(b,texture2D(map,q*.19+.4).rgb,.35);g=mix(g,texture2D(tG,q*.13+.4).rgb,.4);
          // Ваги шарів: асфальт посередині, багно у вибоїнах і на узбіччі, далі суха трава й листя
          float wa=smoothstep(3.1,2.3,ax+(s2.g-.5)*2.2)*smoothstep(.60,.48,s2.r*.6+s3.g*.4+rut*.05);
          float wm=smoothstep(4.6,3.3,ax+(s2.r-.5)*3.2);wm=max(wm,smoothstep(.56,.66,s2.g)*.85);
          float wl=smoothstep(.50,.64,s1.g*.5+s3.r*.5);
          vec4 w=vec4(wa,wm*(1.-wa),0.,0.);float rest=1.-w.x-w.y;w.z=rest*(1.-wl);w.w=rest*wl;
          // Межа шарів рвана: вищі місця картинки проступають крізь нижчі
          vec4 hh=vec4(a.g*1.1+.18,b.g*1.7,g.g*1.5+.06,l.g*1.5+.1)+w*1.15;float mx=max(max(hh.x,hh.y),max(hh.z,hh.w))-.16;hh=max(hh-mx,0.)*step(.004,w);hh/=dot(hh,vec4(1.))+1e-4;gW=hh;
          vec3 c=a*hh.x+b*hh.y+g*vec3(.92,.84,.70)*hh.z+l*vec3(.95,.86,.74)*hh.w;
          float pud=s2.b*.28+s2.r*.42+s3.r*.30-rut*.055;gP=smoothstep(.405,.385,pud+(b.g-.2)*.10*hh.y)*smoothstep(5.2,3.4,ax);gWet=max(gP,smoothstep(.50,.40,pud)*smoothstep(6.5,3.,ax));
          c*=(.62+.75*s1.r)*mix(1.,.46,gWet);c=mix(c,vec3(.012,.011,.009),gP*.9);diffuseColor.rgb*=c;`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `vec4 n1=texture2D(nA,q*K.x),n2=texture2D(normalMap,q*K.y),n3=texture2D(nG,q*K.z),n4=texture2D(nL,q*K.w);gQ=n1*gW.x+n2*gW.y+n3*gW.z+n4*gW.w;
          float roughnessFactor=mix(mix(clamp(gQ.b*.5+.52,.62,1.),.42+gQ.b*.2,gWet),.04,gP);`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          'vec2 mN=(gQ.xy*2.-1.)*(1.-gP)*mix(1.15,.8,gWet);mN+=gP*.012*vec2(sin(q.x*9.+uT*1.3+sin(q.y*7.)),cos(q.y*11.-uT*1.1+sin(q.x*6.)));normal=normalize(mat3(viewMatrix)*normalize(vec3(mN.x,sqrt(max(.1,1.-dot(mN,mN))),-mN.y)));',
        );
    };
    const g = new THREE.Mesh(at(new THREE.PlaneGeometry(420, 420, 1, 1), 0, 0, 0, -PI / 2), m);
    g.position.z = -60;
    g.receiveShadow = true;
    this.scene.add(g);
    this.mats.ground = m;
    this.grass();
  }
  /** Суха трава латками. Поділена на смуги вздовж вулиці, щоб відеокарта малювала лише видимі. */
  grass() {
    const R = rng(4),
      mat = std(AS.skin['o-grass'], { side: 2, alphaTest: 0.35, color: tint(1.15, 1.02, 0.85) }),
      o = new THREE.Object3D(),
      col = new THREE.Color(),
      Z = 14,
      put: Record<string, THREE.Matrix4[]> = {};
    mat.onBeforeCompile = (s) => {
      s.uniforms.uT = this.time;
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uT;varying float gH;')
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\ngH=clamp(position.y*2.4,0.,1.);vec4 iw=instanceMatrix*vec4(0.,0.,0.,1.);transformed.xz+=vec2(sin(uT*1.7+iw.x*.6+iw.z*.4+position.x*3.),cos(uT*1.3+iw.z*.5+position.z*3.))*position.y*position.y*.13;',
        );
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float gH;')
        .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb*=mix(.5,1.5,gH);')
        .replace(
          '#include <normal_fragment_begin>',
          '#include <normal_fragment_begin>\nnormal=normalize(mix(normal,mat3(viewMatrix)*vec3(0.,1.,.1),.6));',
        );
    };
    const set = (k: string, x: number, z: number, tilt: number, s0: number, s1: number) => {
      o.position.set(x, -0.015, z);
      o.rotation.set((R() - 0.5) * tilt, R() * TAU, (R() - 0.5) * tilt);
      const q = s0 + R() * (s1 - s0);
      o.scale.set(q, q * (0.75 + R() * 0.6), q);
      o.updateMatrix();
      (put[k + Math.floor((z + 112) / Z)] ||= []).push(o.matrix.clone());
    };
    const plant = (k: string, n: number, tries: number, min: number, s0: number, s1: number) => {
      for (let i = 0, c = 0; i < tries && c < n; i++) {
        const z = 14 - R() * 124,
          side = R() < 0.5 ? -1 : 1,
          x = side * (min + R() ** 1.5 * 21);
        if (Math.abs(x) < min + 1.2 && R() < 0.5) continue;
        if (this.inside(x, z)) continue;
        if (Math.sin(x * 0.7 + z * 0.31) + Math.sin(z * 0.53 - x * 0.2) < R() * 1.4 - 1.1) continue;
        set(k, x, z, 0.16, s0, s1);
        c++;
      }
    };
    plant('tall', 1700, 16000, 4, 1, 2.1);
    plant('low', 2300, 20000, 3.3, 0.9, 2);
    // Бур’ян під парканами й стінами росте найгустіше
    for (const [x, z0, z1] of [
      [-5.6, -6, -34],
      [5.8, 6, -20],
      [6, -31, -40],
      [-5.8, -60, -84],
      [6.2, -58, -68],
      [-8.3, -12, -20],
      [-7.8, -49, -57],
    ])
      for (let z = z0; z > z1; z -= 0.42)
        if (R() > 0.22) set(R() < 0.6 ? 'tall' : 'low', x + (R() - 0.5) * 0.6, z, 0.1, 0.9, 2);
    for (const k in put) {
      const L = put[k],
        im = new THREE.InstancedMesh(AS.props['grass-' + k.replace(/\d+/, '')].geo, mat, L.length);
      L.forEach((m, i) => {
        im.setMatrixAt(i, m);
        const v = 0.7 + R() * 0.45;
        im.setColorAt(i, col.setRGB(v * 1.06, v, v * (0.8 + R() * 0.2)));
      });
      im.receiveShadow = true;
      im.computeBoundingSphere();
      this.scene.add(im);
    }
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
  /** Ставить річ із набору на місце. */
  put(n: string, x: number, y: number, z: number, ry = 0, k = 1, rx = 0, rz = 0) {
    const m = prop(n);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.scale.setScalar(k);
    this.scene.add(m);
    return m;
  }
  /** Дрібниці, за якими видно, що тут жили: яблука під деревом, шини, гілки, діжка, драбина. */
  litter() {
    const R = rng(58),
      many = (n: string, L: THREE.Matrix4[], o?: any) => {
        const p = prop(n, o),
          im = new THREE.InstancedMesh(p.geometry, p.material, L.length);
        L.forEach((m, i) => im.setMatrixAt(i, m));
        im.castShadow = im.receiveShadow = true;
        this.scene.add(im);
      },
      o = new THREE.Object3D(),
      mx = (x: number, y: number, z: number, rx: number, ry: number, rz: number, k = 1) => {
        o.position.set(x, y, z);
        o.rotation.set(rx, ry, rz);
        o.scale.setScalar(k);
        o.updateMatrix();
        return o.matrix.clone();
      };
    many(
      'food_apple_01',
      Array.from({ length: 34 }, () => {
        const a = R() * TAU,
          d = 0.4 + R() * 2.1;
        return mx(-8.2 + Math.cos(a) * d, 0.0, -24 + Math.sin(a) * d, R() * 0.8, R() * TAU, R() * 0.8, 0.8 + R() * 0.4);
      }),
    );
    many('old_tyre', [
      mx(4.6, 0, -35.6, 0, 0.3, 0),
      mx(4.75, 0.17, -35.5, 0, 1.3, 0),
      mx(-4.3, 0.3, -44.6, PI / 2 - 0.25, 0, 0.5),
      mx(8.9, 0, -57.6, 0, 0, 0),
      mx(-7.4, 0, -63, 0, 2, 0),
    ]);
    many('dry_branches_medium_01', [
      mx(-6.9, 0, -22.4, 0, 0.6, 0, 1.2),
      mx(-3.9, 0, -37.8, 0, 2.2, 0, 1.3),
      mx(4.9, 0, -14.6, 0, 1.1, 0, 1.1),
      mx(5, 0, -61.8, 0, 4, 0, 1.3),
      mx(-4.6, 0, -79.2, 0, 0.2, 0, 1.2),
      mx(3.9, 0, -70.4, 0, 5.2, 0),
    ]);
    many('barrel_03', [mx(8, 0, -46.9, 0, 0.5, 0), mx(8.1, 0.31, -55.4, PI / 2, 0, 0.9), mx(-15.2, 0, -48.2, 0, 2, 0)]);
    many('metal_jerrycan_green', [mx(2.9, 0, 5.6, 0, 0.4, 0), mx(3.1, 0, 6.15, 0, 1.2, 0)]);
    this.space.box(8, 0, -46.9, 0.62, 0.92, 0.62, 'metal');
    this.put('tree_stump_01', -9.6, -0.05, -30.5, 0.4);
    this.put('tree_stump_01', 8.2, -0.05, -22.6, 2.4, 0.8);
    this.put('wooden_ladder', -8.35, 0.02, -50.6, PI / 2, 1.5);
    this.put('portable_generator', 10.6, 0, -45.6, 0.5);
    this.put('rusted_wheel_rim_01', 3.4, 0, -28.4, 0.4);
    this.put('covered_car', 10.6, 0, -4.4, 0.16, 1.02);
    this.space.box(10.6, 0, -4.4, 2, 1.4, 4.5, 'metal');
  }
  add(g: G, m: THREE.Material, p?: THREE.Object3D, uv = 1) {
    const e = new THREE.Mesh(uv ? boxUV(g) : g, m);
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
    this.add(bx(w - 0.3, 0.06, d - 0.3, cx, 0.03, cz), this.mats.floor);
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
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (L + 1), uv.getY(i) * len);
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
    this.add(merge(col), std(this.tex.wall, { color: tint(1.2, 1.1, 0.9) }), undefined, 0.4);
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
        .map(() => std(null, { map: t, normalMap: this.tex.metal.normalMap, roughnessMap: this.tex.metal.roughnessMap, metalness: 0.2 }))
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
      this.add(bx(0.36, 2.1, 0.36, x, 1.05, z + s * (w / 2 + 0.2)), std(this.tex.brick, { color: tint(1.15, 1.1, 1.05) }));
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
        const u = (i - (n - 1) / 2 + (r % 2) * 0.5) * 0.52,
          j = (R() - 0.5) * 0.05;
        g.push(
          at(
            AS.forge.bag.geo.clone().scale(1, 1.17, 1),
            ax === 'x' ? u : j,
            0.09 + r * 0.166,
            ax === 'x' ? j : u,
            (R() - 0.5) * 0.12,
            (ax === 'x' ? 0 : PI / 2) + (R() - 0.5) * 0.22 + (R() < 0.5 ? PI : 0),
            (R() - 0.5) * 0.1,
          ),
        );
      }
    const m = this.add(mergeGeometries(g)!, this.mats.sand, undefined, 0);
    m.position.set(x, 0, z);
    const L = n * 0.52;
    this.space.box(x, 0, z, ax === 'x' ? L : 0.42, rows * 0.17 + 0.05, ax === 'x' ? 0.42 : L, 'sand');
  }
  car(x: number, z: number, ry: number) {
    const g = new THREE.Group(),
      F = AS.forge;
    this.mats.burnt ||= std(this.tex.metal, { color: tint(0.75, 0.62, 0.54), metalness: 0.15, side: 2 });
    this.mats.ash ||= std(this.tex.metal, { color: tint(0.22, 0.19, 0.18), side: 2 });
    this.add(F['car-body'].geo, this.mats.burnt, g, 0);
    this.add(F['car-in'].geo, this.mats.ash, g, 0);
    g.position.set(x, -0.02, z);
    g.rotation.y = ry;
    this.scene.add(g);
    const c = Math.abs(Math.cos(ry)),
      n = Math.abs(Math.sin(ry));
    this.space.box(x, 0, z, 4 * c + 1.65 * n, 0.95, 4 * n + 1.65 * c, 'metal');
    this.space.box(x, 0.9, z, 1.9 * c + 1.4 * n, 0.5, 1.9 * n + 1.4 * c, 'metal');
    return g;
  }
  /** «Ластівка»: оливковий фургон, знизу в багні, на боках біла ластівка. */
  makeVan() {
    const g = (this.van = new THREE.Group()),
      F = AS.forge,
      D = this.mats.dark,
      paint = std(this.tex.enamel, { color: tint(0.95, 0.92, 0.62), roughness: 1.05, metalness: 0.05 });
    paint.onBeforeCompile = (s) => {
      s.uniforms.tN = { value: this.tex.spots };
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vL;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvL=position;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vL;uniform sampler2D tN;')
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>\nfloat md=texture2D(tN,vec2(vL.x+vL.z,vL.y*1.6)*.35).g,mu=smoothstep(.15,.6,(1.25-vL.y)*.75+(md-.5)*1.1);diffuseColor.rgb=mix(diffuseColor.rgb*(.75+.5*md),vec3(.115,.088,.06)*(.6+.8*md),mu*.9);roughnessFactor=mix(roughnessFactor,.95,mu);`,
        );
    };
    this.add(F['van-body'].geo, paint, g, 0).name = 'body';
    const mark = X.canvasTex(512, 512, (c) => {
      c.save();
      c.translate(256, 190);
      c.scale(8.2, 8.2);
      c.fillStyle = '#d8d3c3';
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
      c.fillStyle = '#d8d3c3';
      c.font = '700 104px Caveat,cursive';
      c.textAlign = 'center';
      c.fillText('Ластівка', 256, 460);
      // Фарба по трафарету стерлася
      c.globalCompositeOperation = 'destination-out';
      const R = rng(3);
      for (let i = 0; i < 900; i++) {
        c.fillStyle = `rgba(0,0,0,${R() * 0.75})`;
        c.fillRect(R() * 512, R() * 512, 1 + R() * 9, 1 + R() * 3);
      }
    });
    for (const q of [-1, 1]) {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(0.62, 0.62),
        std(null, { map: mark, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, roughness: 0.8 }),
      );
      m.position.set(0.31, 0.9, q * 0.972);
      if (q < 0) m.rotation.y = PI;
      m.receiveShadow = true;
      g.add(m);
    }
    this.add(F['van-glass'].geo, this.mats.glass, g, 0);
    this.add(F['van-dark'].geo, D, g, 0);
    this.add(F['van-metal'].geo, this.mats.steel, g, 0);
    this.add(F['van-head'].geo, this.head, g, 0);
    this.add(
      F['van-tail'].geo,
      new THREE.MeshStandardMaterial({ color: 0x220000, emissive: 0xff2010, emissiveIntensity: 1.6 }),
      g,
      0,
    );
    const cl = new THREE.PointLight(0xffc890, 2.2, 5, 1.6);
    cl.position.set(-1.4, 1.75, 0);
    g.add(cl);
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
      std(null, { map: T.mosaic, roughness: 0.3 }),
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
        bx(0.17, 0.06, 3, -7.82, 0.47, -3.4),
        bx(0.17, 0.06, 2.97, -7.62, 0.47, -3.41, 0, 0.006),
        bx(0.32, 0.44, 0.12, -7.72, 0.22, -4.6),
        bx(0.32, 0.44, 0.12, -7.72, 0.22, -2.2),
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
      this.put('wooden_bucket_01', 7.35, 0.9, -14.15, 0.7);
    }
    // Укриття на вулиці
    this.car(2.1, -30.5, 0.42);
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
    this.car(-2.6, -75.5, 1.9);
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
    for (const [x, y, z, r] of [
      [9.25, 0, -44.3, 0.05],
      [10.45, 0, -44.55, -0.12],
      [9.7, 0.55, -44.4, 0.3],
    ])
      this.put('wooden_crate_02', x, y, z, r, 1.16);
    this.space.box(9.8, 0, -44.4, 2, 1, 0.7, 'wood');
    for (const [x, z] of [
      [-16, -27],
      [-17.4, -27.6],
      [9, -33.5],
    ]) {
      this.add(cy(0.75, 0.75, 1.3, 20, x, 0.75, z, 0, x, PI / 2), std(T.grass, { color: tint(1.7, 1.35, 0.8) }));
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
    // Підвал клубу: ліжко, гасова лампа, рація, аптечка
    this.put('old_bed_frame', -8.6, -0.16, -101.5, PI / 2);
    this.add(bx(1.9, 0.12, 0.84, -8.6, 0.46, -101.5), M.cloth);
    this.put('small_wooden_table_01', -5.6, 0, -102.8, 0, 1.36);
    this.put('vintage_radio_transceiver', -6.02, 0.72, -102.85, 0.2, 0.8);
    this.put('medical_box', -7.2, 0.02, -100.7, 0.7);
    this.put('metal_jerrycan_green', -10.9, 0, -102.9, 0.4);
    this.put('wooden_crate_02', -10.6, 0, -99.2, 1.5);
    this.space.box(-8.6, 0, -101.5, 2, 0.5, 0.95, 'wood');
    this.space.box(-5.6, 0, -102.8, 1.2, 0.8, 0.7, 'wood');
    this.put('vintage_oil_lamp', -5.42, 0.72, -102.8, 0.5, 0.52);
    const fl = new THREE.Mesh(
      new THREE.SphereGeometry(0.022, 10, 8).scale(1, 1.9, 1),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(16, 7.5, 2.2), fog: false }),
    );
    fl.position.set(-5.42, 0.9, -102.8);
    this.scene.add(fl);
    this.lamp = new THREE.PointLight(0xffa860, 14, 11, 1.7);
    this.lamp.position.set(-5.42, 1.2, -102.5);
    this.scene.add(this.lamp);
    this.put('wooden_military_crate', -4.6, 0, -93.4, 0.04);
    this.space.box(-4.6, 0, -93.4, 0.95, 0.46, 0.55, 'wood');
    for (const [x, z, r] of [
      [-10.4, -93.5, PI],
      [-9.1, -93.6, PI + 0.12],
      [4.6, -94.4, 2.6],
      [6.4, -95.6, 1.4],
    ])
      this.put('painted_wooden_bench', x, 0, z, r);
    this.litter();
  }
  trees() {
    /** Голе дерево: гілки вигнуті, тоншають і тягнуться до світла; найтонші дають мереживо на тлі неба. */
    const make = (seed: number, tall: boolean) => {
      const R = rng(seed),
        P: number[] = [],
        U: number[] = [],
        I: number[] = [],
        sides = [8, 5, 4, 3, 3],
        segs = [7, 5, 3, 2, 1],
        kids = tall ? [15, 5, 3, 2] : [8, 6, 5, 3];
      const branch = (p: THREE.Vector3, d: THREE.Vector3, len: number, r: number, n: number) => {
        const S = sides[n],
          K = segs[n],
          st = len / K,
          base = P.length / 3,
          pts: [THREE.Vector3, THREE.Vector3, number][] = [],
          q = p.clone(),
          e = d.clone();
        for (let i = 0; i <= K; i++) {
          const t = i / K,
            rr = r * (1 - t * (n ? 0.72 : 0.6)) * (n || i ? 1 : 1.5),
            a = V(e.z, 0.01, -e.x).normalize(),
            b = V().crossVectors(e, a);
          pts.push([q.clone(), e.clone(), rr]);
          for (let k = 0; k <= S; k++) {
            const g = (k / S) * TAU,
              c = Math.cos(g) * rr,
              s = Math.sin(g) * rr;
            P.push(q.x + a.x * c + b.x * s, q.y + a.y * c + b.y * s, q.z + a.z * c + b.z * s);
            U.push((k / S) * Math.max(0.2, r * 5), (t * len) / 1);
          }
          if (i < K)
            for (let k = 0; k < S; k++) {
              const o = base + i * (S + 1) + k;
              I.push(o, o + S + 1, o + 1, o + 1, o + S + 1, o + S + 2);
            }
          q.addScaledVector(e, st);
          const w = n ? 0.3 : 0.1;
          e.add(V((R() - 0.5) * w, (tall ? 0.16 : 0.05) + (R() - 0.5) * w, (R() - 0.5) * w)).normalize();
        }
        if (n >= 4) return;
        for (let i = 0; i < kids[n]; i++) {
          const t = n ? 0.25 + 0.75 * ((i + R()) / kids[n]) : (tall ? 0.12 : 0.36) + (tall ? 0.86 : 0.62) * ((i + R()) / kids[n]),
            f = Math.min(K - 1e-3, t * K),
            a = pts[Math.floor(f)],
            b = pts[Math.floor(f) + 1],
            m = f % 1,
            g = i * 2.4 + R() * 1.4,
            c = a[1],
            x = V(c.z, 0.01, -c.x).normalize(),
            y = V().crossVectors(c, x),
            sp = (tall ? 0.42 : 0.85) * (0.75 + R() * 0.5),
            dir = c.clone().addScaledVector(x, Math.cos(g) * sp).addScaledVector(y, Math.sin(g) * sp);
          dir.y += tall ? 0.3 : 0.12;
          branch(
            a[0].clone().lerp(b[0], m),
            dir.normalize(),
            len * (n ? 0.62 : tall ? 0.34 : 0.62) * (1.12 - t * 0.5) * (0.8 + R() * 0.4),
            lerp(a[2], b[2], m) * (n ? 0.62 : 0.58),
            n + 1,
          );
        }
      };
      branch(V(0, -0.1, 0), V((R() - 0.5) * 0.14, 1, (R() - 0.5) * 0.14).normalize(), tall ? 12 : 4.6, tall ? 0.2 : 0.17, 0);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
      g.setIndex(I);
      g.computeVertexNormals();
      return g;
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
        im = new THREE.InstancedMesh(make(5 + t * 9, false), this.mats.bark, A.length),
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
      pm = new THREE.InstancedMesh(make(33, true), this.mats.bark, n),
      o = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      const s = i % 2 ? 1 : -1;
      if (i < 46) o.position.set(s * (30 + R() * 26), 0, 10 - R() * 150);
      else o.position.set((R() - 0.5) * 110, 0, -122 - R() * 34);
      o.rotation.y = R() * TAU;
      o.scale.setScalar(0.75 + R() * 0.55);
      o.updateMatrix();
      pm.setMatrixAt(i, o.matrix);
    }
    pm.frustumCulled = false;
    this.scene.add(pm);
  }
  far() {
    const R = rng(91),
      wl: G[] = [],
      rf: G[] = [];
    for (let i = 0; i < 22; i++) {
      const s = i % 2 ? 1 : -1,
        x = i < 14 ? s * (34 + R() * 22) : (R() - 0.5) * 120,
        z = i < 14 ? 8 - R() * 130 : -135 - R() * 20,
        w = 8 + R() * 3,
        d = 6 + R() * 2,
        a = R() * 0.3 + (R() < 0.5 ? PI / 2 : 0),
        h = 2.3 + R() * 0.6,
        tri = new THREE.Shape();
      tri.moveTo(-d / 2, 0);
      tri.lineTo(d / 2, 0);
      tri.lineTo(0, h);
      wl.push(
        at(
          merge([
            bx(w, 2.7, d, 0, 1.35),
            at(new THREE.ExtrudeGeometry(tri, { depth: w - 0.1, bevelEnabled: false }), -w / 2 + 0.05, 2.7, 0, 0, PI / 2),
            bx(0.6, 1.5, 0.6, w * 0.2, 2.7 + h * 0.8, 0.5),
          ]),
          x,
          0,
          z,
          0,
          a,
        ),
      );
      const sl = Math.atan2(h, d / 2),
        l = Math.hypot(h, d / 2) + 0.5;
      rf.push(
        at(
          merge(
            [-1, 1].map((q) => bx(w + 0.8, 0.07, l, 0, 2.7 + h / 2 - 0.2, q * (d / 4 + 0.2), q * sl)),
          ),
          x,
          0,
          z,
          0,
          a,
        ),
      );
    }
    this.add(merge(wl), std(this.tex.wall, { color: tint(0.8, 0.77, 0.7) })).castShadow = false;
    this.add(merge(rf), this.mats.slate).castShadow = false;
    this.woods();
    for (const [x0, x1, z0, z1] of [
      [-30, -26, -110, 20],
      [26, 30, -110, 20],
      [-30, 30, -112, -108],
      [-30, 30, 14, 18],
    ])
      this.space.add({ x0, x1, z0, z1, y0: 0, y1: 9, kind: 'none', see: false, shot: false });
  }
  /** Смуга лісу на обрії: ховає край землі й дає небу темну основу. */
  woods() {
    const R = rng(77),
      t = X.canvasTex(2048, 128, (c) => {
        c.clearRect(0, 0, 2048, 128);
        c.fillStyle = c.strokeStyle = '#fff';
        c.fillRect(0, 108, 2048, 20);
        for (let i = 0; i < 1500; i++) {
          const x = R() * 2048,
            h = 16 + R() * 34 + Math.sin(x * 0.0123) * 12 + Math.sin(x * 0.041) * 7;
          c.lineWidth = 0.6 + R() * 1.4;
          c.beginPath();
          c.moveTo(x, 116);
          c.lineTo(x + (R() - 0.5) * 5, 116 - h);
          c.stroke();
          c.lineWidth = 0.5;
          for (let k = 0; k < 9; k++) {
            const y = 116 - h * (0.35 + R() * 0.6),
              s = (R() - 0.5) * 15;
            c.beginPath();
            c.moveTo(x, y);
            c.lineTo(x + s, y - Math.abs(s) * (0.6 + R()));
            c.stroke();
          }
        }
      });
    t.wrapS = THREE.RepeatWrapping;
    t.repeat.x = 3;
    const m = new THREE.MeshBasicMaterial({ map: t, transparent: true, side: THREE.BackSide, fog: false, depthWrite: false }),
      r = new THREE.Mesh(new THREE.CylinderGeometry(172, 172, 17, 96, 1, true), m);
    r.position.set(0, 6.6, -55);
    r.renderOrder = -5;
    this.scene.add(r);
    this.forest = m;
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
    this.hemi.intensity = lerp(0.5, 0.35, D) + this.flash.value * 0.5;
    this.hemi.color.setRGB(lerp(0.2, 0.62, D), lerp(0.32, 0.5, D), lerp(0.58, 0.62, D));
    this.hemi.groundColor.setRGB(lerp(0.05, 0.22, D), lerp(0.05, 0.16, D), lerp(0.06, 0.13, D));
    const m = this.moon,
      a = V(0.42, 0.4, -0.78)
        .lerp(V(0.22, 0.15, -0.96), smooth(0.35, 1, D))
        .normalize(),
      k = 2,
      cx = Math.round(clamp(cam.x, -8, 8) / k) * k,
      cz = Math.round((cam.z - 16) / k) * k,
      sun = smooth(0.42, 1, D);
    m.target.position.set(cx, 0, cz);
    m.position.set(cx + a.x * 62, a.y * 62, cz + a.z * 62);
    m.color.setRGB(
      lerp(0.5, 1, smooth(0.3, 0.8, D)),
      lerp(0.68, 0.56, smooth(0.3, 0.8, D)),
      lerp(1, 0.27, smooth(0.3, 0.8, D)),
    );
    m.intensity = 1.15 * (1 - smooth(0.25, 0.6, D)) + 5 * sun + 0.08;
    this.fog.color.setRGB(lerp(0.0075, 0.21, D), lerp(0.0125, 0.135, D), lerp(0.024, 0.135, D));
    this.fog.color.r += this.flash.value * 0.03;
    this.fog.density = lerp(0.0062, 0.0046, D);
    air.dir.set([a.x, a.y * 0.6, a.z]);
    air.col.set([lerp(0.024, 0.62, sun), lerp(0.04, 0.27, sun), lerp(0.075, 0.09, sun)]);
    air.low.set([lerp(0.021, 0.018, D), 0.42]);
    this.forest.color.copy(this.fog.color).multiplyScalar(lerp(0.5, 0.36, D));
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
