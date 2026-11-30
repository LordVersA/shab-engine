// floor contact of every generated clip on every character (skin, cm): deepest point under the floor, and how far the lowest point floats. node tools/test/contact_test.mjs
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import fs from 'fs';
process.chdir(new URL('../..', import.meta.url).pathname); // the engine folder
const load = f =>
	new Promise((r, j) => {
		const b = fs.readFileSync(f);
		new GLTFLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '', r, j);
	});
const M = ['adventurer', 'businessman', 'casualman', 'farmer', 'king', 'punkman', 'swat', 'worker'],
	F = ['hooded', 'adventurerwoman', 'punkwoman', 'soldierwoman', 'suitwoman', 'woman', 'woman2'],
	v = new THREE.Vector3();
for (const [fam, L] of [
	['m', M],
	['f', F]
]) {
	const clips = JSON.parse(fs.readFileSync(`assets/models/gen/${fam}.json`)).map(c => THREE.AnimationClip.parse(c)),
		idle = THREE.AnimationClip.parse(JSON.parse(fs.readFileSync(`assets/models/ual/${fam}.json`)).find(c => c.name === 'Idle_Loop'));
	console.log(fam.padEnd(16), 'Idle'.padStart(10), clips.map(c => c.name.padStart(13)).join(''));
	for (const k of L) {
		const o = (await load(`assets/models/${k}.glb`)).scene,
			S = [];
		o.traverse(m => m.isSkinnedMesh && S.push(m));
		o.updateMatrixWorld(true);
		const box = new THREE.Box3();
		for (const m of S) {
			m.computeBoundingBox?.();
			const n = m.geometry.attributes.position.count;
			for (let i = 0; i < n; i++) {
				m.getVertexPosition(i, v);
				box.expandByPoint(v.applyMatrix4(m.matrixWorld));
			}
		}
		const cm = 175 / (box.max.y - box.min.y);
		const run = c => {
			const mx = new THREE.AnimationMixer(o);
			mx.clipAction(c).play();
			let lo = 9,
				hi = -9;
			for (let t = 0; t < c.duration - 0.02; t += 0.1) {
				mx.setTime(t);
				o.updateMatrixWorld(true);
				let y = 9;
				for (const m of S) {
					const n = m.geometry.attributes.position.count;
					for (let i = 0; i < n; i += 2) {
						m.getVertexPosition(i, v);
						v.applyMatrix4(m.matrixWorld);
						if (v.y < y) y = v.y;
					}
				}
				lo = Math.min(lo, y);
				hi = Math.max(hi, y);
			}
			mx.stopAllAction();
			mx.uncacheRoot(o);
			return `${(lo * cm).toFixed(1)}/${(hi * cm).toFixed(1)}`;
		};
		console.log(k.padEnd(16), run(idle).padStart(10), clips.map(c => run(c).padStart(13)).join(''));
	}
}
