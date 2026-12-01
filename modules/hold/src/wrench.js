import { Vector3 } from 'three';
import { solveLP } from './lp.js';

// Can these contacts carry the object? Each one may push anywhere inside its friction cone; a linear program finds the least total
// force that balances a load. Ported from Handhold (MIT, see NOTICE), src/core/grasp/quality.ts.
// contacts: [{ p, n }], n = out of the object. effort: squeeze needed, in weights. robust 0-1: pushes and twists from every side.
const AX = [0, 1, 2].flatMap(i => [1, -1].map(s => new Vector3().setComponent(i, s)));
export function wrench(contacts, { com, lever, gravity = new Vector3(0, -1, 0), friction = 0.6 }) {
	if (!contacts.length) return { stable: false, effort: Infinity, robust: 0 };
	const per = 7,
		n = contacts.length * per,
		A = new Float64Array(6 * n),
		cost = new Float64Array(n).fill(1),
		b = new Float64Array(6),
		t1 = new Vector3(),
		t2 = new Vector3(),
		d = new Vector3(),
		arm = new Vector3(),
		tau = new Vector3();
	contacts.forEach((c, i) => {
		t1.set(Math.abs(c.n.x) < 0.9 ? 1 : 0, Math.abs(c.n.x) < 0.9 ? 0 : 1, 0);
		t1.addScaledVector(c.n, -t1.dot(c.n)).normalize();
		t2.crossVectors(c.n, t1);
		arm.subVectors(c.p, com);
		for (let k = 0; k < per; k++) {
			d.copy(c.n).negate();
			const a = (k / 6) * 2 * Math.PI;
			if (k < 6)
				d.addScaledVector(t1, friction * Math.cos(a))
					.addScaledVector(t2, friction * Math.sin(a))
					.normalize();
			tau.crossVectors(arm, d).divideScalar(lever);
			[d.x, d.y, d.z, tau.x, tau.y, tau.z].forEach((v, r) => (A[r * n + i * per + k] = v));
		}
	});
	const resist = (f, t) => {
		[f.x, f.y, f.z, t.x, t.y, t.z].forEach((v, i) => (b[i] = -v));
		const r = solveLP(A, b, cost, 6, n);
		return r.feasible && r.value > 0 ? Math.min(1, Math.hypot(...b) / r.value) : 0;
	};
	const O = new Vector3(),
		worth = q => (q > 0 ? 0.5 + 0.5 * q : 0);
	let robust = 0;
	for (const a of AX) robust += worth(resist(a, O)) + worth(resist(O, a.clone().multiplyScalar(0.5)));
	const hold = resist(gravity, O);
	return { stable: hold > 1 / 12, effort: hold ? 1 / hold : Infinity, robust: robust / 12 };
}
