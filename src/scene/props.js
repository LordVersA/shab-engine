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
