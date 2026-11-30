// Body surfaces for self-collision (hands vs own head / hat / chest): a signed distance grid per character and body part, in that bone's own space, from the real mesh.
// Output: assets/models/gen/sdf.json (layout) + sdf.bin (int8, distance / cell * 16). Usage: node tools/bake/sdf_bake.mjs (about a minute; only after adding a character)
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import fs from 'fs';
process.chdir(new URL('../..', import.meta.url).pathname); // the engine folder
const load = f =>
	new Promise((r, j) => {
		const b = fs.readFileSync(f);
		new GLTFLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), '', r, j);
	});
const KINDS = [
	'adventurer',
	'king',
	'farmer',
	'businessman',
	'casualman',
	'worker',
	'punkman',
	'swat',
	'woman',
	'hooded',
	'woman2',
	'suitwoman',
	'soldierwoman',
	'punkwoman',
	'adventurerwoman'
];
const head = /^(Head|Neck)/,
	trunk = /^(Chest|Torso|Abdomen|Hips|Body)/,
	PARTS = [
		['Head', 26, head],
		['Chest', 20, trunk],
		['Torso', 18, trunk],
		['Abdomen', 18, trunk]
	],
	OUT = [],
	IDX = {};
let off = 0;
for (const kind of KINDS) {
	const o = (await load(`assets/models/${kind}.glb`)).scene,
		v = new THREE.Vector3(),
		S = [];
	o.traverse(m => m.isSkinnedMesh && S.push(m));
	S.reduce((a, m) => (m.skeleton.bones.length > a.skeleton.bones.length ? m : a)).skeleton.pose();
	/* one skeleton only: the meshes' bind spaces can differ */ o.updateMatrixWorld(true);
	IDX[kind] = {};
	const tri = [];
	let H = 0,
		lo = 1e9;
	for (const m of S) {
		if (/^(Sword|Backpack)/.test(m.name)) continue;
		const g = m.geometry,
			I = g.attributes.skinIndex,
			W = g.attributes.skinWeight,
			n = g.attributes.position.count,
			P = [],
			B = [];
		for (let i = 0; i < n; i++) {
			let b = 0;
			for (let k = 1; k < 4; k++) if (W.getComponent(i, k) > W.getComponent(i, b)) b = k;
			m.getVertexPosition(i, v);
			v.applyMatrix4(m.matrixWorld);
			H = Math.max(H, v.y);
			lo = Math.min(lo, v.y);
			P.push(v.toArray());
			B.push(m.skeleton.bones[I.getComponent(i, b)].name);
		}
		const ix = g.index ? g.index.array : [...Array(n).keys()];
		for (let i = 0; i + 2 < ix.length; i += 3) tri.push([P[ix[i]], P[ix[i + 1]], P[ix[i + 2]], B[ix[i]]]);
	}
	H -= lo;
	for (const [bn, N, re] of PARTS) {
		const bone = o.getObjectByName(bn);
		if (!bone) continue;
		const T = tri.filter(t => re.test(t[3])),
			own = T.filter(t => bn === 'Head' || t[3].startsWith(bn) || (bn === 'Abdomen' && /^(Hips|Body)/.test(t[3])));
		if (!own.length) continue;
		const box = new THREE.Box3();
		own.forEach(t => [0, 1, 2].forEach(k => box.expandByPoint(v.fromArray(t[k]))));
		box.expandByScalar(0.06 * H);
		const z = box.getSize(new THREE.Vector3()),
			cell = Math.max(z.x, z.y, z.z) / (N - 1),
			n = [z.x, z.y, z.z].map(x => Math.ceil(x / cell) + 1),
			a = new Int8Array(n[0] * n[1] * n[2]);
		let c = 0;
		const tr = new THREE.Triangle(),
			p = new THREE.Vector3(),
			q = new THREE.Vector3(),
			TT = T.map(t => new THREE.Triangle(...t.slice(0, 3).map(x => new THREE.Vector3(...x))));
		for (let k = 0; k < n[2]; k++)
			for (let j = 0; j < n[1]; j++)
				for (let i = 0; i < n[0]; i++) {
					p.set(box.min.x + i * cell, box.min.y + j * cell, box.min.z + k * cell);
					let d = 1e9,
						w = 0;
					for (const t of TT) {
						t.closestPointToPoint(p, q);
						const e = q.distanceToSquared(p);
						if (e < d) d = e;
						const ax = t.a.x - p.x,
							ay = t.a.y - p.y,
							az = t.a.z - p.z,
							bx = t.b.x - p.x,
							by = t.b.y - p.y,
							bz = t.b.z - p.z,
							cx = t.c.x - p.x,
							cy = t.c.y - p.y,
							cz = t.c.z - p.z,
							la = Math.hypot(ax, ay, az),
							lb = Math.hypot(bx, by, bz),
							lc = Math.hypot(cx, cy, cz);
						w += Math.atan2(
							ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx),
							la * lb * lc + (ax * bx + ay * by + az * bz) * lc + (bx * cx + by * cy + bz * cz) * la + (ax * cx + ay * cy + az * cz) * lb
						);
					}
					a[c++] = Math.max(-127, Math.min(127, Math.round(((Math.sqrt(d) * (w / (2 * Math.PI) > 0.5 ? -1 : 1)) / cell) * 16)));
				}
		const M = bone.matrixWorld.clone().invert(); // grid is axis-aligned in the bind pose; M0 takes bone-local points back to it
		IDX[kind][bn] = {
			m: bone.matrixWorld.toArray().map(x => +x.toFixed(6)),
			min: box.min.toArray().map(x => +x.toFixed(5)),
			cell: +cell.toFixed(6),
			n,
			off,
			H: +H.toFixed(4)
		};
		OUT.push(Buffer.from(a.buffer));
		off += a.length;
	}
	console.log(
		kind,
		'height',
		H.toFixed(2),
		Object.entries(IDX[kind])
			.map(([b, x]) => `${b} ${x.n.join('x')} cell ${((x.cell / H) * 175).toFixed(1)} cm`)
			.join(' | ')
	);
}
fs.writeFileSync('assets/models/gen/sdf.bin', Buffer.concat(OUT));
fs.writeFileSync('assets/models/gen/sdf.json', JSON.stringify(IDX));
console.log((off / 1e3).toFixed(0), 'KB');
