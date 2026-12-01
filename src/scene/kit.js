import * as THREE from 'three';
import { pose, recolor } from '../actors/actor.js';
import { ENVX } from '../assets/catalog.js';
import { ptex } from '../assets/library.js';
import { cvs, tex } from '../core/canvas.js';
import { EN_MODE, tr } from '../core/lang.js';
import { ENV_DAY, ENV_NIGHT, ENV_SKY } from '../core/state.js';
import { CAMDIST } from '../core/units.js';
import { rng, v3 } from '../core/util.js';
import { MAT, cloth, std } from './materials.js';
import { M, shadowize } from './mesh.js';

// Set pieces shared by several sets (day light, mountains, label cards, paper, stamps, decals, ...).

export const KHAKI = ['#6b6a45', '#5e5c3c', '#76704c'];
export const soldier = (s, clip, pos, look, o = {}) => {
	const a = pose(s, o.kind || 'adventurer', clip, pos, look, o);
	recolor(a, o.col || KHAKI[Math.abs(Math.round(pos[0] * 7 + pos[2] * 3)) % 3]);
	return a;
};
// sunlit day: HDR sky, sun key with shadows, soft sky fill; rim() adds the back light per set
export const DAY = (s, fogc, sunPos, col, k) => {
	s.background = ENV_SKY;
	s.backgroundBlurriness = 0.5;
	s.backgroundIntensity = 0.8;
	s.environment = ENV_DAY;
	s.fog = new THREE.Fog(fogc, CAMDIST + 14, CAMDIST + 130);
	s.add(new THREE.HemisphereLight('#ffeedd', '#4a3a2a', 0.35));
	const sun = new THREE.DirectionalLight(col, k);
	sun.position.set(...sunPos);
	shadowize(sun, 24, 4096);
	sun.shadow.bias = -0.0004;
	s.add(sun);
};
export const IRON = std({ color: '#26272a', metalness: 0.7, roughness: 0.45 }),
	STONE = std({ color: '#cfc6b8', roughness: 0.8 });
