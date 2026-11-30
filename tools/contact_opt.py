"""Whole-body contact solve, called by gen_bake.mjs. stdin-free: contact_opt.py <in.json> <out.json>
Finds the motion closest to the retargeted one in which every body point that touches the floor stays where it touched (feet, knees, hips, back, hands),
nothing goes through the floor, and accelerations are smooth (no shiver). All frames are solved together."""
import json, sys, numpy as np, torch
torch.set_num_threads(8); D = json.load(open(sys.argv[1])); par = D["parent"]; J = len(par); rest = torch.tensor(D["rest"]); pj = torch.tensor([p[0] for p in D["pts"]]); pl = torch.tensor([p[1:] for p in D["pts"]]) - rest[pj]
off = torch.stack([rest[j] - rest[p] if p >= 0 else torch.zeros(3) for j, p in enumerate(par)])
def mat(q): # x y z w
    x, y, z, w = (q / q.norm(dim=-1, keepdim=True)).unbind(-1)
    return torch.stack([1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w), 2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w), 2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)], -1).reshape(*q.shape[:-1], 3, 3)
def exp(w): # rotation vector -> quaternion
    a = (w * w).sum(-1, keepdim=True).add(1e-12).sqrt(); return torch.cat([w / a * torch.sin(a / 2), torch.cos(a / 2)], -1)
def mul(a, b):
    ax, ay, az, aw = a.unbind(-1); bx, by, bz, bw = b.unbind(-1)
    return torch.stack([aw*bx+ax*bw+ay*bz-az*by, aw*by-ax*bz+ay*bw+az*bx, aw*bz+ax*by-ay*bx+az*bw, aw*bw-ax*bx-ay*by-az*bz], -1)
def fk(q, root):
    R = mat(q); P = [None] * J
    for j in range(J): P[j] = root if par[j] < 0 else P[par[j]] + (R[:, par[j]] @ off[j])
    P = torch.stack(P, 1); return P, P[:, pj] + (R[:, pj] @ pl[None, :, :, None])[..., 0]
def gauss(x, s):
    k = torch.exp(-torch.arange(-int(3*s+1), int(3*s+1)+1).float()**2 / (2*s*s)); k /= k.sum(); n = len(k)//2; y = torch.cat([x[:1].expand(n, *x.shape[1:]), x, x[-1:].expand(n, *x.shape[1:])])
    return sum(k[i] * y[i:i+len(x)] for i in range(len(k)))
def solve(c):
    q0 = torch.tensor(c["G"]); r0 = torch.tensor(c["root"]); N = len(q0)
    for t in range(1, N): q0[t] = torch.where((q0[t] * q0[t-1]).sum(-1, keepdim=True) < 0, -q0[t], q0[t])
    q0 = gauss(q0, 1.); q0 = q0 / q0.norm(dim=-1, keepdim=True); r0 = gauss(r0, 1.) # the generator's shiver
    up = -fk(q0, r0)[1][..., 1].min(1).values; air = ((-up - .16) / .08).clamp(0, 1); r0 = r0.clone(); r0[:, 1] += gauss(up * (1 - air), 1.5) # on the floor (a real jump stays up)
    P0, X0 = fk(q0, r0); v = (X0[1:] - X0[:-1]).norm(dim=-1) * D["fps"]; y = X0[..., 1]
    cw = torch.sigmoid((.028 - torch.maximum(y[1:], y[:-1])) / .006) * torch.sigmoid((.65 - v) / .08); cw = gauss(cw, 1.); cw = cw * (cw > .05) # contact weight per point, per frame step
    cy = torch.sigmoid((.015 - y) / .004); aref = P0[2:] - 2 * P0[1:-1] + P0[:-2]; aref = gauss(aref, 1.2)
    w = torch.zeros(N, J, 3, requires_grad=True); r = torch.zeros(N, 3, requires_grad=True); opt = torch.optim.Adam([{"params": [w], "lr": .012}, {"params": [r], "lr": .006}]); IT = 1200; pidx = torch.tensor([max(p, 0) for p in par])
    for it in range(IT):
        for g, l in zip(opt.param_groups, (.012, .006)): g["lr"] = l * (1 if it < IT * .5 else .02 + .98 * (1 + np.cos(np.pi * (it - IT * .5) / (IT * .5))) / 2)
        P, X = fk(mul(exp(w), q0), r0 + r); ramp = min(1, .1 + it / 250)
        L = (3e4 * ramp * (cw[..., None] * (X[1:] - X[:-1])[..., [0, 2]] ** 2).sum() + 1.5e3 * (cy * X[..., 1] ** 2).sum() + 6e3 * (torch.relu(-X[..., 1] - .001) ** 2).sum()) / N * 1.
        a = P[2:] - 2 * P[1:-1] + P[:-2]; L = L + 9e3 * ((a - aref) ** 2).sum() / N + 2 * (w ** 2).sum() / N + 4 * ((w - w[:, pidx]) ** 2).sum() / N + 3 * (r ** 2).sum() / N
        dw = w[2:] - 2 * w[1:-1] + w[:-2]; dr = r[2:] - 2 * r[1:-1] + r[:-2]; L = L + 150 * (dw ** 2).sum() / N + 9e3 * (dr ** 2).sum() / N
        opt.zero_grad(); L.backward(); opt.step()
    with torch.no_grad():
        q = mul(exp(w), q0); P, X = fk(q, r0 + r); s = lambda X: float((cw * (X[1:] - X[:-1])[..., [0, 2]].norm(dim=-1)).sum() / cw.sum().clamp(min=1e-6) * D["fps"] * 100)
        j = lambda P: float((P[3:] - 3 * P[2:-1] + 3 * P[1:-2] - P[:-3]).norm(dim=-1).mean() * 1000); lo = X[..., 1].min(1).values * 100
        print(f"  {c['name']:14s} contact slide {s(X0):5.1f} -> {s(X):4.1f} cm/s | shiver {j(fk(torch.tensor(c['G']), torch.tensor(c['root']))[0]):.2f} -> {j(P):.2f} mm | lowest point {float(lo.min()):+.1f} .. {float(lo.max()):+.1f} cm | moved joints by {float((P - P0).norm(dim=-1).mean() * 100):.1f} cm on average, max {float((P - P0).norm(dim=-1).max() * 100):.0f}", flush=True)
        hand = [[(cy[:, [i for i, k in enumerate(pj.tolist()) if k == D["names"].index(n)]].max(1).values).tolist()] for n in ("WristL", "WristR")]
        return {"name": c["name"], "G": q.numpy().round(5).tolist(), "root": (r0 + r).numpy().round(5).tolist(), "hand": [h[0] for h in hand]}
json.dump([solve(c) for c in D["clips"]], open(sys.argv[2], "w"))
