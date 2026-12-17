"""Власні моделі, складені у Blender: автомат, фургон «Ластівка», згоріле авто, мішок із піском, руки гравця.
Координати одразу ігрові: X праворуч, Y вгору, перед дивиться в -Z (машини носом у -X)."""
from pack import *
from ph import OUT
import bpy, bmesh, math, sys
from mathutils import Vector, Matrix
P = Pack()
def clear(): bpy.ops.wm.read_factory_settings(use_empty=True)
def obj(bm, n='o'):
    me = bpy.data.meshes.new(n); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new(n, me); bpy.context.scene.collection.objects.link(o); return o
def ev(o):
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); o.modifiers.clear(); o.data = me; return o
def bevel(o, w, seg=2, ang=32):
    m = o.modifiers.new('b', 'BEVEL'); m.width = w; m.segments = seg; m.limit_method = 'ANGLE'; m.angle_limit = math.radians(ang); m.use_clamp_overlap = True; return ev(o)
def box(w, h, d, x=0, y=0, z=0, r=(0, 0, 0), b=0.0, seg=2):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); bmesh.ops.scale(bm, vec=(w, h, d), verts=bm.verts)
    o = obj(bm); o.data.transform(Matrix.Translation((x, y, z)) @ (Matrix.Rotation(r[2], 4, 'Z') @ Matrix.Rotation(r[1], 4, 'Y') @ Matrix.Rotation(r[0], 4, 'X')))
    return bevel(o, b, seg) if b else o
def cyl(r0, r1, L, x=0, y=0, z=0, ax='z', n=20, b=0.0):
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=n, radius1=r0, radius2=r1, depth=L); o = obj(bm)
    R = {'z': Matrix.Identity(4), 'x': Matrix.Rotation(math.pi / 2, 4, 'Y'), 'y': Matrix.Rotation(-math.pi / 2, 4, 'X')}[ax]
    o.data.transform(Matrix.Translation((x, y, z)) @ R); return bevel(o, b, 2) if b else o
def ext(pts, w, x=0.0, b=0.002, seg=2, plane='zy'):
    """Боковий обрис, витягнутий на ширину. plane zy: точки (z, y), ширина по X; xy: точки (x, y), ширина по Z."""
    bm = bmesh.new(); vs = [bm.verts.new((0, q[1], q[0]) if plane == 'zy' else (q[0], q[1], 0)) for q in pts]; f = bm.faces.new(vs)
    ax = Vector((w, 0, 0)) if plane == 'zy' else Vector((0, 0, w)); r = bmesh.ops.extrude_face_region(bm, geom=[f])
    bmesh.ops.translate(bm, vec=ax, verts=[v for v in r['geom'] if isinstance(v, bmesh.types.BMVert)]); bmesh.ops.translate(bm, vec=-ax / 2 + (Vector((x, 0, 0)) if plane == 'zy' else Vector((0, 0, x))), verts=bm.verts)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); o = obj(bm); return bevel(o, b, seg) if b else o
def cut(a, *bs, op='DIFFERENCE'):
    for b in bs:
        m = a.modifiers.new('x', 'BOOLEAN'); m.object = b; m.operation = op; m.solver = 'EXACT'; ev(a); bpy.data.objects.remove(b)
    return a
