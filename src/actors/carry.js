// carry(a, obj, name, { grab, drop, ... }): a really holds obj. The grips are solved beforehand on the real hand and the real prop (modules/hold,
// modules/hold/tools/bake.mjs; `name` is a hold of the project's holds.js), the whole reach - lift - carry - put down is solved at once over time, and
// every frame the wrists are put exactly where the grips say. The object leads, the arms follow, so it cannot float or slide in the hand.
//   grab: s into the shot (0 = holds it from the start; else it waits where you placed it)   drop: s into the shot it is let go (default: never)
//   wholeBody: anticipate a timed pickup with the head and trunk, then ease back during the lift
//   at: where it is carried: [x, y, z] from the middle of the shoulders (x to the actor's left, z forward), or 'side' = hanging by the clip's hand
//   turn: [x, y, z] degrees, how it is turned against the body while carried (default: as it stood when you placed it, upright if held from the start)   to: { pos, rot } where it is put down (default: where it was)
import * as THREE from 'three';
import { Upper, solveSequence, turn } from '../../modules/hold/src/index.js';
import { smooth } from '../core/math.js';
import { reachPosture } from './reach_posture.js';
import { check, unknown } from '../core/strict.js';
import { D } from '../core/units.js';
import { v3 } from '../core/util.js';
import { aside } from './aside.js';
import { armsAt, body, handAt, mix, objectAt, times } from './carry_path.js';
import { poseAt } from './drive.js';
import { ik2, setWorldQ, touch, wp, wq } from './ik.js';
import { sceneOf } from './moments.js';

