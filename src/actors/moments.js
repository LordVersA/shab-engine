import { bone, check } from '../core/strict.js';
import * as THREE from 'three';
import { smooth } from '../core/math.js';
import { shown, v3 } from '../core/util.js';
import { reachPosture } from './reach_posture.js';
import { grips, hands } from './hands.js';
import { ik2, setWorldQ, touch, wp, wq } from './ik.js';

// ---- two-person moments. These run after every actor is posed (scene.userData.reach, called by the engine's draw),
// because one actor's hand goes to another actor's body.
export const sceneOf = o => {
	while (o.parent) o = o.parent;
	return o;
};
export const where = (q, t, sh) => (typeof q === 'function' ? v3(...q(t, sh)) : q.isObject3D ? wp(q) : v3(...q));
// reach(a, 'R' | 'L', target, at, len, { fade, grip }): the arm goes to target (point / Object3D / fn(t, sh) -> [x,y,z]) from `at` s,
// holds `len` s (Infinity = stays), easing in and out over `fade` s; grip 0-1 closes the fingers. The wrist goes to the target (the palm is ~8 cm past it).
export function reach(a, side, target, at, len = Infinity, { fade = 0.45, grip = 0 } = {}) {
	check('hand', side, ['R', 'L']);
	bone(a, 'Wrist' + side);
	const W = lt => smooth((lt - at) / fade) * smooth((at + len - lt) / fade);
	if (grip) grips(a, lt => ({ [side]: W(lt) * grip }));
	(sceneOf(a.g).userData.reach ||= []).push((t, sh) => {
		const w = W(sh.lt || 0);
		if (!w || !a.g.visible) return;
		reachArm(a, side, target, t, sh, w);
	});
	return a;
}
function reachArm(a, side, target, t, sh, weight) {
	a.g.updateMatrixWorld(true);
	const B = n => a.o.getObjectByName(n + side),
		wrist = B('Wrist'),
		goal = wp(wrist).lerp(where(target, t, sh), weight),
		back = v3(0, -1, -1).applyQuaternion(wq(a.mixer.frames ? a.o : a.g));
	ik2(a.mixer, B('UpperArm'), B('LowerArm'), wrist, goal, back, false);
}
// reachFor(a, side, target, contact, { time, hold, grip }): contact is when the wrist arrives, in shot seconds.
// Preparation starts time seconds earlier. After hold seconds the arm releases and the body eases back to the clip.
export function reachFor(a, side, target, contact, { time = 0.9, hold = Infinity, grip = 0 } = {}) {
	check('hand', side, ['R', 'L']);
	if (!Number.isFinite(contact) || !Number.isFinite(time) || time <= 0 || (hold !== Infinity && (!Number.isFinite(hold) || hold < 0)))
		throw new Error('reachFor: expected a finite contact time, positive duration and nonnegative hold');
	if (!Number.isFinite(grip) || grip < 0 || grip > 1) throw new Error('reachFor: grip must be between 0 and 1');
	const posture = reachPosture(a, side);
	const release = lt => smooth(1 - (lt - contact - hold) / (time * 0.62));
	if (grip) grips(a, lt => ({ [side]: grip * smooth(1 + (lt - contact) / (time * 0.22)) * release(lt) }));
	(sceneOf(a.g).userData.reach ||= []).push((t, sh) => {
		const lt = sh.lt || 0,
			phase = 1 + (lt - contact) / time,
			weight = release(lt);
		if (phase <= 0 || !weight || !shown(a.g)) return;
		const point = where(target, t, sh);
		posture(point, phase, weight);
		const arm = smooth((phase - 0.38) / 0.62) * weight;
		if (arm) reachArm(a, side, point, t, sh, arm);
	});
	return a;
}
export const chest = a => wp(a.o.getObjectByName('Chest'));
// handshake(a, b, at, len): right hands meet between them at waist height and pump twice a second.
// The arms are short (~.4 m): stand the pair ~.6 m apart (chest to chest).
export function handshake(a, b, at, len = 1.6) {
	const meet = (s, t, sh) => {
		const p = chest(a),
			q = chest(b),
			mid = p.clone().add(q).multiplyScalar(0.5),
			dir = q.clone().sub(p).setY(0).normalize(),
			lt = (sh.lt || 0) - at;
		mid.y -= 0.22;
		mid.y += 0.035 * Math.sin(lt * 2 * Math.PI * 2.2) * smooth((lt - 0.45) / 0.2) * smooth((len - 0.3 - lt) / 0.2);
		return mid.addScaledVector(dir, s * 0.075).toArray();
	};
	reach(a, 'R', (t, sh) => meet(-1, t, sh), at, len, { grip: 0.9 });
	reach(b, 'R', (t, sh) => meet(1, t, sh), at, len, { grip: 0.9 });
}
// onShoulder(a, side, b, bSide, at, len): a lays a hand on top of b's shoulder (and it follows b)
export function onShoulder(a, side, b, bSide, at, len = Infinity) {
	reach(
		a,
		side,
		() => {
			const s = b.o.getObjectByName('Shoulder' + bSide),
				u = b.o.getObjectByName('UpperArm' + bSide),
				p = wp(s).lerp(wp(u), 0.6);
			return p
				.add(v3(0, 0.09, 0))
				.addScaledVector(chest(a).sub(p).setY(0).normalize(), 0.07)
				.toArray();
		},
		at,
		len,
		{ grip: 0.35 }
	);
}
// palmTo(a, side, c, F, P, w): the hand's palm lies on point c, fingers along F, palm facing P (the wrist is worked out from the hand's own bones)
export function palmTo(a, side, c, F, P, w) {
	if (w <= 0) return;
	const B = n => a.o.getObjectByName(n + side),
		W = B('Wrist');
	W.updateMatrixWorld(true);
	const at = n => W.worldToLocal(wp(B(n))),
		f = at('Middle2'),
		x = at('Pinky2').sub(at('Index2')),
		len = wp(B('Middle2')).distanceTo(wp(W));
	f.normalize();
	const p = f.clone().cross(x).normalize();
	if (side === 'L') p.negate();
	const Y = P.clone().addScaledVector(F, -P.dot(F)).normalize(),
		Q = (u, v) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(u, v, u.clone().cross(v)));
	const q = Q(F.clone(), Y).multiply(Q(f, p).invert()),
		goal = c
			.clone()
			.addScaledVector(F, -len * 0.65)
			.addScaledVector(Y, -0.025),
		back = v3(0, -1, -1).applyQuaternion(wq(a.mixer.frames ? a.o : a.g));
	ik2(a.mixer, B('UpperArm'), B('LowerArm'), W, wp(W).lerp(goal, w), back, false);
	setWorldQ(W, wq(W).slerp(q, w));
	a.g.updateMatrixWorld(true);
}
// pass(obj, a, b, at): a holds obj from the start and hands it to b at `at` s into the shot; b brings it to the body and keeps it.
// The object leads (a's body -> halfway -> b's body) and the palms are put on its surface every frame, so it can't float: wherever it was placed doesn't matter.
// a: right palm under it (both hands on the sides when it is wider than 20 cm). b: both hands on the sides (one when it is under 10 cm). hang: carried by its handle (lantern, bag, bucket), right hand to right hand. Stand them face to face, chests .7-.8 m apart.
export function pass(obj, a, b, at, { hang = false } = {}) {
	obj.updateMatrixWorld(true);
	const keep = obj.rotation.clone();
	obj.rotation.set(0, 0, 0);
	obj.updateMatrixWorld(true);
	const bx = new THREE.Box3().setFromObject(obj),
		h = bx.getSize(v3(0, 0, 0)).multiplyScalar(0.5),
		mid = bx.getCenter(v3(0, 0, 0)).sub(wp(obj));
	obj.rotation.copy(keep);
	const wide = !hang && h.x > 0.1,
		two = !hang && h.x > 0.05,
		ha = wide ? ['R', 'L'] : ['R'],
		hb = two ? ['R', 'L'] : ['R'],
		up = v3(0, 1, 0);
	hands(a, [
		[0, wide ? 'both' : 'R', hang ? 'hold' : 'flat'],
		[at + 0.2, wide ? 'both' : 'R', null]
	]);
	hands(b, [[hang ? at - 0.15 : at - 0.6, two ? 'both' : 'R', hang ? 'hold' : 'face']]);
	const frame = x => {
		const L = wp(x.o.getObjectByName('UpperArmL')),
			R = wp(x.o.getObjectByName('UpperArmR')),
			right = R.clone().sub(L).setY(0).normalize();
		return { c: L.add(R).multiplyScalar(0.5), right, fwd: up.clone().cross(right) };
	};
	const lean = (x, k) => {
		for (const n of ['Torso', 'Chest']) {
			const o = x.o.getObjectByName(n);
			if (!o || k <= 0) continue;
			touch(x.mixer, o);
			setWorldQ(o, new THREE.Quaternion().setFromAxisAngle(up.clone().cross(frame(x).fwd).normalize(), 0.06 * k).multiply(wq(o)));
		}
		x.g.updateMatrixWorld(true);
	};
	(sceneOf(a.g).userData.reach ||= []).push((t, sh) => {
		if (!a.g.visible) return;
		const lt = sh.lt || 0,
			E = (from, d) => smooth((lt - from) / d),
			out = E(at - 0.8, 0.65),
			take = E(at + 0.25, 0.8),
			wa = 1 - E(at + 0.15, 0.5),
			wb = E(at - 0.6, 0.5);
		a.g.updateMatrixWorld(true);
		b.g.updateMatrixWorld(true);
		lean(a, out * (1 - E(at + 0.2, 0.6)));
		lean(b, wb * (1 - take));
		const A = frame(a),
			B = frame(b),
			d = B.c.clone().sub(A.c).setY(0),
			gap = d.length();
		d.normalize();
		if (!pass.warned && out > 0.9 && take < 0.1 && (gap < 0.62 || gap > 0.86)) {
			pass.warned = 1;
			console.error(`pass(): the shoulders are ${gap.toFixed(2)} m apart, should be .7-.8`);
		}
		const home = (X, o) =>
				X.c
					.clone()
					.addScaledVector(X.fwd, 0.17 + h.z)
					.addScaledVector(X.right, o)
					.add(v3(0, y, 0)),
			y = hang ? -0.28 - h.y : wide ? -0.24 : h.y - 0.28,
			meet = A.c
				.clone()
				.lerp(B.c, hang ? 0.5 : 0.4)
				.add(v3(0, hang ? -0.2 - h.y : wide ? -0.22 : h.y - 0.26, 0));
		const c = home(A, hang ? 0.2 : wide ? 0 : 0.07)
				.lerp(meet, out)
				.lerp(home(B, hang ? 0.22 : two || wide ? 0 : 0.1), take),
			f = A.fwd.clone().lerp(d, out).lerp(B.fwd.clone().negate(), take).setY(0).normalize(),
			r = f.clone().cross(up);
		const q = new THREE.Quaternion().setFromAxisAngle(up, Math.atan2(f.x, f.z));
		obj.parent.updateMatrixWorld(true);
		obj.position.copy(obj.parent.worldToLocal(c.clone().sub(mid.clone().applyQuaternion(q))));
		obj.quaternion.copy(obj.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(q));
		const on = (x, s, sgn, F, k, w) => {
			const n = r.clone().multiplyScalar(sgn * (s === 'R' ? 1 : -1));
			palmTo(
				x,
				s,
				c
					.clone()
					.addScaledVector(n, h.x + 0.1 * (1 - w))
					.addScaledVector(F, k),
				F,
				n.negate(),
				w
			);
		}; // from the side, coming in from outside
		const top = (x, F, w) =>
			palmTo(
				x,
				'R',
				c
					.clone()
					.add(v3(0, h.y * 0.97 + 0.08 * (1 - w), 0))
					.addScaledVector(F, -0.04),
				F,
				v3(0, -1, 0),
				w
			);
		if (hang) {
			top(a, f.clone(), wa);
			top(b, f.clone().negate(), wb);
			return;
		}
		if (wide) ha.forEach(s => on(a, s, 1, f.clone(), -h.z * 0.5, wa));
		else palmTo(a, 'R', c.clone().add(v3(0, -h.y - 0.1 * (1 - wa), 0)), f.clone(), up.clone(), wa);
		hb.forEach(s => on(b, s, -1, f.clone().negate(), -h.z * (wide ? 0.5 : 0), wb));
	});
}
