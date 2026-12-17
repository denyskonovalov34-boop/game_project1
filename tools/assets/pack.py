"""Простий контейнер для сіток: json з описом, а самі масиви підряд у полі data (base64), бо сторінка Claude не роздає .bin."""
import base64, json, numpy as np
class Pack:
    def __init__(s): s.b = bytearray(); s.h = {}
    def arr(s, a):
        while len(s.b) % 4: s.b.append(0)
        o = len(s.b); s.b += a.tobytes()
        return [{'f4': 'f', 'u4': 'I', 'u2': 'H', 'u1': 'B', 'i1': 'b', 'i2': 'h'}[a.dtype.str[1:]], o, int(a.size)]
    def mesh(self, name, pos, nor, uv, idx, **x):
        n = np.clip(np.round(nor * 127), -127, 127).astype('i1')
        s_ = self; e = dict(p=s_.arr(pos.astype('f4')), n=s_.arr(np.c_[n, np.zeros(len(n), 'i1')]), u=s_.arr(uv.astype('f4')),
                 i=s_.arr(idx.astype('u2' if len(pos) < 65536 else 'u4').ravel()))
        for k, v in x.items(): e[k] = s_.arr(v) if isinstance(v, np.ndarray) else v
        s_.h[name] = e; print(f'  {name}: {len(idx)} трикутників')
    def save(s, base):
        json.dump({'data': base64.b64encode(bytes(s.b)).decode(), 'mesh': s.h}, open(base + '.json', 'w'), separators=(',', ':'))
        print(base.split('/')[-1], round(len(s.b) / 1e6, 2), 'МБ')
def soup(me, uvs=None):
    """Сітка Blender у масиви з унікальними вершинами (позиція, нормаль, розгортка)."""
    me.calc_loop_triangles()
    nl = len(me.loops); vi = np.empty(nl, 'i4'); me.loops.foreach_get('vertex_index', vi)
    co = np.empty(len(me.vertices) * 3, 'f4'); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    no = np.empty(nl * 3, 'f4'); me.corner_normals.foreach_get('vector', no); no = no.reshape(-1, 3)
    uv = np.empty(nl * 2, 'f4'); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    tl = np.empty(len(me.loop_triangles) * 3, 'i4'); me.loop_triangles.foreach_get('loops', tl)
    tm = np.empty(len(me.loop_triangles), 'i4'); me.loop_triangles.foreach_get('material_index', tm)
    key = np.c_[vi, np.round(no * 40), np.round(uv * 8192)].astype('i4')
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    inv = inv.ravel()
    return co[vi[first]], no[first], uv[first], inv[tl].reshape(-1, 3), vi[first], tm
def game(v): return np.c_[-v[:, 0], v[:, 2], v[:, 1]]  # Blender -> гра: обличчям до -Z
