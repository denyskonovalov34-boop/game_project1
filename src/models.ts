import * as THREE from 'three';
import { at, bx, cy, merge } from './world';
import { PI, TAU } from './util';
type G = THREE.BufferGeometry;
/** Тіло, натягнуте на перерізи: так виходять округлі, а не кубічні форми. */
export interface Sec {
  y: number;
  rx: number;
  rz: number;
  x?: number;
  z?: number;
  e?: number;
}
export function loft(S: Sec[], n = 14, cap = true): G {
  const P: number[] = [],
    I: number[] = [];
  S.forEach((s) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU,
        c = Math.cos(a),
        d = Math.sin(a),
        e = 2 / (s.e || 2.4);
      P.push(
        (s.x || 0) + Math.sign(c) * Math.abs(c) ** e * s.rx,
        s.y,
        (s.z || 0) + Math.sign(d) * Math.abs(d) ** e * s.rz,
      );
    }
  });
  const up = S[S.length - 1].y > S[0].y;
  for (let j = 0; j < S.length - 1; j++)
    for (let i = 0; i < n; i++) {
      const a = j * n + i,
        b = j * n + ((i + 1) % n),
        c = a + n,
        d = b + n;
      up ? I.push(a, c, b, b, c, d) : I.push(a, b, c, b, d, c);
    }
  if (cap)
    for (const [j, f] of [
      [0, !up],
      [S.length - 1, up],
    ] as [number, boolean][]) {
      const k = P.length / 3,
        s = S[j];
      P.push(s.x || 0, s.y, s.z || 0);
      for (let i = 0; i < n; i++) {
        const a = j * n + i,
          b = j * n + ((i + 1) % n);
        f ? I.push(k, b, a) : I.push(k, a, b);
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setIndex(I);
  g.computeVertexNormals();
  return g;
}
/** Складки тканини. */
export const crease = (g: G, k: number, f = 1) => {
  const p = g.attributes.position,
    n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i),
      d = (Math.sin(y * 61 * f + x * 23 + z * 31) * 0.5 + Math.sin(y * 37 * f - x * 41 + z * 19) * 0.5) * k;
    p.setXYZ(i, x + n.getX(i) * d, y, z + n.getZ(i) * d);
  }
  g.computeVertexNormals();
  return g;
};
/** Фарбує деталь і кладе її розгортку в потрібну половину атласу: камуфляж або гладка тканина. */
export const tag = (g: G, camo: boolean, col: number, k = 0.9): G => {
  const q = g.index ? g.toNonIndexed() : g,
    p = q.attributes.position,
    nn = q.attributes.normal,
    N = p.count,
    u = new Float32Array(N * 2),
    c = new Float32Array(N * 3),
    C = new THREE.Color(col);
  q.computeBoundingBox();
  const b = q.boundingBox!;
  for (let t = 0; t < N; t += 3) {
    let x = 0,
      y = 0,
      z = 0;
    for (let i = t; i < t + 3; i++) {
      x += Math.abs(nn.getX(i));
      y += Math.abs(nn.getY(i));
      z += Math.abs(nn.getZ(i));
    }
    for (let i = t; i < t + 3; i++) {
      let a, d;
      if (x > y && x > z) {
        a = p.getZ(i) - b.min.z;
        d = p.getY(i);
      } else if (y > z) {
        a = p.getX(i) - b.min.x;
        d = p.getZ(i);
      } else {
        a = p.getX(i) - b.min.x;
        d = p.getY(i);
      }
      u[i * 2] = Math.min(0.485, a * k + 0.012) + (camo ? 0 : 0.5);
      u[i * 2 + 1] = d * k * 2;
      c[i * 3] = C.r;
      c[i * 3 + 1] = C.g;
      c[i * 3 + 2] = C.b;
    }
  }
  q.setAttribute('uv', new THREE.BufferAttribute(u, 2));
  q.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return q;
};
const W = 0xffffff,
  sph = (r: number, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, n = 12) => {
    const g = new THREE.SphereGeometry(r, n, Math.round(n * 0.7));
    g.scale(sx, sy, sz);
    return at(g, x, y, z);
  };
