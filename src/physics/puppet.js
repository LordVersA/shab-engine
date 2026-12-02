import * as THREE from 'three';
import { props } from '../actors/handle.js';
import { ik2, setWorldQ, touch, wp, wq } from '../actors/ik.js';
import { v3 } from '../core/util.js';
import { qErr, ragTarget } from './ragdoll.js';
import { PHZ, PQ, PREC, PV, RQ, RV } from './shared.js';

// ---- puppet mode
export const CHAIN = n =>
	(/L$/.test(n) ? 'L' : /R$/.test(n) ? 'R' : 'T') + (/^(arm|fore)/.test(n) ? 'a' : /^(thigh|shin|foot)/.test(n) ? 'l' : '');
// what is within reach of the actor's path (hips sampled every .5 s over 8 s): near = props, their own boxes, per mesh (a table top and its legs apart;
// the real triangles for what the actor sits or lies in), wall = the steep triangles of rooms, houses, big rocks
export function puppetNear(P, R, dt, actorsAt) {
	const own = new Set();
	P.s.userData.mix?.forEach(m => m.getRoot().traverse(o => own.add(o)));
	P.items.forEach(it => it.obj.traverse(o => own.add(o)));
	const hips = [];
	for (let T = 0; T <= 8; T += 0.5) {
		ragTarget(R, T, dt, actorsAt);
		hips.push(R.B.parts.pelvis.b.getWorldPosition(v3(0, 0, 0)));
	}
	const near = [],
		wall = [],
		tb = new THREE.Box3(),
		V = [0, 1, 2].map(() => v3(0, 0, 0)),
		n = v3(0, 0, 0),
		e = v3(0, 0, 0);
	P.s.updateMatrixWorld(true);
	P.s.traverse(o => {
		if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || own.has(o) || o.material.transparent || o.material.isMeshBasicMaterial) return;
		let v = o.visible;
		o.traverseAncestors(a => {
			v &&= a.visible;
		});
		if (!v) return;
		o.geometry.boundingBox || o.geometry.computeBoundingBox();
		const b = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld),
			z = b.getSize(v3(0, 0, 0));
		if (z.y < 0.05 || b.max.y < 0.08 || !hips.some(h => b.distanceToPoint(h) < 1.3)) return; // floors, rugs, far away
		if (!(z.x > 2.5 && z.z > 2.5)) {
			near.push([o, b.containsPoint(hips[0]) ? 'mesh' : undefined]);
			return;
		}
		const a = o.geometry.attributes.position,
			ix = o.geometry.index,
			N = ix ? ix.count : a.count;
		for (let i = 0; i + 2 < N; i += 3) {
			V.forEach((p, k) => p.fromBufferAttribute(a, ix ? ix.getX(i + k) : i + k).applyMatrix4(o.matrixWorld));
			tb.setFromPoints(V);
			if (tb.max.y - tb.min.y < 0.3) continue;
			n.subVectors(V[1], V[0]).cross(e.subVectors(V[2], V[0])).normalize();
			if (Math.abs(n.y) < 0.4 && hips.some(h => tb.distanceToPoint(h) < 1.5)) V.forEach(p => wall.push(p.x, p.y, p.z));
		}
	});
	return { near, wall };
}
// the whole body against walls: the trunk (hips, chest, head as balls) is pushed out of what is tall, sideways only, so it slides along; the push fades when there is room again
export function shellMove(B, R, tg) {
	const off = R.shell,
		H = R.B.H,
		p = v3(0, 0, 0);
	off.multiplyScalar(0.97);
	for (let it = 0; it < 6; it++) {
		let worst = 0.001;
		const push = v3(0, 0, 0);
		for (const [n, r, up] of [
			['pelvis', 0.1, 0],
			['chest', 0.1, 0.05],
			['head', 0.1, 0.06]
		]) {
			p.copy(tg[n].p).add(off);
			p.y += up * H;
			for (const c of B.tall) {
				const q = c.projectPoint(RV(p), false);
				if (!q) continue;
				const d = v3(p.x - q.point.x, 0, p.z - q.point.z),
					h = d.length(),
					dep = Math.abs(p.y - q.point.y) < r * H ? r * H - Math.hypot(h, p.y - q.point.y) : 0;
				if (dep > worst && h > 1e-5) {
					worst = dep;
					push.copy(d).multiplyScalar(dep / h);
				}
			}
		}
		if (worst <= 0.001) break;
		off.add(push);
	}
	if (off.lengthSq() > 1e-8) for (const x of Object.values(tg)) x.p.add(off);
}
// every part is steered by velocity onto the animated pose (reached at the next record if nothing is in the way): no forces, so no
// instability; contacts and joints are solved after, so a blocked limb stops at the surface. The pelvis is the animation itself (kinematic).
// The joints hold exactly what the animation holds at this moment (a fixed hinge or shoulder would bend the pose with nothing touching it).
export function puppetStep(R, tg, i) {
	const S = R.B,
		pv = S.prev || tg,
		left = (PREC - i) / PHZ,
		x = (i + 1) / PREC;
	for (const q of S.list) {
		const b = q.body,
			t1 = tg[q.name];
		if (q.name === 'pelvis') {
			const t0 = pv[q.name];
			b.setNextKinematicTranslation(RV(t0.p.clone().lerp(t1.p, x)));
			b.setNextKinematicRotation(RQ(t0.q.clone().slerp(t1.q, x)));
			continue;
		}
		const pt = tg[q.pp.name];
		q.j.setAnchor1(RV(t1.p.clone().sub(pt.p).applyQuaternion(pt.q.clone().invert())));
		const v = t1.p.clone().add(PV(b.localCom()).applyQuaternion(t1.q)).sub(PV(b.worldCom())).divideScalar(left); // Rapier's linear velocity is that of the centre of mass, not of the bone
		if (v.length() > 8) v.setLength(8);
		const e = qErr(t1.q, PQ(b.rotation())).divideScalar(left);
		if (e.length() > 40) e.setLength(40);
		b.setLinvel(RV(v), true);
		b.setAngvel(RV(e), true);
	}
}
// the recorded corrections around time x (records), weighted by a Gaussian (40 ms), on top of the animated pose of exactly this moment
export const LOOK = 14;
export function puppetApply(R, B, i0, t, sh, x) {
	const S = R.B,
		m = R.a.mixer,
		c = Math.floor(x),
		w = [];
	let W = 0;
	for (let k = c - LOOK; k <= c + LOOK; k++) {
		const g = Math.exp(-((k - x) ** 2) / (2 * 4.8 ** 2));
		W += g;
		w.push([B.rec[Math.min(B.rec.length - 1, Math.max(0, k))], g]);
	}
	R.a.g.updateMatrixWorld(true);
	const anim = S.list.map(q => wq(q.b)),
		footY = { L: wp(S.parts.footL.b).y, R: wp(S.parts.footR.b).y };
	let moved = false;
	S.list.forEach((q, j) => {
		const o = (i0 + j) * 7,
			b = q.b,
			sum = at => {
				const r = v3(0, 0, 0);
				for (const [rec, g] of w) ((r.x += rec[o + at] * g), (r.y += rec[o + at + 1] * g), (r.z += rec[o + at + 2] * g));
				return r.divideScalar(W);
			};
		if (q.name === 'pelvis') {
			const d = sum(0);
			if (d.length() > 0.0005) {
				moved = true;
				for (const k of [b, R.a.o.getObjectByName('FootL'), R.a.o.getObjectByName('FootR')]) {
					touch(m, k);
					k.position.copy(k.parent.worldToLocal(wp(k).add(d)));
					k.updateMatrixWorld(true);
				}
			}
			return;
		}
		const r = sum(3),
			ang = r.length();
		if (ang < 0.001 && !moved) return;
		moved = true;
		touch(m, b);
		setWorldQ(b, new THREE.Quaternion().setFromAxisAngle(ang > 1e-6 ? r.divideScalar(ang) : r.set(0, 1, 0), ang).multiply(anim[j]));
		if (q.tipL) {
			b.position.copy(b.parent.worldToLocal(q.pp.b.localToWorld(q.tipL.clone())));
			b.updateMatrixWorld(true);
		}
	});
	// a leg pressed against something may not push its foot into the floor
	if (moved)
		for (const f of ['L', 'R']) {
			const q = S.parts['foot' + f],
				y = footY[f],
				now = wp(q.b);
			if (now.y < y - 0.01) ik2(m, S.parts['thigh' + f].b, S.parts['shin' + f].b, q.b, now.setY(y), R.B.fwd, true);
		}
	if (moved && m.props) props(m, t, sh.lt || 0); // held things follow the corrected hands
}
