import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { hdr } from '../core/canvas.js';
import { v2, v3 } from '../core/util.js';
import { particles } from '../world/particles.js';
import { cloth, glowMat, std } from './materials.js';
import { M, folds } from './mesh.js';
import { faceTex } from './textures.js';

// ================= characters =================
export function makeTraveler(col, lanternCol, lit = true, shadowLight = false) {
	const g = new THREE.Group(),
		skin = std({ color: '#d9a882', roughness: 0.6 }),
		wood = std({ color: '#4a2e1e', roughness: 0.7 }),
		metal = std({ color: '#2a2a2e', roughness: 0.45, metalness: 0.7 });
	M(
		folds(
			new THREE.LatheGeometry(
				[
					[0.27, 0],
					[0.25, 0.3],
					[0.2, 0.6],
					[0.15, 0.78],
					[0.09, 0.86]
				].map(v2),
				40
			),
			0.018,
			9,
			0.86
		),
		cloth(col),
		null,
		g
	);
	M(new THREE.SphereGeometry(0.1, 24, 16), skin, [0, 0.96, 0], g);
	M(
		new THREE.LatheGeometry(
			[
				[0.135, 0.82],
				[0.14, 0.96],
				[0.115, 1.07],
				[0.06, 1.15],
				[0, 1.18]
			].map(v2),
			32,
			0.9,
			Math.PI * 2 - 1.8
		),
		Object.assign(cloth(col), { side: THREE.DoubleSide }),
		null,
		g
	);
	M(new RoundedBoxGeometry(0.24, 0.3, 0.13, 2, 0.03), std({ color: '#6b4a2e', roughness: 0.7 }), [0, 0.62, -0.2], g);
	M(new THREE.CylinderGeometry(0.06, 0.06, 0.3, 16), std({ color: '#8a7a5a' }), [0, 0.8, -0.2], g, { r: [0, 0, Math.PI / 2] });
	M(new THREE.CylinderGeometry(0.016, 0.02, 1.3, 8), wood, [0.24, 0.64, 0.06], g, { r: [0, 0, -0.1] });
	const lantern = new THREE.Group();
	lantern.position.set(0.31, 1.24, 0.08);
	g.add(lantern);
	const glass = M(
		new THREE.CylinderGeometry(0.045, 0.045, 0.1, 12),
		lit ? glowMat(lanternCol, 7) : std({ color: '#5a4a30', roughness: 0.3 }),
		null,
		lantern,
		{ cast: false }
	);
	M(new THREE.ConeGeometry(0.07, 0.06, 12), metal, [0, 0.08, 0], lantern);
	M(new THREE.CylinderGeometry(0.06, 0.06, 0.02, 12), metal, [0, -0.06, 0], lantern);
	let light = null;
	if (lit) {
		light = new THREE.PointLight(lanternCol, 3.5, 7, 1.7);
		if (shadowLight) {
			light.castShadow = true;
			light.shadow.mapSize.set(1024, 1024);
			light.shadow.bias = -0.002;
			light.shadow.camera.near = 0.05;
		}
		lantern.add(light);
	}
	return { g, lantern, glass, light };
}
export function makeElder(robe, turban, sit = false) {
	const g = new THREE.Group(),
		skin = std({ color: '#c99a78', roughness: 0.6 });
	M(
		folds(
			new THREE.LatheGeometry(
				(sit
					? [
							[0.36, 0],
							[0.34, 0.2],
							[0.24, 0.45],
							[0.16, 0.62],
							[0.1, 0.68]
						]
					: [
							[0.3, 0],
							[0.28, 0.35],
							[0.22, 0.7],
							[0.16, 0.9],
							[0.1, 0.98]
						]
				).map(v2),
				40
			),
			0.02,
			8,
			1
		),
		cloth(robe),
		null,
		g
	);
	const hy = sit ? 0.78 : 1.08;
	M(new THREE.SphereGeometry(0.11, 24, 16), skin, [0, hy, 0], g);
	M(new THREE.ConeGeometry(0.075, 0.24, 16), std({ color: '#e8e4dc' }), [0, hy - 0.13, 0.07], g, { r: [Math.PI - 0.25, 0, 0] });
	M(new THREE.TorusGeometry(0.1, 0.05, 12, 24), cloth(turban), [0, hy + 0.09, 0], g, { r: [Math.PI / 2, 0, 0] });
	M(new THREE.SphereGeometry(0.1, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), cloth(turban), [0, hy + 0.1, 0], g);
	return g;
}
export function makeCamel(kneel = false, col = '#b98a5a', bag = '#8a2a2a') {
	const g = new THREE.Group(),
		fur = new THREE.MeshPhysicalMaterial({ color: col, roughness: 1, sheen: 0.6, sheenColor: new THREE.Color(col).offsetHSL(0, 0, 0.2) });
	const by = kneel ? 0.55 : 1.45;
	M(new THREE.SphereGeometry(0.5, 32, 20), fur, [0, by, 0], g, { s: [1.35, 0.75, 0.62] });
	M(new THREE.SphereGeometry(0.32, 24, 16), fur, [-0.05, by + 0.36, 0], g, { s: [1.15, 1, 0.9] });
	const neck = new THREE.CatmullRomCurve3([v3(0.5, by + 0.05, 0), v3(0.82, by + 0.12, 0), v3(1.0, by + 0.5, 0), v3(1.04, by + 0.82, 0)]);
	M(new THREE.TubeGeometry(neck, 20, 0.13, 12, false), fur, null, g);
	M(new THREE.CapsuleGeometry(0.11, 0.3, 6, 12), fur, [1.17, by + 0.88, 0], g, { r: [0, 0, Math.PI / 2 - 0.25] });
	for (const z of [-0.08, 0.08]) {
		M(new THREE.ConeGeometry(0.03, 0.08, 8), fur, [1.02, by + 1.02, z], g);
		M(new THREE.SphereGeometry(0.022, 8, 6), std({ color: '#111' }), [1.13, by + 0.97, z * 1.2], g);
	}
	if (!kneel)
		for (const [x, z] of [
			[0.45, 0.18],
			[0.45, -0.18],
			[-0.45, 0.18],
			[-0.45, -0.18]
		])
			M(new THREE.CylinderGeometry(0.075, 0.05, by - 0.05, 10), fur, [x, (by - 0.05) / 2, z], g);
	else for (const z of [0.22, -0.22]) M(new RoundedBoxGeometry(1.1, 0.22, 0.26, 2, 0.09), fur, [0.15, 0.12, z], g);
	for (const z of [0.34, -0.34]) M(new RoundedBoxGeometry(0.5, 0.4, 0.14, 2, 0.05), cloth(bag), [-0.12, by - 0.02, z], g);
	M(new THREE.BoxGeometry(0.75, 0.05, 0.95), cloth(bag), [-0.08, by + 0.3, 0], g, { r: [0, 0, 0] });
	M(new THREE.CylinderGeometry(0.025, 0.015, 0.5, 6), fur, [-0.72, by - 0.15, 0], g, { r: [0, 0, -0.4] });
	return g;
}
export function makeHost(eye, timeU) {
	const host = new THREE.Group();
	const robeMat = new THREE.MeshPhysicalMaterial({
		color: '#1c1a2a',
		roughness: 0.82,
		sheen: 1,
		sheenRoughness: 0.45,
		sheenColor: new THREE.Color(eye).multiplyScalar(0.35)
	});
	robeMat.onBeforeCompile = sh => {
		sh.uniforms.uTime = timeU;
		sh.vertexShader =
			'uniform float uTime;\n' +
			sh.vertexShader.replace(
				'#include <begin_vertex>',
				`#include <begin_vertex>
    float k = 1.0 - smoothstep(0.0, 0.9, position.y); float ang = atan(position.x, position.z);
    transformed.xz += normalize(position.xz + 1e-4) * sin(uTime*2.2 + ang*6.0 + position.y*5.0) * 0.035 * k;`
			);
	};
	M(
		folds(
			new THREE.LatheGeometry(
				[
					[0.64, 0],
					[0.62, 0.3],
					[0.56, 0.7],
					[0.5, 1],
					[0.45, 1.25],
					[0.4, 1.42]
				].map(v2),
				64
			),
			0.03,
			9,
			1.42
		),
		robeMat,
		null,
		host
	);
	const hoodG = folds(
		new THREE.LatheGeometry(
			[
				[0.64, 1.08],
				[0.6, 1.35],
				[0.55, 1.62],
				[0.48, 1.9],
				[0.37, 2.18],
				[0.2, 2.42],
				[0.03, 2.56]
			].map(v2),
			64,
			0.72,
			Math.PI * 2 - 1.44
		),
		0.015,
		7,
		2.6
	);
	M(hoodG, robeMat, null, host);
	M(hoodG, new THREE.MeshStandardMaterial({ color: '#050407', roughness: 1, side: THREE.BackSide }), null, host);
	M(new THREE.SphereGeometry(0.36, 24, 16), new THREE.MeshBasicMaterial({ color: '#030205' }), [0, 1.8, -0.04], host, {
		s: [1, 1.25, 0.7]
	});
	M(new RoundedBoxGeometry(0.48, 0.36, 0.04, 3, 0.06), std({ color: '#0a0a10', roughness: 0.2, metalness: 0.6 }), [0, 1.8, 0.2], host, {
		r: [-0.08, 0, 0]
	});
	const open = faceTex('calm', eye, false),
		shut = faceTex('calm', eye, true);
	const face = M(
		new THREE.PlaneGeometry(0.44, 0.32),
		new THREE.MeshBasicMaterial({ map: open, transparent: true, color: hdr('#ffffff', 2.4) }),
		[0, 1.8, 0.224],
		host,
		{ r: [-0.08, 0, 0], cast: false }
	);
	const fpl = new THREE.PointLight(eye, 1, 1.8, 2);
	fpl.position.set(0, 1.8, 0.45);
	host.add(fpl);
	for (const s of [-1, 1]) {
		const curve = new THREE.CatmullRomCurve3([
			v3(s * 0.42, 1.32, 0),
			v3(s * 0.4, 0.98, 0.22),
			v3(s * 0.2, 0.78, 0.46),
			v3(s * 0.04, 0.74, 0.52)
		]);
		M(new THREE.TubeGeometry(curve, 24, 0.1, 16, false), robeMat, null, host);
		M(new THREE.TorusGeometry(0.1, 0.018, 8, 24), glowMat(eye, 2), [s * 0.04, 0.74, 0.52], host, { r: [0, s * 0.9, 0], cast: false });
	}
	M(new THREE.TorusGeometry(0.655, 0.012, 8, 96), glowMat(eye, 2.2), [0, 0.1, 0], host, { r: [Math.PI / 2, 0, 0], cast: false });
	return { g: host, face, open, shut };
}
export function makeFire(parent, pos, anim) {
	const g = new THREE.Group();
	g.position.set(...pos);
	parent.add(g);
	const wood = std({ color: '#3a2618' }),
		ember = glowMat('#ff5a1a', 3);
	for (let i = 0; i < 4; i++) {
		const l = M(new THREE.CylinderGeometry(0.06, 0.07, 0.9, 8), wood, [0, 0.12, 0], g, { r: [Math.PI / 2 - 0.25, (i * Math.PI) / 4, 0] });
	}
	for (let i = 0; i < 9; i++) {
		const a = (i / 9) * Math.PI * 2;
		M(new THREE.DodecahedronGeometry(0.13), std({ color: '#5a554e' }), [Math.cos(a) * 0.55, 0.06, Math.sin(a) * 0.55], g, {
			s: [1, 0.6, 1]
		});
	}
	M(new THREE.SphereGeometry(0.22, 16, 8), ember, [0, 0.05, 0], g, { s: [1, 0.3, 1], cast: false });
	const flames = [];
	for (let i = 0; i < 5; i++) {
		const f = M(
			new THREE.ConeGeometry(0.16 - i * 0.02, 0.7 - i * 0.06, 12, 1, true),
			new THREE.MeshBasicMaterial({
				color: hdr(i < 2 ? '#ff6a1a' : '#ffc04a', 3 + i),
				transparent: true,
				opacity: 0.55,
				blending: THREE.AdditiveBlending,
				depthWrite: false,
				side: THREE.DoubleSide
			}),
			[((i % 3) - 1) * 0.08, 0.45, (((i + 1) % 3) - 1) * 0.08],
			g,
			{ cast: false }
		);
		flames.push(f);
	}
	const light = new THREE.PointLight('#ff8a3a', 14, 18, 1.6);
	light.position.set(0, 0.8, 0);
	light.castShadow = true;
	light.shadow.mapSize.set(1024, 1024);
	light.shadow.bias = -0.003;
	g.add(light);
	const sparks = particles(80, [-0.4, 0.3, -0.4, 0.4, 4, 0.4], hdr('#ffb050', 3), 0.05, 9);
	g.add(sparks);
	anim.push(t => {
		const f = 0.8 + 0.2 * Math.sin(t * 17) * Math.sin(t * 7.3);
		light.intensity = 14 * f;
		flames.forEach((m, i) => {
			m.scale.set(1 + 0.15 * Math.sin(t * 11 + i), 0.8 + 0.35 * Math.abs(Math.sin(t * 6.5 + i * 2)), 1);
			m.rotation.y = t * (1 + i * 0.3);
		});
		const p = sparks.geometry.attributes.position;
		for (let i = 0; i < p.count; i++) {
			let y = p.getY(i) + 0.03;
			if (y > 4) y = 0.3;
			p.setY(i, y);
			p.setX(i, p.getX(i) + Math.sin(t * 3 + i) * 0.004);
		}
		p.needsUpdate = true;
	});
	return g;
}
