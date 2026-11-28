"""Buduje public/assets/ict.bin + ict.json z ICT-FaceKit (MIT, USC ICT).

Użycie:  python3 tools/build_ict.py /ścieżka/do/ICT-FaceKit
(git clone --depth 1 https://github.com/USC-ICT/ICT-FaceKit)

Wynik:
  ict.json  meta: liczby, grupy materiałów (zakresy indeksów), 68 landmarków, nazwy blendshape'ów, offsety w ict.bin
  ict.bin   kolejno (little endian):
            base   f32[N*3]   pozycje bazowe (cm) – N = wierzchołki oryginalne (26719)
            rmap   u32[R]     render-wierzchołek -> wierzchołek bazowy (rozcięcia UV)
            uv     f32[R*2]
            index  u32[T*3]   trójkąty na render-wierzchołkach, posortowane wg materiału
            quads  u32[Q*4]   czworokąty (indeksy bazowe) – do podziału / sąsiedztwa
            ident  i16[K*N*3] tryby tożsamości (PCA), skala w meta.identScale[k]
            expr   i16[E*N*3] blendshape'y ARKit (do dopasowania zdjęcia), skala w meta.exprScale[e]
"""
import json, os, sys
import numpy as np

src = sys.argv[1] if len(sys.argv) > 1 else '/home/user/dl/ict'
FX = os.path.join(src, 'FaceXModel')
out = os.path.join(os.path.dirname(__file__), '..', 'public', 'assets')
os.makedirs(out, exist_ok=True)


def read_v(path):
    V = []
    with open(path) as f:
        for l in f:
            if l.startswith('v '):
                V.append(l.split()[1:4])
    return np.array(V, dtype=np.float64)


# --- topologia z neutralnej siatki ---
V0 = []; VT = []; polys = []  # (mat, [(v,vt),...])
mat = None
with open(os.path.join(FX, 'generic_neutral_mesh.obj')) as f:
    for l in f:
        if l.startswith('v '):
            V0.append(l.split()[1:4])
        elif l.startswith('vt '):
            VT.append(l.split()[1:3])
        elif l.startswith('usemtl'):
            mat = l.split()[1]
        elif l.startswith('f '):
            c = []
            for t in l.split()[1:]:
                p = t.split('/')
                c.append((int(p[0]) - 1, int(p[1]) - 1 if len(p) > 1 and p[1] else -1))
            polys.append((mat, c))
V0 = np.array(V0, dtype=np.float64); VT = np.array(VT, dtype=np.float64)
N = len(V0)

mats = []
for m, _ in polys:
    if m not in mats:
        mats.append(m)

key = {}; rmap = []; ruv = []
def rv(v, t):
    k = (v, t)
    if k not in key:
        key[k] = len(rmap); rmap.append(v); ruv.append(VT[t] if t >= 0 else (0, 0))
    return key[k]

index = []; groups = []; quads = []; tris = []
for m in mats:
    start = len(index)
    for pm, c in polys:
        if pm != m:
            continue
        r = [rv(v, t) for v, t in c]
        b = [v for v, _ in c]
        if len(r) == 4:
            index += [r[0], r[1], r[2], r[0], r[2], r[3]]; quads.append(b)
        elif len(r) == 3:
            index += r; tris.append(b)
        else:
            for i in range(1, len(r) - 1):
                index += [r[0], r[i], r[i + 1]]
    groups.append({'mat': m, 'start': start, 'count': len(index) - start})

# --- tryby ---
vi = json.load(open(os.path.join(FX, 'vertex_indices.json')))
ids = sorted(n for n in os.listdir(FX) if n.startswith('identity') and n.endswith('.obj'))
expr = vi['expressions']

def quant(paths):
    A = []; S = []
    for p in paths:
        d = read_v(os.path.join(FX, p)) - V0
        s = max(np.abs(d).max() / 32767.0, 1e-9)
        A.append(np.round(d / s).astype(np.int16)); S.append(float(s))
    return np.stack(A), S

I, IS = quant(ids)
E, ES = quant([e + '.obj' for e in expr])
PU, PS = quant(['PupilDilate_L.obj', 'PupilDilate_R.obj'])   # rozszerzanie źrenicy (ujemne = zwężanie)

blobs = [
    ('base', V0.astype('<f4')),
    ('rmap', np.array(rmap, dtype='<u4')),
    ('uv', np.array(ruv, dtype='<f4')),
    ('index', np.array(index, dtype='<u4')),
    ('quads', np.array(quads, dtype='<u4')),
    ('tris', np.array(tris, dtype='<u4')),
    ('ident', I.astype('<i2')),
    ('expr', E.astype('<i2')),
    ('pupil', PU.astype('<i2')),
]
off = {}; pos = 0
with open(os.path.join(out, 'ict.bin'), 'wb') as f:
    for n, a in blobs:
        b = a.tobytes(); pad = (-pos) % 4
        f.write(b'\0' * pad); pos += pad
        off[n] = [pos, int(a.size)]; f.write(b); pos += len(b)

meta = {
    'source': 'ICT-FaceKit (MIT) – USC Institute for Creative Technologies',
    'units': 'cm', 'N': N, 'R': len(rmap), 'K': len(ids), 'E': len(expr),
    'groups': groups, 'offsets': off,
    'identScale': IS, 'exprScale': ES, 'pupilScale': PS, 'exprNames': expr,
    'landmarks68': vi['idx_to_landmark_verts'],
    # zakresy wierzchołków bazowych (README ICT-FaceKit)
    'parts': {
        'face': [0, 9408], 'headNeck': [9409, 11247], 'mouthSocket': [11248, 13293],
        'eyeSocketL': [13294, 13677], 'eyeSocketR': [13678, 14061], 'gums': [14062, 17038],
        'teeth': [17039, 21450], 'eyeballL': [21451, 23020], 'eyeballR': [23021, 24590],
        'lacrimalL': [24591, 24794], 'lacrimalR': [24795, 24998], 'eyeBlendL': [24999, 25022],
        'eyeBlendR': [25023, 25046], 'occlusionL': [25047, 25198], 'occlusionR': [25199, 25350],
        'lashesL': [25351, 26034], 'lashesR': [26035, 26718],
        'irisL': [22221, 23020], 'irisR': [23791, 24590],
    },
}
json.dump(meta, open(os.path.join(out, 'ict.json'), 'w'))
print('N', N, 'R', len(rmap), 'tri', len(index) // 3, 'quads', len(quads), 'bin MB', round(pos / 1e6, 1))
