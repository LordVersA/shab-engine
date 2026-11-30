import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// merges thousands of static pieces into one mesh per material, with world-space (box-projected) UVs
export class Batch {
	constructor() {
		this.m = new Map();
		this.o = new THREE.Object3D();
	}
	add(geo, mat, p = [0, 0, 0], r = [0, 0, 0], s = 1, pm) {
		const o = this.o;
		o.position.set(...p);
		o.rotation.set(...r);
		typeof s === 'number' ? o.scale.setScalar(s) : o.scale.set(...s);
		o.updateMatrix();
		const g = geo.index ? geo.toNonIndexed() : geo.clone();
		g.applyMatrix4(pm ? pm.clone().multiply(o.matrix) : o.matrix);
		for (const k in g.attributes) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
		if (!this.m.has(mat)) this.m.set(mat, []);
		this.m.get(mat).push(g);
	}
	build(parent, cast = true) {
		for (const [mat, gs] of this.m) {
			const g = mergeGeometries(gs),
				ws = mat.userData.wuv;
			if (ws) {
				const p = g.attributes.position,
					n = g.attributes.normal,
					uv = g.attributes.uv;
				for (let i = 0; i < p.count; i++) {
					const ax = Math.abs(n.getX(i)),
						ay = Math.abs(n.getY(i)),
						az = Math.abs(n.getZ(i));
					if (ay >= ax && ay >= az) uv.setXY(i, p.getX(i) / ws, p.getZ(i) / ws);
					else if (ax >= az) uv.setXY(i, p.getZ(i) / ws, p.getY(i) / ws);
					else uv.setXY(i, p.getX(i) / ws, p.getY(i) / ws);
				}
			}
			const m = new THREE.Mesh(g, mat);
			m.castShadow = cast && !mat.userData.noCast;
			m.receiveShadow = true;
			parent.add(m);
		}
	}
}