def arc(cx, cy, r, a0, a1, n): return [(cx + r * math.cos(math.radians(a0 + (a1 - a0) * i / n)), cy + r * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]
def emit(name, objs, scale=1.0, ang=38, wear=None):
    """Згладжує, робить розгортку «коробкою» в метрах і складає в набір. wear: світліші ребра в кольорі вершин."""
    V, N, U, I, W, k = [], [], [], [], [], 0
    for o in objs:
        me = o.data; bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.triangulate(bm, faces=bm.faces); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        for f in bm.faces: f.smooth = True
        for e in bm.edges: e.smooth = len(e.link_faces) == 2 and e.calc_face_angle(0) < math.radians(ang)
        bm.to_mesh(me); bm.free()
        if not me.uv_layers: me.uv_layers.new()
        if not len(me.polygons): continue
        p, n, uv, idx, vi, _ = soup(me)
        fn = np.cross(p[idx[:, 1]] - p[idx[:, 0]], p[idx[:, 2]] - p[idx[:, 0]]); ax = np.abs(fn).argmax(1); P3 = p[idx].reshape(-1, 3); A3 = np.repeat(ax, 3)
        u = np.where((A3 == 0)[:, None], P3[:, [2, 1]], np.where((A3 == 1)[:, None], P3[:, [0, 2]], P3[:, [0, 1]])) * scale
        nn = n[idx].reshape(-1, 3); key = np.c_[np.round(P3 * 2e4), np.round(nn * 60), np.round(u * 4096)].astype('i8'); _, f, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
        V.append(P3[f]); N.append(nn[f]); U.append(u[f]); I.append(inv.ravel().reshape(-1, 3) + k); k += len(f)
        a = np.repeat(np.sqrt((fn ** 2).sum(1)) / 2, 3)[f]; W.append(a)
    ex = {}
    if wear: ex['c'] = np.repeat((np.clip(1 - np.concatenate(W) / wear, 0, 1) * 255).astype('u1')[:, None], 4, 1)
    P.mesh(name, np.vstack(V), np.vstack(N), np.vstack(U), np.vstack(I), **ex)

def rifle():
    clear(); M, Q, G = [], [], []  # метал, пластик, магазин
    # коробка, кришка з ребрами, запобіжник, рукоятка затвора
    M.append(ext([(-.235, -.018), (-.235, .04), (-.485, .042), (-.485, -.004), (-.452, -.018), (-.34, -.019)], .034, b=.0025))
    M.append(ext([(x * 1.0, y) for x, y in [(-.243, .036), (-.243, .05), (-.25, .062), (-.43, .064), (-.448, .056), (-.448, .036)]], .031, b=.009, seg=4))
    M += [box(.0325, .003, .009, 0, .0635, -.29 - i * .017, b=.001) for i in range(8)]
    M.append(ext([(-.262, .012), (-.262, .02), (-.3, .026), (-.41, .012), (-.412, .004), (-.3, .012)], .003, x=.019, b=.0008)); M.append(box(.006, .007, .018, .0225, .011, -.405, b=.002))
    M.append(cyl(.0052, .0062, .03, .031, .03, -.345, 'x', 14, .0015)); M.append(box(.004, .012, .1, .0165, .031, -.37, b=.0008))
    # прицільна планка, газова трубка, ствол, гальмо, мушка
    M.append(ext([(-.45, .038), (-.45, .062), (-.47, .07), (-.51, .064), (-.515, .038)], .026, b=.002)); M.append(box(.011, .004, .075, 0, .0715, -.485, r=(.05, 0, 0), b=.0012)); M.append(box(.016, .008, .01, 0, .0735, -.465, b=.0015))
    M.append(cyl(.0095, .0095, .16, 0, .052, -.655, n=22)); M.append(cyl(.0122, .0122, .012, 0, .052, -.735, n=22, b=.002))
    M.append(cyl(.0088, .0078, .42, 0, .02, -.69, n=22)); M.append(ext([(-.745, .008), (-.745, .064), (-.775, .062), (-.79, .032), (-.79, .008)], .02, b=.003))
    M.append(ext([(-.815, .008), (-.818, .056), (-.838, .056), (-.846, .008)], .019, b=.003)); M.append(cyl(.0016, .0016, .03, 0, .07, -.828, 'y', 8))
    M += [ext([(-.818, .05), (-.82, .088), (-.826, .092), (-.836, .088), (-.838, .05)], .0028, x=s * .0085, b=.0007) for s in (-1, 1)]
    br = cyl(.0135, .0135, .075, 0, .02, -.905, n=26, b=.0015); br = cut(br, *[box(.05, .007, .009, 0, .02, z) for z in (-.915, -.93)], cyl(.0048, .0048, .2, 0, .02, -.93, n=14)); M.append(br)
    M.append(cyl(.0022, .0022, .3, 0, .002, -.72, n=8)); M.append(cyl(.011, .011, .01, 0, .02, -.865, n=22, b=.002))
    # спуск, скоба, засувка магазина
    gd = [(-.262, -.017), (-.262, -.044)] + arc(-.275, -.044, .013, 0, -90, 5)[1:] + [(-.33, -.057), (-.338, -.05), (-.338, -.017), (-.334, -.017), (-.334, -.049), (-.328, -.053), (-.276, -.053)] + arc(-.275, -.044, .009, -90, 0, 5)[1:] + [(-.266, -.017)]
    M.append(ext(gd, .013, b=.0008)); M.append(ext([(-.292, -.016), (-.288, -.03), (-.296, -.045), (-.301, -.044), (-.296, -.03), (-.303, -.016)], .006, b=.001)); M.append(box(.011, .024, .005, 0, -.028, -.347, r=(.25, 0, 0), b=.001))
    M += [cyl(.0032, .0032, .0365, 0, y, z, 'x', 10, .0008) for y, z in ((.004, -.262), (.0, -.3), (.004, -.43), (.026, -.47))]
    # цівка: нижня й верхня з поздовжніми жолобами
    lo = ext([(-.515, .038), (-.515, -.008), (-.53, -.014), (-.6, -.012), (-.66, -.002), (-.672, .006), (-.672, .038)], .046, b=.009, seg=4); lo = cut(lo, *[cyl(.0032, .0032, .12, s * .0245, y, -.592, n=10) for s in (-1, 1) for y in (.004, .016, .028)])
    up = ext([(-.52, .039), (-.52, .062), (-.53, .0685), (-.655, .0665), (-.664, .06), (-.664, .039)], .037, b=.0095, seg=4); up = cut(up, *[box(.06, .0042, .016, 0, .06, -.555 - i * .026) for i in range(4)]); Q += [lo, up]
    Q.append(ext([(-.222, -.016), (-.206, -.06), (-.192, -.108), (-.197, -.118), (-.232, -.12), (-.24, -.112), (-.248, -.066), (-.262, -.04), (-.262, -.016)], .0285, b=.0085, seg=4))
    Q += [box(.0292, .0016, .024, 0, -.05 - i * .0085, -.222 + i * .0032, r=(.3, 0, 0), b=.0006) for i in range(7)]
    st = ext([(-.236, .04), (-.236, -.01), (-.17, -.016), (-.02, -.084), (-.004, -.082), (.002, .034), (-.006, .042), (-.15, .044)], .031, b=.0085, seg=4); st = cut(st, ext([(-.15, .022), (-.15, .006), (-.05, -.032), (-.044, -.028), (-.044, .02)], .012, x=.018, b=.003), ext([(-.15, .022), (-.15, .006), (-.05, -.032), (-.044, -.028), (-.044, .02)], .012, x=-.018, b=.003)); Q.append(st)
    M.append(ext([(.0, .036), (.0, -.084), (.007, -.084), (.008, .036)], .0305, b=.002)); Q += [box(.031, .003, .003, 0, -.07 + i * .013, .0078, b=.0008) for i in range(8)]
    # магазин: дуга з ребрами
    c, R0, R1 = (-.72, .07), .335, .392; A0, A1 = -20, -48
    prof = arc(c[0], c[1], R1, A0 + 2, A1, 12) + arc(c[0], c[1], R0, A1 + .5, A0 - 1, 12); mg = ext(prof, .0235, b=.0035, seg=3); G.append(mg)
    G += [ext(arc(c[0], c[1], r + .0035, A0 - 4, A1 + 5, 10) + arc(c[0], c[1], r, A1 + 5, A0 - 4, 10), .0262, b=.0009, seg=1) for r in (.348, .362, .376)]
    e = [(c[0] + r * math.cos(math.radians(A1)), c[1] + r * math.sin(math.radians(A1))) for r in (R0 - .003, R1 + .003)]; G.append(box(.027, .006, .064, 0, (e[0][1] + e[1][1]) / 2 - .002, (e[0][0] + e[1][0]) / 2, r=(math.radians(-(90 + A1)) * -1 + math.pi / 2 - math.radians(90), 0, 0), b=.002))
    # коліматор: корпус, основа, барабанчики
    tb = cyl(.0245, .0245, .078, 0, .118, -.385, n=36, b=.0022); tb = cut(tb, cyl(.0208, .0208, .2, 0, .118, -.385, n=36)); S = [tb]
    S += [ext([(-.35, .062), (-.352, .096), (-.418, .096), (-.42, .062)], .026, b=.003), box(.036, .012, .07, 0, .068, -.385, b=.002), cyl(.0085, .0085, .012, .029, .118, -.38, 'x', 18, .0015), cyl(.0085, .0085, .012, 0, .1475, -.38, 'y', 18, .0015), cyl(.006, .006, .01, -.0225, .074, -.36, 'x', 12, .001), cyl(.006, .006, .01, -.0225, .074, -.41, 'x', 12, .001)]
    T = [cyl(.0005, .0005, .0005)]
    emit('gun-metal', M, 1.6, wear=1.6e-5); emit('gun-poly', Q, 1.6, wear=1.6e-5); emit('gun-mag', G, 1.6, wear=1.6e-5); emit('gun-sight', S, 1.6, wear=1.6e-5)
    for o in list(bpy.data.objects): pass
    # легка копія для людей на вулиці
    L = [box(.034, .075, .25, 0, .02, -.36), box(.044, .07, .155, 0, .026, -.592), cyl(.009, .009, .34, 0, .02, -.78, n=8), cyl(.0135, .0135, .075, 0, .02, -.905, n=10), cyl(.01, .01, .16, 0, .052, -.655, n=8), box(.018, .07, .022, 0, .045, -.828), box(.02, .05, .035, 0, .035, -.765),
         ext([(-.222, -.016), (-.192, -.108), (-.24, -.112), (-.262, -.016)], .028, b=0), ext([(-.236, .04), (-.236, -.01), (-.17, -.016), (-.02, -.084), (.002, .034), (-.15, .044)], .03, b=0), ext(arc(c[0], c[1], R1, A0 + 2, A1, 5) + arc(c[0], c[1], R0, A1, A0, 5), .0235, b=0), cyl(.0245, .0245, .078, 0, .118, -.385, n=12), box(.026, .04, .06, 0, .08, -.385)]
    emit('gun-far', L, 1.6)

def shell(prof, w, b, seg=5): return ext(prof, w, b=b, seg=seg, plane='xy')
def wheel(x, z, r, w, rim=True):
    t = cyl(r, r, w, x, r, z, 'z', 30, .035); t = cut(t, cyl(r * .56, r * .56, w * 1.4, x, r, z, 'z', 24)); tr = [box(.02, .012, w * .42, x + math.cos(a) * r, r + math.sin(a) * r, z + (w * .22 if i % 2 else -w * .22), r=(0, 0, a + math.pi / 2)) for i, a in enumerate(np.linspace(0, 6.283, 40, endpoint=False))]
    s = 1 if z > 0 else -1; d = [cyl(r * .57, r * .57, w * .55, x, r, z - s * w * .1, 'z', 24, .012), cyl(r * .2, r * .17, w * .3, x, r, z + s * w * .2, 'z', 16, .006)] + [cyl(.014, .014, w * .1, x + math.cos(a) * r * .36, r + math.sin(a) * r * .36, z + s * w * .19, 'z', 8) for a in np.linspace(0, 6.283, 5, endpoint=False)]
    return [t] + tr, d if rim else []
def round_(o, y0, k, x0, q):
    """Кузов звужується догори й до носа: без цього машина схожа на коробку."""
    for v in o.data.vertices:
        x, y, z = v.co; v.co.z = z * (1 - k * max(0, y - y0) / .9) * (1 - q * max(0, abs(x) - x0) ** 1.5)
def van():
    clear(); H = 1.93  # ширина
    pr = [(-2.28, .5), (-2.36, .62), (-2.37, 1.02), (-2.33, 1.25), (-2.16, 1.86), (-2.02, 2.08), (-1.82, 2.2), (-1.5, 2.24), (1.9, 2.24), (2.16, 2.18), (2.29, 2.0), (2.32, 1.6), (2.32, .62), (2.26, .5)]
    b = shell(pr, H, .16, 6); wins = []
    for s in (-1, 1):
        for x0, x1, y0, y1 in ((-2.0, -1.22, 1.3, 1.86), (-1.04, -.28, 1.36, 1.88), (-.1, .72, 1.36, 1.88), (.9, 1.72, 1.36, 1.88)):
            sl = .16 if x0 < -1.9 else 0; wins.append(ext([(x0, y0), (x1, y0), (x1, y1), (x0 + sl, y1)], .1, x=s * H / 2, b=.045, seg=4, plane='xy'))
        wins += [cyl(.46, .46, .5, x, .42, s * .86, 'z', 36) for x in (-1.42, 1.28)]
    wins += [box(.12, .56, .84, -2.28, 1.56, z, r=(0, 0, -.275), b=.04, seg=3) for z in (-.44, .44)] + [box(.12, .5, .7, 2.32, 1.62, z, b=.04, seg=3) for z in (-.42, .42)]
    gro = []  # щілини дверей
    for s in (-1, 1):
        z = s * H / 2
        for x0, x1, y0, y1 in ((-2.08, -1.12, .62, 1.96), (-.18, .8, .56, 1.98)): gro += [box(.009, y1 - y0, .006, x0, (y0 + y1) / 2, z), box(.009, y1 - y0, .006, x1, (y0 + y1) / 2, z), box(x1 - x0, .009, .006, (x0 + x1) / 2, y0, z), box(x1 - x0, .009, .006, (x0 + x1) / 2, y1, z)]
        gro.append(box(4.4, .03, .016, 0, 1.2, z, b=.005))
    gro += [box(.03, 1.5, .012, 2.32, 1.3, 0)]
    b = cut(b, *wins); B = [b]; round_(b, 1.2, .07, 1.6, .06); [round_(q, 1.2, .07, 1.6, .06) for q in gro]
    gl = [box(.02, .6, .9, -2.235, 1.56, z, r=(0, 0, -.275)) for z in (-.44, .44)] + [box(.02, .54, .74, 2.285, 1.62, z) for z in (-.42, .42)] + [box(x1 - x0 + .04, .58, .02, (x0 + x1) / 2, 1.6, s * (H / 2 - .035)) for s in (-1, 1) for x0, x1 in ((-2.0, -1.22), (-1.04, -.28), (-.1, .72), (.9, 1.72))]
    D = [box(.14, .16, 1.9, -2.42, .56, 0, b=.03), box(.12, .14, 1.9, 2.38, .56, 0, b=.03), box(.02, .24, .9, -2.375, .88, 0, b=.008)] + [box(.02, .2, .022, -2.39, .88, -.36 + i * .09) for i in range(9)]
    D += [cyl(.012, .012, .34, -2.3, 1.42, s * 1.06, 'y', 8) for s in (-1, 1)] + [box(.04, .24, .16, -2.3, 1.62, s * 1.14, b=.02) for s in (-1, 1)] + [box(.018, .02, .55, -2.37, 1.28, z, r=(.35, 0, 0)) for z in (-.4, .4)]
    D += [box(.03, .035, .11, x, 1.12, s * (H / 2 + .015), b=.01) for s in (-1, 1) for x in (-1.2, .7)] + [box(.5, .05, .12, .3, .42, s * .95, b=.015) for s in (-1, 1)]
    rk = [cyl(.016, .016, 1.6, x, 2.36, 0, 'z', 8) for x in np.linspace(-1.1, 1.7, 6)] + [cyl(.018, .018, 3.0, .3, 2.36, s * .8, 'x', 8) for s in (-1, 1)] + [cyl(.014, .014, .12, x, 2.3, s * .8, 'y', 8) for x in (-1.0, .3, 1.6) for s in (-1, 1)]; D += rk
    st = [cyl(.03, .03, .34, .95, 2.46, 0, 'x', 14, .01)]; D += [box(.9, .18, .5, .2, 2.47, -.35, b=.05), box(.7, .16, .42, 1.1, 2.46, .34, b=.05)]
    T, R = [], []
    for x in (-1.42, 1.28):
        for s in (-1, 1): t, d = wheel(x, s * .8, .4, .24); T += t; R += d
    R += [cyl(.135, .135, .05, -2.385, .98, s * .62, 'x', 28, .012) for s in (-1, 1)]; hl = [cyl(.108, .1, .03, -2.405, .98, s * .62, 'x', 24, .008) for s in (-1, 1)]
    F = [box(3.9, .1, 1.5, 0, .5, 0)]
    D += gro; [round_(q, 1.2, .07, 1.6, .06) for q in gl]
    emit('van-body', B, .5); emit('van-glass', gl); emit('van-dark', D + T + F); emit('van-metal', R + st); emit('van-head', hl)
    emit('van-tail', [box(.03, .16, .1, 2.33, .86, s * .82, b=.01) for s in (-1, 1)])
def car():
    """Седан після пожежі: порожні вікна, просів на диски, пом’ятий."""
    clear(); W = 1.6
    pr = [(-2.05, .36), (-2.08, .5), (-2.06, .78), (-1.98, .86), (-.98, .93), (-.42, 1.35), (-.3, 1.395), (.62, 1.385), (.8, 1.35), (1.28, .96), (1.95, .92), (2.04, .84), (2.06, .5), (2.02, .36)]
    b = shell(pr, W, .055, 4)
    cab = ext([(-.9, .42), (-.9, .9), (-.42, 1.29), (-.28, 1.335), (.6, 1.325), (.74, 1.29), (1.14, .94), (1.14, .42)], W - .1, b=.02, plane='xy')
    w = [cab, ext([(-.8, .96), (-.42, 1.27), (.1, 1.29), (.1, .96)], 2, b=.02, plane='xy'), ext([(.17, .96), (.17, 1.29), (.6, 1.28), (1.0, .96)], 2, b=.02, plane='xy'), box(.5, .42, 1.3, -.72, 1.13, 0, r=(0, 0, .66), b=.03), box(.5, .4, 1.28, 1.02, 1.14, 0, r=(0, 0, -.72), b=.03)]
    w += [cyl(.36, .36, .46, x, .3, s * .74, 'z', 32) for x in (-1.32, 1.28) for s in (-1, 1)] + [ext([(-1.92, .5), (-1.92, .84), (-1.0, .9), (-1.0, .5)], 1.36, b=.01, plane='xy')] + [box(.06, .14, .3, -2.08, .68, s * .56, b=.02) for s in (-1, 1)] + [box(.06, .14, .3, 2.06, .72, s * .58, b=.02) for s in (-1, 1)]
    w += [box(.01, .56, .03, x, .66, s * W / 2) for x in (-.84, .135, 1.02) for s in (-1, 1)] + [box(1.86, .01, .03, .09, .4, s * W / 2) for s in (-1, 1)]
    b = cut(b, *w); m = b.modifiers.new('s', 'SUBSURF'); m.subdivision_type = 'SIMPLE'; m.levels = 2; ev(b); round_(b, .86, .26, 1.1, .12)
    for v in b.data.vertices:
        x, y, z = v.co; k = math.sin(x * 5 + z * 3) * math.sin(y * 6 + x * 2); v.co.y += k * .012 - max(0, 1 - abs(x - .15) / .6) * max(0, y - 1.2) * .45 * (1 - z * z); v.co.z += math.sin(x * 7 + y * 4) * .009
    hood = box(.98, .022, 1.42, -1.42, 1.12, .03, r=(.05, .06, -.34), b=.008); D = [hood]
    I = [box(.5, .34, .62, -1.45, .66, 0, b=.04), cyl(.16, .16, .1, -1.75, .62, .1, 'x', 20), box(.7, .12, 1.2, .05, .42, 0, b=.02)]
    for x in (-.2, .62):  # пружини й рами сидінь
        for s in ((-1, 1) if x < 0 else (0,)): I += [cyl(.014, .014, .62, x + .22, .78, s * .36 + q, 'y', 6) for q in (-.22, 0, .22)] + [cyl(.014, .014, .46, x + .22, y, s * .36, 'z', 6) for y in (.62, .78, .94, 1.08)] + [cyl(.014, .014, .46, x + q, .5, s * .36, 'z', 6) for q in (-.2, -.05, .1)]
    st = [cyl(.16, .16, .02, -.42, .86, -.36, 'x', 20)]; st = [cut(st[0], cyl(.138, .138, .1, -.42, .86, -.36, 'x', 20))]; I += st + [cyl(.012, .012, .3, -.56, .84, -.36, 'x', 6)]
    for x in (-1.32, 1.28):
        for s in (-1, 1): r = cyl(.2, .2, .15, x, .215, s * .68, 'z', 22, .008); I += [cut(r, cyl(.175, .175, .08, x, .215, s * .735, 'z', 22)), cyl(.06, .05, .1, x, .215, s * .7, 'z', 12)]
    emit('car-body', [b] + D, 1); emit('car-in', I, 1)
def bag():
    clear(); bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1)
    for v in bm.verts:
        x, y, z = v.co; f = lambda a, e: math.copysign(abs(a) ** e, a); x, y, z = f(x, .55), f(y, .8), f(z, .6); x, z = x * .285, z * .17; y = y * .085 * (1 - .35 * abs(x / .285) ** 4)
        y += .007 * math.sin(x * 31 + z * 9) * (1 - abs(z / .18)) + .005 * math.sin(z * 47 + x * 11); v.co = (x, y, z)
    o = obj(bm); ear = [box(.05, .02, .2, s * .275, 0, 0, b=.008) for s in (-1, 1)]; emit('bag', [o] + ear, 1, ang=80)
