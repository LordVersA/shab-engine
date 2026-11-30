// Rig + lens upgrades. Everything is a pure function of time,
// because Remotion renders frames out of order: no springs, no history, no mixer.update(delta) accumulation.
import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { AS, D, fit } from './toolkit.js';
import { physics, solidAdd } from './phys.js';
import { H, W, rng, v3 } from './util.js';

export const sat = x => Math.min(1, Math.max(0, x)), smooth = x => (x = sat(x), x * x * (3 - 2 * x));
export const EASE = { inout: smooth, in: x => x * x, out: x => 1 - (1 - x) * (1 - x), linear: x => x };
// focal length (mm) -> vertical FOV: Super35 (24.9 mm) shot vertical for 9:16
export const LENS = mm => 2 * Math.atan(12.45 / mm) / D, MM = fov => 12.45 / Math.tan(fov * D / 2);
export const clipOf = (kind, name) => { const c = AS[kind].animations.find(c => c.name.split('|').pop() === name); if (!c) throw new Error(`${kind}: no clip ${name}`); return c; };

// cast: every Quaternius character -> rig family (m / f bind pose), which picks the retargeted UAL clips (tools/ual_bake.mjs).
// New ones (Poly Pizza, CC0): businessman casualman worker punkman swat | woman2 suitwoman soldierwoman punkwoman adventurerwoman
export const CAST = { adventurer: 'm', king: 'm', farmer: 'm', businessman: 'm', casualman: 'm', worker: 'm', punkman: 'm', swat: 'm',
  woman: 'f', hooded: 'f', woman2: 'f', suitwoman: 'f', soldierwoman: 'f', punkwoman: 'f', adventurerwoman: 'f' };
// Quaternius characters ship every material as 40% metal, roughness ~.3: cloth and skin shine like chrome (and sparkle).
// Real values per material, once at load (clones share these materials).
export function matte(scene) {
  scene.traverse(m => { if (!m.isMesh) return; const x = m.material, n = x.name;
    if (/Metal|Gold/.test(n)) { x.metalness = .85; x.roughness = .4; }
    else if (/^Eye$|Black$/.test(n) && /Head/.test(m.name)) { x.metalness = 0; x.roughness = .35; }
    else { x.metalness = 0; x.roughness = /Skin/.test(n) ? .62 : /Hair|Eyebrows/.test(n) ? .7 : .88; } });
}
// perform(a, [[at, clip, fade = .35, once, speed], ...]): play clips one after another (inertialized switch over `fade` s); `at` = seconds into the shot.
// once = hold the clip's last frame (Death01, Sitting_Enter...). Clips: the actor's own + the UAL library (models/ual).
export function perform(a, seq) {
  const m = a.mixer; m.stopAllAction();
  m.seq = seq.map(([at, clip, fade = .35, once, speed]) => { const c = clipOf(a.kind, clip), act = m.clipAction(c); act.play(); return { at, act, fade, dur: c.duration, once: once ?? !!c.root, speed, root: c.root }; });
  if (m.seq.some(q => q.root)) { chain(a, m); const s = sceneOf(a.g); if (s.isScene && !m.noSolid) { const P = s.userData.solidP ||= physics(s); P.auto = true; solidAdd(P, m); } } else m.frames = null;
  return a;
}
// generated clips (tools/gen_bake.mjs) travel and turn: each clip starts where the one before it was at the switch (place + facing).
// frames[k] = where the model sits inside a.g during clip k [x, z, yaw]; fixed per clip, so still a pure function of time. a.g itself does not move:
// to follow the person use a bone (a.o.getObjectByName('Body')).
export const rootAt = (q, u) => { if (!q.root) return [0, 0, 0]; const n = q.root.length / 3 - 1, x = sat(u / q.dur) * n, i = Math.min(n - 1, Math.floor(x)), f = x - i, g = k => q.root[i * 3 + k], h = k => q.root[i * 3 + 3 + k];
  return [g(0) + (h(0) - g(0)) * f, g(1) + (h(1) - g(1)) * f, g(2) + Math.atan2(Math.sin(h(2) - g(2)), Math.cos(h(2) - g(2))) * f]; };
export const spin = (x, z, a) => [x * Math.cos(a) + z * Math.sin(a), z * Math.cos(a) - x * Math.sin(a)];
export function chain(a, m) {
  const o = a.o, s = o.scale.x, B = n => o.getObjectByName(n), at = n => o.worldToLocal(B(n).getWorldPosition(new THREE.Vector3())); m.frames = [[0, 0, 0]];
  const pose = (t, k) => { m.frames[k] ||= [0, 0, 0]; seqRaw(m, t, k); o.updateWorldMatrix(true, true); const [b, l, r] = ['Body', 'FootL', 'FootR'].map(at); return { b, f: l.clone().add(r).multiplyScalar(.5), up: b.y - Math.min(l.y, r.y) }; };
  for (let k = 1; k < m.seq.length; k++) {
    const p = m.seq[k - 1], q = m.seq[k], F = m.frames[k - 1], u = Math.max(0, q.at - p.at) * (p.speed ?? m.speed) + m.t0, e = rootAt(p, p.once ? Math.min(u, p.dur - .02) : u % p.dur), b = rootAt(q, m.t0);
    const P = pose(q.at, k - 1), Q = pose(q.at, k), stand = q.stand = Math.min(P.up, Q.up) > .7 * Math.max(P.up, Q.up), A = stand ? P.f : P.b, C = stand ? Q.f : Q.b; // both standing (or both kneeling): the feet stay; else the hips
    const d = spin(A.x * s, A.z * s, F[2]), yaw = F[2] + e[2] - b[2], c = spin(C.x * s, C.z * s, yaw);
    m.frames[k] = [F[0] + d[0] - c[0], F[1] + d[1] - c[1], yaw];
  }
}
// gaze(a, target, k): turn neck + head toward a world point [x,y,z] / Object3D / fn(t) -> [x,y,z]; on top of the clip, max ~75°
export function gaze(a, target, k = .85) { a.mixer.gaze = { a, target, k, neck: a.o.getObjectByName('Neck'), head: a.o.getObjectByName('Head') }; return a; }
// blinks(a): the eyes close for 0.12 s every 2.5-5 s (eye material swapped to skin); seeded per actor
export const EYES = { adventurer: 'Eye', king: 'Eye', farmer: 'Eye', woman: 'Brown', hooded: 'Black' };
export function blinks(a, seed = Math.abs(a.g.position.x * 7.3 + a.g.position.z * 3.1)) {
  const lids = []; let skin;
  a.o.traverse(m => { if (!m.isMesh) return; if (m.material.name === 'Skin') skin ||= m.material.color;
    if (m.material.name === (EYES[a.kind] || 'Eye') && /Head/.test(m.parent?.name + m.name)) { m.material = m.material.clone(); lids.push(m.material); } });
  if (lids.length) a.mixer.blink = { lids, open: lids[0].color.clone(), skin: skin || new THREE.Color('#d8a080'), seed };
  return a;
}
// stride(a, v, clip): set the clip speed so the feet match a ground speed of v m/s (no foot sliding)
export const GAIT = {};
export function gait(kind, clip) {
  const key = kind + clip; if (GAIT[key]) return GAIT[key];
  const o = cloneSkinned(AS[kind].scene); o.scale.setScalar(1.75 * fit(kind)); const mx = new THREE.AnimationMixer(o), c = clipOf(kind, clip); mx.clipAction(c).play();
  const foot = o.getObjectByName('FootL'), N = 60, P = [];
  for (let i = 0; i <= N; i++) { mx.setTime(c.duration * i / N); o.updateMatrixWorld(true); P.push(foot.getWorldPosition(v3(0, 0, 0))); }
  const ymin = Math.min(...P.map(p => p.y)); let v = 0, n = 0; // foot speed while planted (lowest 1.5 cm) = ground speed
  for (let i = 1; i <= N; i++) if (P[i].y < ymin + .015 && P[i - 1].y < ymin + .015) { v += Math.hypot(P[i].x - P[i - 1].x, P[i].z - P[i - 1].z) / (c.duration / N); n++; }
  return GAIT[key] = n ? v / n : 1;
}
export const stride = (a, v, clip = 'Walk') => { a.mixer.speed = v / gait(a.kind, clip); return a; };

