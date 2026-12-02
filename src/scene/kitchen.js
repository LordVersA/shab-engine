// Kitchen things built in code: an upright freezer with a real hinged door and drawers, a cleaver, a table fork.
// The hand props give geo() too, one merged geometry for a holds.js entry: { make: () => cleaver.geo(), ... }.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
const std = o => new THREE.MeshStandardMaterial({ roughness: 0.9, ...o }); // as materials.js, which needs a canvas at load

const RB = (w, h, d, r = 0.006) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
// parts: [geometry, material, position, rotation?] -> a group of meshes, and the same as one geometry
function build(name, parts) {
	const g = new THREE.Group();
	g.name = name;
	for (const [geo, mat, p, r] of parts) {
		const m = new THREE.Mesh(geo, mat);
		m.position.set(...p);
		if (r) m.rotation.set(...r);
		m.castShadow = m.receiveShadow = true;
		g.add(m);
	}
	return g;
}
const merged = parts =>
	mergeGeometries(
		parts.map(([geo, , p, r]) => {
			const m = new THREE.Matrix4().compose(
				new THREE.Vector3(...p),
				new THREE.Quaternion().setFromEuler(new THREE.Euler(...(r || [0, 0, 0]))),
				new THREE.Vector3(1, 1, 1)
			);
			const c = (geo.index ? geo.toNonIndexed() : geo.clone()).applyMatrix4(m);
			for (const k of Object.keys(c.attributes)) if (k !== 'position') c.deleteAttribute(k);
			return c;
		})
	);
const steel = () => std({ color: '#b9bec4', metalness: 0.85, roughness: 0.32 }); // brushed, never a mirror
const flat = (pts, depth, holes = []) => {
	const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
	for (const [x, y, r] of holes) s.holes.push(new THREE.Path().absarc(x, y, r, 0, Math.PI * 2));
	const b = Math.min(0.0008, depth / 3);
	return new THREE.ExtrudeGeometry(s, {
		depth: depth - 2 * b,
		bevelThickness: b,
		bevelSize: b,
		bevelSegments: 1,
		curveSegments: 16
	}).translate(0, 0, -depth / 2 + b);
};

// cleaver: handle along y around the origin (grip there), blade above it in the xy plane, edge toward +x
function cleaverParts() {
	const wood = std({ color: '#3a2418', roughness: 0.55 }),
		blade = flat(
			[
				[-0.012, 0.058],
				[-0.012, 0.236],
				[-0.008, 0.244],
				[0.074, 0.246],
				[0.082, 0.24],
				[0.086, 0.07],
				[0.08, 0.058]
			],
			0.003,
			[[0.002, 0.222, 0.008]]
		);
	return [
		[blade, steel(), [0, 0, 0]],
		[RB(0.03, 0.014, 0.014, 0.004), steel(), [0.001, 0.054, 0]],
		[RB(0.026, 0.115, 0.018, 0.007), wood, [0, -0.01, 0]],
		...[-0.045, -0.01, 0.025].map(y => [new THREE.CylinderGeometry(0.003, 0.003, 0.02, 10), steel(), [0, y, 0], [Math.PI / 2, 0, 0]])
	];
}
export const cleaver = () => build('cleaver', cleaverParts());
cleaver.geo = () => merged(cleaverParts());

// table fork: 21 cm, grip around the origin, tines up (+y), flat in the xy plane
function forkParts() {
	const tine = [],
		W = 0.004,
		G = 0.003;
	for (let i = 3; i >= 0; i--) {
		const x0 = -0.0125 + i * (W + G);
		if (i < 3) tine.push([x0 + W + G, 0.08], [x0 + W, 0.08]);
		tine.push([x0 + W, 0.112], [x0, 0.112]);
	}
	const pts = [
		[0, -0.104],
		[0.011, -0.1],
		[0.012, -0.06],
		[0.008, 0],
		[0.005, 0.04],
		[0.006, 0.06],
		[0.0125, 0.076],
		...tine,
		[-0.0125, 0.076],
		[-0.006, 0.06],
		[-0.005, 0.04],
		[-0.008, 0],
		[-0.012, -0.06],
		[-0.011, -0.1]
	];
	return [[flat(pts, 0.0022), steel(), [0, 0, 0]]];
}
export const fork = () => build('fork', forkParts());
fork.geo = () => merged(forkParts());

