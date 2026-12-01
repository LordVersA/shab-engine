// Solves the holds of a project (modules/hold) and writes them to assets/models/gen/holds.json, which carry() reads.
// Usage: node modules/hold/tools/bake.mjs <holds.js> [name ...]   (a name on its own re-solves only that one)
// A picture of every hold lands in out/holds/<name>.png: look at them.
import fs from 'fs';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Mesh, Vector3 } from 'three';
import { checkHold, findGrasps, findPairs, packHold, readHand, solidOf } from '../src/index.js';
import { sheet } from './draw.mjs';
import { gltf } from './gltf.mjs';

const models = new URL('../../../assets/models/', import.meta.url),
	file = new URL('gen/holds.json', models),
	[src, ...only] = process.argv.slice(2);
if (!src) throw new Error('usage: hold_bake.mjs <holds.js> [name ...]');
const { HOLDS } = await import(new URL(src, `file://${process.cwd()}/`)),
	out = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : {},
	heads = JSON.parse(fs.readFileSync(new URL('gen/sdf.json', models)));
const person = async k => {
	const b = fs.readFileSync(new URL(k + '.glb', models)),
		g = await new Promise((ok, no) => new GLTFLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '', ok, no));
	g.scene.scale.setScalar(1.75 / heads[k].Head.H);
	g.scene.updateMatrixWorld(true);
	return g.scene;
};
const V = a => a && new Vector3(...a),
	grip = g => ({ ...g, at: V(g.at), axis: V(g.axis), from: V(g.from) });
for (const n of only) if (!HOLDS[n]) throw new Error(`no hold "${n}" in ${src} (${Object.keys(HOLDS).join(', ')})`);
let bad = 0;
for (const [name, h] of Object.entries(HOLDS)) {
	if (only.length && !only.includes(name)) continue;
	const o = h.make ? new Mesh(h.make()) : await gltf(new URL(`ph/${h.prop}/${h.prop}.gltf`, models));
	o.scale.setScalar(h.scale ?? 1);
	const solid = solidOf(o),
		views = [],
		down = V(h.down || [0, -1, 0]);
	out[name] = { prop: h.prop, size: solid.size.toArray(), who: {} };
	for (const who of h.who) {
		const p = await person(who),
			H = s => readHand(p, s, p.scale.y),
			sides = ['R', 'L'].filter(s => h[s]),
			hands = Object.fromEntries(sides.map(s => [s, H(s)])),
			G =
				sides.length === 2
					? findPairs(hands.R, hands.L, solid, { R: grip(h.R), L: grip(h.L) }, { max: 24, down })
					: findGrasps(hands[sides[0]], solid, grip(h[sides[0]]), { max: 24, down }).map(g => ({
							[sides[0]]: g,
							stable: g.stable,
							score: g.score
						}));
		if (!G.length) throw new Error(`${name}: ${who} finds no way to hold it`);
		// the arm may take any of those nearly as good as the best, so each one is measured, and the bad ones are left out
		const near = G.filter(g => g.score > G[0].score - 0.5),
			seen = new Map(),
			faults = g => {
				const bad = g.stable ? [] : ['slips'];
				for (const s of sides) {
					const c = seen.get(g[s]) || checkHold(hands[s], solid, g[s]);
					seen.set(g[s], c);
					if (c.deep > 4) bad.push(`${s} ${c.deep.toFixed(1)} mm deep`);
					if (c.crossing) bad.push(`${s} a finger goes through`);
					if (c.self > 4) bad.push(`${s} fingers inside each other`);
					if (c.palm > 5 && ['wrap', 'hook', 'press'].includes(g[s].type)) bad.push(`${s} palm ${c.palm.toFixed(0)} mm off`);
				}
				return bad;
			},
			ok = near.filter(g => !faults(g).length),
			best = ok.length ? ok : near.slice(0, 1);
		if (!ok.length) bad++;
		for (const s of sides) {
			const c = seen.get(best[0][s]);
			console.log(
				`${name.padEnd(10)} ${who} ${s} ${best[0][s].type.padEnd(6)} deep ${c.deep.toFixed(1)} palm ${c.palm.toFixed(1)} fingers ${c.gap.map(x => x.toFixed(0)).join(' ')} | ${ok.length} of ${near.length} ways ${ok.length ? 'ok' : 'BAD: ' + faults(best[0]).join(', ')}`
			);
			views.push([hands[s], solid, best[0][s]]);
		}
		out[name].who[who] = best.map(g => Object.fromEntries(sides.map(s => [s, packHold(hands[s], g[s])])));
	}
	sheet(views, `out/holds/${name}.png`);
}
fs.writeFileSync(file, JSON.stringify(out));
if (bad) process.exitCode = 1;
