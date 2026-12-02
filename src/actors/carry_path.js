// Where a carried object is, and how far the hands are closed, at any moment. All of it follows from the keys of carry().
import * as THREE from 'three';
import { sat } from '../core/math.js';
import { v3 } from '../core/util.js';
import { wp } from './ik.js';

const UP = new THREE.Vector3(0, 1, 0),
	ease = x => {
		x = sat(x);
		return x * x * x * (x * (6 * x - 15) + 10);
	};
export const body = a => {
	const L = wp(a.o.getObjectByName('UpperArmL')),
		R = wp(a.o.getObjectByName('UpperArmR')),
		r = L.clone().sub(R).setY(0).normalize(),
		c = L.add(R).multiplyScalar(0.5);
	// x to the actor's left, z forward, origin between the shoulders
	return { c, q: new THREE.Quaternion().setFromAxisAngle(UP, Math.atan2(-r.z, r.x)) };
};
export const mix = (A, B, w) => ({ p: A.p.clone().lerp(B.p, w), q: A.q.clone().slerp(B.q, w) });
// K: the options of carry() with their defaults
export const times = K => ({
	start: K.grab - K.reach,
	closed: K.grab - 0.05,
	up: K.grab + K.lift,
	down: K.drop - K.lift,
	end: K.drop + K.reach
});
// the object's place: rest -> in the arms -> put down. `arms` = where the arms carry it at this moment
export function objectAt(K, lt, rest, arms, put) {
	const had = K.grab <= 0;
	if (!had && lt <= K.grab) return rest;
	if (lt >= K.drop) return put;
	const T = times(K),
		pause = Math.min(0.08, K.lift / 2),
		up = had ? 1 : ease((lt - K.grab - pause) / (K.lift - pause)),
		down = K.drop === Infinity ? 0 : ease((lt - T.down) / (K.lift - pause)),
		o = mix(mix(rest, arms, up), put, down);
	// straight up before it goes sideways: it leaves the table without scraping along it
	const arc = (w, A) => Math.sin(Math.PI * w) * 0.25 * Math.max(0, 0.16 - Math.max(0, arms.p.y - A.p.y));
	o.p.y += arc(up, rest) + (down > 0 ? arc(down, put) : 0);
	return o;
}
// per hand: follow = how much the wrist belongs to the hold, away = how far back along the approach (0-1), close = fingers (0 open, 1 round it),
// hand = how much the fingers belong to the hold at all
export function handAt(K, lt) {
	const T = times(K),
		out = K.drop === Infinity ? -1 : lt - K.drop,
		a = ease((lt - T.start) / (K.reach * 0.8)),
		b = ease(out / K.reach),
		fist = ease(1 + (lt - K.grab) / 0.2),
		approach = K.reach * 0.45;
	return {
		follow: K.grab <= 0 && lt < K.drop ? 1 : a * (1 - b),
		away:
			K.grab <= 0 && out < 0
				? 0
				: Math.max(
						1 - ease((lt - K.grab + approach) / (approach - Math.min(0.1, approach / 2))),
						out > 0 ? ease((out - 0.12) / (K.reach * 0.5)) : 0
					),
		close: K.grab <= 0 && out < 0 ? 1 : fist * (1 - ease(out / 0.18)),
		hand: K.grab <= 0 && out < 0 ? 1 : ease((lt - T.start) / (K.reach * 0.5)) * (1 - ease((out - 0.15) / (K.reach * 0.6)))
	};
}
// where the arms carry it. at 'side': under the hand of the clip; else [x, y, z] from the middle of the shoulders (x to the actor's left, z forward)
export function armsAt(K, a, grip, side) {
	const B = body(a),
		q = B.q.clone().multiply(K.turnQ);
	if (K.at !== 'side')
		return {
			p: v3(...K.at)
				.applyQuaternion(B.q)
				.add(B.c),
			q
		};
	const w = wp(a.o.getObjectByName('Wrist' + side));
	// a little clear of the leg, as with anything that has a size
	w.add(v3((side === 'L' ? 1 : -1) * K.clear, 0, 0).applyQuaternion(B.q));
	return { p: w.sub(v3(...grip.p).applyQuaternion(q)), q };
}
