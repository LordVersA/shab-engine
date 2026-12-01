// Places on a person a hand can be laid on: a point of the skin, the way out of it and the way the fingers point there. All from the person's own bones, so the
// place moves with the skin.
import { check } from '../core/strict.js';
import { v3 } from '../core/util.js';
import { wp } from './ik.js';

// name -> [bones of the skin, from, to, how far along, out of the skin, fingers]; directions in the person's own sense: f forward, s to that side, u up, a along
// from -> to; `t` = towards the one who touches (and w the other way). '?' is the side
export const SPOTS = {
	shoulder: ['Shoulder?|UpperArm?', 'Shoulder?', 'UpperArm?', 0.75, { u: 1, s: 0.25 }, { w: 1 }],
	arm: ['UpperArm?', 'UpperArm?', 'LowerArm?', 0.55, { s: 1, t: 0.6 }, { w: 1 }],
	forearm: ['LowerArm?', 'LowerArm?', 'Wrist?', 0.5, { t: 1 }, { w: 1 }],
	thigh: ['UpperLeg?', 'UpperLeg?', 'LowerLeg?', 0.66, { f: 1, u: 1 }, { a: 1, s: -0.35 }],
	knee: ['UpperLeg?|LowerLeg?', 'UpperLeg?', 'LowerLeg?', 0.9, { f: 1, u: 1 }, { a: 1, s: -0.2 }],
	back: ['Chest|Torso|Abdomen|Shoulder[LR]', 'Torso', 'Chest', 0.6, { f: -1 }, { s: -1, u: 0.3 }, 0.05],
	lowback: ['Torso|Abdomen|Hips', 'Abdomen', 'Torso', 0.6, { f: -1 }, { s: -1 }, 0.05],
	waist: ['Torso|Abdomen|Hips', 'Abdomen', 'Torso', 0.5, { s: 1 }, { w: 1, f: -0.3 }]
};
const B = (a, n) => a.o.getObjectByName(n);
export function frameOf(a) {
	const s = wp(B(a, 'UpperLegL')).sub(wp(B(a, 'UpperLegR'))).setY(0).normalize(); // prettier-ignore
	return { s, u: v3(0, 1, 0), f: s.clone().cross(v3(0, 1, 0)) };
}
// spot: 'thighL', 'shoulderR', 'back' (the middle) ...; by: who touches
export function spotOf(spot, b, dir) {
	const [, name, side = ''] = spot.match(/^(.*?)([LR]?)$/);
	check('spot', name, Object.keys(SPOTS));
	const [re, from, to, k, out, fingers, wide = 0] = SPOTS[name],
		nm = n => n.replace('?', side);
	if (!side && /\?/.test(from)) throw new Error(`spot '${spot}': which side? ${spot}L or ${spot}R`);
	const bones = new RegExp(`^(${re.replace(/\?/g, side)})$`),
		A = wp(B(b, nm(from))),
		C = wp(B(b, nm(to))),
		F = frameOf(b);
	const sg = side === 'R' ? -1 : 1,
		axis = C.clone().sub(A).normalize(),
		D = { f: F.f, u: F.u, s: F.s.clone().multiplyScalar(sg), a: axis, t: dir.clone().negate(), w: dir },
		sum = o => Object.entries(o).reduce((v, [x, w]) => v.addScaledVector(D[x], w), v3(0, 0, 0)),
		n = sum(out);
	if (!['shoulder'].includes(name) && /\?/.test(from)) n.addScaledVector(axis, -n.dot(axis)); // out of a limb is across it
	n.normalize();
	return { bones, p: A.lerp(C, k).addScaledVector(D.s, side ? wide : 0), n, f: sum(fingers).normalize() };
}
// the way the skin really faces there
export const mean = (tris, p, n, r) => {
	const o = v3(0, 0, 0),
		[a, b, c] = [0, 1, 2].map(() => v3(0, 0, 0));
	for (let i = 0; i < tris.length; i += 9) {
		a.fromArray(tris, i);
		b.fromArray(tris, i + 3);
		c.fromArray(tris, i + 6);
		const d = a.clone().add(b).add(c).divideScalar(3).distanceTo(p),
			N = b.sub(a).cross(c.sub(a));
		if (N.dot(n) > 0) o.addScaledVector(N, Math.exp(-((d / r) ** 2)));
	}
	return o.lengthSq() ? o.normalize() : n.clone();
};
