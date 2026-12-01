// lay(a, side, on, { spot, at, off, ... }): a's hand is laid on a thing or on somebody (or on a's own knee). The palm's real skin touches it, each finger bends
// until its own skin does, and the hand stays on that place of the skin while both move. The arm does what it can, the trunk helps.
//   on: a prop or an actor   spot: on a prop the point [x, y, z] (world, about); on a person a name of spots.js with its side: 'shoulderL', 'thighR', 'back' ...
//   at: s into the shot the hand starts to move (0 = lies there from the start)   off: s it leaves (default: never)   time: s the way takes
//   out: [x, y, z] the way the surface faces (prop; default up)   fingers: [x, y, z] where they point (default: forward)   elbow: true = the forearm lies on it too   still: the trunk does not help
import * as THREE from 'three';
import { Palm, propTris, Relief, Skin } from '../../modules/body/src/index.js';
import { solveSequence, turn, Upper } from '../../modules/hold/src/index.js';
import { check } from '../core/strict.js';
import { v3 } from '../core/util.js';
import { ik2, setWorldQ, touch, wp, wq } from './ik.js';
import { sceneOf } from './moments.js';
import { ease } from './sit_path.js';
import { frameOf, mean, spotOf } from './spots.js';

const OPTS = ['spot', 'at', 'off', 'time', 'out', 'fingers', 'elbow', 'still'];
export const skinOf = a => (a.mixer.skin ||= new Skin(a.o));
export const palmOf = (a, s) => ((a.mixer.palms ||= {})[s] ||= new Palm(a.o, s, a.o.scale.x, skinOf(a)));
export function lay(a, side, on, o = {}) {
	check('hand', side, ['R', 'L']);
	for (const k of Object.keys(o)) check('lay option', k, OPTS);
	const K = { at: 0, off: Infinity, time: 0.7, out: [0, 1, 0], fingers: null, ...o };
	if (!K.spot) throw new Error('lay: where? spot is missing');
	const L = { a, side, on, K, person: !!on.mixer },
		scene = sceneOf(a.g);
	if (L.person) {
		// where the one who touches stands, as the other sees it: fixed, so the hand does not turn while they move
		[a, on].forEach(x => x.g.updateMatrixWorld(true));
		const F = frameOf(on),
			d = wp(on.g).sub(wp(a.g)).setY(0);
		L.dir = a === on ? { f: -1, s: 0 } : { f: d.dot(F.f), s: d.dot(F.s) };
		spotOf(K.spot, on, v3(0, 0, 1)); // a wrong name fails now
	}
	add(scene, a, L);
	return L;
}
// everything that puts hands somewhere is worked out together, after everybody is posed: first every trunk and arm, then once more the arms alone, because the
// other one's trunk moved too. One pose has many solutions (an elbow can be up or down) and neighbouring frames must not pick different ones: each contact is
// first solved at one fixed moment, when it is there, and every frame starts from that and stays near it
export function add(scene, a, L) {
	const u = scene.userData,
		all = (u.laid ||= []);
	all.push(L);
	(a.mixer.laid ||= []).push(L);
	const run = (lt, key, first) => {
		for (const l of all) l.w = weight(l, lt);
		const on = [...new Set(all.map(l => l.a))]
			.filter(x => x.g.visible)
			.map(x => [x, all.filter(l => l.a === x && l.w > 0)])
			.filter(([, l]) => l.length);
		for (const [x, l] of on) pose(x, l, 0, key, first);
		// the arms once more where the other's trunk moved after them
		for (const [x, l] of on) if (l.some(y => y.on !== x && on.some(([z]) => z === y.on))) pose(x, l, 1, key, first);
	};
	// frame(T) poses the whole set at shot time T, without the hands
	u.lays ||= (t, lt, frame) => {
		const key = (t - lt).toFixed(4);
		if (all.every(l => !weight(l, lt))) return all.forEach(l => (l.w = 0));
		const todo = all.filter(l => !l.ref[key]);
		for (const T of new Set(todo.map(there))) {
			frame(T);
			run(T, key, { T });
		}
		todo.forEach(l => (l.ref[key] ||= new Float64Array(0)));
		if (todo.length) frame(lt);
		run(lt, key, null);
	};
	L.ref = {};
}
const there = ({ K }) => Math.min(K.at > 0 ? K.at + K.time : 0, K.off);
const weight = ({ K }, lt) => (K.at > 0 ? ease((lt - K.at) / K.time) : 1) * (K.off === Infinity ? 1 : ease((K.off + K.time - lt) / K.time));
// where the wrist must be and how the fingers are bent, now
export function target(L) {
	if (L.where) return L.where();
	const { a, side, on, K } = L,
		P = palmOf(a, side);
	if (!L.person) {
		L.tris ||= propTris(on);
		const n = v3(...K.out).normalize(),
			p = v3(...K.spot),
			f = K.fingers ? v3(...K.fingers) : frameOf(a).f;
		if (!L.fixed) {
			on.updateWorldMatrix(true, false);
			const g = put(P, L.tris, p, n, f, p.dot(n) + 0.06),
				M = on.matrixWorld.clone().invert();
			L.fixed = { p: g.p.clone().applyMatrix4(M), q: wq(on).invert().multiply(g.q), n, h: g.h, quats: g.quats };
		}
		on.updateWorldMatrix(true, false);
		return { ...L.fixed, p: L.fixed.p.clone().applyMatrix4(on.matrixWorld), q: wq(on).multiply(L.fixed.q) };
	}
	const F = frameOf(on),
		dir = F.f.clone().multiplyScalar(L.dir.f).addScaledVector(F.s, L.dir.s).normalize(),
		S = spotOf(K.spot, on, dir),
		tris = skinOf(on).tris(S.bones);
	const h = new Relief(tris, S.n).height(S.p);
	if (!Number.isFinite(h)) throw new Error(`lay: ${on.mixer.kind} has no skin at '${K.spot}'`);
	const top = S.p.clone().addScaledVector(S.n, h - S.p.dot(S.n));
	return { ...put(P, tris, top, mean(tris, top, S.n, 0.06), S.f), tris };
}
// the hand on a surface: the palm's middle over p, then down until the skin touches, then the fingers
export function put(P, tris, p, n, f, ceil) {
	const W = P.W,
		q = P.turn(f, n),
		keep = [W, ...P.bones()].map(b => [b, b.position.clone(), b.quaternion.clone()]),
		at = x => {
			W.position.copy(W.parent.worldToLocal(x.clone()));
			setWorldQ(W, q);
		};
	P.put([0, 0, 0, 0, 0]);
	const off = P.H.crease.clone().applyQuaternion(q.clone().multiply(P.rest.clone().invert())),
		x = p.clone().sub(off).addScaledVector(n, 0.05);
	at(x);
	for (let i = 0; i < 2; i++) {
		const l = P.lift(tris, n, ceil);
		if (l === null) throw new Error('lay: there is nothing under the hand there');
		x.addScaledVector(n, l);
		at(x);
	}
	const c = P.curl(tris, n),
		quats = P.quats(P.angles(c));
	for (const [b, bp, bq] of keep) {
		b.position.copy(bp);
		b.quaternion.copy(bq);
	}
	W.updateMatrixWorld(true);
	return { p: x, q, n, x: c, quats, h: p.dot(n) + 0.04 };
}
const AWAY = 0.07;
function pose(a, list, pass, key, first) {
	const m = a.mixer,
		B = n => a.o.getObjectByName(n);
	a.g.updateMatrixWorld(true);
	// both arms as soon as one of them ever touches something with the other: the same unknowns from the first frame to the last
	const sides = ['L', 'R'].filter(s => m.laid.some(l => l.side === s)),
		goals = {};
	for (const l of list) {
		const g = (l.now = target(l));
		// solved as if it were there; on the way the joints go from the clip to that, coming from a little above the place
		g.to = { p: g.p.clone().addScaledVector(g.n, AWAY * Math.sin(Math.PI * l.w)), q: g.q };
		goals[l.side] = { M: new THREE.Matrix4().compose(g.to.p, g.to.q, v3(1, 1, 1)), w: 1 };
	}
	if (!pass) {
		const U = (a.mixer.uppers ||= {}),
			u = (U[sides.join()] ||= new Upper(a.o, sides)),
			F = u.frame(),
			low = list.filter(l => l.K.elbow),
			still = list.some(l => l.K.still) ? 40 : 0,
			// the solved moments, as much of each as it is there now
			near = new Float64Array(u.d),
			r = solveSequence({
				n: 1,
				d: u.d,
				m: u.m + low.length + 6 + u.d,
				ends: false,
				smooth: u.smooth,
				iters: first ? 60 : 14,
				x: start(u, list, key, first, near),
				residual: (f, x, out) => {
					u.residual(F, goals, x, out);
					// the trunk stays where it is (still)
					for (let i = 0; i < 6; i++) out[u.m + low.length + i] = still * x[i];
					for (let i = 0; i < u.d; i++) out[u.m + low.length + 6 + i] = first ? 0 : (i < 6 ? 300 : 0.5) * (x[i] - near[i]);
					low.forEach((l, i) => {
						// the elbow as high over the surface as the forearm is thick
						const E = u.of('LowerArm' + l.side).elements;
						out[u.m + i] = (v3(E[12], E[13], E[14]).dot(l.now.n) - l.now.h) * 60 * l.w;
					});
				}
			});
		if (first) for (const l of list) if (there(l) === first.T) l.ref[key] = short(r.x.slice());
		const keep = [['Neck', 0.6], ...['L', 'R'].filter(s => !list.some(l => l.side === s)).map(s => ['UpperArm' + s, 1])].map(([n, w]) => [
			B(n),
			w,
			wq(B(n))
		]);
		u.bones.forEach((b, j) => {
			const w = j < 2 ? 1 : Math.max(0, ...list.filter(l => u.names[j].endsWith(l.side)).map(l => l.w));
			for (let k = j * 3; k < j * 3 + 3; k++) r.x[k] *= w;
			touch(m, b);
			b.quaternion.multiply(turn(r.x[j * 3], r.x[j * 3 + 1], r.x[j * 3 + 2], _q));
		});
		a.g.updateMatrixWorld(true);
		keep.forEach(([b, w, q]) => (touch(m, b), setWorldQ(b, wq(b).slerp(q, w))));
		a.g.updateMatrixWorld(true);
	}
	const F = frameOf(a),
		back = v3(0, -1, 0).addScaledVector(F.f, -0.6);
	for (const l of list) {
		const g = l.now,
			W = B('Wrist' + l.side);
		const p = wp(W).lerp(g.to.p, l.w ** 3),
			q = wq(W).slerp(g.to.q, l.w ** 3);
		ik2(m, B('UpperArm' + l.side), B('LowerArm' + l.side), W, p, back, false);
		setWorldQ(W, q);
		l.miss = wp(W).distanceTo(g.to.p);
		for (const n in g.quats) {
			const b = B(n);
			touch(m, b);
			if (!pass) (l.was ||= {})[n] = b.quaternion.clone();
			b.quaternion.copy(l.was[n]).slerp(g.quats[n], l.w);
		}
		if (!pass && l.miss > 0.02 && l.w === 1 && !l.told) {
			l.told = true;
			console.error(
				`lay: ${m.kind}'s ${l.side === 'L' ? 'left' : 'right'} arm is ${(l.miss * 100).toFixed(0)} cm too short for ${l.K.spot ?? 'this'}. Stand closer`
			);
		}
	}
	a.g.updateMatrixWorld(true);
}
// a turn the long way round is the same pose, but not the same way there
function short(x) {
	for (let i = 0; i < x.length; i += 3) {
		const a = Math.hypot(x[i], x[i + 1], x[i + 2]);
		if (a > Math.PI) for (let k = i; k < i + 3; k++) x[k] *= 1 - (2 * Math.PI) / a;
	}
	return x;
}
function start(u, list, key, first, near) {
	if (!first) {
		const sum = Math.max(
			1,
			list.reduce((s, l) => s + l.w, 0)
		);
		for (const l of list)
			l.ref[key].forEach((x, i) => {
				const n = u.names[Math.floor(i / 3)];
				near[i] += /^(Torso|Chest)$/.test(n) ? (l.w * x) / sum : n.endsWith(l.side) ? x : 0;
			});
	}
	return near.slice();
}
const _q = new THREE.Quaternion();
