import * as THREE from 'three';
import { rng } from './util.js';

export const cvs = (w, h) => {
	const c = document.createElement('canvas');
	c.width = w;
	c.height = h;
	return [c, c.getContext('2d')];
};
export const tex = (c, srgb = true, rep) => {
	const t = new THREE.CanvasTexture(c);
	if (srgb) t.colorSpace = THREE.SRGBColorSpace;
	t.wrapS = t.wrapT = THREE.RepeatWrapping;
	if (rep) t.repeat.set(...rep);
	t.anisotropy = 4;
	return t;
};
export const hdr = (hex, k) => new THREE.Color(hex).multiplyScalar(k);
export const shade = (hex, k) => '#' + new THREE.Color(hex).multiplyScalar(k).getHexString();
export function gradTex(stops) {
	const [c, g] = cvs(4, 512),
		gr = g.createLinearGradient(0, 0, 0, 512);
	stops.forEach(([p, col]) => gr.addColorStop(p, col));
	g.fillStyle = gr;
	g.fillRect(0, 0, 4, 512);
	const t = new THREE.CanvasTexture(c);
	t.colorSpace = THREE.SRGBColorSpace;
	return t;
}
export function noiseCanvas(size, seed, scale) {
	const [c, g] = cvs(size, size),
		img = g.createImageData(size, size),
		R = rng(seed),
		N = 64,
		grid = Array.from({ length: N * N }, R);
	const v = (x, y) => grid[(((y % N) + N) % N) * N + (((x % N) + N) % N)],
		sm = t => t * t * (3 - 2 * t);
	const n = (x, y) => {
		const xi = Math.floor(x),
			yi = Math.floor(y),
			xf = sm(x - xi),
			yf = sm(y - yi);
		return (v(xi, yi) * (1 - xf) + v(xi + 1, yi) * xf) * (1 - yf) + (v(xi, yi + 1) * (1 - xf) + v(xi + 1, yi + 1) * xf) * yf;
	};
	for (let y = 0; y < size; y++)
		for (let x = 0; x < size; x++) {
			let s = 0,
				a = 0.5,
				f = scale / size;
			for (let o = 0; o < 4; o++) {
				s += a * n(x * f * (1 << o), y * f * (1 << o));
				a *= 0.5;
			}
			const i = (y * size + x) * 4;
			img.data[i] = img.data[i + 1] = img.data[i + 2] = s * 255;
			img.data[i + 3] = 255;
		}
	g.putImageData(img, 0, 0);
	return c;
}