// per frame, for every mixer (draw): clip sequence or plain loop, then gaze + blink on top
export const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3(), _f = new THREE.Vector3(), I = new THREE.Quaternion();
export function gazePose(m, t, sh) { const g = m.gaze;
  if (g && g.head) {
    g.pre = [g.neck, g.head].map(b => b && b.quaternion.clone());
    const A = g.a.g; A.updateMatrixWorld(true);
    const tp = typeof g.target === 'function' ? v3(...g.target(t, sh)) : g.target.isObject3D ? g.target.getWorldPosition(v3(0, 0, 0)) : v3(...g.target);
    const hp = g.head.getWorldPosition(_v), to = tp.sub(hp).normalize(), fwd = _f.set(0, 0, 1).applyQuaternion((m.frames ? g.a.o : A).getWorldQuaternion(_q)).normalize();
    const full = new THREE.Quaternion().setFromUnitVectors(fwd, to), ang = 2 * Math.acos(Math.min(1, Math.abs(full.w)));
    if (ang > 75 * D) full.slerpQuaternions(I, full, 75 * D / ang);
    for (const [b, k] of [[g.neck, .4], [g.head, .6]]) { if (!b) continue; b.updateMatrixWorld(true);
      const dq = _q2.slerpQuaternions(I, full, k * g.k), wq = dq.multiply(b.getWorldQuaternion(new THREE.Quaternion()));
      b.quaternion.copy(b.parent.getWorldQuaternion(_q).invert().multiply(wq)); b.updateMatrixWorld(true); }
  }
}
export function poseAt(m, t, lt) {
  if (m.pre) { m.pre.forEach(([b, q, p]) => { b.quaternion.copy(q); b.position.copy(p); }); m.pre = null; } // undo last inertia offset (mixer skips unchanged bones)
  if (m.path?.after) { // perform, then walkPath: the clips until `at`, then the walk, blended from the pose they left
    const P = m.path, g = P.g, o = m.getRoot(), seq = x => { g.position.copy(P.after.p); g.quaternion.copy(P.after.q); for (const c of [P.w, P.id]) { c.enabled = false; c.weight = 0; } inertialEnd(m, x); };
    if (lt < P.at) { g.position.copy(P.after.p); g.quaternion.copy(P.after.q); for (const c of [P.w, P.id]) { c.enabled = false; c.weight = 0; } return inertial(m, lt); }
    return blend(m, P.after, .5, lt - P.at, () => seq(P.at), u => { for (const c of m.seq) { c.act.enabled = false; c.act.weight = 0; } o.position.x = o.position.z = o.rotation.y = 0; pathPose(m, t - lt + P.at + u, P.at + u); g.updateMatrix(); o.updateMatrix(); }, true);
  }
  if (m.path) return pathPose(m, t, lt);
  if (!m.seq) m.setTime(m.hold ?? (t + m.t0) * m.speed);
  else inertial(m, lt);
}
// clip changes by inertialization (as in Gears of War / Unreal) instead of a crossfade: switch to the new clip at once, then fade out
// the difference between the old pose and the new one over `fade` s with a smootherstep: no half-half mush, no pop.
// The difference is measured once at the switch moment (cached), so it stays a pure function of time.
export function seqRaw(m, lt, k) {
  if (m.frames) { const o = m.getRoot(), F = m.frames[k]; o.position.x = F[0]; o.position.z = F[1]; o.rotation.y = F[2]; o.updateMatrix(); }
  const q = m.seq[k], u = Math.max(0, lt - q.at) * (q.speed ?? m.speed) + m.t0;
  for (const p of m.seq) { p.act.enabled = false; p.act.weight = 0; } // all off first: a clip used twice in a sequence is one shared action
  q.act.enabled = true; q.act.weight = 1; q.act.time = q.once ? Math.min(u, q.dur - .02) : u % q.dur;
  m.update(0);
}
export const inertialEnd = (m, lt) => seqRaw(m, lt, Math.max(0, m.seq.findLastIndex(q => lt >= q.at))); // the clip alone, no fade
export function inertial(m, lt) {
  const k = Math.max(0, m.seq.findLastIndex(q => lt >= q.at)), q = m.seq[k];
  if (!k) return seqRaw(m, lt, k);
  blend(m, q, Math.max(.25, q.fade), lt - q.at, () => seqRaw(m, q.at, k - 1), u => seqRaw(m, q.at + u, k), m.frames && q.stand);
}
// inertialize from oldPose() to newPose(u) over T s. q caches the pose difference (fixed per switch). step: standing feet don't slide to the new stance:
// each stays where it was, then lifts and steps to its new place, one after the other.
export function blend(m, q, T, u, oldPose, newPose, step) {
  const TS = step ? Math.max(T, .7) : T; if (u >= TS) return newPose(u);
  m.bones ||= (() => { const B = []; m.getRoot().traverse(o => o.isBone && B.push(o)); return B; })();
  const o = m.getRoot(), mat = () => { const g = o.parent; g.updateMatrix(); o.updateMatrix(); return g.matrix.clone().multiply(o.matrix); }, wpos = b => b.getWorldPosition(new THREE.Vector3());
  const legs = ['L', 'R'].map(x => ['UpperLeg', 'LowerLeg', 'Foot'].map(n => o.getObjectByName(n + x)));
  if (!q.off) { // pose difference at the switch: old clip - new clip, per bone (local)
    oldPose(); const old = m.bones.map(b => [b.quaternion.clone(), b.position.clone()]);
    if (step) { o.updateWorldMatrix(true, true); q.feet = legs.map(l => wpos(l[2])); q.tips = legs.map(([, l, f]) => l.worldToLocal(wpos(f))); }
    if (m.frames) { // the model moves to its new frame at the switch: write the old pose's top bones (Body, feet) in that frame, so nothing jumps
      const M0 = mat(), top = m.bones.filter(b => b.parent.isBone && !b.parent.parent.isBone);
      const Xs = top.map(b => { const X = new THREE.Matrix4(); for (let p = b.parent; p !== o; p = p.parent) { p.updateMatrix(); X.premultiply(p.matrix); } return X; }); // the old clip's Root: the blend starts from it
      newPose(0); const M1 = mat();
      for (const [j, b] of top.entries()) { const X = Xs[j];
        const i = m.bones.indexOf(b), L = M1.clone().multiply(X).invert().multiply(M0.clone().multiply(X)).multiply(new THREE.Matrix4().compose(old[i][1], old[i][0], b.scale)); L.decompose(old[i][1], old[i][0], new THREE.Vector3()); }
    }
    newPose(0); q.off = m.bones.map((b, i) => [b, old[i][0].multiply(b.quaternion.clone().invert()), old[i][1].sub(b.position)]);
    if (step) { o.updateWorldMatrix(true, true); const d = legs.map((l, i) => wpos(l[2]).distanceTo(q.feet[i])); q.first = d[0] > d[1] ? 0 : 1; }
  }
  newPose(u);
  const x = sat(u / T), d = 1 - x * x * x * (x * (6 * x - 15) + 10); // smootherstep
  m.pre = q.off.map(([b]) => [b, b.quaternion.clone(), b.position.clone()]); let to;
  if (step) { o.updateWorldMatrix(true, true); to = legs.map(([, l, f]) => [wpos(f), l.worldToLocal(wpos(f))]); }
  for (const [b, dq, dp] of q.off) { b.quaternion.premultiply(_q.slerpQuaternions(I, dq, d)); b.position.addScaledVector(dp, d); }
  if (!step) return;
  o.updateWorldMatrix(true, true); const fwd = new THREE.Vector3(0, 0, 1).transformDirection(o.matrixWorld), H = { mods: [] }; // H: ik2's undo list goes nowhere, m.pre already restores every bone
  legs.forEach(([a, l, f], i) => { const w = sat((u / TS - (i === q.first ? 0 : .5)) / .5), e = w * w * (3 - 2 * w), g = q.feet[i].clone().lerp(to[i][0], e), gap = q.feet[i].distanceTo(to[i][0]);
    g.y += Math.sin(Math.PI * w) ** 2 * Math.min(.07, gap * .25); ik2(H, a, l, f, g, fwd, true, q.tips[i].clone().lerp(to[i][1], sat(u / TS))); });
}
export function drive(m, t, sh = {}) {
  const lt = sh.lt || 0, sw = m.sway, g = m.gaze;
  // three's mixer skips bones whose clip value didn't change since its last write, so undo last frame's gaze first (else it stacks -> head jitter)
  if (g?.pre) [g.neck, g.head].forEach((b, i) => b && b.quaternion.copy(g.pre[i]));
  unmod(m); // and last frame's fingers / foot IK / reach
  const guard = guardAt(m, t, sh); // hands vs own body: looks at the moments around t, so before the pose of t itself
  if (sw) { // secondary motion: where head + chest were a moment ago (pure function of t: re-pose the past, no history)
    sw.a.g.updateMatrixWorld(true); const past = sw.bones.map(() => v3(0, 0, 0));
    SWAY_LAG.forEach(([dt, w]) => { poseAt(m, t - dt, lt - dt); sw.a.o.updateMatrixWorld(true); sw.bones.forEach((b, i) => past[i].addScaledVector(b.getWorldPosition(_v), w)); });
    poseAt(m, t, lt); sw.a.o.updateMatrixWorld(true);
    sw.bones.forEach((b, i) => { const now = b.getWorldPosition(_v), off = past[i].sub(now); off.y *= .5; if (off.length() > .08) off.setLength(.08);
      for (const u of sw.U[i]) { u.swayOff.value.copy(off).multiplyScalar(u.k); u.swayT.value = t; } });
    sw.U.flat().forEach(u => { u.swayPiv.value.copy(sw.bones[u.bi].getWorldPosition(_v)).add(v3(0, u.up, 0)); });
  } else poseAt(m, t, lt);
  if (m.props) props(m, t, lt);
  fingers(m, lt, t);
  if (guard) { guardApply(m, guard); if (m.props) props(m, t, lt); }
  if (m.feet) { feetPose(m); if (m.props) props(m, t, lt); } // held objects follow the lowered hips (offsets cached: no re-pose)
  if (m.post) m.post(m, t, lt); // per-actor pose fix after the clip (e.g. IK a chair-sit pose's legs out flat on the ground)
  gazePose(m, t, sh);
  const bl = m.blink;
  if (bl) { const P = 2.5 + (bl.seed * 1.7) % 2.5, shut = (t + bl.seed) % P < .12; bl.lids.forEach(l => l.color.copy(shut ? bl.skin : bl.open)); }
}

