import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { hold, pose } from '../../src/actors/actor.js';
import { aside } from '../../src/actors/aside.js';
import { handAt, objectAt } from '../../src/actors/carry_path.js';
import { handle, props } from '../../src/actors/handle.js';
import { poseAll } from '../../src/actors/pose_all.js';
import { sit } from '../../src/actors/sit.js';
import { SEAT } from '../../src/actors/sit_path.js';
import { AS } from '../../src/assets/library.js';

function wristRig() {
	const parent = new THREE.Group(),
		g = new THREE.Group(),
		o = new THREE.Group(),
		wrist = new THREE.Bone();
	parent.add(g);
	g.add(o);
	o.add(wrist);
	wrist.name = 'WristR';
	const mixer = {
		t0: 0,
		speed: 1,
		setTime(t) {
			wrist.rotation.z = t;
			wrist.position.x = t;
		}
	};
	return { parent, wrist, a: { g, o, mixer } };
}

test('hold places the prop at the wrist under a transformed parent', () => {
	const { parent, wrist, a } = wristRig(),
		obj = new THREE.Group(),
		offset = [0, -0.2, 0.1];
	parent.position.set(3, 1, -2);
	parent.rotation.y = 0.7;
	parent.scale.setScalar(1.25);
	parent.add(obj);
	hold(a, obj, offset);
	const target = wrist.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(...offset));
	assert.ok(obj.getWorldPosition(new THREE.Vector3()).distanceTo(target) < 1e-9);
});

test('an upright prop keeps its placement across release and seeking', () => {
	const { parent, a } = wristRig(),
		obj = new THREE.Group();
	parent.add(obj);
	handle(
		a,
		obj,
		[
			[0, 'R'],
			[1, null]
		],
		{ upright: true, snap: [0, -0.2, 0] }
	);
	for (const t of [0.99, 1, 2, 0.5, 1]) {
		a.mixer.setTime(t);
		props(a.mixer, t, t);
		assert.ok(obj.position.distanceTo(new THREE.Vector3(Math.min(t, 1), -0.2, 0)) < 1e-9);
		assert.ok(obj.quaternion.angleTo(new THREE.Quaternion()) < 1e-7);
	}
});

test('a failed contact solve restores the actor before returning the error', () => {
	const { a, wrist } = wristRig();
	const pre = (a.mixer.pre = []);
	assert.throws(
		() =>
			aside(a, () => {
				a.g.position.x = 5;
				wrist.position.y = 3;
				a.mixer.pre = null;
				throw new Error('incomplete solve');
			}),
		/incomplete solve/
	);
	assert.equal(a.g.position.x, 0);
	assert.equal(wrist.position.y, 0);
	assert.equal(a.mixer.pre, pre);
});

test('the support under a pickup returns to the right shot when seeking', () => {
	const { parent, a } = wristRig(),
		obj = new THREE.Group(),
		under = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
	under.geometry.translate(0, 0.5, 0);
	parent.add(obj, under);
	handle(a, obj, [[1, 'R']], { snap: [0, 1, 0], under });
	for (const start of [0, 4, 0]) {
		props(a.mixer, start + 0.2, 0.2);
		assert.ok(Math.abs(under.position.x - (1 + start)) < 1e-8);
	}
});

test('the fingers meet a short pickup and stay on the prop until setdown', () => {
	const at = x => ({ p: new THREE.Vector3(x, 0, 0), q: new THREE.Quaternion() });
	const K = { grab: 1, drop: 3, reach: 0.15, lift: 0.05 };
	for (const t of [1, 1.5, 2.9]) {
		const h = handAt(K, t);
		assert.equal(h.away, 0);
		assert.equal(h.follow, 1);
		assert.equal(h.close, 1);
	}
	for (const [t, x] of [
		[0.9, 0],
		[1, 0],
		[1.05, 1],
		[2, 1],
		[3, 2],
		[4, 2]
	]) {
		assert.ok(Math.abs(objectAt(K, t, at(0), at(1), at(2)).p.x - x) < 1e-9);
	}
});

