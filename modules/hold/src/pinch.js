import { Matrix4 } from 'three';
import { poseJoints } from './hand.js';
import { v3 } from './search.js';

// pinch, tripod, clamp: the thumb's pad against one, two or four fingertips, across the thin direction of the prop.
// Grip set and pre-shapes follow 25th-procedural-hands (MIT, see NOTICE), hands/src/grasp.js.
export function pinches(S, at, axis, from, digits) {
	const { H, solid } = S,
		out = [],
		e1 = v3()
			.crossVectors(axis, Math.abs(axis.y) < 0.9 ? v3().set(0, 1, 0) : v3().set(1, 0, 0))
			.normalize(),
		e2 = v3().crossVectors(axis, e1),
		p = v3(),
		inside = q => solid.dist(q.x, q.y, q.z) < 0,
		run = (o, d, step, max) => {
			let a = 0;
			while (a < max && inside(p.copy(o).addScaledVector(d, a))) a += step;
			return a;
		},
		a0 = run(at, axis, 0.0005, 0.12),
		b0 = run(at, axis.clone().negate(), 0.0005, 0.12),
		mid = at.clone().addScaledVector(axis, (a0 - b0) / 2);
	for (const sh of shapes(S, digits, a0 + b0))
		for (const sign of [1, -1])
			for (let k = 0; k < 12; k++) {
				const a = (k * Math.PI) / 6,
					u = e1.clone().multiplyScalar(Math.cos(a)).addScaledVector(e2, Math.sin(a));
				if (from && u.dot(from) < 0.5) continue;
				// a wide prop is held near its edge
				const t = run(mid, u, 0.002, 0.5),
					point = mid.clone().addScaledVector(u, t > 0.05 ? t - (digits.length < 4 ? 0.018 : 0.035) : 0),
					hy = H.up.clone().addScaledVector(sh.dir, -H.up.dot(sh.dir)).normalize(),
					y = u.clone().negate(),
					x = axis.clone().multiplyScalar(sign);
				S.W.makeBasis(x, y, v3().crossVectors(x, y)).multiply(
					new Matrix4().makeBasis(sh.dir, hy, v3().crossVectors(sh.dir, hy)).transpose()
				);
				S.W.setPosition(point.sub(sh.c.clone().applyMatrix4(S.W)));
				S.place(sh.a);
				const deep = H.balls.reduce((s, _, i) => s + Math.max(0, -S.gap(i)), 0);
				// split: the fingers stay on the x side of the prop, the thumb on the other (refine.js)
				out.push({ wrist: S.W.clone(), ang: sh.a.slice(), split: { n: x, mid: mid.clone() }, rank: sh.rank - deep * 40 });
			}
	return out;
}
// the thumb's tip against the fingertips, pads facing, with the opening nearest the thickness; eight that really differ
function shapes(S, digits, wide) {
	const { H, M } = S,
		L = [],
		rest = digits.length < 4 ? [0.75, 0.9, 0.6] : [0.1, 0.1, 0.1],
		face = fi => H.fingers[fi].face[2].clone().transformDirection(M[H.fingers[fi].joints[2]]);
	for (const mcp of [0.35, 0.6, 0.85, 1.1])
		for (const pip of [0.25, 0.5, 0.8, 1.1])
			for (const ab of [0.35, 0.6, 0.85])
				for (const sp of [-0.3, 0, 0.3])
					for (const ro of [0, 0.4, 0.8])
						for (const tf of [0.1, 0.4, 0.7]) {
							const a = new Float64Array(H.dofs),
								set = (d, x) => (a[d] = Math.min(H.limits[d][1], Math.max(H.limits[d][0], x)));
							for (const fi of [0, 1, 2, 3]) S.flex[fi].forEach((d, l) => set(d, (digits.includes(fi) ? [mcp, pip, pip * 0.45] : rest)[l]));
							S.flex[4].forEach((d, l) => set(d, [0.2, tf, tf * 0.8][l]));
							for (const [d, x] of [['abduct', ab], ['spread', sp], ['roll', ro]]) set(S.thumbDof(d), x); // prettier-ignore
							poseJoints(H, a, M);
							const T = S.tip(4),
								F = digits.reduce((s, fi) => s.add(S.tip(fi)), v3()).divideScalar(digits.length),
								dir = F.clone().sub(T),
								w = dir.length(),
								facing = face(4).dot(dir.normalize()) - digits.reduce((s, fi) => s + face(fi).dot(dir), 0) / digits.length;
							L.push({ a, c: T.add(F).multiplyScalar(0.5), dir, rank: facing - Math.abs(w - wide - 0.004) * 60 });
						}
	L.sort((a, b) => b.rank - a.rank);
	const out = [];
	for (const s of L) if (out.length < 8 && out.every(o => o.a.some((x, i) => Math.abs(x - s.a[i]) > 0.35))) out.push(s);
	return out;
}
