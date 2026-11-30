"""Text -> motion (Kimodo, local). Run with Kimodo's own venv; quit LM Studio models first.
  ~/kimodo-models/venv/bin/python tools/generate/motion_gen.py gen <motions.txt> <out_dir> [seeds=4]
      motions.txt: one move per line   name | A person ... | seconds (max 10)
      optional 4th field, start pose = last frame of a version made earlier in the same folder:   ... | from cry_knees_s1
      writes <out_dir>/<name>_s<seed>.npz and <name>.mp4 (all seeds side by side, stick figures)
  ~/kimodo-models/venv/bin/python tools/generate/motion_gen.py pick <out_dir> <name> <seed>
      writes sources/motion/<name>.json; then `node tools/bake/gen_bake.mjs` puts it on our characters"""
import gc, json, os, re, subprocess, sys
import numpy as np
K = os.environ.get("KIMODO_DIR", os.path.expanduser("~/kimodo-models")); sys.path.insert(0, K)
os.environ["TQDM_DISABLE"] = "1"
import enc, torch
from kimodo.skeleton.definitions import SOMASkeleton77
SK = SOMASkeleton77(); NAMES, PAR = list(SK.bone_order_names), np.array(SK.joint_parents)

def video(out, name, seeds, prompt):
    import matplotlib; matplotlib.use("Agg"); import matplotlib.pyplot as plt
    D = [np.load(f"{out}/{name}_s{s}.npz")["posed_joints"] for s in seeds]; a, b = np.radians(35), np.radians(14)
    def proj(X):
        d = X[..., 0] * np.sin(a) + X[..., 2] * np.cos(a)
        return np.stack([X[..., 0] * np.cos(a) - X[..., 2] * np.sin(a), X[..., 1] * np.cos(b) - d * np.sin(b)], -1)
    fig, ax = plt.subplots(1, len(D), figsize=(4 * len(D), 5), dpi=80, facecolor="#14161c", squeeze=False); W, H = fig.canvas.get_width_height(); fig.suptitle(f"{name}: {prompt}", color="w")
    ff = subprocess.Popen(["ffmpeg", "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", f"{W}x{H}", "-r", "30", "-i", "-", "-c:v", "libx264", "-crf", "20", "-pix_fmt", "yuv420p", f"{out}/{name}.mp4"], stdin=subprocess.PIPE)
    for f in range(len(D[0])):
        for q, J, s in zip(ax.flat, D, seeds):
            q.clear(); q.axis("off"); q.set_title(f"seed {s}", color="w", fontsize=9); X = proj(J[f]); o = proj(J[max(0, f - 8):f + 9, 0].mean(0) * [1, 0, 1])
            for u in np.arange(-6, 6.1, .5):
                for L in ([[u, 0, -6], [u, 0, 6]], [[-6, 0, u], [6, 0, u]]): q.plot(*proj(np.array(L)).T, c="#2b303c", lw=.7)
            for j, p in enumerate(PAR):
                if p >= 0: q.plot(*X[[p, j]].T, c="#f0a24a", lw=5 if np.linalg.norm(J[0, j] - J[0, p]) > .07 else 1, solid_capstyle="round")
            q.set_xlim(o[0] - 1.1, o[0] + 1.1); q.set_ylim(o[1] - .5, o[1] + 1.9); q.set_aspect("equal")
        fig.canvas.draw(); ff.stdin.write(fig.canvas.buffer_rgba().tobytes())
    ff.stdin.close(); ff.wait(); plt.close(fig)

