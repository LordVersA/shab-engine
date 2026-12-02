// Fast ray casts for the checks: a tree of boxes over the triangles of a geometry, built once per geometry.
import * as THREE from 'three';

const TREES = new WeakMap(),
	LEAF = 6,
	inv = new THREE.Matrix4(),
	im = new THREE.Matrix4(),
	o = new THREE.Vector3(),
	d = new THREE.Vector3();
function build(g) {
	const P = g.attributes.position,
		I = g.index,
		n = Math.floor((I ? I.count : P.count) / 3),
		T = new Float32Array(n * 9),
		C = new Float32Array(n * 3);
	for (let t = 0; t < n; t++)
		for (let c = 0; c < 3; c++) {
			const v = I ? I.getX(t * 3 + c) : t * 3 + c;
			for (let a = 0; a < 3; a++) C[t * 3 + a] += (T[t * 9 + c * 3 + a] = P.getComponent(v, a)) / 3;
		}
	const order = Uint32Array.from({ length: n }, (_, i) => i),
		box = [],
		kids = []; // node i: box[i * 6 ...], kids[i * 2] = first child or -(start + 1), kids[i * 2 + 1] = second child or count
	const node = (s, e) => {
		const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity],
			k = kids.length / 2;
		for (let i = s; i < e; i++)
			for (let x = 0; x < 9; x++) {
				const v = T[order[i] * 9 + x],
					a = x % 3;
				if (v < b[a]) b[a] = v;
				if (v > b[a + 3]) b[a + 3] = v;
			}
		box.push(...b);
		kids.push(-(s + 1), e - s);
		if (e - s > LEAF) {
			const w = [b[3] - b[0], b[4] - b[1], b[5] - b[2]],
				a = w.indexOf(Math.max(...w)),
				m = (s + e) >> 1;
			order.subarray(s, e).sort((x, y) => C[x * 3 + a] - C[y * 3 + a]);
			kids[k * 2] = node(s, m);
			kids[k * 2 + 1] = node(m, e);
		}
		return k;
	};
	if (n) node(0, n);
	return { T, order, box: Float32Array.from(box), kids: Int32Array.from(kids), n };
}
// nearest triangle along o + t d, t < best; side: 1 front faces, -1 back faces, 0 both. Sets hit.t and hit.tri.
const hit = { t: 0, tri: -1, back: false },
	stack = new Int32Array(128);
function cast(g, best, side) {
	let B = TREES.get(g);
	if (!B) TREES.set(g, (B = build(g)));
	hit.t = best;
	hit.tri = -1;
	if (!B.n) return;
	const { T, order, box, kids } = B,
		ix = 1 / d.x,
		iy = 1 / d.y,
		iz = 1 / d.z;
	let sp = 0;
	stack[sp++] = 0;
	while (sp) {
		const k = stack[--sp],
			b = k * 6;
		let a = (box[b] - o.x) * ix,
			z = (box[b + 3] - o.x) * ix,
			lo = Math.min(a, z),
			hi = Math.max(a, z);
		a = (box[b + 1] - o.y) * iy;
		z = (box[b + 4] - o.y) * iy;
		lo = Math.max(lo, Math.min(a, z));
		hi = Math.min(hi, Math.max(a, z));
		a = (box[b + 2] - o.z) * iz;
		z = (box[b + 5] - o.z) * iz;
		lo = Math.max(lo, Math.min(a, z));
		hi = Math.min(hi, Math.max(a, z));
		if (hi < 0 || lo > hi + 1e-7 || lo > hit.t) continue;
		if (kids[k * 2] >= 0) {
			stack[sp++] = kids[k * 2];
			stack[sp++] = kids[k * 2 + 1];
			continue;
		}
		const s = -kids[k * 2] - 1;
		for (let i = s; i < s + kids[k * 2 + 1]; i++) {
			const j = order[i] * 9,
				e1x = T[j + 3] - T[j],
				e1y = T[j + 4] - T[j + 1],
				e1z = T[j + 5] - T[j + 2],
				e2x = T[j + 6] - T[j],
				e2y = T[j + 7] - T[j + 1],
				e2z = T[j + 8] - T[j + 2],
				px = d.y * e2z - d.z * e2y,
				py = d.z * e2x - d.x * e2z,
				pz = d.x * e2y - d.y * e2x,
				det = e1x * px + e1y * py + e1z * pz;
			if (!det || det * side < 0) continue;
			const tx = o.x - T[j],
				ty = o.y - T[j + 1],
				tz = o.z - T[j + 2],
				u = (tx * px + ty * py + tz * pz) / det;
			if (u < 0 || u > 1) continue;
			const qx = ty * e1z - tz * e1y,
				qy = tz * e1x - tx * e1z,
				qz = tx * e1y - ty * e1x,
				v = (d.x * qx + d.y * qy + d.z * qz) / det;
			if (v < 0 || u + v > 1) continue;
			const t = (e2x * qx + e2y * qy + e2z * qz) / det;
			if (t > 0 && t < hit.t) {
				hit.t = t;
				hit.tri = order[i];
				hit.back = det < 0;
			}
		}
	}
}
// first mesh along the ray: { distance, point, object, back } or null. both = ignore the material's side
export function rayFirst(from, dir, far, meshes, both) {
	let r = null,
		best = far;
	for (const m of meshes) {
		const s = [].concat(m.material)[0].side,
			side = both || s === THREE.DoubleSide ? 0 : s === THREE.BackSide ? -1 : 1;
		for (let i = 0; i < (m.isInstancedMesh ? m.count : 1); i++) {
			if (m.isInstancedMesh) {
				m.getMatrixAt(i, im);
				im.premultiply(m.matrixWorld);
			} else im.copy(m.matrixWorld);
			inv.copy(im).invert();
			o.copy(from).applyMatrix4(inv);
			const E = inv.elements;
			d.set(
				E[0] * dir.x + E[4] * dir.y + E[8] * dir.z,
				E[1] * dir.x + E[5] * dir.y + E[9] * dir.z,
				E[2] * dir.x + E[6] * dir.y + E[10] * dir.z
			);
			const flip = im.determinant() < 0 ? -1 : 1; // mirrored
			cast(m.geometry, best, side * flip);
			if (hit.tri >= 0) {
				best = hit.t;
				r = { object: m, back: hit.back !== flip < 0, tri: hit.tri, inst: i };
			}
		}
	}
	return r && { ...r, distance: best, point: from.clone().addScaledVector(dir, best) };
}
// the world normal of a hit's triangle (rayFirst result)
const na = new THREE.Vector3(),
	nb = new THREE.Vector3(),
	nc = new THREE.Vector3(),
	nm = new THREE.Matrix3();
export function hitNormal(h) {
	const g = h.object.geometry,
		P = g.attributes.position,
		I = g.index,
		v = k => (I ? I.getX(h.tri * 3 + k) : h.tri * 3 + k);
	na.fromBufferAttribute(P, v(0));
	nb.fromBufferAttribute(P, v(1));
	nc.fromBufferAttribute(P, v(2));
	const n = nc.sub(nb).cross(na.sub(nb)).normalize();
	if (h.object.isInstancedMesh) {
		h.object.getMatrixAt(h.inst, im);
		im.premultiply(h.object.matrixWorld);
	} else im.copy(h.object.matrixWorld);
	return n.applyMatrix3(nm.getNormalMatrix(im)).normalize().clone();
}
