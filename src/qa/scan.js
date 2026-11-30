import * as THREE from 'three';
import { poseAll } from '../actors/pose_all.js';
import { SETS } from '../core/state.js';
import { H, W, v3 } from '../core/util.js';
import { aim, view } from '../render/camera.js';

// One pass over a shot without rendering (pose every frame + aim the camera). Returns
//  steps: footfalls for the sound track [{ f, vol }], a visible foot coming down to its lowest height; louder closer to the camera
//  mb:    motion-blur samples per frame: 1 when nothing on screen moves, up to 6 for fast motion
//         (blur length = half the frame's largest screen motion, 180° shutter; one sample per ~2 px of blur)
//  qa:    flags for tools/qa.sh [{ f, what, x, y }] (x, y = screen position 0-1), at most one per actor and kind: feet floating / sinking,
//         actors through each other, a head inside a prop or wall, one-frame pose pops. Heuristics: check the flagged frame by eye.
const ANKLE = 0.02,
	QB = ['Hips', 'Chest', 'Head', 'WristL', 'WristR', 'FootL', 'FootR'];
const LIMBS = [
	['UpperArmL', 'LowerArmL', 'left arm'],
	['LowerArmL', 'WristL', 'left forearm'],
	['UpperArmR', 'LowerArmR', 'right arm'],
	['LowerArmR', 'WristR', 'right forearm'],
	['UpperLegL', 'LowerLegL', 'left thigh'],
	['LowerLegL', 'FootL', 'left shin'],
	['UpperLegR', 'LowerLegR', 'right thigh'],
	['LowerLegR', 'FootR', 'right shin'],
	['Hips', 'Chest', 'body'],
	['Neck', 'Head', 'head']
];
// a point is really inside a mesh when a ray from it first leaves through a back face (double-sided for the test)
const RAYD = v3(0.31, 0.9, 0.22).normalize(),
	rin = new THREE.Raycaster(),
	_n = v3(0, 0, 0);
