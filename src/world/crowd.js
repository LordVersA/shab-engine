import { actor } from '../actors/actor.js';
import { clipOf } from '../actors/cast.js';
import { footIK } from '../actors/ik.js';
import { walkPath } from '../actors/walk.js';
import { pick, rng, v3 } from '../core/util.js';

// ---- crowds of 20-50 extras: random people, outfits, skin and hair; idles, talking pairs, walkers in lanes ----
export const CROWD_KINDS = ['casualman', 'woman', 'farmer', 'woman2', 'businessman', 'suitwoman', 'worker', 'punkwoman', 'adventurer'];
export const CROWD_CLIPS = {
	market: ['Idle_Loop', 'Idle_Talking_Loop', 'Idle_Talking_Loop', 'Idle_FoldArms_Loop', 'Yes', 'Idle_No_Loop', 'Consume'],
	square: ['Idle_Loop', 'Idle_Loop', 'Idle_Talking_Loop', 'Idle_FoldArms_Loop', 'Idle_Rail_Loop'],
	protest: ['Punch_Cross', 'Idle_Rail_Call', 'Yes', 'Idle_Talking_Loop', 'Idle_Loop', 'Idle_No_Loop']
};
export const OUTFIT = [
	'#3a4a5a',
	'#5a3a2a',
	'#6a6a5a',
	'#2a2a2a',
	'#7a5a3a',
	'#4a5a3a',
	'#8a7a6a',
	'#5a2a2a',
	'#2a3a4a',
	'#9a8a6a',
	'#3a3a4a',
	'#6a4a5a',
	'#c8c0b0',
	'#4a4a4a',
	'#7a3a2a',
	'#365050'
];
export const HAIR = ['#120c08', '#1e140c', '#2e1e12', '#4a3220', '#6a6058', '#9a7a4a'];
// new clothes per cloth material, skin tone and hair colour for one person
export function outfit(a, R, cols = OUTFIT) {
	const skin = 0.55 + R() * 0.55,
		hair = pick(HAIR, R),
		C = {};
	a.o.traverse(m => {
		if (!m.isMesh) return;
		const n = m.material.name;
		if (/Eye$|Gold/.test(n)) return;
		m.material = m.material.clone();
		if (/Skin/.test(n)) m.material.color.multiplyScalar(skin);
		else if (/Hair|Eyebrow|Moustache/.test(n)) m.material.color.set(hair);
		else m.material.color.set((C[n] ||= pick(cols, R)));
	});
}
// crowd(s, n, { area: [x0, z0, x1, z1], look: [x, z] | null, mood, walk: 0..1, dir: [x, z], keep: [[x, z, r]], gap, seed, kinds, cols, ground })
// look: everyone faces that point (a speaker, a stage); null: market mode (talkers face their nearest neighbour, the rest any way).
// walk: share of people crossing along dir (half each way), each in its own lane, so nobody walks through anybody. keep: empty circles.
export function crowd(
	s,
	n,
	{
		area = [-6, -6, 6, 6],
		look = null,
		mood = 'market',
		walk = 0,
		dir = [1, 0],
		keep = [],
		gap = 0.8,
		seed = 1,
		kinds = CROWD_KINDS,
		cols = OUTFIT,
		ground,
		v = 1.25
	} = {}
) {
	const R = rng(seed),
		[x0, z0, x1, z1] = area,
		d = v3(dir[0], 0, dir[1]).normalize(),
		nrm = v3(-d.z, 0, d.x),
		cx = (x0 + x1) / 2,
		cz = (z0 + z1) / 2;
	const across = p => (p[0] - cx) * nrm.x + (p[1] - cz) * nrm.z,
		ext = Math.abs(((x1 - x0) / 2) * nrm.x) + Math.abs(((z1 - z0) / 2) * nrm.z),
		lenA = Math.abs(((x1 - x0) / 2) * d.x) + Math.abs(((z1 - z0) / 2) * d.z);
	const nw = Math.round(n * walk),
		lanes = Array.from({ length: nw }, (_, i) => -ext + ((i + 0.5) * 2 * ext) / nw + (R() - 0.5) * 0.3),
		out = [];
	const make = kind => {
		const a = actor(s, kind, { t0: R() * 10, speed: 0.9 + R() * 0.2 });
		a.kind = kind;
		outfit(a, R, cols);
		if (ground) footIK(a, ground);
		return a;
	};
	lanes.forEach((l, i) => {
		const sg = i % 2 ? 1 : -1,
			along = (R() - 0.5) * 2 * lenA,
			p = u => [cx + nrm.x * l + d.x * u, 0, cz + nrm.z * l + d.z * u];
		const a = make(pick(kinds, R));
		walkPath(a, [p(along), p(along + sg * 30), p(along + sg * 60)], { v: v * (0.85 + R() * 0.3), acc: 0.05 });
		out.push(a);
	});
	const pts = [],
		free = (x, z) =>
			pts.every(q => Math.hypot(q[0] - x, q[1] - z) > gap) &&
			keep.every(([kx, kz, kr]) => Math.hypot(kx - x, kz - z) > kr) &&
			lanes.every(l => Math.abs(across([x, z]) - l) > 0.55);
	for (let tries = 0; pts.length < n - nw && tries < 4000; tries++) {
		const x = x0 + R() * (x1 - x0),
			z = z0 + R() * (z1 - z0);
		if (free(x, z)) pts.push([x, z]);
	}
	pts.forEach(([x, z]) => {
		const clip = pick(CROWD_CLIPS[mood] || CROWD_CLIPS.market, R),
			a = make(pick(kinds, R));
		a.g.position.set(x, 0, z);
		a.mixer.stopAllAction();
		a.mixer.clipAction(clipOf(a.kind, clip)).play();
		let f = look;
		if (!f) {
			const nb = pts
				.filter(q => q[0] !== x || q[1] !== z)
				.sort((p, q) => Math.hypot(p[0] - x, p[1] - z) - Math.hypot(q[0] - x, q[1] - z))[0];
			f = nb && Math.hypot(nb[0] - x, nb[1] - z) < 1.8 && /Talk|Yes|No/.test(clip) ? nb : [x + Math.sin(R() * 7), z + Math.cos(R() * 7)];
		}
		a.g.lookAt(f[0], 0, f[1]);
		if (look) a.g.rotation.y += (R() - 0.5) * 0.6;
		out.push(a);
	});
	return out;
}
