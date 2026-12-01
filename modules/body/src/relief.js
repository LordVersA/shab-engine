import { Triangle, Vector3 } from 'three';

// A surface seen from one side, like a map: for every spot across `n`, how far up along n it reaches. One-sided on purpose: chairs, beds and scans are
// sheets and open shells with no inside, so a signed distance means nothing there, but "above the seat" always does.
const CELL = 0.02,
	hits = [];
export class Relief {
	// tris: 9 numbers per triangle, world metres; n: the way the surface faces
	constructor(tris, n) {
		this.n = n.clone().normalize();
		this.u = new Vector3(Math.abs(this.n.y) < 0.9 ? 0 : 1, Math.abs(this.n.y) < 0.9 ? 1 : 0, 0).cross(this.n).normalize();
		this.v = this.n.clone().cross(this.u);
		const N = tris.length / 3,
			{ u, v } = this,
			w = this.n,
			P = (this.P = new Float64Array(N * 3));
		for (let i = 0; i < N; i++) {
			const [x, y, z] = [tris[i * 3], tris[i * 3 + 1], tris[i * 3 + 2]];
			P[i * 3] = x * u.x + y * u.y + z * u.z;
			P[i * 3 + 1] = x * v.x + y * v.y + z * v.z;
			P[i * 3 + 2] = x * w.x + y * w.y + z * w.z;
		}
		this.cells = new Map();
		for (let t = 0; t < N / 3; t++) {
			const [x, y] = [0, 1].map(k => [0, 3, 6].map(o => P[t * 9 + o + k])),
				r = a => [Math.floor(Math.min(...a) / CELL), Math.floor(Math.max(...a) / CELL)],
				[x0, x1] = r(x),
				[y0, y1] = r(y);
			for (let i = x0; i <= x1; i++)
				for (let j = y0; j <= y1; j++) {
					const k = i * 65536 + j;
					this.cells.get(k)?.push(t) ?? this.cells.set(k, [t]);
				}
		}
	}
	// every height of the surface at p's spot
	heights(p, out = []) {
		const { u, v, P } = this,
			x = p.x * u.x + p.y * u.y + p.z * u.z,
			y = p.x * v.x + p.y * v.y + p.z * v.z,
			L = this.cells.get(Math.floor(x / CELL) * 65536 + Math.floor(y / CELL));
		if (!L) return out;
		for (let i = 0; i < L.length; i++) {
			const o = L[i] * 9,
				ax = P[o + 3] - P[o],
				ay = P[o + 4] - P[o + 1],
				bx = P[o + 6] - P[o],
				by = P[o + 7] - P[o + 1],
				d = ax * by - ay * bx;
			if (Math.abs(d) < 1e-12) continue; // edge-on
			const qx = x - P[o],
				qy = y - P[o + 1],
				s = (qx * by - qy * bx) / d,
				r = (ax * qy - ay * qx) / d;
			if (s < -1e-6 || r < -1e-6 || s + r > 1 + 1e-6) continue;
			out.push(P[o + 2] + s * (P[o + 5] - P[o + 2]) + r * (P[o + 8] - P[o + 2]));
		}
		return out;
	}
	// the highest of them at or under `ceil`; -Infinity where there is nothing
	height(p, ceil = Infinity) {
		let best = -Infinity;
		hits.length = 0;
		for (const h of this.heights(p, hits)) if (h <= ceil && h > best) best = h;
		return best;
	}
	// how far p is above the surface (negative = in it); Infinity where there is nothing
	gap(p, ceil) {
		return p.dot(this.n) - this.height(p, ceil);
	}
	low(points, ceil) {
		return points.reduce((m, p) => Math.min(m, this.gap(p, ceil)), Infinity);
	}
}
// the nearest distance from any of the points to any triangle: no map, no direction. For checking what the maps were used for
export function nearest(points, tris) {
	const T = new Triangle(),
		c = new Vector3();
	let best = Infinity;
	for (let t = 0; t < tris.length; t += 9) {
		T.a.fromArray(tris, t);
		T.b.fromArray(tris, t + 3);
		T.c.fromArray(tris, t + 6);
		for (const p of points) best = Math.min(best, T.closestPointToPoint(p, c).distanceToSquared(p));
	}
	return Math.sqrt(best);
}
// how deep the deepest of the points is inside. By the solid angle, so a hand that is open at the wrist has an inside too
export function depth(points, tris) {
	const [a, b, c] = [0, 1, 2].map(() => new Vector3());
	let deep = 0;
	for (const p of points) {
		let w = 0;
		for (let t = 0; t < tris.length; t += 9) {
			a.fromArray(tris, t).sub(p);
			b.fromArray(tris, t + 3).sub(p);
			c.fromArray(tris, t + 6).sub(p);
			const [x, y, z] = [a.length(), b.length(), c.length()];
			w += 2 * Math.atan2(a.x * (b.y * c.z - b.z * c.y) + a.y * (b.z * c.x - b.x * c.z) + a.z * (b.x * c.y - b.y * c.x), x * y * z + a.dot(b) * z + b.dot(c) * x + c.dot(a) * y); // prettier-ignore
		}
		if (w > 2 * Math.PI) deep = Math.max(deep, nearest([p], tris));
	}
	return deep;
}
// every triangle of a prop, world metres (people in it are left out: they have skinTris)
export function propTris(obj) {
	obj.updateWorldMatrix(true, true);
	const out = [],
		p = new Vector3();
	obj.traverse(m => {
		if (!m.isMesh || m.isSkinnedMesh || m.isInstancedMesh || !m.visible) return;
		const P = m.geometry.attributes.position,
			I = m.geometry.index;
		for (let i = 0, n = I ? I.count : P.count; i < n; i++)
			out.push(...p.fromBufferAttribute(P, I ? I.getX(i) : i).applyMatrix4(m.matrixWorld));
	});
	return Float64Array.from(out);
}
// the amount x in [a, b] at which f (rising) reaches 0
export function level(f, a, b, n = 18) {
	if (f(a) > 0) return a;
	if (f(b) < 0) return b;
	for (let i = 0; i < n; i++) {
		const m = (a + b) / 2;
		if (f(m) > 0) b = m;
		else a = m;
	}
	return (a + b) / 2;
}
