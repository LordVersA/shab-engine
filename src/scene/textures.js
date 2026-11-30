import * as THREE from 'three';
import { cvs, noiseCanvas, shade } from '../core/canvas.js';
import { rng } from '../core/util.js';

// ================= textures =================
export const COBBLE = (() => {
	const [c, g] = cvs(512, 512),
		R = rng(4);
	g.fillStyle = '#2a2724';
	g.fillRect(0, 0, 512, 512);
	for (let row = 0; row < 16; row++) {
		let x = row % 2 ? -18 : 0;
		while (x < 512) {
			const w = 26 + R() * 22,
				v = 110 + R() * 60;
			g.fillStyle = `rgb(${v},${v * 0.96},${v * 0.9})`;
			g.beginPath();
			g.roundRect(x + 2, row * 32 + 2, w - 4, 28, 9);
			g.fill();
			x += w;
		}
	}
	return c;
})();
export const BRICK = (() => {
	const [c, g] = cvs(256, 256),
		R = rng(2);
	g.fillStyle = '#6a5442';
	g.fillRect(0, 0, 256, 256);
	for (let row = 0; row < 16; row++) {
		const off = row % 2 ? -16 : 0;
		for (let x = off; x < 256; x += 32) {
			const v = 0.8 + R() * 0.35;
			g.fillStyle = shade('#c49a72', v);
			g.fillRect(x + 1.5, row * 16 + 1.5, 29, 13);
		}
	}
	return c;
})();
export const PLASTER = (() => {
	const c = noiseCanvas(256, 7, 24),
		g = c.getContext('2d');
	g.fillStyle = 'rgba(255,255,255,.72)';
	g.fillRect(0, 0, 256, 256);
	return c;
})();
export const ADOBE = (() => {
	const c = noiseCanvas(256, 17, 18),
		g = c.getContext('2d'),
		R = rng(3);
	g.fillStyle = 'rgba(255,255,255,.6)';
	g.fillRect(0, 0, 256, 256);
	for (let i = 0; i < 700; i++) {
		g.fillStyle = `rgba(90,60,30,${R() * 0.25})`;
		g.fillRect(R() * 256, R() * 256, 2 + R() * 4, 1);
	}
	return c;
})();
export const RIPPLE = (() => {
	const [c, g] = cvs(256, 256);
	g.fillStyle = '#808080';
	g.fillRect(0, 0, 256, 256);
	g.strokeStyle = 'rgba(255,255,255,.4)';
	g.lineWidth = 3;
	for (let y = 0; y < 256; y += 8) {
		g.beginPath();
		for (let x = 0; x <= 256; x += 8) {
			const yy = y + Math.sin((x / 256) * Math.PI * 4 + y * 0.3) * 3;
			x ? g.lineTo(x, yy) : g.moveTo(x, yy);
		}
		g.stroke();
	}
	return c;
})();
export function tileCanvas(base, line) {
	const [c, g] = cvs(256, 256);
	g.fillStyle = base;
	g.fillRect(0, 0, 256, 256);
	g.strokeStyle = line;
	g.lineWidth = 5;
	g.globalAlpha = 0.85;
	for (let k = -256; k < 512; k += 64) {
		g.beginPath();
		g.moveTo(k, 0);
		g.lineTo(k + 256, 256);
		g.stroke();
		g.beginPath();
		g.moveTo(k + 256, 0);
		g.lineTo(k, 256);
		g.stroke();
	}
	g.fillStyle = line;
	for (let y = 0; y < 256; y += 64)
		for (let x = 0; x < 256; x += 64) {
			g.save();
			g.translate(x + 32, y);
			g.rotate(Math.PI / 4);
			g.fillRect(-7, -7, 14, 14);
			g.restore();
			g.beginPath();
			g.arc(x, y + 32, 6, 0, 7);
			g.fill();
		}
	return c;
}
export const TILE = tileCanvas('#1f7f8a', '#e7c77a');
export function carpetTex(p) {
	const [c, g] = cvs(256, 384);
	g.fillStyle = p[0];
	g.fillRect(0, 0, 256, 384);
	g.fillStyle = p[1];
	g.fillRect(10, 10, 236, 364);
	g.fillStyle = p[0];
	g.fillRect(24, 24, 208, 336);
	g.strokeStyle = p[2];
	g.lineWidth = 4;
	g.strokeRect(32, 32, 192, 320);
	g.fillStyle = p[1];
	g.beginPath();
	g.moveTo(128, 104);
	g.lineTo(204, 192);
	g.lineTo(128, 280);
	g.lineTo(52, 192);
	g.closePath();
	g.fill();
	g.fillStyle = p[2];
	g.beginPath();
	g.arc(128, 192, 24, 0, 7);
	g.fill();
	for (let y = 50; y < 340; y += 26)
		for (let x = 48; x < 216; x += 26) {
			if (Math.abs(x - 128) / 80 + Math.abs(y - 192) / 92 < 1.05) continue;
			g.save();
			g.translate(x, y);
			g.rotate(Math.PI / 4);
			g.fillRect(-4, -4, 8, 8);
			g.restore();
		}
	for (let x = 6; x < 250; x += 6) {
		g.fillStyle = '#efe4cc';
		g.fillRect(x, 0, 2, 8);
		g.fillRect(x, 376, 2, 8);
	}
	const t = new THREE.CanvasTexture(c);
	t.colorSpace = THREE.SRGBColorSpace;
	return t;
}
export const CARPETS = [
	['#7a1f24', '#1d2b5a', '#e6c88a'],
	['#1d3a5a', '#8a2a2a', '#efd9a8'],
	['#5a2a4a', '#c98b2e', '#f3e3c0'],
	['#6a3a1a', '#2a5a4a', '#f0d8a0']
];
export function faceTex(kind, eye, closed) {
	const [c, g] = cvs(256, 184);
	g.fillStyle = '#05040a';
	g.beginPath();
	g.roundRect(0, 0, 256, 184, 40);
	g.fill();
	g.fillStyle = eye;
	g.shadowColor = eye;
	g.shadowBlur = 18;
	for (const x of [86, 170]) {
		g.beginPath();
		if (closed) g.roundRect(x - 26, 90, 52, 8, 4);
		else g.roundRect(x - 24, 72, 48, 38, 19);
		g.fill();
	}
	const t = new THREE.CanvasTexture(c);
	t.colorSpace = THREE.SRGBColorSpace;
	return t;
}
