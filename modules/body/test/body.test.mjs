import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { person } from '../../hold/test/util.mjs';
import { depth, findSeat, nearest, Palm, propTris, Relief, Skin } from '../src/index.js';

const box = (w, h, d, x, y, z) => {
		const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d));
		m.position.set(x, y, z);
		return m;
	},
	up = new THREE.Vector3(0, 1, 0),
	v = (x, y, z) => new THREE.Vector3(x, y, z);
test('relief, nearest, depth on a box', () => {
	const t = propTris(box(1, 0.4, 1, 0, 0.2, 0));
	assert.ok(Math.abs(new Relief(t, up).gap(v(0.1, 0.45, 0.1)) - 0.05) < 1e-6);
	assert.equal(new Relief(t, up).height(v(2, 0, 0)), -Infinity);
	assert.ok(Math.abs(nearest([v(0.1, 0.45, 0.1)], t) - 0.05) < 1e-6);
	assert.ok(Math.abs(depth([v(0.1, 0.35, 0.1), v(0.1, 0.5, 0.1)], t) - 0.05) < 1e-6);
	assert.equal(depth([v(0.1, 0.5, 0.1)], t), 0);
});
test('a chair: seat height, its edge and its back; nothing to sit on = null', () => {
	const g = new THREE.Group();
	g.add(box(0.45, 0.05, 0.45, 0, 0.425, 0), box(0.45, 0.5, 0.04, 0, 0.7, -0.2));
	const o = { floor: 0, fwd: v(0, 0, 1), c: v(0, 0, 0) },
		s = findSeat(propTris(g), o);
	assert.ok(Math.abs(s.y - 0.45) < 0.01 && s.back && Math.abs(s.front - 0.225) < 0.03, JSON.stringify([s.y, s.front]));
	assert.equal(findSeat(propTris(box(1, 0.02, 1, 0, 0, 0)), o), null);
});
test('a hand lies on a plane: palm 2 mm in, fingers on it', async () => {
	const o = await person('farmer'),
		skin = new Skin(o),
		P = new Palm(o, 'R', o.scale.x, skin),
		tris = propTris(box(2, 0.4, 2, 0, 0, 0));
	o.updateMatrixWorld(true);
	P.put([0, 0, 0, 0, 0]);
	const q = P.turn(v(0, 0, 1), up);
	P.W.quaternion.copy(P.W.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(q));
	const at = v(0, 0.4, 0);
	const place = () => (P.W.position.copy(P.W.parent.worldToLocal(at.clone())), P.W.updateMatrixWorld(true));
	place();
	at.y += P.lift(tris, up);
	place();
	const R = new Relief(tris, up);
	assert.ok(Math.abs(R.low(skin.points(P.palmRe)) + 0.002) < 0.001);
	P.curl(tris, up);
	for (const re of P.fingerRe.slice(0, 4)) assert.ok(Math.abs(R.low(skin.points(re))) < 0.004, String(re));
});
