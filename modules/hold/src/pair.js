import { Matrix4, Vector3 } from 'three';
import { findGrasps } from './grasp.js';
import { poseJoints } from './hand.js';
import { wrench } from './wrench.js';

// Two hands on one prop, judged together: each may be unable to hold it alone (a box between two palms).
// grips: { R: grip, L: grip }. Returns [{ R, L, stable, effort, robust }], best first.
export function findPairs(HR, HL, solid, grips, { max = 3, each = 4, down = new Vector3(0, -1, 0) } = {}) {
	const A = findGrasps(HR, solid, grips.R, { max: each, down }),
		B = findGrasps(HL, solid, grips.L, { max: each, down }),
		lever = Math.min(Math.max(solid.radius, 0.02), 0.25),
		out = [];
	for (const R of A)
		for (const L of B) {
			const hit = overlap(HR, R, HL, L);
			if (hit > 0.004) continue;
			const w = wrench([...R.contacts, ...L.contacts], { com: solid.com, lever, gravity: down });
			out.push({ R, L, ...w, score: R.score + L.score + (w.stable ? 1 : 0) + 0.5 * w.robust - hit * 100 });
		}
	return out.sort((a, b) => b.score - a.score).slice(0, max);
}
// how far two hands are inside each other
export function overlap(HA, a, HB, b) {
	const balls = (H, g) => {
			const M = poseJoints(H, g.ang);
			return H.balls.map(s => ({ c: s.c.clone().applyMatrix4(new Matrix4().multiplyMatrices(g.wrist, M[s.j])), r: s.r }));
		},
		B = balls(HB, b);
	return Math.max(0, ...balls(HA, a).flatMap(s => B.map(o => s.r + o.r - s.c.distanceTo(o.c))));
}
