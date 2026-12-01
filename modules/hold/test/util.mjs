import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import fs from 'fs';
const dir = new URL('../../../assets/models/', import.meta.url);
export const KINDS = [
	'adventurer',
	'businessman',
	'casualman',
	'farmer',
	'king',
	'punkman',
	'swat',
	'worker',
	'hooded',
	'adventurerwoman',
	'punkwoman',
	'soldierwoman',
	'suitwoman',
	'woman',
	'woman2'
];
export const load = k =>
	new Promise((r, j) => {
		const b = fs.readFileSync(new URL(k + '.glb', dir));
		new GLTFLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '', g => r(g.scene), j);
	});
export const person = async k => {
	const o = await load(k);
	const H = JSON.parse(fs.readFileSync(new URL('gen/sdf.json', dir)))[k].Head.H;
	o.scale.setScalar(1.75 / H);
	o.updateMatrixWorld(true);
	return o;
};
// test props, metres
export const PROPS = {
	rod: () => new THREE.CylinderGeometry(0.015, 0.015, 0.5, 48),
	jar: () => new THREE.CylinderGeometry(0.035, 0.035, 0.16, 64),
	ball: () => new THREE.SphereGeometry(0.033, 48, 32),
	ring: () => new THREE.TorusGeometry(0.1, 0.006, 16, 64, Math.PI),
	box: () => new THREE.BoxGeometry(0.3, 0.2, 0.22, 8, 8, 8),
	pen: () => new THREE.CylinderGeometry(0.0045, 0.0045, 0.145, 24),
	book: () => new THREE.BoxGeometry(0.14, 0.022, 0.21, 8, 2, 8),
	card: () => new THREE.BoxGeometry(0.09, 0.002, 0.13, 6, 1, 6)
};
export const prop = n => new THREE.Mesh(PROPS[n]());
