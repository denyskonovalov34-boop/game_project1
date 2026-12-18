"""Речі й трава: моделі Poly Haven (CC0), спрощені у Blender до ігрової ваги."""
from ph import *
from pack import *
import bpy, cv2, sys
PROPS = {  # трикутників, розмір картинки
    'wooden_military_crate': (2600, 1024), 'old_tyre': (1300, 512), 'metal_jerrycan_green': (1500, 512), 'barrel_03': (1473, 512),
    'wooden_bucket_01': (1600, 512), 'vintage_oil_lamp': (3000, 512), 'old_bed_frame': (5000, 512), 'painted_wooden_bench': (630, 512),
    'medical_box': (1800, 512), 'tree_stump_01': (2400, 1024), 'dry_branches_medium_01': (3600, 1024), 'covered_car': (6000, 1024),
    'wooden_crate_02': (2200, 512), 'vintage_radio_transceiver': (7000, 1024), 'wooden_ladder': (2600, 512), 'food_apple_01': (420, 256),
    'small_wooden_table_01': (1400, 512), 'rusted_wheel_rim_01': (1500, 512), 'portable_generator': (6000, 1024),
}
def bring(i):
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=gltf(i))
    return [o for o in bpy.data.objects if o.type == 'MESH']
def only(o, i):
    """Лишає тільки головний матеріал: скло й дрібні додатки мали б власні картинки."""
    import bmesh
    bad = [k for k, m in enumerate(o.data.materials) if m.name != i]
    if bad and i != 'covered_car':
        b = bmesh.new(); b.from_mesh(o.data); bmesh.ops.delete(b, geom=[f for f in b.faces if f.material_index in bad], context='FACES'); b.to_mesh(o.data); b.free()
    return o
def slim(o, n):
    t = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if t > n: o.modifiers.new('d', 'DECIMATE').ratio = n / t
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); me.transform(o.matrix_world); return me
def skin(i, name, sz, alpha=False, f=lambda c: c):
    d = files(i)['gltf']['1k']['gltf']['include']; b = f'{RAW}/{i}/gltf_1k/'
    def r(s, fl=1):
        k = [k for k in d if k.startswith(f'textures/{i}{s}') and k.endswith(('jpg', 'png'))]
        return cv2.resize(cv2.imread(b + k[0], fl), (sz, sz), interpolation=cv2.INTER_AREA) if k else None
    c, n, a = r('_diff'), r('_nor'), r('_arm')
    if a is None: a = np.dstack([r('_rough')[..., 0] * 0, r('_rough')[..., 0], (r('_ao')[..., 0] if r('_ao') is not None else r('_rough')[..., 0] * 0 + 255)])
    if alpha: c = cv2.resize(cv2.imread(tex(i, 'dry_diff', '1k')), (sz, sz), interpolation=cv2.INTER_AREA)
    c = f(np.clip(c * (.4 + .6 * a[..., 2:] / 255.), 0, 255)).astype('u1')
    if alpha:  # прозорість окремим сканом; колір розтікається за край, щоб не було чорної облямівки
        m = cv2.resize(cv2.imread(tex(i, 'Alpha', '1k', 'png'), 0), (sz, sz), interpolation=cv2.INTER_AREA); w = (m > 100).astype('f4')[..., None]; a_, b_ = c * w, w.copy()
        for k in (3, 9, 27, 81): a_, b_ = np.where(b_ > .02, a_, cv2.blur(a_, (k, k))), np.where(b_ > .02, b_, cv2.blur(b_, (k, k))[..., None])
        c = np.dstack([np.clip(a_ / np.maximum(b_, .02), 0, 255).astype('u1'), m])
    cv2.imwrite(f'{OUT}/{name}.webp', c, [cv2.IMWRITE_WEBP_QUALITY, 82])
    cv2.imwrite(f'{OUT}/{name}-n.jpg', np.dstack([a[..., 1], n[..., 1], n[..., 2]]), [cv2.IMWRITE_JPEG_QUALITY, 84, cv2.IMWRITE_JPEG_SAMPLING_FACTOR, cv2.IMWRITE_JPEG_SAMPLING_FACTOR_444])
def join(L):
    if len(L) > 1:
        with bpy.context.temp_override(active_object=L[0], selected_editable_objects=L, selected_objects=L): bpy.ops.object.join()
    return L[0]
if __name__ == '__main__':
    P = Pack()
    for i, (n, sz) in PROPS.items():
        L = bring(i); mats = {m.name for o in L for m in o.data.materials}
        p, no, uv, idx, _, _ = soup(slim(only(join(L), i), n)); p = game(p); c = (p.max(0) + p.min(0)) / 2; p -= [c[0], p[:, 1].min(), c[2]]
        P.mesh(i, p, game(no), uv, idx, s=(p.max(0) - p.min(0)).round(3).tolist()); skin(i, 'o-' + i, sz)
        if len(mats) > 1: print('   увага, матеріалів', mats)
    # Трава: кілька пучків зібрано в латки, щоб малювати їх великими партіями
    L = {o.name.replace('grass_medium_01_', '').replace('_LOD0', ''): o for o in bring('grass_medium_01')}; R = np.random.default_rng(3)
    def part(n, t):
        o = L[n]; o.location = (0, 0, 0); bpy.context.view_layer.update(); q = soup(slim(o, t)); return game(q[0]), game(q[1]), q[2], q[3]
    T = {n: part(n, t) for n, t in dict(tall_a=90, tall_b=96, tall_c=100, mid_b=170, mid_c=170, small_a=110, small_b=100, tiny_a=30, tiny_c=20, tiny_e=30).items()}
    for name, want, r in (('tall', ['tall_a', 'tall_b', 'tall_c', 'tall_a', 'tall_b', 'small_a', 'tiny_a'], .2), ('low', ['mid_b', 'mid_c', 'small_b', 'tiny_e', 'tiny_c'], .26)):
        V, N, U, I, k = [], [], [], [], 0
        for w in want:
            p, n, u, i = T[w]; a = R.random() * 6.28; c, s_ = np.cos(a), np.sin(a); M = np.array([[c, 0, s_], [0, 1, 0], [-s_, 0, c]]); g = R.random() * 6.28; d = r * R.random() ** .5
            V.append(p @ M.T * (1.25 + R.random() * .6) + [np.cos(g) * d, 0, np.sin(g) * d]); N.append(n @ M.T); U.append(u); I.append(i + k); k += len(p)
        P.mesh('grass-' + name, np.vstack(V), np.vstack(N), np.vstack(U), np.vstack(I))
    def dry(c):
        g = c.mean(2, keepdims=True); return np.clip((g + (c - g) * .6) * 1.1, 0, 255)
    skin('grass_medium_01', 'o-grass', 1024, True, f=dry)
    P.save(OUT + '/props')
