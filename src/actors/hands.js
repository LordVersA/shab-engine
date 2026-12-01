import { check } from '../core/strict.js';
import * as THREE from 'three';
import { AS } from '../assets/library.js';
import { sat, smooth } from '../core/math.js';
import { D } from '../core/units.js';
import { touch } from './ik.js';

// fingers. Poses are curls from the straight bind hand (0) to the library's fist (1), per finger: index middle ring pinky thumb.
// Priority: gripping something > hands(a, ...) > flat on the floor (generated clips know when) > near the own face > the clip's own finger motion
// (only clips that really move them) > a relaxed hand. A little life on top: every finger drifts on its own, so no hand is frozen.
export const HAND = {
	relaxed: [0.22, 0.3, 0.36, 0.42, 0.25],
	fist: [1, 1, 1, 1, 1],
	point: [0, 0.95, 1, 1, 0.7],
	flat: [0.03, 0.03, 0.03, 0.04, 0],
	spread: [-0.06, -0.04, -0.04, -0.06, -0.1],
	hold: [0.7, 0.74, 0.78, 0.8, 0.6],
	face: [0.1, 0.12, 0.15, 0.18, 0.1],
	tense: [0.5, 0.55, 0.6, 0.65, 0.4]
};
// hands(a, [[at, 'R' | 'L' | 'both', pose], ...]): finger pose from `at` s into the shot (pose null = automatic again), eased over .25 s
export function hands(a, seq) {
	for (const [, side, pose] of seq) {
		check('hand', side, ['R', 'L', 'both']);
		if (pose != null) check('finger pose', pose, Object.keys(HAND));
	}
	(a.mixer.handSeq ||= []).push(...seq);
	a.mixer.handSeq.sort((x, y) => x[0] - y[0]);
	return a;
}
export const FING = ['Index', 'Middle', 'Ring', 'Pinky', 'Thumb'].flatMap(f => [1, 2, 3].map(i => f + (f === 'Thumb' ? i : i + 1))); // bone 1 of a finger is the palm
export function handBones(m) {
	if (m.fing) return m.fing;
	const root = m.getRoot();
	let sk;
	root.traverse(o => {
		if (o.isSkinnedMesh) sk ||= o.skeleton;
	});
	const out = { R: [], L: [], own: {} };
	if (!sk) return (m.fing = out);
	const bind = b => {
		const i = sk.bones.indexOf(b);
		return i < 0 ? null : sk.boneInverses[i].clone().invert();
	}; // bind pose, world
	const kind = m.kind,
		idle = kind && AS[kind].animations.find(c => c.name === 'Idle_Loop');
	for (const side of ['R', 'L'])
		FING.forEach((f, n) => {
			const b = root.getObjectByName(f + side),
				W = b && bind(b),
				P = b && bind(b.parent);
			if (!W || !P) return;
			const rest = new THREE.Quaternion().setFromRotationMatrix(P.invert().multiply(W)),
				tr = idle?.tracks.find(t => t.name === `${f + side}.quaternion`);
			out[side].push([b, rest, tr ? new THREE.Quaternion().fromArray(tr.values) : null, Math.floor(n / 3), n % 3]);
		});
	return (m.fing = out);
}
// does this clip really move the fingers of that hand (more than 12 degrees)? Most library clips hold one frozen fist.
export const FLIVE = new WeakMap(),
	_qa = new THREE.Quaternion(),
	_qb = new THREE.Quaternion();