def arms():
    """Руки гравця: та сама модель, що й у побратимів, але зігнуті під автомат."""
    import people as HP
    v, w, f, u, k, J, _ = HP.load(HP.PRO, 'Military_Male_04', ['body'], 'ua')
    g = game(v); j = {n: game(p[None])[0] for n, p in J.items()}; B = HP.B17
    def fr(o, y, x): y = y / np.linalg.norm(y); x = x - y * x.dot(y); x = x / np.linalg.norm(x); m = np.eye(4); m[:3, 0], m[:3, 1], m[:3, 2], m[:3, 3] = x, y, np.cross(x, y), o; return m
    def side(s, wrist, finger, palm, elbow, sh, name):
        S, E, H = j[s + ' UpperArm'], j[s + ' Forearm'], j[s + ' Hand']; hi = np.cross(E - S, H - E); d0 = j[s + ' Finger2'] - H; pl = np.cross([0, 0, -1.], d0) * (-1 if s == 'L' else 1)
        rest = [fr(S, S - E, hi), fr(E, E - H, hi), fr(H, -d0, np.cross(-d0, pl))]; W, F, Q = map(lambda a: np.array(a, float), (wrist, finger, palm)); e = np.array(elbow, float); e = W + (e - W) / np.linalg.norm(e - W) * np.linalg.norm(H - E); q = np.array(sh, float); h2 = np.cross(e - q, W - e)
        pose = [fr(q, q - e, h2), fr(e, e - W, h2), fr(W, -F, np.cross(-F, Q))]; T = [p @ np.linalg.inv(r) for p, r in zip(pose, rest)]; ids = [B.index(n + s) for n in 'UFH']; ww = w[:, ids].sum(1)
        h4 = np.c_[g, np.ones(len(g))]; out = sum(w[:, i, None] * (h4 @ t.T)[:, :3] for i, t in zip(ids, T)) / np.maximum(ww, 1e-6)[:, None]
        # скрут зап’ястя розподіляємо на все передпліччя
        FF = [(q_, i) for i, q_ in enumerate(f) if ww[q_].min() > .5]; off = np.cumsum([0] + [len(q_) for q_ in f]); V, U, I = [], [], []
        for q_, i in FF:
            b = len(V); V += [out[n] for n in q_]; U += [((u[off[i] + n][0]) / 2, 1 - (1 - u[off[i] + n][1]) / 2) for n in range(len(q_))]; I += [(b, b + n, b + n + 1) for n in range(1, len(q_) - 1)]
        V, U, I = np.array(V, 'f4'), np.array(U, 'f4'), np.array(I); fn = np.cross(V[I[:, 1]] - V[I[:, 0]], V[I[:, 2]] - V[I[:, 0]]); key = np.round(V * 5e4).astype('i8'); _, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.ravel(); n = np.zeros((inv.max() + 1, 3)); [np.add.at(n, inv[I[:, c]], fn) for c in range(3)]; n = n[inv]; n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
        key = np.c_[np.round(V * 5e4), np.round(U * 8192)].astype('i8'); _, a, i2 = np.unique(key, axis=0, return_index=True, return_inverse=True); P.mesh(name, V[a], n[a].astype('f4'), U[a], i2.ravel()[I])
    side('R', (.026, -.052, -.139), (-.16, -.34, -.92), (-1, .06, .16), (.16, -.2, .1), (.2, -.2, .4), 'arm-r')
    side('L', (-.05, -.047, -.535), (.80, .02, -.60), (.22, 1, .08), (-.17, -.2, -.35), (-.2, -.3, 0), 'arm-l')
    side('L', (-.05, -.085, -.5), (.74, .18, -.64), (.1, 1, .12), (-.1, -.3, -.3), (-.2, -.3, 0), 'arm-tl')
    side('R', (.04, -.08, -.13), (-.3, -.2, -.93), (-.6, .8, .1), (.16, -.3, .1), (.2, -.2, .4), 'arm-tr')
if __name__ == '__main__':
    for n in (sys.argv[1:] or ['rifle', 'van', 'car', 'bag', 'arms']): globals()[n]()
    P.save(OUT + '/forge')
