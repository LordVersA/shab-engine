// Retarget Quaternius Universal Animation Library clips (CC0, sources/ual/*.glb) onto our Quaternius characters.
// Both rigs bind in the same T-pose, so each bone gets the source's world-space rotation delta from rest.
// Output: assets/models/ual/<m|f>.json (AnimationClip JSON), loaded by the engine next to the native clips.
// Usage: node tools/bake/ual_bake.mjs
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import fs from 'fs';
process.chdir(new URL('../..', import.meta.url).pathname); // the engine folder

const FPS = 30,
	KINDS = { m: 'farmer', f: 'woman' }; // two rig families: m = adventurer/king/farmer, f = woman/hooded (same bind pose within a family)
const load = f =>
	new Promise((res, rej) => {
		const b = fs.readFileSync(f);
		new GLTFLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '', res, rej);
	});
// our bone <- source bone (names as three sanitises them: dots dropped)
const FING = (f, i, s) =>
	[
		['Index', 'index'],
		['Middle', 'middle'],
		['Ring', 'ring'],
		['Pinky', 'pinky'],
		['Thumb', 'thumb']
	].flatMap(([a, b]) => [1, 2, 3].map(n => [`${a}${a === 'Thumb' ? n : n + 1}${s}`, f(b, n)])); // our finger bone 1 is the palm (knuckles: 2, 3, 4); the thumb has no extra bone
const MAP1 = Object.fromEntries([
	['Body', 'DEF-hips'],
	['Hips', 'DEF-hips'],
	['Abdomen', 'DEF-spine001'],
	['Torso', 'DEF-spine002'],
	['Chest', 'DEF-spine003'],
	['Neck', 'DEF-neck'],
	['Head', 'DEF-head'],
	...['L', 'R'].flatMap(s => [
		[`Shoulder${s}`, `DEF-shoulder${s}`],
		[`UpperArm${s}`, `DEF-upper_arm${s}`],
		[`LowerArm${s}`, `DEF-forearm${s}`],
		[`Wrist${s}`, `DEF-hand${s}`],
		[`UpperLeg${s}`, `DEF-thigh${s}`],
		[`LowerLeg${s}`, `DEF-shin${s}`],
		[`Foot${s}`, `DEF-foot${s}`],
		...FING((b, n) => (b === 'thumb' ? `DEF-thumb0${n}${s}` : `DEF-f_${b}0${n}${s}`), 0, s)
	])
]);
const MAP2 = Object.fromEntries([
	['Body', 'pelvis'],
	['Hips', 'pelvis'],
	['Abdomen', 'spine_01'],
	['Torso', 'spine_02'],
	['Chest', 'spine_03'],
	['Neck', 'neck_01'],
	['Head', 'Head'],
	...['L', 'R'].flatMap(s => {
		const l = s.toLowerCase();
		return [
			[`Shoulder${s}`, `clavicle_${l}`],
			[`UpperArm${s}`, `upperarm_${l}`],
			[`LowerArm${s}`, `lowerarm_${l}`],
			[`Wrist${s}`, `hand_${l}`],
			[`UpperLeg${s}`, `thigh_${l}`],
			[`LowerLeg${s}`, `calf_${l}`],
			[`Foot${s}`, `foot_${l}`],
			...FING((b, n) => `${b}_0${n}_${l}`, 0, s)
		];
	})
]);
// clips worth having for true-story drama (in-place only; *_RM root-motion clips skipped)
const PICK = {
	UAL1: [
		'Crouch_Fwd_Loop',
		'Crouch_Idle_Loop',
		'Dance_Loop',
		'Death01',
		'Driving_Loop',
		'Fixing_Kneeling',
		'Hit_Chest',
		'Hit_Head',
		'Idle_Loop',
		'Idle_Talking_Loop',
		'Idle_Torch_Loop',
		'Jog_Fwd_Loop',
		'PickUp_Table',
		'Pistol_Aim_Neutral',
		'Pistol_Idle_Loop',
		'Punch_Cross',
		'Push_Loop',
		'Sitting_Enter',
		'Sitting_Exit',
		'Sitting_Idle_Loop',
		'Sitting_Talking_Loop',
		'Sprint_Loop',
		'Walk_Formal_Loop',
		'Walk_Loop'
	],
	UAL2: [
		'Chest_Open',
		'Consume',
		'Farm_Harvest',
		'Farm_PlantSeed',
		'Farm_Watering',
		'Hit_Knockback',
		'Idle_FoldArms_Loop',
		'Idle_Lantern_Loop',
		'Idle_No_Loop',
		'Idle_Rail_Call',
		'Idle_Rail_Loop',
		'LayToIdle',
		'OverhandThrow',
		'TreeChopping_Loop',
		'Walk_Carry_Loop',
		'Yes',
		'Zombie_Walk_Fwd_Loop'
	]
};
const bindPose = o => {
	let sk;
	o.traverse(m => {
		if (m.isSkinnedMesh && (!sk || m.skeleton.bones.length > sk.bones.length)) sk = m.skeleton;
	});
	sk.pose();
	o.updateMatrixWorld(true);
	return sk;
};
const wq = o => o.getWorldQuaternion(new THREE.Quaternion()),
	wp = o => o.getWorldPosition(new THREE.Vector3());
const rd = (a, k) => Array.from(a, x => Math.round(x * k) / k); // positions are in 1/100 m here (armature scale 100): they need 7 decimals, 3 would be 10 cm steps
const still = (v, n, e) => v.every((x, i) => Math.abs(x - v[i % n]) < e); // a channel that never moves: 2 keys instead of one per frame