export const HOLDS = {}; // name -> { size, who: { kind: [{ R: grip, L: grip }, ...] } }, filled by assets/load.js
const FPS = 30;
const OPTS = ['grab', 'drop', 'reach', 'lift', 'at', 'turn', 'to', 'clear', 'way', 'wholeBody'];
export function carry(a, obj, name, o = {}) {
	if (o.wholeBody !== undefined && typeof o.wholeBody !== 'boolean') throw new Error('carry: wholeBody must be a boolean');
	for (const k of Object.keys(o)) check('carry option', k, OPTS);
	const K = { grab: 0, drop: Infinity, reach: 0.7, lift: 0.6, at: 'side', turn: null, clear: 0.05, way: null, ...o },
		kind = a.mixer.kind;
	if (!Object.hasOwn(HOLDS, name)) throw new Error(`carry: ${unknown('hold', name, Object.keys(HOLDS))}. Run modules/hold/tools/bake.mjs`);
	const ways = HOLDS[name].who[kind];
	if (!ways) throw new Error(`carry: hold '${name}' is not solved for ${kind}. Add it to 'who' and run modules/hold/tools/bake.mjs`);
	if (K.way != null && (!Number.isInteger(K.way) || !ways[K.way])) throw new Error(`carry: '${name}' has no grip option ${K.way}`);
	if (![K.reach, K.lift].every(x => Number.isFinite(x) && x > 0))
		throw new Error('carry: reach and lift must be positive finite durations');
	if (!Number.isFinite(K.grab) || !(Number.isFinite(K.drop) || K.drop === Infinity)) throw new Error('carry: invalid grab or drop time');
	const size = sizeOf(obj),
		was = HOLDS[name].size;
	if (was.some((s, i) => Math.abs(s - size[i]) > 0.01 * Math.max(...was)))
		throw new Error(
			`carry: '${name}' was solved for a prop of ${was.map(x => x.toFixed(2))} m, this one is ${size.map(x => x.toFixed(2))}. Bake it again`
		);
	if (K.drop < (K.grab <= 0 ? K.lift : K.grab + 2 * K.lift))
		throw new Error(`carry: '${name}' is dropped before it is lifted (grab ${K.grab}, drop ${K.drop}, lift ${K.lift})`);
	obj.updateWorldMatrix(true, false);
	a.g.updateWorldMatrix(true, true);
	K.turnQ =
		K.turn || K.grab <= 0
			? new THREE.Quaternion().setFromEuler(new THREE.Euler(...(K.turn || [0, 0, 0]).map(x => x * D)))
			: body(a).q.invert().multiply(wq(obj));
	const rest = { p: wp(obj), q: wq(obj) },
		put = K.to
			? { p: v3(...K.to.pos), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(...(K.to.rot || [0, 0, 0]).map(x => x * D))) }
			: { p: rest.p.clone(), q: rest.q.clone() },
		sides = ['R', 'L'].filter(s => ways[0][s]),
		C = { a, obj, name, K, rest, put, sides, ways, cache: {}, at: null };
	if (K.wholeBody && K.grab > 0) C.posture = reachPosture(a, sides[0]);
	(a.mixer.carries ||= []).push(C);
	(sceneOf(a.g).userData.reach ||= []).push((t, sh) => a.g.visible && apply(C, t, sh.lt || 0));
	return C;
}
const sizeOf = obj => {
	// in its own space, at its scale: a turned prop has the same size
	obj.updateWorldMatrix(true, true);
	const M = new THREE.Matrix4().compose(v3(0, 0, 0), wq(obj).invert(), v3(1, 1, 1)),
		B = new THREE.Box3(),
		p = v3(0, 0, 0);
	M.multiply(new THREE.Matrix4().makeTranslation(...wp(obj).negate().toArray()));
	obj.traverse(m => {
		if (!m.isMesh || m.isSkinnedMesh || m.isInstancedMesh) return;
		const P = m.geometry.attributes.position,
			X = M.clone().multiply(m.matrixWorld),
			ix = m.geometry.index;
		for (let i = 0; i < (ix ? ix.count : P.count); i++) B.expandByPoint(p.fromBufferAttribute(P, ix ? ix.getX(i) : i).applyMatrix4(X));
	});
	return B.getSize(v3(0, 0, 0)).toArray();
};
// the wrist bone's place for this grip, `away` metres back along the way it comes in
export const wristOf = (o, grip, away = 0) => ({
	p: v3(...grip.p)
		.addScaledVector(v3(...grip.back), away)
		.applyQuaternion(o.q)
		.add(o.p),
	q: o.q.clone().multiply(new THREE.Quaternion(...grip.q))
});
const AWAY = 0.09;
// object and wrist goals at lt, for the pose the actor is in now
function goals(C, way, lt) {
	const { K, a } = C,
		o = objectAt(K, lt, C.rest, armsAt(K, a, way[C.sides[0]], C.sides[0]), C.put),
		h = handAt(K, lt),
		out = { o, h };
	for (const s of C.sides) out[s] = wristOf(o, way[s], AWAY * h.away);
	return out;
}
const M4 = x => new THREE.Matrix4().compose(x.p, x.q, v3(1, 1, 1));
// the corrections of the whole carry, solved once per start offset of the shot (poses depend on it)
function solve(C, t, lt) {
	const { a, K } = C,
		m = a.mixer,
		dt = t - lt,
		T = times(K),
		from = Math.max(0, T.start - 0.3),
		// held to the end of the shot: solved a while ahead, then the last second's correction goes on (ik closes the rest)
		to = K.drop === Infinity ? Math.max(K.grab, 0) + K.lift + 12 : T.end + 0.3,
		n = Math.ceil((to - from) * FPS) + 1,
		U = new Upper(a.o, C.sides),
		F = [],
		G = C.ways.map(() => []);
	for (let f = 0; f < n; f++) {
		const l = from + f / FPS;
		poseAt(m, l + dt, l);
		a.g.updateMatrixWorld(true);
		F.push(U.frame());
		C.ways.forEach((w, i) => G[i].push(goals(C, w, l)));
	}
	const target = (g, s) => ({ M: M4(g[s]), w: g.h.follow });
	// the way of holding that suits these arms best: at the grab, on the way up, and while carrying
	let best = 0,
		low = Infinity;
	if (C.ways.length > 1 && K.way == null) {
		const at = [K.grab, K.grab + K.lift * 0.5, K.grab + K.lift + 0.2].map(l => Math.min(n - 1, Math.max(0, Math.round((l - from) * FPS))));
		C.ways.forEach((_, i) => {
			const r = solveSequence({
				n: 3,
				d: U.d,
				m: U.m,
				ends: false,
				smooth: new Float64Array(U.d),
				residual: (f, x, out) => U.residual(F[at[f]], Object.fromEntries(C.sides.map(s => [s, target(G[i][at[f]], s)])), x, out)
			});
			if (r.cost < low) [low, best] = [r.cost, i];
		});
	} else if (K.way != null) best = K.way;
	const goal = G[best].map(g => Object.fromEntries(C.sides.map(s => [s, target(g, s)]))),
		ends = [T.start > 0, K.drop !== Infinity],
		r = solveSequence({ n, d: U.d, m: U.m, ends, smooth: U.smooth, residual: (f, x, out) => U.residual(F[f], goal[f], x, out) });
	poseAt(m, t, lt);
	a.g.updateMatrixWorld(true);
	return { U, x: r.x, n, from, to, way: C.ways[best] };
}
const _q = new THREE.Quaternion();
function apply(C, t, lt) {
	const { a, K, obj } = C,
		m = a.mixer,
		key = (t - lt).toFixed(4);
	// the corrections hold for this start of the shot only
	C.cache[key] ||= aside(a, () => solve(C, t, lt));
	const S = C.cache[key],
		{ U, x, n, way } = S,
		h = handAt(K, lt),
		f = Math.min(n - 1.001, Math.max(0, (lt - S.from) * FPS)),
		i = Math.floor(f),
		u = f - i;
	a.g.updateMatrixWorld(true);
	// the object is worked out from the body before it is corrected: the corrections must not move their own goal
	const G = goals(C, way, lt);
	if (lt >= S.from && (lt <= S.to || K.drop === Infinity)) {
		// a hand that holds nothing goes on hanging, the head stays up
		const keep = [['Neck', 0.6], ...['R', 'L'].filter(s => !C.sides.includes(s)).map(s => ['UpperArm' + s, 1])].map(([n, w]) => [
				a.o.getObjectByName(n),
				w
			]),
			was = keep.map(([b]) => wq(b));
		U.bones.forEach((b, j) => {
			touch(m, b);
			const v = k => x[i * U.d + j * 3 + k] * (1 - u) + x[(i + 1) * U.d + j * 3 + k] * u;
			b.quaternion.multiply(turn(v(0), v(1), v(2), _q));
		});
		a.g.updateMatrixWorld(true);
		keep.forEach(([b, w], j) => (touch(m, b), setWorldQ(b, wq(b).slerp(was[j], w))));
	}
	if (C.posture) {
		const phase = 1 + (lt - K.grab) / (1.65 * K.reach),
			weight = 1 - smooth((lt - K.grab) / K.lift);
		if (phase > 0 && weight > 0) {
			const point = wristOf(G.o, way[C.sides[0]]).p;
			if (C.sides.length === 2) point.lerp(wristOf(G.o, way[C.sides[1]]).p, 0.5);
			C.posture(point, phase, weight);
		}
	}
	a.g.updateMatrixWorld(true);
	const B = (nm, s) => a.o.getObjectByName(nm + s),
		back = v3(0, -1, -0.6).applyQuaternion(body(a).q);
	C.off = 0;
	for (const s of C.sides) {
		// what the solve left over (millimetres), closed exactly while it is held
		if (h.follow > 0) {
			const W = B('Wrist', s),
				w = h.follow,
				now = { p: wp(W), q: wq(W) },
				to = mix(now, G[s], w * w);
			ik2(m, B('UpperArm', s), B('LowerArm', s), W, to.p, back, false);
			setWorldQ(W, to.q);
			if (w === 1) C.off = Math.max(C.off, wp(W).distanceTo(G[s].p));
		}
		if (h.hand > 0)
			for (const nm in way[s].closed) {
				const b = a.o.getObjectByName(nm);
				touch(m, b);
				_q.fromArray(way[s].open[nm]).slerp(new THREE.Quaternion(...way[s].closed[nm]), h.close);
				b.quaternion.slerp(_q, h.hand);
			}
	}
	obj.parent.updateWorldMatrix(true, false);
	obj.position.copy(obj.parent.worldToLocal(G.o.p.clone()));
	obj.quaternion.copy(wq(obj.parent).invert().multiply(G.o.q));
	obj.updateMatrixWorld(true);
	a.g.updateMatrixWorld(true);
	if (C.off > 0.02 && lt >= K.grab && lt <= K.drop && !C.told) {
		C.told = true;
		console.error(
			`carry '${C.name}': ${a.mixer.kind}'s arm is ${(C.off * 100).toFixed(0)} cm too short at ${lt.toFixed(2)} s. Stand closer or change 'at'`
		);
	}
	C.now = { G, way, h };
}
