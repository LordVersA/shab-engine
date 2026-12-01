import { Box3, Matrix4, Triangle, Vector3 } from 'three';

// A prop as a solid: signed distance (metres, negative inside) to its triangles. Closest point: a box tree. Inside or outside: the generalized
// winding number, so open or self-crossing meshes work too (a normal test does not). Sheets with no inside at all: give them thickness first.
const LEAF = 6;
export class Solid {
	constructor(tris) {
		// tris: Float64Array, 9 numbers per triangle
		this.tris = tris;
		this.n = tris.length / 9;
		this.box = new Box3();
		const v = new Vector3();
		for (let i = 0; i < tris.length; i += 3) this.box.expandByPoint(v.fromArray(tris, i));
		this.size = this.box.getSize(new Vector3());
		this.order = Uint32Array.from({ length: this.n }, (_, i) => i);
		this.mid = new Float64Array(this.n * 3);
		for (let t = 0; t < this.n; t++)
			for (let k = 0; k < 3; k++) this.mid[t * 3 + k] = (tris[t * 9 + k] + tris[t * 9 + 3 + k] + tris[t * 9 + 6 + k]) / 3;
		this.root = this.split(0, this.n);
		// centre of mass of the enclosed volume; of the surface when it encloses nothing
		const com = new Vector3(),
			surf = new Vector3(),
			o = this.box.getCenter(new Vector3()),
			[a, b, c, x] = [0, 1, 2, 3].map(() => new Vector3());
		let vol = 0,
			area = 0;
		for (let t = 0; t < this.n; t++) {
			a.fromArray(tris, t * 9).sub(o);
			b.fromArray(tris, t * 9 + 3).sub(o);
			c.fromArray(tris, t * 9 + 6).sub(o);
			const w = a.dot(x.crossVectors(b, c)) / 6,
				s = x.copy(b).sub(a).cross(c.clone().sub(a)).length() / 2,
				m = a.add(b).add(c);
			vol += w;
			area += s;
			com.addScaledVector(m, w / 4);
			surf.addScaledVector(m, s / 3);
		}
		this.flip = vol < 0 ? -1 : 1;
		this.closed = Math.abs(vol) > 0.02 * this.size.x * this.size.y * this.size.z;
		this.com = (this.closed ? com.divideScalar(vol) : surf.divideScalar(area)).add(o);
		this.radius = this.size.length() / 2;
		// lazy grid for the solver: exact values at the corners, asked for once
		this.cell = Math.max(0.0008, this.size.length() / 200);
		this.pad = 0.03;
		this.lo = this.box.min.clone().subScalar(this.pad);
		this.dim = this.size.toArray().map(s => Math.ceil((s + 2 * this.pad) / this.cell) + 2);
		this.grid = new Float32Array(this.dim[0] * this.dim[1] * this.dim[2]).fill(NaN);
	}
	split(from, to) {
		const { tris, order, mid } = this,
			N = { lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9], from, to, a: null, b: null, p: new Vector3(), m: new Vector3(), r: 0 },
			[u, v, w] = [0, 1, 2].map(() => new Vector3());
		let A = 0;
		for (let i = from; i < to; i++) {
			const t = order[i] * 9;
			for (let k = 0; k < 9; k++) {
				const x = tris[t + k];
				if (x < N.lo[k % 3]) N.lo[k % 3] = x;
				if (x > N.hi[k % 3]) N.hi[k % 3] = x;
			}
			u.fromArray(tris, t);
			v.fromArray(tris, t + 3).sub(u);
			w.fromArray(tris, t + 6).sub(u);
			v.cross(w).multiplyScalar(0.5); // area vector
			const s = v.length();
			A += s;
			N.m.add(v);
			N.p.addScaledVector(w.fromArray(mid, order[i] * 3), s);
		}
		if (A) N.p.divideScalar(A);
		N.r = Math.hypot(...[0, 1, 2].map(k => Math.max(N.hi[k] - N.p.getComponent(k), N.p.getComponent(k) - N.lo[k])));
		if (to - from <= LEAF) return N;
		const ext = [0, 1, 2].map(k => N.hi[k] - N.lo[k]),
			k = ext.indexOf(Math.max(...ext)),
			h = (from + to) >> 1;
		order.subarray(from, to).sort((a, b) => mid[a * 3 + k] - mid[b * 3 + k] || a - b);
		N.a = this.split(from, h);
		N.b = this.split(h, to);
		return N;
	}
	// closest point of the surface: writes it to out, returns the distance
	closest(p, out) {
		const { tris, order } = this,
			c = new Vector3();
		let best = Infinity;
		const boxD = N => {
			const x = Math.max(N.lo[0] - p.x, 0, p.x - N.hi[0]),
				y = Math.max(N.lo[1] - p.y, 0, p.y - N.hi[1]),
				z = Math.max(N.lo[2] - p.z, 0, p.z - N.hi[2]);
			return x * x + y * y + z * z;
		};
		const go = N => {
			if (!N.a) {
				for (let i = N.from; i < N.to; i++) {
					const t = order[i] * 9;
					_t.a.fromArray(tris, t);
					_t.b.fromArray(tris, t + 3);
					_t.c.fromArray(tris, t + 6);
					const d = _t.closestPointToPoint(p, c).distanceToSquared(p);
					if (d < best) {
						best = d;
						out.copy(c);
					}
				}
				return;
			}
			const x = boxD(N.a),
				y = boxD(N.b),
				[n, f, dn, df] = x < y ? [N.a, N.b, x, y] : [N.b, N.a, y, x];
			if (dn < best) go(n);
			if (df < best) go(f);
		};
		go(this.root);
		return Math.sqrt(best);
	}
	winding(p) {
		const { tris, order } = this;
		const go = N => {
			_u.subVectors(N.p, p);
			const d = _u.length();
			if (d > 2.5 * N.r) return _u.dot(N.m) / (4 * Math.PI * d * d * d); // far: a dipole
			if (N.a) return go(N.a) + go(N.b);
			let s = 0;
			for (let i = N.from; i < N.to; i++) {
				const t = order[i] * 9;
				_a.fromArray(tris, t).sub(p);
				_b.fromArray(tris, t + 3).sub(p);
				_c.fromArray(tris, t + 6).sub(p);
				const a = _a.length(),
					b = _b.length(),
					c = _c.length();
				s += Math.atan2(_a.dot(_u.crossVectors(_b, _c)), a * b * c + _a.dot(_b) * c + _b.dot(_c) * a + _c.dot(_a) * b) / (2 * Math.PI);
			}
			return s;
		};
		return go(this.root);
	}
	exact(p) {
		const d = this.closest(p, _q);
		return this.box.containsPoint(p) && Math.abs(this.winding(p)) > 0.5 ? -d : d;
	}
	// the solver's distance: trilinear on the lazy grid. Far away: the distance to the grid's box on top (a lower bound is enough there)
	dist(x, y, z) {
		const { lo, dim, cell, grid } = this,
			fx = (x - lo.x) / cell,
			fy = (y - lo.y) / cell,
			fz = (z - lo.z) / cell,
			cl = (f, n) => Math.min(n - 1.001, Math.max(0, f)),
			gx = cl(fx, dim[0]),
			gy = cl(fy, dim[1]),
			gz = cl(fz, dim[2]),
			i = Math.floor(gx),
			j = Math.floor(gy),
			k = Math.floor(gz),
			u = gx - i,
			v = gy - j,
			w = gz - k,
			at = (a, b, c) => {
				const q = (c * dim[1] + b) * dim[0] + a;
				let d = grid[q];
				if (d !== d) {
					_g.set(lo.x + a * cell, lo.y + b * cell, lo.z + c * cell);
					// a neighbour further from the surface than one cell is on the same side: no need for the winding number
					const near = [1, -1, dim[0], -dim[0], dim[0] * dim[1], -dim[0] * dim[1]].find(o => Math.abs(grid[q + o]) > cell * 1.01);
					d = grid[q] = near ? Math.sign(grid[q + near]) * this.closest(_g, _q) : this.exact(_g);
				}
				return d;
			},
			mix = (a, b, t) => a + (b - a) * t,
			d = mix(
				mix(mix(at(i, j, k), at(i + 1, j, k), u), mix(at(i, j + 1, k), at(i + 1, j + 1, k), u), v),
				mix(mix(at(i, j, k + 1), at(i + 1, j, k + 1), u), mix(at(i, j + 1, k + 1), at(i + 1, j + 1, k + 1), u), v),
				w
			),
			out = cell * Math.hypot(fx - gx, fy - gy, fz - gz);
		return out > 1e-9 ? Math.max(d * 0.5, out) + Math.min(d, out) * 0.4 : d;
	}
	normal(p, out) {
		const h = this.cell,
			{ x, y, z } = p;
		return out
			.set(
				this.dist(x + h, y, z) - this.dist(x - h, y, z),
				this.dist(x, y + h, z) - this.dist(x, y - h, z),
				this.dist(x, y, z + h) - this.dist(x, y, z - h)
			)
			.normalize();
	}
}
const _t = new Triangle(),
	[_a, _b, _c, _u, _q, _g] = Array.from({ length: 6 }, () => new Vector3());

