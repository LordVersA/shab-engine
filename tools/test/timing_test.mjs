import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import RAPIER from '@dimforge/rapier3d-compat';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { pose } from '../../src/actors/actor.js';
import { SDF } from '../../src/actors/guard.js';
import { physics } from '../../src/physics/physics.js';
import { AnimationClip, AnimationMixer, Bone, BoxGeometry, Group, Mesh, MeshStandardMaterial, Quaternion, Scene, Vector3 } from 'three';
import { interpolate } from 'remotion';
import { AS } from '../../src/assets/library.js';
import { gaze } from '../../src/actors/gaze.js';
import { poseAll } from '../../src/actors/pose_all.js';
import { GAIT, pathAt, walkPath } from '../../src/actors/walk.js';
import { SETS } from '../../src/core/state.js';
import { scan } from '../../src/qa/scan.js';
import { makeTimeline } from '../../src/timeline.js';
import { fadeVolume, musicVolume } from '../../src/video/volume.js';

test('music and ambience fades handle short clips and silent narration', () => {
	assert.equal(musicVolume(50, 30, 120, { duration: 0 }), 0.5);
	for (const frames of [1, 2, 18, 24, 39]) {
		for (let f = 0; f < frames; f++) {
			const gain = musicVolume(f, 30, frames, { file: 'voice', duration: 0.1 });
			assert.ok(gain >= 0 && gain <= 0.4);
		}
		assert.equal(musicVolume(frames - 1, 30, frames, { duration: 0 }), 0);
	}
	assert.equal(fadeVolume(9, 18, 12, 12), 0.75);
	assert.equal(fadeVolume(12, 24, 12, 12), 1);
	const vo = { file: 'voice', duration: 2, bed: 0.3, dips: [[1, 0.4]] };
	for (let f = 0; f < 120; f++) {
		const level = interpolate(f, [0, 10, 60, 72, 105, 119], [0, 0.3, 0.3, 0.45, 0.45, 0]);
		const dip = interpolate(f, [24, 30, 42, 46], [1, 0.04, 0.04, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
		assert.ok(Math.abs(musicVolume(f, 30, 120, vo) - level * dip) < 1e-12);
	}
});

test('outro captions cover exactly the shot, including odd frame counts', () => {
	const intro = { end: 1, words: [{ w: 'intro', start: 0, end: 1 }] };
	for (const count of [1, 2, 3]) {
		const outro = { outro: true, lines: Array.from({ length: count }, (_, i) => String(i)) };
		const [first, last] = makeTimeline({ lines: [intro] }, [{ lines: ['intro'] }, outro])(25);
		assert.equal(last.from, first.dur);
		let end = 0;
		for (const chunk of last.chunks) {
			assert.equal(chunk.from, end);
			end += chunk.dur;
		}
		assert.equal(end, last.dur);
		assert.equal(makeTimeline({ lines: [] }, [outro])(25)[0].from, 0);
	}
});

test('footfalls count a visible descent even when the first sample is raised', () => {
	const scene = new Scene(),
		root = new Group(),
		foot = new Bone();
	foot.name = 'FootL';
	root.add(foot);
	scene.add(root);
	scene.userData.mix = [Object.assign(new AnimationMixer(root), { t0: 0, speed: 1 })];
	const frames = heights => {
		SETS.steps = {
			scene,
			cams: { wide: { t: [0, 0, 0], hh: 2 } },
			anim: [
				(_, sh) => {
					const height = heights[Math.round(sh.lt * 30)];
					root.visible = height !== null;
					foot.position.y = height ?? 0;
				}
			]
		};
		return scan({ set: 'steps', cam: 'wide', dur: heights.length }, 30, 0).steps.map(s => s.f);
	};
	assert.deepEqual(frames([0.1, 0]), [1]);
	assert.deepEqual(frames([0, null, 0.1, 0]), [3]);
	assert.deepEqual(frames([0.1, null, 0]), []);
	assert.deepEqual(frames([0, 0.1, 0, 0]), [2]);
});

test('walks with no acceleration or very short durations reach their endpoints', () => {
	AS.walkTest = { animations: ['Walk', 'Idle_Loop'].map(name => new AnimationClip(name, 1, [])) };
	GAIT.walkTestWalk = 1;
	const g = new Group(),
		a = { kind: 'walkTest', g, mixer: new AnimationMixer(g) };
	const walk = (length, v, acc) =>
		walkPath(
			a,
			[
				[0, 0, 0],
				[length, 0, 0]
			],
			{ v, acc, at: 1 }
		).mixer.path;
	const path = walk(1, 1, 0);
	for (const [t, x, run] of [
		[0, 0, 0],
		[1.25, 0.25, 1],
		[2, 1, 0],
		[3, 1, 0]
	]) {
		const sample = pathAt(path, t);
		assert.ok(Math.abs(sample.p.x - x) < 0.0001);
		assert.equal(sample.run, run);
	}
	const tiny = walk(0.001, 1, 0.001);
	assert.ok(Math.abs(pathAt(tiny, 2).p.x - 0.001) < 1e-8);
	assert.throws(() => walk(1, 0, 0.1), /speed/);
	assert.throws(() => walk(1, -1, 0.1), /speed/);
	assert.throws(() => walk(1, 1, -0.1), /acceleration/);
	assert.throws(() => walk(0, 1, 0.1), /length/);
});

test('mutual gaze follows the current pose in either mixer and seek order', () => {
	const scene = new Scene(),
		set = { scene, anim: [] };
	scene.userData.mix = [];
	const actor = (x, z) => {
		const g = new Group(),
			o = new Group(),
			neck = new Bone(),
			head = new Bone();
		scene.add(g);
		g.add(o);
		o.add(neck);
		neck.add(head);
		neck.name = 'Neck';
		head.name = 'Head';
		head.position.set(0, 0.25, 0.1);
		const mixer = { getRoot: () => o, t0: 0, speed: 1, setTime: t => g.position.set(x * t, 0, z) };
		scene.userData.mix.push(mixer);
		return { g, o, head, mixer };
	};
	const a = actor(0, 0),
		b = actor(1, 2);
	b.g.rotation.y = Math.PI;
	gaze(a, b.head, 1);
	gaze(b, () => a.head.getWorldPosition(new Vector3()).toArray(), 1);
	const frame = t => {
		poseAll(set, t, { lt: t });
		return [a, b].map(x => x.head.getWorldQuaternion(new Quaternion()).normalize());
	};
	frame(0);
	const expected = frame(2);
	assert.ok(expected[0].angleTo(new Quaternion()) > 0.5);
	for (const reverse of [false, true]) {
		if (reverse) scene.userData.mix.reverse();
		frame(4);
		frame(2).forEach((q, i) => assert.ok(q.angleTo(expected[i]) < 1e-6));
	}
});

test('a puppet keeps the same gaze and hand pose with a cold or warm physics cache', async () => {
	await RAPIER.init();
	const models = new URL('../../assets/models/', import.meta.url);
	const bytes = readFileSync(new URL('farmer.glb', models));
	AS.farmer = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '');
	const clips = JSON.parse(readFileSync(new URL('ual/m.json', models)));
	AS.farmer.animations.push(...clips.filter(c => ['Consume', 'Idle_Loop'].includes(c.name)).map(c => AnimationClip.parse(c)));
	SDF.idx = JSON.parse(readFileSync(new URL('gen/sdf.json', models)));
	SDF.bin = new Int8Array(readFileSync(new URL('gen/sdf.bin', models)));
	const make = reverse => {
		const scene = new Scene(),
			a = pose(scene, 'farmer', 'Consume', [0, 0, 0], 0),
			b = pose(scene, 'farmer', 'Idle_Loop', [1, 0, 2], Math.PI);
		const set = { scene, anim: [(_, sh) => (b.g.position.x = sh.lp * 3)] };
		gaze(
			a,
			(_, sh) => {
				assert.ok(Math.abs(sh.lp - sh.lt) < 1e-8);
				assert.ok(Math.abs(b.g.position.x - sh.lp * 3) < 1e-8);
				return b.o.getObjectByName('Head').getWorldPosition(new Vector3()).toArray();
			},
			1
		);
		gaze(b, a.o.getObjectByName('Head'), 1);
		if (reverse) scene.userData.mix.reverse();
		physics(scene).puppet(a, { against: [] });
		return t => {
			poseAll(set, 1 + t, { lt: t, lp: t, fps: 30, dur: 30 });
			return [a, b].flatMap(actor =>
				['Head', 'WristL', 'WristR'].map(n => actor.o.getObjectByName(n).getWorldQuaternion(new Quaternion()).normalize())
			);
		};
	};
	const run = make(false),
		expected = run(0.24),
		reverse = make(true);
	run(0.5);
	reverse(0);
	reverse(0.4);
	for (const sample of [run(0.24), reverse(0.24)]) sample.forEach((q, i) => assert.ok(q.angleTo(expected[i]) < 1e-6));
});

const scanScene = (scene, dur, animate) => {
	SETS.motionTest = { scene, cams: { wide: { t: [0, 0, 0], hh: 2, yaw: 0, elev: 0 } }, anim: [(_, sh) => animate(Math.round(sh.lt * 30))] };
	return scan({ set: 'motionTest', cam: 'wide', dur, handheld: 0 }, 30, 0);
};
const boxMesh = (x, y, z) => new Mesh(new BoxGeometry(x, y, z), new MeshStandardMaterial());

test('adaptive blur follows visible edges of rotating and scaling props', () => {
	const scene = new Scene(),
		pivot = new Group(),
		bar = boxMesh(2, 0.1, 0.1);
	scene.add(pivot);
	pivot.add(bar);
	const run = animate => scanScene(scene, 5, animate).mb;
	assert.deepEqual(
		run(() => {}),
		[1, 1, 1, 1, 1]
	);
	assert.equal(run(f => (pivot.rotation.z = f / 3))[1], 6);
	pivot.rotation.z = 0;
	assert.equal(run(f => (bar.scale.x = 1 - f * 0.15))[1], 6);
	pivot.position.x = 20;
	assert.deepEqual(
		run(f => (pivot.rotation.z = f / 3)),
		[1, 1, 1, 1, 1]
	);
	pivot.position.x = 0;
	bar.scale.setScalar(0.001);
	assert.deepEqual(
		run(f => (pivot.rotation.z = f / 3)),
		[1, 1, 1, 1, 1]
	);
	bar.scale.setScalar(1);
	assert.deepEqual(
		run(f => {
			pivot.visible = f !== 2;
			pivot.rotation.z = f < 2 ? 0 : 1;
		}),
		[1, 1, 1, 1, 1]
	);
});

test('footfalls follow stair treads, a slope and a moving platform', () => {
	const scene = new Scene(),
		root = new Group(),
		foot = new Bone();
	foot.name = 'FootR';
	root.add(foot);
	scene.add(root);
	scene.userData.mix = [Object.assign(new AnimationMixer(root), { t0: 0, speed: 1 })];
	const treads = [0, 1, 2].map(i => {
		const tread = boxMesh(1, 0.2, 1);
		tread.position.set(i, i * 0.15 - 0.1, 0);
		scene.add(tread);
		return tread;
	});
	const run = (xs, ys, move = () => {}) =>
		scanScene(scene, xs.length, f => {
			move(f);
			foot.position.set(xs[f], ys[f] + 0.07, 0);
		}).steps.map(s => s.f);
	assert.deepEqual(run([0, 0, 0, 0.4, 1, 1.4, 2], [0, 0.12, 0, 0.25, 0.15, 0.4, 0.3]), [2, 4, 6]);
	assert.deepEqual(run([2, 1.6, 1, 0.6, 0], [0.3, 0.46, 0.15, 0.25, 0]), [2, 4]);
	treads.forEach(m => scene.remove(m));
	const surface = boxMesh(6, 0.2, 1);
	scene.add(surface);
	surface.rotation.z = Math.atan(0.2);
	surface.position.y = -0.1 / Math.cos(surface.rotation.z);
	assert.deepEqual(run([2, 1, 0, -1, -2], [0.4, 0.2, 0, -0.2, -0.4]), []);
	assert.deepEqual(run([2, 1, 0, -1, -2], [0.4, 0.32, 0, -0.08, -0.4]), [2, 4]);
	surface.rotation.z = 0;
	assert.deepEqual(
		run([0, 0, 0, 0], [0.4, 0.2, 0.12, 0], f => (surface.position.y = [0.4, 0.2, 0, 0][f] - 0.1)),
		[3]
	);
});
