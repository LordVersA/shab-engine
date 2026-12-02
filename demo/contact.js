// Contact: test yard for sit(), lay(), leanOn() and what people do to each other: one small set per case. Not a video; composition "Lab".
import * as THREE from 'three';
import { DAY, G, M, STORY_SETS, carry, clasp, hug, lay, leanOn, ph, pose, ptex, rim, sit, std } from '../src/index.js';

const X = { yaw: 10, t: [0, 1, 0] }, // the two-person camera
	who = (s, kind, p = [0, 0, 0]) => pose(s, kind, 'Idle_Loop', p, 0),
	box = (s, size, p, col = '#7a5a3c') => M(new THREE.BoxGeometry(...size), std({ color: col, roughness: 0.8 }), p, s),
	face = (s, a, b, gap) => [pose(s, a, 'Idle_Loop', [-gap / 2, 0, 0], Math.PI / 2), pose(s, b, 'Idle_Loop', [gap / 2, 0, 0], -Math.PI / 2)],
	beside = (s, a, b, gap) => [who(s, a, [-gap / 2, 0, 0]), who(s, b, [gap / 2, 0, 0])],
	downUp = (s, kind, prop, o) => {
		const a = who(s, kind);
		sit(a, prop.isObject3D ? prop : ph(s, prop, [0, 0, 0]), { at: 1, stand: 3.8, ...o });
		for (const h of ['L', 'R']) lay(a, h, a, { spot: 'thigh' + h, at: 2.4, off: 3.2, time: 0.6 });
	};
