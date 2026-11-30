// Rigtest: a test yard for the rig + lens upgrades (src/rig.js). Not a video; composition "Lab".
// talk = seated + standing pair (UAL clips, crossfades, gaze, blinks) with a rack focus; walk = stride-matched walker + follow cam;
// vertigo = dolly zoom; blast = one-shot hit + camera shake + dutch roll.
import * as THREE from 'three';
import { DAY, G, M, STORY_SETS, blinks, gaze, handle, hands, makeFire, motes, mountains, pass, perform, ph, physics, poplar, pose, rim, rng, shaft, std, stride, terrain, v3, walkPath } from '../src/index.js';

function setRigtest() {
  const s = new THREE.Scene(), anim = [], R = rng(7);
  DAY(s, '#d8b08a', [-14, 16, -6], '#ffb070', 3.2); rim(s, [14, 6, -12], '#8aa8ff', .6);
  terrain(s, 'rocky_trail', '#b89a78', 60, 3, 18); mountains(s, R, -80);
  for (let i = 0; i < 16; i++) poplar(s, R, -24 + i * 3.1, -12 - R() * 4, 7 + R() * 3);
  makeFire(s, [2.2, 0, -2.6], anim);
  ph(s, 'wooden_crate_01', [-3.4, 0, -2.6], .3); ph(s, 'wooden_barrels_01', [3.6, 0, -3], -.4); ph(s, 'folding_wooden_stool', [-.8, 0, 0], .9);
  const lantern = ph(s, 'wooden_lantern_01', [.3, 0, 1.6], .4); // foreground for the rack focus
  // talk: farmer sits on the stool, the adventurer talks, shakes his head, then nods
  const sitter = pose(s, 'farmer', 'Sitting_Idle_Loop', [-.8, 0, 0], [.4, .2]);
  const talker = pose(s, 'adventurer', 'Idle_Loop', [.45, 0, .25], [-.8, 0]);
  perform(talker, [[0, 'Idle_Loop'], [1, 'Idle_Talking_Loop'], [2.6, 'Idle_No_Loop'], [3.8, 'Yes']]);
  perform(sitter, [[0, 'Sitting_Idle_Loop'], [2.2, 'Sitting_Talking_Loop', .5]]);
  gaze(blinks(sitter), () => talker.o.getObjectByName('Head').getWorldPosition(v3(0, 0, 0)).toArray()); gaze(blinks(talker), [-.8, 1.05, 0]);
  // walk: the woman crosses the yard at 1.3 m/s, feet matched to the ground
  const walker = stride(pose(s, 'woman', 'Walk', [-5, 0, 3.4], Math.PI / 2), 1.3);
  // vertigo: the hooded lantern-bearer, still, while the world stretches behind
  const bearer = blinks(pose(s, 'hooded', 'Idle_Lantern_Loop', [5, 0, 1], [3, 4]));
  // blast: the king is knocked back; holds the last frame
  // (physics, src/phys.js): the blast from the fire side throws him as an active ragdoll; the crates by him tumble
  const king = pose(s, 'king', 'Idle_Loop', [-5, 0, -1], [-3, 2]);
  const PB = physics(s, { beats: ['blast'] }), BOOM = [-3.6, 1, -3.2], away = p => v3(...p).sub(v3(...BOOM)).setY(0).normalize();
  PB.ragdoll(king, { hit: { at: .8, part: 'chest', dir: away([-5, 0, -1]).add(v3(0, .35, 0)).toArray(), impulse: 100 }, stun: .6 });
  [[-4.3, 0, -.2], [-4.3, .5, -.2], [-3.8, 0, .25]].forEach((p, i) => { const c = ph(s, 'wooden_crate_01', p, i * .4, .5); PB.body(c, { at: .8, v: away(p).multiplyScalar(2.2).add(v3(0, 1.6, 0)).toArray(), w: [i, 2, -i], mass: 8 }); });
  // tumble: a stack of stone blocks falls onto the ground and onto each other (no passing through), settles
  const PT = physics(s, { beats: ['tumble'] }), STB = std({ color: '#cfc6b8', roughness: .85 });
  for (let i = 0; i < 14; i++) { const w = .25 + R() * .2, o = M(new THREE.BoxGeometry(w, .2 + R() * .12, .3 + R() * .15), STB, [6 + (R() - .5) * .8, 1.2 + i * .35, -6 + (R() - .5) * .8], s, { r: [R(), R() * 3, R()] });
    PT.body(o, { mass: 15, w: [(R() - .5) * 3, 0, (R() - .5) * 3] }); }
  PT.fixed(M(new THREE.BoxGeometry(.9, .4, .9), STB, [6.1, .2, -6], s), 'box'); // a plinth they land on
  // puppet: the same talker twice beside a pillar her gesturing hand cuts into. Left: plain clip (hand goes through). Right: puppet (stops at the surface)
  const PP = physics(s, { beats: ['puppet'] }), PIL = std({ color: '#8a7a68', roughness: .9 });
  [-1, 1].forEach(sd => { const x = 10 + sd * .6, a = pose(s, 'woman2', 'Idle_Talking_Loop', [x, 0, 6], [x, 10]);
    M(new THREE.BoxGeometry(.35, 1.6, .5), PIL, [x - .4, .8, 6.12], s); if (sd > 0) PP.puppet(a); });
  // lineup (retarget check): native Idle | UAL Idle_Loop | Walk_Loop | Sitting_Idle_Loop | Death01 held, same rig side by side
  [['adventurer', 'Idle'], ['adventurer', 'Idle_Loop'], ['farmer', 'Walk_Loop'], ['woman', 'Sitting_Idle_Loop'], ['hooded', 'Death01', true]].forEach(([k, c, once], i) =>
    pose(s, k, c, [-1.6 + i * .8, 0, 16], 0, once ? { hold: 'end' } : {}));
  // cast: the 10 new characters (men | women), each in a different UAL idle
  ['businessman', 'casualman', 'worker', 'punkman', 'swat', 'woman2', 'suitwoman', 'soldierwoman', 'punkwoman', 'adventurerwoman'].forEach((k, i) =>
    blinks(pose(s, k, ['Idle_Loop', 'Idle_Talking_Loop', 'Idle_FoldArms_Loop'][i % 3], [(i < 5 ? -4.1 : 1.1) + (i % 5) * .62, 0, 18.5], 0, { t0: i * .7 })));
  // gen: text-to-motion clips (tools/motion_gen.py + gen_bake.mjs) on real characters, one per beat, all on the same spot
  const GEN = [['cry_knees', 'worker'], ['cry_knees', 'suitwoman'], ['get_up', 'adventurer'], ['kneel_pickup', 'farmer'], ['stagger', 'businessman'], ['sneak', 'woman2'], ['point', 'casualman']]
    .map(([c, k], i) => { const a = blinks(pose(s, k, 'Idle_Loop', [5, 0, 12.5], .5)); perform(a, [[0, c, .3, true]]); return [`gen${i}`, a]; });
  // chained clips: each starts where the last one ended (place + facing)
  [['worker', [[0, 'stagger'], [2.6, 'cry_knees', .5]]], ['woman2', [[0, 'sneak'], [2.5, 'turn_around', .5], [5.4, 'sneak', .5]]], ['adventurer', [[0, 'get_up'], [3.8, 'Idle_Talking_Loop', .6]]]]
    .forEach(([k, seq], i) => { const a = pose(s, k, 'Idle_Loop', [5, 0, 12.5], .5); perform(a, seq); GEN.push([`chain${i}`, a]); });
  { // generated clips with the rest of the engine: full chain | turn, then walkPath | turn, then gaze + reach + give | puppet (the arm stops at the pillar)
    const G = [5, 0, 12.5], at = (k, c, p = G, y = .5) => blinks(pose(s, k, c, p, y)), add = (i, ...as) => as.forEach(a => GEN.push([`combo${i}`, a.g ? a : { g: a }]));
    const c0 = at('worker', 'Idle_Loop'); perform(c0, [[0, 'stagger'], [2.6, 'cry_knees', .5], [6.4, 'stand_up', .5], [10.2, 'Idle_Loop', .5]]); add(0, c0);
    const c1 = at('suitwoman', 'Idle_Loop'); perform(c1, [[0, 'turn_around'], [2.7, 'Idle_Loop', .5]]); walkPath(c1, [[5, 0, 12.5], [5.3, 0, 11], [6.2, 0, 9.8]], { at: 3.4, v: 1.1, face: [5, 18], avoid: false }); add(1, c1);
    const c2 = at('casualman', 'Idle_Loop'); perform(c2, [[0, 'turn_around'], [2.7, 'Idle_Loop', .5]]);
    const B = at('farmer', 'Idle_Loop', [4.74, 0, 11.42], .15), bx = M(new THREE.BoxGeometry(.16, .16, .16), std({ color: '#e8c020', roughness: .6 }), [4.62, .68, 11.78], s); add(2, c2, B, bx);
    gaze(c2, B.o.getObjectByName('Head')); gaze(B, c2.o.getObjectByName('Head')); pass(bx, B, c2, 4.5);
    const PG = physics(s, { beats: ['combo3'] }), c3 = at('casualman', 'Idle_Loop'); perform(c3, [[0, 'point']]); PG.puppet(c3);
    const c4 = at('casualman', 'Idle_Loop', [6.6, 0, 12.5]); c4.mixer.noSolid = true; perform(c4, [[0, 'point']]); // the twin without puppet
    [[c3, 0], [c4, 1.6]].forEach(([a, dx]) => add(3, a, M(new THREE.BoxGeometry(.25, 1.7, .25), PIL, [5.11 + dx, .85, 13.02], s)));
  }
  { // solid: walks into a wall (the body stops, with and without physics side by side) | a cup held through a generated clip | finger poses on an idle body
    const at = (k, c, p, y = .5) => blinks(pose(s, k, c, p, y)), add = (i, ...as) => as.forEach(a => GEN.push([`solid${i}`, a.g ? a : { g: a }]));
    const wall = p => { const w = M(new THREE.BoxGeometry(1.7, 2, .1), PIL, [p[0] + .48, 1, p[2] + .88], s); w.rotation.y = .5; return w; };
    const a0 = at('woman2', 'Idle_Loop', [5, 0, 12.5]); perform(a0, [[0, 'sneak']]); const b0 = at('woman2', 'Idle_Loop', [7.2, 0, 11.3]); b0.mixer.noSolid = true; perform(b0, [[0, 'sneak']]); add(0, a0, wall([5, 0, 12.5]), b0, wall([7.2, 0, 11.3]));
    const a1 = at('farmer', 'Idle_Loop', [5, 0, 12.5]); perform(a1, [[0, 'Idle_Loop']]); hands(a1, [[.4, 'R', 'fist'], [1.2, 'R', 'point'], [2, 'R', 'spread'], [2.8, 'R', null], [.4, 'L', 'flat'], [2, 'L', 'tense']]); add(1, a1);
  }
  // path: a woman walks an S-curve, slows, stops and turns to the camera
  const strider = blinks(pose(s, 'woman2', 'Walk', [-3, 0, 9], 0)); walkPath(strider, [[-3, 0, 9], [-1.5, 0, 7.6], [.3, 0, 9.6], [2, 0, 8.4]], { at: .4, v: 1.2, face: [2, 14] });
  // avoidance test: a man walks straight at her, and a crate sits on her curve; both paths bend around (walkPath avoid, _rig.js)
  const comer = pose(s, 'casualman', 'Walk', [2.4, 0, 8.7], 0); walkPath(comer, [[2.4, 0, 8.7], [-.4, 0, 8.7], [-3.4, 0, 8.4]], { at: .6, v: 1.3 });
  ph(s, 'wooden_crate_01', [-.7, 0, 8.55], .3, .5);
  // carry: a worker walks a curve with a crate in both hands; the farmer picks a box up off the ground
  const crate = ph(s, 'wooden_crate_02', [0, 0, 0], 0, .45), box = ph(s, 'wooden_crate_01', [-5.3, 0, 10.3], .3, .35);
  const porter = pose(s, 'worker', 'Walk', [-7.4, 0, 13.4], 0); walkPath(porter, [[-7.4, 0, 13.4], [-5.8, 0, 12.6], [-4.3, 0, 13.3], [-2.6, 0, 12.7]], { clip: 'Walk_Carry_Loop', v: 1, at: .2 });
  handle(porter, crate, [[0, 'both']], { snap: [0, -.05, .22] });
  const picker = pose(s, 'farmer', 'Idle_Loop', [-5.3, 0, 9.75], 0); perform(picker, [[0, 'Idle_Loop'], [.4, 'Farm_Harvest', .25], [2.9, 'Idle_Loop', .4]]);
  handle(picker, box, [[1.2, 'R']], { snap: [0, -.21, 0], upright: true, under: ph(s, 'wooden_crate_02', [0, 0, 0], .2) }); // grab at the lowest reach (.8 s into Farm_Harvest); crate as the support
  const flash = new THREE.PointLight('#ffb060', 0, 30, 1.4); flash.position.set(-3.6, 1.5, -3.2); s.add(flash);
  anim.push((t, sh = {}) => {
    const b = sh.beat || 'talk', lt = sh.lt || 0;
    GEN.forEach(([k, a]) => { a.g.visible = b === k; });
    walker.g.position.x = b === 'walk' ? -5 + 1.3 * lt : -5;
    flash.intensity = b === 'blast' && lt > .8 ? 60 * Math.exp(-5 * (lt - .8)) : 0;
  });
  anim.push(motes(s, 160, [-8, .3, -6, 8, 4, 6], '#ffd8b0', .02, .04, 23, .5));
  // sun shafts through the poplars (from the sun side, DAY light at [-14, 16, -6])
  const sun = v3(-14, 16, -6).normalize();
  [[-1.6, -1.8, .5], [.1, -2.2, .6], [1.5, -1.6, .45]].forEach(([x, z, r]) => shaft(s, v3(x, 0, z).addScaledVector(sun, 9).toArray(), [x, 0, z], { r0: r * .5, r1: r, k: .22, dust: 300 }));
  return { scene: s, anim, marks: { walker: walker.g, lantern, talker: talker.g },
    cams: {
      talk: { t: [-.15, 1, .1], hh: 1.75, elev: 6, yaw: 8, lens: 85, dof: 2, focus: [.3, .4, 1.6] },
      walk: { t: [0, 1, 3.4], hh: 1.9, elev: 8, yaw: -20, lens: 35, dof: 1.4 },
      vertigo: { t: [5, 1.2, 1], hh: 1.6, elev: 4, yaw: 30, lens: 85, dof: 1.2 },
      lineup: { t: [0, .9, 16], hh: 3.3, elev: 4, yaw: 0, lens: 50, dof: .3 }, lineup2: { t: [1.2, .6, 16], hh: 1.4, elev: 12, yaw: 30, lens: 50, dof: .3 }, path: { t: [-.3, .8, 8.6], hh: 3.2, elev: 22, yaw: 0, lens: 35, dof: .5 }, carry: { t: [-4.6, .9, 11.2], hh: 2.2, elev: 10, yaw: 20, lens: 35, dof: .6 }, castM: { t: [-2.86, .95, 18.5], hh: 2.5, elev: 3, yaw: 0, lens: 35, dof: .2 }, castF: { t: [2.34, .95, 18.5], hh: 2.5, elev: 3, yaw: 0, lens: 35, dof: .2 },
      blast: { t: [-5.9, .8, -.3], hh: 2.6, elev: 10, yaw: 35, lens: 28, dof: 1.2, roll: 6 },
      gen: { t: [5, .75, 12.5], hh: 2.2, elev: 10, yaw: 20, lens: 35, dof: .2 },
      cryface: { t: [5, .95, 12.85], hh: .85, elev: 8, yaw: 24, lens: 50, dof: .1 }, crydown: { t: [5, .55, 12.8], hh: 1.1, elev: 8, yaw: 24, lens: 50, dof: .1 }, solid: { t: [6.3, .95, 12.4], hh: 2.9, elev: 12, yaw: 100, lens: 35, dof: .1 }, handcam: { t: [4.75, .88, 12.75], hh: .42, elev: 6, yaw: 5, lens: 85, dof: .1 },
      gen3: { t: [5.9, 1.3, 12.8], hh: 1.7, elev: 60, yaw: 20, lens: 35, dof: 0 },
      gen2: { t: [5, 1, 12.1], hh: 1.9, elev: 8, yaw: 118, lens: 35, dof: .2 },
      puppet: { t: [10, 1, 6], hh: 3, elev: 8, yaw: 0, lens: 50, dof: .2 },
      tumble: { t: [6, .6, -6], hh: 2.2, elev: 12, yaw: 30, lens: 35, dof: .8 },
    },
    amb: { wind: .35, fire: .3 }, post: { exposure: 1.05, ao: 1.1, bloom: [.4, .5, .9], grade: G({ tint: [1.06, .98, .9], sat: 1, contrast: 1.08, vignette: .55 }) } };
}
Object.assign(STORY_SETS, { rigtest: setRigtest });