const SRC = {};
for (const [k, MAP] of [
	['UAL1', MAP1],
	['UAL2', MAP2]
]) {
	const g = await load(`sources/ual/${k}.glb`),
		o = g.scene;
	bindPose(o);
	const rest = {};
	for (const [ours, src] of Object.entries(MAP)) {
		const b = o.getObjectByName(src);
		if (!b) throw new Error(`${k}: no bone ${src}`);
		rest[ours] = { b, q: wq(b) };
	}
	SRC[k] = {
		o,
		MAP,
		rest,
		hip0: wp(rest.Body.b),
		mixer: new THREE.AnimationMixer(o),
		clips: PICK[k].map(n => {
			const c = g.animations.find(a => a.name === n);
			if (!c) throw new Error(`${k}: no clip ${n}`);
			return c;
		})
	};
}
fs.mkdirSync('assets/models/ual', { recursive: true });
// Quaternius rig: Root > Body > {Hips > spine.., UpperLeg > LowerLeg}; Foot.L/R are IK targets under Root (feet are skinned to them).
// So the pelvis motion goes on Body, and each foot is placed at the end of its retargeted shin.
for (const [fam, kind] of Object.entries(KINDS)) {
	const o = (await load(`assets/models/${kind}.glb`)).scene,
		sk = bindPose(o);
	const bones = sk.bones,
		restP = new Map(bones.map(b => [b, b.position.clone()])),
		restL = new Map(bones.map(b => [b, b.quaternion.clone()])),
		restWQ = new Map(bones.map(b => [b, wq(b)]));
	const body = o.getObjectByName('Body'),
		bodyPW = wq(body.parent),
		bodyPS = body.parent.getWorldScale(new THREE.Vector3()).x,
		roots = bones.filter(b => !b.parent.isBone);
	const feet = ['L', 'R'].map(s => {
		const f = o.getObjectByName(`Foot${s}`),
			end = o.getObjectByName(`LowerLeg${s}_end`);
		return { f, end, off: wp(f).sub(wp(end)) };
	});
	const out = [];
	for (const S of Object.values(SRC)) {
		const k = wp(o.getObjectByName('Hips')).y / S.hip0.y; // leg-length ratio for the pelvis translation
		for (const clip of S.clips) {
			S.mixer.stopAllAction();
			S.mixer.uncacheRoot(S.o);
			S.mixer.clipAction(clip).play();
			// some one-shot clips end on a key that snaps back to the first pose (Hit_Knockback: lying -> standing in 1 frame); cut that key
			const hipAt = t => {
				S.mixer.setTime(t);
				S.o.updateMatrixWorld(true);
				return wp(S.rest.Body.b);
			};
			const dur = hipAt(clip.duration).distanceTo(hipAt(clip.duration - 1 / FPS)) > 0.15 ? clip.duration - 1 / FPS : clip.duration;
			if (dur < clip.duration) console.log('  trimmed snap-back end:', clip.name);
			const n = Math.max(2, Math.round(dur * FPS) + 1),
				times = Array.from({ length: n }, (_, i) => Math.min(dur, i / FPS));
			const tr = new Map(bones.map(b => [b, { q: [], p: [] }]));
			for (const t of times) {
				S.mixer.setTime(t);
				S.o.updateMatrixWorld(true);
				bones.forEach(b => {
					b.position.copy(restP.get(b));
					b.quaternion.copy(restL.get(b));
				});
				body.position.add(wp(S.rest.Body.b).sub(S.hip0).multiplyScalar(k).applyQuaternion(bodyPW.clone().invert()).divideScalar(bodyPS));
				o.updateMatrixWorld(true);
				const walk = b => {
					const s = S.rest[b.name];
					if (s) {
						const target = wq(s.b).multiply(s.q.clone().invert()).multiply(restWQ.get(b));
						b.quaternion.copy(wq(b.parent).invert().multiply(target));
						b.updateMatrixWorld(true);
					}
					b.children.forEach(c => c.isBone && walk(c));
				};
				roots.forEach(walk);
				for (const { f, end, off } of feet) {
					f.position.copy(f.parent.worldToLocal(wp(end).add(off)));
					f.updateMatrixWorld(true);
				}
				bones.forEach(b => {
					tr.get(b).q.push(...b.quaternion.toArray());
					tr.get(b).p.push(...b.position.toArray());
				});
			}
			const T2 = [0, dur],
				tracks = [];
			for (const [b, { q, p }] of tr) {
				tracks.push(
					still(q, 4, 1e-3)
						? new THREE.QuaternionKeyframeTrack(`${b.name}.quaternion`, T2, rd([...q.slice(0, 4), ...q.slice(0, 4)], 1e4))
						: new THREE.QuaternionKeyframeTrack(`${b.name}.quaternion`, times, rd(q, 1e4))
				);
				tracks.push(
					still(p, 3, 2e-6)
						? new THREE.VectorKeyframeTrack(`${b.name}.position`, T2, rd([...p.slice(0, 3), ...p.slice(0, 3)], 1e7))
						: new THREE.VectorKeyframeTrack(`${b.name}.position`, times, rd(p, 1e7))
				);
			}
			out.push(THREE.AnimationClip.toJSON(new THREE.AnimationClip(clip.name, dur, tracks)));
		}
	}
	const f = `assets/models/ual/${fam}.json`;
	fs.writeFileSync(f, JSON.stringify(out));
	console.log(fam, kind, out.length, 'clips', (fs.statSync(f).size / 1e6).toFixed(1), 'MB');
}