export function fingersLive(c) {
	if (FLIVE.has(c)) return FLIVE.get(c);
	const r = { L: false, R: false };
	for (const t of c.tracks) {
		const x = /^(Index|Middle|Ring|Pinky)[234]([LR])\.quaternion/.exec(t.name);
		if (!x || r[x[2]]) continue;
		_qa.fromArray(t.values);
		for (let i = 4; i < t.values.length && !r[x[2]]; i += 4) if (_qa.angleTo(_qb.fromArray(t.values, i)) > 12 * D) r[x[2]] = true;
	}
	FLIVE.set(c, r);
	return r;
}
// clips whose hands have a shape the generator can't make (tools/generate/motion_gen.py has no fingers): [seconds into the clip, side, pose]
export const CLIP_HANDS = { point: [[0.45, 'R', 'point']] };
export const grips = (a, fn) => {
	(a.mixer.grips ||= []).push(fn);
	return a;
};
export function fingers(m, lt, t = lt) {
	const H = handBones(m);
	if (!H.R.length && !H.L.length) return;
	const w = { R: 0, L: 0 };
	for (const fn of m.grips || []) {
		const x = fn(lt);
		w.R = Math.max(w.R, x.R || 0);
		w.L = Math.max(w.L, x.L || 0);
	}
	const k = m.seq
			? Math.max(
					0,
					m.seq.findLastIndex(q => lt >= q.at)
				)
			: 0,
		sq = m.seq?.[k],
		clip =
			m.path && !(m.path.after && lt < m.path.at)
				? m.path.w.getClip()
				: sq
					? sq.act.getClip()
					: m._actions.find(a => a.isRunning() || a.enabled)?.getClip();
	const u = sq ? Math.max(0, lt - sq.at) * (sq.speed ?? m.speed) + m.t0 : 0,
		root = m.getRoot(),
		headB = root.getObjectByName('Head'),
		id = (m.handId ||= (root.parent?.position.x || 0) * 7.3 + (root.parent?.position.z || 0) * 3.1);
	root.updateMatrixWorld(true);
	const hp = headB?.getWorldPosition(new THREE.Vector3()),
		size = root.parent?.scale.y || 1;
	for (const side of ['R', 'L']) {
		if (!H[side].length) continue;
		const c = [...HAND.relaxed],
			mix = (p, x) => {
				if (x > 0) HAND[p].forEach((v, i) => (c[i] += (v - c[i]) * x));
			},
			wr = root.getObjectByName('Wrist' + side);
		let own = clip && fingersLive(clip)[side] ? 1 : 0;
		const pose = (p, x) => {
			mix(p, x);
			own *= 1 - x;
		};
		if (hp && wr) pose('face', smooth((0.34 * size - wr.getWorldPosition(new THREE.Vector3()).distanceTo(hp)) / (0.12 * size)));
		if (clip?.hand && sq) {
			const h = clip.hand[side === 'L' ? 0 : 1],
				x = Math.min(h.length - 1.001, u * 30),
				i = Math.floor(x);
			pose('flat', smooth(h[i] + (h[i + 1] - h[i]) * (x - i)));
		}
		for (const [at, s, p] of (clip && sq && CLIP_HANDS[clip.name]) || []) if (s === side) pose(p, smooth((u - at) / 0.3));
		const seq = (m.handSeq || []).filter(q => q[1] === side || q[1] === 'both');
		seq.forEach(([at, , p], i) => {
			const x = smooth((lt - at) / 0.25) * smooth(((seq[i + 1]?.[0] ?? 1e9) - lt) / 0.25 + 1);
			if (p) pose(p, x);
		});
		const g = w[side];
		pose('hold', g);
		const life = 1 - g;
		for (const [b, rest, fist, f, n] of H[side]) {
			touch(m, b);
			const own0 = b.quaternion.clone();
			const amt =
				c[f] * [1, 1.15, 0.85][n] +
				life *
					0.035 *
					(Math.sin(t * (0.9 + f * 0.13) + id + f * 1.9 + (side === 'R' ? 2 : 0)) +
						0.6 * Math.sin(t * (1.7 - f * 0.11) + id * 2 + f * 2.7));
			if (fist) b.quaternion.copy(rest).slerp(fist, Math.min(1, Math.max(-0.2, amt)));
			else b.quaternion.copy(rest).slerp(own0, sat(amt));
			if (own > 0) b.quaternion.slerp(own0, own);
		}
	}
}
// grip weight of a hold sequence [[at, hand | null], ...] at time lt (hand 'both' closes both)
export const holdW = (seq, lt, side, fade = 0.15) => {
	let w = 0;
	seq.forEach(([at, h], j) => {
		if (!(h === side || h === 'both')) return;
		const end = seq[j + 1]?.[0] ?? Infinity;
		w = Math.max(w, smooth((lt - at) / fade) * smooth((end - lt) / fade + 1));
	});
	return w;
};
