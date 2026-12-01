import { Matrix4, Quaternion, Vector3 } from 'three';

// The upper body as a chain the sequence solver can bend: spine, collarbones, arms, wrists. A frame is what the clip says (local rotations and
// offsets, read once); x adds a small turn to every joint, so zero is the clip itself.
const SPINE = ['Torso', 'Chest'],
	ARM = ['Shoulder', 'UpperArm', 'LowerArm', 'Wrist'];
export class Upper {
	constructor(root, sides) {
		this.names = [...SPINE, ...sides.flatMap(s => ARM.map(n => n + s))];
		this.bones = this.names.map(n => {
			const b = root.getObjectByName(n);
			if (!b) throw new Error(`Upper: no bone "${n}"`);
			return b;
		});
		this.sides = sides;
		this.ends = ['UpperArmL', 'UpperArmR'].map(n => root.getObjectByName(n));
		// per arm: along the forearm and along the hand, in their bones' own axes (a wrist bends so far and no further)
		this.arm = Object.fromEntries(
			sides.map(s => [
				s,
				{
					up: root
						.getObjectByName('LowerArm' + s)
						.position.clone()
						.normalize(),
					fore: root
						.getObjectByName('Wrist' + s)
						.position.clone()
						.normalize(),
					hand: root
						.getObjectByName('Middle1' + s)
						.position.clone()
						.normalize()
				}
			])
		);
		this.d = this.names.length * 3;
		this.parent = this.bones.map(b => this.bones.indexOf(b.parent));
		this.W = this.bones.map(() => new Matrix4());
		// how unwilling each joint is to leave the clip, per radian; spine and collarbone much more than the arm
		const stiff = n => (/Torso|Chest/.test(n) ? 1.1 : /Shoulder/.test(n) ? 1.1 : /Wrist/.test(n) ? 0.22 : 0.12);
		this.stiff = Float64Array.from({ length: this.d }, (_, i) => stiff(this.names[Math.floor(i / 3)]));
		this.smooth = this.stiff.map(s => 40 * Math.min(1, s * 3));
	}
	// read the pose the character is in now
	frame() {
		const F = this.bones.map((b, i) => ({
			q: b.quaternion.clone(),
			p: b.position.clone(),
			s: b.scale.clone(),
			M: this.parent[i] < 0 ? b.parent.matrixWorld.clone() : null
		}));
		// the elbow is a hinge: the way it cannot bend, in the forearm's own axes (an arm that is straight now has no such way yet)
		for (const s of this.sides) {
			const i = this.names.indexOf('LowerArm' + s),
				up = _a.copy(F[i].p).normalize().applyQuaternion(_q.copy(F[i].q).invert()),
				side = _b.crossVectors(up, this.arm[s].fore);
			F[i].side = side.length() > 0.08 ? side.normalize().cross(this.arm[s].fore).clone() : null;
		}
		// the spine bends forward far more readily than sideways or round: its sideways axis, in each bone's own axes
		_a.setFromMatrixPosition(this.ends[0].matrixWorld).sub(_b.setFromMatrixPosition(this.ends[1].matrixWorld)).normalize();
		SPINE.forEach((_, i) => (F[i].side = _a.clone().applyQuaternion(this.bones[i].getWorldQuaternion(_q).invert())));
		return F;
	}
	pose(F, x) {
		F.forEach((b, i) => {
			_q.copy(b.q).multiply(turn(x[i * 3], x[i * 3 + 1], x[i * 3 + 2], _r));
			this.W[i].multiplyMatrices(b.M || this.W[this.parent[i]], _m.compose(b.p, _q, b.s));
		});
		return this.W;
	}
	of(name) {
		return this.W[this.names.indexOf(name)];
	}
	// residuals of one frame: goals = { R: { M, w, wr }, L }, M = where the wrist bone should be in the world; w / wr = how strongly (place, turn)
	get m() {
		return this.d + SPINE.length * 3 + this.sides.length * 10;
	}
	residual(F, goals, x, out) {
		this.pose(F, x);
		let k = 0;
		for (let i = 0; i < this.d; i++) out[k++] = x[i] * this.stiff[i];
		for (let b = 0; b < SPINE.length; b++) {
			const S = F[b].side,
				fw = S.x * x[b * 3] + S.y * x[b * 3 + 1] + S.z * x[b * 3 + 2];
			for (const e of ['x', 'y', 'z']) out[k++] = 2.4 * (x[b * 3 + 'xyz'.indexOf(e)] - fw * S[e]);
		}
		for (const s of this.sides) {
			const g = goals?.[s],
				W = this.of('Wrist' + s);
			if (g && g.w > 0) {
				for (const e of [12, 13, 14]) out[k++] = (W.elements[e] - g.M.elements[e]) * 60 * g.w;
				_q.setFromRotationMatrix(_m.extractRotation(W))
					.invert()
					.multiply(_r.setFromRotationMatrix(_m.extractRotation(g.M)));
				if (_q.w < 0) _q.set(-_q.x, -_q.y, -_q.z, -_q.w);
				out[k++] = _q.x * 5 * g.w;
				out[k++] = _q.y * 5 * g.w;
				out[k++] = _q.z * 5 * g.w;
			} else for (let i = 0; i < 6; i++) out[k++] = 0;
			// an arm is never straight to the end (elbows lock and pop there)
			const a = _a.setFromMatrixPosition(this.of('UpperArm' + s)),
				b = _b.setFromMatrixPosition(this.of('LowerArm' + s)),
				c = _c.setFromMatrixPosition(W),
				cos = a.sub(b).dot(c.sub(b)) / (a.length() * c.length());
			out[k++] = Math.max(0, -0.985 - cos) * 40;
			const e = this.names.indexOf('LowerArm' + s);
			out[k++] = F[e].side ? 3 * (F[e].side.x * x[e * 3] + F[e].side.y * x[e * 3 + 1] + F[e].side.z * x[e * 3 + 2]) : 0;
			// the upper arm hardly rolls: the skin of the shoulder tears. Turning the hand over is the forearm's work
			const U = this.arm[s].up,
				ua = this.names.indexOf('UpperArm' + s) * 3,
				roll = U.x * x[ua] + U.y * x[ua + 1] + U.z * x[ua + 2];
			out[k++] = roll * 0.3 + Math.sign(roll) * Math.max(0, Math.abs(roll) - 0.7) * 5;
			const h = _a.copy(this.arm[s].hand).transformDirection(W).dot(_b.copy(this.arm[s].fore).transformDirection(this.W[e]));
			out[k++] = Math.max(0, 0.5 - h) * 6;
		}
	}
}
const _m = new Matrix4(),
	_q = new Quaternion(),
	_r = new Quaternion(),
	[_a, _b, _c] = [0, 1, 2].map(() => new Vector3());
export const turn = (x, y, z, out) => {
	const a = Math.hypot(x, y, z),
		s = a > 1e-9 ? Math.sin(a / 2) / a : 0.5;
	return out.set(x * s, y * s, z * s, Math.cos(a / 2));
};
