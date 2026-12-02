import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { AS, fit } from '../assets/library.js';
import { sat, smooth } from '../core/math.js';
import { v3 } from '../core/util.js';
import { clipOf } from './cast.js';
import { inertialEnd } from './drive.js';
import { sceneOf } from './moments.js';

// stride(a, v, clip): set the clip speed so the feet match a ground speed of v m/s (no foot sliding)
export const GAIT = {};
export function gait(kind, clip) {
	const key = kind + clip;
	if (GAIT[key]) return GAIT[key];
	const o = cloneSkinned(AS[kind].scene);
	o.scale.setScalar(1.75 * fit(kind));
	const mx = new THREE.AnimationMixer(o),
		c = clipOf(kind, clip);
	mx.clipAction(c).play();
	const foot = o.getObjectByName('FootL'),
		N = 60,
		P = [];
	for (let i = 0; i <= N; i++) {
		mx.setTime((c.duration * i) / N);
		o.updateMatrixWorld(true);
		P.push(foot.getWorldPosition(v3(0, 0, 0)));
	}
	const ymin = Math.min(...P.map(p => p.y));
	let v = 0,
		n = 0; // foot speed while planted (lowest 1.5 cm) = ground speed
	for (let i = 1; i <= N; i++)
		if (P[i].y < ymin + 0.015 && P[i - 1].y < ymin + 0.015) {
			v += Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z) / (c.duration / N);
			n++;
		}
	return (GAIT[key] = n ? v / n : 1);
}
export const stride = (a, v, clip = 'Walk') => {
	a.mixer.speed = v / gait(a.kind, clip);
	return a;
};
// walkPath(a, [[x,y,z], ...], { v, at, clip, idle, acc, face }): walk a smooth curve through the points, starting `at` s into the shot.
// Speeds up / slows down over `acc` s, turns along the curve, blends walk -> idle when stopped; the walk clip advances with the
// distance covered (clip time = distance / its foot speed), so feet never slide. face: yaw (rad) or [x,z] to turn to after arriving.
export function walkPath(a, pts, { v = 1.3, at = 0, clip = 'Walk', idle = 'Idle_Loop', acc = 0.6, face, avoid = true } = {}) {
	if (!Number.isFinite(v) || v <= 0) throw new Error('walkPath needs a finite positive speed');
	if (!Number.isFinite(acc) || acc < 0) throw new Error('walkPath acceleration time must be finite and nonnegative');
	if (pts.length < 2) throw new Error('walkPath needs at least two points');
	const mx = a.mixer,
		after = mx.frames && { p: a.g.position.clone(), q: a.g.quaternion.clone() };
	if (after) {
		inertialEnd(mx, at);
		a.g.updateMatrixWorld(true);
		const b = a.o.getObjectByName('Body').getWorldPosition(v3(0, 0, 0));
		pts = [[b.x, pts[0][1], b.z], ...pts.slice(1)];
	} // after generated clips the path starts where they left the person
	const cur = new THREE.CatmullRomCurve3(pts.map(p => v3(...p))),
		L = cur.getLength();
	if (!Number.isFinite(L) || L <= 0) throw new Error('walkPath needs a finite positive length');
	const T = L / v + acc,
		S = [0],
		hz = Math.max(120, 2 / T), // even a sub-frame walk needs one sample between its endpoints
		samples = acc ? Math.ceil(T * hz) : 0;
	if (!Number.isFinite(T) || !Number.isSafeInteger(samples)) throw new Error('walkPath duration is out of range');
	for (let i = 1; i <= samples; i++) {
		const u = i / hz;
		S[i] = S[i - 1] + (smooth(u / acc) * smooth((T - u) / acc)) / hz;
	}
	const m = a.mixer,
		w = m.clipAction(clipOf(a.kind, clip)),
		id = m.clipAction(clipOf(a.kind, idle));
	if (!after) m.stopAllAction();
	w.play();
	id.play();
	m.path = { cur, L, T, S, hz, k: acc ? L / S.at(-1) : v, at, acc, w, id, gv: gait(a.kind, clip), face, g: a.g, avoid, after };
	return a;
}
// where the path puts the walker at lt (no avoidance): distance along, point, tangent, walk weight
export function pathAt(P, lt) {
	const u = Math.max(0, Math.min(P.T, lt - P.at)),
		s = P.acc ? P.S[Math.min(P.S.length - 1, Math.round(u * P.hz))] * P.k : u * P.k,
		x = sat(s / P.L),
		run = P.acc ? smooth(u / P.acc) * smooth((P.T - u) / P.acc) : Number(lt >= P.at && u < P.T);
	return { u, s, p: P.cur.getPointAt(x), d: P.cur.getTangentAt(x), run };
}
// avoidance, solved once per scene over the whole time line (pure function of time): walkers keep 60 cm apart, step around people
// standing still and around props in the way. The offsets are smoothed over ~.5 s so a path bends early instead of jumping.
export const AV_HZ = 30,
	AV_R = 0.6;
