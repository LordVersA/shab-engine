import * as THREE from 'three';
import { poseAll } from '../actors/pose_all.js';
import { SETS } from '../core/state.js';
import { v3 } from '../core/util.js';
import { aim, view } from '../render/camera.js';
import { contactCheck } from './contact.js';
import { gripCheck } from './grip.js';
import { peopleCheck } from './people.js';
import { flushCheck, propCheck, viewCheck } from './props.js';
import { boxOf, meshMotion, nameOf, px, shown, under } from './space.js';

// One pass over a shot without rendering (pose every frame + aim the camera). Returns
//  steps: footfalls for the sound track [{ f, vol }], a visible foot landing on its local ground; louder closer to the camera
//  mb:    motion-blur samples per frame: 1 when nothing on screen moves, up to 6 for fast motion
//         (blur length = half the frame's largest screen motion, 180° shutter; one sample per ~2 px of blur)
//  qa:    only with check = true (tools/qa.sh): flags [{ f, what, x, y }], x, y = screen position 0-1. People: people.js; props and camera: props.js.
//         Only what the viewer can see counts. What it must and must not report: demo/qa_cases.js (npm run test:qa).
const QB = ['Hips', 'Chest', 'Head', 'WristL', 'WristR', 'FootL', 'FootR'];
export function scan(sh, fps, from, check = false) {
	const set = SETS[sh.set],
		N = sh.dur,
		mix = set.scene.userData.mix || [],
		roots = mix.map(m => m.getRoot());
	const owned = new Set();
	roots.forEach(r => r.traverse(o => owned.add(o)));
	const meshes = [];
	set.scene.traverse(o => {
		const m = [].concat(o.material)[0];
		if (
			o.isMesh &&
			!o.isSkinnedMesh &&
			!owned.has(o) &&
			!o.userData.splat &&
			(m.isShadowMaterial || !(m.transparent || m.isMeshBasicMaterial))
		)
			meshes.push(o);
	});
	const pose = f => {
		const s = { ...sh, fps, lt: f / fps, lp: f / N },
			t = 1 + (from + f) / fps,
			v = view(s);
		poseAll(set, t, s);
		set.scene.updateMatrixWorld(true);
		aim(v, t);
		return v;
	};
	const cams = [],
		bones = roots.map(r => QB.map(n => r.getObjectByName(n))),
		BP = roots.map(() => QB.map(() => [])),
		turn = roots.map(() => []),
		clearance = roots.map(() => [[], []]),
		needFloor = bones.some((b, a) => !mix[a].feet && (b[5] || b[6])),
		prev = [],
		d = Array(N).fill(0),
		start = [],
		moving = new Set();
	for (let f = 0; f < N; f++) {
		const v = pose(f);
		cams.push(v.cam);
		const surfaces = [];
		meshes.forEach((m, k) => {
			if (check && !moving.has(m)) {
				start[k] ||= m.matrixWorld.clone();
				if (m.matrixWorld.elements.some((x, i) => Math.abs(x - start[k].elements[i]) > 0.01)) moving.add(m);
			}
			if (!shown(m)) {
				prev[k] = null;
				return;
			}
			const last = prev[k];
			if (last) d[f] = Math.max(d[f], meshMotion(m, last, v.cam, cams[f - 1]));
			if (needFloor) {
				if (!last || !last.equals(m.matrixWorld)) m.userData.qaBox = boxOf(m);
				surfaces.push(m);
			}
			prev[k] = (last || new THREE.Matrix4()).copy(m.matrixWorld);
		});
		roots.forEach((r, a) => {
			const on = shown(r);
			bones[a].forEach((b, k) => (BP[a][k][f] = on && b ? b.getWorldPosition(v3(0, 0, 0)) : null));
			turn[a][f] = on && bones[a][0] ? bones[a][0].getWorldQuaternion(new THREE.Quaternion()) : null;
			for (const [i, heights] of clearance[a].entries()) {
				const p = BP[a][5 + i][f];
				if (!p) continue;
				const floor = mix[a].feet ? mix[a].feet.h(p.x, p.z) : under(p, surfaces, 0.015)?.point.y;
				heights[f] = p.y - (floor ?? 0);
			}
		});
	}
	const qa = check ? inspect({ N, fps, pose, mix, roots, meshes, moving, BP, turn, cams }) : [];
	set.lastT = null;
	// motion blur: largest on-screen motion between frames (bones + every prop/building point, so camera moves count too)
	const tracks = BP.flat();
	for (let f = 1; f < N; f++) {
		for (const P of tracks) if (P[f] && P[f - 1]) d[f] = Math.max(d[f], px(P[f], P[f - 1], cams[f], cams[f - 1]));
	}
	d[0] = d[1] ?? 0;
	const n1 = d.map(x => (x * 0.5 < 1.5 ? 1 : Math.min(6, Math.ceil((x * 0.5) / 2) + 1)));
	const mb = n1.map((_, f) => Math.max(...n1.slice(Math.max(0, f - 2), f + 3))); // widen so the count never pops in mid-move
	// footfalls
	const steps = [];
	for (const [a, feet] of clearance.entries())
		for (const [i, heights] of feet.entries()) {
			const ys = heights.filter(Number.isFinite);
			if (!ys.length) continue;
			const g = Math.min(...ys);
			let lifted = false;
			for (let f = 1; f < N; f++) {
				const p = heights[f],
					q = heights[f - 1];
				if (p == null || q == null) {
					lifted = false;
					continue;
				}
				if (q > g + 0.04) lifted = true;
				if (lifted && p <= g + 0.015 && q > g + 0.015) {
					lifted = false;
					steps.push({ f, vol: Math.min(1, 4 / BP[a][5 + i][f].distanceTo(v3(0, 0, 0).setFromMatrixPosition(cams[f].matrixWorld))) });
				}
			}
		}
	return { steps: steps.sort((a, b) => a.f - b.f), mb, qa };
}

