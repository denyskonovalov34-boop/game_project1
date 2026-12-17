"""Люди: моделі Microsoft Rocketbox (MIT). Тіло + обличчя з різних моделей, форма перефарбована, скелет зведено до 17 кісток."""
from ph import OUT
from pack import *
import bpy, sys, os, cv2, math, glob
from PIL import Image
RB = os.environ.get('ROCKETBOX', '/tmp/assets/rb') + '/Assets/Avatars/'
B17 = ['P', 'S', 'C', 'N', 'H', 'UL', 'FL', 'HL', 'UR', 'FR', 'HR', 'TL', 'KL', 'AL', 'TR', 'KR', 'AR']
def bone(n):
    n = n.replace('Bip01 ', '')
    if n in ('Pelvis',): return 'P'
    if n in ('Spine', 'Spine1'): return 'S'
    if n == 'Spine2' or 'Clavicle' in n: return 'C'
    if n == 'Neck': return 'N'
    for s in 'LR':
        if n.startswith(s + ' '):
            for k, v in (('UpperArm', 'U'), ('Forearm', 'F'), ('Hand', 'H'), ('Finger', 'H'), ('Thigh', 'T'), ('Calf', 'K'), ('Foot', 'A'), ('Toe', 'A')):
                if n[2:].startswith(k): return v + s
    return 'H'
PRO, AD = RB + 'Professions/', RB + 'Adults/'
CAST = {  # тіло, обличчя, чия форма, скільки трикутників
    'bee': (PRO, 'Military_Male_04', AD, 'Male_Adult_05', 'ua', 10500, 'Military_Male_03'),
    'ruta': (PRO, 'Military_Female_01', None, None, 'ua', 10500),
    'student': (PRO, 'Military_Male_02', AD, 'Male_Adult_16', 'ua', 8200),
    'a': (PRO, 'Military_Male_04', AD, 'Male_Adult_08', 'ru', 8000),
    'b': (PRO, 'Military_Male_01', AD, 'Male_Adult_11', 'ru', 8000, 'Military_Male_03'),
}
RECT = {'body': (0, 0, 1, 1), 'head': (1, 0, 1, 1), 'helmet': (0, 1, 1, 1), 'equipment': (1, 1, 1, .5), 'combat_knife': (1, 1.5, 1, .5)}  # у клітинках 1024
PAL = {'ua': ([40, 37, 26], [104, 99, 70], [171, 160, 124]), 'ru': ([24, 29, 20], [64, 73, 48], [112, 112, 80])}
def kind(m):
    m = m.split('.')[0]
    return next((k for k in RECT if m.endswith('_' + k)), None)
def camo(im, side):
    """Колір тканини за яскравістю: складки й шви лишаються, палітра нова. Шкіру не чіпаємо."""
    f = im.astype('f4'); L = f.mean(2); hsv = cv2.cvtColor(im, cv2.COLOR_BGR2HSV).astype('f4')
    skin = np.clip((hsv[..., 1] - 95) / 30, 0, 1) * (hsv[..., 0] < 16) * (hsv[..., 2] > 90)
    skin = cv2.GaussianBlur(cv2.morphologyEx(skin.astype('f4'), cv2.MORPH_OPEN, np.ones((9, 9))), (0, 0), 3)[..., None]
    d, m, l = [np.array(c[::-1], 'f4') for c in PAL[side]]
    t = np.clip(L / 190, 0, 1)[..., None]
    g = np.where(t < .5, d + (m - d) * t * 2, m + (l - m) * (t * 2 - 1))
    g = g * .86 + f * .14
    return np.clip(g * (1 - skin) + f * skin, 0, 255).astype('u1')
def patch(im, side):
    """Прибирає чужі прапорці та яскраві дрібниці. Нашим на те саме місце стає синьо-жовтий."""
    hsv = cv2.cvtColor(im, cv2.COLOR_BGR2HSV); h, s, v = cv2.split(hsv); H, W = h.shape
    hot = ((s > 95) & (v > 70) & ((h < 6) | (h > 168) | ((h > 98) & (h < 135)))).astype('u1')
    hot[int(H * .84):] = 0
    hot = cv2.morphologyEx(hot, cv2.MORPH_CLOSE, np.ones((13, 13))); out = im.copy()
    n, lab, st, _ = cv2.connectedComponentsWithStats(hot)
    for i in range(1, n):
        x, y, w, b, area = st[i]
        if area < 60: continue
        c, (rw, rh), a = cv2.minAreaRect(np.argwhere(lab == i)[:, ::-1].astype('f4')); pts = cv2.boxPoints((c, (rw + 10, rh + 10), a)).astype(int)
        cv2.fillPoly(out, [pts], tuple(int(q) for q in np.median(im[max(0, y - 30):y, x:x + w].reshape(-1, 3), 0)) if y > 30 else (90, 95, 95))
        if 1.1 < max(rw, rh) / max(1, min(rw, rh)) < 2.6 and area > H * W * 5e-4:
            yield out, (c, rw, rh, a)
    yield out, None
