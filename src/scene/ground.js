import * as THREE from 'three';
import { ptex } from '../assets/library.js';
import { std } from './materials.js';
import { M } from './mesh.js';

// ground that stays flat where the action is and rolls into hills outside it
export function terrain(s, id, col, rep = 60, amp = 4, flat = 16) {
	const g = new THREE.PlaneGeometry(260, 260, 180, 180),
		p = g.attributes.position;
	const H = (x, y) =>
		THREE.MathUtils.smoothstep(Math.hypot(x, y), flat, flat * 2.6) *
		amp *
		(Math.sin(x * 0.09) * Math.cos(y * 0.07) + 0.5 * Math.sin(x * 0.23 + y * 0.17) + 0.25 * Math.sin(x * 0.61 - y * 0.47) + 0.6);
	for (let i = 0; i < p.count; i++) p.setZ(i, H(p.getX(i), p.getY(i)));
	g.computeVertexNormals();
	const m = M(g, std({ ...ptex(id, [rep, rep]), color: col }), null, s, { r: [-Math.PI / 2, 0, 0], cast: false });
	m.userData.h = (x, z) => H(x, -z);
	return m; // ground height at world (x, z), for footIK
}
