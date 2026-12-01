// Solves every grip on every test prop and prints what the independent checker measures. node tools/measure.mjs [character ...]
import { Vector3 } from 'three';
import { readHand, solidOf, findGrasps, checkHold } from '../src/index.js';
import { sheet } from './draw.mjs';
import { person, prop } from '../test/util.mjs';
const CASES = [
	['rod', 'wrap'],
	['ring', 'hook'],
	['jar', 'wrap'],
	['ball', 'wrap'],
	['pen', 'pinch'],
	['pen', 'tripod'],
	['card', 'pinch'],
	['book', 'clamp']
];
const views = [];
const who = process.argv.slice(2);
for (const k of who.length ? who : ['farmer', 'woman', 'king'])
	for (const side of ['R', 'L']) {
		const o = await person(k),
			H = readHand(o, side, o.scale.y);
		for (const [p, type] of CASES) {
			if (process.env.ONLY && !process.env.ONLY.split(',').includes(p)) continue;
			const S = solidOf(prop(p)),
				t = performance.now(),
				G = findGrasps(
					H,
					S,
					p === 'ring' ? { type, at: new Vector3(0, 0.1, 0), axis: new Vector3(1, 0, 0), from: new Vector3(0, 0, 1) } : { type }
				),
				ms = performance.now() - t;
			if (!G.length) {
				console.log(k, side, p, type, 'NOTHING FOUND');
				continue;
			}
			const g = G[0],
				c = checkHold(H, S, g);
			views.push([H, S, g]);
			console.log(
				`${k} ${side} ${(p + ' ' + type).padEnd(12)} deep ${c.deep.toFixed(1)}(${c.where}) through ${c.through.toFixed(1)} cross ${c.crossing} gap ${c.gap.map(x => x.toFixed(1)).join(' ')} palm ${c.palm.toFixed(1)} self ${c.self.toFixed(1)} round ${g.round.toFixed(2)} opp ${g.opposed.toFixed(2)} | touch ${g.fingers.join('')} ${g.stable ? 'holds' : 'SLIPS'} effort ${g.effort.toFixed(1)} robust ${g.robust.toFixed(2)} | ${(ms / 1e3).toFixed(1)} s`
			);
		}
	}
sheet(views, 'out/holds.png');
