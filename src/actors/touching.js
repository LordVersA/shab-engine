// Bodies against things and each other (hands: lay.js). Every frame is worked out from that frame's own pose and skin.
import * as THREE from 'three';
import { level, nearest, propTris, Relief } from '../../modules/body/src/index.js';
import { check } from '../core/strict.js';
import { v3 } from '../core/util.js';
import { ik2, setWorldQ, touch, wp, wq } from './ik.js';
import { add, lay, palmOf, put, skinOf } from './lay.js';
import { sceneOf } from './moments.js';
import { ease } from './sit_path.js';
import { frameOf } from './spots.js';

const TRUNK = /^(Hips|Abdomen|Torso|Chest|Shoulder[LR]|UpperArm[LR])$/,
	FRONT = /^(Abdomen|Torso|Chest|Hips)$/,
	opts = (what, o, list) => Object.keys(o).forEach(k => check(`${what} option`, k, list));
export const during = ({ at, off, time }, lt) =>
	(at > 0 ? ease((lt - at) / time) : 1) * (off === Infinity ? 1 : ease((off + time - lt) / time));
const B = (a, n) => a.o.getObjectByName(n);
// the body moved by d and turned by x about `axis` through `pivot`; the feet stay
function shift(a, d, axis, x, pivot, up = 0) {
	const m = a.mixer,
		legs = ['L', 'R'].map(s => ['UpperLeg', 'LowerLeg', 'Foot'].map(n => B(a, n + s))),
		feet = legs.map(([, l, f]) => [wp(f), l.worldToLocal(wp(f)), wq(f)]),
		b = B(a, 'Body'),
		q = new THREE.Quaternion().setFromAxisAngle(axis, x),
		p = wp(b).sub(pivot).applyQuaternion(q).add(pivot).add(d);
	[b, B(a, 'Abdomen')].forEach(o => touch(m, o));
	b.position.copy(b.parent.worldToLocal(p));
	setWorldQ(b, q.clone().multiply(wq(b)));
	if (up) setWorldQ(B(a, 'Abdomen'), new THREE.Quaternion().setFromAxisAngle(axis, -x * up).multiply(wq(B(a, 'Abdomen'))));
	legs.forEach(([u, l, f], i) => {
		ik2(m, u, l, f, feet[i][0], frameOf(a).f, false, feet[i][1]);
		setWorldQ(f, feet[i][2]);
	});
	a.g.updateMatrixWorld(true);
}
const state = a => ['Body', 'Abdomen', ...['L', 'R'].flatMap(s => ['UpperLeg' + s, 'LowerLeg' + s, 'Foot' + s])].map(n => [B(a, n), B(a, n).position.clone(), B(a, n).quaternion.clone()]); // prettier-ignore
const back = (a, S) => {
	for (const [b, p, q] of S) {
		b.position.copy(p);
		b.quaternion.copy(q);
	}
	a.g.updateMatrixWorld(true);
};
const contact = (a, c) => (a.mixer.touches ||= []).push(c);
// leanOn(a, thing, { way, at, off }): stands leaning with the back (or 'left' / 'right' shoulder, 'front') against a wall, a tree, a rail: tilts about the feet until
// the skin touches. Stand 10 - 30 cm away from it
export function leanOn(a, thing, o = {}) {
	opts('leanOn', o, ['way', 'at', 'off', 'time']);
	const K = { way: 'back', at: 0, off: Infinity, time: 0.9, ...o },
		C = { what: `leans on ${thing.name || 'it'}`, a, K, most: 0.004 };
	check('way', K.way, ['back', 'front', 'left', 'right']);
	thing.updateWorldMatrix(true, true);
	const tris = propTris(thing);
	C.gap = () => {
		const front = C.ceil;
		return C.map.low(skinOf(a).points(TRUNK), front);
	};
	contact(a, C);
	(sceneOf(a.g).userData.reach ||= []).push((t, sh) => {
		const w = during(K, sh.lt || 0);
		C.w = w;
		if (!w || !a.g.visible) return;
		a.g.updateMatrixWorld(true);
		const F = frameOf(a),
			dir = { back: F.f.clone().negate(), front: F.f.clone(), left: F.s.clone(), right: F.s.clone().negate() }[K.way],
			axis = v3(0, 1, 0).cross(dir),
			pivot = wp(B(a, 'FootL')).add(wp(B(a, 'FootR'))).multiplyScalar(0.5), // prettier-ignore
			S = state(a);
		if (!C.map) {
			C.map = new Relief(tris, dir.clone().negate());
			C.ceil = wp(B(a, 'Hips')).dot(C.map.n);
		}
		const go = x => (back(a, S), shift(a, v3(0, 0, 0), axis, x, pivot, 0.4)),
			x = level(x => (go(x), -0.004 - C.gap()), 0, 0.5, 11);
		C.far = x > 0.49;
		go(x * w);
		if (C.far && !C.told) {
			C.told = true;
			console.error(`leanOn: ${a.mixer.kind} is too far away to lean on it. Stand closer`);
		}
	});
	return a;
}
// hug(a, b, { at, off }): they come together until the chests touch, a's arms over b's back, b's lower down. Stand them face to face, 45 - 60 cm apart
export function hug(a, b, o = {}) {
	opts('hug', o, ['at', 'off', 'time']);
	const K = { at: 0, off: Infinity, time: 0.9, ...o },
		C = { what: 'hugs', a, K };
	[a, b].forEach(x => x.g.updateMatrixWorld(true));
	const d = wp(b.g).sub(wp(a.g)).setY(0).normalize(),
		D = [d, d.clone().negate()],
		gap = () => new Relief(skinOf(a).tris(FRONT), d).low(skinOf(b).points(FRONT));
	// how far apart the heads are, sideways or front to back; and the trunks, any way
	C.heads = () => {
		const A = skinOf(a).tris(/^Head$/),
			P = skinOf(b).points(/^Head$/);
		return Math.max(...[frameOf(b).s, d].map(n => new Relief(A, n).low(P)));
	};
	C.near = () => nearest(skinOf(b).points(FRONT), skinOf(a).tris(FRONT));
	C.gap = gap;
	contact(a, C);
	(sceneOf(a.g).userData.reach ||= []).push((t, sh) => {
		const w = during(K, sh.lt || 0);
		C.w = w;
		if (!w || !a.g.visible || !b.g.visible) return;
		[a, b].forEach(x => x.g.updateMatrixWorld(true));
		// heads pass each other: each a little to its own left
		const side = [a, b].map(x => frameOf(x).s.multiplyScalar(0.07 * w));
		const S = [a, b].map(state),
			go = x =>
				[a, b].forEach(
					(p, i) => (
						back(p, S[i]),
						shift(p, D[i].clone().multiplyScalar(x).add(side[i]), v3(0, 1, 0).cross(D[i]), 0.1 * w, wp(B(p, 'Body')))
					)
				);
		const x = level(x => (go(x), -0.012 - gap()), -0.05, 0.22, 11);
		go(x * w);
		// then the heads lean apart until they do not meet
		const necks = [a, b].map(p => B(p, 'Neck')),
			was = necks.map(wq),
			tilt = r => {
				necks.forEach(
					(n, i) => (touch([a, b][i].mixer, n), setWorldQ(n, new THREE.Quaternion().setFromAxisAngle(d, (i ? 1 : -1) * r).multiply(was[i])))
				);
				[a, b].forEach(p => p.g.updateMatrixWorld(true));
			},
			r = level(r => (tilt(r), C.heads() - 0.004), 0, 0.7, 9);
		tilt(r * w);
		if (C.heads() < 0 && w === 1 && !C.told2) {
			C.told2 = true;
			console.error(`hug: the heads of ${a.mixer.kind} and ${b.mixer.kind} meet (a hat?). Choose others`);
		}
		if (x > 0.215 && !C.told) {
			C.told = true;
			console.error(`hug: ${a.mixer.kind} and ${b.mixer.kind} stand too far apart. 45 - 60 cm`);
		}
	});
	const H = { ...K, at: K.at > 0 ? K.at + 0.1 : 0, still: true };
	for (const [x, y, n] of [[a, b, 'back'], [b, a, 'lowback']]) // prettier-ignore
		for (const [s, e] of [['R', 'L'], ['L', 'R']]) lay(x, s, y, { ...H, spot: n + e }); // prettier-ignore
}
// clasp(a, sa, b, sb, { at, off, way }): two hands hold each other. way 'side' = hand in hand, hanging between two who stand or walk side by side;
// 'front' = face to face at waist height, palm to palm. The two hands are fitted to each other once, on their skins, and then move as one
export function clasp(a, sa, b, sb, o = {}) {
	opts('clasp', o, ['at', 'off', 'time', 'way']);
	const K = { at: 0, off: Infinity, time: 0.7, way: 'side', ...o };
	[sa, sb].forEach(s => check('hand', s, ['R', 'L']));
	check('way', K.way, ['side', 'front']);
	const X = [a, b].map((x, i) => ({ a: x, side: [sa, sb][i], K, on: [b, a][i] }));
	let fit = null;
	// the pair's own frame: n from a's palm to b's, f the way the fingers point
	const frame = () => {
		const p = X.map(x => wp(B(x.a, 'UpperArm' + x.side))),
			n = p[1].clone().sub(p[0]).setY(0).normalize(),
			fw = X.map(x => frameOf(x.a).f),
			mid = p[0].clone().add(p[1]).multiplyScalar(0.5);
		let f;
		if (K.way === 'side') {
			// a's palm looks back, b's forward: arms that hang can do that
			f = v3(0, -1, 0);
			n.copy(fw[0].add(fw[1]).setY(0).normalize().negate());
			// arms that nearly hang
			const len = Math.min(...X.map(({ a: x, side }) => wp(B(x, 'UpperArm' + side)).distanceTo(wp(B(x, 'LowerArm' + side))) + wp(B(x, 'LowerArm' + side)).distanceTo(wp(B(x, 'Wrist' + side))))); // prettier-ignore
			mid.y -= 0.96 * Math.sqrt(Math.max(0.01, len ** 2 - p[0].distanceToSquared(p[1]) / 4)) + 0.04;
		} else {
			// palm to palm across the line between them
			f = n.clone();
			n.set(-f.z, 0, f.x).multiplyScalar(sa === 'R' ? -1 : 1);
			mid.y -= 0.2;
		}
		f.addScaledVector(n, -f.dot(n)).normalize();
		return new THREE.Matrix4().makeBasis(n, f.clone(), n.clone().cross(f)).setPosition(mid);
	};
	const solve = F => {
		const I = F.clone().invert(),
			n = v3(1, 0, 0).transformDirection(F),
			f = v3(0, 1, 0).transformDirection(F),
			p = v3(0, 0, 0).setFromMatrixPosition(F),
			[A, C] = X.map(x => palmOf(x.a, x.side)),
			turned = (v, d) => v.clone().applyAxisAngle(n, d),
			// across each other, so that the fingers pass the other hand's edge
			to = wp(B(X[1].a, 'UpperArm' + sb)).sub(wp(B(X[0].a, 'UpperArm' + sa))),
			tilt = K.way === 'side' ? 0.85 * Math.sign(n.clone().cross(f).dot(to)) : 0.7,
			fa = turned(f, tilt),
			fb = K.way === 'side' ? turned(f, -tilt) : turned(f.clone().negate(), -tilt);
		// b's hand flat at its place, then a's palm onto it; then each one's fingers round the other
		const W = C.W,
			off = C.H.crease.clone().applyQuaternion(C.turn(fb, n).multiply(C.rest.clone().invert())),
			keep = [W, ...C.bones(), A.W, ...A.bones()].map(b => [b, b.position.clone(), b.quaternion.clone()]);
		C.put([0, 0, 0, 0, 0]);
		const hb = { p: p.clone().sub(off), q: C.turn(fb, n) };
		const place = (P, h) => {
			P.W.position.copy(P.W.parent.worldToLocal(h.p.clone()));
			setWorldQ(P.W, h.q);
		};
		place(C, hb);
		const handTris = (x, re) => skinOf(x.a).tris(new RegExp(`^(Wrist|Index1|Middle1|Ring1|Pinky1${re})${x.side}$`)),
			ha = put(A, handTris(X[1], '|Index2|Middle2|Ring2|Pinky2'), p, n.clone().negate(), fa);
		place(A, ha);
		// fingers close until they touch, one hand after the other
		const all = x => skinOf(x.a).tris(new RegExp(`^(Wrist|Index.|Middle.|Ring.|Pinky.)${x.side}$`)),
			qa = A.wrap(all(X[1])),
			qb = C.wrap(all(X[0]));
		const rel = h => ({ p: h.p.clone().applyMatrix4(I), q: new THREE.Quaternion().setFromRotationMatrix(I).multiply(h.q) });
		const out = [
			{ ...rel(ha), n: v3(-1, 0, 0), quats: qa },
			{ ...rel(hb), n: v3(1, 0, 0), quats: qb }
		];
		for (const [b, bp, bq] of keep) {
			b.position.copy(bp);
			b.quaternion.copy(bq);
		}
		X.forEach(x => x.a.g.updateMatrixWorld(true));
		return out;
	};
	X.forEach((x, i) => {
		x.name = `${X[1 - i].a.mixer.kind}'s hand`;
		x.where = () => {
			const F = frame(),
				Q = new THREE.Quaternion().setFromRotationMatrix(F);
			fit ||= solve(F);
			const g = fit[i];
			return { p: g.p.clone().applyMatrix4(F), q: Q.clone().multiply(g.q), n: g.n.clone().applyQuaternion(Q), quats: g.quats };
		};
		add(sceneOf(a.g), x.a, x);
	});
}