// sway(a): hair tips + backpacks trail the head/chest motion (lagged spring look) and move a little in the wind.
// The models have no hair/cloth bones, so it is done in the vertex shader on those materials.
export const SWAY_LAG = [[.06, .5], [.12, .32], [.2, .18]]; // seconds back, weight
export let SWAY_ID = 0;
export function sway(a) {
  const head = a.o.getObjectByName('Head'), chest = a.o.getObjectByName('Chest'); if (!head || !chest) return a;
  const U = [[], []], h = a.g.scale.y * 1.75; // character height-ish (metres)
  a.o.traverse(m => {
    if (!m.isMesh) return;
    const hair = /Hair/.test(m.material.name), pack = /Backpack|Cape|Cloak/.test(m.name);
    if (!hair && !pack) return;
    const u = { swayOff: { value: v3(0, 0, 0) }, swayPiv: { value: v3(0, 0, 0) }, swayR: { value: .14 * h / 1.75 }, swayRigid: { value: pack ? .55 : 0 }, swayT: { value: 0 },
      k: hair ? 2 : .9, bi: hair ? 0 : 1, up: hair ? .2 * h / 1.75 : 0 };
    m.material = m.material.clone(); const id = ++SWAY_ID; m.material.customProgramCacheKey = () => 'sway' + id;
    m.material.onBeforeCompile = sh => { Object.assign(sh.uniforms, u);
      sh.vertexShader = 'uniform vec3 swayOff, swayPiv; uniform float swayR, swayRigid, swayT;\n' + sh.vertexShader.replace('#include <skinning_vertex>', `#include <skinning_vertex>
        { vec4 wp = modelMatrix * vec4(transformed, 1.); float w = swayRigid > 0. ? swayRigid : smoothstep(.03, swayR, distance(wp.xyz, swayPiv));
          vec3 wind = vec3(sin(swayT * 2.3 + wp.y * 4.) * .7 + sin(swayT * 5.1 + wp.x * 9.) * .3, 0., cos(swayT * 1.9 + wp.y * 3.) * .6) * .008;
          wp.xyz += (swayOff + wind * (1. - swayRigid)) * w; transformed = (inverse(modelMatrix) * wp).xyz; }`); };
    U[u.bi].push(u);
  });
  if (U[0].length + U[1].length) a.mixer.sway = { a, bones: [head, chest], U };
  return a;
}

// walkPath(a, [[x,y,z], ...], { v, at, clip, idle, acc, face }): walk a smooth curve through the points, starting `at` s into the shot.
// Speeds up / slows down over `acc` s, turns along the curve, blends walk -> idle when stopped; the walk clip advances with the
// distance covered (clip time = distance / its foot speed), so feet never slide. face: yaw (rad) or [x,z] to turn to after arriving.
export function walkPath(a, pts, { v = 1.3, at = 0, clip = 'Walk', idle = 'Idle_Loop', acc = .6, face, avoid = true } = {}) {
  const mx = a.mixer, after = mx.frames && { p: a.g.position.clone(), q: a.g.quaternion.clone() };
  if (after) { inertialEnd(mx, at); a.g.updateMatrixWorld(true); const b = a.o.getObjectByName('Body').getWorldPosition(v3(0, 0, 0)); pts = [[b.x, pts[0][1], b.z], ...pts.slice(1)]; } // after generated clips the path starts where they left the person
  const cur = new THREE.CatmullRomCurve3(pts.map(p => v3(...p))), L = cur.getLength(), T = L / v + acc, S = [0], N = Math.ceil(T * 120) + 1;
  for (let i = 1; i < N; i++) { const u = i / 120; S[i] = S[i - 1] + smooth(u / acc) * smooth((T - u) / acc) / 120; }
  const m = a.mixer, w = m.clipAction(clipOf(a.kind, clip)), id = m.clipAction(clipOf(a.kind, idle)); if (!after) m.stopAllAction(); w.play(); id.play();
  m.path = { cur, L, T, S, k: L / S[N - 1], at, acc, w, id, gv: gait(a.kind, clip), face, g: a.g, avoid, after };
  return a;
}
// where the path puts the walker at lt (no avoidance): distance along, point, tangent, walk weight
export function pathAt(P, lt) {
  const u = Math.max(0, Math.min(P.T, lt - P.at)), s = P.S[Math.min(P.S.length - 1, Math.round(u * 120))] * P.k, x = sat(s / P.L);
  return { u, s, p: P.cur.getPointAt(x), d: P.cur.getTangentAt(x), run: smooth(u / P.acc) * smooth((P.T - u) / P.acc) };
}
// avoidance, solved once per scene over the whole time line (pure function of time): walkers keep 60 cm apart, step around people
// standing still and around props in the way. The offsets are smoothed over ~.5 s so a path bends early instead of jumping.
export const AV_HZ = 30, AV_R = .6;
export function walkAvoid(scene) {
  const mix = scene.userData.mix || [], W = mix.filter(m => m.path && m.path.avoid), own = new Set(); mix.forEach(m => { m.getRoot().traverse(o => own.add(o)); (m.props || []).forEach(P => P.obj.traverse(o => own.add(o))); }); // carried things are not obstacles
  W.forEach(m => m.path.off = []); if (!W.length) return;
  const still = mix.filter(m => !m.path).map(m => { const g = m.getRoot().parent || m.getRoot(); return g.getWorldPosition(v3(0, 0, 0)); });
  const boxes = []; scene.updateMatrixWorld(true);
  scene.traverse(o => { if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || own.has(o) || o.material.transparent || o.material.isMeshBasicMaterial) return;
    o.geometry.boundingBox || o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld), z = b.getSize(v3(0, 0, 0));
    if ((z.x > 2.5 && z.z > 2.5) || b.max.y < .25 || b.min.y > 1.5) return; boxes.push(b.expandByVector(v3(.25, 0, .25))); }); // floors / rooms / overhead: no
  const N = Math.ceil(Math.max(...W.map(m => m.path.at + m.path.T + 1)) * AV_HZ) + 1, base = W.map(m => Array.from({ length: N }, (_, i) => pathAt(m.path, i / AV_HZ).p));
  const off = W.map(() => Array.from({ length: N }, () => v3(0, 0, 0)));
  const B = boxes.filter(b => !base.some(P => b.containsPoint(P[0].clone().setY((b.min.y + b.max.y) / 2)))), /* a walker starting inside a box: not an obstacle */ smoothOff = () => off.forEach(O => { for (let pass = 0; pass < 2; pass++) { const c = O.map(v => v.clone()); for (let i = 0; i < N; i++) { const a = Math.max(0, i - 7), e = Math.min(N - 1, i + 7); O[i].set(0, 0, 0); for (let j = a; j <= e; j++) O[i].add(c[j]); O[i].divideScalar(e - a + 1); } } });
  for (let it = 0; it < 8; it++) {
    for (let i = 0; i < N; i++) { const q = W.map((_, k) => base[k][i].clone().add(off[k][i]).setY(0));
      for (let k = 0; k < W.length; k++) {
        for (let j = k + 1; j < W.length; j++) { const d = q[k].clone().sub(q[j]), l = d.length(); if (l >= AV_R) continue;
          if (l < 1e-4) d.set(1, 0, 0); else d.divideScalar(l); const push = (AV_R - l) * .5; off[k][i].addScaledVector(d, push); off[j][i].addScaledVector(d, -push); }
        for (const p of still) { const d = q[k].clone().sub(p.clone().setY(0)), l = d.length(); if (l < AV_R && l > 1e-4) off[k][i].addScaledVector(d.divideScalar(l), AV_R - l); }
        for (const b of B) { const p = q[k]; if (p.x < b.min.x || p.x > b.max.x || p.z < b.min.z || p.z > b.max.z) continue; // out the nearest side
          const e = [[b.min.x - p.x, 0], [b.max.x - p.x, 0], [0, b.min.z - p.z], [0, b.max.z - p.z]].sort((x, y) => Math.hypot(...x) - Math.hypot(...y))[0]; off[k][i].x += e[0]; off[k][i].z += e[1]; }
      } }
    smoothOff();
  }
  W.forEach((m, k) => m.path.off = off[k]);
}
export const offAt = (P, lt) => { const O = P.off; if (!O || !O.length) return v3(0, 0, 0); const x = Math.max(0, Math.min(O.length - 1.001, lt * AV_HZ)), i = Math.floor(x); return O[i].clone().lerp(O[i + 1], x - i); };
export function pathPose(m, t, lt) {
  const P = m.path; if (P.avoid && !P.off) walkAvoid(sceneOf(P.g));
  const A = pathAt(P, lt), u = A.u, s = A.s, run = A.run, p = A.p.clone().add(offAt(P, lt)), d = A.d.clone();
  if (P.off?.length) { const dv = offAt(P, lt + .05).sub(offAt(P, lt - .05)).divideScalar(.1), sp = Math.max(.05, A.run * P.L / P.T); d.multiplyScalar(sp).addScaledVector(dv, run).normalize(); } // face along the bent path
  let yaw = Math.atan2(d.x, d.z);
  if (P.face != null && lt - P.at > P.T - P.acc) { // arrived: turn in place toward `face`
    const f = typeof P.face === 'number' ? P.face : Math.atan2(P.face[0] - p.x, P.face[1] - p.z); let dy = f - yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    yaw += dy * smooth((lt - P.at - (P.T - P.acc)) / .8); }
  P.g.position.copy(p); P.g.rotation.set(0, yaw, 0);
  P.w.enabled = P.id.enabled = true; P.w.weight = run; P.id.weight = 1 - run;
  P.w.time = (s / P.gv) % P.w.getClip().duration; P.id.time = (t + m.t0) % P.id.getClip().duration; m.update(0);
}

