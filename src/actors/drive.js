import * as THREE from 'three';
import { sat } from '../core/math.js';
import { v3 } from '../core/util.js';
import { gazePose } from './gaze.js';
import { guardApply, guardAt, selfGuard } from './guard.js';
import { props } from './handle.js';
import { fingers } from './hands.js';
import { feetPose, ik2, unmod } from './ik.js';
import { I, _q, _v } from './scratch.js';
import { SWAY_LAG } from './sway.js';
import { pathPose } from './walk.js';

export function poseAt(m, t, lt) {
	if (m.pre) {
		m.pre.forEach(([b, q, p]) => {
			b.quaternion.copy(q);
			b.position.copy(p);
		});
		m.pre = null;
	} // undo last inertia offset (mixer skips unchanged bones)
	if (m.path?.after) {
		// perform, then walkPath: the clips until `at`, then the walk, blended from the pose they left
		const P = m.path,
			g = P.g,
			o = m.getRoot(),
			seq = x => {
				g.position.copy(P.after.p);
				g.quaternion.copy(P.after.q);
				for (const c of [P.w, P.id]) {
					c.enabled = false;
					c.weight = 0;
				}
				inertialEnd(m, x);
			};
		if (lt < P.at) {
			g.position.copy(P.after.p);
			g.quaternion.copy(P.after.q);
			for (const c of [P.w, P.id]) {
				c.enabled = false;
				c.weight = 0;
			}
			return inertial(m, lt);
		}
		return blend(
			m,
			P.after,
			0.5,
			lt - P.at,
			() => seq(P.at),
			u => {
				for (const c of m.seq) {
					c.act.enabled = false;
					c.act.weight = 0;
				}
				o.position.x = o.position.z = o.rotation.y = 0;
				pathPose(m, t - lt + P.at + u, P.at + u);
				g.updateMatrix();
				o.updateMatrix();
			},
			true
		);
	}
	if (m.path) return pathPose(m, t, lt);
	if (!m.seq) m.setTime(m.hold ?? (t + m.t0) * m.speed);
	else inertial(m, lt);
}
// clip changes by inertialization (as in Gears of War / Unreal) instead of a crossfade: switch to the new clip at once, then fade out
// the difference between the old pose and the new one over `fade` s with a smootherstep: no half-half mush, no pop.
// The difference is measured once at the switch moment (cached), so it stays a pure function of time.
export function seqRaw(m, lt, k) {
	if (m.frames) {
		const o = m.getRoot(),
			F = m.frames[k];
		o.position.x = F[0];
		o.position.z = F[1];
		o.rotation.y = F[2];
		o.updateMatrix();
	}
	const q = m.seq[k],
		u = Math.max(0, lt - q.at) * (q.speed ?? m.speed) + m.t0;
	for (const p of m.seq) {
		p.act.enabled = false;
		p.act.weight = 0;
	} // all off first: a clip used twice in a sequence is one shared action
	q.act.enabled = true;
	q.act.weight = 1;
	q.act.time = q.once ? Math.min(u, q.dur - 0.02) : u % q.dur;
	m.update(0);
}
export const inertialEnd = (m, lt) =>
	seqRaw(
		m,
		lt,
		Math.max(
			0,
			m.seq.findLastIndex(q => lt >= q.at)
		)
	); // the clip alone, no fade