// every triangle under obj, in obj's own space with its world scale applied (metres), so a hold survives moving and turning the prop
export function solidOf(obj) {
	obj.updateWorldMatrix(true, true);
	const p = new Vector3(),
		s = new Vector3().setFromMatrixScale(obj.matrixWorld),
		base = new Matrix4()
			.copy(obj.matrixWorld)
			.invert()
			.premultiply(new Matrix4().makeScale(s.x, s.y, s.z)),
		M = new Matrix4(),
		T = [];
	obj.traverse(m => {
		if (!m.isMesh || m.isSkinnedMesh || m.isInstancedMesh) return;
		const g = m.geometry,
			P = g.attributes.position,
			n = g.index ? g.index.count : P.count;
		M.multiplyMatrices(base, m.matrixWorld);
		const mirror = M.determinant() < 0;
		for (let i = 0; i + 2 < n; i += 3)
			for (const k of mirror ? [0, 2, 1] : [0, 1, 2]) {
				p.fromBufferAttribute(P, g.index ? g.index.getX(i + k) : i + k).applyMatrix4(M);
				T.push(p.x, p.y, p.z);
			}
	});
	if (!T.length) throw new Error(`solidOf: no mesh under "${obj.name || obj.type}"`);
	return new Solid(Float64Array.from(T));
}