// handle(a, obj, [[at, 'R' | 'L' | 'both' | null], ...]): from `at` (s into the shot) the object rides in that hand (both = between the
// hands, turned with the chest); null = let go, it stays where it was. obj sits in the scene where you placed it until the first grab.
// Pure function of time: the grip offsets are found by posing the actor at each grab moment (cached).
// snap: [x,y,z] metres from the wrist in world axes for one hand (y -.2 = hangs below the fingers); upright: keeps it level instead of turning with the wrist, in the chest frame for 'both' = the object waits exactly where the hand will be at the first grab (put a table / crate under it),
// so it is picked up without a jump; for carrying from the start grab at 0. under: an object (table, crate) moved below that spot.
export function handle(a, obj, seq, { snap, under, upright, grip = true } = {}) {
  if (grip) grips(a, lt => ({ R: holdW(seq, lt, 'R'), L: holdW(seq, lt, 'L') })); // fingers close on it (src: IK layer below)
  obj.updateMatrixWorld(true); (a.mixer.props ||= []).push({ a, obj, seq: [...seq].sort((x, y) => x[0] - y[0]), rest: obj.matrixWorld.clone(), snap, under, upright, cache: {} });
  return a;
}
export const handM = (a, h) => { const o = a.o; o.updateMatrixWorld(true); if (h !== 'both') { const w = o.getObjectByName('Wrist' + h); return new THREE.Matrix4().compose(w.getWorldPosition(v3(0, 0, 0)), w.getWorldQuaternion(new THREE.Quaternion()), v3(1, 1, 1)); }
  const l = o.getObjectByName('WristL').getWorldPosition(v3(0, 0, 0)), r = o.getObjectByName('WristR').getWorldPosition(v3(0, 0, 0));
  return new THREE.Matrix4().compose(l.add(r).multiplyScalar(.5), o.getObjectByName('Chest').getWorldQuaternion(new THREE.Quaternion()), v3(1, 1, 1)); };
export function props(m, t, lt) {
  const dt = t - lt; let moved = false;
  for (const P of m.props) { // per segment j: base[j] = object at the moment of seq[j]; off[j] = grip offset (hand^-1 * base)
    const key = dt.toFixed(4); if (P.cache[key]) continue; let rest = P.rest; const base = [rest], off = [], hp = [];
    P.seq.forEach(([at, h], j) => {
      if (h) { poseAt(m, at + dt, at); const H = handM(P.a, h);
        if (P.snap && !off.length) { const q = new THREE.Quaternion(), sc = v3(0, 0, 0); base[j].decompose(v3(0, 0, 0), q, sc); base[j] = new THREE.Matrix4().compose(h === 'both' ? v3(...P.snap).applyMatrix4(H) : v3(...P.snap).add(v3(0, 0, 0).setFromMatrixPosition(H)), q, sc); if (!j) rest = base[0]; }
        hp[j] = v3(0, 0, 0).setFromMatrixPosition(H); off[j] = H.invert().multiply(base[j]); }
      const nx = P.seq[j + 1]; if (!nx) return;
      if (h) { poseAt(m, nx[0] + dt, nx[0]); base[j + 1] = handM(P.a, h).multiply(off[j]); } else base[j + 1] = base[j];
    });
    P.cache[key] = { base, off, rest, hp }; moved = true;
    if (P.under) { const p = v3(0, 0, 0).setFromMatrixPosition(rest), u = P.under; u.position.set(p.x, 0, p.z); u.scale.setScalar(1); u.updateMatrixWorld(true);
      u.scale.setScalar(p.y / new THREE.Box3().setFromObject(u).max.y); } // support grows to meet the object's bottom
  }
  if (moved) poseAt(m, t, lt);
  for (const P of m.props) {
    const { base, off, rest, hp } = P.cache[dt.toFixed(4)], j = P.seq.findLastIndex(([at]) => lt >= at), h = j >= 0 && P.seq[j][1];
    let M = j < 0 ? rest : h ? handM(P.a, h).multiply(off[j]) : base[j];
    if (P.upright && h) { const q = new THREE.Quaternion(), sc = v3(0, 0, 0), p0 = v3(0, 0, 0); base[j].decompose(p0, q, sc); M = new THREE.Matrix4().compose(p0.sub(hp[j]).add(v3(0, 0, 0).setFromMatrixPosition(handM(P.a, h))), q, sc); } // hangs level from the hand (handle / bag / lantern)
    const o = P.obj; o.parent.updateMatrixWorld(true); new THREE.Matrix4().copy(o.parent.matrixWorld).invert().multiply(M).decompose(o.position, o.quaternion, o.scale);
  }
}

// physical depth of field: thin-lens circle of confusion in pixels (focal length mm, f-stop, Super35 24.9 mm frame height),
// gathered on a golden-angle spiral rotated per pixel (+ per motion-blur sample), so the rings melt into smooth discs
export const DOF_FS = `#include <common>
#include <packing>
uniform sampler2D tColor, tDepth; uniform float focalDepth, focalLength, fstop, znear, zfar, maxblur, seed; uniform vec2 res; varying vec2 vUv;
vec3 clip(vec3 c) { if (any(isnan(c)) || any(isinf(c))) return vec3(0.); float l = max(c.r, max(c.g, c.b)); return l > 8. ? c * 8. / l : c; } // NaN/Inf + firefly clamp: lone spikes would bloom into stars
float viewZ(vec2 uv) { float d = unpackRGBAToDepth(texture2D(tDepth, uv)); return znear * zfar / ((zfar - znear) * d - zfar) * -1.; }
float coc(vec2 uv) { float o = viewZ(uv) * 1000., d = focalDepth * 1000., f = focalLength; // mm
  return min(maxblur, f / fstop * abs(o - d) / o * f / (d - f) / 24.9 * res.y * .5); } // radius in px
void main() {
  float R = coc(vUv); vec3 c0 = clip(texture2D(tColor, vUv).rgb), nb = vec3(0.); vec2 px = 1. / res;
  for (int k = 0; k < 4; k++) { vec2 o = k == 0 ? vec2(px.x, 0.) : k == 1 ? vec2(-px.x, 0.) : k == 2 ? vec2(0., px.y) : vec2(0., -px.y); nb += clip(texture2D(tColor, vUv + o * 1.5).rgb) * .25; }
  float lc = max(c0.r, max(c0.g, c0.b)), ln = max(nb.r, max(nb.g, nb.b)); if (lc > 2. * ln + .6) c0 = nb; // a lone spike (specular aliasing) -> its neighbours
  if (R < .6) { gl_FragColor = vec4(c0, 1.); return; }
  float rot = fract(sin(dot(vUv * res, vec2(12.9898, 78.233)) + seed) * 43758.5453) * 6.2832; vec3 acc = c0; float wsum = 1.;
  for (int i = 0; i < TAPS; i++) {
    float r = sqrt((float(i) + .5) / float(TAPS)) * R, a = float(i) * 2.39996 + rot; vec2 uv = vUv + vec2(cos(a), sin(a)) * r / res;
    float w = smoothstep(r - 1.5, r + .5, coc(uv)); acc += clip(texture2D(tColor, uv).rgb) * w; wsum += w; }
  gl_FragColor = vec4(acc / wsum, 1.);
}`;
export class Bokeh2Pass extends Pass {
  constructor() {
    super(); this.scene = this.camera = null;
    this.depthRT = new THREE.WebGLRenderTarget(W, H, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, type: THREE.HalfFloatType });
    this.depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, blending: THREE.NoBlending });
    this.uniforms = { tColor: { value: null }, tDepth: { value: this.depthRT.texture }, focalDepth: { value: 10 }, focalLength: { value: 64 }, fstop: { value: 11 },
      znear: { value: .1 }, zfar: { value: 100 }, maxblur: { value: 36 }, seed: { value: 0 }, res: { value: new THREE.Vector2(W, H) } };
    this.fsQuad = new FullScreenQuad(new THREE.ShaderMaterial({ defines: { TAPS: 72 }, uniforms: this.uniforms,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: DOF_FS }));
  }
  render(renderer, writeBuffer, readBuffer) {
    const ac = renderer.autoClear, cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha();
    this.scene.overrideMaterial = this.depthMat; renderer.autoClear = false; renderer.setClearColor(0xffffff, 1);
    renderer.setRenderTarget(this.depthRT); renderer.clear(); renderer.render(this.scene, this.camera); this.scene.overrideMaterial = null;
    this.uniforms.tColor.value = readBuffer.texture; this.uniforms.znear.value = this.camera.near; this.uniforms.zfar.value = this.camera.far;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer); renderer.clear(); this.fsQuad.render(renderer);
    renderer.setClearColor(cc, ca); renderer.autoClear = ac;
  }
}

