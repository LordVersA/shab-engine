import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { cleaver, fork, freezer } from '../../src/scene/kitchen.js';

const size = o => new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3());
test('cleaver and fork: real sizes, one geometry each for the hold baker', () => {
	for (const [make, len] of [
		[cleaver, 0.31],
		[fork, 0.216]
	]) {
		const s = size(make());
		assert.ok(Math.abs(s.y - len) < 0.01, `${make.name} is ${s.y} m long`);
		const g = make.geo();
		assert.ok(g.attributes.position.count > 30);
		g.computeBoundingBox();
		assert.ok(Math.abs(g.boundingBox.getSize(new THREE.Vector3()).y - s.y) < 1e-6);
	}
});
test('freezer: door swings out in front of the hinge, shelves inside the body', () => {
	const s = new THREE.Scene(),
		F = freezer(s, [0, 0, 0], 0, { hinge: 'R' });
	s.updateMatrixWorld(true);
	const shut = size(F.g);
	assert.ok(Math.abs(shut.y - 1.7) < 0.005 && shut.z < 0.72);
	F.open(1);
	s.updateMatrixWorld(true);
	const b = new THREE.Box3().setFromObject(F.door);
	assert.ok(b.min.x > 0.2 && b.max.z > 0.85, 'the door opens to the right and forward');
	assert.ok(F.levels.every(y => y > 0.09 && y < 1.65));
});