def gen(path, out, n=4):
    M = [[x.strip() for x in l.split("|")] for l in open(path) if l.strip() and not l.startswith("#")]; os.makedirs(out, exist_ok=True)
    for m in M: assert len(m) in (3, 4) and re.fullmatch(r"[a-z0-9_]+", m[0]) and 0.5 <= float(m[2]) <= 10, f"bad line: {m}"
    e = enc.load("mps"); E = enc.encode(e, [m[1] for m in M] + [""]); e.model.to("cpu"); del e; gc.collect(); torch.mps.empty_cache()  # 16 GB: free it before generating
    class Cached:
        def to(s, d): return s
        def eval(s): return s
        def get_device(s): return "mps"
        def __call__(s, t):
            x = torch.stack([E[q] for q in ([t] if isinstance(t, str) else t)]).to("mps"); return (x[0], 1) if isinstance(t, str) else (x, [1] * len(x))
    from kimodo.model import load_model
    m = load_model("kimodo-soma-rp", device="cpu", text_encoder=Cached()).float().to("mps"); m.device = "mps"
    from kimodo.constraints import FullBodyConstraintSet
    from scipy.spatial.transform import Rotation
    for name, prompt, secs, *frm in M:
        C = []
        if frm:
            d = np.load(f"{out}/{frm[0].split()[-1]}.npz"); r = d["root_positions"][-1:] * [1, 0, 1]
            C = [FullBodyConstraintSet.from_dict(m.skeleton, {"frame_indices": [0], "local_joints_rot": Rotation.from_matrix(d["local_rot_mats"][-1]).as_rotvec()[None].astype(np.float32).tolist(), "root_positions": (d["root_positions"][-1:] - r).astype(np.float32).tolist()})]
        for s in range(1, n + 1):
            torch.manual_seed(s); o = m([prompt], round(float(secs) * 30), 100, constraint_lst=C, return_numpy=True, progress_bar=lambda x: x)
            o = {k: v[0] for k, v in o.items() if isinstance(v, np.ndarray)}; np.savez(f"{out}/{name}_s{s}.npz", prompt=prompt, **o)
            if frm: print("  start pose error: max %.1f cm" % (100 * np.linalg.norm((o["posed_joints"][0] - o["root_positions"][0] * [1, 0, 1]) - (d["posed_joints"][-1] - r), axis=-1).max()))
            print(f"{name} seed {s}: lowest point {o['posed_joints'][..., 1].min():.2f} m, travel {np.linalg.norm((o['root_positions'][-1] - o['root_positions'][0])[[0, 2]]):.2f} m", flush=True)
        video(out, name, range(1, n + 1), prompt)

def pick(out, name, seed):
    from scipy.spatial.transform import Rotation
    d = np.load(f"{out}/{name}_s{seed}.npz"); G = d["global_rot_mats"]  # world rotations from SOMA's neutral T-pose (facing +z, like ours). Not to_standard_tpose: those frames aren't world-aligned
    rest = SK.neutral_joints.numpy(); use = [i for i, n in enumerate(NAMES) if not re.search(r"Hand.+|End|Eye|Jaw", n)]; c = d["foot_contacts"]; h = c.shape[1] // 2
    q = {NAMES[i]: Rotation.from_matrix(G[:, i]).as_quat().round(4).tolist() for i in use}  # x y z w
    M = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../sources/motion"); os.makedirs(M, exist_ok=True)
    json.dump({"name": name, "prompt": str(d["prompt"]), "seed": int(seed), "model": "Kimodo-SOMA-RP-v1.2", "fps": 30, "hip0": float(-rest[:, 1].min()), "root": d["root_positions"].round(4).tolist(),
               "contact": {"L": (c[:, :h].max(1) > .5).astype(int).tolist(), "R": (c[:, h:].max(1) > .5).astype(int).tolist()},
               "flat": {"L": (c[:, :h].min(1) > .5).astype(int).tolist(), "R": (c[:, h:].min(1) > .5).astype(int).tolist()}, "q": q}, open(f"{M}/{name}.json", "w"))
    print(f"sources/motion/{name}.json", len(d["root_positions"]), "frames; hip0", float(-rest[:, 1].min()), "bones", list(q))

if __name__ == "__main__":
    a = sys.argv[2:]
    {"gen": lambda: gen(a[0], a[1], int(a[2]) if len(a) > 2 else 4), "pick": lambda: pick(a[0], a[1], int(a[2]))}[sys.argv[1]]()
