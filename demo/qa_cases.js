// What the checker (src/qa) must and must not report: one tiny set per case. Run: npm run test:qa. Not part of the Lab.
// CASES: name -> [what must be reported (or null = nothing at all), builder(s, S), camera / shot changes]
import * as THREE from 'three';
import { CONTACT } from './contact.js';
import {
	DAY,
	G,
	M,
	STORY_SETS,
	carry,
	clasp,
	footIK,
	handle,
	handshake,
	hug,
	lay,
	leanOn,
	ph,
	phPart,
	physics,
	pose,
	reach,
	sit,
	std,
	walkPath,
	wp
} from '../src/index.js';

const B = (s, size, p, col = '#8a7a6a') => M(new THREE.BoxGeometry(...size), std({ color: col, roughness: 0.8 }), p, s);
const man = (s, clip = 'Idle_Loop', p = [0, 0, 0], ry = 0.4, o) => pose(s, 'farmer', clip, p, ry, o);
const stool = (s, p = [0, 0, -0.1]) => B(s, [0.45, 0.46, 0.45], [p[0], 0.23, p[2]]);
const table = (s, y = 0.8) => {
	B(s, [1.2, 0.04, 0.7], [0, y - 0.02, 0]);
	for (const x of [-0.55, 0.55]) for (const z of [-0.3, 0.3]) B(s, [0.05, y - 0.04, 0.05], [x, (y - 0.04) / 2, z]);
};
const at30 = f => (t, sh) => f((sh.lt || 0) >= 1);
export const CASES = {
	// mistakes
	flush: [
		/lie in one plane/,
		s => {
			B(s, [0.6, 0.4, 0.6], [0, 0.2, 0]);
			M(new THREE.PlaneGeometry(0.3, 0.4).rotateX(-Math.PI / 2), std({ color: '#f4f0e6' }), [0, 0.4, 0], s);
		},
		{ cam: { t: [0, 0.4, 0], hh: 0.9, elev: 35 } }
	],
	handle_gap: [
		/does not touch what it carries.*handle/,
		s => handle(man(s), B(s, [0.12, 0.12, 0.12], [0, 0, 0]), [[0, 'R']], { snap: [0.3, -0.1, 0] })
	],
	hand_in_body: [
		/forearm inside the own body/,
		s => {
			const a = man(s);
			reach(
				a,
				'R',
				() =>
					wp(a.o.getObjectByName('Hips'))
						.lerp(wp(a.o.getObjectByName('Chest')), 0.5)
						.toArray(),
				0,
				99
			);
		}
	],
	float_stand: [/farmer.*(above the ground|nothing under)/, s => man(s, 'Idle_Loop', [0, 0.15, 0])],
	sit_air: [/farmer.*nothing under/, s => man(s, 'Sitting_Idle_Loop')],
	sunk: [/under the ground/, s => man(s, 'Idle_Loop', [0, -0.2, 0])],
	teleport: [
		/jump|pop/,
		(s, anim) => {
			const a = man(s);
			anim.push(at30(on => (a.g.position.x = on ? 0.5 : 0)));
		}
	],
	snap_turn: [
		/turn/,
		(s, anim) => {
			const a = man(s);
			anim.push(at30(on => (a.g.rotation.y = on ? 1.4 : 0)));
		}
	],
	slide: [
		/slid/,
		(s, anim) => {
			const a = man(s);
			anim.push((t, sh) => (a.g.position.x = (sh.lt || 0) * 0.8 - 0.8));
		}
	],
	arm_in_box: [
		/inside/,
		s => {
			man(s);
			B(s, [0.5, 1.6, 0.5], [0.38, 0.8, 0.1]);
		}
	],
	head_in_wall: [
		/head inside/,
		s => {
			man(s, 'Idle_Loop', [0, 0, 0], 0);
			B(s, [5, 3, 0.4], [0, 1.5, 0]);
		},
		{ cam: { yaw: 0, dof: 0.1 } }
	],
	body_in_big_block: [
		/inside/,
		s => {
			man(s);
			B(s, [3, 1.2, 3], [-1.6, 0.6, 0]);
		}
	],
	leg_in_turning_door: [
		/inside/,
		(s, anim) => {
			man(s);
			const d = B(s, [1.2, 1.5, 0.3], [0, 0.75, 0]);
			d.geometry.translate(0.6, 0, 0);
			d.position.x = -0.9;
			anim.push((t, sh) => (d.rotation.y = 0.9 - Math.min(0.9, sh.lt || 0)));
		}
	],
	head_in_moving_box: [
		/head inside/,
		(s, anim) => {
			man(s);
			const b = B(s, [0.6, 0.6, 0.6], [2, 1.65, 0]);
			anim.push((t, sh) => (b.position.x = 2 - Math.min(2, (sh.lt || 0) * 1.5)));
		}
	],
	two_in_one: [
		/two people|another person/,
		s => {
			man(s);
			pose(s, 'worker', 'Idle_Loop', [0.1, 0, 0.05], 1);
		}
	],
	arm_through_person: [
		/another person/,
		s => {
			pose(s, 'worker', 'Punch_Cross', [0, 0, -0.42], 0);
			man(s, 'Idle_Loop', [0, 0, 0], 0);
		}
	],
	prop_floats: [/floats/, s => B(s, [0.4, 0.4, 0.4], [0, 0.7, 0])],
	prop_sunk_in_table: [
		/sunk/,
		s => {
			table(s);
			B(s, [0.12, 0.16, 0.12], [0, 0.82, 0], '#b03020');
			B(s, [0.1, 0.16, 0.1], [0.35, 0.88, 0]);
		}
	],
	camera_in_prop: [
		/camera inside/,
		s => {
			man(s);
			B(s, [1.6, 1.6, 1.6], [2.6, 1.2, 5.5]);
		},
		{ cam: { yaw: 25 } }
	],
	camera_blocked: [
		/blocked/,
		s => {
			man(s);
			B(s, [1.6, 2.6, 0.06], [0, 1.2, 4]);
		},
		{ cam: { yaw: 0 } }
	],
	second_mistake: [
		/forearm inside|arm inside|head inside/,
		s => {
			man(s, 'Idle_Loop', [0, 0, 0], 0);
			B(s, [0.25, 0.5, 0.25], [0.12, 0.25, 0]);
			B(s, [0.3, 0.3, 0.3], [0, 1.5, 0.03]);
			B(s, [0.02, 1.5, 0.02], [0, 0.75, 0]);
		}
	],
	hand_short: [
		/does not touch/,
		s =>
			carry(pose(s, 'woman', 'Idle_Loop', [0, 0, 0], 0), ph(s, 'plastic_bottle_gallon', [0, 0, 0], 90, 0.8), 'bottle', {
				at: [-0.2, 0, 1.3]
			})
	],
	hand_slides: [
		/slides/,
		s =>
			carry(pose(s, 'woman', 'Idle_Loop', [0, 0, 0], 0), ph(s, 'plastic_bottle_gallon', [-0.2, 0.86, 1.3], 90, 0.8), 'bottle', {
				grab: 0.2,
				reach: 0.2,
				at: [-0.1, -0.3, 0.32]
			})
	],
	hand_loses_contact: [
		/does not touch what it carries/,
		s => {
			const obj = ph(s, 'plastic_bottle_gallon', [0, 0, 0], 90, 0.8);
			carry(pose(s, 'woman', 'Idle_Loop', [0, 0, 0], 0), obj, 'bottle', { at: [-0.1, -0.3, 0.32] });
			s.userData.reach.push((t, sh) => {
				if (sh.lt >= 1) obj.position.x += 0.3;
			});
		}
	],
	seat_inside_cushion: [
		/is inside \(the seat/,
		(s, anim) => {
			const b = M(new THREE.BoxGeometry(0.7, 0.4, 0.7, 28, 4, 28), std({ color: '#744' }), [0, 0.2, 0], s);
			sit(man(s), b, { soft: 0.06 });
			anim.push((t, sh) => (b.position.y = sh.lt >= 1 ? 0.24 : 0.2));
		}
	],
	seat_gone: [
		/does not touch \(the seat/,
		(s, anim) => {
			const b = stool(s);
			sit(man(s), b);
			anim.push((t, sh) => (b.position.y = 0.23 - 0.1 * Math.min(1, sh.lt || 0)));
		}
	],
	seat_too_high: [
		/is inside \(the seat/,
		(s, anim) => {
			const b = stool(s);
			sit(man(s), b);
			anim.push((t, sh) => (b.position.y = 0.23 + 0.08 * Math.min(1, sh.lt || 0)));
		}
	],
	seat_foot_slides: [
		/feet slide/,
		(s, anim) => {
			const S = sit(man(s), stool(s)),
				x = S.P.S.feet.map(f => f.p.x);
			anim.push((t, sh) => S.P.S.feet.forEach((f, i) => (f.p.x = x[i] + 0.08 * Math.min(1, sh.lt || 0))));
		}
	],
	lay_short: [
		/does not touch \(right hand/,
		s => lay(man(s, 'Idle_Loop', [0, 0, 0], 0), 'R', B(s, [1, 0.9, 0.3], [0, 0.45, 1.4]), { spot: [-0.2, 0.9, 1.4] })
	],
	lay_slides: [
		/slides on \(right hand/,
		(s, anim) => {
			const b = B(s, [1, 0.9, 0.3], [0, 0.45, 0.45]);
			lay(man(s, 'Idle_Loop', [0, 0, 0], 0), 'R', b, { spot: [-0.2, 0.9, 0.42] });
			anim.push((t, sh) => (b.position.z = 0.45 + 0.8 * Math.min(1, (sh.lt || 0) / 1.5)));
		}
	],
	lay_sunk: [
		/is inside \(right hand/,
		(s, anim) => {
			const L = lay(man(s, 'Idle_Loop', [0, 0, 0], 0), 'R', B(s, [1, 0.9, 0.3], [0, 0.45, 0.45]), { spot: [-0.2, 0.9, 0.42] });
			let y = null;
			anim.push(() => L.fixed && ((y ??= L.fixed.p.y), (L.fixed.p.y = y - 0.04)));
		}
	],
	// a model of two open shells (a suitcase's lid and base): the hand laid inside it, under its top
	lay_in_case: [
		/right hand.*inside|is inside \(right hand/,
		s => {
			B(s, [0.6, 0.7, 0.4], [0, 0.35, 0.45]);
			const c = phPart(s, 'vintage_suitcase', /_01_/, [0, 0.7, 0.45], 0, 0.8),
				top = new THREE.Box3().setFromObject(c).max.y;
			lay(man(s, 'Idle_Loop', [0, 0, 0], 0), 'R', c, { spot: [-0.1, top - 0.17, 0.45] });
		}
	],
	lean_far: [/does not touch \(leans/, s => leanOn(man(s, 'Idle_Loop', [0, 0, 0.6], 0), B(s, [3, 1.2, 0.2], [0, 0.6, -0.6]))],
	hug_far: [
		/does not touch \(hugs/,
		s => hug(pose(s, 'woman', 'Idle_Loop', [-0.55, 0, 0], Math.PI / 2), pose(s, 'farmer', 'Idle_Loop', [0.55, 0, 0], -Math.PI / 2))
	],
	clasp_far: [
		/does not touch \(left hand/,
		s => clasp(pose(s, 'woman', 'Idle_Loop', [-1.2, 0, 0], 0), 'L', pose(s, 'farmer', 'Idle_Loop', [1.2, 0, 0], 0), 'R')
	],
	hug_heads_meet: [
		/is inside \(hugs/,
		s => {
			const b = pose(s, 'casualman', 'Idle_Loop', [0.28, 0, 0], -Math.PI / 2);
			hug(pose(s, 'woman', 'Idle_Loop', [-0.28, 0, 0], Math.PI / 2), b);
			s.userData.reach.push(() => b.o.getObjectByName('Neck').rotateZ(0.7));
			s.userData.reach.push(() => b.o.getObjectByName('Neck').updateMatrixWorld(true));
		}
	],
	// innocent
	ok_sit_down: [
		null,
		s => {
			const a = pose(s, 'woman', 'Idle_Loop', [0, 0, 0], 0);
			sit(a, ph(s, 'painted_wooden_chair_01', [0, 0, 0]), { at: 0.1, time: 1.6 });
		}
	],
	ok_sit_hands: [
		null,
		s => {
			const a = man(s);
			sit(a, stool(s));
			for (const h of ['L', 'R']) lay(a, h, a, { spot: 'thigh' + h });
		}
	],
	ok_sit_soft: [
		null,
		s => sit(man(s), M(new THREE.BoxGeometry(0.7, 0.4, 0.7, 28, 4, 28), std({ color: '#744' }), [0, 0.2, 0], s), { soft: 0.06 })
	],
	ok_walk_sit: [
		null,
		s => {
			// comes past the chair, so that only a little turn is left
			const a = pose(s, 'woman', 'Walk', [-1, 0, -1.6], 0),
				S = sit(a, ph(s, 'painted_wooden_chair_01', [0, 0, 0]), { at: 3.6, time: 1.4 }),
				[x, , z] = S.stand;
			walkPath(a, [[-1, 0, -1.6], [-0.75, 0, -0.5], [x - 0.35, 0, z - 0.25], S.stand], { v: 1, face: S.face }); // prettier-ignore
		},
		{ dur: 170 }
	],
	ok_lean: [null, s => leanOn(man(s, 'Idle_Loop', [0, 0, -0.12], 0), B(s, [2.4, 2.4, 0.2], [0, 1.2, -0.5]), { at: 0.2 })],
	ok_hug: [
		null,
		s =>
			hug(pose(s, 'woman', 'Idle_Loop', [-0.28, 0, 0], Math.PI / 2), pose(s, 'casualman', 'Idle_Loop', [0.28, 0, 0], -Math.PI / 2), {
				at: 0.2
			})
	],
	ok_clasp: [
		null,
		s => clasp(pose(s, 'woman', 'Idle_Loop', [-0.28, 0, 0], 0), 'L', pose(s, 'farmer', 'Idle_Loop', [0.28, 0, 0], 0), 'R', { at: 0.3 })
	],
	ok_support: [
		null,
		s => {
			const [a, b] = [pose(s, 'worker', 'Idle_Loop', [-0.26, 0, 0], 0), pose(s, 'king', 'Idle_Loop', [0.26, 0, 0], 0)];
			lay(a, 'L', b, { spot: 'lowbackR', at: 0.3 });
			lay(b, 'R', a, { spot: 'shoulderL', at: 0.3 });
		}
	],
	ok_carry: [
		null,
		s => {
			table(s);
			carry(pose(s, 'woman', 'Idle_Loop', [0, 0, -0.62], 0), ph(s, 'plastic_bottle_gallon', [-0.18, 0.8, -0.2], 90, 0.8), 'bottle', {
				grab: 0.8,
				at: [-0.1, -0.3, 0.32]
			});
		}
	],
	ok_carry_walk: [
		null,
		s => {
			const a = man(s, 'Walk');
			walkPath(a, [[-1.2, 0, 0], [0, 0, 0.3], [1.4, 0, 0]], { v: 1.1 }); // prettier-ignore
			carry(a, ph(s, 'wooden_bucket_01', [0, 0, 0], 0, 0.8), 'bucket', { clear: 0.12 });
		}
	],
	ok_carry_seated: [
		null,
		s => {
			const a = pose(s, 'woman', 'Idle_Loop', [0, 0, 0], 0);
			carry(a, ph(s, 'plastic_bottle_gallon', [0, 0, 0], 90, 0.8), 'bottle', { at: [-0.24, -0.22, 0.32] });
			sit(a, stool(s), { at: 0.4, time: 1, stand: 2 });
		},
		{ dur: 105 }
	],
	ok_stand: [null, s => man(s)],
	ok_sit_dangling: [
		null,
		s => {
			stool(s);
			man(s, 'Sitting_Idle_Loop', [0, 0, 0], 0);
		}
	],
	ok_walk: [
		null,
		s =>
			walkPath(
				pose(s, 'woman2', 'Walk', [-1.2, 0, 0], 1.5),
				[
					[-1.2, 0, 0],
					[0, 0, 0.3],
					[1.4, 0, 0]
				],
				{ v: 1.1 }
			)
	],
	ok_turns: [
		null,
		(s, anim) => {
			const a = man(s);
			anim.push((t, sh) => (a.g.rotation.y = Math.min(1, sh.lt || 0) * 0.8));
		}
	],
	ok_lying: [null, s => man(s, 'Death01', [0, 0, 0], 0.4, { hold: 'end' })],
	ok_crouch: [null, s => man(s, 'Crouch_Idle_Loop')],
	punch_foot: [/feet \d+ cm under/, s => man(s, 'Punch_Cross')],
	ok_stepped_ground: [
		null,
		s => {
			B(s, [1.4, 0.3, 1.4], [0, 0.15, 0]);
			man(s, 'Idle_Loop', [0, 0.3, 0]);
		}
	],
	ok_slope: [
		null,
		s => {
			const g = new THREE.PlaneGeometry(6, 6, 40, 40).rotateX(-Math.PI / 2),
				H = x => 0.4 + x * 0.12;
			for (let i = 0, p = g.attributes.position; i < p.count; i++) p.setY(i, H(p.getX(i)));
			g.computeVertexNormals();
			M(g, std({ color: '#888' }), null, s);
			footIK(man(s, 'Idle_Loop', [0, 0, 0]), H);
		}
	],
	ok_shot_down: [
		null,
		s => {
			const P = physics(s);
			const a = man(s);
			P.ragdoll(a, { at: 0.8, hit: { part: 'chest', dir: [0, 0, 1], impulse: 90 } });
		}
	],
	ok_falling_box: [
		null,
		s => {
			const P = physics(s);
			P.body(B(s, [0.4, 0.4, 0.4], [0, 1.2, 0]));
		}
	],
	ok_holding: [
		null,
		s => {
			const b = B(s, [0.12, 0.12, 0.12], [0, 0, 0]);
			handle(man(s), b, [[0, 'R']], { snap: [0, -0.1, 0] });
		}
	],
	ok_whole_body_pickup: [null, CONTACT.pickup[0], { dur: 150, cam: CONTACT.pickup[2] }],
	ok_handshake: [
		null,
		s =>
			handshake(
				pose(s, 'businessman', 'Idle_Loop', [-0.31, 0, 0], [0.31, 0]),
				pose(s, 'suitwoman', 'Idle_Loop', [0.31, 0, 0], [-0.31, 0]),
				0.5,
				1.4
			)
	],
	ok_hidden_leg: [
		null,
		s => {
			man(s);
			B(s, [0.6, 0.55, 0.6], [0, 0.28, 0]);
			B(s, [1.8, 1, 0.1], [0.25, 0.5, 0.75]);
			B(s, [0.1, 0.98, 1.38], [1, 0.49, 0.09]); // not flush with the other box (top, front): faces in one plane really flicker
		}
	],
	ok_lay_case: [
		null,
		s => {
			B(s, [0.6, 0.7, 0.4], [0, 0.35, 0.45]);
			const c = phPart(s, 'vintage_suitcase', /_01_/, [0, 0.7, 0.45], 0, 0.8),
				top = new THREE.Box3().setFromObject(c).max.y;
			lay(man(s, 'Idle_Loop', [0, 0, 0], 0), 'R', c, { spot: [-0.15, top, 0.45] });
		}
	],
	ok_flush_lifted: [
		null,
		s => {
			B(s, [0.6, 0.4, 0.6], [0, 0.2, 0]);
			M(new THREE.PlaneGeometry(0.3, 0.4).rotateX(-Math.PI / 2), std({ color: '#f4f0e6' }), [0, 0.402, 0], s);
		},
		{ cam: { t: [0, 0.4, 0], hh: 0.9, elev: 35 } }
	],
	ok_furniture: [
		null,
		s => {
			table(s);
			B(s, [0.12, 0.16, 0.12], [0, 0.88, 0]);
			B(s, [0.3, 0.05, 0.2], [0.3, 0.825, 0.1]);
		}
	],
	ok_hanging_lamp: [
		null,
		s => {
			B(s, [4, 0.1, 4], [0, 2.6, 0]);
			B(s, [0.02, 0.8, 0.02], [0, 2.15, 0]);
			B(s, [0.25, 0.2, 0.25], [0, 1.65, 0]);
		}
	],
	ok_picture: [
		null,
		s => {
			B(s, [4, 2.6, 0.1], [0, 1.3, -0.5]);
			B(s, [0.5, 0.7, 0.03], [0, 1.5, -0.43]);
		}
	],
	ok_room: [
		null,
		s => {
			man(s);
			M(new THREE.BoxGeometry(14, 6, 14), std({ color: '#998', side: THREE.BackSide }), [0, 3, 0], s);
		}
	],
	ok_foreground: [
		null,
		s => {
			man(s);
			B(s, [0.3, 2, 0.05], [-0.35, 1, 4]);
		},
		{ cam: { yaw: 0 } }
	]
};
export const SHOTS = [];
for (const [name, [, build, o = {}]] of Object.entries(CASES)) {
	STORY_SETS[`qa_${name}`] = () => {
		const s = new THREE.Scene(),
			anim = [];
		DAY(s, '#c8c0b0', [-6, 12, 8], '#ffffff', 2);
		M(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2), std({ color: '#8a8478' }), null, s, { cast: false });
		build(s, anim);
		return {
			scene: s,
			anim,
			marks: {},
			cams: { c: { t: [0, 0.95, 0], hh: 1.6, elev: 8, yaw: 20, lens: 50, dof: 0.2, ...o.cam } },
			post: { exposure: 1, ao: 1, bloom: [0.3, 0.5, 0.9], grade: G({ tint: [1, 1, 1], sat: 1, contrast: 1, vignette: 0.2 }) }
		};
	};
	SHOTS.push({ set: `qa_${name}`, cam: 'c', dur: o.dur || 60, from: 0, name });
}