const inside = (m, p) => {
	const sd = m.material.side;
	m.material.side = THREE.DoubleSide;
	rin.set(p, RAYD);
	rin.far = 3;
	const h = rin.intersectObject(m, false)[0];
	m.material.side = sd;
	return !!h && h.face && _n.copy(h.face.normal).transformDirection(m.matrixWorld).dot(RAYD) > 0 && h.distance > 0.025;
};
export function scan(sh, fps, from) {
	const set = SETS[sh.set],
		N = sh.dur,
		mix = set.scene.userData.mix || [],
		roots = mix.map(m => m.getRoot());
	const shown = o => {
		let v = o.visible;
		o.traverseAncestors(q => {
			v &&= q.visible;
		});
		return v;
	};
	const owned = new Set();
	roots.forEach(r => r.traverse(o => owned.add(o)));
	const meshes = [];
	set.scene.traverse(o => {
		if (
			o.isMesh &&
			!o.isSkinnedMesh &&
			!owned.has(o) &&
			!o.userData.splat &&
			(o.material.isShadowMaterial || !(o.material.transparent || o.material.isMeshBasicMaterial))
		)
			meshes.push(o);
	});
	const limbs = roots.map(r => LIMBS.map(([x, y, part]) => [r.getObjectByName(x), r.getObjectByName(y), part])),
		LP = roots.map(() => []);
	const cams = [],
		bones = roots.map(r => QB.map(n => r.getObjectByName(n))),
		BP = roots.map(() => QB.map(() => [])),
		MP = meshes.map(() => []),
		MV = [];
	for (let f = 0; f < N; f++) {
		const s = { ...sh, lt: f / fps, lp: f / N },
			t = 1 + (from + f) / fps,
			v = view(s);
		poseAll(set, t, s);
		set.scene.updateMatrixWorld(true);
		aim(v, t);
		cams.push(v.cam);
		roots.forEach((r, a) => {
			const on = shown(r);
			bones[a].forEach((b, k) => (BP[a][k][f] = on && b ? b.getWorldPosition(v3(0, 0, 0)) : null));
			if (on && f % 3 === 0)
				LP[a][f] = limbs[a].flatMap(([x, y, part]) =>
					x && y ? [0.25, 0.5, 0.75].map(u => ({ p: x.getWorldPosition(v3(0, 0, 0)).lerp(y.getWorldPosition(v3(0, 0, 0)), u), part })) : []
				);
		});
		const vis = meshes.map(shown);
		MV.push(vis);
		meshes.forEach((m, k) => (MP[k][f] = vis[k] ? v3(0, 0, 0).setFromMatrixPosition(m.matrixWorld) : null));
		if (f === 0)
			var box = meshes.map(m => {
				m.geometry.boundingBox || m.geometry.computeBoundingBox();
				return new THREE.Box3().copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld);
			});
	}
	set.lastT = null;
	const scr = (p, f) => {
		const q = p.clone().project(cams[f]);
		return q.z < 1 && Math.abs(q.x) < 1.1 && Math.abs(q.y) < 1.1 ? q : null;
	};
	const on = (p, f) => {
		const q = scr(p, f);
		return q && Math.abs(q.x) < 0.95 && Math.abs(q.y) < 0.95;
	}; // flags only well inside the frame
	const xy = (p, f) => {
		const q = p.clone().project(cams[f]);
		return { x: +((q.x + 1) / 2).toFixed(2), y: +((1 - q.y) / 2).toFixed(2) };
	};
	// motion blur: largest on-screen motion between frames (bones + every prop/building point, so camera moves count too)
	const tracks = [...BP.flat(), ...MP],
		d = [0];
	for (let f = 1; f < N; f++) {
		let m = 0;
		for (const P of tracks) {
			const p = P[f],
				q = P[f - 1];
			if (!p || !q) continue;
			const a = scr(p, f),
				b = scr(q, f - 1);
			if (a && b) m = Math.max(m, Math.hypot((a.x - b.x) * W, (a.y - b.y) * H) / 2);
		}
		d.push(m);
	}
	d[0] = d[1] ?? 0;
	const n1 = d.map(x => (x * 0.5 < 1.5 ? 1 : Math.min(6, Math.ceil((x * 0.5) / 2) + 1)));
	const mb = n1.map((_, f) => Math.max(...n1.slice(Math.max(0, f - 2), f + 3))); // widen so the count never pops in mid-move
	// footfalls (sound) and feet vs the ground under them (QA)
	const steps = [],
		qa = [],
		ray = new THREE.Raycaster(),
		down = v3(0, -1, 0);
	const ground = (p, f) => {
		ray.set(v3(p.x, p.y + 0.25, p.z), down);
		ray.far = 4;
		const h = ray.intersectObjects(
			meshes.filter((_, k) => MV[f][k]),
			false
		)[0];
		return h ? h.point.y : null;
	};
	BP.forEach((A, a) => {
		[5, 6].forEach(k => {
			const P = A[k],
				ys = P.filter(Boolean).map(p => p.y);
			if (!ys.length) return;
			const g = Math.min(...ys);
			let lifted = false;
			for (let f = 1; f < N; f++) {
				const p = P[f],
					q = P[f - 1];
				if (!p || !q) {
					lifted = false;
					continue;
				}
				if (p.y > g + 0.04) lifted = true;
				if (lifted && p.y <= g + 0.015 && q.y > g + 0.015) {
					lifted = false;
					const cp = v3(0, 0, 0).setFromMatrixPosition(cams[f].matrixWorld);
					steps.push({ f, vol: Math.min(1, 4 / p.distanceTo(cp)) });
				}
			}
		});
		// lowest foot every 6 frames (one flag per actor per shot): never within 6 cm of the ground = floating; deepest > 6 cm below = sinking
		let lo = Infinity,
			at = null,
			deep = 0,
			dat = null;
		for (let f = 0; f < N; f += 6) {
			const fs = [A[5][f], A[6][f]].filter(Boolean);
			if (!fs.length || !on(fs[0], f)) continue;
			const p = fs.reduce((x, y) => (x.y < y.y ? x : y)),
				g = ground(p, f);
			if (g === null) continue;
			const gap = p.y - g - ANKLE;
			if (gap < lo) {
				lo = gap;
				at = [f, p];
			}
			if (gap < deep) {
				deep = gap;
				dat = [f, p];
			}
		}
		if (deep < -0.06) qa.push({ f: dat[0], what: `feet ${Math.round(-deep * 100)} cm under the ground`, ...xy(dat[1], dat[0]) });
		else if (at && lo > 0.06)
			qa.push({ f: at[0], what: `feet ${Math.round(lo * 100)} cm above the ground (whole shot)`, ...xy(at[1], at[0]) });
		// one-frame pops (hips, chest, head; hands and feet kick and swing too fast to judge): a jump > 6 cm out of near-stillness (the frame before moved < 1/3
		// of it), so fast but smooth moves (kicks, runs) don't count; first one per actor
		const dl = (P, f) => (P[f] && P[f - 1] ? P[f].distanceTo(P[f - 1]) : null);
		for (const k of [0, 1, 2]) {
			const P = A[k],
				f = P.findIndex((p, f) => {
					const d = f > 1 && dl(P, f),
						d0 = d && dl(P, f - 1);
					return d > 0.06 && d0 !== null && d0 < d / 3 && on(p, f);
				});
			if (f > 0) {
				qa.push({ f, what: `${QB[k]} pops in one frame`, ...xy(P[f], f) });
				break;
			}
		}
		// head inside a prop / wall (props that move are skipped: carried; rooms and floors are skipped: people stand in them)
		let hit = -99;
		for (let f = 0; f < N; f += 3) {
			const h = A[2][f];
			if (!h || f - hit < 30) continue;
			const k = box.findIndex((b, k) => {
				if (!MV[f][k] || !MP[k][0] || !MP[k][N - 1] || MP[k][0].distanceTo(MP[k][N - 1]) > 0.01) return false;
				const z = b.getSize(v3(0, 0, 0));
				return !(z.x > 2.5 && z.z > 2.5) && z.y > 0.05 && b.clone().expandByScalar(-0.05).containsPoint(h) && inside(meshes[k], h);
			}); // box first (cheap), then the real mesh: merged batches have huge boxes
			if (k >= 0 && on(h, f)) {
				hit = f;
				qa.push({ f, what: `head inside ${meshes[k].name || meshes[k].parent?.name || 'a prop'}`, ...xy(h, f) });
			}
		}
	});
	// two actors through each other: chests closer than 28 cm
	for (let a = 0; a < BP.length; a++)
		for (let b = a + 1; b < BP.length; b++)
			for (let f = 0; f < N; f += 2) {
				const p = BP[a][1][f],
					q = BP[b][1][f];
				if (!p || !q) continue;
				if (Math.hypot(p.x - q.x, p.z - q.z) < 0.22 && Math.abs(p.y - q.y) < 0.5 && on(p, f)) {
					qa.push({ f, what: 'two people inside each other', ...xy(p, f) });
					break;
				}
			}
	// arms / legs / body inside a static prop (its own mesh, not just its box): first hit per actor; rooms and floors are skipped
	const solid = box.map((b, k) => {
		if (!MP[k][0] || !MP[k][N - 1] || MP[k][0].distanceTo(MP[k][N - 1]) > 0.01) return false;
		const z = b.getSize(v3(0, 0, 0));
		return !(z.x > 2.5 && z.z > 2.5) && z.y > 0.05;
	});
	const SOL = solid.flatMap((x, k) => (x ? [k] : []));
	LP.forEach((F, a) => {
		const near = {};
		outer: for (let f = 0; f < N; f += 3) {
			const c = BP[a][0][f];
			if (!c) continue;
			const cand = (near[f] = SOL.filter(k => MV[f][k] && box[k].distanceToPoint(c) < 1.3));
			if (!cand.length) continue; // props within reach only
			for (const { p, part } of F[f] || []) {
				if (!on(p, f)) continue;
				const k = cand.find(k => box[k].containsPoint(p) && inside(meshes[k], p)) ?? -1;
				if (k >= 0) {
					qa.push({ f, what: `${part} inside ${meshes[k].name || meshes[k].parent?.name || 'a prop'}`, ...xy(p, f) });
					break outer;
				}
			}
		}
	});
	// one person's limb inside another's body (within 7 cm of the spine / 6 cm of the head centre)
	const segD = (p, a, b) => {
		const ab = b.clone().sub(a),
			u = Math.max(0, Math.min(1, p.clone().sub(a).dot(ab) / ab.lengthSq()));
		return p.distanceTo(a.clone().addScaledVector(ab, u));
	};
	for (let a = 0; a < LP.length; a++)
		for (let b = 0; b < LP.length; b++) {
			if (a === b) continue;
			for (let f = 0; f < N; f += 3) {
				const h = BP[b][0][f],
					c = BP[b][1][f],
					hd = BP[b][2][f];
				if (!h || !c || !BP[a][0][f] || BP[a][0][f].distanceTo(h) > 1.6) continue;
				const x = (LP[a][f] || []).find(
					({ p, part }) => part !== 'body' && part !== 'head' && (segD(p, h, c) < 0.07 || (hd && p.distanceTo(hd) < 0.06))
				);
				if (x && on(x.p, f)) {
					qa.push({ f, what: `${x.part} inside another person`, ...xy(x.p, f) });
					break;
				}
			}
		}
	return { steps: steps.sort((a, b) => a.f - b.f), mb, qa: qa.sort((a, b) => a.f - b.f) };
}
