#!/usr/bin/env python3
"""Photo -> prop: cutout (macOS Vision) -> TRELLIS.2 (MLX, ~20 min, ~32 GB peak: close other apps) -> metres, cleaned PBR -> models/<name>.glb + GLBX + CREDITS.
python3 tools/generate/prop_gen.py <photo> <name> --height 0.45 --source "<title, author, licence, url>" [--metal] [--faces 40000] [--tex 2048] [--seed 42] [--yaw 0] [--fast] [--force]
--fast: for small things seen small (a knife in a hand): the 512 pipeline (no high-detail pass), 1024 px textures, 15000 faces
The raw result is kept in ~/trellis-mlx/out/<name>.glb and reused; delete it to generate again."""
import argparse, io, json, math, pathlib, re, shutil, struct, subprocess, sys, time
T = pathlib.Path.home() / 'trellis-mlx'; PY = T / '.venv/bin/python'
if pathlib.Path(sys.prefix) != T / '.venv': raise SystemExit(subprocess.call([PY, '-I', __file__, *sys.argv[1:]]))
import numpy as np
from PIL import Image, ImageFilter
ROOT = pathlib.Path(__file__).resolve().parents[2]
ap = argparse.ArgumentParser()
for k in ('image', 'name'): ap.add_argument(k)
ap.add_argument('--height', type=float, required=True); ap.add_argument('--source', required=True)
ap.add_argument('--metal', action='store_true', help='the object really is metal: keep the metalness map'); ap.add_argument('--force', action='store_true')
for k, v in dict(faces=40000, tex=2048, seed=42).items(): ap.add_argument(f'--{k}', type=int, default=v)
ap.add_argument('--yaw', type=float, default=0); ap.add_argument('--fast', action='store_true'); ap.add_argument('--tokens', type=int, help='decoder token limit (runner default 1000000); detailed things like buildings need more')
o = ap.parse_args()
if o.fast: o.tex, o.faces = min(o.tex, 1024), min(o.faces, 15000)
if not re.fullmatch(r'[a-z][a-z0-9_]*', o.name): raise SystemExit('name: a-z 0-9 _ only')
out = ROOT / f'assets/models/{o.name}.glb'; raw = T / f'out/{o.name}.glb'
if out.exists() and not o.force: raise SystemExit(f'{out} exists (use --force)')
if not raw.exists():
    raw.parent.mkdir(exist_ok=True); cut = T / f'out/{o.name}.cut.png'
    subprocess.run(['swift', ROOT / 'tools/generate/cutout.swift', o.image, cut], check=True)
    im = Image.open(cut); im.putalpha(im.getchannel('A').filter(ImageFilter.MinFilter(max(im.size) // 150 | 1))); im.save(cut) # trim the rim of background the cutout leaves
    W = T / 'weights'
    # the runner never caps MLX's cache of freed buffers (29 GB, killed by macOS on 2026-11-30): cap it, and stop before swap fills the disk
    run = 'import sys, mlx.core as mx; mx.set_cache_limit(1 << 30); from mlx_spatial.trellis2 import main; r = main(sys.argv[1:]); print("MLX peak GB", mx.get_peak_memory() / 1e9); sys.exit(r)'
    if shutil.disk_usage(T).free < 6e9: raise SystemExit('less than 6 GB of free disk: free some first (swap needs it)')
    t0 = time.time(); p = subprocess.Popen([PY, '-I', '-c', run, 'generate-textured', W, cut, '--dino-root', W / 'dinov3', '--output', raw, '--pipeline-type', '512' if o.fast else '1024_cascade',
                          '--seed', str(o.seed), '--texture-size', str(o.tex), '--glb-target-faces', str(o.faces)] + (['--decoder-token-limit', str(o.tokens)] if o.tokens else []))
    while p.poll() is None:
        time.sleep(2)
        if shutil.disk_usage(T).free < 4e9: p.kill(); raise SystemExit('stopped: free disk fell under 4 GB (memory full, swapping). Close other apps and run again')
    if p.returncode or not raw.exists(): raise SystemExit(f'generation failed ({p.returncode})')
    print(f'generated in {(time.time() - t0) / 60:.1f} min')
b = raw.read_bytes(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); data = b[28 + n:]
views = [data[v.get('byteOffset', 0):][:v['byteLength']] for v in j['bufferViews']]
# drop loose islands (under 1% of the triangles): shards the generator leaves floating around the object
for m in j['meshes']:
    for p in m['primitives']:
        A = j['accessors'][p['indices']]; dt = {5125: np.uint32, 5123: np.uint16}[A['componentType']]
        I = np.frombuffer(views[A['bufferView']], dt, A['count'], A.get('byteOffset', 0)).reshape(-1, 3).astype(np.int64)
        a = j['accessors'][p['attributes']['POSITION']]; V = np.frombuffer(views[a['bufferView']], np.float32, a['count'] * 3, a.get('byteOffset', 0)).reshape(-1, 3)
        _, w = np.unique(np.round(V, 5), axis=0, return_inverse=True); T = w.ravel()[I]; n0 = len(I)
        # flaps: triangles wound against their own normals (they render as black shards), then pairs folded back on each other
        if 'NORMAL' in p['attributes']:
            a = j['accessors'][p['attributes']['NORMAL']]; N = np.frombuffer(views[a['bufferView']], np.float32, a['count'] * 3, a.get('byteOffset', 0)).reshape(-1, 3)
            fn = np.cross(V[I[:, 1]] - V[I[:, 0]], V[I[:, 2]] - V[I[:, 0]]); flip = (fn * N[I].mean(1)).sum(1) < 0; I[flip] = I[flip][:, [0, 2, 1]]; T[flip] = T[flip][:, [0, 2, 1]]
            fn = np.cross(V[I[:, 1]] - V[I[:, 0]], V[I[:, 2]] - V[I[:, 0]]); fn /= np.maximum(np.linalg.norm(fn, axis=1), 1e-12)[:, None]
            e = np.concatenate([np.sort(T[:, k], 1) for k in ([0, 1], [1, 2], [2, 0])]); t = np.tile(np.arange(len(T)), 3)
            key = e[:, 0] * (T.max() + 1) + e[:, 1]; s = np.argsort(key); key, t = key[s], t[s]; same = key[1:] == key[:-1]; x, y = t[:-1][same], t[1:][same]
            fold = (fn[x] * fn[y]).sum(1) < -0.5; bad = np.zeros(len(T), bool); bad[x[fold]] = bad[y[fold]] = True
            print(f'turned {flip.sum()} inside-out triangles, dropped {bad.sum()} folded'); I, T = I[~bad], T[~bad]
        par = np.arange(T.max() + 1)
        def root(x):
            while par[x] != x: par[x] = par[par[x]]; x = par[x]
            return x
        for x, y, z in T: rx = root(x); par[root(y)] = rx; par[root(z)] = rx
        r = np.array([root(x) for x in T[:, 0]]); u, inv, cnt = np.unique(r, return_inverse=True, return_counts=True); keep = cnt[inv] >= 0.01 * len(T)
        if not keep.all(): print(f'dropped {(~keep).sum()} triangles in {(cnt < 0.01 * len(T)).sum()} loose pieces')
        if keep.all() and len(I) == n0 and not ('NORMAL' in p['attributes'] and flip.any()): continue
        views[A['bufferView']] = I[keep].astype(dt).tobytes(); A.update(count=int(keep.sum() * 3), byteOffset=0); A.pop('min', None); A.pop('max', None)
# metres: standing on y = 0, centred, `height` tall (bounds after the yaw)
c, s = math.cos(math.radians(o.yaw)), math.sin(math.radians(o.yaw)); P = []
for m in j['meshes']:
    for p in m['primitives']:
        a = j['accessors'][p['attributes']['POSITION']]; P.append(np.frombuffer(views[a['bufferView']], np.float32, a['count'] * 3, a.get('byteOffset', 0)).reshape(-1, 3))
P = np.concatenate(P) @ np.array([[c, 0, -s], [0, 1, 0], [s, 0, c]]); lo, hi = P.min(0), P.max(0); k = o.height / (hi[1] - lo[1])
assert all('matrix' not in x and 'scale' not in x and 'rotation' not in x for x in j['nodes']), 'unexpected node transform'
j['nodes'][0].update(name=o.name, scale=[k] * 3, rotation=[0, math.sin(math.radians(o.yaw) / 2), 0, math.cos(math.radians(o.yaw) / 2)], translation=[float(-k * (lo[0] + hi[0]) / 2), float(-k * lo[1]), float(-k * (lo[2] + hi[2]) / 2)])
# matte(): generated maps guess metal and gloss; keep metal only if asked, never mirror-smooth
for m in j['materials']:
    for key in ('baseColorTexture', 'metallicRoughnessTexture'):
        im = j['images'][j['textures'][m['pbrMetallicRoughness'][key]['index']]['source']]; A = np.array(Image.open(io.BytesIO(views[im['bufferView']])).convert('RGB'))
        if key[0] == 'm': A[..., 1] = np.maximum(A[..., 1], 80 if o.metal else 150); A[..., 2] = A[..., 2] if o.metal else 0; A[..., 0] = 0
        f = io.BytesIO(); Image.fromarray(A).save(f, 'JPEG', quality=92, subsampling=0); views[im['bufferView']] = f.getvalue(); im['mimeType'] = 'image/jpeg'
blob = b''
for v, d in zip(j['bufferViews'], views): v['byteOffset'], v['byteLength'] = len(blob), len(d); blob += d + b'\0' * (-len(d) % 4)
j['buffers'] = [{'byteLength': len(blob)}]; js = json.dumps(j).encode(); js += b' ' * (-len(js) % 4)
out.write_bytes(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(blob)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(blob), b'BIN\0') + blob)
f = ROOT / 'src/assets/catalog.js'; t = f.read_text()
g = re.search(r'GLBX = \[([^\]]*)\]', t)
if f"'{o.name}'" not in g[1]: f.write_text(t.replace(g[0], f"GLBX = [{g[1].strip().rstrip(',')}, '{o.name}']"))
f = ROOT / 'assets/CREDITS.txt'; t = f.read_text(); line = f'models/{o.name}.glb: made with TRELLIS.2 from {o.source}'
if line not in t: f.write_text(t.rstrip('\n') + '\n' + line + '\n')
tris = sum(j['accessors'][p['indices']]['count'] // 3 for m in j['meshes'] for p in m['primitives'])
print(f'{out.name}: {tris} triangles, {out.stat().st_size / 1e6:.1f} MB, {np.round((hi - lo) * k, 3)} m. Ready to use: ph(s, name, ...)')
