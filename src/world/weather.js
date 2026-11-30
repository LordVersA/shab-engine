import * as THREE from 'three';
import { ptex } from '../assets/library.js';
import { cvs, tex } from '../core/canvas.js';
import { CAMDIST } from '../core/units.js';
import { rng } from '../core/util.js';
import { std } from '../scene/materials.js';

// Weather + air (rain, snow, blowing dust, ground mist, haze, wet / snowy ground) and background crowds.
// Everything is a pure function of t (frames render out of order).

export let W_DOT;
export const wDot = () =>
	(W_DOT ||= (() => {
		const [c, g] = cvs(64, 64),
			gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
		gr.addColorStop(0, 'rgba(255,255,255,1)');
		gr.addColorStop(0.45, 'rgba(255,255,255,.5)');
		gr.addColorStop(1, 'rgba(255,255,255,0)');
		g.fillStyle = gr;
		g.fillRect(0, 0, 64, 64);
		return tex(c);
	})());
export const wrap = (x, a, w) => a + ((((x - a) % w) + w) % w);
// n particles in box [x0,y0,z0,x1,y1,z1] moving at vel (wrapping around the box). streak > 0: lines streak seconds long (rain).
export function drift(n, box, vel, { col = '#fff', size = 0.04, opacity = 0.6, wob = 0, streak = 0, seed = 1 } = {}) {
	const r = rng(seed),
		P0 = Float32Array.from({ length: n * 3 }, (_, i) => box[i % 3] + r() * (box[(i % 3) + 3] - box[i % 3])),
		W = [0, 1, 2].map(k => box[k + 3] - box[k]);
	const g = new THREE.BufferGeometry(),
		pos = new Float32Array(n * 3 * (streak ? 2 : 1));
	g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
	const mat = streak
		? new THREE.LineBasicMaterial({ color: col, transparent: true, opacity, depthWrite: false, fog: true })
		: new THREE.PointsMaterial({
				color: col,
				size,
				map: wDot(),
				transparent: true,
				opacity,
				depthWrite: false,
				fog: true,
				sizeAttenuation: true
			});
	const o = streak ? new THREE.LineSegments(g, mat) : new THREE.Points(g, mat);
	o.frustumCulled = false;
	o.update = t => {
		for (let i = 0; i < n; i++) {
			const p = [0, 1, 2].map(k =>
				wrap(P0[i * 3 + k] + vel[k] * t + (k !== 1 && wob ? Math.sin(t * (0.6 + (i % 7) * 0.1) + i) * wob : 0), box[k], W[k])
			);
			if (streak) {
				pos.set(p, i * 6);
				pos.set([p[0] - vel[0] * streak, p[1] - vel[1] * streak, p[2] - vel[2] * streak], i * 6 + 3);
			} else pos.set(p, i * 3);
		}
		g.attributes.position.needsUpdate = true;
	};
	return o;
}
// soft sprites (dust clouds, ground mist): each lives `life` s, fading in and out while it drifts at vel and grows
export function puffs(n, box, vel, { col = '#fff', size = 3, opacity = 0.25, life = 6, seed = 1 } = {}) {
	const grp = new THREE.Group(),
		S = Array.from(
			{ length: n },
			() =>
				grp.add(new THREE.Sprite(new THREE.SpriteMaterial({ map: wDot(), color: col, transparent: true, depthWrite: false, fog: true }))) &&
				grp.children.at(-1)
		);
	grp.update = t =>
		S.forEach((sp, i) => {
			const u = t / life + i / n,
				cyc = Math.floor(u),
				ph = u - cyc,
				r = rng(seed * 997 + i * 131 + cyc * 7919);
			sp.position.set(
				box[0] + r() * (box[3] - box[0]) + vel[0] * ph * life,
				box[1] + r() * (box[4] - box[1]) + vel[1] * ph * life,
				box[2] + r() * (box[5] - box[2]) + vel[2] * ph * life
			);
			sp.scale.setScalar(size * (0.6 + r() * 0.6) * (1 + ph * 0.6));
			sp.userData.o = Math.sin(Math.PI * ph) * opacity;
		});
	// fade puffs close to the lens (a sprite in front of the camera would wash out the whole frame)
	S.forEach(
		sp =>
			(sp.onBeforeRender = (r, sc, cam) =>
				(sp.material.opacity = sp.userData.o * THREE.MathUtils.smoothstep(sp.position.distanceTo(cam.position) - sp.scale.x / 2, 1, 5)))
	);
	return grp;
}
// weather(s, kind, { at: [x, z], r, wind: [x, z], k }): 'rain' | 'snow' | 'dust' | 'mist'. Returns a group: anim.push(w.update), w.visible per beat.
// It covers a box of half-width r around `at` (put it where the camera looks); k scales the amount.
export function weather(s, kind, { at = [0, 0], r = 8, wind = [0, 0], k = 1, col, seed = 7 } = {}) {
	const [cx, cz] = at,
		[wx, wz] = wind,
		B = h => [cx - r, 0, cz - r, cx + r, h, cz + r],
		grp = new THREE.Group(),
		N = x => Math.round((x * k * r * r) / 64); // counts are for r = 8
	if (kind === 'rain') grp.add(drift(N(9000), B(10), [wx, -9, wz], { col: col || '#d0d8e4', opacity: 0.4, streak: 0.045, seed }));
	if (kind === 'snow')
		grp.add(drift(N(9000), B(9), [wx * 0.6, -0.9, wz * 0.6], { col: col || '#ffffff', size: 0.06, opacity: 0.9, wob: 0.35, seed }));
	if (kind === 'dust') {
		grp.add(drift(N(9000), B(3), [wx, 0.15, wz], { col: col || '#a88458', size: 0.03, opacity: 0.8, wob: 0.15, seed }));
		grp.add(puffs(N(60), B(1.5), [wx * 0.8, 0.1, wz * 0.8], { col: col || '#a88058', size: 3, opacity: 0.28, life: 3, seed }));
	}
	if (kind === 'mist')
		grp.add(puffs(N(70), B(0.6), [wx * 0.3 + 0.1, 0.02, wz * 0.3], { col: col || '#dfe4ea', size: 5, opacity: 0.16, life: 14, seed }));
	s.add(grp);
	grp.update = t => grp.visible && grp.children.forEach(c => c.update(t));
	return grp;
}
// distance haze: col, starting `near` m past the subject, solid at `far`. sky: also paint the background (thick fog / rain)
export function haze(s, col, near, far, sky = far < 90) {
	s.fog = new THREE.Fog(col, CAMDIST + near, CAMDIST + far);
	if (sky) s.background = new THREE.Color(col);
}
// wet / snow-covered ground: ground(meshes, { wet: 0..1, snow: 0..1 }) on the ground meshes. wet: darker + glossy;
// snow: a snow layer over it (opacity = snow). Call it once while building the set (loads the snow texture), then per beat.
export let W_SNOW;
export function ground(meshes, { wet = 0, snow = 0 } = {}) {
	for (const o of [].concat(meshes)) {
		const m = o.material,
			u = (m.userData.dry ||= { c: m.color.clone(), r: m.roughness, e: m.envMapIntensity });
		m.color.copy(u.c).multiplyScalar(1 - 0.5 * wet);
		m.roughness = u.r * (1 - 0.75 * wet);
		m.envMapIntensity = u.e * (1 + 1.5 * wet);
		if (!o.userData.snow) {
			W_SNOW ||= std({ ...ptex('snow_02', [30, 30]), color: '#f4f6fa', transparent: true, polygonOffset: true, polygonOffsetFactor: -2 });
			const c = new THREE.Mesh(o.geometry, W_SNOW.clone());
			c.receiveShadow = true;
			o.add(c);
			o.userData.snow = c;
		}
		if (o.userData.snow) {
			o.userData.snow.visible = snow > 0;
			o.userData.snow.material.opacity = snow;
		}
	}
}
