import * as THREE from 'three';
/** Завантаження справжніх матеріалів: скани поверхонь, небо, люди, речі. Джерела й ліцензії: docs/credits.md */
const BASE = 'a/';
export interface Surf {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
}
export interface Mesh3 {
  geo: THREE.BufferGeometry;
  j?: Record<string, [number, number, number]>;
  s?: [number, number, number];
}
/** Поверхня й скільки метрів вона займає в житті: від цього залежить справжній розмір цегли чи дошки. */
const SURF: Record<string, number> = {
  asphalt: 3,
  mud: 1.7,
  grass: 2,
  leaves: 2.6,
  plaster: 1.6,
  wall: 2.5,
  brick: 1.5,
  paper: 2.4,
  planks: 1.6,
  paint: 1,
  slate: 1.8,
  concrete: 2.4,
  metal: 1.6,
  enamel: 1.4,
  bark: 0.9,
  sack: 0.36,
  floor: 1.8,
};
const SKIN = ['p-bee', 'p-ruta', 'p-student', 'p-a', 'p-b', 'o-grass'];
export const A = {
  surf: {} as Record<string, Surf>,
  skin: {} as Record<string, Surf>,
  sky: {} as Record<'night' | 'dawn', THREE.Texture>,
  people: {} as Record<string, Mesh3>,
  props: {} as Record<string, Mesh3>,
  forge: {} as Record<string, Mesh3>,
  mat: {} as Record<string, THREE.MeshStandardMaterial>,
};
let aniso = 8;
export const setAniso = (n: number) => {
  aniso = n;
};
// Нормаль і шорсткість лежать в одній картинці: RG напрям, B шорсткість. Так удвічі менше пам’яті відеокарти.
const C = THREE.ShaderChunk as any;
C.normal_fragment_maps = C.normal_fragment_maps.replace(
  '#if defined( USE_PACKED_NORMALMAP )',
  '#if defined( USE_PACKED_NORMALMAP ) || defined( NR )',
);
C.roughnessmap_fragment = C.roughnessmap_fragment.replace(
  'roughnessFactor *= texelRoughness.g;',
  '#ifdef NR\nroughnessFactor *= texelRoughness.b;\n#else\nroughnessFactor *= texelRoughness.g;\n#endif',
);
const file = async (n: string) => {
  for (let k = 0; ; k++) {
    try {
      const r = await fetch(BASE + n);
      if (!r.ok) throw new Error(n + ' ' + r.status);
      return r;
    } catch (e) {
      if (k > 2) throw e;
      await new Promise((ok) => setTimeout(ok, 400 * (k + 1)));
    }
  }
};
const image = async (n: string, srgb: boolean, size = 0) => {
  const b = await (await file(n)).blob(),
    i = await createImageBitmap(b, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }),
    t = new THREE.Texture(i as any);
  t.flipY = false;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (size) t.repeat.setScalar(1 / size);
  t.needsUpdate = true;
  return t;
};
const pair = async (n: string, size = 0): Promise<Surf> => {
  const [map, nr] = await Promise.all([image(n + '.webp', true, size), image(n + '-n.jpg', false, size)]);
  nr.userData.nr = true;
  return { map, normalMap: nr, roughnessMap: nr };
};
const TA: any = { f: Float32Array, I: Uint32Array, H: Uint16Array, B: Uint8Array, b: Int8Array, h: Int16Array };
const meshes = async (n: string) => {
  const { mesh: h, data } = await file(n + '.json').then((r) => r.json()),
    t = atob(data),
    u = new Uint8Array(t.length);
  for (let i = 0; i < u.length; i++) u[i] = t.charCodeAt(i);
  const b = u.buffer,
    o: Record<string, Mesh3> = {},
    a = (d: [string, number, number]) => new TA[d[0]](b, d[1], d[2]);
  for (const k in h) {
    const e = h[k],
      g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(a(e.p), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(a(e.n), 4, true));
    g.setAttribute('uv', new THREE.BufferAttribute(a(e.u), 2));
    g.setIndex(new THREE.BufferAttribute(a(e.i), 1));
    if (e.b) {
      g.setAttribute('bI', new THREE.BufferAttribute(a(e.b), 4));
      g.setAttribute('bW', new THREE.BufferAttribute(a(e.w), 4, true));
    }
    if (e.c) g.setAttribute('aC', new THREE.BufferAttribute(a(e.c), 4, true));
    o[k] = { geo: g, j: e.j, s: e.s };
  }
  return o;
};
export const std = (s: Surf | null, o: any = {}) => {
  const m = new THREE.MeshStandardMaterial({
    ...(s ? { map: s.map, normalMap: s.normalMap, roughnessMap: s.roughnessMap } : {}),
    roughness: 1,
    ...o,
  });
  if (m.normalMap?.userData.nr) m.defines = { ...m.defines, NR: '' };
  return m;
};
/** Річ із набору: спільна форма й матеріал, тож десять однакових коштують майже як одна. */
export const prop = (n: string, o: any = {}) => {
  const k = n + JSON.stringify(o),
    m = (A.mat[k] ||= std(A.skin['o-' + n], o)),
    e = new THREE.Mesh(A.props[n].geo, m);
  e.castShadow = e.receiveShadow = true;
  return e;
};
export async function load(tell: (v: number) => void) {
  const jobs: (() => Promise<void>)[] = [];
  for (const n in SURF)
    jobs.push(async () => {
      A.surf[n] = await pair(n, SURF[n]);
    });
  for (const n of SKIN)
    jobs.push(async () => {
      A.skin[n] = await pair(n);
    });
  for (const n of ['night', 'dawn'] as const)
    jobs.push(async () => {
      const t = await image(`sky-${n}.jpg`, false);
      t.wrapT = THREE.ClampToEdgeWrapping;
      A.sky[n] = t;
    });
  jobs.push(
    async () => {
      A.people = await meshes('people');
    },
    async () => {
      A.forge = await meshes('forge');
    },
    async () => {
      A.props = await meshes('props');
      await Promise.all(
        Object.keys(A.props)
          .filter((n) => !n.startsWith('grass'))
          .map(async (n) => {
            A.skin['o-' + n] = await pair('o-' + n);
          }),
      );
    },
  );
  let done = 0;
  const all = jobs.length;
  // По шість за раз: і швидко, і смужка рухається рівно.
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      while (jobs.length) {
        await jobs.shift()!();
        tell(++done / all);
      }
    }),
  );
}