const T = (g: G[], camo: boolean, col: number) =>
  tag(
    merge(
      g.map((x) => {
        const q = x.index ? x.toNonIndexed() : x;
        q.deleteAttribute('uv');
        return q;
      }),
    ),
    camo,
    col,
  );

/** Автомат: ствол дивиться у −Z, приклад у нулі. */
export function rifle(fine = false) {
  const n = fine ? 18 : 8,
    blk = 0x24272a,
    gun = 0x33383c,
    pol = 0x2b2a26,
    A: G[] = [],
    B: G[] = [],
    C: G[] = [];
  A.push(
    bx(0.034, 0.06, 0.25, 0, 0.012, -0.36),
    bx(0.03, 0.022, 0.24, 0, 0.05, -0.355),
    cy(0.0095, 0.0095, 0.36, n, 0, 0.022, -0.72, PI / 2),
    cy(0.0155, 0.0155, 0.07, n, 0, 0.022, -0.905, PI / 2),
    cy(0.011, 0.012, 0.17, n, 0, 0.05, -0.6, PI / 2),
    bx(0.02, 0.05, 0.03, 0, 0.05, -0.8),
    bx(0.004, 0.03, 0.004, 0, 0.085, -0.8),
    bx(0.026, 0.012, 0.16, 0, 0.07, -0.37),
    bx(0.008, 0.012, 0.05, 0.022, 0.03, -0.32),
    bx(0.006, 0.05, 0.004, 0.01, -0.035, -0.275, 0.3),
    bx(0.012, 0.004, 0.075, 0, -0.047, -0.3),
  );
  if (fine) {
    for (let i = 0; i < 11; i++) A.push(bx(0.028, 0.006, 0.0075, 0, 0.0785, -0.3 - i * 0.0148));
    for (let i = 0; i < 3; i++) A.push(bx(0.034, 0.004, 0.008, 0, 0.022, -0.885 - i * 0.014));
    A.push(
      cy(0.0045, 0.0045, 0.036, 8, 0, 0.02, -0.452, 0, 0, PI / 2),
      cy(0.0045, 0.0045, 0.036, 8, 0, 0.005, -0.26, 0, 0, PI / 2),
      bx(0.003, 0.014, 0.12, 0.0185, 0.03, -0.36),
      cy(0.004, 0.004, 0.3, 8, 0, 0.0, -0.7, PI / 2),
    );
  }
  B.push(
    bx(0.042, 0.052, 0.19, 0, 0.022, -0.575),
    bx(0.034, 0.02, 0.16, 0, 0.058, -0.575),
    bx(0.03, 0.1, 0.038, 0, -0.056, -0.245, 0.28),
    bx(0.028, 0.085, 0.03, 0, -0.02, -0.02),
    bx(0.026, 0.035, 0.2, 0, 0.008, -0.13),
    bx(0.022, 0.03, 0.14, 0, -0.028, -0.09, -0.24),
  );
  if (fine) {
    for (const s of [-1, 1])
      for (let i = 0; i < 5; i++) B.push(bx(0.003, 0.03, 0.016, s * 0.0215, 0.022, -0.505 - i * 0.033));
    for (let i = 0; i < 5; i++) B.push(bx(0.032, 0.004, 0.036, 0, -0.03 - i * 0.014, -0.238 + i * 0.0042, 0.28));
    B.push(bx(0.034, 0.012, 0.05, 0, -0.006, -0.64));
  }
  for (let i = 0; i < 4; i++)
    C.push(
      bx(0.023, 0.052, 0.058 - i * 0.001, 0, -0.052 - i * 0.044, -0.392 - i * i * 0.0062 - i * 0.003, 0.1 + i * 0.115),
    );
  const paint = (g: G[], c: number) =>
    tag(
      merge(
        g.map((x) => {
          const q = x.index ? x.toNonIndexed() : x;
          q.deleteAttribute('uv');
          return q;
        }),
      ),
      false,
      c,
      1.2,
    );
  return { body: merge([paint(A, gun), paint(B, pol)]), mag: paint(C, blk) };
}
export const rifleWhole = () => {
  const r = rifle();
  const o: G[] = [bx(0.03, 0.04, 0.05, 0, 0.1, -0.39), cy(0.018, 0.018, 0.06, 10, 0, 0.112, -0.39, PI / 2)];
  return merge([r.body, r.mag, tag(merge(o), false, 0x1b1d1f)]);
};

