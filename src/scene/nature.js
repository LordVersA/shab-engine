import * as THREE from 'three';
import { v3 } from '../core/util.js';
import { MAT } from './materials.js';
import { M } from './mesh.js';

export const FROND = (() => {
	const L = 2.6,
		g = new THREE.PlaneGeometry(0.62, L, 2, 10);
	g.translate(0, L / 2, 0);
	const p = g.attributes.position;
	for (let i = 0; i < p.count; i++) {
		const y = p.getY(i),
			t = y / L,
			x = p.getX(i) * (1 - t * 0.8);
		p.setX(i, x);
		p.setZ(i, -0.55 * t + 1.5 * t * t + Math.abs(x) * 0.35);
	}
	g.rotateX(Math.PI / 2);
	g.computeVertexNormals();
	return g;
})();
export function palm(parent, R, x, y, z, h = 4.2 + R() * 2.2) {
	const g = new THREE.Group();
	g.position.set(x, y, z);
	parent.add(g);
	const top = v3((R() - 0.5) * 1.4, h, (R() - 0.5) * 1.4);
	M(
		new THREE.TubeGeometry(new THREE.CatmullRomCurve3([v3(0, 0, 0), v3(top.x * 0.2, h * 0.5, top.z * 0.2), top]), 12, 0.16, 8),
		MAT.bark,
		null,
		g
	);
	for (let i = 0; i < 12; i++) {
		const f = M(FROND, MAT.frond, top.toArray(), g);
		f.rotation.set((R() - 0.5) * 0.5 - 0.15, (i / 12) * Math.PI * 2 + R() * 0.3, 0, 'YXZ');
		f.scale.setScalar(0.8 + R() * 0.4);
	}
	for (let i = 0; i < 5; i++)
		M(new THREE.SphereGeometry(0.13, 8, 6), MAT.date, [top.x + (R() - 0.5) * 0.45, h - 0.25, top.z + (R() - 0.5) * 0.45], g);
	return g;
}
export function tree(parent, R, x, y, z, s = 1) {
	const g = new THREE.Group();
	g.position.set(x, y, z);
	g.scale.setScalar(s);
	parent.add(g);
	M(new THREE.CylinderGeometry(0.11, 0.2, 1.8, 8), MAT.bark, [0, 0.9, 0], g);
	for (let k = 0; k < 7; k++)
		M(
			new THREE.IcosahedronGeometry(0.55 + R() * 0.45, 1),
			R() < 0.5 ? MAT.leaf : MAT.leaf2,
			[(R() - 0.5) * 1.4, 2 + R() * 1.1, (R() - 0.5) * 1.4],
			g
		);
	return g;
}
export function scatter(parent, geo, mat, n, R, fn, cast = true) {
	const im = new THREE.InstancedMesh(geo, mat, n),
		o = new THREE.Object3D();
	let k = 0;
	for (let i = 0; i < n * 4 && k < n; i++) {
		const r = fn(R);
		if (!r) continue;
		o.position.set(...r.p);
		o.rotation.set(R() * 0.4, R() * 6.3, R() * 0.4);
		o.scale.set(...(r.s || [1, 1, 1]));
		o.updateMatrix();
		im.setMatrixAt(k++, o.matrix);
	}
	im.count = k;
	im.castShadow = cast;
	im.receiveShadow = true;
	parent.add(im);
	return im;
}
