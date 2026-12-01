import { Vector3 } from 'three';
import { poseJoints, skinPoint } from './hand.js';

// Independent check of a hold: exact distances (not the solver's grid) on a
// fine grid over every triangle of the hand. Millimetres. gap[f] = how far finger f (0-3, 4 = thumb) is from touching.
export function checkHold(H, solid, g) {
	const M = poseJoints(H, g.ang),
		P = H.V.map(v => skinPoint(v, M, new Vector3()).applyMatrix4(g.wrist)),
		q = new Vector3(),
		gap = H.fingers.map(() => Infinity),
		fingerOf = H.joints.map(J => (J.finger ? H.fingers.indexOf(J.finger) : -1));
	let deep = 0,
		palm = Infinity,
		where = -1;
	const test = (x, i) => {
		const d = solid.exact(x),
			f = fingerOf[H.V[i].j];
		if (-d > deep) {
			deep = -d;
			where = f;
		}
		if (f < 0) palm = Math.min(palm, d);
		else gap[f] = Math.min(gap[f], d);
	};
	P.forEach(test);
	// a 6-step grid on every triangle: much finer than what the solver looks at
	for (const [a, b, c] of H.faces)
		for (let i = 0; i <= 6; i++)
			for (let j = 0; i + j <= 6; j++) {
				const u = i / 6,
					v = j / 6;
				test(
					q
						.set(0, 0, 0)
						.addScaledVector(P[a], u)
						.addScaledVector(P[b], v)
						.addScaledVector(P[c], 1 - u - v),
					u >= v && u >= 1 - u - v ? a : v >= 1 - u - v ? b : c
				);
			}
	let self = 0;
	const C = H.balls.map(b => b.c.clone().applyMatrix4(M[b.j]));
	for (const [a, b] of H.pairs) self = Math.max(self, H.balls[a].r + H.balls[b].r - C[a].distanceTo(C[b]));
	// crossing: a finger's bone line may never go through the prop's surface
	let crossing = 0;
	for (const f of H.fingers) {
		// up to the middle of the last segment: its end is skin, which may press in
		const L = f.pts.map((x, i) =>
			(i === 3 ? x.clone().lerp(f.pts[2], 0.4) : x.clone()).applyMatrix4(M[f.joints[Math.min(i, 2)]]).applyMatrix4(g.wrist)
		);
		for (let i = f.thumb ? 1 : 0; i < 3; i++)
			for (let t = 0; t < solid.n; t++) {
				const [a, b, c] = [0, 3, 6].map(o => new Vector3().fromArray(solid.tris, t * 9 + o)),
					e = L[i + 1].clone().sub(L[i]),
					n = b.sub(a).cross(c.clone().sub(a)),
					k = n.dot(e);
				if (Math.abs(k) < 1e-15) continue;
				const u = a.clone().sub(L[i]).dot(n) / k;
				if (u < 0 || u > 1) continue;
				const h = L[i].clone().addScaledVector(e, u);
				if (solid.closest(h, q) < 1e-6) {
					const B = new Vector3().fromArray(solid.tris, t * 9 + 3),
						inTri = [
							[a, B],
							[B, c],
							[c, a]
						].every(([x, y]) => y.clone().sub(x).cross(h.clone().sub(x)).dot(n) >= -1e-15);
					if (inTri) crossing++;
				}
			}
	}
	// through: flesh on both sides of a thin prop, which no depth can show
	let through = 0;
	H.balls.forEach((b, i) => {
		C[i].applyMatrix4(g.wrist);
		through = Math.max(through, b.r - solid.exact(C[i]));
	});
	const over = Math.max(0, ...H.limits.map(([a, b], i) => Math.max(a - g.ang[i], g.ang[i] - b)));
	return {
		deep: deep * 1e3,
		where,
		gap: gap.map(x => Math.max(0, x) * 1e3),
		palm: Math.max(0, palm) * 1e3,
		self: self * 1e3,
		through: through * 1e3,
		crossing,
		over
	};
}
