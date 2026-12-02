import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { drive } from '../actors/drive.js';
import { setWorldQ, touch } from '../actors/ik.js';
import { sceneOf } from '../actors/moments.js';
import { smooth } from '../core/math.js';
import { D } from '../core/units.js';
import { v3 } from '../core/util.js';
import { CHAIN, LOOK, puppetApply, puppetNear, puppetStep, shellMove } from './puppet.js';
import { qErr, ragBuild, ragStep, ragTarget } from './ragdoll.js';
import { physShape, physTri, unscaled } from './shapes.js';
import { GROUND_G, PDT, PHZ, PQ, PREC, PV, RQ, RV } from './shared.js';

export function physWorld(P, dt, actorsAt) {
	const w = new RAPIER.World({ x: 0, y: P.g, z: 0 });
	w.timestep = PDT;
	w.integrationParameters.numSolverIterations = 8;
	const B = { w, rec: [], bodies: [], dt },
		gr = P.ground;
	P.groundAt = typeof gr === 'number' ? () => gr : typeof gr === 'function' ? gr : gr.userData?.h || (() => 0);
	if (typeof gr === 'number')
		w.createCollider(
			RAPIER.ColliderDesc.cuboid(500, 1, 500)
				.setTranslation(0, gr - 1, 0)
				.setFriction(0.8)
				.setCollisionGroups(GROUND_G)
		);
	else if (typeof gr === 'function' || gr.userData?.h) {
		// height function -> triangle grid over `area`
		const f = typeof gr === 'function' ? gr : gr.userData.h,
			[cx, cz, S] = P.area,
			n = Math.ceil(S / 0.25),
			V = [],
			I = [];
		for (let i = 0; i <= n; i++)
			for (let j = 0; j <= n; j++) {
				const x = cx - S / 2 + (S * i) / n,
					z = cz - S / 2 + (S * j) / n;
				V.push(x, f(x, z), z);
			}
		for (let i = 0; i < n; i++)
			for (let j = 0; j < n; j++) {
				const a = i * (n + 1) + j,
					b = a + n + 1;
				I.push(a, a + 1, b, b, a + 1, b + 1);
			}
		w.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(V), new Uint32Array(I)).setFriction(0.8).setCollisionGroups(GROUND_G));
	} else w.createCollider(physTri(gr).setFriction(0.8).setCollisionGroups(GROUND_G));
	for (const [obj, shape] of P.statics) {
		sceneOf(obj).updateMatrixWorld(true);
		if (shape === 'mesh') {
			w.createCollider(physTri(obj).setFriction(0.7));
			continue;
		}
		const [p, q, M0] = unscaled(obj.matrixWorld),
			b = w.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(p.x, p.y, p.z).setRotation(RQ(q)));
		w.createCollider(physShape(obj, shape, M0).setFriction(0.7), b);
	}
	for (const it of P.items) {
		const { o } = it,
			[p, q, M0] = unscaled(it.rest);
		const b = w.createRigidBody(
			(o.at > 0 ? RAPIER.RigidBodyDesc.kinematicPositionBased() : RAPIER.RigidBodyDesc.dynamic())
				.setTranslation(p.x, p.y, p.z)
				.setRotation(RQ(q))
				.setCcdEnabled(true)
				.setAngularDamping(0.05)
		);
		const d = physShape(it.obj, o.shape || 'box', M0)
			.setFriction(o.friction ?? 0.6)
			.setRestitution(o.bounce ?? 0.15);
		if (o.mass) d.setMass(o.mass);
		else d.setDensity(o.density ?? 400);
		w.createCollider(d, b);
		B.bodies.push({ it, b, woke: !(o.at > 0) });
		if (!(o.at > 0)) wake(b, o);
	}
	// ragdolls: built from the clip pose at shot time 0
	// (automatic puppets: only the actors that are in this shot and not in somebody else's physics)
	const other = P.auto ? new Set(P.s.userData.physP.filter(X => X !== P).flatMap(X => X.rags.map(R => R.a))) : null,
		seen = o => {
			for (; o; o = o.parent) if (!o.visible) return false;
			return true;
		};
	B.rags = P.rags.filter(R => !other || (!other.has(R.a) && seen(R.a.g) && !R.a.mixer.noSolid)).map(R => ({ ...R }));
	B.rags.forEach((R, k) => {
		R.sh = P.sh;
		ragTarget(R, 0, dt, actorsAt);
		ragBuild(P, B, R, k);
	});
	const obst = new Map(),
		tall = new Set(),
		wall = [];
	for (const R of B.rags)
		if (R.o.puppet) {
			if (R.o.against !== 'auto') R.o.against.forEach(o => obst.set(o, R.o.shape));
			else {
				const N = puppetNear(P, R, dt, actorsAt);
				N.near.forEach(([o, k]) => obst.set(o, R.o.shape || k));
				wall.push(...N.wall);
			}
		}
	for (const [o, shape] of obst) {
		const z = new THREE.Box3().setFromObject(o),
			big = z.max.y - z.min.y > 1.2;
		if (shape === 'mesh' || big) {
			const c = w.createCollider(physTri(o).setFriction(0.3));
			if (big) tall.add(c.handle);
			continue;
		} /* the real surface: a seated actor sits *in* the chair's box */
		const [p, q, M0] = unscaled(o.matrixWorld),
			b = w.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(p.x, p.y, p.z).setRotation(RQ(q)));
		w.createCollider(physShape(o, 'box', M0).setFriction(0.3), b);
	}
	if (wall.length)
		tall.add(
			w.createCollider(
				RAPIER.ColliderDesc.trimesh(
					new Float32Array(wall),
					new Uint32Array(wall.length / 3).map((_, i) => i)
				).setFriction(0.3)
			).handle
		);
	if (tall.size) {
		B.tall = [...tall].map(h => w.getCollider(h));
		for (const R of B.rags) if (R.o.puppet) R.shell = v3(0, 0, 0);
	}
	// pre-roll: a start pose already inside a prop is pushed out before shot time 0 (the puppet holds still at its first pose)
	const pup = B.rags.filter(R => R.o.puppet);
	if (pup.length) {
		const t0 = pup.map(R => ragTarget(R, 0, dt, actorsAt));
		for (let i = 0; i < 60; i++) {
			pup.forEach((R, k) => puppetStep(R, t0[k], PREC - 1));
			w.step();
		}
	}
	B.rags.forEach(R => R.o.puppet && (R.anim = ragTarget(R, 0, dt, actorsAt)));
	return B;
}
export const wake = (b, o) => {
	if (o.v) b.setLinvel(RV(v3(...o.v)), true);
	if (o.w) b.setAngvel(RV(v3(...o.w)), true);
};
// one record: snapshot, then PREC steps (with the controls of this moment)
export function physRecord(P, B, actorsAt) {
	const r = B.rec.length,
		T = (r * PREC) / PHZ,
		snap = [];
	for (const x of B.bodies) {
		const p = x.b.translation(),
			q = x.b.rotation();
		snap.push(p.x, p.y, p.z, q.x, q.y, q.z, q.w);
	}
	// a ragdoll part: its pose. A puppet part: what the physics changed, as an offset + a turn from the animated pose (< 1 degree = nothing)
	for (const R of B.rags)
		for (const q of R.B.list) {
			const p = q.body.translation(),
				qq = q.body.rotation();
			if (!R.o.puppet) {
				snap.push(p.x, p.y, p.z, qq.x, qq.y, qq.z, qq.w);
				continue;
			}
			const a = R.anim[q.name],
				e = qErr(PQ(qq), a.q),
				k = R.hit?.[CHAIN(q.name)] ? smooth(e.length() / (2 * D) - 0.5) : 0;
			e.clampLength(0, 1.2);
			if (q.name === 'pelvis') snap.push(p.x - a.p.x, p.y - a.p.y, p.z - a.p.z, 0, 0, 0, 0);
			else snap.push(0, 0, 0, e.x * k, e.y * k, e.z * k, 0);
		}
	B.rec.push(new Float32Array(snap));
	const tg = B.rags.map(R => ragTarget(R, T + PREC / PHZ, B.dt, actorsAt)); // where the clip will be at the next record
	B.rags.forEach((R, k) => {
		if (!R.o.puppet) return;
		R.anim = Object.fromEntries(Object.entries(tg[k]).map(([n, x]) => [n, { p: x.p.clone(), q: x.q }]));
		if (R.shell) shellMove(B, R, tg[k]);
	});
	for (let i = 0; i < PREC; i++) {
		const ts = T + i / PHZ;
		for (const x of B.bodies)
			if (!x.woke && ts >= x.it.o.at) {
				x.b.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
				wake(x.b, x.it.o);
				x.woke = true;
			}
		B.rags.forEach((R, k) => {
			if (R.o.puppet) puppetStep(R, tg[k], i);
			else if (i === 0 || R.B.live) ragStep(P, B, R, ts, tg[k]);
		});
		B.w.step();
		if (i === 0) B.rags.forEach(R => (R.hit = {})); // which limbs touch something in this record
		for (const R of B.rags)
			if (R.o.puppet)
				for (const q of R.B.list)
					B.w.contactPairsWith(q.body.collider(0), c =>
						B.w.contactPair(q.body.collider(0), c, m => {
							for (let n = 0; n < m.numContacts(); n++) if (m.contactDist(n) < 0.002) R.hit[CHAIN(q.name)] = true;
						})
					);
		for (const R of B.rags)
			if (R.B.live)
				for (const q of R.B.list) {
					const w = PV(q.body.angvel());
					if (w.length() > 30) q.body.setAngvel(RV(w.setLength(30)), true);
				}
	}
	B.rags.forEach((R, k) => {
		if (R.o.puppet) R.B.prev = tg[k];
	});
}
export function physApply(P, t, sh, actorsAt, restore) {
	const on = !P.beats || P.beats.includes(sh.beat),
		T = Math.max(0, sh.lt || 0),
		dt = t - (sh.lt || 0);
	P.sh = sh;
	if (!on) {
		for (const it of P.items) physPut(it.obj, it.rest);
		return;
	}
	if (P.auto && !P.rags.length) return;
	const key = P.rags.length ? dt.toFixed(3) : '0',
		B = (P.cache[key] ||= physWorld(P, dt, actorsAt)),
		need = Math.floor((T * PHZ) / PREC) + 2 + (P.rags.some(R => R.o.puppet) ? LOOK : 0);
	if (B.rec.length < need) {
		while (B.rec.length < need) physRecord(P, B, actorsAt);
		if (restore && B.rags.some(R => R.a.mixer.gaze?.dynamic)) restore();
		else for (const R of B.rags) drive(R.a.mixer, t, sh);
	} // baking posed the actors: back to now
	const x = (T * PHZ) / PREC,
		k = Math.min(Math.floor(x), B.rec.length - 2),
		f = Math.min(1, x - k),
		A = B.rec[k],
		C = B.rec[k + 1];
	const read = i => {
		const j = i * 7,
			p = v3(A[j] + (C[j] - A[j]) * f, A[j + 1] + (C[j + 1] - A[j + 1]) * f, A[j + 2] + (C[j + 2] - A[j + 2]) * f);
		const q = new THREE.Quaternion(A[j + 3], A[j + 4], A[j + 5], A[j + 6]).slerp(
			new THREE.Quaternion(C[j + 3], C[j + 4], C[j + 5], C[j + 6]),
			f
		);
		return [p, q];
	};
	B.bodies.forEach((x, i) => {
		const [p, q] = read(i);
		physPut(x.it.obj, new THREE.Matrix4().compose(p, q, x.it.sc));
	});
	let i = B.bodies.length;
	for (const R of B.rags) {
		const S = R.B;
		if (R.o.puppet) {
			puppetApply(R, B, i, t, sh, x);
			i += S.list.length;
			continue;
		}
		if (T < R.o.at) {
			i += S.list.length;
			continue;
		}
		const m = R.a.mixer;
		for (const q of S.list) {
			const [p, qb] = read(i++),
				b = q.b;
			touch(m, b);
			setWorldQ(b, qb.multiply(q.off));
			const at = q.tipL ? q.pp.b.localToWorld(q.tipL.clone()) : q.name === 'pelvis' ? p : null; // feet hang off Root: pin them to the shin's end (no stretch)
			if (at) {
				b.position.copy(b.parent.worldToLocal(at));
				b.updateMatrixWorld(true);
			}
		}
	}
}
export const physPut = (o, M) => {
	o.parent.updateMatrixWorld(true);
	new THREE.Matrix4().copy(o.parent.matrixWorld).invert().multiply(M).decompose(o.position, o.quaternion, o.scale);
};
