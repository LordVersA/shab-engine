import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { KINDS, person, prop } from './util.mjs';
import { Solid, solidOf } from '../src/solid.js';
import { readHand, poseJoints, skinPoint, boneQuats } from '../src/hand.js';
import { wrench } from '../src/wrench.js';

const rng = (
	s => () =>
		(s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32
)(7);
test('solid: distance and sign match the analytic shapes', () => {
	const S = solidOf(prop('ball')),
		B = solidOf(prop('book')),
		p = new THREE.Vector3(),
		h = [0.07, 0.011, 0.105];
	let e = 0,
		g = 0,
		es = 0;
	for (let i = 0; i < 3000; i++) {
		p.set(rng() - 0.5, rng() - 0.5, rng() - 0.5).multiplyScalar(0.12);
		es = Math.max(es, Math.abs(S.exact(p) - (p.length() - 0.033)));
		p.set(rng() - 0.5, rng() - 0.5, rng() - 0.5).multiply(new THREE.Vector3(0.18, 0.06, 0.25));
		const q = p.toArray().map((x, k) => Math.abs(x) - h[k]),
			d = Math.hypot(...q.map(x => Math.max(x, 0))) + Math.min(Math.max(...q), 0);
		e = Math.max(e, Math.abs(B.exact(p) - d));
		g = Math.max(g, Math.abs(B.dist(p.x, p.y, p.z) - d));
	}
	console.log(`ball ${(es * 1e3).toFixed(3)} mm, box exact ${(e * 1e3).toFixed(4)} mm, box grid ${(g * 1e3).toFixed(2)} mm`);
	assert(es < 3e-4 && e < 1e-6 && g < B.cell);
});
test('solid: an open mesh (a jar without its lid) still has an inside', () => {
	const S = solidOf(new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.15, 48, 1, true)));
	assert(S.exact(new THREE.Vector3(0, 0, 0)) < 0 && S.exact(new THREE.Vector3(0.06, 0, 0)) > 0);
});
test('wrench: a wrapped bar holds, one finger does not, pinching without friction does not', () => {
	const V = (x, y, z) => new THREE.Vector3(x, y, z),
		C = (x, y, z) => ({ p: V(x, y, z).multiplyScalar(0.02), n: V(x, 0, z).normalize() }),
		o = { com: V(0, 0, 0), lever: 0.05 };
	const bar = [-1, 1].flatMap(y => [0, 1, 2, 3].map(k => C(Math.cos(k * 1.571), y, Math.sin(k * 1.571))));
	assert(wrench(bar, o).stable && !wrench(bar.slice(0, 1), o).stable && !wrench(bar, { ...o, friction: 0.001 }).stable);
});
for (const k of KINDS)
	test(`hand: ${k}`, async () => {
		const o = await person(k);
		for (const side of ['R', 'L']) {
			const H = readHand(o, side, o.scale.y),
				ang = new Float64Array(H.dofs);
			for (let i = 0; i < H.dofs; i++) ang[i] = H.limits[i][0] + (H.limits[i][1] - H.limits[i][0]) * rng();
			// our skin against three.js' own skinning with the bones set to boneQuats
			const Q = boneQuats(H, ang);
			for (const n in Q) o.getObjectByName(n).quaternion.copy(Q[n]);
			for (const n of ['Index1', 'Middle1', 'Ring1', 'Pinky1']) {
				const b = o.getObjectByName(n + side);
				let m;
				o.traverse(x => x.isSkinnedMesh && x.name.includes('Body') && (m ||= x));
				const I = x => m.skeleton.boneInverses[m.skeleton.bones.findIndex(q => q.name === x)];
				new THREE.Matrix4()
					.multiplyMatrices(
						I('Wrist' + side),
						I(n + side)
							.clone()
							.invert()
					)
					.decompose(new THREE.Vector3(), b.quaternion, new THREE.Vector3());
			}
			o.updateMatrixWorld(true);
			const M = poseJoints(H, ang),
				p = new THREE.Vector3(),
				W = o.getObjectByName('Wrist' + side),
				T = new THREE.Matrix4().compose(
					W.getWorldPosition(new THREE.Vector3()),
					W.getWorldQuaternion(new THREE.Quaternion()).multiply(H.wristRest.clone().invert()),
					new THREE.Vector3(1, 1, 1)
				);
			const real = [];
			o.traverse(m => {
				if (!m.isSkinnedMesh) return;
				m.skeleton.update();
				for (let i = 0; i < m.geometry.attributes.position.count; i++)
					real.push(m.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(m.matrixWorld));
			});
			let worst = 0,
				sum = 0,
				n = 0;
			for (const v of H.V) {
				if (v.j === 0) continue;
				skinPoint(v, M, p).applyMatrix4(T);
				const d = real.reduce((a, q) => Math.min(a, q.distanceToSquared(p)), 1);
				worst = Math.max(worst, d);
				sum += Math.sqrt(d);
				n++;
			}
			const tip = H.fingers.map(f => f.tip.clone()),
				fist = H.limits.map(([a, b], i) => (H.joints.some(J => J.dofs.some(d => d.i === i && d.kind === 'flex')) ? b * 0.8 : 0)),
				MF = poseJoints(H, fist);
			const curls = H.fingers.filter(
				(f, i) => !f.thumb && f.tip.clone().applyMatrix4(MF[f.joints[2]]).dot(H.normal) > tip[i].dot(H.normal) + 0.01
			).length;
			console.log(
				`${k} ${side}: ${H.V.length} skin, ${H.balls.length} balls, ${H.pads.length} pads, skin error max ${(Math.sqrt(worst) * 1e3).toFixed(3)} mean ${((sum / n) * 1e3).toFixed(3)} mm, size ${(H.size * 100).toFixed(1)} cm`
			);
			assert(Math.sqrt(worst) < 1e-3 && curls === 4, `curl ${curls}`);
		}
	});
