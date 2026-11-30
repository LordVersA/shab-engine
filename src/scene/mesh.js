import * as THREE from 'three';
import { v2 } from '../core/util.js';

export function M(geo, mat, p, parent, o = {}) {
	const m = new THREE.Mesh(geo, mat);
	if (p) m.position.set(...p);
	if (o.r) m.rotation.set(...o.r);
	if (o.s !== undefined) typeof o.s === 'number' ? m.scale.setScalar(o.s) : m.scale.set(...o.s);
	m.castShadow = o.cast ?? true;
	m.receiveShadow = true;
	parent.add(m);
	return m;
}
export function shadowize(l, half, size = 2048) {
	l.castShadow = true;
	l.shadow.mapSize.set(size, size);
	Object.assign(l.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 1, far: 220 });
	l.shadow.bias = -0.0005;
	l.shadow.normalBias = 0.03;
}
export function folds(geo, amt, freq, ymax) {
	const p = geo.attributes.position;
	for (let i = 0; i < p.count; i++) {
		const x = p.getX(i),
			y = p.getY(i),
			z = p.getZ(i),
			r = Math.hypot(x, z);
		if (r < 1e-4) continue;
		const a = Math.atan2(x, z),
			r2 = r + amt * Math.sin(a * freq + y * 1.3) * (1 - 0.7 * Math.min(y / ymax, 1));
		p.setXYZ(i, Math.sin(a) * r2, y, Math.cos(a) * r2);
	}
	geo.computeVertexNormals();
	return geo;
}
export function archPts(p, x, w, h, y = 0) {
	p.moveTo(x - w / 2, y);
	p.lineTo(x - w / 2, y + h);
	p.quadraticCurveTo(x - w / 2, y + h + w * 0.42, x, y + h + w * 0.7);
	p.quadraticCurveTo(x + w / 2, y + h + w * 0.42, x + w / 2, y + h);
	p.lineTo(x + w / 2, y);
	p.closePath();
}
export const archShape = (w, h) => {
	const s = new THREE.Shape();
	archPts(s, 0, w, h);
	return s;
};
export function archWall(len, h, holes, depth, mat) {
	const s = new THREE.Shape();
	s.moveTo(-len / 2, 0);
	s.lineTo(len / 2, 0);
	s.lineTo(len / 2, h);
	s.lineTo(-len / 2, h);
	s.closePath();
	holes.forEach(o => {
		const p = new THREE.Path();
		archPts(p, o.x, o.w, o.h, o.y ?? 0.02);
		s.holes.push(p);
	});
	const m = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 10 }), mat);
	m.castShadow = m.receiveShadow = true;
	return m;
}
export const ONION = [
	[1, 0],
	[1.07, 0.22],
	[1.12, 0.48],
	[1.06, 0.78],
	[0.88, 1.08],
	[0.6, 1.34],
	[0.3, 1.55],
	[0.08, 1.74],
	[0, 1.84]
].map(v2);
