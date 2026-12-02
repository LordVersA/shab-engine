import { bone } from '../core/strict.js';
import * as THREE from 'three';
import { D } from '../core/units.js';
import { v3 } from '../core/util.js';
import { touch } from './ik.js';
import { I, _f, _q, _q2, _v } from './scratch.js';

// gaze(a, target, k): turn neck + head toward a world point [x,y,z] / Object3D / fn(t) -> [x,y,z]; on top of the clip, max ~75°
export function gaze(a, target, k = 0.85) {
	a.mixer.gaze = {
		a,
		target,
		k,
		dynamic: typeof target === 'function' || !!target.isObject3D,
		neck: bone(a, 'Neck'),
		head: bone(a, 'Head')
	};
	return a;
}
// blinks(a): the eyes close for 0.12 s every 2.5-5 s (eye material swapped to skin); seeded per actor
export const EYES = { adventurer: 'Eye', king: 'Eye', farmer: 'Eye', woman: 'Brown', hooded: 'Black' };
export function blinks(a, seed = Math.abs(a.g.position.x * 7.3 + a.g.position.z * 3.1)) {
	const lids = [];
	let skin;
	a.o.traverse(m => {
		if (!m.isMesh) return;
		if (m.material.name === 'Skin') skin ||= m.material.color;
		if (m.material.name === (EYES[a.kind] || 'Eye') && /Head/.test(m.parent?.name + m.name)) {
			m.material = m.material.clone();
			lids.push(m.material);
		}
	});
	if (lids.length) a.mixer.blink = { lids, open: lids[0].color.clone(), skin: skin || new THREE.Color('#d8a080'), seed };
	return a;
}
export function gazeTarget(m, t, sh) {
	const target = m.gaze.target;
	if (typeof target === 'function') return v3(...target(t, sh));
	return target.isObject3D ? target.getWorldPosition(v3(0, 0, 0)) : v3(...target);
}
export function gazePose(m, t, sh, target) {
	const g = m.gaze;
	if (g && g.head) {
		const A = g.a.g;
		A.updateMatrixWorld(true);
		const tp = target ?? gazeTarget(m, t, sh);
		const hp = g.head.getWorldPosition(_v),
			to = tp.sub(hp).normalize(),
			fwd = _f
				.set(0, 0, 1)
				.applyQuaternion((m.frames ? g.a.o : A).getWorldQuaternion(_q))
				.normalize();
		const full = new THREE.Quaternion().setFromUnitVectors(fwd, to),
			ang = 2 * Math.acos(Math.min(1, Math.abs(full.w)));
		if (ang > 75 * D) full.slerpQuaternions(I, full, (75 * D) / ang);
		for (const [b, k] of [
			[g.neck, 0.4],
			[g.head, 0.6]
		]) {
			if (!b) continue;
			touch(m, b);
			b.updateMatrixWorld(true);
			const dq = _q2.slerpQuaternions(I, full, k * g.k),
				wq = dq.multiply(b.getWorldQuaternion(new THREE.Quaternion()));
			b.quaternion.copy(b.parent.getWorldQuaternion(_q).invert().multiply(wq));
			b.updateMatrixWorld(true);
		}
	}
}
