// Checks on what doesn't move: props that float or sink into furniture, and the camera's own view.
import * as THREE from 'three';
import { v3 } from '../core/util.js';
import { depth, first, hitNormal, screen, seen, under } from './space.js';

const size = m => m.userData.qaBox.getSize(v3(0, 0, 0)),
	mid = m => m.userData.qaBox.getCenter(v3(0, 0, 0)),
	big = m => Math.max(...size(m).toArray()) > 2.5,
	AXES = [v3(1, 0, 0), v3(-1, 0, 0), v3(0, 1, 0), v3(0, -1, 0), v3(0, 0, 1), v3(0, 0, -1)];
// a top-level object (a glTF prop, a group) is one thing
const topOf = m => {
	let o = m;
	while (o.parent && !o.parent.isScene) o = o.parent;
	return o;
};
function touches(m, o) {
	const b = m.userData.qaBox;
	if (!b.clone().expandByScalar(0.02).intersectsBox(o.userData.qaBox)) return false;
	if (!big(o) && !o.isInstancedMesh) return true;
	// a big mesh (ground, wall, merged batch): its box says nothing, look for its surface
	const c = mid(m),
		s = size(m).toArray();
	if (AXES.some((d, i) => first(c, d, s[i >> 1] / 2 + 0.03, [o]))) return true;
	return [-0.4, 0.4].some(x => [-0.4, 0.4].some(z => first(v3(c.x + x * s[0], c.y, c.z + z * s[2]), AXES[3], s[1] / 2 + 0.03, [o])));
}
// meshes: visible ones; still: those that never move in the shot; bones: positions of every visible person's bones (people hold things up)
export function propCheck({ meshes, still, cam, bones }) {
	const qa = [],
		small = still.filter(m => !m.isInstancedMesh && !big(m) && Math.max(...size(m).toArray()) > 0.05);
	const groups = new Map();
	for (const m of small) (groups.get(topOf(m)) || groups.set(topOf(m), []).get(topOf(m))).push(m);
	const G = [...groups.values()],
		of = new Map(G.flatMap((g, i) => g.map(m => [m, i]))),
		held = new Set();
	// held up: by something big or moving, by a person, or by a group that is held up
	const links = G.map(() => new Set());
	G.forEach((g, i) => {
		for (const m of g) {
			if (bones.some(p => m.userData.qaBox.distanceToPoint(p) < 0.25)) held.add(i);
			for (const o of meshes) {
				const j = of.get(o);
				if (j === i || held.has(i) || (j !== undefined && links[i].has(j)) || !touches(m, o)) continue;
				if (j === undefined) held.add(i);
				else {
					links[i].add(j);
					links[j].add(i);
				}
			}
		}
	});
	for (const todo = [...held]; todo.length;) for (const j of links[todo.pop()]) if (!held.has(j)) (held.add(j), todo.push(j));
	G.forEach((g, i) => {
		const low = g.reduce((a, b) => (a.userData.qaBox.min.y < b.userData.qaBox.min.y ? a : b)),
			c = mid(low),
			xy = screen(c, cam);
		if (!xy) return;
		if (!held.has(i) && seen(c, cam, meshes, low)) {
			const y = low.userData.qaBox.min.y,
				h = under(
					v3(c.x, y, c.z),
					meshes.filter(m => !g.includes(m)),
					0
				);
			if (h && y - h.point.y > 0.03)
				qa.push({ f: 0, what: `${low.userData.qaName} floats ${Math.round((y - h.point.y) * 100)} cm above what is under it`, ...xy });
		}
		// sunk: straight down through it, a surface comes before its bottom, and there it is inside that other thing
		const b = new THREE.Box3();
		g.forEach(m => b.union(m.userData.qaBox));
		const top = v3(c.x, b.max.y + 0.01, c.z),
			h = first(
				top,
				AXES[3],
				b.max.y - b.min.y,
				meshes.filter(m => !g.includes(m))
			);
		if (!h) return;
		const d = h.point.y - b.min.y;
		if (
			d > 0.03 &&
			d > (b.max.y - b.min.y) * 0.25 &&
			h.point.y < b.max.y - 0.01 &&
			depth(h.object, h.point.clone().setY(h.point.y - 0.01)) &&
			seen(top, cam, meshes, low)
		)
			qa.push({
				f: 0,
				what: `${low.userData.qaName} sunk ${Math.round(d * 100)} cm into ${h.object.userData.qaName}`,
				...(screen(top, cam) || xy)
			});
	});
	return qa;
}
// two surfaces in one plane where the camera sees them (a flat sheet laid exactly on a desk, an inner box flush with the outer one):
// the depth test can't tell them apart and the picture flickers between them. seen: pairs already reported in this shot
export function flushCheck({ f, cam, meshes, seen }) {
	const qa = [],
		p = cam.position;
	for (let x = -6; x <= 6; x++)
		for (let y = -10; y <= 10; y++) {
			const d = v3(x / 6.5, y / 10.5, 0.5)
					.unproject(cam)
					.sub(p)
					.normalize(),
				h = first(p.clone().addScaledVector(d, cam.near), d, 60, meshes);
			if (!h || h.back) continue;
			const o = first(
				h.point.clone().addScaledVector(d, -0.0005),
				d,
				0.001,
				meshes.filter(m => m !== h.object)
			);
			if (!o || o.back || Math.abs(hitNormal(h).dot(hitNormal(o))) < 0.98) continue;
			const key = [h.object.uuid, o.object.uuid].sort().join();
			if (seen.has(key)) continue;
			seen.add(key);
			qa.push({
				f,
				what: `${h.object.userData.qaName} and ${o.object.userData.qaName} lie in one plane: flicker`,
				...screen(h.point, cam)
			});
		}
	return qa;
}
// the camera inside something, or most of the picture covered by one thing much closer than the subject
export function viewCheck({ f, cam, dist, meshes }) {
	const p = cam.position,
		xy = { x: 0.5, y: 0.5 };
	const box = meshes.find(m => {
		const s = [].concat(m.material)[0].side;
		return !(s === THREE.DoubleSide && big(m)) && m.userData.qaBox.containsPoint(p) && depth(m, p) > 0.02;
	});
	if (box) return { f, what: `camera inside ${box.userData.qaName}`, ...xy };
	const count = new Map();
	for (let x = -2; x <= 2; x++)
		for (let y = -3; y <= 3; y++) {
			const d = v3(x / 2.5, y / 3.5, 0.5)
					.unproject(cam)
					.sub(p)
					.normalize(),
				h = first(p.clone().addScaledVector(d, cam.near), d, dist * 0.5, meshes);
			if (h) count.set(h.object, (count.get(h.object) || 0) + 1);
		}
	for (const [m, n] of count)
		if (n >= 18) return { f, what: `view blocked by ${m.userData.qaName} (${Math.round((n / 35) * 100)}% of the picture)`, ...xy };
	return null;
}