// ---- light shafts: shaft(s, from, to, { r0, r1, color, k, dust }) = a soft beam (window, gap in trees, lantern) with dust drifting in it.
// Additive cone on layer 2 (only the main render sees it, not the AO / DOF depth passes); moves only as a function of t.
export const FX_LAYER = 2, SHAFT_T = { value: 0 };
export const SHAFT_FS = `uniform vec3 color; uniform float k, t; varying vec3 vP, vN, vL; varying float vH;
void main() { float edge = pow(abs(dot(normalize(vN), normalize(-vP))), 2.); float a = atan(vL.x, vL.z);
  float streak = .6 + .4 * sin(a * 7. + t * .25) * sin(a * 13. - t * .17 + vL.y * .7);
  gl_FragColor = vec4(color * k * edge * streak * smoothstep(0., .3, vH) * (.3 + .7 * vH), 1.); }`;
export const DUST_VS = `uniform float t, L, r0, r1, px; attribute vec4 seed; varying float vB;
void main() { float h = fract(seed.x + sin(t * .07 + seed.w * 6.) * .03 - t * .004), a = seed.y * 6.2832 + t * (.05 + .1 * seed.z), r = mix(r1, r0, h) * sqrt(seed.z) * .9;
  vec3 p = vec3(cos(a) * r, (h - .5) * L, sin(a) * r) + vec3(sin(t * .9 + seed.w * 40.), sin(t * .7 + seed.x * 30.), cos(t * .8 + seed.y * 20.)) * .03;
  vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv;
  gl_PointSize = px * projectionMatrix[1][1] / -mv.z; vB = (1. - seed.z * .6) * (.55 + .45 * sin(t * 2. + seed.w * 50.)) * smoothstep(0., .2, h); }`;
export const DUST_FS = `uniform vec3 color; uniform float k; varying float vB;
void main() { float d = length(gl_PointCoord - .5); gl_FragColor = vec4(color * k * 4. * vB * smoothstep(.5, .1, d), 1.); }`;
export function shaft(s, from, to, { r0 = .25, r1 = 1, color = '#ffd7a0', k = .35, dust = 250 } = {}) {
  const A = v3(...from), B = v3(...to), L = A.distanceTo(B), col = new THREE.Color(color), add = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false };
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, L, 48, 1, true), new THREE.ShaderMaterial({ ...add, side: THREE.DoubleSide,
    uniforms: { color: { value: col }, k: { value: k }, t: SHAFT_T },
    vertexShader: 'varying vec3 vP, vN, vL; varying float vH; void main() { vH = uv.y; vL = position; vN = normalMatrix * normal; vec4 mv = modelViewMatrix * vec4(position, 1.); vP = mv.xyz; gl_Position = projectionMatrix * mv; }',
    fragmentShader: SHAFT_FS }));
  m.position.copy(A).add(B).multiplyScalar(.5); m.quaternion.setFromUnitVectors(v3(0, 1, 0), A.clone().sub(B).normalize()); m.layers.set(FX_LAYER);
  if (dust) { const g = new THREE.BufferGeometry(), R = rng(dust * 7 + Math.round(L * 100)), sd = new Float32Array(dust * 4).map(() => R());
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(dust * 3), 3)); g.setAttribute('seed', new THREE.BufferAttribute(sd, 4));
    const d = new THREE.Points(g, new THREE.ShaderMaterial({ ...add, uniforms: { color: { value: col }, k: { value: k }, t: SHAFT_T, L: { value: L }, r0: { value: r0 }, r1: { value: r1 }, px: { value: .012 * H * .5 } },
      vertexShader: DUST_VS, fragmentShader: DUST_FS }));
    d.frustumCulled = false; d.layers.set(FX_LAYER); m.add(d); }
  s.add(m); return m;
}

// ---- film looks: 3D LUTs generated here (no .cube licences). post.look / shot.look: 'kodak' | 'fuji' | 'bleach' | 'night' | 'none'; post.lookAmt 0-1
export const LOOKS = {
  none: c => c,
  kodak: ([r, g, b]) => { const l = .3 * r + .59 * g + .11 * b, s = (1 - l) ** 2, h = l * l, S = x => x + (x * x * (3 - 2 * x) - x) * .5; // print S-curve, teal shadows, warm highlights, calmer greens
    const gs = g > r && g > b ? .8 : 1; [r, g, b] = [l + (r - l) * gs, l + (g - l) * gs, l + (b - l) * gs];
    return [S(r) - .03 * s + .04 * h, S(g) + .005 * s + .01 * h, S(b) + .04 * s - .05 * h]; },
  fuji: ([r, g, b]) => { const l = .3 * r + .59 * g + .11 * b, s = (1 - l) ** 2; // Eterna: low contrast, lifted blacks, muted, cyan-green shadows
    return [r, g, b].map((x, i) => .035 + .93 * (l + (x - l) * .78) + s * [-.03, .02, .025][i]); },
  bleach: ([r, g, b]) => { const l = .3 * r + .59 * g + .11 * b; // bleach bypass: silver, desaturated, hard
    return [r, g, b].map(x => { const y = l + (x - l) * .45; return y + (y * y * (3 - 2 * y) - y) * 1.1; }); },
  night: ([r, g, b]) => { const l = .3 * r + .59 * g + .11 * b, w = smooth((l - .55) / .4); // day for night: dark, blue, little colour; bright practicals (fire, lamps) keep their colour
    return [r, g, b].map((x, i) => { const n = Math.pow(l + (x - l) * .35, 1.5) * .6 * [.7, .9, 1.25][i]; return n + (x * .9 - n) * w; }); },
};
export const LUTS = {};
export function lutTex(name) {
  if (LUTS[name]) return LUTS[name];
  const N = 33, d = new Uint8Array(N * N * N * 4), f = LOOKS[name] || LOOKS.none;
  for (let b = 0; b < N; b++) for (let g = 0; g < N; g++) for (let r = 0; r < N; r++) {
    const o = f([r / (N - 1), g / (N - 1), b / (N - 1)]), i = 4 * (r + N * (g + N * b));
    for (let k = 0; k < 3; k++) d[i + k] = Math.round(sat(o[k]) * 255); d[i + 3] = 255; }
  const t = new THREE.Data3DTexture(d, N, N, N); t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping; t.needsUpdate = true;
  return LUTS[name] = t;
}

// ---- IK layer: fingers, feet, arms. Applied on top of the clip each frame and undone at the next drive (mixer skips unchanged bones).
export const touch = (m, b) => { if (!b || m.modSet?.has(b)) return; (m.mods ||= []).push([b, b.quaternion.clone(), b.position.clone()]); (m.modSet ||= new Set()).add(b); };
export function unmod(m) { if (!m.mods) return; for (let i = m.mods.length - 1; i >= 0; i--) { const [b, q, p] = m.mods[i]; b.quaternion.copy(q); b.position.copy(p); } m.mods = []; m.modSet.clear(); }
export const wq = b => b.getWorldQuaternion(new THREE.Quaternion()), wp = b => b.getWorldPosition(v3(0, 0, 0));
export function setWorldQ(b, q) { b.quaternion.copy(wq(b.parent).invert().multiply(q)); b.updateMatrixWorld(true); }
// two-bone IK: A (thigh / upper arm) -> B (shin / forearm) -> C (foot / wrist) reaches target t. The joint keeps bending to the side
// it already bends to (or toward `bend`, a world direction, when nearly straight). In these rigs the feet hang off Root, not the shin:
// then C's spot is carried as a point on B and C is moved there at the end. keepEnd: C keeps its world rotation (feet stay as animated).
export function ik2(m, A, B, C, t, bend, keepEnd, tip0) { // tip0: C's spot in B's space, taken before the caller moved anything
  [A, B, C].forEach(b => touch(m, b)); const cq = keepEnd && wq(C), child = C.parent === B, tip = !child && (tip0 || B.worldToLocal(wp(C)));
  const end = () => child ? wp(C) : B.localToWorld(tip.clone()), a = wp(A), b = wp(B), c = end();
  const lab = a.distanceTo(b), lbc = b.distanceTo(c), lat = Math.min(Math.max(a.distanceTo(t), .01), lab + lbc - .001);
  const ac = c.clone().sub(a).normalize(), off = b.clone().sub(a), side = off.clone().sub(ac.clone().multiplyScalar(off.dot(ac)));
  const ref = side.length() > .02 ? side.normalize() : bend.clone().sub(ac.clone().multiplyScalar(bend.dot(ac))).normalize();
  const n = ac.clone().cross(ref).normalize(); if (!n.lengthSq()) return;
  // interior angle at B that gives |AC| = lat (law of cosines); rotate B in the bend plane to it
  const cur = Math.acos(THREE.MathUtils.clamp(a.clone().sub(b).normalize().dot(c.clone().sub(b).normalize()), -1, 1));
  const want = Math.acos(THREE.MathUtils.clamp((lab * lab + lbc * lbc - lat * lat) / (2 * lab * lbc), -1, 1)), q0 = wq(B);
  for (const sgn of [1, -1]) { setWorldQ(B, new THREE.Quaternion().setFromAxisAngle(n, sgn * (want - cur)).multiply(q0));
    if (Math.abs(end().distanceTo(a) - lat) < .01) break; }
  setWorldQ(A, new THREE.Quaternion().setFromUnitVectors(end().sub(a).normalize(), t.clone().sub(a).normalize()).multiply(wq(A))); // swing the chain onto the target
  if (!child) { C.position.copy(C.parent.worldToLocal(end())); C.updateMatrixWorld(true); }
  if (cq) setWorldQ(C, cq);
}

