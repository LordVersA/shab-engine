import { poseJoints, skinPoint } from './hand.js';
import { TOL, v3 } from './search.js';

// press: the flat hand on a face (a box between two hands, a hand on a table). at = the point, n = out of the face, from = where the fingers point.
export function presses(S, at, n, from) {
	const { H } = S,
		out = [],
		ang = new Float64Array(H.dofs),
		e1 = v3()
			.crossVectors(n, Math.abs(n.y) < 0.9 ? v3().set(0, 1, 0) : v3().set(1, 0, 0))
			.normalize(),
		e2 = v3().crossVectors(n, e1),
		face = H.balls.map((_, i) => i).filter(i => H.balls[i].f < 4);
	ang[S.thumbDof('spread')] = 0.5;
	ang[S.thumbDof('abduct')] = H.limits[S.thumbDof('abduct')][0];
	const M = poseJoints(H, ang),
		skin = H.V.map(v => skinPoint(v, M, v3())),
		p = v3();
	for (let k = 0; k < 16; k++) {
		const a = (k * Math.PI) / 8,
			up = e1.clone().multiplyScalar(Math.cos(a)).addScaledVector(e2, Math.sin(a));
		if (from && up.dot(from) < 0.7) continue;
		const across = v3()
				.crossVectors(n, up)
				.multiplyScalar(H.side === 'R' ? -1 : 1)
				.negate(), // normal = across x up (right hand) = -n
			R = S.turn(across, up),
			anchor = H.crease.clone().applyMatrix4(R);
		for (let back = 0.08, i = 0; i < 60 && back > -0.08; i++) {
			S.W.copy(R).setPosition(at.clone().addScaledVector(n, back).sub(anchor));
			S.place(ang);
			const room = Math.min(...skin.map(v => (p.copy(v).applyMatrix4(S.W), S.solid.dist(p.x, p.y, p.z))));
			if (room < TOL) break;
			back -= Math.max(room * 0.95, 2e-4);
		}
		out.push({ wrist: S.W.clone(), ang: ang.slice(), rank: face.filter(i => S.gap(i) < 0.006).length });
	}
	return out;
}