// upright freezer, front toward +z, standing on y = 0. hinge 'R' or 'L' seen from the front.
// Returns { g, door, levels, open(u) }: open(0..1) swings the door out to 100 degrees; levels = heights things can stand on inside.
// The door sweeps a quarter circle of radius w in front of the hinge: keep people out of it.
export function freezer(parent, pos, ry = 0, { w = 0.6, h = 1.7, d = 0.62, hinge = 'R', color = '#eeede8' } = {}) {
	const body = std({ color, roughness: 0.45 }),
		plastic = std({ color: '#e6ebef', roughness: 0.5 }),
		dark = std({ color: '#2a2b2c', roughness: 0.7 }),
		t = 0.045,
		P = 0.09,
		iw = w - 2 * t,
		id = d - t - 0.07,
		zi = -d / 2 + t + id / 2,
		levels = [];
	const parts = [
		[RB(w, P, d), body, [0, P / 2, 0]],
		[RB(w - 0.1, 0.05, 0.01, 0.002), dark, [0, P / 2, d / 2 - 0.003]],
		[RB(w, t, d), body, [0, h - t / 2, 0]],
		...[-1, 1].map(s => [RB(t, h - t - P, d), body, [(s * (w - t)) / 2, P + (h - t - P) / 2, 0]]),
		[RB(iw, h - t - P, t), body, [0, P + (h - t - P) / 2, -d / 2 + t / 2]]
	];
	// three drawers below, two shelves above
	for (const y of [P + 0.02, P + 0.27, P + 0.52]) {
		const dh = 0.22,
			dw = iw - 0.012;
		levels.push(y + 0.012);
		parts.push(
			[RB(dw, 0.01, id, 0.003), plastic, [0, y + 0.005, zi]],
			[RB(dw, dh, 0.008, 0.003), plastic, [0, y + dh / 2, zi - id / 2 + 0.004]],
			...[-1, 1].map(s => [RB(0.008, dh, id - 0.016, 0.003), plastic, [(s * (dw - 0.008)) / 2, y + dh / 2, zi]]),
			[RB(dw, dh + 0.02, 0.012, 0.004), plastic, [0, y + (dh + 0.02) / 2, zi + id / 2 - 0.006]],
			[RB(dw * 0.4, 0.018, 0.006, 0.002), dark, [0, y + dh - 0.02, zi + id / 2 + 0.0015]]
		);
	}
	for (const y of [P + 0.86, P + 1.18]) {
		levels.push(y + 0.006);
		parts.push([RB(iw - 0.004, 0.012, id, 0.003), plastic, [0, y, zi]]);
	}
	const g = build('freezer', parts);
	// the door: a pivot on the hinge edge; panel, gasket and liner behind it, handle on the free side
	const s = hinge === 'R' ? 1 : -1,
		dh = h - P - 0.004,
		door = build('freezer door', [
			[RB(w, dh, 0.055, 0.012), body, [(-s * w) / 2, 0, 0.0275]],
			[RB(w - 0.03, dh - 0.03, 0.012, 0.005), dark, [(-s * w) / 2, 0, -0.005]],
			[RB(w - 0.1, dh - 0.12, 0.035, 0.008), plastic, [(-s * w) / 2, 0, -0.016]],
			[RB(0.024, 0.34, 0.03, 0.01), std({ color: '#9a9ea2', roughness: 0.4, metalness: 0.3 }), [-s * (w - 0.045), 0.28, 0.07]],
			[RB(0.1, 0.022, 0.004, 0.002), dark, [(-s * w) / 2, dh / 2 - 0.06, 0.055]]
		]);
	door.position.set((s * w) / 2, P + dh / 2 + 0.002, d / 2 + 0.002);
	g.add(door);
	g.position.set(...pos);
	g.rotation.y = ry;
	parent.add(g);
	return { g, door, levels, open: u => (door.rotation.y = s * 1.75 * u) };
}
