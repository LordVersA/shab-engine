// sit(a, seat, { at, stand, ... }): a really sits on seat (any prop). The seat, its edge and its backrest are found on the mesh; hips, thighs and back are
// put on it with the drawn skin, the soles on the floor. The way in and out is solved too: one foot stays, the weight is brought over the feet, nothing slides.
//   at: s into the shot the person begins to sit down (0 = sits from the start)   stand: s the person begins to get up (default: never)
//   spot: [x, z] or [x, y, z] over the seat (default: its middle; give y to pick a level, as on a picnic table)   face: yaw, degrees (default: the seat's own +z)
//   pose: the clip one sits with   time: s it takes   soft: how deep one sinks in, metres (cushions, beds: the mesh gives way too)
//   forward: sits further from the back, metres   back: false = does not lean on it
// Returns { a, stand: [x, y, z], face }: where one stands before and after; a path that brings the person there ends so: walkPath(a, [..., S.stand], { face: S.face }).
import * as THREE from 'three';
import { propTris } from '../../modules/body/src/index.js';
import { check } from '../core/strict.js';
import { D } from '../core/units.js';
import { shown, v3 } from '../core/util.js';
import { aside } from './aside.js';
import { clipOf } from './cast.js';
import { dent } from './dent.js';
import { setWorldQ, touch, wp, wq } from './ik.js';
import { sceneOf } from './moments.js';
import { ease, SEAT, SitPath } from './sit_path.js';

const OPTS = ['at', 'stand', 'spot', 'face', 'pose', 'time', 'soft', 'forward', 'back'];
export function sit(a, seat, o = {}) {
	for (const k of Object.keys(o)) check('sit option', k, OPTS);
	const K = { at: 0, stand: Infinity, pose: 'Sitting_Idle_Loop', time: 1.8, soft: 0, forward: 0, back: true, ...o },
		kind = a.mixer.kind;
	if (!Number.isFinite(K.at) || !(Number.isFinite(K.stand) || K.stand === Infinity) || !Number.isFinite(K.time) || K.time < 0)
		throw new Error('sit: invalid at, stand or transition time');
	if (K.stand < (K.at > 0 ? K.at + K.time : 0)) throw new Error(`sit: gets up (${K.stand}) before sitting`);
	seat.updateWorldMatrix(true, true);
	const box = new THREE.Box3().setFromObject(seat),
		mid = box.getCenter(v3(0, 0, 0)),
		s = K.spot || [mid.x, mid.z],
		spot = v3(s[0], 0, s[s.length - 1]),
		yaw = K.face != null ? K.face * D : Math.atan2(...['x', 'z'].map(e => v3(0, 0, 1).applyQuaternion(wq(seat))[e])),
		clip = n => clipOf(kind, n),
		P = aside(a, () => {
			const path = new SitPath(
				a,
				propTris(seat),
				{ idle: clip('Idle_Loop'), in: clip('Sitting_Enter'), sit: clip(K.pose), out: clip('Sitting_Exit') },
				{ spot, near: s.length > 2 ? s[1] : null, face: yaw, floor: wp(a.g).y, K }
			);
			if (K.soft) path.under = path.seated(SEAT);
			return path;
		}),
		facing = v3(0, 0, 1).applyQuaternion(P.home.q),
		S = { a, seat, K, P, stand: P.home.p.toArray(), face: Math.atan2(facing.x, facing.z) };
	if (K.soft) S.dent = dent(seat, P.under, P.seat);
	S.poseAt = lt => apply(S, lt, true);
	a.g.position.copy(P.home.p);
	a.g.quaternion.copy(P.home.q);
	a.g.updateMatrixWorld(true);
	(a.mixer.sits ||= []).push(S);
	// Set the supporting pose before carries and reaches place the hands, regardless of registration order.
	(sceneOf(a.g).userData.reach ||= []).unshift((t, sh) => {
		if (shown(a.g)) apply(S, sh.lt || 0);
		else S.dent?.(0);
	});
	return S;
}
// where in it the person is: 0 not yet, 'in', 'sit', 'out'; u = how far
export function phase({ K }, lt) {
	if (K.at > 0 && lt < K.at) return ['', 0];
	if (K.at > 0 && lt < K.at + K.time) return ['in', (lt - K.at) / K.time];
	if (lt < K.stand) return ['sit', 1];
	if (lt < K.stand + K.time) return ['out', (lt - K.stand) / K.time];
	return ['', 0];
}
const FADE = 0.3;
function apply(S, lt, sampling = false) {
	const { a, K, P } = S,
		m = a.mixer,
		[dir, u] = phase(S, lt);
	if (!sampling) {
		S.now = dir;
		S.dent?.(P.sink(dir, u));
	}
	if (!dir) return;
	// the clips play on top of whatever the person did before: first what was, then more and more the clip
	const fade = Math.min(FADE, K.time / 2),
		w = dir === 'in' ? ease((u * K.time) / fade) : dir === 'out' ? ease(((1 - u) * K.time) / fade) : 1,
		c = P.clips[dir],
		head = ['Neck', 'Head'].map(n => a.o.getObjectByName(n)),
		gaze = m.gaze && head.map(wq);
	if (dir === 'sit') c.put(m, (lt - (K.at > 0 ? K.at + K.time : 0)) % c.dur);
	else {
		c.put(m, u * c.dur, w);
		// a sitting clip that is under way ends where the getting up begins
		if (dir === 'out' && u * K.time < fade)
			P.clips.sit.put(m, (K.stand - (K.at > 0 ? K.at + K.time : 0)) % P.clips.sit.dur, 1 - ease((u * K.time) / fade));
	}
	a.g.updateMatrixWorld(true);
	P.apply(m, dir === 'sit' ? P.S : P.frame(dir, u));
	if (gaze) head.forEach((b, i) => (touch(m, b), setWorldQ(b, gaze[i])));
	a.g.updateMatrixWorld(true);
}
