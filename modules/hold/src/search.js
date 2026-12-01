import { Matrix4, Vector3 } from 'three';
import { poseJoints, skinPoint } from './hand.js';

// One hand at one prop: the pose being tried and what it touches, on the hand's inscribed balls (fast; the real skin comes in refine.js).
export const TOL = 0.0006,
	v3 = () => new Vector3();
export class Search {
	constructor(H, solid) {
		this.H = H;
		this.solid = solid;
		this.M = H.joints.map(() => new Matrix4());
		this.W = new Matrix4();
		this.C = H.balls.map(() => v3());
		this.flex = H.fingers.map(f => f.joints.map(j => H.joints[j].dofs.find(d => d.kind === 'flex').i));
		this.byF = H.fingers.map((_, fi) => H.balls.map((b, i) => i).filter(i => H.balls[i].f === fi));
		this.palm = H.balls.map((b, i) => i).filter(i => H.balls[i].f < 0);
		this.basis = new Matrix4().makeBasis(H.across, H.up, v3().crossVectors(H.across, H.up)).transpose();
		this.thumbDof = kind => H.joints[H.fingers[4].joints[0]].dofs.find(d => d.kind === kind).i;
	}
	// wrist turned so that the hand's own across / up point along these
	turn(across, up) {
		return new Matrix4().makeBasis(across, up, v3().crossVectors(across, up)).multiply(this.basis);
	}
	place(ang) {
		const { H, M, W, C } = this;
		poseJoints(H, ang, M);
		H.balls.forEach((b, i) => C[i].copy(b.c).applyMatrix4(M[b.j]).applyMatrix4(W));
	}
	gap(i) {
		const c = this.C[i];
		return this.solid.dist(c.x, c.y, c.z) - this.H.balls[i].r;
	}
	// joint by joint from the knuckle out: turn until something beyond the joint runs into the prop or another finger. What only touches
	// near the joint and does not get deeper is no reason to stop (else a finger whose base touches stays straight).
	close(fi, ang, others) {
		const { H, C } = this,
			mine = this.byF[fi],
			hit = (i, o) => C[i].distanceTo(C[o]) - H.balls[i].r - H.balls[o].r,
			state = l => mine.filter(i => H.balls[i].l >= l).flatMap(i => [this.gap(i), ...(H.balls[i].l ? others.map(o => hit(i, o)) : [])]);
		[0, 1, 2].forEach(l => {
			const d = this.flex[fi][l],
				hi = H.limits[d][1];
			this.place(ang);
			let was = state(l),
				step = 0.08;
			while (step > 0.004 && ang[d] < hi - 1e-4) {
				const old = ang[d];
				ang[d] = Math.min(hi, old + step);
				this.place(ang);
				const now = state(l);
				if (now.some((g, i) => g < -TOL && g < was[i] - 1e-4)) {
					ang[d] = old;
					step /= 2;
				} else was = now;
			}
			this.place(ang);
		});
	}
	closeness(fi) {
		return new Set(this.byF[fi].filter(i => this.gap(i) < 0.004).map(i => this.H.balls[i].l)).size;
	}
	// 1: the thumb's tip pushes straight against the fingertips, -1: the same way
	opposed(ang) {
		const { H, solid } = this,
			n = fi => solid.normal(H.fingers[fi].tip.clone().applyMatrix4(this.M[H.fingers[fi].joints[2]]).applyMatrix4(this.W), v3());
		return -n(4).dot([0, 1, 2, 3].reduce((s, f) => s.add(n(f)), v3()).normalize());
	}
	// the thumb's last segment goes round a bar (1) or lies along it (0)
	across(axis) {
		const T = this.H.fingers[4];
		return 1 - Math.abs(T.dirs[2].clone().transformDirection(this.M[T.joints[2]]).transformDirection(this.W).dot(axis));
	}
	tip(fi, l = 2) {
		const P = this.H.pads.filter(p => p.f === fi && p.l === l),
			c = v3(),
			p = v3();
		for (const { v } of P) c.add(skinPoint(v, this.M, p));
		return c.divideScalar(P.length);
	}
}
