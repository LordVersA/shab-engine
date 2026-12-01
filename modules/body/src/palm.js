import { Matrix4, Quaternion, Vector3 } from 'three';
import { boneQuats, readHand } from '../../hold/src/index.js';
import { depth, level, Relief } from './relief.js';

// A hand laid on any surface: the palm's real skin touches it, each finger bends until its own skin does.
const FINGERS = ['Index', 'Middle', 'Ring', 'Pinky', 'Thumb'];
export class Palm {
	constructor(root, side, scale, skin) {
		this.side = side;
		this.root = root;
		this.skin = skin;
		this.H = readHand(root, side, scale);
		this.W = root.getObjectByName('Wrist' + side);
		this.palmRe = new RegExp(`^(Wrist|Index1|Middle1|Ring1|Pinky1)${side}$`);
		this.fingerRe = FINGERS.map(f => new RegExp(`^${f}[${f === 'Thumb' ? '23' : '234'}]${side}$`));
		this.flex = this.H.fingers.map(f => f.joints.flatMap(j => this.H.joints[j].dofs.filter(d => d.kind === 'flex')));
		this.rest = this.H.wristRest;
		this.up = this.H.up;
		this.normal = this.H.normal;
	}
	// the wrist's world rotation when the fingers point along f and the palm looks against n
	turn(f, n) {
		const basis = (u, w) => {
			const y = w.clone().addScaledVector(u, -w.dot(u)).normalize();
			return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(u.clone().cross(y), u, y));
		};
		return basis(f, n.clone().negate()).multiply(basis(this.up, this.normal).invert()).multiply(this.rest);
	}
	bones() {
		return this.H.bones.map(b => this.root.getObjectByName(b.name));
	}
	quats(ang) {
		return boneQuats(this.H, ang);
	}
	// fingers bent by x (0 = flat, 1 = a fist), each its own
	angles(x) {
		const a = this.H.rest ? Float64Array.from(this.H.rest) : new Float64Array(this.H.dofs);
		this.flex.forEach((D, f) => D.forEach(d => (a[d.i] = x[f] >= 0 ? x[f] * this.H.limits[d.i][1] : x[f] * 0.35)));
		return a;
	}
	put(x, w = 1) {
		const Q = this.quats(this.angles(x));
		for (const n in Q) this.root.getObjectByName(n)?.quaternion.slerp(Q[n], w);
		this.W.updateMatrixWorld(true);
	}
	// how far to lift the hand along n so the palm just presses (2 mm)
	lift(tris, n, ceil) {
		const R = new Relief(tris, n),
			g = R.low(this.skin.points(this.palmRe), ceil);
		return g === Infinity ? null : -0.002 - g;
	}
	// closes the fingers round something with an inside (another hand): joint by joint, until what lies beyond the joint presses in
	wrap(tris) {
		const a = this.angles([0, 0, 0, 0, 0]),
			put = () => {
				const Q = this.quats(a);
				for (const n in Q) this.root.getObjectByName(n)?.quaternion.copy(Q[n]);
				this.W.updateMatrixWorld(true);
			},
			deep = re => depth(this.skin.points(re), tris);
		put();
		for (const f of [3, 2, 1, 0, 4])
			this.flex[f].forEach((d, j) => {
				const re = new RegExp(`^${FINGERS[f]}[${[2, 3, 4].slice(j).join('')}]${this.side}$`),
					top = this.H.limits[d.i][1] * 0.7,
					was = (put(), Math.max(0.002, deep(re)));
				for (let x = a[d.i]; x <= top; x += 0.06) {
					const k = a[d.i];
					a[d.i] = x;
					put();
					if (deep(re) > was + 0.0005) {
						a[d.i] = k;
						break;
					}
				}
			});
		put();
		return this.quats(a);
	}
	// bends every finger until it touches; returns the five amounts
	curl(tris, n, { most = 0.75 } = {}) {
		const R = new Relief(tris, n),
			x = [0, 0, 0, 0, 0];
		this.put(x);
		for (const i of [0, 1, 2, 3, 4]) {
			const inside = v => {
				x[i] = v;
				this.put(x);
				return -0.001 - R.low(this.skin.points(this.fingerRe[i]));
			};
			// flat and nothing near: a relaxed bend
			x[i] = inside(i === 4 ? 0.5 : most) < 0 ? (i === 4 ? 0.1 : 0.3) : level(inside, -0.8, i === 4 ? 0.5 : most, 9);
		}
		this.put(x);
		return x;
	}
}
