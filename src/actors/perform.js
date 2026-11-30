import * as THREE from 'three';
import { sat } from '../core/math.js';
import { physics, solidAdd } from '../physics/physics.js';
import { clipOf } from './cast.js';
import { seqRaw } from './drive.js';
import { sceneOf } from './moments.js';

// perform(a, [[at, clip, fade = .35, once, speed], ...]): play clips one after another (inertialized switch over `fade` s); `at` = seconds into the shot.
// once = hold the clip's last frame (Death01, Sitting_Enter...). Clips: the actor's own + the UAL library (models/ual).
export function perform(a, seq) {
	const m = a.mixer;
	m.stopAllAction();
	m.seq = seq.map(([at, clip, fade = 0.35, once, speed]) => {
		const c = clipOf(a.kind, clip),
			act = m.clipAction(c);
		act.play();
		return { at, act, fade, dur: c.duration, once: once ?? !!c.root, speed, root: c.root };
	});
	if (m.seq.some(q => q.root)) {
		chain(a, m);
		const s = sceneOf(a.g);
		if (s.isScene && !m.noSolid) {
			const P = (s.userData.solidP ||= physics(s));
			P.auto = true;
			solidAdd(P, m);
		}
	} else m.frames = null;
	return a;
}
// generated clips (tools/bake/gen_bake.mjs) travel and turn: each clip starts where the one before it was at the switch (place + facing).
// frames[k] = where the model sits inside a.g during clip k [x, z, yaw]; fixed per clip, so still a pure function of time. a.g itself does not move:
// to follow the person use a bone (a.o.getObjectByName('Body')).
export const rootAt = (q, u) => {
	if (!q.root) return [0, 0, 0];
	const n = q.root.length / 3 - 1,
		x = sat(u / q.dur) * n,
		i = Math.min(n - 1, Math.floor(x)),
		f = x - i,
		g = k => q.root[i * 3 + k],
		h = k => q.root[i * 3 + 3 + k];
	return [g(0) + (h(0) - g(0)) * f, g(1) + (h(1) - g(1)) * f, g(2) + Math.atan2(Math.sin(h(2) - g(2)), Math.cos(h(2) - g(2))) * f];
};
export const spin = (x, z, a) => [x * Math.cos(a) + z * Math.sin(a), z * Math.cos(a) - x * Math.sin(a)];
export function chain(a, m) {
	const o = a.o,
		s = o.scale.x,
		B = n => o.getObjectByName(n),
		at = n => o.worldToLocal(B(n).getWorldPosition(new THREE.Vector3()));
	m.frames = [[0, 0, 0]];
	const pose = (t, k) => {
		m.frames[k] ||= [0, 0, 0];
		seqRaw(m, t, k);
		o.updateWorldMatrix(true, true);
		const [b, l, r] = ['Body', 'FootL', 'FootR'].map(at);
		return { b, f: l.clone().add(r).multiplyScalar(0.5), up: b.y - Math.min(l.y, r.y) };
	};
	for (let k = 1; k < m.seq.length; k++) {
		const p = m.seq[k - 1],
			q = m.seq[k],
			F = m.frames[k - 1],
			u = Math.max(0, q.at - p.at) * (p.speed ?? m.speed) + m.t0,
			e = rootAt(p, p.once ? Math.min(u, p.dur - 0.02) : u % p.dur),
			b = rootAt(q, m.t0);
		const P = pose(q.at, k - 1),
			Q = pose(q.at, k),
			stand = (q.stand = Math.min(P.up, Q.up) > 0.7 * Math.max(P.up, Q.up)),
			A = stand ? P.f : P.b,
			C = stand ? Q.f : Q.b; // both standing (or both kneeling): the feet stay; else the hips
		const d = spin(A.x * s, A.z * s, F[2]),
			yaw = F[2] + e[2] - b[2],
			c = spin(C.x * s, C.z * s, yaw);
		m.frames[k] = [F[0] + d[0] - c[0], F[1] + d[1] - c[1], yaw];
	}
}