export function inertial(m, lt) {
	const k = Math.max(
			0,
			m.seq.findLastIndex(q => lt >= q.at)
		),
		q = m.seq[k];
	if (!k) return seqRaw(m, lt, k);
	blend(
		m,
		q,
		Math.max(0.25, q.fade),
		lt - q.at,
		() => seqRaw(m, q.at, k - 1),
		u => seqRaw(m, q.at + u, k),
		m.frames && q.stand
	);
}
// inertialize from oldPose() to newPose(u) over T s. q caches the pose difference (fixed per switch). step: standing feet don't slide to the new stance:
// each stays where it was, then lifts and steps to its new place, one after the other.
export function blend(m, q, T, u, oldPose, newPose, step) {
	const TS = step ? Math.max(T, 0.7) : T;
	if (u >= TS) return newPose(u);
	m.bones ||= (() => {
		const B = [];
		m.getRoot().traverse(o => o.isBone && B.push(o));
		return B;
	})();
	const o = m.getRoot(),
		mat = () => {
			const g = o.parent;
			g.updateMatrix();
			o.updateMatrix();
			return g.matrix.clone().multiply(o.matrix);
		},
		wpos = b => b.getWorldPosition(new THREE.Vector3());
	const legs = ['L', 'R'].map(x => ['UpperLeg', 'LowerLeg', 'Foot'].map(n => o.getObjectByName(n + x)));
	if (!q.off) {
		// pose difference at the switch: old clip - new clip, per bone (local)
		oldPose();
		const old = m.bones.map(b => [b.quaternion.clone(), b.position.clone()]);
		if (step) {
			o.updateWorldMatrix(true, true);
			q.feet = legs.map(l => wpos(l[2]));
			q.tips = legs.map(([, l, f]) => l.worldToLocal(wpos(f)));
		}
		if (m.frames) {
			// the model moves to its new frame at the switch: write the old pose's top bones (Body, feet) in that frame, so nothing jumps
			const M0 = mat(),
				top = m.bones.filter(b => b.parent.isBone && !b.parent.parent.isBone);
			const Xs = top.map(b => {
				const X = new THREE.Matrix4();
				for (let p = b.parent; p !== o; p = p.parent) {
					p.updateMatrix();
					X.premultiply(p.matrix);
				}
				return X;
			}); // the old clip's Root: the blend starts from it
			newPose(0);
			const M1 = mat();
			for (const [j, b] of top.entries()) {
				const X = Xs[j];
				const i = m.bones.indexOf(b),
					L = M1.clone()
						.multiply(X)
						.invert()
						.multiply(M0.clone().multiply(X))
						.multiply(new THREE.Matrix4().compose(old[i][1], old[i][0], b.scale));
				L.decompose(old[i][1], old[i][0], new THREE.Vector3());
			}
		}
		newPose(0);
		q.off = m.bones.map((b, i) => [b, old[i][0].multiply(b.quaternion.clone().invert()), old[i][1].sub(b.position)]);
		if (step) {
			o.updateWorldMatrix(true, true);
			const d = legs.map((l, i) => wpos(l[2]).distanceTo(q.feet[i]));
			q.first = d[0] > d[1] ? 0 : 1;
		}
	}
	newPose(u);
	const x = sat(u / T),
		d = 1 - x * x * x * (x * (6 * x - 15) + 10); // smootherstep
	m.pre = q.off.map(([b]) => [b, b.quaternion.clone(), b.position.clone()]);
	let to;
	if (step) {
		o.updateWorldMatrix(true, true);
		to = legs.map(([, l, f]) => [wpos(f), l.worldToLocal(wpos(f))]);
	}
	for (const [b, dq, dp] of q.off) {
		b.quaternion.premultiply(_q.slerpQuaternions(I, dq, d));
		b.position.addScaledVector(dp, d);
	}
	if (!step) return;
	o.updateWorldMatrix(true, true);
	const fwd = new THREE.Vector3(0, 0, 1).transformDirection(o.matrixWorld),
		H = { mods: [] }; // H: ik2's undo list goes nowhere, m.pre already restores every bone
	legs.forEach(([a, l, f], i) => {
		const w = sat((u / TS - (i === q.first ? 0 : 0.5)) / 0.5),
			e = w * w * (3 - 2 * w),
			g = q.feet[i].clone().lerp(to[i][0], e),
			gap = q.feet[i].distanceTo(to[i][0]);
		g.y += Math.sin(Math.PI * w) ** 2 * Math.min(0.07, gap * 0.25);
		ik2(H, a, l, f, g, fwd, true, q.tips[i].clone().lerp(to[i][1], sat(u / TS)));
	});
}
export function drive(m, t, sh = {}) {
	driveBody(m, t, sh);
	finishGaze(m, t, sh);
}
export function finishGaze(m, t, sh, target) {
	gazePose(m, t, sh, target);
	if (m.gaze?.dynamic && m.guard) {
		const push = selfGuard(m);
		if (push && m.props) props(m, t, sh.lt || 0);
	}
}
export function driveBody(m, t, sh) {
	const lt = sh.lt || 0,
		sw = m.sway;
	unmod(m); // undo gaze, fingers, foot IK and reach before the mixer skips unchanged bones
	const guard = guardAt(m, t, sh); // hands vs own body: looks at the moments around t, so before the pose of t itself
	if (sw) {
		// secondary motion: where head + chest were a moment ago (pure function of t: re-pose the past, no history)
		sw.a.g.updateMatrixWorld(true);
		const past = sw.bones.map(() => v3(0, 0, 0));
		SWAY_LAG.forEach(([dt, w]) => {
			poseAt(m, t - dt, lt - dt);
			sw.a.o.updateMatrixWorld(true);
			sw.bones.forEach((b, i) => past[i].addScaledVector(b.getWorldPosition(_v), w));
		});
		poseAt(m, t, lt);
		sw.a.o.updateMatrixWorld(true);
		sw.bones.forEach((b, i) => {
			const now = b.getWorldPosition(_v),
				off = past[i].sub(now);
			off.y *= 0.5;
			if (off.length() > 0.08) off.setLength(0.08);
			for (const u of sw.U[i]) {
				u.swayOff.value.copy(off).multiplyScalar(u.k);
				u.swayT.value = t;
			}
		});
		sw.U.flat().forEach(u => {
			u.swayPiv.value.copy(sw.bones[u.bi].getWorldPosition(_v)).add(v3(0, u.up, 0));
		});
	} else poseAt(m, t, lt);
	if (m.props) props(m, t, lt);
	fingers(m, lt, t);
	if (guard) {
		guardApply(m, guard);
		if (m.props) props(m, t, lt);
	}
	if (m.feet) {
		feetPose(m);
		if (m.props) props(m, t, lt);
	} // held objects follow the lowered hips (offsets cached: no re-pose)
	if (m.post) m.post(m, t, lt); // per-actor pose fix after the clip (e.g. IK a chair-sit pose's legs out flat on the ground)
	const bl = m.blink;
	if (bl) {
		const P = 2.5 + ((bl.seed * 1.7) % 2.5),
			shut = (t + bl.seed) % P < 0.12;
		bl.lids.forEach(l => l.color.copy(shut ? bl.skin : bl.open));
	}
}