export const poplar = (s, R, x, z, h) => {
	M(new THREE.CylinderGeometry(0.07, 0.12, h * 0.35, 6), MAT.bark, [x, h * 0.17, z], s);
	M(new THREE.SphereGeometry(1, 10, 8), R() < 0.5 ? MAT.leaf : MAT.leaf2, [x, h * 0.6, z], s, { s: [0.75, h * 0.42, 0.75] });
};
export function mountains(s, R, z, col = '#9a8a7a') {
	const rock = std({ ...ptex('rock_boulder_dry', [6, 6]), color: col, flatShading: true }),
		snow = std({ color: '#f4f2ee', roughness: 0.8, flatShading: true });
	for (let i = 0; i < 8; i++) {
		const x = -90 + i * 25 + R() * 10,
			h = 22 + R() * 18,
			zz = z - R() * 25;
		M(new THREE.ConeGeometry(h * 1.5, h, 9), rock, [x, h / 2 - 3, zz], s, { cast: false });
		M(new THREE.ConeGeometry(h * 0.47, h * 0.31, 9), snow, [x, h * 0.85 - 3, zz], s, { cast: false });
	}
}
export function truck(s, pos, ry) {
	const g = new THREE.Group(),
		k = std({ color: '#4e5236', roughness: 0.75 });
	g.position.set(...pos);
	g.rotation.y = ry;
	s.add(g);
	M(new THREE.BoxGeometry(1.5, 1.1, 1.5), k, [1.5, 1.05, 0], g);
	M(new THREE.BoxGeometry(0.9, 0.5, 1.3), k, [2.5, 0.8, 0], g);
	M(new THREE.BoxGeometry(0.05, 0.4, 1.1), MAT.dark, [0.76, 1.35, 0], g);
	M(new THREE.BoxGeometry(2.8, 0.2, 1.7), k, [-0.6, 0.7, 0], g);
	M(new THREE.BoxGeometry(2.8, 1.2, 1.7), cloth('#6a6648'), [-0.6, 1.4, 0], g);
	for (const x of [1.9, -1.3])
		for (const z of [-0.8, 0.8]) M(new THREE.CylinderGeometry(0.38, 0.38, 0.28, 18), IRON, [x, 0.38, z], g, { r: [Math.PI / 2, 0, 0] });
	return g;
}
// a cream paper card with Farsi marker text (lines split on \n)
export function card(text, w = 512, h = 96, size = 44) {
	text = tr(text);
	const [c, g] = cvs(w, h);
	g.fillStyle = '#f2ead8';
	g.fillRect(0, 0, w, h);
	g.fillStyle = '#1e1a16';
	g.textAlign = 'center';
	g.direction = EN_MODE() ? 'ltr' : 'rtl';
	const L = text.split('\n');
	g.font = `800 ${size}px Vazirmatn`;
	size *= Math.min(1, ...L.map(l => (w * 0.92) / g.measureText(l).width));
	g.font = `800 ${size}px Vazirmatn`;
	L.forEach((l, i) => g.fillText(l, w / 2, h / 2 + (i - (L.length - 1) / 2) * size * 1.2 + size * 0.35));
	return std({ map: tex(c), roughness: 0.9 });
}
// head bone attach (helmets): like hold(), on 'Head'
export function wear(a, obj, off) {
	a.mixer.setTime(0);
	a.g.updateMatrixWorld(true);
	const b = a.o.getObjectByName('Head');
	obj.position.copy(b.getWorldPosition(v3(0, 0, 0))).add(v3(...off));
	a.g.parent.add(obj);
	obj.updateMatrixWorld(true);
	b.attach(obj);
}
// one rig per set: hemi + key + fog switched by a mode table
export function sgLights(s, TAB, shadowR = 10) {
	s.fog = new THREE.Fog('#000', CAMDIST + 4, CAMDIST + 40);
	const hemi = new THREE.HemisphereLight('#fff', '#000', 0.5),
		sun = new THREE.DirectionalLight('#fff', 1);
	shadowize(sun, shadowR, 4096);
	sun.shadow.bias = -0.0004;
	s.add(hemi, sun, sun.target);
	let cur;
	return md => {
		if (cur === md) return;
		cur = md;
		const L = TAB[md];
		s.background = new THREE.Color(L.bg);
		s.fog.color.set(L.fog);
		s.fog.near = CAMDIST + L.near;
		s.fog.far = CAMDIST + L.far;
		sun.color.set(L.sun[0]);
		sun.intensity = L.sun[1];
		sun.position.set(...L.sun[2]);
		hemi.color.set(L.hemi[0]);
		hemi.groundColor.set(L.hemi[1]);
		hemi.intensity = L.hemi[2];
		s.environment = L.env ? ENVX[L.env] : ENV_NIGHT;
		s.environmentIntensity = L.envK;
	};
}
// a red rubber-stamp mark (transparent canvas): bordered text, slightly rotated, ink worn by noise
export function sgStamp(text, seed, w = 512, h = 200) {
	const [c, g] = cvs(w, h),
		R = rng(seed);
	g.translate(w / 2, h / 2);
	g.rotate(-0.08);
	g.strokeStyle = g.fillStyle = 'rgba(190,20,20,.92)';
	g.lineWidth = 12;
	g.strokeRect(-w * 0.44, -h * 0.36, w * 0.88, h * 0.72);
	text = tr(text);
	g.font = `800 ${h * 0.34}px Vazirmatn`;
	g.textAlign = 'center';
	g.direction = EN_MODE() ? 'ltr' : 'rtl';
	const k = Math.min(1, (w * 0.8) / g.measureText(text).width);
	g.font = `800 ${h * 0.34 * k}px Vazirmatn`;
	g.fillText(text, 0, h * 0.12);
	g.setTransform(1, 0, 0, 1, 0, 0);
	g.globalCompositeOperation = 'destination-out';
	for (let i = 0; i < 900; i++) {
		g.fillStyle = `rgba(0,0,0,${R() * 0.6})`;
		g.fillRect(R() * w, R() * h, 2 + R() * 4, 2 + R() * 3);
	}
	return tex(c);
}
// paper with handwriting-like scribbles (notebook, case pages); title = an optional bold heading
export function sgPaper(seed, { title, sub, ink = '#2a2420', bg = '#efe6d2', w = 512, h = 680, lines = 16, photo } = {}) {
	const [c, g] = cvs(w, h),
		R = rng(seed);
	g.fillStyle = bg;
	g.fillRect(0, 0, w, h);
	let y = 60;
	g.fillStyle = ink;
	const en = EN_MODE(),
		tx = en ? 36 : w - 36;
	g.direction = en ? 'ltr' : 'rtl';
	g.textAlign = en ? 'left' : 'right';
	title = title && tr(title);
	sub = sub && tr(sub);
	if (title) {
		g.font = `800 ${w * 0.11 * (en ? 0.8 : 1)}px Vazirmatn`;
		g.fillText(title, tx, y + 20);
		y += w * 0.14;
	}
	if (sub) {
		g.font = `500 ${w * 0.055}px Vazirmatn`;
		g.fillText(sub, tx, y + 6);
		y += w * 0.1;
	}
	if (photo) {
		g.fillStyle = '#3a3632';
		g.fillRect(36, y, w * 0.38, w * 0.3);
		g.fillStyle = '#1a1816';
		g.beginPath();
		g.arc(36 + w * 0.19, y + w * 0.13, w * 0.06, 0, 7);
		g.fill();
		g.fillRect(36 + w * 0.11, y + w * 0.2, w * 0.16, w * 0.1);
	}
	g.strokeStyle = ink;
	g.lineWidth = 2.2;
	g.globalAlpha = 0.7;
	for (let i = 0; i < lines; i++, y += (h - y) / (lines - i + 1)) {
		let x = w - 40;
		const x0 = photo && y < 60 + w * 0.5 ? 60 + w * 0.4 : 40;
		g.beginPath();
		g.moveTo(x, y);
		while (x > x0 + 20) {
			const s = 10 + R() * 26;
			g.quadraticCurveTo(x - s / 2, y - 4 - R() * 6, x - s, y + (R() - 0.5) * 3);
			x -= s + (R() < 0.2 ? 12 : 0);
			g.moveTo(x, y);
		}
		g.stroke();
	}
	return tex(c);
}
export const nyDecal = (t, op = 1) =>
	new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: op, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