export interface Kit {
  parts: Record<string, G>;
  heads: Record<string, G>;
}
/** Комплект деталей бійця. Кожна деталь починається в суглобі й росте вниз, «перед» дивиться у −Z. */
export function kit(side: 'ua' | 'ru'): Kit {
  const ua = side === 'ua',
    gear = ua ? 0x6f6a4c : 0x3d4230,
    dark = 0x23231f,
    boot = ua ? 0x5a4a36 : 0x1f1d1b,
    glove = ua ? 0x4b4a3a : 0x22221f,
    band = ua ? 0xffd83a : 0xb9b4a8,
    skin = 0xb98a6c,
    P: Record<string, G> = {};
  P.pelvis = merge([
    T(
      [
        crease(
          loft([
            { y: 0.1, rx: 0.155, rz: 0.115 },
            { y: 0.03, rx: 0.17, rz: 0.125 },
            { y: -0.06, rx: 0.175, rz: 0.13 },
            { y: -0.13, rx: 0.15, rz: 0.115 },
          ]),
          0.005,
        ),
      ],
      true,
      W,
    ),
    T(
      [
        loft([
          { y: 0.085, rx: 0.18, rz: 0.138 },
          { y: 0.035, rx: 0.18, rz: 0.138 },
        ]),
        bx(0.075, 0.13, 0.07, 0.19, -0.03, 0.03),
        bx(0.1, 0.14, 0.075, -0.19, -0.03, 0.05),
        bx(0.14, 0.1, 0.07, 0, 0.02, 0.16),
      ],
      false,
      gear,
    ),
  ]);
  // Тулуб від попереку до шиї (довжина .5)
  P.torso = merge([
    T(
      [
        crease(
          loft([
            { y: -0.02, rx: 0.15, rz: 0.11 },
            { y: 0.12, rx: 0.155, rz: 0.115 },
            { y: 0.3, rx: 0.185, rz: 0.125 },
            { y: 0.42, rx: 0.19, rz: 0.115 },
            { y: 0.49, rx: 0.12, rz: 0.085 },
            { y: 0.54, rx: 0.062, rz: 0.062 },
          ]),
          0.006,
        ),
        sph(0.085, 0.165, 0.43, 0, 1, 0.95, 0.95),
        sph(0.085, -0.165, 0.43, 0, 1, 0.95, 0.95),
      ],
      true,
      W,
    ),
    T(
      [
        loft([
          { y: 0.1, rx: 0.165, rz: 0.148, e: 3.4 },
          { y: 0.2, rx: 0.178, rz: 0.156, e: 3.4 },
          { y: 0.34, rx: 0.176, rz: 0.156, e: 3.4 },
          { y: 0.455, rx: 0.118, rz: 0.142, e: 3 },
        ]),
        bx(0.06, 0.1, 0.3, 0.115, 0.455, 0, 0, 0, -0.2),
        bx(0.06, 0.1, 0.3, -0.115, 0.455, 0, 0, 0, 0.2),
        bx(0.08, 0.145, 0.05, -0.085, 0.18, -0.17),
        bx(0.08, 0.145, 0.05, 0, 0.18, -0.175),
        bx(0.08, 0.145, 0.05, 0.085, 0.18, -0.17),
        bx(0.16, 0.075, 0.035, 0, 0.32, -0.165),
        bx(0.06, 0.12, 0.05, 0.14, 0.31, -0.15),
        bx(0.05, 0.04, 0.12, 0.185, 0.2, 0),
        bx(0.05, 0.12, 0.12, -0.19, 0.2, 0.02),
      ],
      false,
      gear,
    ),
    T(
      [
        bx(0.055, 0.1, 0.03, 0.145, 0.35, -0.178),
        cy(0.004, 0.003, 0.2, 5, 0.165, 0.5, -0.17, 0, 0, -0.08),
        bx(0.07, 0.13, 0.012, -0.085, 0.205, -0.2),
        bx(0.07, 0.13, 0.012, 0, 0.205, -0.205),
        bx(0.07, 0.13, 0.012, 0.085, 0.205, -0.2),
      ],
      false,
      dark,
    ),
    T([bx(0.11, 0.035, 0.006, 0, 0.345, -0.186)], false, ua ? 0x2f6fd0 : 0x6a6a5a),
    ...(ua ? [T([bx(0.11, 0.03, 0.007, 0, 0.313, -0.1865)], false, 0xffd23a)] : []),
  ]);
  P.pack = T(
    [
      loft([
        { y: 0.05, rx: 0.15, rz: 0.09, z: 0.2, e: 4 },
        { y: 0.22, rx: 0.165, rz: 0.11, z: 0.22, e: 4 },
        { y: 0.42, rx: 0.15, rz: 0.09, z: 0.2, e: 4 },
      ]),
      bx(0.2, 0.13, 0.05, 0, 0.16, 0.34),
      bx(0.07, 0.2, 0.05, 0.16, 0.2, 0.24),
      bx(0.07, 0.2, 0.05, -0.16, 0.2, 0.24),
    ],
    ua,
    ua ? W : 0x4a4e38,
  );
  const sleeve = (l: number, a: number, b: number) =>
    crease(
      loft(
        [
          { y: 0.03, rx: a * 0.9, rz: a * 0.9 },
          { y: -0.02, rx: a, rz: a },
          { y: -l * 0.5, rx: (a + b) / 2 + 0.004, rz: (a + b) / 2 + 0.004 },
          { y: -l - 0.02, rx: b, rz: b },
        ],
        10,
      ),
      0.0045,
      1.3,
    );
  P.arm = merge([
    T([sleeve(0.29, 0.062, 0.05), sph(0.052, 0, -0.29, 0)], true, W),
    T(
      [
        loft(
          [
            { y: -0.09, rx: 0.064, rz: 0.064 },
            { y: -0.125, rx: 0.062, rz: 0.062 },
          ],
          12,
          false,
        ),
      ],
      false,
      band,
    ),
  ]);
  P.fore = merge([
    T([sleeve(0.23, 0.05, 0.038)], true, W),
    T(
      [
        loft(
          [
            { y: -0.235, rx: 0.034, rz: 0.04 },
            { y: -0.27, rx: 0.03, rz: 0.046 },
            { y: -0.33, rx: 0.026, rz: 0.044 },
            { y: -0.35, rx: 0.018, rz: 0.032 },
          ],
          10,
        ),
        bx(0.02, 0.05, 0.022, 0.022, -0.285, -0.04, 0.4),
      ],
      false,
      glove,
    ),
  ]);
  P.thigh = merge([
    T(
      [
        crease(
          loft(
            [
              { y: 0.04, rx: 0.085, rz: 0.095 },
              { y: -0.05, rx: 0.092, rz: 0.1 },
              { y: -0.25, rx: 0.075, rz: 0.08 },
              { y: -0.43, rx: 0.058, rz: 0.062 },
            ],
            12,
          ),
          0.006,
        ),
        sph(0.06, 0, -0.43, 0),
      ],
      true,
      W,
    ),
    T([bx(0.05, 0.16, 0.13, 0.085, -0.2, 0)], true, 0xd0d0d0),
  ]);
  P.shin = merge([
    T(
      [
        crease(
          loft(
            [
              { y: 0.02, rx: 0.06, rz: 0.064 },
              { y: -0.12, rx: 0.063, rz: 0.07, z: 0.01 },
              { y: -0.3, rx: 0.052, rz: 0.056, z: 0.005 },
              { y: -0.36, rx: 0.056, rz: 0.06 },
            ],
            12,
          ),
          0.0055,
        ),
      ],
      true,
      W,
    ),
    T(
      [
        loft(
          [
            { y: 0.07, rx: 0.05, rz: 0.03, z: -0.052 },
            { y: 0, rx: 0.058, rz: 0.034, z: -0.056 },
            { y: -0.08, rx: 0.048, rz: 0.028, z: -0.05 },
          ],
          10,
        ),
      ],
      false,
      gear,
    ),
    T(
      [
        loft(
          [
            { y: -0.3, rx: 0.052, rz: 0.055 },
            { y: -0.43, rx: 0.046, rz: 0.056 },
          ],
          12,
        ),
      ],
      false,
      boot,
    ),
  ]);
  P.foot = T(
    [
      loft(
        [
          { y: 0.04, rx: 0.045, rz: 0.06, z: 0.01 },
          { y: -0.02, rx: 0.048, rz: 0.115, z: -0.045, e: 2.8 },
          { y: -0.055, rx: 0.05, rz: 0.135, z: -0.055, e: 3 },
          { y: -0.085, rx: 0.052, rz: 0.14, z: -0.055, e: 3 },
        ],
        12,
      ),
    ],
    false,
    boot,
  );
  P.rifle = rifleWhole();
  const base = (skinC: number, cloth: number) => [
    T(
      [
        loft([
          { y: -0.08, rx: 0.055, rz: 0.06, z: 0.015 },
          { y: 0, rx: 0.058, rz: 0.062, z: 0.01 },
          { y: 0.04, rx: 0.066, rz: 0.085, z: -0.005 },
          { y: 0.1, rx: 0.076, rz: 0.1, z: 0 },
          { y: 0.17, rx: 0.079, rz: 0.102, z: 0.003 },
          { y: 0.23, rx: 0.062, rz: 0.08, z: 0.006 },
          { y: 0.255, rx: 0.03, rz: 0.04, z: 0.006 },
        ]),
        bx(0.022, 0.04, 0.03, 0, 0.105, -0.1, -0.25),
      ],
      false,
      skinC,
    ),
    T(
      [
        loft([
          { y: -0.1, rx: 0.07, rz: 0.075, z: 0.012 },
          { y: -0.02, rx: 0.072, rz: 0.078, z: 0.01 },
          { y: 0.02, rx: 0.066, rz: 0.075, z: 0.008 },
        ]),
      ],
      false,
      cloth,
    ),
    T([sph(0.0085, 0.03, 0.137, -0.092), sph(0.0085, -0.03, 0.137, -0.092)], false, 0x0e0c0b),
    T(
      [
        bx(0.036, 0.008, 0.012, 0.031, 0.156, -0.096, 0, -0.2, 0.08),
        bx(0.036, 0.008, 0.012, -0.031, 0.156, -0.096, 0, 0.2, -0.08),
      ],
      false,
      0x2a1e16,
    ),
  ];
  const helmet = (camo: boolean, c: number) => {
    const h = new THREE.SphereGeometry(0.128, 18, 12, 0, TAU, 0, PI * 0.56);
    h.scale(0.94, 1, 1.12);
    at(h, 0, 0.165, 0.004, -0.06);
    const rim = loft(
      [
        { y: 0.15, rx: 0.122, rz: 0.146 },
        { y: 0.128, rx: 0.119, rz: 0.14, z: 0.012 },
      ],
      18,
      false,
    );
    return [
      T([h, rim], camo, c),
      T(
        [
          bx(0.045, 0.05, 0.02, 0, 0.235, -0.132, -0.35),
          loft([
            { y: 0.16, rx: 0.022, rz: 0.04, x: 0.112 },
            { y: 0.07, rx: 0.026, rz: 0.044, x: 0.104 },
          ]),
          loft([
            { y: 0.16, rx: 0.022, rz: 0.04, x: -0.112 },
            { y: 0.07, rx: 0.026, rz: 0.044, x: -0.104 },
          ]),
          bx(0.008, 0.13, 0.02, 0.082, 0.06, -0.04, 0.3),
          bx(0.008, 0.13, 0.02, -0.082, 0.06, -0.04, 0.3),
          bx(0.15, 0.02, 0.03, 0, 0.0, -0.068),
        ],
        false,
        dark,
      ),
    ];
  };
  const buff = (c: number) =>
      T(
        [
          loft([
            { y: -0.02, rx: 0.072, rz: 0.082, z: 0.004 },
            { y: 0.03, rx: 0.072, rz: 0.096, z: -0.008 },
            { y: 0.09, rx: 0.081, rz: 0.11, z: -0.004 },
            { y: 0.112, rx: 0.081, rz: 0.108, z: 0 },
          ]),
          bx(0.026, 0.03, 0.02, 0, 0.1, -0.108, -0.3),
        ],
        false,
        c,
      ),
    gog = [
      T(
        [
          loft(
            [
              { y: 0.205, rx: 0.118, rz: 0.146, e: 3 },
              { y: 0.255, rx: 0.108, rz: 0.138, e: 3 },
            ],
            18,
            false,
          ),
          bx(0.15, 0.062, 0.04, 0, 0.225, -0.142, -0.25),
        ],
        false,
        dark,
      ),
      T([bx(0.132, 0.044, 0.01, 0, 0.227, -0.164, -0.25)], false, 0x4c5a5c),
    ],
    H: Record<string, G> = {};
  if (ua) {
    H.rutha = merge([
      ...base(0xc59a7c, 0x55583f),
      ...helmet(true, W),
      buff(0x3f4636),
      ...gog,
      T(
        [0, 1, 2, 3, 4, 5].map((i) =>
          sph(
            0.022 - i * 0.0016,
            0.012 * (i % 2 ? 1 : -1),
            0.05 - i * 0.036,
            0.105 + Math.sin(i * 0.5) * 0.02,
            1,
            1.15,
            1,
            8,
          ),
        ),
        false,
        0x6b3f1f,
      ),
    ]);
    H.bee = merge([
      ...base(0xb07f60, 0x5a5a44),
      ...helmet(true, W),
      T(
        [
          loft([
            { y: -0.045, rx: 0.03, rz: 0.03, z: -0.07 },
            { y: 0.01, rx: 0.055, rz: 0.05, z: -0.06 },
            { y: 0.06, rx: 0.066, rz: 0.07, z: -0.04 },
            { y: 0.085, rx: 0.07, rz: 0.07, z: -0.03 },
          ]),
          bx(0.066, 0.016, 0.03, 0, 0.083, -0.102),
        ],
        false,
        0x9c958a,
      ),
    ]);
    H.student = merge([
      ...base(0xc29a82, 0x55583f),
      T(
        [
          loft([
            { y: 0.15, rx: 0.084, rz: 0.106, z: 0.008 },
            { y: 0.21, rx: 0.084, rz: 0.106, z: 0.008 },
            { y: 0.262, rx: 0.05, rz: 0.062, z: 0.01 },
            { y: 0.275, rx: 0.02, rz: 0.03, z: 0.01 },
          ]),
        ],
        false,
        0x3a2a1c,
      ),
      T(
        [
          loft(
            [
              { y: 0.165, rx: 0.086, rz: 0.109, z: 0.006 },
              { y: 0.2, rx: 0.087, rz: 0.109, z: 0.006 },
            ],
            14,
            false,
          ),
        ],
        false,
        0xd9d2c2,
      ),
    ]);
  } else {
    H.a = merge([...base(0xa98066, 0x2c2e26), ...helmet(true, 0xd8d8d0), buff(0x26281f), ...gog]);
    H.b = merge([...base(0xa98066, 0x2c2e26), ...helmet(false, 0x4a5038), buff(0x1c1d1a)]);
  }
  return { parts: P, heads: H };
}
