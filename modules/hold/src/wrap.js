import { TOL, v3 } from './search.js';

// wrap and hook: the palm (hook: the straight fingers) comes up to the bar from every side, then every finger closes round it.
// Placement and closing follow Handhold (MIT, see NOTICE), src/core/grasp/solver.ts.
export function wraps(S, at, axis, from, hook, down) {
	const { H, solid } = S,
		hand = H.side === 'R' ? 1 : -1,
		out = [],
		e1 = v3()
			.crossVectors(axis, Math.abs(axis.y) < 0.9 ? v3().set(0, 1, 0) : v3().set(1, 0, 0))
			.normalize(),
		e2 = v3().crossVectors(axis, e1),
		open = Float64Array.from(H.limits, ([a]) => Math.min(0, Math.max(a, -0.15))),
		spots = hook ? [[-0.004, 0], [0.004, 0], [0.012, 0]] : [[-0.012, 0], [-0.028, 0], [-0.012, 0.015]], // prettier-ignore
		front = S.palm;
	for (const i of [0, 1, 2, 3]) open[H.joints[H.fingers[i].joints[0]].dofs[0].i] = 0; // no spread
	for (const d of ['abduct', 'spread', 'roll']) open[S.thumbDof(d)] = 0;
	// a hook leaves the thumb out, resting beside the hand
	// its fingers come already curled: straight ones would catch on the uprights of a narrow handle
	if (hook) for (const fi of [0, 1, 2, 3]) S.flex[fi].forEach((d, l) => (open[d] = Math.min(H.limits[d][1], [0.75, 1.25, 0.7][l])));
	if (hook) S.flex[4].forEach((d, l) => (open[d] = [0.1, 0.3, 0.2][l]));
	for (let k = 0; k < 12; k++) {
		const a = (k * Math.PI) / 6,
			n = e1.clone().multiplyScalar(Math.cos(a)).addScaledVector(e2, Math.sin(a)); // out of the prop, towards the palm
		if (from && n.dot(from) < 0.5) continue;
		for (const flip of [1, -1])
			for (const tilt of hook ? [0, 0.2, -0.2] : [0, 0.35])
				for (const [u, s] of spots) {
					// the palm faces -n: normal = across x up (right hand)
					const across = axis
							.clone()
							.multiplyScalar(flip)
							.applyAxisAngle(n, tilt * flip),
						up = v3().crossVectors(across, n).multiplyScalar(hand),
						R = S.turn(across, up),
						anchor = H.crease.clone().addScaledVector(H.up, u).addScaledVector(H.across, s).applyMatrix4(R),
						ang = open.slice();
					let back = solid.radius + 0.15,
						ok = false;
					for (let it = 0; it < 80; it++) {
						S.W.copy(R).setPosition(at.clone().addScaledVector(n, back).sub(anchor));
						S.place(ang);
						const room = Math.min(...front.map(i => S.gap(i)));
						if (room < TOL) {
							ok = it > 0;
							break;
						}
						back -= Math.max(room * 0.95, 2e-4);
						if (back < -solid.radius) break;
					}
					if (!ok) continue;
					const others = [...S.palm];
					let t = 0;
					for (const fi of [0, 1, 2, 3]) {
						// a finger whose straight pose runs into the prop starts bent
						for (let b = 0; b < 8 && S.byF[fi].some(i => S.gap(i) < -0.002); b++) {
							S.flex[fi].forEach(d => (ang[d] = Math.min(H.limits[d][1], ang[d] + 0.12)));
							S.place(ang);
						}
						S.close(fi, ang, others);
						t += S.closeness(fi);
					}
					const palm = S.palm.filter(i => S.gap(i) < 0.004).length,
						deep = Math.max(0, ...H.balls.map((b, i) => (b.f === 4 ? 0 : -S.gap(i))));
					out.push({
						wrist: S.W.clone(),
						ang,
						rank: t + (hook ? 4 * up.dot(down) : Math.min(palm, 4) * 0.5) - deep * (hook ? 1500 : 400) - tilt
					});
				}
	}
	out.sort((a, b) => b.rank - a.rank);
	return hook ? out : out.slice(0, 48).map(g => thumb(S, g, axis));
}
// the thumb, looked for only where the fingers already hold well
function thumb(S, g, axis) {
	const { H } = S,
		others = H.balls.map((_, i) => i).filter(i => H.balls[i].f !== 4 && H.balls[i].l !== 0);
	let best = null;
	S.W.copy(g.wrist);
	for (const ab of [0, 0.4, 0.8])
		for (const sp of [-0.3, 0.1, 0.5])
			for (const ro of [0, 0.4, 0.8]) {
				const a = g.ang.slice();
				for (const [d, x] of [['abduct', ab], ['spread', sp], ['roll', ro]]) a[S.thumbDof(d)] = x; // prettier-ignore
				S.place(a);
				if (S.byF[4].some(i => S.gap(i) < -0.003)) continue;
				S.close(4, a, others);
				const tip = S.byF[4].some(i => H.balls[i].l === 2 && S.gap(i) < 0.004),
					c =
						S.closeness(4) +
						2 * S.opposed(a) +
						(S.long ? 3 * S.across(axis) * Math.max(0, Math.min(1, 2 * S.opposed(a))) : 0) +
						(tip ? 1 : 0);
				if (!best || c > best.c) best = { c, a };
			}
	return { wrist: g.wrist, ang: best ? best.a : g.ang, rank: g.rank + (best ? best.c : -3) };
}