// fingers. Poses are curls from the straight bind hand (0) to the library's fist (1), per finger: index middle ring pinky thumb.
// Priority: gripping something > hands(a, ...) > flat on the floor (generated clips know when) > near the own face > the clip's own finger motion
// (only clips that really move them) > a relaxed hand. A little life on top: every finger drifts on its own, so no hand is frozen.
export const HAND = { relaxed: [.22, .3, .36, .42, .25], fist: [1, 1, 1, 1, 1], point: [0, .95, 1, 1, .7], flat: [.03, .03, .03, .04, 0], spread: [-.06, -.04, -.04, -.06, -.1], hold: [.7, .74, .78, .8, .6], face: [.1, .12, .15, .18, .1], tense: [.5, .55, .6, .65, .4] };
// hands(a, [[at, 'R' | 'L' | 'both', pose], ...]): finger pose from `at` s into the shot (pose null = automatic again), eased over .25 s
export function hands(a, seq) { (a.mixer.handSeq ||= []).push(...seq); a.mixer.handSeq.sort((x, y) => x[0] - y[0]); return a; }
export const FING = ['Index', 'Middle', 'Ring', 'Pinky', 'Thumb'].flatMap(f => [1, 2, 3].map(i => f + (f === 'Thumb' ? i : i + 1))); // bone 1 of a finger is the palm
export function handBones(m) {
  if (m.fing) return m.fing; const root = m.getRoot(); let sk; root.traverse(o => { if (o.isSkinnedMesh) sk ||= o.skeleton; });
  const out = { R: [], L: [], own: {} }; if (!sk) return m.fing = out;
  const bind = b => { const i = sk.bones.indexOf(b); return i < 0 ? null : sk.boneInverses[i].clone().invert(); }; // bind pose, world
  const kind = m.kind, idle = kind && AS[kind].animations.find(c => c.name === 'Idle_Loop');
  for (const side of ['R', 'L']) FING.forEach((f, n) => { const b = root.getObjectByName(f + side), W = b && bind(b), P = b && bind(b.parent); if (!W || !P) return;
    const rest = new THREE.Quaternion().setFromRotationMatrix(P.invert().multiply(W)), tr = idle?.tracks.find(t => t.name === `${f + side}.quaternion`);
    out[side].push([b, rest, tr ? new THREE.Quaternion().fromArray(tr.values) : null, Math.floor(n / 3), n % 3]); });
  return m.fing = out;
}
// does this clip really move the fingers of that hand (more than 12 degrees)? Most library clips hold one frozen fist.
export const FLIVE = new WeakMap(), _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion();
export function fingersLive(c) { if (FLIVE.has(c)) return FLIVE.get(c); const r = { L: false, R: false };
  for (const t of c.tracks) { const x = /^(Index|Middle|Ring|Pinky)[234]([LR])\.quaternion/.exec(t.name); if (!x || r[x[2]]) continue; _qa.fromArray(t.values);
    for (let i = 4; i < t.values.length && !r[x[2]]; i += 4) if (_qa.angleTo(_qb.fromArray(t.values, i)) > 12 * D) r[x[2]] = true; }
  FLIVE.set(c, r); return r; }
// clips whose hands have a shape the generator can't make (tools/motion_gen.py has no fingers): [seconds into the clip, side, pose]
export const CLIP_HANDS = { point: [[.45, 'R', 'point']] };
export const grips = (a, fn) => { (a.mixer.grips ||= []).push(fn); return a; };
export function fingers(m, lt, t = lt) {
  const H = handBones(m); if (!H.R.length && !H.L.length) return;
  const w = { R: 0, L: 0 }; for (const fn of m.grips || []) { const x = fn(lt); w.R = Math.max(w.R, x.R || 0); w.L = Math.max(w.L, x.L || 0); }
  const k = m.seq ? Math.max(0, m.seq.findLastIndex(q => lt >= q.at)) : 0, sq = m.seq?.[k], clip = m.path && !(m.path.after && lt < m.path.at) ? m.path.w.getClip() : sq ? sq.act.getClip() : m._actions.find(a => a.isRunning() || a.enabled)?.getClip();
  const u = sq ? Math.max(0, lt - sq.at) * (sq.speed ?? m.speed) + m.t0 : 0, root = m.getRoot(), headB = root.getObjectByName('Head'), id = m.handId ||= (root.parent?.position.x || 0) * 7.3 + (root.parent?.position.z || 0) * 3.1;
  root.updateMatrixWorld(true); const hp = headB?.getWorldPosition(new THREE.Vector3()), size = (root.parent?.scale.y || 1);
  for (const side of ['R', 'L']) { if (!H[side].length) continue;
    const c = [...HAND.relaxed], mix = (p, x) => { if (x > 0) HAND[p].forEach((v, i) => c[i] += (v - c[i]) * x); }, wr = root.getObjectByName('Wrist' + side);
    let own = clip && fingersLive(clip)[side] ? 1 : 0;
    const pose = (p, x) => { mix(p, x); own *= 1 - x; };
    if (hp && wr) pose('face', smooth((.34 * size - wr.getWorldPosition(new THREE.Vector3()).distanceTo(hp)) / (.12 * size)));
    if (clip?.hand && sq) { const h = clip.hand[side === 'L' ? 0 : 1], x = Math.min(h.length - 1.001, u * 30), i = Math.floor(x); pose('flat', smooth(h[i] + (h[i + 1] - h[i]) * (x - i))); }
    for (const [at, s, p] of (clip && sq && CLIP_HANDS[clip.name]) || []) if (s === side) pose(p, smooth((u - at) / .3));
    const seq = (m.handSeq || []).filter(q => q[1] === side || q[1] === 'both'); seq.forEach(([at, , p], i) => { const x = smooth((lt - at) / .25) * smooth((((seq[i + 1]?.[0] ?? 1e9) - lt) / .25) + 1); if (p) pose(p, x); });
    const g = w[side]; pose('hold', g); const life = 1 - g;
    for (const [b, rest, fist, f, n] of H[side]) { touch(m, b); const own0 = b.quaternion.clone();
      const amt = c[f] * [1, 1.15, .85][n] + life * .035 * (Math.sin(t * (.9 + f * .13) + id + f * 1.9 + (side === 'R' ? 2 : 0)) + .6 * Math.sin(t * (1.7 - f * .11) + id * 2 + f * 2.7));
      if (fist) b.quaternion.copy(rest).slerp(fist, Math.min(1, Math.max(-.2, amt))); else b.quaternion.copy(rest).slerp(own0, sat(amt));
      if (own > 0) b.quaternion.slerp(own0, own); } }
}

// selfGuard: hands and forearms can't enter the own head (hat and hair included) or trunk: distance grids of the real mesh, baked by tools/sdf_bake.mjs.
// Each hand slides out along one direction (away from the skull / the spine, leaning forward) that varies smoothly with the pose, until none of its points is inside.
// No per-point gradients: the deepest point changes from frame to frame and the hand would jump. Check with tools/hand_test.mjs.
export const SDF = { idx: {}, bin: null }, _sp = new THREE.Vector3(), _sm = new THREE.Matrix4();
export function sdfAt(S, x, y, z) { const gx = (x - S.min[0]) / S.cell, gy = (y - S.min[1]) / S.cell, gz = (z - S.min[2]) / S.cell, [nx, ny, nz] = S.n; if (gx < 0 || gy < 0 || gz < 0 || gx >= nx - 1 || gy >= ny - 1 || gz >= nz - 1) return 1e9;
  const i = gx | 0, j = gy | 0, k = gz | 0, a = gx - i, b = gy - j, c = gz - k, B = SDF.bin, o = S.off + i + nx * (j + ny * k), yy = nx, zz = nx * ny, l = (p, q, t) => p + (q - p) * t;
  return l(l(l(B[o], B[o + 1], a), l(B[o + yy], B[o + yy + 1], a), b), l(l(B[o + zz], B[o + zz + 1], a), l(B[o + zz + yy], B[o + zz + yy + 1], a), b), c) / 16 * S.cell; }
