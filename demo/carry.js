// Carry: test yard for carry() (really holding things). Not a video; composition "Lab".
import * as THREE from 'three';
import { DAY, G, M, STORY_SETS, carry, ph, pose, ptex, rim, std, walkPath } from '../src/index.js';

function setCarry() {
	const s = new THREE.Scene();
	DAY(s, '#d8b08a', [-14, 16, -6], '#ffb070', 3.2);
	rim(s, [14, 6, -12], '#8aa8ff', 0.6);
	const g = new THREE.PlaneGeometry(60, 60);
	g.rotateX(-Math.PI / 2);
	M(g, std({ ...ptex('rocky_trail', [20, 20]), color: '#b89a78' }), null, s, { cast: false });
	// hanging by the hand: standing and walking
	carry(pose(s, 'worker', 'Idle_Loop', [-6, 0, 0], 0), ph(s, 'wooden_lantern_01', [0, 0, 0], 0, 0.8), 'lantern', { clear: 0.12 });
	const w = pose(s, 'farmer', 'Walk', [-4, 0, -9], 0);
	walkPath(w, [[-4, 0, -9], [4, 0, -9]], { v: 1.1, at: 0 }); // prettier-ignore
	carry(w, ph(s, 'wooden_bucket_01', [0, 0, 0], 0, 0.8), 'bucket', { clear: 0.12 });
	// off a table and back
	const table = (x, h) => {
		const wood = std({ color: '#7a5a3c' });
		M(new THREE.BoxGeometry(0.8, 0.04, 0.5), wood, [x, h - 0.02, 0.5], s);
		for (const i of [-0.37, 0.37])
			for (const z of [0.28, 0.72]) M(new THREE.BoxGeometry(0.04, h - 0.04, 0.04), wood, [x + i, (h - 0.04) / 2, z], s);
	};
	table(3, 0.86);
	carry(pose(s, 'woman', 'Idle_Loop', [3, 0, 0], 0), ph(s, 'plastic_bottle_gallon', [2.82, 0.86, 0.4], 90, 0.8), 'bottle', {
		grab: 1,
		drop: 3.6,
		at: [-0.08, -0.3, 0.32]
	});
	table(6, 0.8);
	carry(pose(s, 'farmer', 'Idle_Loop', [6, 0, 0], 0), ph(s, 'wooden_crate_02', [6, 0.805, 0.42], 0, 0.45), 'crate', {
		grab: 1,
		drop: 3.6,
		at: [0, -0.4, 0.36]
	});
	// long things, one hand and two
	carry(pose(s, 'worker', 'Idle_Loop', [9, 0, 0], 0), ph(s, 'sledgehammer_01', [0, 0, 0], 0, 1), 'hammer', {
		at: [-0.22, -0.05, 0.2],
		turn: [20, 0, 0]
	});
	carry(pose(s, 'farmer', 'Idle_Loop', [12, 0, 0], 0), ph(s, 'sledgehammer_01', [0, 0, 0], 0, 1), 'hammer2', {
		at: [-0.16, -0.12, 0.36],
		turn: [0, 0, 55]
	});
	const cam = (x, o = {}) => ({ t: [x, 1.05, 0.15], hh: 1.15, elev: 6, yaw: 35, lens: 50, dof: 0.2, ...o });
	return {
		scene: s,
		anim: [],
		marks: {},
		cams: {
			lantern: cam(-6),
			bucket: cam(-2, { t: [-2.2, 0.85, -9], hh: 2 }),
			bottle: cam(3),
			bottleClose: cam(3, { t: [2.95, 1.05, 0.35], hh: 0.45, yaw: 70 }),
			crate: cam(6),
			hammer: cam(9),
			hammer2: cam(12)
		},
		post: { exposure: 1.05, ao: 1.1, bloom: [0.4, 0.5, 0.9], grade: G({ tint: [1.06, 0.98, 0.9], sat: 1, contrast: 1.08, vignette: 0.45 }) }
	};
}
Object.assign(STORY_SETS, { carry: setCarry });