// name -> [builder, seconds, camera]
export const CONTACT = {
	plastic: [s => downUp(s, 'farmer', 'plastic_monobloc_chair_01'), 6],
	wood: [s => downUp(s, 'woman', 'painted_wooden_chair_01'), 6],
	arm: [
		s => {
			const a = who(s, 'suitwoman'),
				c = ph(s, 'ArmChair_01', [0, 0, 0]);
			sit(a, c);
			lay(a, 'L', c, { spot: [0.37, 0.64, 0.2] });
			lay(a, 'R', a, { spot: 'thighR' });
		},
		2
	],
	stool: [s => downUp(s, 'worker', 'folding_wooden_stool'), 6],
	bed: [
		s => {
			const bed = new THREE.Group();
			s.add(bed);
			ph(bed, 'old_bed_frame', [0, 0, 0], 0, 0.8);
			const m = M(new THREE.BoxGeometry(0.68, 0.12, 1.5, 28, 4, 60), std({ color: '#c8c0b0', roughness: 0.95 }), [0, 0.45, 0], bed);
			m.name = 'mattress';
			downUp(s, 'casualman', m, { face: 90, soft: 0.05 });
		},
		6,
		{ yaw: 25 }
	],
	cushion: [
		s => {
			const c = M(new THREE.BoxGeometry(0.7, 0.4, 0.7, 28, 4, 28), std({ color: '#7a2f34', roughness: 0.9 }), [0, 0.2, 0], s);
			c.name = 'cushion';
			downUp(s, 'punkwoman', c, { soft: 0.07 });
		},
		6
	],
	picnic: [
		s => {
			const t = ph(s, 'wooden_picnic_table', [0, 0, 0]),
				a = who(s, 'king');
			sit(a, t, { spot: [-0.9, 0.35, 0], face: 90 });
			for (const [h, x] of [['L', -0.15], ['R', 0.15]]) lay(a, h, t, { spot: [-0.42, 0.75, x] }); // prettier-ignore
		},
		2,
		{ yaw: 20, t: [-0.6, 0.8, 0] }
	],
	// hands and elbows on a table, leaning
	desk: [
		s => {
			const a = who(s, 'businessman'),
				d = box(s, [1.3, 0.05, 0.7], [0, 0.72, 0.62]);
			for (const x of [-0.6, 0.6]) for (const z of [0.32, 0.92]) box(s, [0.05, 0.7, 0.05], [x, 0.35, z]);
			sit(a, ph(s, 'painted_wooden_chair_01', [0, 0, 0]));
			lay(a, 'L', d, { spot: [0.12, 0.74, 0.5], fingers: [-0.7, 0, 0.5], elbow: true });
			lay(a, 'R', d, { spot: [-0.12, 0.74, 0.55], fingers: [0.7, 0, 0.5], elbow: true });
		},
		2,
		{ yaw: 35 }
	],
	wall: [s => leanOn(who(s, 'punkman', [0, 0, -0.12]), box(s, [2.4, 2.4, 0.2], [0, 1.2, -0.5], '#8a8078'), { at: 0.6 }), 3],
	rail: [
		s => {
			const a = who(s, 'adventurer'),
				r = box(s, [2.4, 0.09, 0.09], [0, 0.92, 0.42]);
			for (const x of [-1.1, 1.1]) box(s, [0.07, 0.9, 0.07], [x, 0.45, 0.42]);
			for (const [h, x] of [['L', 0.3], ['R', -0.3]]) lay(a, h, r, { spot: [x, 0.965, 0.42], at: 0.6 }); // prettier-ignore
		},
		3,
		{ yaw: 40, t: [0, 1, 0.15] }
	],
	// two people
	shoulder: [
		s => {
			const [a, b] = face(s, 'farmer', 'worker', 0.62);
			lay(a, 'R', b, { spot: 'shoulderL', at: 0.5, off: 2.6 });
		},
		4,
		X
	],
	hands: [
		s => {
			const [a, b] = beside(s, 'woman', 'casualman', 0.56);
			clasp(a, 'L', b, 'R', { at: 0.5 });
		},
		3,
		X
	],
	hug: [s => hug(...face(s, 'woman', 'casualman', 0.56), { at: 0.6 }), 3, { yaw: 30, t: [0, 1, 0] }],
	support: [
		s => {
			const [a, b] = beside(s, 'worker', 'king', 0.52);
			lay(a, 'L', b, { spot: 'lowbackR', at: 0.5 });
			lay(b, 'R', a, { spot: 'shoulderL', at: 0.5 });
		},
		3,
		{ yaw: 160, t: [0, 1, 0] }
	],
	shake: [
		s => {
			const [a, b] = face(s, 'suitwoman', 'businessman', 0.62);
			clasp(a, 'R', b, 'R', { at: 0.5, way: 'front' });
		},
		3,
		X
	],
	pickup: [
		s => {
			box(s, [0.64, 0.055, 0.45], [-0.2, 0.8325, 0.51]);
			for (const x of [-0.48, 0.08]) for (const z of [0.32, 0.7]) box(s, [0.04, 0.805, 0.04], [x, 0.4025, z]);
			const actor = who(s, 'woman');
			const bottle = ph(s, 'plastic_bottle_gallon', [-0.26, 0.86, 0.4], 90, 0.8);
			carry(actor, bottle, 'bottle', { wholeBody: true, grab: 1.8, drop: 3.8, at: [-0.08, -0.3, 0.32] });
		},
		5,
		{ t: [-0.12, 1.13, 0.17], hh: 0.95, yaw: -43 }
	]
};
for (const [name, [build, , cam]] of Object.entries(CONTACT))
	STORY_SETS['contact_' + name] = () => {
		const s = new THREE.Scene();
		DAY(s, '#d8b08a', [-14, 16, 6], '#ffb070', 3.2);
		rim(s, [14, 6, -12], '#8aa8ff', 0.6);
		const g = new THREE.PlaneGeometry(60, 60);
		g.rotateX(-Math.PI / 2);
		M(g, std({ ...ptex('rocky_trail', [20, 20]), color: '#b89a78' }), null, s, { cast: false });
		build(s);
		return {
			scene: s,
			anim: [],
			marks: {},
			cams: { [name]: { t: [0, 0.8, 0.15], hh: 1.15, elev: 6, yaw: 65, lens: 50, dof: 0.2, ...cam } },
			post: {
				exposure: 1.05,
				ao: 1.1,
				bloom: [0.4, 0.5, 0.9],
				grade: G({ tint: [1.06, 0.98, 0.9], sat: 1, contrast: 1.08, vignette: 0.45 })
			}
		};
	};
