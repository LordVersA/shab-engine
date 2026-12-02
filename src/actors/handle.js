import { check } from '../core/strict.js';
import * as THREE from 'three';
import { v3 } from '../core/util.js';
import { aside } from './aside.js';
import { poseAt } from './drive.js';
import { grips, holdW } from './hands.js';

// handle(a, obj, [[at, 'R' | 'L' | 'both' | null], ...]): from `at` (s into the shot) the object rides in that hand (both = between the
// hands, turned with the chest); null = let go, it stays where it was. obj sits in the scene where you placed it until the first grab.
// Pure function of time: the grip offsets are found by posing the actor at each grab moment (cached).
// snap: [x,y,z] metres from the wrist in world axes for one hand (y -.2 = hangs below the fingers); upright: keeps it level instead of turning with the wrist, in the chest frame for 'both' = the object waits exactly where the hand will be at the first grab (put a table / crate under it),
// so it is picked up without a jump; for carrying from the start grab at 0. under: an object (table, crate) moved below that spot.
export function handle(a, obj, seq, { snap, under, upright, grip = true } = {}) {
	for (const [, side] of seq) if (side != null) check('hand', side, ['R', 'L', 'both']);
	seq = [...seq].sort((x, y) => x[0] - y[0]);
	if (grip) grips(a, lt => ({ R: holdW(seq, lt, 'R'), L: holdW(seq, lt, 'L') })); // fingers close on it (src: IK layer below)
	obj.updateWorldMatrix(true, false);
	(a.mixer.props ||= []).push({ a, obj, seq, rest: obj.matrixWorld.clone(), snap, under, upright, cache: {} });
	return a;
}
export const handM = (a, h) => {
	const o = a.o;
	o.updateMatrixWorld(true);
	if (h !== 'both') {
		const w = o.getObjectByName('Wrist' + h);
		return new THREE.Matrix4().compose(w.getWorldPosition(v3(0, 0, 0)), w.getWorldQuaternion(new THREE.Quaternion()), v3(1, 1, 1));
	}
	const l = o.getObjectByName('WristL').getWorldPosition(v3(0, 0, 0)),
		r = o.getObjectByName('WristR').getWorldPosition(v3(0, 0, 0));
	return new THREE.Matrix4().compose(
		l.add(r).multiplyScalar(0.5),
		o.getObjectByName('Chest').getWorldQuaternion(new THREE.Quaternion()),
		v3(1, 1, 1)
	);
};
const heldMatrix = (P, H, base, off, hp) => {
	if (!P.upright) return H.multiply(off);
	const delta = v3(0, 0, 0).setFromMatrixPosition(H).sub(hp);
	return base.clone().setPosition(delta.add(v3(0, 0, 0).setFromMatrixPosition(base)));
};
export function props(m, t, lt) {
	const dt = t - lt,
		key = dt.toFixed(4);
	let moved = false;
	for (const P of m.props) {
		// per segment j: base[j] = object at the moment of seq[j]; off[j] = grip offset (hand^-1 * base)
		if (P.cache[key]) continue;
		let rest = P.rest;
		const base = [rest],
			off = [],
			hp = [],
			atHand = (at, h) => {
				poseAt(m, at + dt, at);
				if (!m.sits) return handM(P.a, h);
				return aside(P.a, () => {
					for (const seat of m.sits) seat.poseAt(at);
					return handM(P.a, h);
				});
			};
		P.seq.forEach(([at, h], j) => {
			if (h) {
				const H = atHand(at, h);
				if (P.snap && !off.length) {
					const q = new THREE.Quaternion(),
						sc = v3(0, 0, 0);
					base[j].decompose(v3(0, 0, 0), q, sc);
					base[j] = new THREE.Matrix4().compose(
						h === 'both' ? v3(...P.snap).applyMatrix4(H) : v3(...P.snap).add(v3(0, 0, 0).setFromMatrixPosition(H)),
						q,
						sc
					);
					if (!j) rest = base[0];
				}
				hp[j] = v3(0, 0, 0).setFromMatrixPosition(H);
				off[j] = H.invert().multiply(base[j]);
			}
			const nx = P.seq[j + 1];
			if (!nx) return;
			base[j + 1] = h ? heldMatrix(P, atHand(nx[0], h), base[j], off[j], hp[j]) : base[j];
		});
		P.cache[key] = { base, off, rest, hp };
		moved = true;
	}
	if (moved) poseAt(m, t, lt);
	for (const P of m.props) {
		const { base, off, rest, hp } = P.cache[key],
			j = P.seq.findLastIndex(([at]) => lt >= at),
			h = j >= 0 && P.seq[j][1];
		if (P.under && P.supportKey !== key) {
			const p = v3(0, 0, 0).setFromMatrixPosition(rest),
				u = P.under;
			u.position.set(p.x, 0, p.z);
			u.scale.setScalar(1);
			u.updateMatrixWorld(true);
			u.scale.setScalar(p.y / new THREE.Box3().setFromObject(u).max.y);
			P.supportKey = key;
		} // support grows to meet the object's bottom
		const M = j < 0 ? rest : h ? heldMatrix(P, handM(P.a, h), base[j], off[j], hp[j]) : base[j];
		const o = P.obj;
		o.parent.updateMatrixWorld(true);
		new THREE.Matrix4().copy(o.parent.matrixWorld).invert().multiply(M).decompose(o.position, o.quaternion, o.scale);
	}
}
