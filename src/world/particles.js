import * as THREE from 'three';
import { hdr } from '../core/canvas.js';
import { W, rng } from '../core/util.js';

export function particles(n, box, col, size, seed) {
	const a = new Float32Array(n * 3),
		r = rng(seed);
	for (let i = 0; i < n; i++)
		a.set([box[0] + r() * (box[3] - box[0]), box[1] + r() * (box[4] - box[1]), box[2] + r() * (box[5] - box[2])], i * 3);
	const g = new THREE.BufferGeometry();
	g.setAttribute('position', new THREE.BufferAttribute(a, 3));
	return new THREE.Points(
		g,
		new THREE.PointsMaterial({
			color: col,
			size,
			transparent: true,
			depthWrite: false,
			blending: THREE.AdditiveBlending,
			sizeAttenuation: true
		})
	);
}
export function stars(scene, n = 600) {
	const a = new Float32Array(n * 3),
		r = rng(5);
	for (let i = 0; i < n; i++) {
		const th = r() * Math.PI * 2,
			ph = r() * 1.2;
		a.set([Math.cos(th) * Math.sin(ph) * 150, Math.cos(ph) * 150, Math.sin(th) * Math.sin(ph) * 150], i * 3);
	}
	const g = new THREE.BufferGeometry();
	g.setAttribute('position', new THREE.BufferAttribute(a, 3));
	scene.add(
		new THREE.Points(g, new THREE.PointsMaterial({ color: hdr('#ffffff', 2.2), size: (1.5 * W) / 540, sizeAttenuation: false, fog: false }))
	);
}
// drifting motes (dust, ash, snow): fall < 0 falls, > 0 rises; positions are a pure function of t (frames render out of order)
export function motes(s, n, box, col, size, fall, seed, opacity = 0.6) {
	const m = particles(n, box, col, size, seed);
	m.material.blending = THREE.NormalBlending;
	m.material.opacity = opacity;
	s.add(m);
	const p = m.geometry.attributes.position,
		y0 = Float32Array.from({ length: p.count }, (_, i) => p.getY(i)),
		x0 = Float32Array.from({ length: p.count }, (_, i) => p.getX(i)),
		hgt = box[4] - box[1];
	return t => {
		for (let i = 0; i < p.count; i++) {
			p.setY(i, box[1] + ((((y0[i] - box[1] + fall * t) % hgt) + hgt) % hgt));
			p.setX(i, x0[i] + Math.sin(t * 0.7 + i) * 0.15);
		}
		p.needsUpdate = true;
	};
}