def flag(im, f):
    c, w, h, a = f
    if w < h: w, h, a = h, w, a - 90
    if a < -45: a += 180
    if a > 90: a -= 180
    u, v = np.array([math.cos(math.radians(a)), math.sin(math.radians(a))]), np.array([-math.sin(math.radians(a)), math.cos(math.radians(a))])
    for s, col in ((-1, (150, 92, 40)), (1, (58, 178, 214))):
        q = [c + u * w * .48 * i + v * (h * .46 * j) for i, j in ((-1, 0), (1, 0), (1, s), (-1, s))]
        cv2.fillPoly(im, [np.array(q).astype(int)], col)
def pose(arm, side):
    """Пальці навколо руків’я. У лівої й правої руки осі дзеркальні, тож напрям згину перевіряємо для кожної."""
    sg = {}
    for h in 'LR':
        B = {n: arm.pose.bones[f'Bip01 {h} {n}'] for n in ('Hand', 'Finger2', 'Finger22')}
        d0 = np.array(B['Finger2'].head - B['Hand'].head); fw = np.array(arm.matrix_world.inverted().to_3x3() @ __import__('mathutils').Vector((0, -1, 0)))
        palm = np.cross(fw, d0) * (-1 if h == 'L' else 1); q = np.array(B['Finger22'].head - B['Finger2'].head).dot(palm)
        B['Finger2'].rotation_mode = 'XYZ'; B['Finger2'].rotation_euler[2] = .8; bpy.context.view_layer.update()
        sg[h] = 1 if np.array(B['Finger22'].head - B['Finger2'].head).dot(palm) > q else -1; B['Finger2'].rotation_euler[2] = 0
    print('  згин пальців', sg)
    for b in arm.pose.bones:
        n = b.name.replace('Bip01 ', '')
        if 'Finger' not in n: continue
        b.rotation_mode = 'XYZ'; k = n.split('Finger')[1]; s = sg[n[0]]
        deg = {'0': 8, '01': 22, '02': 30}.get(k, (46, 62, 40)[len(k) - 1] if k[0] != '1' or n[0] == 'L' else (26, 34, 22)[len(k) - 1])
        b.rotation_euler[2] = math.radians(s * deg)
def load(root, name, want, posed):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=f'{root}{name}/Export/{name}.fbx')
    o = next(o for o in bpy.data.objects if o.type == 'MESH'); arm = next(a for a in bpy.data.objects if a.type == 'ARMATURE')
    if posed: pose(arm, posed)
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); me.transform(o.matrix_world)
    mats = [m.name for m in me.materials]
    W = np.zeros((len(me.vertices), 17), 'f4'); g = [B17.index(bone(v.name)) for v in o.vertex_groups]
    for v in me.vertices:
        for e in v.groups: W[v.index, g[e.group]] += e.weight
    W /= W.sum(1, keepdims=True) + 1e-9
    J = {b.name.replace('Bip01 ', ''): np.array(arm.matrix_world @ b.head_local) for b in arm.data.bones}
    uv = np.empty(len(me.loops) * 2, 'f4'); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    V, F, U, K = [], [], [], []
    co = np.empty(len(me.vertices) * 3, 'f4'); me.vertices.foreach_get('co', co)
    for p in me.polygons:
        k = kind(mats[p.material_index])
        if k in want:
            F.append(list(p.vertices)); U += [uv[l] for l in p.loop_indices]; K.append(k)
    return co.reshape(-1, 3), W, F, np.array(U), K, J, {kind(m): m.split('.')[0] for m in mats if kind(m)}
