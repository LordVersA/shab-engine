import test from 'node:test';
import assert from 'node:assert/strict';
import { Matrix4, Vector3 } from 'three';
import { person } from './util.mjs';
import { solveSequence, Upper } from '../src/index.js';

test('sequence: one pulled frame bends a smooth curve, the ends stay put', () => {
	const { x } = solveSequence({
		n: 41,
		d: 1,
		m: 1,
		smooth: [10],
		residual: (f, x, o) => (o[0] = f === 20 ? (x[0] - 1) * 100 : x[0] * 0.01)
	});
	assert(Math.abs(x[20] - 1) < 0.01 && x[0] === 0 && x[40] === 0);
	for (let f = 1; f < 40; f++) assert(Math.abs(x[f - 1] - 2 * x[f] + x[f + 1]) < 0.03);
});
for (const k of ['farmer', 'woman', 'king'])
	test(`upper: ${k} reaches a moving goal with both hands`, async () => {
		const o = await person(k),
			U = new Upper(o, ['R', 'L']),
			n = 60,
			F = Array.from({ length: n }, () => U.frame());
		U.pose(F[0], new Float64Array(U.d));
		for (const s of ['R', 'L'])
			// the chain with no correction is the character itself
			assert(
				new Vector3().setFromMatrixPosition(U.of('Wrist' + s)).distanceTo(o.getObjectByName('Wrist' + s).getWorldPosition(new Vector3())) <
					1e-5
			);
		const base = { R: U.of('WristR').clone(), L: U.of('WristL').clone() },
			goal = f =>
				Object.fromEntries(
					['R', 'L'].map(s => [
						s,
						{
							M: new Matrix4().makeTranslation(s === 'R' ? 0.12 : -0.12, -0.15 - 0.05 * Math.sin(f / 9), 0.15).multiply(base[s]),
							w: f > 20 && f < 40 ? 1 : 0
						}
					])
				),
			t = performance.now(),
			r = solveSequence({ n, d: U.d, m: U.m, smooth: U.smooth, residual: (f, x, out) => U.residual(F[f], goal(f), x, out) });
		let worst = 0,
			jerk = 0,
			last = [];
		for (let f = 0; f < n; f++) {
			U.pose(F[f], r.x.subarray(f * U.d, f * U.d + U.d));
			const p = new Vector3().setFromMatrixPosition(U.of('WristR'));
			if (f > 20 && f < 40) worst = Math.max(worst, p.distanceTo(new Vector3().setFromMatrixPosition(goal(f).R.M)));
			last.push(p);
			if (f > 2)
				jerk = Math.max(
					jerk,
					last[f]
						.clone()
						.addScaledVector(last[f - 1], -2)
						.add(last[f - 2])
						.length()
				);
		}
		console.log(
			`${k}: worst ${(worst * 1e3).toFixed(1)} mm, acceleration ${(jerk * 1e3).toFixed(1)} mm/frame2, ${((performance.now() - t) / 1e3).toFixed(1)} s`
		);
		assert(worst < 0.02 && jerk < 0.02, `off ${(worst * 1000).toFixed(0)} mm, jerk ${(jerk * 1000).toFixed(1)} mm`);
	});
