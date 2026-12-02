import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { clipOf } from './cast.js';
import { AS, fit } from '../assets/library.js';
import { pick, rng, v3 } from '../core/util.js';
import { bone } from '../core/strict.js';

export const ROBES = [
	'#6a2a24',
	'#2a3a5a',
	'#8a6a3a',
	'#3a4a32',
	'#4a2a44',
	'#c8b48a',
	'#2e2a26',
	'#7a4a2a',
	'#e6dcc4',
	'#1f4a4a',
	'#5a5048'
];
export const CLOTH = /Brown|Green|Blue|Beige|Red|White|Orange|Grey|Black|LightBrown|DarkBrown/;
const hash = s => {
	let h = 2166136261;
	for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
	return ((h >>> 1) % 2147483645) + 1;
};
export function actor(scene, kind, { clip, robe = false, t0 = 0, speed = 1 } = {}) {
	const src = AS[kind],
		o = cloneSkinned(src.scene),
		g = new THREE.Group(),
		R = rng(hash(`${kind} ${scene.children.length} ${scene.userData.mix?.length}`)); // robe colours: the same on every load
	o.scale.setScalar(1.75 * fit(kind));
	g.add(o);
	scene.add(g);
	const tint = {};
	o.traverse(m => {
		if (!m.isMesh) return;
		m.castShadow = m.receiveShadow = true;
		m.frustumCulled = false;
		if (m.name === 'Sword') m.visible = false;
		const n = m.material.name;
		if (kind === 'king' && n === 'Gold') {
			m.material = m.material.clone();
			m.material.color.set('#e8dcc0');
		} else if (robe && CLOTH.test(n) && !/Skin|Hair|Eye/.test(n)) {
			m.material = m.material.clone();
			m.material.color.set((tint[n] ||= pick(ROBES, R)));
			m.material.roughness = 0.9;
		}
	});
	const mixer = new THREE.AnimationMixer(o),
		a = clip ? clipOf(kind, clip) : src.animations.find(c => c.name.split('|').pop() === 'Idle_Neutral') || src.animations[0];
	mixer.clipAction(a).play();
	mixer.kind = kind;
	mixer.t0 = t0;
	mixer.speed = speed;
	(scene.userData.mix ||= []).push(mixer);
	return (mixer.a = { g, o, mixer });
}
export function hold(act, obj, off = [0, -0.16, 0]) {
	act.mixer.setTime(0);
	act.g.updateMatrixWorld(true);
	const b = bone(act, 'WristR');
	act.g.parent.add(obj);
	obj.position.copy(act.g.parent.worldToLocal(b.getWorldPosition(v3(0, 0, 0)).add(v3(...off))));
	obj.updateMatrixWorld(true);
	b.attach(obj);
}
// one actor per pose; beats switch visibility. hold: 'end' freezes the clip's last frame (Death = lying down)
export function pose(s, kind, clip, pos, look, o = {}) {
	const a = actor(s, kind, { clip, ...o });
	a.kind = kind;
	a.g.position.set(...pos);
	if (typeof look === 'number') a.g.rotation.y = look;
	else a.g.lookAt(look[0], pos[1], look[1]);
	if (o.hold === 'end') a.mixer.hold = clipOf(kind, clip).duration - 0.02;
	return a; // hair/backpack sway: sway(a) in sway.js, off for now
}
export const recolor = (a, col) =>
	a.o.traverse(m => {
		if (m.isMesh && CLOTH.test(m.material.name) && !/Skin|Hair|Eye/.test(m.material.name)) {
			m.material = m.material.clone();
			m.material.color.set(col);
		}
	});
export const show = (map, beat) => {
	for (const k in map) for (const o of [].concat(map[k])) (o.g || o).visible = k.split(' ').includes(beat);
};
// blocking safety net: push each mover out of every other visible body (xz circles, radius .r, default .35)
export function separate(movers, bodies) {
	for (const a of movers) {
		const A = a.g || a;
		if (!A.visible) continue;
		for (const b of bodies) {
			const B = b.g || b;
			if (B === A || !B.visible) continue;
			const dx = A.position.x - B.position.x,
				dz = A.position.z - B.position.z,
				d = Math.hypot(dx, dz),
				r = (A.r ?? 0.35) + (B.r ?? 0.35);
			if (d < r && d > 1e-4) {
				A.position.x = B.position.x + (dx / d) * r;
				A.position.z = B.position.z + (dz / d) * r;
			}
		}
	}
}
