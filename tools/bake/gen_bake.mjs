// Retarget generated motion (sources/motion/*.json, tools/generate/motion_gen.py pick) onto our Quaternius characters.
// Like ual_bake.mjs: each bone gets the source's world rotation from T-pose. Then, measured on the real skin: the body is lifted out of the floor,
// hands that would go through it stop on it (arm IK), planted feet are locked in place (leg IK).
// Output: assets/models/gen/<m|f>.json. Root motion stays in the clip (Body bone). Usage: node tools/bake/gen_bake.mjs
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import fs from 'fs';
process.chdir(new URL('../..', import.meta.url).pathname); // the engine folder
import { execFileSync } from 'child_process';
const load = f =>
	new Promise((res, rej) => {
		const b = fs.readFileSync(f);
		new GLTFLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '', res, rej);
	});
const S2 = (a, b) =>
	[
		['L', 'Left'],
		['R', 'Right']
	].map(([s, S]) => [a + s, S + b]);
const MAP = Object.fromEntries([
	['Body', 'Hips'],
	['Hips', 'Hips'],
	['Abdomen', 'Spine1'],
	['Torso', 'Spine2'],
	['Chest', 'Chest'],
	['Neck', 'Neck1'],
	['Head', 'Head'],
	...S2('Shoulder', 'Shoulder'),
	...S2('UpperArm', 'Arm'),
	...S2('LowerArm', 'ForeArm'),
	...S2('Wrist', 'Hand'),
	...S2('UpperLeg', 'Leg'),
	...S2('LowerLeg', 'Shin'),
	...S2('Foot', 'Foot')
]);
const wq = o => o.getWorldQuaternion(new THREE.Quaternion()),
	wp = o => o.getWorldPosition(new THREE.Vector3()),
	V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const r4 = a => Array.from(a, x => Math.round(x * 1e4) / 1e4),
	still = (v, n, e) => v.every((x, i) => Math.abs(x - v[i % n]) < e),
	r5 = (a, k = 1e5) => Array.from(a, x => Math.round(x * k) / k); /* positions are in 1/100 m here: 4 decimals would be 1 cm steps */
const blur = (a, r) =>
	a.map((_, i) => {
		let s = 0,
			w = 0;
		for (let k = -r * 2; k <= r * 2; k++) {
			const g = Math.exp((-k * k) / (r * r)),
				j = Math.min(a.length - 1, Math.max(0, i + k));
			s += a[j] * g;
			w += g;
		}
		return s / w;
	});
const upper = (a, r) =>
	blur(
		a.map((_, i) => Math.max(...a.slice(Math.max(0, i - r), i + r + 1))),
		r / 2
	); // smooth, and (almost) never below a
const turn = (b, q) => {
	b.quaternion.copy(
		wq(b.parent)
			.invert()
			.multiply(q.clone().multiply(wq(b)))
	);
	b.updateMatrixWorld(true);
}; // rotate a bone by a world rotation
function ik(up, lo, end, target) {
	// two-bone IK that keeps the plane the limb already bends in
	const A = wp(up),
		B = wp(lo),
		C = wp(end),
		l1 = A.distanceTo(B),
		l2 = B.distanceTo(C),
		d = Math.min((l1 + l2) * 0.999, Math.max(Math.abs(l1 - l2) * 1.001, A.distanceTo(target)));
	const ab = A.clone().sub(B).normalize(),
		cb = C.clone().sub(B).normalize(),
		ax = V().crossVectors(ab, cb);
	if (ax.length() < 1e-4) return;
	turn(
		lo,
		new THREE.Quaternion().setFromAxisAngle(
			ax.normalize(),
			Math.acos(THREE.MathUtils.clamp((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2), -1, 1)) -
				Math.acos(THREE.MathUtils.clamp(ab.dot(cb), -1, 1))
		)
	);
	turn(up, new THREE.Quaternion().setFromUnitVectors(wp(end).sub(A).normalize(), target.clone().sub(A).normalize()));
}
const files = fs
	.readdirSync('sources/motion')
	.filter(f => f.endsWith('.json'))
	.sort();
