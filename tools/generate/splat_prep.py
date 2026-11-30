"""Real place (Gaussian splat, .compressed.ply) -> assets/splats/<name>.bin for src/world/splat.js.
uv run --with numpy python tools/generate/splat_prep.py <in.compressed.ply> <name> --at X Z [--r 60] [--flat 6] [--scale 1]
Other formats first: npx @playcanvas/splat-transform in.ply in.compressed.ply (SH is dropped: --filter-harmonics 0).
--at = the action spot in the file's own x z: it becomes the origin, with the ground within --flat m of it levelled to y = 0; keeps --r metres around it.
Out: 32 bytes per splat: xyz float32, rgba8 | covariance x 4 (6 half floats: xx xy, xz yy, yz zz), normal (2 snorm16, octahedral)."""
import argparse, numpy as np
p = argparse.ArgumentParser(); p.add_argument('src'); p.add_argument('name'); p.add_argument('--at', nargs=2, type=float, default=[0, 0])
p.add_argument('--r', type=float, default=60); p.add_argument('--flat', type=float, default=6); p.add_argument('--scale', type=float, default=1)
a = p.parse_args()
b = open(a.src, 'rb').read(); i = b.index(b'end_header\n') + 11; h = b[:i].decode().split('\n')
cnt = lambda e: int(next(l for l in h if l.startswith('element ' + e)).split()[2]); nc, n = cnt('chunk'), cnt('vertex')
assert 'property uint packed_position' in h and sum('property float' in l for l in h) == 18, 'not a .compressed.ply with chunk colours'
c = np.frombuffer(b, '<f4', nc * 18, i).reshape(nc, 18); v = np.frombuffer(b, '<u4', n * 4, i + nc * 72).reshape(n, 4); k = np.arange(n) // 256
def un(col, o): return np.stack([c[k, o + j] + ((v[:, col] >> s) & m) / m * (c[k, o + 3 + j] - c[k, o + j]) for j, (s, m) in enumerate([(21, 2047), (11, 1023), (0, 2047)])], 1)
P, S = un(0, 0), np.exp(un(2, 6))
rgb = np.stack([c[k, 12 + j] + ((v[:, 3] >> (24 - 8 * j)) & 255) / 255 * (c[k, 15 + j] - c[k, 12 + j]) for j in range(3)], 1); al = (v[:, 3] & 255) / 255
keep = (np.hypot(P[:, 0] - a.at[0], P[:, 2] - a.at[1]) < a.r) & (al > .02)
P, S, rgb, al, rot = P[keep], S[keep], rgb[keep], al[keep], v[keep, 1]
# packed_rotation: 2 bits = index of the largest component, then the other three (w x y z order), 10 bits each
big = rot >> 30; t = np.stack([(((rot >> s) & 1023) / 1023 - .5) * 2 ** .5 for s in (20, 10, 0)], 1); m = np.sqrt(np.clip(1 - (t * t).sum(1), 0, 1))
q = np.zeros((len(P), 4))
for L in range(4): w = big == L; q[np.ix_(w, [x for x in range(4) if x != L])] = t[w]; q[w, L] = m[w]
w, x, y, z = q.T
R = np.stack([1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y), 2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x), 2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)], 1).reshape(-1, 3, 3)
F = np.diag([1., -1, -1]); P, R = (P - [a.at[0], 0, a.at[1]]) @ F, F @ R  # splats are y-down
# level the ground around the origin: densest height, then a plane fit that drops outliers
g = P[(np.hypot(P[:, 0], P[:, 2]) < a.flat) & (al > .5)]; hh, e = np.histogram(g[:, 1], bins=np.arange(g[:, 1].min(), g[:, 1].max() + .1, .1)); y0 = e[hh.argmax()] + .05
g = g[abs(g[:, 1] - y0) < .6]
for tol in (.4, .2, .1, .06, .06): A = np.c_[g[:, 0], g[:, 2], np.ones(len(g))]; f = np.linalg.lstsq(A, g[:, 1], rcond=None)[0]; g = g[abs(g[:, 1] - A @ f) < tol]
up = np.array([-f[0], 1, -f[1]]); up /= np.linalg.norm(up); ax = np.cross(up, [0, 1, 0]); K = np.array([[0, -ax[2], ax[1]], [ax[2], 0, -ax[0]], [-ax[1], ax[0], 0]]); T = np.eye(3) + K + K @ K / (1 + up[1])
P = (P - [0, f[2], 0]) @ T.T * a.scale; R = T @ R; S = S * a.scale
cov = (R * (S * S)[:, None, :]) @ R.transpose(0, 2, 1) * 4
nr = np.take_along_axis(R, S.argmin(1)[:, None, None], 2)[:, :, 0]; nr /= abs(nr).sum(1, keepdims=True)
o = nr[:, :2].copy(); s = nr[:, 2] < 0; o[s] = (1 - abs(nr[s][:, 1::-1])) * np.where(nr[s][:, :2] >= 0, 1, -1)
out = np.zeros((len(P), 8), '<u4'); out[:, :3] = P.astype('<f4').view('<u4')
out[:, 3] = np.c_[np.clip(rgb, 0, 1), al].__mul__(255).round().astype('u1').copy().view('<u4')[:, 0]
out[:, 4:7] = np.stack([cov[:, r, s] for r, s in ((0, 0), (0, 1), (0, 2), (1, 1), (1, 2), (2, 2))], 1).astype('<f2').copy().view('<u4')
out[:, 7] = (o * 32767).round().astype('<i2').copy().view('<u4')[:, 0]
import os; os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../..')); os.makedirs('assets/splats', exist_ok=True); dst = f'assets/splats/{a.name}.bin'; out.tofile(dst)
print(f'{dst}: {len(P):,} of {n:,} splats, {out.nbytes / 1e6:.0f} MB, ground tilt {np.degrees(np.arccos(up[1])):.1f} deg, {len(g):,} ground splats, residual {abs(g[:, 1] - np.c_[g[:, 0], g[:, 2], np.ones(len(g))] @ f).mean() * 100:.1f} cm')