// second pass, now that it is known what moves
function inspect({ N, fps, pose, mix, roots, meshes, moving, BP, turn, cams }) {
	const people = peopleCheck(
			roots,
			mix.map(m => m.kind),
			N
		),
		qa = [],
		grips = gripCheck(mix),
		touch = contactCheck(mix),
		seenMeshes = new Set(),
		flush = new Set();
	let view1 = null;
	for (let f = 0; f < N; f += 3) {
		const { cam, dist } = pose(f),
			vis = meshes.filter(shown);
		for (const m of vis)
			if (moving.has(m) || !seenMeshes.has(m)) {
				seenMeshes.add(m);
				m.userData.qaBox = boxOf(m);
				m.userData.qaName = nameOf(m);
			}
		people.A.forEach(a => (a.on = shown(a.r)));
		grips.sample({ f, lt: f / fps, cam });
		touch.sample({ f, lt: f / fps, cam });
		people.sample({ f, cam, meshes: vis, moving });
		if (f % 15 === 0) view1 ||= viewCheck({ f, cam, dist, meshes: vis });
		if (f % 15 === 0) qa.push(...flushCheck({ f, cam, meshes: vis, seen: flush }));
		if (f === 0) {
			const pts = [];
			roots.forEach(r => shown(r) && r.traverse(o => o.isBone && pts.push(o.getWorldPosition(v3(0, 0, 0)))));
			qa.push(...propCheck({ meshes: vis, still: vis.filter(m => !moving.has(m)), cam, bones: pts }));
		}
	}
	qa.push(...grips.finish(), ...touch.finish());
	if (touch.report().length) console.log('CONTACT ' + touch.report().join(' | '));
	if (grips.all.some(c => c.first))
		console.log(
			'GRIP ' +
				grips.all
					.map(c => c.first && `${c.C.name} ${c.s} gap ${(c.gap * 1000).toFixed(1)} slip ${(c.slip * 1000).toFixed(2)} mm`)
					.filter(Boolean)
					.join(' | ')
		);
	qa.push(...people.finish({ BP, turn, cams, moving }));
	if (view1) qa.push(view1);
	return qa.sort((a, b) => a.f - b.f);
}
