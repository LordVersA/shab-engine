// hands vs own head / hat / trunk, every character x clips with hands near the body: deepest hand skin (cm) without -> with selfGuard, and the wrist's shake (max 2nd difference at 30 fps, cm).
// Usage: node tools/test/hand_test.mjs [clip ...]
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import fs from 'fs';
import { evalSrc } from './eval_src.mjs';
process.chdir(new URL('../..', import.meta.url).pathname); // the engine folder
const load = f =>
	new Promise((r, j) => {
		const b = fs.readFileSync(f);
		new GLTFLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '', r, j);
	});
const M = ['adventurer', 'businessman', 'casualman', 'farmer', 'king', 'punkman', 'swat', 'worker'],
	F = ['hooded', 'adventurerwoman', 'punkwoman', 'soldierwoman', 'suitwoman', 'woman', 'woman2'];
const AS = {},
	sat = x => Math.min(1, Math.max(0, x)),
	smooth = x => ((x = sat(x)), x * x * (3 - 2 * x));
const E = evalSrc(
	['core/strict.js', 'actors/ik.js', 'actors/hands.js', 'actors/guard.js'],
	{
		THREE,
		AS,
		CAST: Object.fromEntries([...M, ...F].map(k => [k, 1])),
		D: Math.PI / 180,
		sat,
		smooth,
		_q: new THREE.Quaternion(),
		I: new THREE.Quaternion(),
		v3: (x, y, z) => new THREE.Vector3(x, y, z),
		poseAt: (m, t) => m.setTime(Math.min(m.dur, Math.max(0, t))),
		gazePose: () => {}
	},
	['fingers', 'guardAt', 'guardApply', 'unmod', 'SDF', 'sdfAt', 'hands']
);
E.SDF.idx = JSON.parse(fs.readFileSync('assets/models/gen/sdf.json'));
{
	const b = fs.readFileSync('assets/models/gen/sdf.bin');
	E.SDF.bin = new Int8Array(b.buffer, b.byteOffset, b.length);
}
const want = process.argv.slice(2);
let bad = 0;
for (const [fam, L] of [
	['m', M],
	['f', F]
]) {
	const clips = ['ual', 'gen']
		.flatMap(d => JSON.parse(fs.readFileSync(`assets/models/${d}/${fam}.json`)))
		.map(c => Object.assign(THREE.AnimationClip.parse(c), { root: c.root, hand: c.hand }));
	const use = clips.filter(c =>
		want.length ? want.includes(c.name) : c.root || ['Idle_Talking_Loop', 'Consume', 'Idle_FoldArms_Loop'].includes(c.name)
	);
	console.log(''.padEnd(16), use.map(c => c.name.slice(0, 18).padStart(20)).join(''));
	for (const k of L) {
		const o = (await load(`assets/models/${k}.glb`)).scene,
			I = E.SDF.idx[k];
		AS[k] = { animations: clips };
		o.scale.setScalar(1.75 / I.Head.H);
		const S = [];
		o.traverse(m => m.isSkinnedMesh && S.push(m));
		o.updateMatrixWorld(true);
		const pts = [];
		for (const m of S) {
			if (/^(Sword|Backpack)/.test(m.name)) continue;
			const si = m.geometry.attributes.skinIndex,
				sw = m.geometry.attributes.skinWeight;
			for (let i = 0; i < si.count; i += 2) {
				let b = 0;
				for (let q = 1; q < 4; q++) if (sw.getComponent(i, q) > sw.getComponent(i, b)) b = q;
				if (/^(Wrist|Index|Middle|Ring|Pinky|Thumb)/.test(m.skeleton.bones[si.getComponent(i, b)].name)) pts.push([m, i]);
			}
		}
		const cell = [];
		for (const c of use) {
			const run = on => {
				const mx = new THREE.AnimationMixer(o);
				Object.assign(mx, { kind: k, t0: 0, speed: 1, noGuard: !on, dur: c.duration - 1e-3 });
				const act = mx.clipAction(c);
				act.play();
				mx.seq = [{ at: 0, act, speed: 1 }];
				let deep = 0;
				const W = { L: [], R: [] };
				const inv = {};
				for (let t = 0; t < c.duration - 0.02; t += 1 / 30) {
					E.unmod(mx);
					const gd = E.guardAt(mx, t, { lt: t });
					mx.setTime(t);
					o.updateMatrixWorld(true);
					E.fingers(mx, t, t);
					if (gd) E.guardApply(mx, gd);
					o.updateMatrixWorld(true);
					for (const s of 'LR') W[s].push(o.getObjectByName('Wrist' + s).getWorldPosition(new THREE.Vector3()));
					for (const [n, P] of Object.entries(I))
						inv[n] = new THREE.Matrix4().fromArray(P.m).multiply(o.getObjectByName(n).matrixWorld.clone().invert());
					const v = new THREE.Vector3(),
						p = new THREE.Vector3();
					for (const [m, i] of pts) {
						m.getVertexPosition(i, v);
						v.applyMatrix4(m.matrixWorld);
						for (const [n, P] of Object.entries(I)) {
							p.copy(v).applyMatrix4(inv[n]);
							const d = E.sdfAt(P, p.x, p.y, p.z);
							if (d < 1e8) deep = Math.max(deep, ((-d * 1.75) / P.H) * 100);
						}
					}
				}
				E.unmod(mx);
				mx.stopAllAction();
				mx.uncacheRoot(o);
				let sh = 0;
				for (const s of 'LR')
					for (let i = 1; i + 1 < W[s].length; i++)
						sh = Math.max(
							sh,
							W[s][i + 1]
								.clone()
								.add(W[s][i - 1])
								.sub(W[s][i])
								.sub(W[s][i])
								.length() * 100
						);
				return [deep, sh];
			};
			const a = run(false),
				b = run(true);
			if (b[0] > 1.5) bad++;
			cell.push(`${a[0].toFixed(1)}>${b[0].toFixed(1)} (${a[1].toFixed(1)}>${b[1].toFixed(1)})`.padStart(20));
		}
		console.log(k.padEnd(16), cell.join(''));
	}
}
console.log('combinations deeper than 1.5 cm:', bad);
