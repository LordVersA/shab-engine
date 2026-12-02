import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { drive, poseAt } from '../actors/drive.js';
import { unmod, wp, wq } from '../actors/ik.js';
import { smooth } from '../core/math.js';
import { v3 } from '../core/util.js';
import { PDT, PHZ, PQ, PREC, PV, PW2, RQ, RV } from './shared.js';

// ---- ragdoll layout: [part, bone, parent part, tip, radius (x height), mass share, hinge 'knee' | 'elbow' | null, soft cone limit (rad) for ball joints]
export const RAGP = [
	['pelvis', 'Body', null, 'Chest', 0.085, 0.27],
	['chest', 'Chest', 'pelvis', 'Neck', 0.095, 0.2, null, 0.35], // one lower-spine body: a light part between two heavy ones goes unstable
	['head', 'Head', 'chest', '+head', 0.065, 0.08, null, 0.45],
	...['L', 'R'].flatMap(s => [
		['arm' + s, 'UpperArm' + s, 'chest', 'LowerArm' + s, 0.03, 0.028, null, 1.7],
		['fore' + s, 'LowerArm' + s, 'arm' + s, '+hand', 0.028, 0.022, 'elbow'],
		['thigh' + s, 'UpperLeg' + s, 'pelvis', 'LowerLeg' + s, 0.05, 0.1, null, 1.1],
		['shin' + s, 'LowerLeg' + s, 'thigh' + s, 'Foot' + s, 0.04, 0.045, 'knee'],
		['foot' + s, 'Foot' + s, 'shin' + s, '+toe', 0.028, 0.015, null, 0.6]
	])
];
export function ragBuild(P, B, R, k) {
	const { a, o } = R,
		m = a.mixer,
		A = a.g,
		bone = n => a.o.getObjectByName(n);
	a.o.updateMatrixWorld(true);
	const up = v3(0, 1, 0),
		fwd = v3(0, 0, 1)
			.applyQuaternion(wq(m.frames ? a.o : A))
			.setY(0)
			.normalize();
	const H = Math.max(0.5, (wp(bone('Head')).y - wp(A).y) * 1.08),
		bit = 1 << (1 + (k % 15)),
		groups = (bit << 16) | ((o.puppet ? 0x7fff : 0xffff) & ~bit),
		parts = {};
	for (const [name, bn, par, tipN, rad, share, hinge, lim] of RAGP) {
		const b = bone(bn);
		if (!b) throw new Error(`ragdoll: no bone ${bn} on ${a.kind}`);
		const p = wp(b),
			tip =
				tipN === '+head'
					? p.clone().addScaledVector(up, 0.13 * H)
					: tipN === '+hand'
						? wp(bone('Wrist' + name.slice(-1))).addScaledVector(
								wp(bone('Wrist' + name.slice(-1)))
									.sub(p)
									.normalize(),
								0.085 * H
							)
						: tipN === '+toe'
							? p
									.clone()
									.addScaledVector(fwd, 0.13 * H)
									.addScaledVector(up, -0.04 * H)
							: wp(bone(tipN));
		const d = tip.clone().sub(p),
			L = Math.max(0.02, d.length()),
			r = rad * H,
			mass = o.mass * share;
		const body = B.w.createRigidBody(
			RAPIER.RigidBodyDesc.kinematicPositionBased()
				.setTranslation(p.x, p.y, p.z)
				.setAngularDamping(0.4)
				.setLinearDamping(0.05)
				.setCcdEnabled(true)
		);
		B.w.createCollider(
			RAPIER.ColliderDesc.capsule(L / 2, r)
				.setTranslation(d.x / 2, d.y / 2, d.z / 2)
				.setRotation(RQ(new THREE.Quaternion().setFromUnitVectors(up, d.clone().normalize())))
				.setMass(mass)
				.setFriction(0.9)
				.setRestitution(0.05)
				.setCollisionGroups(groups),
			body
		);
		// body frame = world-aligned at the build pose; bone world quat = body quat * off
		parts[name] = {
			name,
			b,
			par,
			body,
			r,
			tipL: name.startsWith('foot') ? bone('LowerLeg' + name.slice(-1)).worldToLocal(p.clone()) : null,
			off: wq(b),
			offI: wq(b).invert(),
			dir: d.clone().normalize(),
			L,
			mass,
			lim,
			hinge,
			p0: p
		};
	}
	for (const q of Object.values(parts))
		if (q.par) {
			const pp = parts[q.par],
				anc = q.p0.clone().sub(pp.p0);
			let jd;
			q.pp = pp;
			if (o.puppet) {
				q.j = B.w.createImpulseJoint(RAPIER.JointData.spherical(RV(anc), { x: 0, y: 0, z: 0 }), pp.body, q.body, true);
				q.j.setContactsEnabled(false);
			} // puppetStep moves its anchor with the animation
			else if (q.hinge) {
				// knee / elbow: true hinge, limited to bend one way (angle measured from this build pose)
				const u = pp.dir,
					l = q.dir;
				let ax = u.clone().cross(l);
				if (ax.length() < 0.15) ax = u.clone().cross(q.hinge === 'knee' ? fwd.clone().negate() : fwd);
				ax.normalize();
				const bend = Math.atan2(u.clone().cross(l).dot(ax), u.dot(l));
				q.ax = ax;
				jd = RAPIER.JointData.revolute(RV(anc), { x: 0, y: 0, z: 0 }, RV(ax));
				const j = B.w.createImpulseJoint(jd, pp.body, q.body, true);
				j.setLimits(-bend - 0.02, (q.hinge === 'knee' ? 2.5 : 2.4) - bend);
				j.setContactsEnabled(false);
			} else {
				const j = B.w.createImpulseJoint(RAPIER.JointData.spherical(RV(anc), { x: 0, y: 0, z: 0 }), pp.body, q.body, true);
				j.setContactsEnabled(false);
			}
		}
	// muscle inertia: each joint turns everything below it
	const kids = n => Object.values(parts).filter(q => q.par === n),
		sub = q => [q, ...kids(q.name).flatMap(sub)];
	for (const q of Object.values(parts)) q.own = q.mass * ((q.L * q.L) / 12 + (q.r * q.r) / 4);
	for (const q of Object.values(parts))
		if (q.par)
			q.I = Math.min(
				sub(q).reduce((s, c) => s + c.mass * (c.p0.distanceTo(q.p0) + c.L / 2) ** 2, 0) / 1.5 + (q.mass * q.L * q.L) / 12,
				2.5 * Math.min(q.own, parts[q.par].own)
			);
	if (o.puppet)
		for (const q of Object.values(parts))
			if (q.name !== 'pelvis') {
				q.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
				q.body.setGravityScale(0, true);
				q.body.setAngularDamping(0);
				q.body.setLinearDamping(0);
			}
	R.B = { parts, list: Object.values(parts), H, fwd, M: o.mass, prev: null, live: !!o.puppet };
}
// the clip pose at sim time T, as body-frame targets (world pos + body quat per part)
export function ragTarget(R, T, dt, actorsAt) {
	const m = R.a.mixer;
	unmod(m);
	if (actorsAt && R.o.puppet && m.gaze?.dynamic) actorsAt(T, m);
	else if (R.o.puppet) drive(m, T + dt, { ...R.sh, lt: T });
	else poseAt(m, T + dt, T);
	R.a.g.updateMatrixWorld(true);
	if (!R.B) return null;
	const out = {};
	for (const q of R.B.list) out[q.name] = { p: wp(q.b), q: wq(q.b).multiply(q.offI) };
	return out;
}
export function ragStep(P, B, R, T, tg) {
	const { o } = R,
		S = R.B,
		u = T - o.at;
	if (u < 0 || !S.live) {
		// animated: kinematic bodies follow the clip (they still shove props around)
		if (u >= 0) {
			// the hit: go physical, keeping the clip's velocity
			const pv = S.prev || tg,
				k = PHZ / PREC;
			for (const q of S.list) {
				const b = q.body,
					t1 = tg[q.name],
					t0 = pv[q.name];
				b.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
				b.setLinvel(RV(t1.p.clone().sub(t0.p).multiplyScalar(k)), true);
				const dq = t1.q.clone().multiply(t0.q.clone().invert());
				if (dq.w < 0) dq.set(-dq.x, -dq.y, -dq.z, -dq.w);
				const ang = 2 * Math.acos(Math.min(1, dq.w)),
					ax = v3(dq.x, dq.y, dq.z);
				b.setAngvel(RV(ax.lengthSq() > 1e-12 ? ax.normalize().multiplyScalar(ang * k) : ax), true);
			}
			S.live = true;
			S.hitDue = true;
			return; // the hit lands next step: a body switched from kinematic has no mass until Rapier steps once
		}
		for (const q of S.list) {
			const t1 = tg[q.name];
			q.body.setNextKinematicTranslation(RV(t1.p));
			q.body.setNextKinematicRotation(RQ(t1.q));
		}
		S.prev = tg;
		return;
	}
	if (S.hitDue) {
		S.hitDue = false;
		const h = o.hit;
		if (h) {
			const q = S.parts[h.part || 'chest'],
				c = q.body.translation(),
				d = v3(...(h.dir || [0, 0, -1])).normalize();
			q.body.applyImpulseAtPoint(RV(d.clone().multiplyScalar(h.impulse ?? 60)), { x: c.x, y: c.y + (h.up ?? 0.05) * S.H, z: c.z }, true);
		}
	}
	// ---- behaviour: muscle strength, balance assist, protective arms
	const str = o.tone + (o.stun - o.tone) * Math.exp(-u / 1.4),
		bal = o.stagger > 0 ? smooth(1 - u / o.stagger) : 0,
		pel = S.parts.pelvis.body,
		ch = S.parts.chest.body;
	const chUp = v3(0, 1, 0).applyQuaternion(PQ(ch.rotation()).multiply(S.parts.chest.off)).normalize(),
		tilt = Math.acos(THREE.MathUtils.clamp(chUp.y, -1, 1));
	const vel = PV(pel.linvel()),
		pY = pel.translation().y - P.groundAt(pel.translation().x, pel.translation().z);
	const falling = smooth((tilt - 0.45) / 0.4) * smooth((pY - 0.18 * S.H) / (0.15 * S.H)) * o.protect; // tipping over, not down yet
	const fallDir = v3(chUp.x, 0, chUp.z).lengthSq() > 1e-4 ? v3(chUp.x, 0, chUp.z).normalize() : v3(vel.x, 0, vel.z).normalize();
	if (bal > 0) {
		// stagger: a fading "hand of god" holds the pelvis up and the trunk upright, so the hit plays out on the feet first
		const yT = tg.pelvis.p.y;
		pel.applyImpulse({ x: 0, y: bal * S.M * (9.81 + 40 * (yT - pel.translation().y) - 9 * vel.y) * PDT, z: 0 }, true);
		for (const [q, w] of [
			[S.parts.pelvis, 0.5],
			[S.parts.chest, 1]
		]) {
			const b = q.body,
				e = qErr(tg[q.name].q, PQ(b.rotation())),
				wv = PV(b.angvel());
			b.applyTorqueImpulse(
				RV(
					e
						.multiplyScalar(PW2 * 0.5)
						.sub(wv.multiplyScalar(2 * Math.sqrt(PW2 * 0.5)))
						.multiplyScalar(((bal * w * 2.5 * q.own) / (1 + 2 * Math.sqrt(PW2 * 0.5) * PDT)) * PDT)
				),
				true
			);
		}
	}
	if (!S.rest && u > 0.3 && pY < 0.3 * S.H && vel.length() < 0.8) {
		// landed: freeze what the body looks like now as the new muscle target
		S.rest = {};
		S.restT = T;
		for (const q of S.list) if (q.pp) S.rest[q.name] = PQ(q.pp.body.rotation()).invert().multiply(PQ(q.body.rotation()));
	}
	for (const q of S.list) {
		if (!q.pp) continue;
		const b = q.body,
			pb = q.pp.body,
			qp = PQ(pb.rotation()),
			qc = PQ(b.rotation());
		let rel = tg[q.pp.name].q.clone().invert().multiply(tg[q.name].q),
			s = str; // clip target, relative to the parent part
		if (falling > 0 && /^arm|^fore/.test(q.name)) {
			// reach toward the ground ahead of the fall, elbows a little bent
			const want = fallDir
					.clone()
					.multiplyScalar(q.name.startsWith('arm') ? 0.9 : 1.3)
					.add(v3(0, -1, 0))
					.normalize(),
				cur = q.dir.clone().applyQuaternion(qc);
			const reachQ = new THREE.Quaternion().setFromUnitVectors(cur, want).multiply(qc),
				rr = qp.clone().invert().multiply(reachQ);
			rel.slerp(rr, falling);
			s = Math.max(s, 0.7 * falling);
		}
		if (falling > 0 && /head|belly|chest/.test(q.name)) s = Math.max(s, 0.7); // trunk + neck stay firm in the fall (no dough)
		if (S.rest) {
			rel = S.rest[q.name];
			s = o.tone + (s - o.tone) * Math.exp(-(T - S.restT) / 0.5);
		} // down: hold the landed pose
		const e = qErr(qp.clone().multiply(rel), qc),
			ang = e.length(),
			wr = PV(b.angvel()).sub(PV(pb.angvel()));
		const kp = PW2 * s + (q.lim && ang > q.lim ? (PW2 * 3 * (ang - q.lim)) / ang : 0),
			kd = 2 * 0.9 * Math.sqrt(PW2 * Math.max(s, 0.15));
		const tau = e
				.multiplyScalar(kp)
				.sub(wr.multiplyScalar(kd))
				.multiplyScalar(q.I / (1 + kd * PDT + kp * PDT * PDT)),
			mx = q.I * PW2 * 1.5;
		if (tau.length() > mx) tau.setLength(mx);
		const J = tau.multiplyScalar(PDT);
		b.applyTorqueImpulse(RV(J), true);
		pb.applyTorqueImpulse(RV(J.negate()), true);
	}
}
// rotation that takes b to a, as a world axis * angle
export const qErr = (a, b) => {
	const e = a.clone().multiply(b.clone().invert());
	if (e.w < 0) e.set(-e.x, -e.y, -e.z, -e.w);
	const s = Math.sqrt(1 - Math.min(1, e.w * e.w));
	return s < 1e-6 ? v3(0, 0, 0) : v3(e.x, e.y, e.z).multiplyScalar((2 * Math.acos(Math.min(1, e.w))) / s);
};
