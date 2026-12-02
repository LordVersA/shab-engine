import * as THREE from 'three';
import { sat } from '../core/math.js';
import { poseAt } from './drive.js';
import { gazePose } from './gaze.js';
import { fingers } from './hands.js';
import { ik2, unmod } from './ik.js';

// selfGuard: hands and forearms can't enter the own head (hat and hair included) or trunk: distance grids of the real mesh, baked by tools/bake/sdf_bake.mjs.
// Each hand slides out along one direction (away from the skull / the spine, leaning forward) that varies smoothly with the pose, until none of its points is inside.
// No per-point gradients: the deepest point changes from frame to frame and the hand would jump. Check with tools/test/hand_test.mjs.
export const SDF = { idx: {}, bin: null },
	_sp = new THREE.Vector3(),
	_sm = new THREE.Matrix4();
export function sdfAt(S, x, y, z) {
	const gx = (x - S.min[0]) / S.cell,
		gy = (y - S.min[1]) / S.cell,
		gz = (z - S.min[2]) / S.cell,
		[nx, ny, nz] = S.n;
	if (gx < 0 || gy < 0 || gz < 0 || gx >= nx - 1 || gy >= ny - 1 || gz >= nz - 1) return 1e9;
	const i = gx | 0,
		j = gy | 0,
		k = gz | 0,
		a = gx - i,
		b = gy - j,
		c = gz - k,
		B = SDF.bin,
		o = S.off + i + nx * (j + ny * k),
		yy = nx,
		zz = nx * ny,
		l = (p, q, t) => p + (q - p) * t;
	return (
		(l(
			l(l(B[o], B[o + 1], a), l(B[o + yy], B[o + yy + 1], a), b),
			l(l(B[o + zz], B[o + zz + 1], a), l(B[o + zz + yy], B[o + zz + yy + 1], a), b),
			c
		) /
			16) *
		S.cell
	);
}
export function guardParts(m) {
	if (m.guard !== undefined) return m.guard;
	const root = m.getRoot(),
		I = m.kind && SDF.idx[m.kind];
	if (!I || !SDF.bin || m.noGuard) return (m.guard = null);
	const B = n => root.getObjectByName(n);
	return (m.guard = {
		parts: Object.entries(I)
			.map(([n, S]) => ({ b: B(n), S, M: new THREE.Matrix4().fromArray(S.m) }))
			.filter(p => p.b),
		arms: ['L', 'R']
			.map(s => ({
				up: B('UpperArm' + s),
				lo: B('LowerArm' + s),
				end: B('Wrist' + s),
				pts: ['Wrist', ...['Index', 'Middle', 'Ring', 'Pinky', 'Thumb'].flatMap(f => [1, 2, 3, 4].map(n => f + n))]
					.map(n => [B(n + s), n === 'Wrist' ? 0.03 : /1$/.test(n) ? 0.028 : /4$/.test(n) ? 0.038 : 0.02])
					.filter(x => x[0])
			}))
			.filter(a => a.up && a.lo && a.end)
	});
}
export const GB = {
	ways: [
		[1, -0.6],
		[0.6, -1],
		[0.15, -1]
	],
	soft: 0.015,
	head: 0.004
}; // how hands give way at the head (checked by eye, then tools/test/hand_test.mjs)
export function selfGuard(m) {
	const G = guardParts(m);
	if (!G) return null;
	const root = m.getRoot();
	root.updateMatrixWorld(true);
	let any = false;
	const wpos = b => b.getWorldPosition(new THREE.Vector3());
	for (const p of G.parts) {
		p.W = _sm.multiplyMatrices(p.M, p.b.matrixWorld.clone().invert()).clone();
		const inv = p.W.clone().invert(),
			{ min, n, cell } = p.S;
		p.k = p.W.getMaxScaleOnAxis();
		p.fwd = new THREE.Vector3(0, 0, 1).transformDirection(inv);
		p.up = new THREE.Vector3(0, 1, 0).transformDirection(inv);
		p.mid = new THREE.Vector3(...min.map((x, i) => x + ((n[i] - 1) * cell) / 2)).applyMatrix4(inv);
	}
	const head = G.parts.filter(p => p.b.name === 'Head'),
		trunk = G.parts.filter(p => p.b.name !== 'Head');
	const start = G.arms.map(A => wpos(A.end));
	const limb = A => {
		const el = wpos(A.lo),
			wr = wpos(A.end);
		return [...A.pts.map(([b, r]) => [wpos(b), r, 1]), ...[0.6, 0.8].map(f => [el.clone().lerp(wr, f), 0.035, f])];
	};
	const exit = (P, set, dir, pad = 0) => {
		const depth = s => {
			let w = 0;
			for (const [pos, r, f] of P)
				for (const p of set) {
					_sp
						.copy(pos)
						.addScaledVector(dir, s * f)
						.applyMatrix4(p.W);
					const d = sdfAt(p.S, _sp.x, _sp.y, _sp.z);
					if (d < 1e8) w = Math.max(w, r + pad - d / p.k);
				}
			return w;
		};
		let s = 0;
		for (let i = 0, d; i < 60 && s < 0.4 && (d = depth(s)) > 0.0005; i++) s += Math.max(0.001, d);
		return s;
	};
	// out of the face: downward (under a hat's brim) or forward and down, blended by how short the way is for BOTH hands, so they move together and nothing flips
	let way = null;
	const headWay = () => {
		if (way) return way;
		const L = G.arms.map(limb),
			sum = new THREE.Vector3(),
			{ fwd, up } = head[0];
		for (const [f, u] of GB.ways) {
			const d = new THREE.Vector3().addScaledVector(fwd, f).addScaledVector(up, u).normalize();
			sum.addScaledVector(d, Math.exp(-Math.max(...L.map(P => exit(P, head, d, GB.head))) / GB.soft));
		}
		return (way = sum.normalize());
	};
	for (const [n, set] of [trunk, head, trunk].entries())
		for (const A of G.arms) {
			if (!set.length) continue;
			const wr = wpos(A.end),
				P = limb(A);
			let dir;
			if (set === head) dir = headWay();
			else {
				const palm = new THREE.Vector3(),
					lo = trunk.at(-1).mid,
					c = lo.clone(),
					ax = set[0].mid.clone().sub(lo);
				P.forEach(x => palm.add(x[0]));
				palm.add(P[0][0]).divideScalar(P.length + 1);
				c.addScaledVector(ax, sat(palm.clone().sub(lo).dot(ax) / ax.lengthSq()));
				dir = palm.sub(c).divideScalar(0.12).clampLength(0, 1).addScaledVector(set[0].fwd, 0.6).normalize();
			}
			const s = exit(P, set, dir, [0, GB.head, -0.015][n]);
			if (!s) continue;
			any = true;
			ik2(m, A.up, A.lo, A.end, wr.addScaledVector(dir, s), new THREE.Vector3(0, -1, 0), true);
			root.updateMatrixWorld(true);
		}
	return any ? [...G.arms.map((A, i) => wpos(A.end).sub(start[i]))] : null;
}
// the push over time: worked out on a 1/30 s grid around t (kept, so a running shot costs one extra pose per frame), the largest of +-3 grid frames, then a Gaussian:
// the hand gives way a little before it would touch and comes back softly. Same result whatever order the frames are drawn in.
export function guardAt(m, t, sh = {}) {
	if (!guardParts(m)) return null;
	const lt = sh.lt || 0,
		t0 = t - lt,
		M =
			m.gMemo && m.gMemo.seq === m.seq && m.gMemo.t0 === Math.round(t0 * 1e3)
				? m.gMemo
				: (m.gMemo = { seq: m.seq, t0: Math.round(t0 * 1e3), v: new Map(), e: new Map() });
	const raw = i => {
		if (!M.v.has(i)) {
			const x = i / 30;
			unmod(m);
			poseAt(m, t0 + x, x);
			fingers(m, x, t0 + x);
			const g = m.gaze;
			// Other actors are only posed at the requested time. Check their effect on the head after resolving gaze.
			if (g?.head && !g.dynamic) gazePose(m, t0 + x, { ...sh, lt: x });
			M.v.set(i, selfGuard(m));
			unmod(m);
		}
		return M.v.get(i);
	};
	const env = i => {
		if (!M.e.has(i)) {
			let r = null;
			for (let k = -3; k <= 3; k++) {
				const v = raw(i + k);
				if (v) r = v.map((p, s) => (!r || p.lengthSq() > r[s].lengthSq() ? p : r[s]));
			}
			M.e.set(i, r);
		}
		return M.e.get(i);
	};
	const x = lt * 30,
		c = Math.floor(x),
		out = [0, 1].map(() => new THREE.Vector3());
	let W = 0,
		any = false;
	for (let i = c - 4; i <= c + 5; i++) {
		const w = Math.exp(-((i - x) ** 2) / 4.5) * sat(4.5 - Math.abs(i - x) + 0.5),
			e = env(i);
		W += w;
		if (e) {
			any = true;
			e.forEach((p, s) => out[s].addScaledVector(p, w));
		}
	}
	return any ? out.map(p => p.divideScalar(W)) : null;
}
export function guardApply(m, push) {
	m.getRoot().updateMatrixWorld(true);
	guardParts(m).arms.forEach((A, i) => {
		if (push[i].lengthSq() > 1e-8)
			ik2(m, A.up, A.lo, A.end, A.end.getWorldPosition(new THREE.Vector3()).add(push[i]), new THREE.Vector3(0, -1, 0), true);
	});
}