fs.mkdirSync('assets/models/gen', { recursive: true });
for (const [fam, kind] of Object.entries({ m: 'farmer', f: 'woman' })) {
	const o = (await load(`assets/models/${kind}.glb`)).scene,
		skins = [];
	let sk;
	o.traverse(m => {
		if (m.isSkinnedMesh) {
			skins.push(m);
			if (!sk || m.skeleton.bones.length > sk.bones.length) sk = m.skeleton;
		}
	});
	sk.pose();
	o.updateMatrixWorld(true);
	const bones = sk.bones,
		G = n => o.getObjectByName(n),
		P0 = new Map(bones.map(b => [b, b.position.clone()])),
		Q0 = new Map(bones.map(b => [b, b.quaternion.clone()])),
		W0 = new Map(bones.map(b => [b, wq(b)]));
	const roots = bones.filter(b => !b.parent.isBone),
		body = G('Body');
	const legs = ['L', 'R'].map(s => ({ s, up: G('UpperLeg' + s), lo: G('LowerLeg' + s), end: G(`LowerLeg${s}_end`), f: G('Foot' + s) })),
		arms = ['L', 'R'].map(s => ({ s, up: G('UpperArm' + s), lo: G('LowerArm' + s), end: G('Wrist' + s) }));
	legs.forEach(l => {
		l.off = wp(l.f).sub(wp(l.end));
	});
	// skin vertices by body part (the bone that moves them most), to know how far each part is from the floor
	const part = n =>
		/^Foot|Toe/.test(n)
			? 'foot' + n.match(/[LR]/g).pop()
			: /^(Wrist|Index|Middle|Ring|Pinky|Thumb)/.test(n)
				? 'hand' + (/L(_end)?$/.test(n) ? 'L' : 'R')
				: /^LowerArm/.test(n)
					? 'fore'
					: 'body';
	const verts = [];
	for (const m of skins) {
		const I = m.geometry.attributes.skinIndex,
			Wt = m.geometry.attributes.skinWeight;
		if (m.name === 'Sword') continue;
		for (let i = 0; i < I.count; i += 2) {
			let b = 0;
			for (let k = 1; k < 4; k++) if (Wt.getComponent(i, k) > Wt.getComponent(i, b)) b = k;
			verts.push([m, i, part(m.skeleton.bones[I.getComponent(i, b)].name)]);
		}
	}
	const low = () => {
			const L = {};
			for (const [m, i, p] of verts) {
				m.getVertexPosition(i, _v);
				_v.applyMatrix4(m.matrixWorld);
				if (!(L[p] <= _v.y)) L[p] = _v.y;
			}
			return L;
		},
		_v = V();
	const rest = low(),
		y0 = Math.min(...Object.values(rest)),
		hip = wp(G('Hips')).y - y0; // y0 = floor
	const wp0 = wp(body);
	const out = [];
	console.log(fam, kind, 'hip height', hip.toFixed(3), 'floor', y0.toFixed(3));
	// the skeleton and skin points for contact_opt.py (metres-ish: scaled to the source's size, T-pose, world axes)
	const feet = l => {
		l.f.position.copy(
			l.f.parent.worldToLocal(wp(l.end).add(l.off.clone().applyQuaternion(wq(l.f).multiply(W0.get(l.f).clone().invert()))))
		);
		l.f.updateMatrixWorld(true);
	};
	const mapped = bones.filter(b => MAP[b.name]).map(b => b.name),
		names = mapped.filter(n => !/^Foot/.test(n));
	for (const x of ['L', 'R']) names.push('Foot' + x);
	const J2 = new Map(names.map((n, i) => [n, i])),
		up1 = b => {
			for (let p = b.parent; p; p = p.parent) if (J2.has(p.name)) return J2.get(p.name);
			return -1;
		};
	const U = 1.005 / hip,
		sp0 = p =>
			p
				.clone()
				.sub(V(0, y0, 0))
				.multiplyScalar(U)
				.toArray(),
		solver = {
			names,
			parent: names.map(n => (/^Foot/.test(n) ? J2.get('LowerLeg' + n.slice(-1)) : up1(G(n)))),
			rest: names.map(n => sp0(wp(/^Foot/.test(n) ? legs.find(l => l.s === n.slice(-1)).end : G(n)))),
			pts: [],
			fps: 30,
			clips: []
		},
		jobs = [];
	{
		const by = {};
		for (const [m, i] of verts) {
			const I = m.geometry.attributes.skinIndex,
				Wt = m.geometry.attributes.skinWeight;
			let b = 0;
			for (let k = 1; k < 4; k++) if (Wt.getComponent(i, k) > Wt.getComponent(i, b)) b = k;
			const B = m.skeleton.bones[I.getComponent(i, b)],
				j = J2.has(B.name) ? J2.get(B.name) : up1(B);
			if (j < 0) continue;
			m.getVertexPosition(i, _v);
			(by[j] ||= []).push(_v.applyMatrix4(m.matrixWorld).clone());
		}
		for (const [j, L] of Object.entries(by)) {
			const c = [L[0]];
			while (c.length < Math.min(14, L.length)) {
				let best = null,
					bd = -1;
				for (const p of L) {
					const q = Math.min(...c.map(x => x.distanceToSquared(p)));
					if (q > bd) {
						bd = q;
						best = p;
					}
				}
				c.push(best);
			}
			c.forEach(p => solver.pts.push([+j, ...sp0(p)]));
		}
	}
	for (const file of files) {
		const d = JSON.parse(fs.readFileSync(`sources/motion/${file}`)),
			N = d.root.length,
			k = hip / d.hip0,
			cm = (100 * d.hip0) / hip; // cm = model units -> real cm
		const bodyPW = wq(body.parent).invert(),
			bodyPS = body.parent.getWorldScale(V()).x;
		const put = i => {
			bones.forEach(b => {
				b.position.copy(P0.get(b));
				b.quaternion.copy(Q0.get(b));
			});
			const r = d.root[i];
			body.position.add(
				V((r[0] - d.root[0][0]) * k, r[1] * k - hip, (r[2] - d.root[0][2]) * k)
					.applyQuaternion(bodyPW)
					.divideScalar(bodyPS)
			);
			o.updateMatrixWorld(true);
			const walk = b => {
				const q = d.q[MAP[b.name]];
				if (q) {
					b.quaternion.copy(
						wq(b.parent)
							.invert()
							.multiply(new THREE.Quaternion(...q[i]).multiply(W0.get(b)))
					);
					b.updateMatrixWorld(true);
				}
				b.children.forEach(c => c.isBone && walk(c));
			};
			roots.forEach(walk);
			legs.forEach(feet);
		};
		put(0);
		const J = solver.names;
		solver.clips.push({ name: d.name, root: [], G: [] });
		const C = solver.clips.at(-1);
		for (let i = 0; i < N; i++) {
			put(i);
			C.root.push(
				wp(body)
					.sub(V(0, y0, 0))
					.multiplyScalar(cm / 100)
					.toArray()
			);
			C.G.push(J.map(n => (n === 'Body' ? d.q.Hips : d.q[MAP[n]] || [0, 0, 0, 1])[i] || [0, 0, 0, 1]));
		}
		jobs.push({ d, N, cm, put });
	}
	fs.mkdirSync('out/motion', { recursive: true });
	fs.writeFileSync('out/motion/_in.json', JSON.stringify(solver));
	execFileSync(
		(process.env.KIMODO_DIR || process.env.HOME + '/kimodo-models') + '/venv/bin/python',
		['-W', 'ignore', 'tools/bake/contact_opt.py', 'out/motion/_in.json', 'out/motion/_out.json'],
		{ stdio: 'inherit' }
	);
	const solved = JSON.parse(fs.readFileSync('out/motion/_out.json'));
	for (const [ci, { d, N, cm }] of jobs.entries()) {
		const R = solved[ci],
			root = [],
			tr = new Map(bones.map(b => [b, { q: [], p: [] }])),
			after = [],
			X0 = V(...R.root[0]),
			bodyPW = wq(body.parent).invert(),
			bodyPS = body.parent.getWorldScale(V()).x;
		const yaw = i => {
			const v = V(1, 0, 0).applyQuaternion(new THREE.Quaternion(...d.q.Hips[i]));
			return Math.atan2(-v.z, v.x);
		}; // facing from the hips' left-right axis (also defined when lying on the back)
		const set = i => {
			bones.forEach(b => {
				b.position.copy(P0.get(b));
				b.quaternion.copy(Q0.get(b));
			});
			o.updateMatrixWorld(true);
			const want = V(...R.root[i])
				.sub(V(X0.x, 0, X0.z))
				.multiplyScalar(100 / cm)
				.add(V(wp0.x, y0, wp0.z));
			body.position.copy(body.parent.worldToLocal(want));
			body.updateMatrixWorld(true);
			const walk = b => {
				const k = J2.get(b.name);
				if (k !== undefined) {
					b.quaternion.copy(
						wq(b.parent)
							.invert()
							.multiply(new THREE.Quaternion(...R.G[i][k]).multiply(W0.get(b)))
					);
					b.updateMatrixWorld(true);
				}
				b.children.forEach(c => c.isBone && walk(c));
			};
			roots.forEach(walk);
			legs.forEach(feet);
		};
		for (let i = 0; i < N; i++) {
			set(i);
			const b = wp(body);
			root.push(...r5([b.x - wp0.x, b.z - wp0.z, yaw(i)]));
			after.push((Math.min(...Object.values(low())) - y0) * cm);
			bones.forEach(b => {
				tr.get(b).q.push(...b.quaternion.toArray());
				tr.get(b).p.push(...b.position.toArray());
			});
		}
		const T = Array.from({ length: N }, (_, i) => i / d.fps),
			T2 = [0, T[N - 1]],
			tracks = [];
		for (const [b, { q, p }] of tr) {
			const sq = still(q, 4, 2e-3),
				sp = still(p, 3, 1e-6);
			tracks.push(
				new THREE.QuaternionKeyframeTrack(`${b.name}.quaternion`, sq ? T2 : T, r5(sq ? [...q.slice(0, 4), ...q.slice(0, 4)] : q)),
				new THREE.VectorKeyframeTrack(`${b.name}.position`, sp ? T2 : T, r5(sp ? [...p.slice(0, 3), ...p.slice(0, 3)] : p, 1e7))
			);
		}
		out.push({ ...THREE.AnimationClip.toJSON(new THREE.AnimationClip(d.name, T[N - 1], tracks)), root, hand: R.hand.map(h => r5(h, 100)) }); // root: x, z, facing per frame (perform chains clips with it)
		console.log(
			' ',
			d.name.padEnd(14),
			`skin: deepest ${Math.min(...after).toFixed(1)} cm, floats up to ${Math.max(...after).toFixed(1)} cm`
		);
	}
	const f = `assets/models/gen/${fam}.json`;
	fs.writeFileSync(f, JSON.stringify(out));
	console.log(f, (fs.statSync(f).size / 1e6).toFixed(1), 'MB');
}
