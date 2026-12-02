import * as THREE from 'three';
import { AS } from '../assets/library.js';
import { v3 } from '../core/util.js';

export function ph(parent, key, pos, ry = 0, sc = 1) {
	const o = AS[key].scene.clone(true);
	o.traverse(m => {
		if (m.isMesh) m.castShadow = m.receiveShadow = true;
	});
	o.position.set(...pos);
	o.rotation.y = ry;
	o.scale.setScalar(sc);
	parent.add(o);
	return o;
}
// many copies of one prop as instanced meshes: fn(i) -> [x, z, ry, scale, y] or null
export function phMany(parent, key, n, fn) {
	const src = AS[key].scene,
		list = Array.from({ length: n }, (_, i) => fn(i)).filter(Boolean),
		mt = new THREE.Matrix4(),
		q = new THREE.Quaternion(),
		e = new THREE.Euler();
	src.updateMatrixWorld(true);
	src.traverse(m => {
		if (!m.isMesh) return;
		const im = new THREE.InstancedMesh(m.geometry, m.material, list.length);
		im.castShadow = im.receiveShadow = true;
		im.frustumCulled = false;
		list.forEach(([x, z, ry, sc, y = 0], i) =>
			im.setMatrixAt(i, mt.compose(v3(x, y, z), q.setFromEuler(e.set(0, ry, 0)), v3(sc, sc, sc)).multiply(m.matrixWorld))
		);
		parent.add(im);
	});
}
// one object out of a model file that holds several (a pack of two suitcases): keeps the meshes whose own name or a parent's
// name matches `part` (string or RegExp) and puts that object's bottom centre at pos. No match throws with the names there are.
export function phPart(parent, key, part, pos, ry = 0, sc = 1) {
	const o = AS[key].scene.clone(true),
		is = n => (part instanceof RegExp ? part.test(n) : n === part),
		keep = new Set(),
		names = new Set();
	o.traverse(m => {
		if (!m.isMesh) return;
		for (let p = m; p && p !== o; p = p.parent) {
			names.add(p.name);
			if (is(p.name)) keep.add(m);
		}
	});
	if (!keep.size) throw new Error(`phPart: no part ${part} in ${key}; it has: ${[...names].join(', ')}`);
	const drop = [];
	o.traverse(m => m.isMesh && !keep.has(m) && drop.push(m));
	drop.forEach(m => m.removeFromParent()); // removed, not hidden: a box around the prop would still count hidden meshes
	const g = new THREE.Group();
	g.add(o);
	o.updateMatrixWorld(true);
	const b = new THREE.Box3();
	keep.forEach(m => b.expandByObject(m, true));
	o.position.set(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
	o.traverse(m => {
		if (m.isMesh) m.castShadow = m.receiveShadow = true;
	});
	g.position.set(...pos);
	g.rotation.y = ry;
	g.scale.setScalar(sc);
	parent.add(g);
	return g;
}
// stand obj on the measured top of `on` (any object): rays straight down over obj's footprint, the highest hit wins, then obj's
// lowest point goes there, `lift` m above (2 mm keeps paper from flickering). Moves obj only in height. Throws when `on` isn't under it.
const ray = new THREE.Raycaster();
export function onTop(obj, on, lift = 0) {
	for (let p = obj; p; p = p.parent) p.updateMatrix();
	obj.updateWorldMatrix(true, true);
	on.updateWorldMatrix(true, true);
	const b = new THREE.Box3().setFromObject(obj, true),
		y0 = new THREE.Box3().setFromObject(on, true).max.y + 1;
	let top = -Infinity;
	for (const u of [0.15, 0.5, 0.85])
		for (const w of [0.15, 0.5, 0.85]) {
			ray.set(v3(b.min.x + (b.max.x - b.min.x) * u, y0, b.min.z + (b.max.z - b.min.z) * w), v3(0, -1, 0));
			const h = ray.intersectObject(on, true).find(h => h.object.visible);
			if (h) top = Math.max(top, h.point.y);
		}
	if (top === -Infinity) throw new Error(`onTop: ${obj.name || 'the object'} is not above ${on.name || 'that object'}`);
	const w = obj.getWorldPosition(v3(0, 0, 0)),
		to = w.clone().setY(w.y + top + lift - b.min.y);
	obj.position.copy(obj.parent ? obj.parent.worldToLocal(to) : to);
	obj.updateWorldMatrix(false, true);
	return obj;
}
