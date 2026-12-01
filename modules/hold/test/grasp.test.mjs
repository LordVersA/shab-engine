// Grasp quality, measured by check.js (not by the solver). npm test does one character; npm run test:grasps the whole cast (minutes, one process per core).
// CAST=farmer,woman for others.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { KINDS, person, prop } from './util.mjs';
import { checkHold, findGrasps, findPairs, readHand, solidOf } from '../src/index.js';

const ring = { at: new Vector3(0, 0.1, 0), axis: new Vector3(1, 0, 0), from: new Vector3(0, 0, 1) },
	X = new Vector3(1, 0, 0);
export const CASES = [
	['rod', { type: 'wrap' }, [0, 1, 2, 3, 4]],
	['jar', { type: 'wrap' }, [0, 1, 2, 3, 4]],
	['ball', { type: 'wrap' }, [0, 1, 2, 3, 4]],
	['ring', { type: 'hook', ...ring }, [0, 1, 2, 3]],
	['pen', { type: 'pinch' }, [0, 4]],
	['pen', { type: 'tripod' }, [0, 1, 4]],
	['card', { type: 'pinch' }, [0, 4]],
	['book', { type: 'clamp' }, [0, 1, 2, 3, 4]]
];
const cast = process.env.CAST ? process.env.CAST.split(',') : KINDS.slice(0, 1);
for (const k of cast)
	test(`grasps: ${k}`, async () => {
		const o = await person(k),
			bad = [];
		for (const side of ['R', 'L']) {
			const H = readHand(o, side, o.scale.y);
			for (const [p, grip, need] of CASES) {
				const S = solidOf(prop(p)),
					g = findGrasps(H, S, grip)[0],
					c = checkHold(H, S, g),
					fail = [];
				if (c.deep > 3.5) fail.push(`${c.deep.toFixed(1)} mm deep`);
				if (c.through > 3) fail.push(`through ${c.through.toFixed(1)}`);
				if (c.crossing) fail.push('a finger goes through it');
				if (c.self > 4) fail.push(`fingers ${c.self.toFixed(1)} mm inside each other`);
				if (c.over > 1e-6) fail.push('a joint past its range');
				if (!g.stable) fail.push('slips');
				for (const f of need) if (c.gap[f] > 4) fail.push(`finger ${f} ${c.gap[f].toFixed(1)} mm away`);
				if (grip.type === 'hook' && c.palm > 10) fail.push(`palm ${c.palm.toFixed(1)} mm away`);
				if (p === 'rod' && (g.round < 0.5 || g.opposed < 0.2))
					fail.push(`thumb not round it (${g.round.toFixed(2)}, ${g.opposed.toFixed(2)})`);
				if (p === 'jar' && g.opposed < 0.1) fail.push(`thumb not against the fingers (${g.opposed.toFixed(2)})`);
				if (fail.length) bad.push(`${k} ${side} ${p} ${grip.type}: ${fail.join(', ')}`);
			}
		}
		if (process.env.LOOSE) console.log(bad.join('\n'));
		else assert.deepEqual(bad, []);
	});
test('two palms carry a box that one cannot', async () => {
	const o = await person('farmer'),
		H = s => readHand(o, s, o.scale.y),
		S = solidOf(prop('box')),
		face = s => ({ type: 'press', at: new Vector3(0.15 * s, 0, 0), axis: X.clone().multiplyScalar(s), from: new Vector3(0, 0, 1) }),
		p = findPairs(H('R'), H('L'), S, { R: face(-1), L: face(1) })[0];
	assert(p && p.stable && !p.R.stable, 'both hold it, one does not');
	for (const s of ['R', 'L']) {
		const c = checkHold(H(s), S, p[s]);
		assert(c.deep < 3.5 && c.palm < 2 && !c.crossing, JSON.stringify(c));
	}
});