async function cushionScene(options, parent = new THREE.Group()) {
	if (!('farmer' in AS)) {
		const models = new URL('../../assets/models/', import.meta.url);
		const bytes = readFileSync(new URL('farmer.glb', models));
		AS.farmer = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length), '');
		const clips = JSON.parse(readFileSync(new URL('ual/m.json', models)));
		AS.farmer.animations.push(...clips.filter(c => /^(Idle_Loop|Sitting_)/.test(c.name)).map(c => THREE.AnimationClip.parse(c)));
	}
	const scene = new THREE.Scene();
	scene.add(parent);
	const actor = pose(scene, 'farmer', 'Idle_Loop', [0, 0, 0], 0),
		seat = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.4, 0.7, 20, 4, 20));
	parent.add(actor.g);
	seat.position.y = 0.2;
	scene.add(seat);
	const rest = seat.geometry.attributes.position.array.slice(),
		S = sit(actor, seat, options);
	const frame = lt => poseAll({ scene, anim: [] }, 1 + lt, { lt });
	return { actor, seat, S, rest, frame };
}

test('an actor seated at frame zero may get up before one entry clip has elapsed', async () => {
	const { S, frame } = await cushionScene({ stand: 0.4, time: 1.2 });
	for (const [t, phase] of [
		[0, 'sit'],
		[0.4, 'out'],
		[1.7, ''],
		[0, 'sit']
	]) {
		frame(t);
		assert.equal(S.now, phase);
		if (phase === 'sit') assert.ok(Math.abs(S.P.seat.top.low(S.P.skin.points(SEAT), S.P.seat.y + 0.1)) < 0.003);
	}
});

test('a cushion recovers when the sitter disappears and dents identically on rewind', async () => {
	const { actor, seat, rest, frame } = await cushionScene({ soft: 0.06 });
	const vertices = seat.geometry.attributes.position.array;
	frame(1);
	const occupied = vertices.slice();
	assert.notDeepEqual(occupied, rest);
	actor.g.visible = false;
	frame(2);
	assert.deepEqual(vertices, rest);
	actor.g.visible = true;
	frame(1);
	assert.deepEqual(vertices, occupied);
	actor.g.parent.visible = false;
	frame(2);
	assert.deepEqual(vertices, rest);
});

test('a transformed actor group seats the hips and feet at the same world positions', async () => {
	const parent = new THREE.Group();
	parent.position.set(3, 0, -2);
	parent.rotation.y = Math.PI / 3;
	const base = await cushionScene({}),
		grouped = await cushionScene({}, parent);
	base.frame(0);
	grouped.frame(0);
	for (const n of ['Hips', 'FootL', 'FootR']) {
		const position = a => a.o.getObjectByName(n).getWorldPosition(new THREE.Vector3());
		assert.ok(position(base.actor).distanceTo(position(grouped.actor)) < 1e-5, n);
	}
});

test('a handled prop follows the seated wrist and stays at the seated release position', async () => {
	const { actor, seat, frame } = await cushionScene({ at: 0.3, time: 0.7, stand: 2 });
	const prop = new THREE.Group(),
		offset = new THREE.Vector3(0, -0.15, 0);
	seat.parent.add(prop);
	handle(
		actor,
		prop,
		[
			[1.1, 'R'],
			[1.6, null]
		],
		{ snap: offset.toArray(), upright: true }
	);
	const wrist = actor.o.getObjectByName('WristR');
	frame(1.6);
	const release = wrist.getWorldPosition(new THREE.Vector3()).add(offset);
	for (const t of [2.4, 1.3, 0.8, 1.59, 1.6]) {
		frame(t);
		if (t < 1.1) continue;
		const want = t >= 1.6 ? release : wrist.getWorldPosition(new THREE.Vector3()).add(offset);
		assert.ok(prop.getWorldPosition(new THREE.Vector3()).distanceTo(want) < 1e-5, String(t));
	}
});

test('a short stand-up finishes blending before control returns to the idle clip', async () => {
	const { actor, frame } = await cushionScene({ stand: 1, time: 0.1 });
	const hips = actor.o.getObjectByName('Hips');
	frame(1.1 - 1e-6);
	const before = hips.getWorldPosition(new THREE.Vector3());
	frame(1.1 + 1e-6);
	assert.ok(hips.getWorldPosition(new THREE.Vector3()).distanceTo(before) < 0.005);
});