def build(name, P):
    r1, b, r2, hd, side, tris, *hat = CAST[name]
    parts = [load(r1, b, [k for k in RECT if not (hd and k == 'head') and not (hat and k == 'helmet')], side)]; src = [(r1, b)]
    if hd: parts.append(load(r2, hd, ['head'], None)); src.append((r2, hd))
    if hat: parts.append(load(PRO, hat[0], ['helmet'], None)); src.append((PRO, hat[0]))  # шолом від іншої моделі
    A = {}
    for s in ('color', 'normal', 'specular'): A[s] = np.zeros((2048, 2048, 3), 'u1')
    A['normal'][:] = (255, 128, 128)
    V, W, F, U, K, off, n = [], [], [], [], [], 0, 0
    for q, (root, nm) in zip(parts, src):
        v, w, f, u, k, J, mt = q; i = 0
        if n == 0: J0 = J
        used = np.unique(np.concatenate([np.array(x) for x in f])); re = -np.ones(len(v), 'i4'); re[used] = np.arange(len(used)) + off
        v = v[used].copy(); w = w[used]
        if hd and n == 1:
            v += (J0['Head'] - J['Head'])
            if name not in ('student',):  # волосся не має проколювати шолом
                c = J0['Head'] + np.array([0, -.005, .09]); top = np.clip((v[:, 2] - c[2] - .03) / .03, 0, 1)[:, None]; v = v + (c - v) * top * .1
        for x, kk in zip(f, k):
            X, Y, w_, h_ = RECT[kk]; F.append([int(re[y]) for y in x])
            for y in x:
                a = u[i] % 1.0 if (u[i] < -.001).any() or (u[i] > 1.001).any() else u[i]; i += 1
                U.append(((X + a[0] * w_) / 2, 1 - (Y + (1 - a[1]) * h_) / 2))
        V.append(v); W.append(w); off += len(used); n += 1
        for kk, m in mt.items():
            if kk not in set(k): continue
            for s in A:

                fs = glob.glob(f'{root}{nm}/Textures/{m}_{s}*.tga')
                if not fs: continue
                im = np.array(Image.open(fs[0]).convert('RGB'))[..., ::-1].copy(); X, Y, w_, h_ = [int(1024 * z) for z in RECT[kk]]
                if s == 'color' and kk != 'head':
                    fl = None
                    for im2, q2 in patch(im, side): fl = q2 or fl
                    im = camo(im2, side)
                    if fl is not None and side == 'ua': flag(im, fl)
                if s == 'normal' and im.shape[0] < 8: continue
                A[s][Y:Y + h_, X:X + w_] = cv2.resize(im, (w_, h_), interpolation=cv2.INTER_AREA)
    V, W = np.vstack(V), np.vstack(W)
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(map(float, x)) for x in V], [], F); l = me.uv_layers.new(); l.data.foreach_set('uv', np.array(U, 'f4').ravel())
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons)); ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    for j, bn in enumerate(B17):
        g = ob.vertex_groups.new(name=bn)
        for i in np.nonzero(W[:, j] > .01)[0]: g.add([int(i)], float(W[i, j]), 'REPLACE')
    nt = sum(len(f) - 2 for f in F); keep = ob.vertex_groups.new(name='keep')  # обличчя спрощуємо менше за тіло
    hw = W[:, 4]; keep.add([int(i) for i in np.nonzero((hw > .8))[0]], 1.0, 'REPLACE')
    d = ob.modifiers.new('d', 'DECIMATE'); d.ratio = min(1, tris / nt); d.vertex_group = 'keep'; d.invert_vertex_group = True; d.vertex_group_factor = .6
    m2 = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    p, no, uv, idx, vi, _ = soup(m2)
    w2 = np.zeros((len(m2.vertices), 17), 'f4')
    for v in m2.vertices:
        for e in v.groups:
            if e.group < 17: w2[v.index, e.group] = e.weight
    o = np.argsort(-w2, 1)[:, :4]; ww = np.take_along_axis(w2, o, 1); ww /= ww.sum(1, keepdims=True) + 1e-9
    q = np.round(ww * 255).astype('i4'); q[:, 0] += 255 - q.sum(1)
    jt = {k: game(J0[n][None])[0].round(4).tolist() for k, n in dict(SL='L UpperArm', SR='R UpperArm', EL='L Forearm', ER='R Forearm', HL='L Hand', HR='R Hand', TL='L Thigh', TR='R Thigh', KL='L Calf', KR='R Calf', AL='L Foot', AR='R Foot', NK='Neck', HD='Head', S1='Spine', TOL='L Toe0', TOR='R Toe0', FL='L Finger2', FR='R Finger2').items()}
    P.mesh(name, game(p), game(no), uv, idx, b=o[vi].astype('u1'), w=q[vi].astype('u1'), j=jt)
    nr = A['normal']; sp = A['specular'].max(2); ro = np.clip(235 - sp.astype('f4') * 1.1, 70, 235).astype('u1')
    cv2.imwrite(f'{OUT}/p-{name}.webp', A['color'], [cv2.IMWRITE_WEBP_QUALITY, 86])
    cv2.imwrite(f'{OUT}/p-{name}-n.jpg', np.dstack([ro, nr[..., 1], nr[..., 2]]), [cv2.IMWRITE_JPEG_QUALITY, 86, cv2.IMWRITE_JPEG_SAMPLING_FACTOR, cv2.IMWRITE_JPEG_SAMPLING_FACTOR_444])
if __name__ == '__main__':
    P = Pack()
    for n in (sys.argv[1:] or CAST): build(n, P)
    P.save(OUT + '/people')
