import * as THREE from 'three';
import { sat } from '../core/math.js';
import { v3 } from '../core/util.js';
import { I } from './scratch.js';

// ---- IK layer: fingers, feet, arms. Applied on top of the clip each frame and undone at the next drive (mixer skips unchanged bones).
export const touch = (m, b) => {
	if (!b || m.modSet?.has(b)) return;
	(m.mods ||= []).push([b, b.quaternion.clone(), b.position.clone()]);
	(m.modSet ||= new Set()).add(b);
};
export function unmod(m) {
	if (!m.mods) return;
	for (let i = m.mods.length - 1; i >= 0; i--) {
		const [b, q, p] = m.mods[i];
		b.quaternion.copy(q);
		b.position.copy(p);
	}
	m.mods = [];
	m.modSet.clear();
}
export const wq = b => b.getWorldQuaternion(new THREE.Quaternion()),
	wp = b => b.getWorldPosition(v3(0, 0, 0));
export function setWorldQ(b, q) {
	b.quaternion.copy(wq(b.parent).invert().multiply(q));
	b.updateMatrixWorld(true);
}
// two-bone IK: A (thigh / upper arm) -> B (shin / forearm) -> C (foot / wrist) reaches target t. The joint keeps bending to the side
// it already bends to (or toward `bend`, a world direction, when nearly straight). In these rigs the feet hang off Root, not the shin:
// then C's spot is carried as a point on B and C is moved there at the end. keepEnd: C keeps its world rotation (feet stay as animated).
export function ik2(m, A, B, C, t, bend, keepEnd, tip0) {
	// tip0: C's spot in B's space, taken before the caller moved anything
	[A, B, C].forEach(b => touch(m, b));
	const cq = keepEnd && wq(C),
		child = C.parent === B,
		tip = !child && (tip0 || B.worldToLocal(wp(C)));
	const end = () => (child ? wp(C) : B.localToWorld(tip.clone())),
		a = wp(A),
		b = wp(B),
		c = end();
	const lab = a.distanceTo(b),
		lbc = b.distanceTo(c),
		lat = Math.min(Math.max(a.distanceTo(t), 0.01), lab + lbc - 0.001);
	const ac = c.clone().sub(a).normalize(),
		off = b.clone().sub(a),
		side = off.clone().sub(ac.clone().multiplyScalar(off.dot(ac)));
	const ref =
		side.length() > 0.02
			? side.normalize()
			: bend
					.clone()
					.sub(ac.clone().multiplyScalar(bend.dot(ac)))
					.normalize();
	const n = ac.clone().cross(ref).normalize();
	if (!n.lengthSq()) return;
	// interior angle at B that gives |AC| = lat (law of cosines); rotate B in the bend plane to it
	const cur = Math.acos(THREE.MathUtils.clamp(a.clone().sub(b).normalize().dot(c.clone().sub(b).normalize()), -1, 1));
	const want = Math.acos(THREE.MathUtils.clamp((lab * lab + lbc * lbc - lat * lat) / (2 * lab * lbc), -1, 1)),
		q0 = wq(B);
	for (const sgn of [1, -1]) {
		setWorldQ(B, new THREE.Quaternion().setFromAxisAngle(n, sgn * (want - cur)).multiply(q0));
		if (Math.abs(end().distanceTo(a) - lat) < 0.01) break;
	}
	setWorldQ(A, new THREE.Quaternion().setFromUnitVectors(end().sub(a).normalize(), t.clone().sub(a).normalize()).multiply(wq(A))); // swing the chain onto the target
	if (!child) {
		C.position.copy(C.parent.worldToLocal(end()));
		C.updateMatrixWorld(true);
	}
	if (cq) setWorldQ(C, cq);
}
// footIK(a, ground): feet follow uneven ground. ground = fn(x, z) -> y (terrain().userData.h), or meshes to raycast down onto.
// The clip's floor is the actor's own y; each foot keeps its clip height above the real ground under it, the hips drop to the lower foot,
// a two-bone solve bends each knee, and planted feet tilt to the slope.
export function footIK(a, ground) {
	const h =
		typeof ground === 'function'
			? ground
			: ground.userData?.h ||
				(() => {
					const r = new THREE.Raycaster(),
						d = v3(0, -1, 0),
						L = [].concat(ground);
					return (x, z) => {
						r.set(v3(x, 60, z), d);
						const hit = r.intersectObjects(L, true)[0];
						return hit ? hit.point.y : 0;
					};
				})();
	a.mixer.feet = { a, h };
	return a;
}
export function feetPose(m) {
	const { a: A, h } = m.feet,
		o = A.o,
		B = n => o.getObjectByName(n);
	A.g.updateMatrixWorld(true);
	const y0 = wp(A.g).y,
		hips = B('Body') || B('Hips'),
		legs = ['L', 'R'].map(s => [B('UpperLeg' + s), B('LowerLeg' + s), B('Foot' + s)]);
	const F = legs.map(([, , f]) => {
			const p = wp(f);
			return { p, e: p.y - y0, g: h(p.x, p.z) };
		}),
		drop = Math.min(...F.map(f => f.g - y0));
	const tips = legs.map(([, l, f]) => l.worldToLocal(wp(f))); // ankle on the shin, before the hips move
	touch(m, hips);
	const hp = wp(hips).add(v3(0, drop, 0));
	hips.position.copy(hips.parent.worldToLocal(hp));
	hips.updateMatrixWorld(true);
	const fwd = v3(0, 0, 1).applyQuaternion(wq(m.frames ? o : A.g));
	legs.forEach(([u, l, f], i) => {
		const { p, e, g } = F[i];
		ik2(m, u, l, f, v3(p.x, g + e, p.z), fwd, true, tips[i]);
		const k = 1 - sat(e / 0.08);
		if (k <= 0) return; // planted: tilt the foot to the ground normal (finite differences)
		const nrm = v3(h(p.x - 0.1, p.z) - h(p.x + 0.1, p.z), 0.2, h(p.x, p.z - 0.1) - h(p.x, p.z + 0.1)).normalize();
		setWorldQ(
			f,
			new THREE.Quaternion().slerpQuaternions(I, new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), nrm), k).multiply(wq(f))
		);
	});
}