// a rumpled sheet of cloth: a subdivided plane pushed by a few sine waves
export function nyCloth(w, h, amp, seed, mat) {
	const g = new THREE.PlaneGeometry(w, h, 24, 24),
		p = g.attributes.position,
		R = rng(seed),
		W = Array.from({ length: 4 }, () => [R() * 9 + 3, R() * 9 + 3, R() * 6]);
	for (let i = 0; i < p.count; i++) {
		const x = p.getX(i),
			y = p.getY(i);
		p.setZ(
			i,
			W.reduce((z, [a, b, c]) => z + (Math.sin(x * a + c) * Math.cos(y * b) * amp) / 4, 0)
		);
	}
	g.computeVertexNormals();
	return new THREE.Mesh(g, mat);
}
// a torch: spot light with a visible lens; aim(t) moves the target
export function torch(s, pos, aim) {
	const l = new THREE.SpotLight('#fff2dc', 14, 14, 0.32, 0.45, 2);
	l.position.set(...pos);
	l.castShadow = true;
	l.shadow.mapSize.set(1024, 1024);
	l.shadow.bias = -0.0005;
	s.add(l, l.target);
	l.target.position.set(...aim);
	return l;
}
export const TS_VIOLET = '#a970ff';
// violet glowing Farsi words on a transparent canvas
export function tsGlowText(text, w = 512, h = 160) {
	text = tr(text);
	const [c, g] = cvs(w, h);
	g.font = `800 ${h * 0.5}px Vazirmatn`;
	g.textAlign = 'center';
	g.direction = EN_MODE() ? 'ltr' : 'rtl';
	g.shadowColor = TS_VIOLET;
	g.shadowBlur = 24;
	g.fillStyle = '#efe2ff';
	g.fillText(text, w / 2, h * 0.66);
	g.fillText(text, w / 2, h * 0.66);
	return tex(c);
}
export const soLabel = (s, text, w, pos, ry = 0) =>
	M(new THREE.PlaneGeometry(w, w * 0.26), card(text, 640, 166, 84), pos, s, { r: [0, ry, 0], cast: false });
