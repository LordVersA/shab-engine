// Physics. Two things the canned clips can't do:
//  - rigid props that really collide: blocks, crates, debris stack, tumble and rest on each other instead of passing through;
//  - active ragdolls, GTA IV / Euphoria style: at a hit the actor's body becomes 13 simulated parts. "Muscles" (PD motors)
//    keep tracking the actor's own clip, a balance assist fades out (stagger), the arms reach out to break the fall,
//    then the body goes slack with a little muscle tone. Same hit, different spot/strength -> a different fall.
// Engine: Rapier (Apache-2.0, deterministic WASM). Remotion renders frames out of order, so a world is BAKED: stepped
// from shot time 0 at 240 Hz and recorded at 120 Hz; a frame reads (interpolates) the record. Same inputs -> same record in every tab.
//
// const P = physics(s, { beats: ['blast'], ground: 0 | (x, z) => y | mesh(es), area: [cx, cz, size] });   sim time = shot time (sh.lt)
// P.body(obj, { shape: 'box' | 'ball' | 'hull', mass, at, v: [x,y,z], w: [x,y,z], bounce, friction })  dynamic from `at` s (held in place before)
// P.fixed(obj, 'box' | 'hull' | 'mesh')   static collider (walls, tables, steps, rocks)
// P.ragdoll(a, { at, hit: { part, dir: [x,y,z], impulse, up }, stun, tone, stagger, protect, mass })   the actor goes physical at `at`
//   parts: pelvis chest head armL foreL armR foreR thighL shinL footL thighR shinR footR. impulse in N·s (40 shove, 90 car, 150 blast)
//   stun: muscle strength right after the hit (0 limp .. 1 full); tone: what's left once fallen; stagger: s of balance assist; protect: 0-1 arms out
// P.puppet(a, { against: 'auto' | [objects], shape: 'box' | 'mesh' })  (mesh = the real triangles: use it for chairs/tables a seated actor is inside the box of)   the actor plays its animation exactly (gaze, foot IK and all), but its limbs are colliders:
//   an arm or leg that would go through a prop (or another puppet) stops at the surface and slides along it. 'auto' = static props near its path.
//   Several actors that touch each other: puppet them all in the same physics(s).
// solid(s): puppet for every actor of the set. Actors with generated clips get it by themselves (perform); m.noSolid = true opts one out.
//   Puppets also stop at walls: rooms and tall things (> 1.2 m) block the whole body, not only the limbs (it slides along the wall).
//   What the physics changes is low-passed over time (+-.1 s, look-ahead in the record), so a limb resting on something doesn't tremble.

import { check } from '../core/strict.js';
import { RAGP } from './ragdoll.js';
import { CAST } from '../actors/cast.js';
import { sceneOf } from '../actors/moments.js';
import { v3 } from '../core/util.js';
import { physApply } from './world.js';

export function solid(s) {
	const P = (s.userData.solidP ||= physics(s));
	P.auto = true;
	(s.userData.mix || []).forEach(m => solidAdd(P, m));
	return P;
}
export const solidAdd = (P, m) => {
	if (m.a && CAST[m.kind] && !m.noSolid && !P.rags.some(R => R.a === m.a)) P.puppet(m.a);
};
export function physics(s, { beats, ground = 0, area = [0, 0, 30], g = -9.81 } = {}) {
	const P = { s, beats, ground, area, g, items: [], fixed: [], rags: [], cache: {} };
	P.body = (obj, o = {}) => {
		sceneOf(obj).updateMatrixWorld(true);
		P.items.push({ obj, o, rest: obj.matrixWorld.clone(), sc: obj.getWorldScale(v3(0, 0, 0)) });
		return obj;
	};
	P.fixed = (obj, shape = 'box') => {
		P.statics.push([obj, shape]);
		return obj;
	};
	P.statics = [];
	P.ragdoll = (a, o = {}) => {
		if (o.hit?.part)
			check(
				'body part',
				o.hit.part,
				RAGP.map(r => r[0])
			);
		P.rags.push({ a, o: { at: o.hit?.at ?? 0, stun: 0.85, tone: 0.3, stagger: 0.5, protect: 1, mass: 70, ...o } });
		return a;
	};
	P.puppet = (a, o = {}) => {
		P.rags.push({ a, o: { puppet: true, at: -1, against: 'auto', mass: 70, ...o } });
		return a;
	};
	(s.userData.physP ||= []).push(P);
	(s.userData.phys ||= []).push((...args) => physApply(P, ...args));
	return P;
}
