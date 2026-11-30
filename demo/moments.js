// Moments: test yard for the IK layer in src/actors (fingers, footIK, reach / handshake / onShoulder / pass). Not a video; composition "Lab".
import * as THREE from 'three';
import {
	DAY,
	G,
	M,
	STORY_SETS,
	blinks,
	footIK,
	gaze,
	handle,
	handshake,
	onShoulder,
	pass,
	ph,
	pose,
	ptex,
	rim,
	rng,
	std,
	v3,
	walkPath
} from '../src/index.js';

function setMoments() {
	const s = new THREE.Scene(),
		anim = [],
		R = rng(11);
	DAY(s, '#d8b08a', [-14, 16, -6], '#ffb070', 3.2);
	rim(s, [14, 6, -12], '#8aa8ff', 0.6);
	// ground: flat, with a bumpy hill around x = 8 (the slope test)
	const H = (x, z) =>
		0.9 * Math.exp(-((x - 9) ** 2 + z * z) / 10) + 0.12 * Math.sin(x * 1.7) * Math.cos(z * 1.3) * THREE.MathUtils.smoothstep(x, 5, 7);
	const g = new THREE.PlaneGeometry(60, 60, 240, 240),
		p = g.attributes.position;
	g.rotateX(-Math.PI / 2);
	for (let i = 0; i < p.count; i++) p.setY(i, H(p.getX(i), p.getZ(i)));
	g.computeVertexNormals();
	M(g, std({ ...ptex('rocky_trail', [20, 20]), color: '#b89a78' }), null, s, { cast: false });
	// hands: open when free, a fist on what they hold (a lantern, a carried crate)
	const lan = ph(s, 'wooden_lantern_01', [0, 0, 0], 0, 0.8),
		crate = ph(s, 'wooden_crate_02', [0, 0, 0], 0, 0.45);
	handle(pose(s, 'worker', 'Idle_Loop', [-3, 0, -6], 0), lan, [[0, 'R']], { snap: [0, -0.18, 0], upright: true });
	handle(pose(s, 'farmer', 'Walk_Carry_Loop', [-1.8, 0, -6], 0), crate, [[0, 'both']], { snap: [0, -0.05, 0.22] });
	// slope: walker across the hill + two standing on it (left: footIK, right: none)
	const walker = footIK(pose(s, 'woman2', 'Walk', [5, 0, 1], 0), H);
	walkPath(
		walker,
		[
			[4.5, 0, 1.2],
			[8, 0, 0.4],
			[12.5, 0, 1]
		],
		{ v: 1.1, at: 0.3 }
	);
	footIK(pose(s, 'worker', 'Idle_Loop', [8.6, 0, -1.2], 0.3), H);
	pose(s, 'worker', 'Idle_Loop', [9.6, 0, -1.4], -0.3);
	// handshake
	const A = blinks(pose(s, 'businessman', 'Idle_Loop', [-0.31, 0, 6], [0.31, 6])),
		B = blinks(pose(s, 'suitwoman', 'Idle_Loop', [0.31, 0, 6], [-0.31, 6]));
	handshake(A, B, 0.8, 1.8);
	gaze(A, () =>
		B.o
			.getObjectByName('Head')
			.getWorldPosition(v3(0, 0, 0))
			.toArray()
	);
	gaze(B, () =>
		A.o
			.getObjectByName('Head')
			.getWorldPosition(v3(0, 0, 0))
			.toArray()
	);
	// hand on shoulder: C stands behind D and rests a right hand on D's right shoulder
	const C = pose(s, 'farmer', 'Idle_Loop', [-3.05, 0, 6.45], [-3.05, 9]),
		D = pose(s, 'woman', 'Idle_Loop', [-3, 0, 6.85], [-3, 9]);
	onShoulder(C, 'R', D, 'R', 0.8);
	// hand-off: E gives the lantern to F at 1.8 s
	const E = pose(s, 'adventurer', 'Idle_Loop', [3.62, 0, 6], [4.38, 6]),
		F = pose(s, 'woman2', 'Idle_Loop', [4.38, 0, 6], [3.62, 6]),
		lan2 = ph(s, 'wooden_lantern_01', [0, 0, 0], 0, 0.8);
	pass(lan2, E, F, 1.8, { hang: true });
	return {
		scene: s,
		anim,
		marks: {},
		cams: {
			held: { t: [-2.6, 0.95, -6], hh: 1.3, elev: 12, yaw: 0, lens: 50, dof: 0.2 },
			slope: { t: [8.8, 1.3, -0.3], hh: 1.5, elev: 14, yaw: 0, lens: 35, dof: 0.3 },
			shake: { t: [0, 1.05, 6], hh: 0.85, elev: 8, yaw: 0, lens: 50, dof: 0.3 },
			shoulder: { t: [-3, 1.15, 6.6], hh: 0.9, elev: 10, yaw: 60, lens: 50, dof: 0.3 },
			pass: { t: [4, 1.05, 6], hh: 0.85, elev: 8, yaw: 0, lens: 50, dof: 0.3 }
		},
		post: { exposure: 1.05, ao: 1.1, bloom: [0.4, 0.5, 0.9], grade: G({ tint: [1.06, 0.98, 0.9], sat: 1, contrast: 1.08, vignette: 0.45 }) }
	};
}
Object.assign(STORY_SETS, { moments: setMoments });
