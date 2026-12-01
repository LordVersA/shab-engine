import { check } from '../core/strict.js';
import * as THREE from 'three';
import { v3 } from '../core/util.js';
import { poseAt } from './drive.js';
import { grips, holdW } from './hands.js';

// handle(a, obj, [[at, 'R' | 'L' | 'both' | null], ...]): from `at` (s into the shot) the object rides in that hand (both = between the
// hands, turned with the chest); null = let go, it stays where it was. obj sits in the scene where you placed it until the first grab.
// Pure function of time: the grip offsets are found by posing the actor at each grab moment (cached).
// snap: [x,y,z] metres from the wrist in world axes for one hand (y -.2 = hangs below the fingers); upright: keeps it level instead of turning with the wrist, in the chest frame for 'both' = the object waits exactly where the hand will be at the first grab (put a table / crate under it),
// so it is picked up without a jump; for carrying from the start grab at 0. under: an object (table, crate) moved below that spot.
export function handle(a, obj, seq, { snap, under, upright, grip = true } = {}) {
	for (const [, side] of seq) if (side != null) check('hand', side, ['R', 'L', 'both']);
	if (grip) grips(a, lt => ({ R: holdW(seq, lt, 'R'), L: holdW(seq, lt, 'L') })); // fingers close on it (src: IK layer below)
	obj.updateMatrixWorld(true);
	(a.mixer.props ||= []).push({
		a,
		obj,
		seq: [...seq].sort((x, y) => x[0] - y[0]),
		rest: obj.matrixWorld.clone(),
		snap,
		under,
		upright,
		cache: {}
	});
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
export function props(m, t, lt) {
	const dt = t - lt;
	let moved = false;
	for (const P of m.props) {
		// per segment j: base[j] = object at the moment of seq[j]; off[j] = grip offset (hand^-1 * base)
		const key = dt.toFixed(4);
		if (P.cache[key]) continue;
		let rest = P.rest;
		const base = [rest],
			off = [],
			hp = [];
		P.seq.forEach(([at, h], j) => {
			if (h) {
				poseAt(m, at + dt, at);
				const H = handM(P.a, h);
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
			if (h) {
				poseAt(m, nx[0] + dt, nx[0]);
				base[j + 1] = handM(P.a, h).multiply(off[j]);
			} else base[j + 1] = base[j];
		});
		P.cache[key] = { base, off, rest, hp };
		moved = true;
		if (P.under) {
			const p = v3(0, 0, 0).setFromMatrixPosition(rest),
				u = P.under;
			u.position.set(p.x, 0, p.z);
			u.scale.setScalar(1);
			u.updateMatrixWorld(true);
			u.scale.setScalar(p.y / new THREE.Box3().setFromObject(u).max.y);
		} // support grows to meet the object's bottom
	}
	if (moved) poseAt(m, t, lt);
	for (const P of m.props) {
		const { base, off, rest, hp } = P.cache[dt.toFixed(4)],
			j = P.seq.findLastIndex(([at]) => lt >= at),
			h = j >= 0 && P.seq[j][1];
		let M = j < 0 ? rest : h ? handM(P.a, h).multiply(off[j]) : base[j];
		if (P.upright && h) {
			const q = new THREE.Quaternion(),
				sc = v3(0, 0, 0),
				p0 = v3(0, 0, 0);
			base[j].decompose(p0, q, sc);
			M = new THREE.Matrix4().compose(p0.sub(hp[j]).add(v3(0, 0, 0).setFromMatrixPosition(handM(P.a, h))), q, sc);
		} // hangs level from the hand (handle / bag / lantern)
		const o = P.obj;
		o.parent.updateMatrixWorld(true);
		new THREE.Matrix4().copy(o.parent.matrixWorld).invert().multiply(M).decompose(o.position, o.quaternion, o.scale);
	}
}
