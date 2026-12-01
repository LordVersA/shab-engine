import { Vector3 } from 'three';
import { poseJoints, skinAll, skinCount } from './hand.js';
import { pinches } from './pinch.js';
import { presses } from './press.js';
import { refine, sideDist, sideOf } from './refine.js';
import { Search, v3 } from './search.js';
import { wraps } from './wrap.js';
import { wrench } from './wrench.js';

// Finds holds of one hand on one prop: rough holds by family (wrap.js, pinch.js, press.js), the best refined on the real skin (refine.js)
// and judged by the forces they can resist (wrench.js).
//   wrap: round a bar, jar or ball    hook: a handle in the bent fingers, no thumb    press: the flat hand on a face
//   pinch / tripod / clamp: the thumb against one, two or four fingertips
export const GRIPS = { wrap: [0, 1, 2, 3], hook: [0, 1, 2, 3], press: [0, 1, 2, 3], pinch: [0], tripod: [0, 1], clamp: [0, 1, 2, 3] };
const TOUCH = 0.0025; // skin this close counts as a contact

// grip: { type, at, axis, from }, prop space. at = the point held (default: the middle); axis = along the bar (wrap, hook), out of the face (press) or
// across the thickness (others), default: the longest / thinnest direction of the prop; from = the side the palm comes from (press: where the fingers point)
export function findGrasps(H, solid, grip, { max = 3, down = new Vector3(0, -1, 0) } = {}) {
	const { type, from } = grip;
	if (!GRIPS[type]) throw new Error(`findGrasps: no grip "${type}" (${Object.keys(GRIPS).join(', ')})`);
	const S = new Search(H, solid),
		bar = type === 'wrap' || type === 'hook',
		at = grip.at || solid.box.getCenter(v3()),
		s = solid.size.toArray(),
		order = [...s].sort((a, b) => b - a),
		axis = (grip.axis ? grip.axis.clone() : v3().setComponent(s.indexOf(order[bar ? 0 : 2]), 1)).normalize();
	S.long = bar && (!!grip.axis || order[0] > 1.6 * order[1]);
	const rough = bar
			? wraps(S, at, axis, from, type === 'hook', down)
			: type === 'press'
				? presses(S, at, axis, from)
				: pinches(S, at, axis, from, GRIPS[type]),
		want = wanted(H, type),
		some = [];
	rough.sort((a, b) => b.rank - a.rank);
	const tried = [],
		done = [];
	// twelve at a time, until one is clean
	for (let batch = 0; batch < 4 && !done.some(g => g.clean); batch++) {
		const some = [];
		for (const g of rough) if (some.length < 12 && [...tried, ...some].every(o => differ(H, o, g))) some.push(g);
		tried.push(...some);
		for (const g of some) {
			const go = (s, hard) => refine(H, solid, s, { want, together: bar, hard, iters: 25 });
			let r = go(go(g, 1), 3),
				v = judge(S, r, type, down, axis, at);
			if (v.deep > 0.0025) {
				// kept only when it helps: a stiff pass can also push a thin bar through a finger
				const r2 = go(r, 9),
					v2 = judge(S, r2, type, down, axis, at);
				if (v2.score > v.score) [r, v] = [r2, v2];
			}
			done.push({ type, ...r, ...v });
		}
	}
	// a clean hold always comes before one that isn't, whatever else speaks for it
	return done.sort((a, b) => b.clean - a.clean || b.score - a.score).slice(0, max);
}
const differ = (H, a, b) =>
	H.crease.clone().applyMatrix4(a.wrist).distanceTo(H.crease.clone().applyMatrix4(b.wrist)) > 0.02 ||
	H.up.clone().transformDirection(a.wrist).dot(H.up.clone().transformDirection(b.wrist)) < 0.85 ||
	H.normal.clone().transformDirection(a.wrist).dot(H.normal.clone().transformDirection(b.wrist)) < 0.85;

