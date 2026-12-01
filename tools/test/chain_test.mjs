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
const sat = x => Math.max(0, Math.min(1, x));
const clips = {};
for (const f of 'mf')
	for (const d of ['ual', 'gen'])
		for (const c of JSON.parse(fs.readFileSync(`assets/models/${d}/${f}.json`)))
			(clips[f] ||= {})[c.name] = Object.assign(THREE.AnimationClip.parse(c), { root: c.root });
const fns = evalSrc(
	['core/strict.js', 'actors/ik.js', 'actors/drive.js', 'actors/moments.js', 'actors/perform.js'],
	{
		THREE,
		sat,
		clipOf: (k, n) => clips[k][n],
		_q: new THREE.Quaternion(),
		_v: new THREE.Vector3(),
		I: new THREE.Quaternion(),
		v3: (x, y, z) => new THREE.Vector3(x, y, z)
	},
	['perform', 'inertial']
);
const make = async (fam, file, seq) => {
	const o = (await load(`assets/models/${file}.glb`)).scene;
	o.scale.setScalar(1);
	const g = new THREE.Group();
	g.position.set(5, 0, 12.5);
	g.rotation.y = 0.5;
	g.add(o);
	const mixer = Object.assign(new THREE.AnimationMixer(o), { t0: 0, speed: 1 }),
		a = { kind: fam, g, o, mixer };
	fns.perform(a, seq);
	return a;
};
const at = (a, t) => {
	(a.mixer.pre || []).forEach(([b, q, p]) => {
		b.quaternion.copy(q);
		b.position.copy(p);
	});
	a.mixer.pre = null;
	fns.inertial(a.mixer, t);
	a.g.updateMatrixWorld(true);
	const r = {};
	a.o.traverse(b => {
		if (b.isBone && b.name !== 'Root') r[b.name] = b.getWorldPosition(new THREE.Vector3());
	});
	return r;
};
const C = {
	m: [
		[
			'stagger + cry',
			[
				[0, 'stagger'],
				[2.6, 'cry_knees', 0.5]
			]
		],
		[
			'getup + idle',
			[
				[0, 'get_up'],
				[3.8, 'Idle_Talking_Loop', 0.6]
			]
		],
		[
			'stagger cry stand',
			[
				[0, 'stagger'],
				[2.6, 'cry_knees', 0.5],
				[6.4, 'stand_up', 0.5]
			]
		]
	],
	f: [
		[
			'sneak turn sneak',
			[
				[0, 'sneak'],
				[2.5, 'turn_around', 0.5],
				[5.4, 'sneak', 0.5]
			]
		],
		[
			'idle turn idle',
			[
				[0, 'Idle_Loop'],
				[1, 'turn_around', 0.5],
				[4, 'Idle_Loop', 0.5]
			]
		]
	]
};
for (const [fam, file] of [
	['m', 'farmer'],
	['f', 'woman']
])
	for (const [name, seq] of C[fam]) {
		const end = seq.at(-1)[0] + 2.5,
			N = Math.round(end * 60),
			a = await make(fam, file, seq),
			P = [];
		for (let i = 0; i <= N; i++) P.push(at(a, i / 60));
		const b = await make(fam, file, seq),
			ord = [...P.keys()].sort((x, y) => ((x * 7919) % (N + 1)) - ((y * 7919) % (N + 1)));
		let od = 0;
		for (const i of ord) {
			const q = at(b, i / 60);
			for (const k in q) od = Math.max(od, q[k].distanceTo(P[i][k]));
		}
		const step = k => P.slice(1).map((p, i) => p[k].distanceTo(P[i][k]) * 100),
			hip = step('Body'),
			worst = Object.keys(P[0]).reduce(
				(w, k) => {
					const s = Math.max(...seq.slice(1).map(([t]) => step(k)[Math.round(t * 60) - 1]));
					return s > w[0] ? [s, k] : w;
				},
				[0, '']
			);
		const A = k =>
			P.slice(2).map(
				(p, i) =>
					p[k]
						.clone()
						.add(P[i][k])
						.sub(P[i + 1][k])
						.sub(P[i + 1][k])
						.length() * 100
			);
		const ja = A('Body'),
			ji = ja.indexOf(Math.max(...ja));
		console.log(
			'   biggest hip accel at',
			((ji + 1) / 60).toFixed(2),
			's; switches',
			seq.map(x => x[0]).join(','),
			'clip durs',
			seq.map(x => clips[fam][x[1]].duration.toFixed(2)).join(',')
		);
		// slide: distance a foot travels while it is down (ankle within 1.5 cm of its lowest) in the second after a switch
		{
			let w = [0, '', 0];
			for (const k in P[0])
				for (const [t] of seq.slice(1))
					for (let i = Math.round(t * 60) - 1; i < Math.round(t * 60) + 50; i++) {
						const s =
							P[i + 1][k]
								.clone()
								.add(P[i - 1][k])
								.sub(P[i][k])
								.sub(P[i][k])
								.length() * 100;
						if (s > w[0]) w = [s, k, (i / 60 - t).toFixed(2)];
					}
			console.log('    worst one-frame jerk in the fade:', w[0].toFixed(1), 'cm', w[1], 'at +' + w[2] + ' s');
		}
		const sw = seq.slice(1).map(([t, c]) => {
			const i0 = Math.round(t * 60),
				out = ['FootL', 'FootR'].map(k => {
					const lo = Math.min(...P.slice(i0, i0 + 60).map(p => p[k].y));
					let d = 0;
					for (let i = i0; i < i0 + 60; i++)
						if (P[i][k].y < lo + 0.015 && P[i + 1][k].y < lo + 0.015)
							d += Math.hypot(P[i + 1][k].x - P[i][k].x, P[i + 1][k].z - P[i][k].z) * 100;
					return d.toFixed(0);
				});
			return `${c}: slide on the ground L ${out[0]} R ${out[1]} cm`;
		});
		console.log(
			name.padEnd(18),
			'| hips max step',
			Math.max(...hip).toFixed(1),
			'cm/frame(60) | worst bone step at a switch',
			worst[0].toFixed(1),
			worst[1],
			'| hips accel max',
			Math.max(...A('Body')).toFixed(2),
			'| out-of-order diff',
			od.toExponential(1),
			'\n   ',
			sw.join(' ; ')
		);
	}