export function guardParts(m) {
  if (m.guard !== undefined) return m.guard; const root = m.getRoot(), I = m.kind && SDF.idx[m.kind]; if (!I || !SDF.bin || m.noGuard) return m.guard = null;
  const B = n => root.getObjectByName(n); return m.guard = { parts: Object.entries(I).map(([n, S]) => ({ b: B(n), S, M: new THREE.Matrix4().fromArray(S.m) })).filter(p => p.b),
    arms: ['L', 'R'].map(s => ({ up: B('UpperArm' + s), lo: B('LowerArm' + s), end: B('Wrist' + s), pts: ['Wrist', ...['Index', 'Middle', 'Ring', 'Pinky', 'Thumb'].flatMap(f => [1, 2, 3, 4].map(n => f + n))].map(n => [B(n + s), n === 'Wrist' ? .03 : /1$/.test(n) ? .028 : /4$/.test(n) ? .038 : .02]).filter(x => x[0]) })).filter(a => a.up && a.lo && a.end) };
}
export const GB = { ways: [[1, -.6], [.6, -1], [.15, -1]], soft: .015, head: .004 }; // how hands give way at the head (checked by eye, then tools/hand_test.mjs)
export function selfGuard(m) {
  const G = guardParts(m); if (!G) return null; const root = m.getRoot(); root.updateMatrixWorld(true); let any = false; const wpos = b => b.getWorldPosition(new THREE.Vector3());
  for (const p of G.parts) { p.W = _sm.multiplyMatrices(p.M, p.b.matrixWorld.clone().invert()).clone(); const inv = p.W.clone().invert(), { min, n, cell } = p.S; p.k = p.W.getMaxScaleOnAxis();
    p.fwd = new THREE.Vector3(0, 0, 1).transformDirection(inv); p.up = new THREE.Vector3(0, 1, 0).transformDirection(inv); p.mid = new THREE.Vector3(...min.map((x, i) => x + (n[i] - 1) * cell / 2)).applyMatrix4(inv); }
  const head = G.parts.filter(p => p.b.name === 'Head'), trunk = G.parts.filter(p => p.b.name !== 'Head');
  const start = G.arms.map(A => wpos(A.end));
  const limb = A => { const el = wpos(A.lo), wr = wpos(A.end); return [...A.pts.map(([b, r]) => [wpos(b), r, 1]), ...[.6, .8].map(f => [el.clone().lerp(wr, f), .035, f])]; };
  const exit = (P, set, dir, pad = 0) => { const depth = s => { let w = 0; for (const [pos, r, f] of P) for (const p of set) { _sp.copy(pos).addScaledVector(dir, s * f).applyMatrix4(p.W); const d = sdfAt(p.S, _sp.x, _sp.y, _sp.z); if (d < 1e8) w = Math.max(w, r + pad - d / p.k); } return w; };
    let s = 0; for (let i = 0, d; i < 60 && s < .4 && (d = depth(s)) > .0005; i++) s += Math.max(.001, d); return s; };
  // out of the face: downward (under a hat's brim) or forward and down, blended by how short the way is for BOTH hands, so they move together and nothing flips
  let way = null; const headWay = () => { if (way) return way; const L = G.arms.map(limb), sum = new THREE.Vector3(), { fwd, up } = head[0];
    for (const [f, u] of GB.ways) { const d = new THREE.Vector3().addScaledVector(fwd, f).addScaledVector(up, u).normalize(); sum.addScaledVector(d, Math.exp(-Math.max(...L.map(P => exit(P, head, d, GB.head))) / GB.soft)); }
    return way = sum.normalize(); };
  for (const [n, set] of [trunk, head, trunk].entries()) for (const A of G.arms) { if (!set.length) continue;
    const wr = wpos(A.end), P = limb(A); let dir;
    if (set === head) dir = headWay(); else { const palm = new THREE.Vector3(), lo = trunk.at(-1).mid, c = lo.clone(), ax = set[0].mid.clone().sub(lo); P.forEach(x => palm.add(x[0])); palm.add(P[0][0]).divideScalar(P.length + 1);
      c.addScaledVector(ax, sat(palm.clone().sub(lo).dot(ax) / ax.lengthSq())); dir = palm.sub(c).divideScalar(.12).clampLength(0, 1).addScaledVector(set[0].fwd, .6).normalize(); }
    const s = exit(P, set, dir, [0, GB.head, -.015][n]); if (!s) continue; any = true;
    ik2(m, A.up, A.lo, A.end, wr.addScaledVector(dir, s), new THREE.Vector3(0, -1, 0), true); root.updateMatrixWorld(true); }
  return any ? [...G.arms.map((A, i) => wpos(A.end).sub(start[i]))] : null;
}
// the push over time: worked out on a 1/30 s grid around t (kept, so a running shot costs one extra pose per frame), the largest of +-3 grid frames, then a Gaussian:
// the hand gives way a little before it would touch and comes back softly. Same result whatever order the frames are drawn in.
export function guardAt(m, t, sh = {}) {
  if (!guardParts(m)) return null; const lt = sh.lt || 0, t0 = t - lt, M = m.gMemo && m.gMemo.seq === m.seq && m.gMemo.t0 === Math.round(t0 * 1e3) ? m.gMemo : m.gMemo = { seq: m.seq, t0: Math.round(t0 * 1e3), v: new Map(), e: new Map() };
  const raw = i => { if (!M.v.has(i)) { const x = i / 30; unmod(m); poseAt(m, t0 + x, x); fingers(m, x, t0 + x); const g = m.gaze; if (g?.head) gazePose(m, t0 + x, { ...sh, lt: x }); M.v.set(i, selfGuard(m)); unmod(m); if (g?.pre) { [g.neck, g.head].forEach((b, k) => b && b.quaternion.copy(g.pre[k])); g.pre = null; } } return M.v.get(i); };
  const env = i => { if (!M.e.has(i)) { let r = null; for (let k = -3; k <= 3; k++) { const v = raw(i + k); if (v) r = v.map((p, s) => (!r || p.lengthSq() > r[s].lengthSq() ? p : r[s])); } M.e.set(i, r); } return M.e.get(i); };
  const x = lt * 30, c = Math.floor(x), out = [0, 1].map(() => new THREE.Vector3()); let W = 0, any = false;
  for (let i = c - 4; i <= c + 5; i++) { const w = Math.exp(-((i - x) ** 2) / 4.5) * sat(4.5 - Math.abs(i - x) + .5), e = env(i); W += w; if (e) { any = true; e.forEach((p, s) => out[s].addScaledVector(p, w)); } }
  return any ? out.map(p => p.divideScalar(W)) : null;
}
export function guardApply(m, push) { m.getRoot().updateMatrixWorld(true); guardParts(m).arms.forEach((A, i) => { if (push[i].lengthSq() > 1e-8) ik2(m, A.up, A.lo, A.end, A.end.getWorldPosition(new THREE.Vector3()).add(push[i]), new THREE.Vector3(0, -1, 0), true); }); }
// grip weight of a hold sequence [[at, hand | null], ...] at time lt (hand 'both' closes both)
export const holdW = (seq, lt, side, fade = .15) => { let w = 0;
  seq.forEach(([at, h], j) => { if (!(h === side || h === 'both')) return; const end = seq[j + 1]?.[0] ?? Infinity; w = Math.max(w, smooth((lt - at) / fade) * smooth((end - lt) / fade + 1)); });
  return w; };

// footIK(a, ground): feet follow uneven ground. ground = fn(x, z) -> y (terrain().userData.h), or meshes to raycast down onto.
// The clip's floor is the actor's own y; each foot keeps its clip height above the real ground under it, the hips drop to the lower foot,
// a two-bone solve bends each knee, and planted feet tilt to the slope.
export function footIK(a, ground) {
  const h = typeof ground === 'function' ? ground : ground.userData?.h || (() => { const r = new THREE.Raycaster(), d = v3(0, -1, 0), L = [].concat(ground);
    return (x, z) => { r.set(v3(x, 60, z), d); const hit = r.intersectObjects(L, true)[0]; return hit ? hit.point.y : 0; }; })();
  a.mixer.feet = { a, h }; return a;
}
export function feetPose(m) {
  const { a: A, h } = m.feet, o = A.o, B = n => o.getObjectByName(n); A.g.updateMatrixWorld(true);
  const y0 = wp(A.g).y, hips = B('Body') || B('Hips'), legs = ['L', 'R'].map(s => [B('UpperLeg' + s), B('LowerLeg' + s), B('Foot' + s)]);
  const F = legs.map(([, , f]) => { const p = wp(f); return { p, e: p.y - y0, g: h(p.x, p.z) }; }), drop = Math.min(...F.map(f => f.g - y0));
  const tips = legs.map(([, l, f]) => l.worldToLocal(wp(f))); // ankle on the shin, before the hips move
  touch(m, hips); const hp = wp(hips).add(v3(0, drop, 0)); hips.position.copy(hips.parent.worldToLocal(hp)); hips.updateMatrixWorld(true);
  const fwd = v3(0, 0, 1).applyQuaternion(wq(m.frames ? o : A.g));
  legs.forEach(([u, l, f], i) => { const { p, e, g } = F[i]; ik2(m, u, l, f, v3(p.x, g + e, p.z), fwd, true, tips[i]);
    const k = 1 - sat(e / .08); if (k <= 0) return; // planted: tilt the foot to the ground normal (finite differences)
    const nrm = v3(h(p.x - .1, p.z) - h(p.x + .1, p.z), .2, h(p.x, p.z - .1) - h(p.x, p.z + .1)).normalize();
    setWorldQ(f, new THREE.Quaternion().slerpQuaternions(I, new THREE.Quaternion().setFromUnitVectors(v3(0, 1, 0), nrm), k).multiply(wq(f))); });
}

