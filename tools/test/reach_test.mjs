import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { AS } from '../../src/assets/library.js';
import { pose } from '../../src/actors/actor.js';
import { carry, HOLDS } from '../../src/actors/carry.js';
import { wp, wq } from '../../src/actors/ik.js';
import { reach, reachFor } from '../../src/actors/moments.js';
import { poseAll } from '../../src/actors/pose_all.js';

const models = new URL('../../assets/models/', import.meta.url);
const bytes = readFileSync(new URL('woman.glb', models));
AS.woman = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
AS.woman.animations.push(
	THREE.AnimationClip.parse(JSON.parse(readFileSync(new URL('ual/f.json', models))).find(c => c.name === 'Idle_Loop'))
);
HOLDS.bottle = JSON.parse(readFileSync(new URL('gen/holds.json', models))).bottle;
function rig() {
	const scene = new THREE.Scene(),
		a = pose(scene, 'woman', 'Idle_Loop', [0, 0, 0], 0);
	return { a, scene, b: name => a.o.getObjectByName(name), frame: lt => poseAll({ scene, anim: [] }, 1 + lt, { lt }) };
}
const angle = (b, c) => wq(b).normalize().angleTo(wq(c).normalize());
test('the look leads the torso and wrist, reaches on cue, releases and rewinds', () => {
	for (const side of ['L', 'R']) {
		const r = rig(),
			base = rig(),
			mark = new THREE.Group(),
			parent = new THREE.Group();
		parent.rotation.y = 0.6;
		parent.position.set(2, 0, -3);
		r.scene.add(parent);
		parent.add(r.a.g, mark);
		base.a.g.position.copy(parent.position);
		base.a.g.rotation.copy(parent.rotation);
		mark.position.set(side === 'L' ? 0.28 : -0.28, 1.09, 0.36);
		reachFor(r.a, side, mark, 1, { time: 1, hold: 0.4, grip: 0.8 });
		const at = t => {
			r.frame(t);
			base.frame(t);
		};
		at(0.15);
		assert.ok(angle(r.b('Head'), base.b('Head')) > 0.04);
		assert.ok(angle(r.b('Chest'), base.b('Chest')) < 1e-6);
		assert.ok(wp(r.b('Wrist' + side)).distanceTo(wp(base.b('Wrist' + side))) < 1e-6);
		at(0.35);
		assert.ok(angle(r.b('Chest'), base.b('Chest')) > 0.01);
		assert.ok(r.b('UpperArm' + side).quaternion.angleTo(base.b('UpperArm' + side).quaternion) < 1e-6);
		for (const t of [1, 1.3, 2.5, 0, 1, 0.9, 1.3]) {
			at(t);
			for (const foot of ['FootL', 'FootR']) assert.ok(wp(r.b(foot)).distanceTo(wp(base.b(foot))) < 1e-6);
			if (t === 1 || t === 1.3) assert.ok(wp(r.b('Wrist' + side)).distanceTo(wp(mark)) < 0.004, 'wrist meets target');
			if (t === 2.5 || t === 0) assert.ok(angle(r.b('Head'), base.b('Head')) < 1e-6);
		}
		mark.position.z -= 0.06;
		at(1.2);
		assert.ok(wp(r.b('Wrist' + side)).distanceTo(wp(mark)) < 0.004);
	}
});

test('a hidden parent suppresses a reach and invalid timing fails during setup', () => {
	const r = rig(),
		parent = new THREE.Group();
	r.scene.add(parent);
	parent.add(r.a.g);
	parent.visible = false;
	let samples = 0;
	const target = () => {
		samples++;
		return [-0.2, 1.2, 0.2];
	};
	reachFor(r.a, 'R', target, 1);
	r.frame(1);
	assert.equal(samples, 0);
	parent.visible = true;
	r.frame(1);
	assert.equal(samples, 1);
	for (const options of [{ time: 0 }, { time: Infinity }, { hold: -0.1 }, { hold: NaN }, { grip: 2 }])
		assert.throws(() => reachFor(r.a, 'R', target, 1, options), /reachFor/);
});

test('an ordinary reach only poses the arm, and a comfortable whole-body reach needs no waist bend', () => {
	const old = rig(),
		whole = rig(),
		base = rig(),
		point = [-0.23, 1.22, 0.14];
	reach(old.a, 'R', point, 0, 2, { fade: 0.5 });
	reachFor(whole.a, 'R', () => point, 1);
	for (const r of [base, old, whole]) r.frame(1);
	assert.ok(angle(old.b('Head'), base.b('Head')) < 1e-6);
	assert.ok(angle(old.b('Chest'), base.b('Chest')) < 1e-6);
	assert.ok(angle(whole.b('Abdomen'), base.b('Abdomen')) < 1e-6);
	assert.ok(wp(whole.b('WristR')).distanceTo(new THREE.Vector3(...point)) < 0.004);
});

test('the anticipated pickup hands off to the baked grip and sets the bottle back down', () => {
	const r = rig(),
		base = rig(),
		bottle = new THREE.Mesh(new THREE.BoxGeometry(...HOLDS.bottle.size));
	r.scene.add(bottle);
	bottle.position.set(-0.26, 0.86, 0.4);
	bottle.rotation.y = 90;
	const rest = bottle.position.clone();
	const C = carry(r.a, bottle, 'bottle', { wholeBody: true, grab: 1.8, drop: 3.8, at: [-0.08, -0.3, 0.32] });
	r.frame(0.85);
	base.frame(0.85);
	assert.ok(angle(r.b('Head'), base.b('Head')) > 0.05);
	assert.ok(bottle.position.distanceTo(rest) < 1e-6);
	let gap = 0;
	for (let f = 54; f <= 114; f++) {
		r.frame(f / 30);
		gap = Math.max(gap, C.off);
		assert.equal(C.now.h.close, 1);
	}
	assert.ok(gap < 0.005, 'maximum wrist error ' + gap);
	r.frame(2.5);
	const lifted = bottle.position.clone();
	assert.ok(lifted.y > rest.y + 0.02);
	r.frame(4.8);
	assert.ok(bottle.position.distanceTo(rest) < 1e-6);
	r.frame(0.2);
	r.frame(2.5);
	assert.ok(bottle.position.distanceTo(lifted) < 1e-6);
	assert.ok(C.off < 0.005);
});
