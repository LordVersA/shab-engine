import { Matrix4, Vector3 } from 'three';

// The drawn skin of a character, by the bone that moves it most. Skinned here and not by three: every frame asks for it many times.
export class Skin {
	constructor(root) {
		this.V = []; // { m, i, bone }
		this.F = []; // [m, a, b, c, bone, bone, bone]
		root.traverse(m => {
			if (!m.isSkinnedMesh) return;
			const { skinIndex: I, skinWeight: W, position: P } = m.geometry.attributes,
				ix = m.geometry.index,
				B = [];
			for (let i = 0; i < I.count; i++) {
				let k = 0;
				for (let c = 1; c < 4; c++) if (W.getComponent(i, c) > W.getComponent(i, k)) k = c;
				B[i] = m.skeleton.bones[I.getComponent(i, k)].name;
				this.V.push({ m, i, bone: B[i] });
			}
			for (let t = 0, n = ix ? ix.count : P.count; t < n; t += 3) {
				const [a, b, c] = [0, 1, 2].map(e => (ix ? ix.getX(t + e) : t + e));
				this.F.push([m, a, b, c, B[a], B[b], B[c]]);
			}
		});
		this.sets = new Map();
	}
	set(re) {
		if (this.sets.has('' + re)) return this.sets.get('' + re);
		const at = new Map(), // mesh -> vertex -> number
			bones = [],
			v = [], // per vertex: x, y, z and four [bone, weight]
			id = (m, i) => {
				let M = at.get(m);
				if (!M) at.set(m, (M = new Map()));
				if (M.has(i)) return M.get(i);
				const { skinIndex: I, skinWeight: W, position: P } = m.geometry.attributes,
					p = new Vector3().fromBufferAttribute(P, i),
					w = [];
				for (let c = 0; c < 4; c++) {
					const b = I.getComponent(i, c);
					let k = bones.findIndex(x => x.m === m && x.b === b);
					if (k < 0 && W.getComponent(i, c) > 0) k = bones.push({ m, b, M: new Matrix4() }) - 1;
					w.push(k, W.getComponent(i, c));
				}
				M.set(i, v.length / 11);
				v.push(p.x, p.y, p.z, ...w);
				return v.length / 11 - 1;
			},
			pts = this.V.filter(x => re.test(x.bone)).map(x => id(x.m, x.i)),
			all = this.F.filter(f => f.slice(4).every(b => re.test(b))).map(([m, ...f]) => f.slice(0, 3).map(i => id(m, i))),
			some = this.F.filter(f => f.slice(4).some(b => re.test(b))).map(([m, ...f]) => f.slice(0, 3).map(i => id(m, i))),
			S = { bones, v: Float64Array.from(v), pts, all, some: some.flat(), at: new Float64Array((v.length / 11) * 3) };
		this.sets.set('' + re, S);
		return S;
	}
	// bones' world matrices have to be up to date
	now(re) {
		const S = this.set(re),
			{ v, at } = S;
		for (const x of S.bones)
			x.M.multiplyMatrices(x.m.matrixWorld, x.m.bindMatrixInverse)
				.multiply(x.m.skeleton.bones[x.b].matrixWorld)
				.multiply(x.m.skeleton.boneInverses[x.b])
				.multiply(x.m.bindMatrix);
		for (let i = 0, o = 0; i < v.length; i += 11, o += 3) {
			let X = 0,
				Y = 0,
				Z = 0;
			const [x, y, z] = [v[i], v[i + 1], v[i + 2]];
			for (let c = i + 3; c < i + 11; c += 2) {
				const w = v[c + 1];
				if (!w) continue;
				const e = S.bones[v[c]].M.elements;
				X += w * (e[0] * x + e[4] * y + e[8] * z + e[12]);
				Y += w * (e[1] * x + e[5] * y + e[9] * z + e[13]);
				Z += w * (e[2] * x + e[6] * y + e[10] * z + e[14]);
			}
			at[o] = X;
			at[o + 1] = Y;
			at[o + 2] = Z;
		}
		return S;
	}
	// where the skin of these bones is now: its corners and the middles of its triangles (the mesh is coarse)
	points(re) {
		const { at, pts, all } = this.now(re),
			get = i => new Vector3(at[i * 3], at[i * 3 + 1], at[i * 3 + 2]);
		return [...pts.map(get), ...all.map(([a, b, c]) => get(a).add(get(b)).add(get(c)).divideScalar(3))];
	}
	tris(re) {
		const { at, some } = this.now(re),
			out = new Float64Array(some.length * 3);
		for (let i = 0; i < some.length; i++) for (let k = 0; k < 3; k++) out[i * 3 + k] = at[some[i] * 3 + k];
		return out;
	}
}
