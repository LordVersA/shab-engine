import * as THREE from 'three';
import { pick, v2 } from '../core/util.js';
import { MAT, cloth, std } from './materials.js';
import { M } from './mesh.js';
import { CRATE, JAR, SACK } from './shapes.js';

export const PG = {
	robe: new THREE.LatheGeometry(
		[
			[0.24, 0],
			[0.22, 0.3],
			[0.17, 0.62],
			[0.12, 0.8],
			[0.08, 0.86]
		].map(v2),
		14
	),
	head: new THREE.SphereGeometry(0.1, 12, 8),
	tur: new THREE.SphereGeometry(0.12, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2),
	basket: new THREE.CylinderGeometry(0.17, 0.12, 0.14, 10)
};
export const CM = new Map(),
	cm = c => {
		if (!CM.has(c)) CM.set(c, cloth(c));
		return CM.get(c);
	};
export const SKIN = std({ color: '#c99a78', roughness: 0.6 });
export const PCOL = ['#7a2a2a', '#2a4a7a', '#c98b2e', '#3f6a4a', '#5a3a5a', '#d8c8a0', '#3a3a44', '#8a5a3a', '#efe4cc', '#1f5a5a'];
export function person(R) {
	const g = new THREE.Group();
	M(PG.robe, cm(pick(PCOL, R)), null, g);
	M(PG.head, SKIN, [0, 0.96, 0], g);
	M(PG.tur, cm(pick(['#efe4cc', '#d8c8a0', '#1a1a1a', '#3a4a6a'], R)), [0, 1, 0], g, { s: [1, 0.9, 1] });
	if (R() < 0.2) M(PG.basket, std({ color: '#a8804a' }), [0, 1.16, 0], g);
	g.scale.setScalar(1.45 * (0.88 + R() * 0.16));
	return g;
}
export function cargo(B, R, x, z, n = 6) {
	for (let k = 0; k < n; k++) {
		const px = x + (R() - 0.5) * 1.6,
			pz = z + (R() - 0.5) * 1.6,
			t = R();
		if (t < 0.4) B.add(SACK, MAT.sackM, [px, 0.22, pz], [0, R() * 3, 0], [1, 0.75, 0.8]);
		else if (t < 0.75) B.add(CRATE, MAT.crateM, [px, 0.25, pz], [0, R() * 3, 0]);
		else B.add(JAR, MAT.clay, [px, 0, pz], [0, 0, 0], 1.3);
	}
}