// ---- two-person moments. These run after every actor is posed (scene.userData.reach, called by the engine's draw),
// because one actor's hand goes to another actor's body.
export const sceneOf = o => { while (o.parent) o = o.parent; return o; };
export const where = (q, t, sh) => typeof q === 'function' ? v3(...q(t, sh)) : q.isObject3D ? wp(q) : v3(...q);
// reach(a, 'R' | 'L', target, at, len, { fade, grip }): the arm goes to target (point / Object3D / fn(t, sh) -> [x,y,z]) from `at` s,
// holds `len` s (Infinity = stays), easing in and out over `fade` s; grip 0-1 closes the fingers. The wrist goes to the target (the palm is ~8 cm past it).
export function reach(a, side, target, at, len = Infinity, { fade = .45, grip = 0 } = {}) {
  const W = lt => smooth((lt - at) / fade) * smooth((at + len - lt) / fade);
  if (grip) grips(a, lt => ({ [side]: W(lt) * grip }));
  (sceneOf(a.g).userData.reach ||= []).push((t, sh) => {
    const w = W(sh.lt || 0); if (!w || !a.g.visible) return; a.g.updateMatrixWorld(true); const B = n => a.o.getObjectByName(n + side);
    const c = wp(B('Wrist')), goal = c.lerp(where(target, t, sh), w), back = v3(0, -1, -1).applyQuaternion(wq(a.mixer.frames ? a.o : a.g)); // elbows point down and back
    ik2(a.mixer, B('UpperArm'), B('LowerArm'), B('Wrist'), goal, back, false);
  });
  return a;
}
export const chest = a => wp(a.o.getObjectByName('Chest'));
// handshake(a, b, at, len): right hands meet between them at waist height and pump twice a second.
// The arms are short (~.4 m): stand the pair ~.6 m apart (chest to chest).
export function handshake(a, b, at, len = 1.6) {
  const meet = (s, t, sh) => { const p = chest(a), q = chest(b), mid = p.clone().add(q).multiplyScalar(.5), dir = q.clone().sub(p).setY(0).normalize(), lt = (sh.lt || 0) - at;
    mid.y -= .22; mid.y += .035 * Math.sin(lt * 2 * Math.PI * 2.2) * smooth((lt - .45) / .2) * smooth((len - .3 - lt) / .2);
    return mid.addScaledVector(dir, s * .075).toArray(); };
  reach(a, 'R', (t, sh) => meet(-1, t, sh), at, len, { grip: .9 }); reach(b, 'R', (t, sh) => meet(1, t, sh), at, len, { grip: .9 });
}
// onShoulder(a, side, b, bSide, at, len): a lays a hand on top of b's shoulder (and it follows b)
export function onShoulder(a, side, b, bSide, at, len = Infinity) {
  reach(a, side, () => { const s = b.o.getObjectByName('Shoulder' + bSide), u = b.o.getObjectByName('UpperArm' + bSide), p = wp(s).lerp(wp(u), .6);
    return p.add(v3(0, .09, 0)).addScaledVector(chest(a).sub(p).setY(0).normalize(), .07).toArray(); }, at, len, { grip: .35 });
}
// palmTo(a, side, c, F, P, w): the hand's palm lies on point c, fingers along F, palm facing P (the wrist is worked out from the hand's own bones)
export function palmTo(a, side, c, F, P, w) {
  if (w <= 0) return; const B = n => a.o.getObjectByName(n + side), W = B('Wrist'); W.updateMatrixWorld(true);
  const at = n => W.worldToLocal(wp(B(n))), f = at('Middle2'), x = at('Pinky2').sub(at('Index2')), len = wp(B('Middle2')).distanceTo(wp(W)); f.normalize();
  const p = f.clone().cross(x).normalize(); if (side === 'L') p.negate();
  const Y = P.clone().addScaledVector(F, -P.dot(F)).normalize(), Q = (u, v) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(u, v, u.clone().cross(v)));
  const q = Q(F.clone(), Y).multiply(Q(f, p).invert()), goal = c.clone().addScaledVector(F, -len * .65).addScaledVector(Y, -.025), back = v3(0, -1, -1).applyQuaternion(wq(a.mixer.frames ? a.o : a.g));
  ik2(a.mixer, B('UpperArm'), B('LowerArm'), W, wp(W).lerp(goal, w), back, false); setWorldQ(W, wq(W).slerp(q, w)); a.g.updateMatrixWorld(true);
}
// pass(obj, a, b, at): a holds obj from the start and hands it to b at `at` s into the shot; b brings it to the body and keeps it.
// The object leads (a's body -> halfway -> b's body) and the palms are put on its surface every frame, so it can't float: wherever it was placed doesn't matter.
// a: right palm under it (both hands on the sides when it is wider than 20 cm). b: both hands on the sides (one when it is under 10 cm). hang: carried by its handle (lantern, bag, bucket), right hand to right hand. Stand them face to face, chests .7-.8 m apart.
export function pass(obj, a, b, at, { hang = false } = {}) {
  obj.updateMatrixWorld(true); const keep = obj.rotation.clone(); obj.rotation.set(0, 0, 0); obj.updateMatrixWorld(true); const bx = new THREE.Box3().setFromObject(obj), h = bx.getSize(v3(0, 0, 0)).multiplyScalar(.5), mid = bx.getCenter(v3(0, 0, 0)).sub(wp(obj)); obj.rotation.copy(keep);
  const wide = !hang && h.x > .1, two = !hang && h.x > .05, ha = wide ? ['R', 'L'] : ['R'], hb = two ? ['R', 'L'] : ['R'], up = v3(0, 1, 0);
  hands(a, [[0, wide ? 'both' : 'R', hang ? 'hold' : 'flat'], [at + .2, wide ? 'both' : 'R', null]]); hands(b, [[hang ? at - .15 : at - .6, two ? 'both' : 'R', hang ? 'hold' : 'face']]);
  const frame = x => { const L = wp(x.o.getObjectByName('UpperArmL')), R = wp(x.o.getObjectByName('UpperArmR')), right = R.clone().sub(L).setY(0).normalize(); return { c: L.add(R).multiplyScalar(.5), right, fwd: up.clone().cross(right) }; };
  const lean = (x, k) => { for (const n of ['Torso', 'Chest']) { const o = x.o.getObjectByName(n); if (!o || k <= 0) continue; touch(x.mixer, o); setWorldQ(o, new THREE.Quaternion().setFromAxisAngle(up.clone().cross(frame(x).fwd).normalize(), .06 * k).multiply(wq(o))); } x.g.updateMatrixWorld(true); };
  (sceneOf(a.g).userData.reach ||= []).push((t, sh) => {
    if (!a.g.visible) return; const lt = sh.lt || 0, E = (from, d) => smooth((lt - from) / d), out = E(at - .8, .65), take = E(at + .25, .8), wa = 1 - E(at + .15, .5), wb = E(at - .6, .5);
    a.g.updateMatrixWorld(true); b.g.updateMatrixWorld(true); lean(a, out * (1 - E(at + .2, .6))); lean(b, wb * (1 - take));
    const A = frame(a), B = frame(b), d = B.c.clone().sub(A.c).setY(0), gap = d.length(); d.normalize(); if (!pass.warned && out > .9 && take < .1 && (gap < .62 || gap > .86)) { pass.warned = 1; console.error(`pass(): the shoulders are ${gap.toFixed(2)} m apart, should be .7-.8`); }
    const home = (X, o) => X.c.clone().addScaledVector(X.fwd, .17 + h.z).addScaledVector(X.right, o).add(v3(0, y, 0)), y = hang ? -.28 - h.y : wide ? -.24 : h.y - .28, meet = A.c.clone().lerp(B.c, hang ? .5 : .4).add(v3(0, hang ? -.2 - h.y : wide ? -.22 : h.y - .26, 0));
    const c = home(A, hang ? .2 : wide ? 0 : .07).lerp(meet, out).lerp(home(B, hang ? .22 : two || wide ? 0 : .1), take), f = A.fwd.clone().lerp(d, out).lerp(B.fwd.clone().negate(), take).setY(0).normalize(), r = f.clone().cross(up);
    const q = new THREE.Quaternion().setFromAxisAngle(up, Math.atan2(f.x, f.z)); obj.parent.updateMatrixWorld(true);
    obj.position.copy(obj.parent.worldToLocal(c.clone().sub(mid.clone().applyQuaternion(q)))); obj.quaternion.copy(obj.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(q));
    const on = (x, s, sgn, F, k, w) => { const n = r.clone().multiplyScalar(sgn * (s === 'R' ? 1 : -1)); palmTo(x, s, c.clone().addScaledVector(n, h.x + .1 * (1 - w)).addScaledVector(F, k), F, n.negate(), w); }; // from the side, coming in from outside
    const top = (x, F, w) => palmTo(x, 'R', c.clone().add(v3(0, h.y * .97 + .08 * (1 - w), 0)).addScaledVector(F, -.04), F, v3(0, -1, 0), w);
    if (hang) { top(a, f.clone(), wa); top(b, f.clone().negate(), wb); return; }
    if (wide) ha.forEach(s => on(a, s, 1, f.clone(), -h.z * .5, wa)); else palmTo(a, 'R', c.clone().add(v3(0, -h.y - .1 * (1 - wa), 0)), f.clone(), up.clone(), wa);
    hb.forEach(s => on(b, s, -1, f.clone().negate(), -h.z * (wide ? .5 : 0), wb));
  });
}
