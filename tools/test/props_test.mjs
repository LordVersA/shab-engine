import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { AS } from '../../src/assets/library.js';
import { onTop, phPart } from '../../src/scene/props.js';

const box = (w, h, d, x = 0, y = 0, z = 0, name = '') => {
	const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial());
	m.position.set(x, y, z);
	m.name = name;
	return m;
};

test('onTop stands a prop on the measured top, also under a moved parent', () => {
	const s = new THREE.Scene(),
		table = box(1, 0.74, 1, 0, 0.37, 0),
		g = new THREE.Group(),
		bottle = box(0.08, 0.3, 0.08);
	g.position.set(0.1, 5, 0);
	g.rotation.y = 1;
	s.add(table, g);
	g.add(bottle);
	onTop(bottle, table, 0.002);
	bottle.updateWorldMatrix(true, false);
	assert.ok(Math.abs(new THREE.Box3().setFromObject(bottle).min.y - 0.742) < 1e-6);
	assert.throws(() => onTop(box(0.1, 0.1, 0.1, 5, 0, 5), table), /not above/);
});

test('phPart keeps one object of a pack, bottom centre at pos, and names the parts on a miss', () => {
	const pack = new THREE.Group();
	pack.add(box(0.5, 0.3, 0.2, -1, 0.15, 0, 'case_01_'), box(0.5, 0.3, 0.2, 1, 0.4, 0, 'case_02_'));
	AS.pack = { scene: pack };
	const s = new THREE.Scene(),
		g = phPart(s, 'pack', /_01_/, [2, 0, 3]);
	g.updateMatrixWorld(true);
	const b = new THREE.Box3();
	g.traverse(m => m.isMesh && m.visible && b.expandByObject(m));
	assert.deepEqual(
		b.min.toArray().map(x => +x.toFixed(6)),
		[1.75, 0, 2.9]
	);
	assert.equal(g.getObjectByName('case_02_'), undefined);
	onTop(g, box(4, 1, 4, 2, 0.5, 3));
	assert.ok(Math.abs(new THREE.Box3().setFromObject(g).min.y - 1) < 1e-6);
	assert.throws(() => phPart(s, 'pack', 'case_03_', [0, 0, 0]), /case_01_, case_02_/);
});
