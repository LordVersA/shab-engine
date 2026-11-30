import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { cvs, noiseCanvas } from '../core/canvas.js';
import { v2 } from '../core/util.js';
import { archShape } from './mesh.js';

export const BOX = new THREE.BoxGeometry(1, 1, 1),
	PLANE = new THREE.PlaneGeometry(1, 1),
	DOME = new THREE.SphereGeometry(1, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2);
export const JAR = new THREE.LatheGeometry(
	[
		[0, 0],
		[0.12, 0.02],
		[0.2, 0.16],
		[0.17, 0.34],
		[0.09, 0.42],
		[0.11, 0.46]
	].map(v2),
	12
);
export const SACK = new THREE.SphereGeometry(0.3, 12, 8),
	CRATE = new RoundedBoxGeometry(0.6, 0.5, 0.6, 1, 0.04),
	CYL = new THREE.CylinderGeometry(1, 1, 1, 14);
export const ARCHG = {};
export const archG = (w, h) => (ARCHG[w + '_' + h] ||= new THREE.ShapeGeometry(archShape(w, h), 6));
export const TENTC = (() => {
	const [c, g] = cvs(128, 128);
	g.fillStyle = '#2e2620';
	g.fillRect(0, 0, 128, 128);
	for (let x = 0; x < 128; x += 32) {
		g.fillStyle = '#4a3c30';
		g.fillRect(x, 0, 10, 128);
		g.fillStyle = '#7a3a2a';
		g.fillRect(x + 14, 0, 3, 128);
	}
	return c;
})();
export const SAND = (() => {
	const c = noiseCanvas(256, 23, 12),
		g = c.getContext('2d');
	g.fillStyle = 'rgba(255,255,255,.55)';
	g.fillRect(0, 0, 256, 256);
	return c;
})();