export function walkAvoid(scene) {
	const mix = scene.userData.mix || [],
		W = mix.filter(m => m.path && m.path.avoid),
		own = new Set();
	mix.forEach(m => {
		m.getRoot().traverse(o => own.add(o));
		(m.props || []).forEach(P => P.obj.traverse(o => own.add(o)));
	}); // carried things are not obstacles
	W.forEach(m => (m.path.off = []));
	if (!W.length) return;
	const still = mix
		.filter(m => !m.path)
		.map(m => {
			const g = m.getRoot().parent || m.getRoot();
			return g.getWorldPosition(v3(0, 0, 0));
		});
	const boxes = [];
	scene.updateMatrixWorld(true);
	scene.traverse(o => {
		if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || own.has(o) || o.material.transparent || o.material.isMeshBasicMaterial) return;
		o.geometry.boundingBox || o.geometry.computeBoundingBox();
		const b = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld),
			z = b.getSize(v3(0, 0, 0));
		if ((z.x > 2.5 && z.z > 2.5) || b.max.y < 0.25 || b.min.y > 1.5) return;
		boxes.push(b.expandByVector(v3(0.25, 0, 0.25)));
	}); // floors / rooms / overhead: no
	const N = Math.ceil(Math.max(...W.map(m => m.path.at + m.path.T + 1)) * AV_HZ) + 1,
		base = W.map(m => Array.from({ length: N }, (_, i) => pathAt(m.path, i / AV_HZ).p));
	const off = W.map(() => Array.from({ length: N }, () => v3(0, 0, 0)));
	const B = boxes.filter(b => !base.some(P => b.containsPoint(P[0].clone().setY((b.min.y + b.max.y) / 2)))),
		/* a walker starting inside a box: not an obstacle */ smoothOff = () =>
			off.forEach(O => {
				for (let pass = 0; pass < 2; pass++) {
					const c = O.map(v => v.clone());
					for (let i = 0; i < N; i++) {
						const a = Math.max(0, i - 7),
							e = Math.min(N - 1, i + 7);
						O[i].set(0, 0, 0);
						for (let j = a; j <= e; j++) O[i].add(c[j]);
						O[i].divideScalar(e - a + 1);
					}
				}
			});
	for (let it = 0; it < 8; it++) {
		for (let i = 0; i < N; i++) {
			const q = W.map((_, k) => base[k][i].clone().add(off[k][i]).setY(0));
			for (let k = 0; k < W.length; k++) {
				for (let j = k + 1; j < W.length; j++) {
					const d = q[k].clone().sub(q[j]),
						l = d.length();
					if (l >= AV_R) continue;
					if (l < 1e-4) d.set(1, 0, 0);
					else d.divideScalar(l);
					const push = (AV_R - l) * 0.5;
					off[k][i].addScaledVector(d, push);
					off[j][i].addScaledVector(d, -push);
				}
				for (const p of still) {
					const d = q[k].clone().sub(p.clone().setY(0)),
						l = d.length();
					if (l < AV_R && l > 1e-4) off[k][i].addScaledVector(d.divideScalar(l), AV_R - l);
				}
				for (const b of B) {
					const p = q[k];
					if (p.x < b.min.x || p.x > b.max.x || p.z < b.min.z || p.z > b.max.z) continue; // out the nearest side
					const e = [
						[b.min.x - p.x, 0],
						[b.max.x - p.x, 0],
						[0, b.min.z - p.z],
						[0, b.max.z - p.z]
					].sort((x, y) => Math.hypot(...x) - Math.hypot(...y))[0];
					off[k][i].x += e[0];
					off[k][i].z += e[1];
				}
			}
		}
		smoothOff();
	}
	W.forEach((m, k) => (m.path.off = off[k]));
}
export const offAt = (P, lt) => {
	const O = P.off;
	if (!O || !O.length) return v3(0, 0, 0);
	const x = Math.max(0, Math.min(O.length - 1.001, lt * AV_HZ)),
		i = Math.floor(x);
	return O[i].clone().lerp(O[i + 1], x - i);
};
export function pathPose(m, t, lt) {
	const P = m.path;
	if (P.avoid && !P.off) walkAvoid(sceneOf(P.g));
	const A = pathAt(P, lt),
		u = A.u,
		s = A.s,
		run = A.run,
		p = A.p.clone().add(offAt(P, lt)),
		d = A.d.clone();
	if (P.off?.length) {
		const dv = offAt(P, lt + 0.05)
				.sub(offAt(P, lt - 0.05))
				.divideScalar(0.1),
			sp = Math.max(0.05, (A.run * P.L) / P.T);
		d.multiplyScalar(sp).addScaledVector(dv, run).normalize();
	} // face along the bent path
	let yaw = Math.atan2(d.x, d.z);
	if (P.face != null && lt - P.at > P.T - P.acc) {
		// arrived: turn in place toward `face`
		const f = typeof P.face === 'number' ? P.face : Math.atan2(P.face[0] - p.x, P.face[1] - p.z);
		let dy = f - yaw;
		dy = Math.atan2(Math.sin(dy), Math.cos(dy));
		yaw += dy * smooth((lt - P.at - (P.T - P.acc)) / 0.8);
	}
	P.g.position.copy(p);
	P.g.rotation.set(0, yaw, 0);
	P.w.enabled = P.id.enabled = true;
	P.w.weight = run;
	P.id.weight = 1 - run;
	P.w.time = (s / P.gv) % P.w.getClip().duration;
	P.id.time = (t + m.t0) % P.id.getClip().duration;
	m.update(0);
}