// [finger, segment, weight] that should touch
function wanted(H, type) {
	if (type === 'press') return [[-1, -1, 2], ...[0, 1, 2, 3].flatMap(f => [[f, 2, 1.2], [f, 1, 0.5]])]; // prettier-ignore
	if (type === 'hook') return [[-1, -1, 2], ...[0, 1, 2, 3].flatMap(f => [0, 1, 2].map(l => [f, l, 1]))]; // prettier-ignore
	if (type !== 'wrap') return [...GRIPS[type], 4].map(f => [f, 2, 2]);
	return [[-1, -1, 1], ...H.fingers.flatMap((_, f) => [0, 1, 2].filter(l => f < 4 || l).map(l => [f, l, l === 2 ? 1.2 : 0.7]))];
}
function judge(S, g, type, down, axis, at) {
	const { H, solid, M } = S,
		by = new Map(),
		p = v3();
	poseJoints(H, g.ang, M);
	let deep = 0;
	const P = skinAll(H, M, g.wrist, new Float64Array(skinCount(H) * 3));
	for (let i = 0; i < P.length; i += 3) {
		deep = Math.max(deep, -solid.dist(P[i], P[i + 1], P[i + 2]));
		const s = g.split ? sideOf(H, i / 3) : 0;
		if (s) deep = Math.max(deep, -sideDist(solid, g.split, s, p.fromArray(P, i)));
	}
	// a pad presses with an area: up to four well separated points of each segment's skin, six of the palm
	H.fingers.forEach((f, i) => f.joints.forEach((j, l) => ((S.seg ||= {})[j] = [i, l])));
	const n = H.V.length;
	for (let i = 0; i < P.length / 3; i++) {
		const d = solid.dist(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
		if (d > TOUCH) continue;
		const [f, l] = S.seg[H.V[i < n ? i : H.between[i - n][0]].j] || [-1, -1];
		p.fromArray(P, i * 3);
		const key = f * 8 + l;
		by.set(key, [...(by.get(key) || []), { d, p: p.clone(), n: solid.normal(p, v3()), f, l }]);
	}
	for (const i of H.balls.keys())
		deep = Math.max(deep, H.balls[i].r - 0.001 - solid.dist(...p.copy(H.balls[i].c).applyMatrix4(M[H.balls[i].j]).applyMatrix4(g.wrist)));
	const contacts = [...by.values()].flatMap(L => {
		const out = [L.sort((a, b) => a.d - b.d)[0]],
			gap = c => Math.min(...out.map(o => o.p.distanceTo(c.p)));
		while (out.length < (L[0].f < 0 ? 6 : 4)) {
			const c = L.reduce((a, b) => (gap(b) > gap(a) ? b : a));
			if (gap(c) < 0.002) break;
			out.push(c);
		}
		return out;
	});
	const fingers = new Set(contacts.filter(c => c.f >= 0).map(c => c.f)),
		need = type === 'hook' || type === 'press' ? GRIPS[type] : [...GRIPS[type], 4],
		w = wrench(contacts, { com: solid.com, lever: Math.min(Math.max(solid.radius, 0.02), 0.1), gravity: down }),
		fc = need.filter(f => fingers.has(f)).length / need.length,
		segs = [...by.keys()].filter(k => k >= 0).length,
		cover = type === 'wrap' || type === 'hook' ? 0.5 * fc + 0.5 * Math.min(1, segs / 11) : fc;
	S.W.copy(g.wrist);
	S.place(g.ang);
	const round = type === 'wrap' && S.long ? S.across(axis) : 0,
		opposed = type === 'wrap' ? S.opposed(g.ang) : 0,
		shape =
			type === 'hook'
				? 0.4 * H.up.clone().transformDirection(g.wrist).dot(down)
				: 0.25 * opposed + 0.5 * round * Math.max(0, Math.min(1, opposed * 2)),
		// the hand stays where the prop was asked to be held, along a bar
		off = S.long ? Math.abs(S.H.crease.clone().applyMatrix4(g.wrist).sub(at).dot(axis)) : 0,
		self = Math.max(0, ...H.pairs.map(([a, b]) => H.balls[a].r + H.balls[b].r - S.C[a].distanceTo(S.C[b])));
	return {
		contacts,
		fingers: [...fingers].sort(),
		cover,
		clean: deep < 0.0024 && self < 0.004 && fc === 1 && (w.stable || type === 'press'),
		deep,
		self,
		round,
		opposed,
		...w,
		score:
			shape +
			0.3 * (w.stable ? Math.max(0.1, 1 - (w.effort - 1) / 8) : 0) +
			0.25 * w.robust +
			0.45 * cover -
			Math.max(0, deep - 0.0015) * 80 -
			Math.max(0, deep - 0.0028) * 600 - // beyond this it shows: nothing makes up for it
			(w.stable || type === 'press' ? 0 : 0.8) -
			0.3 * (1 - fc) * need.length -
			(type === 'hook' && !by.has(-9) ? 0.5 : 0) -
			self * 40 -
			Math.max(0, off - 0.02) * 20
	};
}
