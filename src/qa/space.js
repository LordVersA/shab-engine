// What the checks (people.js, props.js) ask about space. Everything works on the pose the set has right now.
import * as THREE from 'three';
import { H, W, v3 } from '../core/util.js';
import { hitNormal, rayFirst } from './bvh.js';
export { hitNormal };

const DIRS = [v3(0.31, 0.9, 0.22), v3(-0.83, 0.21, 0.52), v3(0.42, -0.3, -0.86)].map(d => d.normalize()),
	DOWN = v3(0, -1, 0);
const near = new THREE.Ray(),
	box = new THREE.Box3(),
	at = v3(0, 0, 0);
// only meshes whose world box the ray goes through are asked
export const first = (from, dir, far, meshes) => {
	near.set(from, dir);
	return rayFirst(
		from,
		dir,
		far,
		meshes.filter(m => {
			const b = m.userData.qaBox;
			if (!b) return true;
			box.copy(b).expandByScalar(0.01);
			return box.containsPoint(from) || (near.intersectBox(box, at) && at.distanceTo(from) < far);
		})
	);
};
// how deep a point is inside a mesh (0 = outside): every ray from it must first leave through a back face. Rooms (drawn from the inside) and open shells don't count.
export function depth(m, p) {
	if (m.isInstancedMesh || Array.isArray(m.material) || m.material.side === THREE.BackSide) return 0;
	let d = Infinity;
	for (const dir of DIRS) {
		const h = rayFirst(p, dir, 20, [m], true);
		if (!h || !h.back) return 0;
		d = Math.min(d, h.distance);
	}
	return d;
}
const localBox = m => {
	const shape = m.isInstancedMesh ? m : m.geometry;
	if (!shape.boundingBox) shape.computeBoundingBox();
	return shape.boundingBox;
};
export const boxOf = m => localBox(m).clone().applyMatrix4(m.matrixWorld);
export { shown } from '../core/util.js';
// the surface under a point: { point, object }; only meshes whose box is above or below it are asked
export const under = (p, meshes, up = 0.25, far = 4) =>
	first(
		v3(p.x, p.y + up, p.z),
		DOWN,
		far + up,
		meshes.filter(({ userData: { qaBox: b } }) => p.x >= b.min.x && p.x <= b.max.x && p.z >= b.min.z && p.z <= b.max.z)
	);
export const screen = (p, cam) => {
	const q = p.clone().project(cam);
	return q.z < 1 && Math.abs(q.x) < 0.95 && Math.abs(q.y) < 0.95
		? { x: +((q.x + 1) / 2).toFixed(2), y: +((1 - q.y) / 2).toFixed(2) }
		: null;
};
// can the viewer see this point? `skip` = the mesh the point is in
export const seen = (p, cam, meshes, skip) => {
	const d = p.clone().sub(cam.position),
		far = d.length() - 0.12;
	return far <= 0 || !first(cam.position, d.normalize(), far, skip ? meshes.filter(m => m !== skip) : meshes);
};
export const nameOf = m => {
	for (let o = m; o && !o.isScene; o = o.parent) if (o.userData.key || o.name) return o.userData.key || o.name;
	return 'a prop';
};
const projected = new THREE.Vector3(),
	previous = new THREE.Vector3();
export const px = (a, b, cam, cam0) => {
	const p = projected.copy(a).project(cam),
		q = previous.copy(b).project(cam0);
	return Math.abs(p.z) < 1 && Math.abs(q.z) < 1 && Math.abs(p.x) < 1.1 && Math.abs(p.y) < 1.1 && Math.abs(q.x) < 1.1 && Math.abs(q.y) < 1.1
		? Math.hypot((p.x - q.x) * W, (p.y - q.y) * H) / 2
		: 0;
};

const local = new THREE.Vector3(),
	world = new THREE.Vector3(),
	before = new THREE.Vector3();
export function meshMotion(m, prev, cam, cam0) {
	const curr = m.matrixWorld;
	const motion = () => px(world.copy(local).applyMatrix4(curr), before.copy(local).applyMatrix4(prev), cam, cam0);
	local.set(0, 0, 0);
	let distance = motion();
	// Translation already moves the origin. A changing basis also moves points around it.
	if (!curr.elements.some((x, i) => i < 12 && x !== prev.elements[i])) return distance;
	const bounds = localBox(m);
	for (const axis of ['x', 'y', 'z']) {
		for (const end of [bounds.min, bounds.max]) {
			bounds.getCenter(local);
			local[axis] = end[axis];
			distance = Math.max(distance, motion());
		}
	}
	return distance;
}
