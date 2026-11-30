import * as THREE from 'three';
import { pick } from '../core/util.js';
import { MAT, cloth } from './materials.js';
import { M } from './mesh.js';
import { BOX, DOME, JAR, PLANE, archG } from './shapes.js';

// ---------- props ----------
export function house(B, R, x, z, w, d, h, night) {
	const wall = R() < 0.5 ? MAT.adobe : MAT.adobe2,
		b = (p, s, m = wall) => B.add(BOX, m, p, [0, 0, 0], s);
	b([x, h / 2, z], [w, h, d]);
	const pt = 0.14,
		ph = 0.4;
	b([x, h + ph / 2, z + d / 2 - pt / 2], [w, ph, pt]);
	b([x, h + ph / 2, z - d / 2 + pt / 2], [w, ph, pt]);
	b([x + w / 2 - pt / 2, h + ph / 2, z], [pt, ph, d - 2 * pt]);
	b([x - w / 2 + pt / 2, h + ph / 2, z], [pt, ph, d - 2 * pt]);
	const r = R();
	if (r < 0.2) {
		const bx = x - w / 2 + 0.62,
			bz = z - d / 2 + 0.62,
			bh = h + 2.2 + R() * 1.8;
		b([bx, bh / 2, bz], [1.1, bh, 1.1]);
		b([bx, bh + 0.08, bz], [1.28, 0.16, 1.28]);
		for (let k = -1; k <= 1; k++) {
			b([bx + 0.56, bh - 0.8, bz + k * 0.3], [0.04, 1.1, 0.14], MAT.dark);
			b([bx + k * 0.3, bh - 0.8, bz + 0.56], [0.14, 1.1, 0.04], MAT.dark);
		}
	} else if (r < 0.36)
		B.add(DOME, MAT.plaster, [x, h, z], [0, 0, 0], [Math.min(w, d) * 0.32, Math.min(w, d) * 0.26, Math.min(w, d) * 0.32]);
	if (R() < 0.35) {
		const hx = x + w / 2 - 0.75,
			hz = z - d / 2 + 0.75;
		b([hx, h + 0.8, hz], [1.1, 1.6, 1.1]);
		B.add(archG(0.5, 0.7), MAT.door, [hx, h, hz + 0.56]);
	}
	if (R() < 0.45)
		for (let k = 0; k < 2 + R() * 3; k++)
			B.add(
				JAR,
				R() < 0.3 ? MAT.blueclay : MAT.clay,
				[x + (R() - 0.5) * (w - 0.9), h, z + (R() - 0.5) * (d - 0.9)],
				[0, 0, 0],
				1 + R() * 0.5
			);
	if (R() < 0.22)
		B.add(PLANE, pick(MAT.rugs, R), [x + (R() - 0.5) * (w - 1.3), h + ph - 0.55, z + d / 2 + 0.02], [0, 0, 0], [0.85, 1.15, 1]);
	if (R() < 0.6) B.add(archG(0.8, 1.3), MAT.door, [x + (R() - 0.5) * (w - 1.2), 0, z + d / 2 + 0.01]);
	else B.add(archG(0.8, 1.3), MAT.door, [x + w / 2 + 0.01, 0, z + (R() - 0.5) * (d - 1.2)], [0, Math.PI / 2, 0]);
	for (let k = 0; k < 1 + R() * 2.5; k++) {
		const wy = 1.4 + R() * Math.max(0.1, h - 2.3),
			m = night && R() < 0.5 ? MAT.glow : MAT.dark;
		if (R() < 0.5) B.add(archG(0.36, 0.42), m, [x + (R() - 0.5) * (w - 0.8), wy, z + d / 2 + 0.01]);
		else B.add(archG(0.36, 0.42), m, [x + w / 2 + 0.01, wy, z + (R() - 0.5) * (d - 0.8)], [0, Math.PI / 2, 0]);
	}
}
// grid city with streets every 5th row/column; skip(x,z) leaves room for set pieces
export function city(B, R, x0, x1, z0, z1, night, skip, step = 3.5) {
	const lamps = [];
	for (let i = 0, x = x0; x < x1; i++, x += step)
		for (let j = 0, z = z0; z < z1; j++, z += step) {
			if (i % 5 === 2 || j % 5 === 2) {
				if (night && i % 5 === 2 && j % 5 === 2) lamps.push([x + step / 2, z + step / 2]);
				continue;
			}
			const cx = x + step / 2 + (R() - 0.5) * 0.3,
				cz = z + step / 2 + (R() - 0.5) * 0.3;
			if (skip && skip(cx, cz)) continue;
			if (R() < 0.06) continue;
			house(B, R, cx, cz, step - 0.7 - R() * 0.5, step - 0.7 - R() * 0.5, 2.4 + R() * 3, night);
		}
	return lamps;
}
export function tent(parent, x, z, ry, sc = 1) {
	const g = new THREE.Group();
	g.position.set(x, 0, z);
	g.rotation.y = ry;
	g.scale.setScalar(sc);
	parent.add(g);
	const geo = new THREE.PlaneGeometry(4.4, 3.4, 22, 12);
	geo.rotateX(-Math.PI / 2);
	const p = geo.attributes.position;
	for (let i = 0; i < p.count; i++) {
		const X = p.getX(i),
			Z = p.getZ(i),
			ridge = 1 - Math.pow(Math.abs(Z) / 1.7, 1.4) * 0.8;
		p.setY(i, (1.9 - 0.22 * Math.abs(Math.sin((X / 4.4) * Math.PI * 2))) * ridge);
	}
	geo.computeVertexNormals();
	M(geo, MAT.tent, null, g);
	M(new THREE.PlaneGeometry(4.4, 0.5), MAT.tent, [0, 0.25, -1.7], g);
	for (const X of [-2.2, 0, 2.2]) M(new THREE.CylinderGeometry(0.04, 0.04, 1.9, 6), MAT.wood, [X, 0.95, 0], g);
	M(new THREE.PlaneGeometry(2.4, 1.6), MAT.rugs[1], [0, 0.02, -0.2], g, { r: [-Math.PI / 2, 0, 0], cast: false });
	for (const X of [-0.8, 0.8])
		M(new THREE.CapsuleGeometry(0.18, 0.5, 4, 8), cloth('#7a2a2a'), [X, 0.18, -1.1], g, { r: [0, 0, Math.PI / 2] });
	return g;
}
