import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { v3 } from '../core/util.js';

// ---- shapes from meshes (in the object's own frame, times its world scale: Rapier shapes don't scale)
export function physPts(obj, M0, max = 4000) {
	const inv = M0.clone().invert(),
		pts = [],
		p = v3(0, 0, 0),
		M4 = new THREE.Matrix4();
	obj.updateMatrixWorld(true);
	obj.traverse(m => {
		if (!m.isMesh || m.isInstancedMesh || m.isSkinnedMesh) return;
		const a = m.geometry.attributes.position,
			st = Math.max(1, Math.ceil(a.count / max));
		M4.multiplyMatrices(inv, m.matrixWorld);
		for (let i = 0; i < a.count; i += st) {
			p.fromBufferAttribute(a, i).applyMatrix4(M4);
			pts.push(p.x, p.y, p.z);
		}
	});
	return pts;
}
export function physShape(obj, kind, M0) {
	// M0: the object's world matrix without scale -> collider in body space
	const pts = physPts(obj, M0),
		lo = [1e9, 1e9, 1e9],
		hi = [-1e9, -1e9, -1e9];
	for (let i = 0; i < pts.length; i++) {
		lo[i % 3] = Math.min(lo[i % 3], pts[i]);
		hi[i % 3] = Math.max(hi[i % 3], pts[i]);
	}
	const c = lo.map((x, i) => (x + hi[i]) / 2),
		h = lo.map((x, i) => Math.max(0.004, (hi[i] - x) / 2));
	if (kind === 'ball') return RAPIER.ColliderDesc.ball(Math.max(...h)).setTranslation(...c);
	if (kind === 'hull') {
		const d = RAPIER.ColliderDesc.convexHull(new Float32Array(pts));
		if (d) return d;
	}
	return RAPIER.ColliderDesc.cuboid(...h).setTranslation(...c);
}
export function physTri(objs) {
	// world-space triangle soup (static ground / walls)
	const V = [],
		I = [],
		p = v3(0, 0, 0);
	for (const obj of [].concat(objs)) {
		obj.updateMatrixWorld(true);
		obj.traverse(m => {
			if (!m.isMesh || m.isSkinnedMesh) return;
			const g = m.geometry,
				a = g.attributes.position,
				o = V.length / 3;
			for (let i = 0; i < a.count; i++) {
				p.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld);
				V.push(p.x, p.y, p.z);
			}
			if (g.index) for (let i = 0; i < g.index.count; i++) I.push(o + g.index.getX(i));
			else for (let i = 0; i < a.count; i++) I.push(o + i);
		});
	}
	return RAPIER.ColliderDesc.trimesh(new Float32Array(V), new Uint32Array(I));
}
export const unscaled = M => {
	const p = v3(0, 0, 0),
		q = new THREE.Quaternion();
	M.decompose(p, q, v3(0, 0, 0));
	return [p, q, new THREE.Matrix4().compose(p, q, v3(1, 1, 1))];
};
