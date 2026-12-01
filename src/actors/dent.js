// A cushion gives way under whoever sits on it: the mesh itself goes down, as deep as the skin reaches in, and comes back. Needs a mesh with enough points in it.
import { Vector3 } from 'three';
const WIDE = 0.07;
// points: the skin when the person sits; seat: what findSeat found. Returns w -> void (how much of it there is now)
export function dent(obj, points, seat) {
	const deep = points.map(p => ({ p, d: seat.top.height(p, seat.y + 0.1) - p.y })).filter(x => x.d > 0.002 && x.d < 0.3),
		parts = [],
		v = new Vector3();
	obj.traverse(m => {
		if (!m.isMesh || m.isSkinnedMesh || m.isInstancedMesh) return;
		const D = (m.userData.dents ||= {
			list: [],
			base: (m.geometry = m.geometry.clone()).attributes.position.array.slice(),
			normal: m.geometry.attributes.normal.array.slice()
		});
		m.updateWorldMatrix(true, false);
		const I = m.matrixWorld.clone().invert(),
			P = m.geometry.attributes.position,
			d = new Float32Array(P.array.length);
		let any = false;
		for (let i = 0; i < P.count; i++) {
			v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld);
			// what is deeper inside gives way less, the frame under it not at all
			const k = Math.min(1, Math.max(0, 1 - (seat.y - 0.03 - v.y) / 0.12));
			if (v.y > seat.y + 0.08 || !k) continue;
			let most = 0;
			for (const { p, d: h } of deep) {
				const r = (v.x - p.x) ** 2 + (v.z - p.z) ** 2;
				if (r < 0.06) most = Math.max(most, h * Math.exp(-r / WIDE ** 2));
			}
			if (most < 0.001) continue;
			any = true;
			const a = v.clone().setY(v.y - most * k - (most > 0.01 ? 0.004 : 0)).applyMatrix4(I); // prettier-ignore
			a.sub(v.applyMatrix4(I)).toArray(d, i * 3);
		}
		if (any) parts.push({ m, D, me: D.list.push({ d, w: 0 }) - 1 });
	});
	let was = 0;
	return w => {
		if (w === was) return;
		was = w;
		for (const { m, D, me } of parts) {
			D.list[me].w = w;
			const P = m.geometry.attributes.position;
			P.array.set(D.base);
			for (const { d, w: k } of D.list) if (k) for (let i = 0; i < d.length; i++) P.array[i] += k * d[i];
			P.needsUpdate = true;
			if (m.geometry.attributes.normal.array.length === D.normal.length) {
				if (D.list.some(x => x.w)) normals(m.geometry, D);
				else m.geometry.attributes.normal.array.set(D.normal);
				m.geometry.attributes.normal.needsUpdate = true;
			}
		}
	};
}
// turned as the dented faces turned against the flat ones, so smooth and hard edges both stay what they were
function normals(g, D) {
	const P = g.attributes.position.array,
		N = g.attributes.normal.array,
		ix = g.index?.array,
		n = ix ? ix.length : P.length / 3,
		A = new Float32Array(N.length),
		B = new Float32Array(N.length),
		face = (p, t, out) => {
			const [a, b, c] = [0, 1, 2].map(e => (ix ? ix[t + e] : t + e) * 3),
				[ux, uy, uz] = [0, 1, 2].map(k => p[b + k] - p[a + k]),
				[vx, vy, vz] = [0, 1, 2].map(k => p[c + k] - p[a + k]),
				f = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
			for (const o of [a, b, c]) for (let k = 0; k < 3; k++) out[o + k] += f[k];
		};
	for (let t = 0; t < n; t += 3) {
		face(D.base, t, A);
		face(P, t, B);
	}
	for (let i = 0; i < N.length; i += 3) {
		const l = x => Math.hypot(x[i], x[i + 1], x[i + 2]) || 1,
			[a, b] = [l(A), l(B)],
			v = [0, 1, 2].map(k => D.normal[i + k] + B[i + k] / b - A[i + k] / a),
			s = Math.hypot(...v) || 1;
		for (let k = 0; k < 3; k++) N[i + k] = v[k] / s;
	}
}
