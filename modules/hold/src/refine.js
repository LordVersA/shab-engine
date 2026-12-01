import { Matrix4, Quaternion, Vector3 } from 'three';
import { poseJoints, skinAll, skinCount, skinPoint } from './hand.js';

// Moves a rough hold (wrist + angles) until the skin itself lies on the prop: damped least squares (Levenberg-Marquardt) over 6 wrist and all joint
// values together. Terms as in DexGraspNet-style energies: pads on the surface, skin not inside, fingers not inside each other, close to the start.
export const FLESH = 0.001; // how far skin may press in (a fingertip gives)
export function refine(H, solid, start, { want, iters = 40, hard = 1, together = false, split = start.split }) {
	const N = 6 + H.dofs,
		pivot = H.crease,
		M = H.joints.map(() => new Matrix4()),
		W = new Matrix4(),
		p = new Vector3(),
		q = new Vector3(),
		C = H.balls.map(() => new Vector3()),
		groups = want.map(([f, l]) => H.pads.filter(x => x.f === f && x.l === l).map(x => x.v)),
		lo = new Float64Array(N).fill(-Infinity),
		hi = new Float64Array(N).fill(Infinity);
	H.limits.forEach(([a, b], i) => {
		lo[6 + i] = a;
		hi[6 + i] = b;
	});
	const wristOf = x =>
		W.makeTranslation(x[0], x[1], x[2])
			.multiply(start.wrist)
			.multiply(_A.makeTranslation(pivot.x, pivot.y, pivot.z))
			.multiply(
				_B.makeRotationFromQuaternion(
					_q.setFromAxisAngle(q.set(x[3], x[4], x[5]).lengthSq() ? q.clone().normalize() : q.set(1, 0, 0), Math.hypot(x[3], x[4], x[5]))
				)
			)
			.multiply(_A.makeTranslation(-pivot.x, -pivot.y, -pivot.z));
	const nr = groups.length + skinCount(H) + H.balls.length + H.pairs.length + N + 9,
		skin = new Float64Array(skinCount(H) * 3),
		far = new Uint8Array(skinCount(H));
	// which side of a thin prop this piece of flesh must stay on (grasp.js, pinches): the thumb on one, the fingers on the other
	const sides = Int8Array.from({ length: skinCount(H) }, (_, i) => (split ? sideOf(H, i) : 0));
	const flex = H.fingers.map(f => f.joints.map(j => H.joints[j].dofs.find(d => d.kind === 'flex').i));
	// digits that take no part in the grip stay as they were
	const loose = new Float64Array(H.dofs).fill(0.12);
	H.fingers.forEach((f, fi) => {
		if (!want.some(w => w[0] === fi)) for (const j of f.joints) for (const d of H.joints[j].dofs) loose[d.i] = 1.5;
	});
	const eval_ = (x, r) => {
		poseJoints(H, x.subarray(6), M);
		wristOf(x);
		let k = 0;
		groups.forEach((g, gi) => {
			// the nearest pad point of the segment, softly: near ones count, far ones don't
			let s = 0,
				w = 0;
			for (const v of g) {
				skinPoint(v, M, p).applyMatrix4(W);
				const d = solid.dist(p.x, p.y, p.z),
					e = Math.exp(-Math.max(d, 0) / 0.003);
				s += e * d;
				w += e;
			}
			const d = w ? s / w + FLESH * 0.4 : 0.05;
			r[k++] = (want[gi][2] ?? 1) * 400 * (d > 0 ? d / Math.sqrt(1 + (d / 0.012) ** 2) : d); // out of reach: stops pulling
		});
		skinAll(H, M, W, skin);
		for (let i = 0; i < far.length; i++) {
			if (far[i]) {
				r[k++] = 0;
				continue;
			}
			const d =
				Math.min(
					solid.dist(skin[i * 3], skin[i * 3 + 1], skin[i * 3 + 2]),
					sides[i] ? sideDist(solid, split, sides[i], q.fromArray(skin, i * 3)) : 1
				) + FLESH;
			r[k++] = d < 0 ? d * 900 * hard : 0;
		}
		H.balls.forEach((b, i) => C[i].copy(b.c).applyMatrix4(M[b.j]));
		// the flesh's own balls: a thin prop (a card) can be passed through without any skin being deep inside it, but not by these
		H.balls.forEach((b, i) => {
			C[i].applyMatrix4(W);
			const d = solid.dist(C[i].x, C[i].y, C[i].z) - b.r + FLESH;
			r[k++] = d < 0 ? d * 700 * hard : 0;
		});
		for (const [a, b] of H.pairs) {
			const d = C[a].distanceTo(C[b]) - H.balls[a].r - H.balls[b].r;
			r[k++] = d < 0 ? d * 500 : 0;
		}
		for (let i = 0; i < 3; i++) r[k++] = x[i] * 6;
		for (let i = 3; i < 6; i++) r[k++] = x[i] * 0.6;
		// neighbouring fingers bend alike (they share tendons): none sticks out of a fist
		for (let f = 0; f < 3; f++) for (let l = 0; l < 3; l++) r[k++] = together ? (x[6 + flex[f][l]] - x[6 + flex[f + 1][l]]) * 0.5 : 0;
		for (let i = 0; i < H.dofs; i++) r[k++] = (x[6 + i] - start.ang[i]) * loose[i];
	};
	let x = new Float64Array(N),
		r = new Float64Array(nr),
		r2 = new Float64Array(nr),
		lam = 1e-2;
	start.ang.forEach((a, i) => (x[6 + i] = a));
	const cost = r => r.reduce((s, v) => s + v * v, 0);
	eval_(x, r);
	let c = cost(r);
	const J = Array.from({ length: N }, () => new Float64Array(nr));
	for (let it = 0; it < iters; it++) {
		if (it % 4 === 0) {
			// skip the skin that is nowhere near the prop, looked at again every few steps
			far.fill(0);
			poseJoints(H, x.subarray(6), M);
			skinAll(H, M, wristOf(x), skin);
			for (let i = 0; i < far.length; i++) far[i] = solid.dist(skin[i * 3], skin[i * 3 + 1], skin[i * 3 + 2]) > 0.02 ? 1 : 0;
			eval_(x, r);
			c = cost(r);
		}
		for (let j = 0; j < N; j++) {
			const h = (j < 3 ? 2e-4 : 2e-3) * (x[j] + 2e-3 > hi[j] ? -1 : 1),
				o = x[j];
			x[j] += h;
			eval_(x, J[j]);
			x[j] = o;
			for (let i = 0; i < nr; i++) J[j][i] = (J[j][i] - r[i]) / h;
		}
		const A = J.map((a, i) => J.map((b, j) => (j <= i ? dot(a, b) : 0))),
			g = J.map(a => dot(a, r));
		for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) A[i][j] = A[j][i];
		let better = false;
		for (let t = 0; t < 6 && !better; t++) {
			const dx = cholesky(
					A.map((a, i) => a.map((v, j) => (i === j ? v * (1 + lam) + 1e-9 : v))),
					g
				),
				y = x.map((v, i) => Math.min(hi[i], Math.max(lo[i], v - dx[i])));
			eval_(y, r2);
			const c2 = cost(r2);
			if (c2 < c) {
				better = true;
				lam = Math.max(1e-6, lam / 4);
				const gain = (c - c2) / c;
				x = y;
				[r, r2] = [r2, r];
				c = c2;
				if (gain < 1e-4) it = iters;
			} else lam *= 5;
		}
		if (!better) break;
	}
	poseJoints(H, x.subarray(6), M);
	return { wrist: wristOf(x).clone(), ang: Float64Array.from(x.subarray(6)), cost: c, split, moved: Math.hypot(x[0], x[1], x[2]) };
}
// the side a piece of flesh belongs to: fingers 1, thumb -1, palm 0
export const sideOf = (H, i) => {
	const f = H.joints[H.V[i < H.V.length ? i : H.between[i - H.V.length][0]].j].finger;
	return f ? (f.thumb ? -1 : 1) : 0;
};
// how far p is on its own side of a thin prop: negative = inside it or past it, however far
export function sideDist(solid, { n, mid }, s, p) {
	const h = (p.x - mid.x) * n.x + (p.y - mid.y) * n.y + (p.z - mid.z) * n.z,
		half = -solid.dist(p.x - n.x * h, p.y - n.y * h, p.z - n.z * h);
	return half > 0 ? s * h - half : 1;
}
const _A = new Matrix4(),
	_B = new Matrix4(),
	_q = new Quaternion();
const dot = (a, b) => {
	let s = 0;
	for (let i = 0; i < a.length; i++) s += a[i] * b[i];
	return s;
};
function cholesky(A, b) {
	const n = b.length;
	for (let j = 0; j < n; j++) {
		for (let k = 0; k < j; k++) A[j][j] -= A[j][k] ** 2;
		A[j][j] = Math.sqrt(Math.max(A[j][j], 1e-12));
		for (let i = j + 1; i < n; i++) {
			for (let k = 0; k < j; k++) A[i][j] -= A[i][k] * A[j][k];
			A[i][j] /= A[j][j];
		}
	}
	const x = Float64Array.from(b);
	for (let i = 0; i < n; i++) {
		for (let k = 0; k < i; k++) x[i] -= A[i][k] * x[k];
		x[i] /= A[i][i];
	}
	for (let i = n; i--;) {
		for (let k = i + 1; k < n; k++) x[i] -= A[k][i] * x[k];
		x[i] /= A[i][i];
	}
	return x;
}
