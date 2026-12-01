"""Makes a light tree from a glTF whose needles are real geometry: tree_light.py <in.gltf> <out.gltf> <material name part> [keep grid]
Every loose piece (a needle pair) becomes two thin triangles; only `keep` of them stay, widened so the total leaf area is the same.
Big pieces (stems) are simplified by merging vertices on a grid (metres). Everything else is copied."""
import json, sys, numpy as np
src, dst, name = sys.argv[1:4]; keep, grid = map(float, sys.argv[4:] or (.6, .025))
T = {5126: '<f4', 5125: '<u4', 5123: '<u2', 5122: '<i2', 5121: 'u1', 5120: 'i1'}; N = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
j = json.load(open(src)); B = np.memmap(src.rsplit('/', 1)[0] + '/' + j['buffers'][0]['uri'], mode='r'); out, views, accs = [], [], []; size = 0
def read(i):
    a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; n = N[a['type']]; assert v.get('byteStride') in (None, n * np.dtype(T[a['componentType']]).itemsize)
    return np.frombuffer(B, T[a['componentType']], a['count'] * n, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, n)
def write(x, like, target):
    global size
    a = dict(j['accessors'][like]); x = np.ascontiguousarray(x); b = x.tobytes(); b += b'\0' * (-len(b) % 4)
    a.update(bufferView=len(views), byteOffset=0, count=len(x), componentType=a['componentType'] if target == 34962 else 5125)
    if a['type'] == 'VEC3' and 'min' in a: a.update(min=x.min(0).tolist(), max=x.max(0).tolist())
    elif 'min' in a: a.pop('min'); a.pop('max')
    views.append({'buffer': 0, 'byteOffset': size, 'byteLength': len(b), 'target': target}); accs.append(a); out.append(b); size += len(b); return len(accs) - 1
def pieces(I, n):
    l = np.arange(n)
    while True:
        o = l.copy(); m = l[I].min(1)
        for c in range(3): np.minimum.at(l, I[:, c], m)
        l = l[l]; l = l[l]
        if (l == o).all(): return l
def area(X, I): return np.linalg.norm(np.cross(X[I[:, 1]] - X[I[:, 0]], X[I[:, 2]] - X[I[:, 0]]), axis=1).sum() / 2
def lighten(I, A):
    X = A['POSITION'].astype('f8'); inv = np.unique(pieces(I, len(X)), return_inverse=True)[1]; ct = np.bincount(inv[I[:, 0]])
    vo = np.argsort(inv, kind='stable'); st = np.searchsorted(inv[vo], np.arange(len(ct) + 1)); small = np.where(ct <= 100)[0]
    rng = np.random.default_rng(1); pick = small[rng.random(len(small)) < keep]; C, E = [], []; V = {k: [] for k in A}
    for p in pick:  # a needle pair is a V: base end = the narrow one; one thin triangle from the base to each tip
        v = vo[st[p]:st[p + 1]]; x = X[v]; m = x.mean(0); w, e = np.linalg.eigh((x - m).T @ (x - m)); a, b = (x - m) @ e[:, 2], (x - m) @ e[:, 1]
        L = np.ptp(a); lo, hi = np.ptp(b[a < a.min() + L * .3]), np.ptp(b[a > a.max() - L * .3]); far = -a if lo > hi else a; base = v[np.argmin(far)]
        end = far > far.max() - L * .4; s = far * .3; tips = [v[np.argmax(np.where(end, s + b, -9))], v[np.argmax(np.where(end, s - b, -9))]]
        for tip in dict.fromkeys(tips):
            d = np.cross(X[tip] - X[base], e[:, 0]); d /= np.linalg.norm(d) + 1e-12
            C += [X[base], X[base], X[tip]]; E += [d, -d, 0 * d]; V['POSITION'] += [base, base, tip]
    C, E, vi = np.array(C), np.array(E), np.array(V['POSITION']); QI = np.arange(len(vi)).reshape(-1, 3)
    big = ct[inv[I[:, 0]]] > 100; S = I[big]; used, SI = np.unique(S, return_inverse=True); SI = SI.reshape(-1, 3)
    _, first, cl = np.unique(np.floor(X[used] / grid).astype('i8'), axis=0, return_index=True, return_inverse=True); SI = cl.reshape(-1)[SI]
    EQ = np.sort(np.r_[SI[:, :2], SI[:, 1:], SI[:, ::2]], 1); EQ = np.unique(EQ[EQ[:, 0] != EQ[:, 1]], axis=0)
    SI = SI[(SI[:, 0] != SI[:, 1]) & (SI[:, 1] != SI[:, 2]) & (SI[:, 0] != SI[:, 2])]; SI = SI[np.unique(np.sort(SI, 1), axis=0, return_index=True)[1]]
    # an edge left without a triangle is a thin stem that collapsed to a line: one 8 mm triangle along it
    key = lambda e: e.min(1) * len(first) + e.max(1); EQ = EQ[~np.isin(key(EQ), np.r_[key(SI[:, :2]), key(SI[:, 1:]), key(SI[:, ::2])])]
    P, Qe = X[used[first[EQ[:, 0]]]], X[used[first[EQ[:, 1]]]]; d = np.cross(Qe - P, [.31, .2, .93]); d *= .004 / (np.linalg.norm(d, axis=1, keepdims=True) + 1e-12)
    LX = np.stack([P + d, P - d, Qe], 1).reshape(-1, 3); lv = used[first[EQ[:, [0, 0, 1]]]].reshape(-1)
    sv = used[first]; widen = area(X, I[~big]) / area(C + E, QI)  # half the base width, metres
    R = {k: np.r_[a[vi], a[sv], a[lv]] for k, a in A.items()}; R['POSITION'] = np.r_[C + E * widen, X[sv], LX].astype('<f4')
    print(f'{len(I)} -> {len(QI) + len(SI) + len(EQ)} triangles (needles {len(QI)}, stems {len(S)} -> {len(SI)} + {len(EQ)} lines), needle base {widen * 2e3:.1f} mm', flush=True)
    return np.r_[QI, SI + len(vi), np.arange(len(lv)).reshape(-1, 3) + len(vi) + len(sv)].astype('<u4'), R
for m in j['meshes']:
    for p in m['primitives']:
        I = read(p['indices']); A = {k: read(i) for k, i in p['attributes'].items()}
        if name in j['materials'][p['material']]['name']: I, A = lighten(I.reshape(-1, 3).astype('i8'), A)
        like = p['indices']; p['indices'] = write(I.reshape(-1, 1).astype('<u4'), like, 34963); p['attributes'] = {k: write(A[k], i, 34962) for k, i in p['attributes'].items()}
open(dst.rsplit('.', 1)[0] + '.bin', 'wb').write(b''.join(out)); j.update(accessors=accs, bufferViews=views); j['buffers'] = [{'uri': dst.rsplit('/', 1)[1].rsplit('.', 1)[0] + '.bin', 'byteLength': size}]
json.dump(j, open(dst, 'w')); print(f'{size / 1e6:.0f} MB')
