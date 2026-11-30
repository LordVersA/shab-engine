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
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { v3 } from './util.js';
import { CAST, drive, ik2, poseAt, props, sceneOf, setWorldQ, smooth, touch, unmod, wp, wq } from './rig.js';
import { D } from './toolkit.js';

export const GROUND_BIT = 0x8000, GROUND_G = (GROUND_BIT << 16) | 0xffff, PHZ = 240, PREC = 2, PDT = 1 / PHZ, PW2 = (2 * Math.PI * 3.5) ** 2; // step rate, record every PREC steps, muscle stiffness at strength 1 (3.5 Hz)
export const PQ = (q => new THREE.Quaternion(q.x, q.y, q.z, q.w)), PV = (v => v3(v.x, v.y, v.z)), RV = v => ({ x: v.x, y: v.y, z: v.z }), RQ = q => ({ x: q.x, y: q.y, z: q.z, w: q.w });

export function solid(s) { const P = s.userData.solidP ||= physics(s); P.auto = true; (s.userData.mix || []).forEach(m => solidAdd(P, m)); return P; }
export const solidAdd = (P, m) => { if (m.a && CAST[m.kind] && !m.noSolid && !P.rags.some(R => R.a === m.a)) P.puppet(m.a); };
export function physics(s, { beats, ground = 0, area = [0, 0, 30], g = -9.81 } = {}) {
  const P = { s, beats, ground, area, g, items: [], fixed: [], rags: [], cache: {} };
  P.body = (obj, o = {}) => { sceneOf(obj).updateMatrixWorld(true); P.items.push({ obj, o, rest: obj.matrixWorld.clone(), sc: obj.getWorldScale(v3(0, 0, 0)) }); return obj; };
  P.fixed = (obj, shape = 'box') => { P.statics.push([obj, shape]); return obj; }; P.statics = [];
  P.ragdoll = (a, o = {}) => { P.rags.push({ a, o: { at: o.hit?.at ?? 0, stun: .85, tone: .3, stagger: .5, protect: 1, mass: 70, ...o } }); return a; };
  P.puppet = (a, o = {}) => { P.rags.push({ a, o: { puppet: true, at: -1, against: 'auto', mass: 70, ...o } }); return a; };
  (s.userData.physP ||= []).push(P); (s.userData.phys ||= []).push((t, sh) => physApply(P, t, sh));
  return P;
}

// ---- shapes from meshes (in the object's own frame, times its world scale: Rapier shapes don't scale)
export function physPts(obj, M0, max = 4000) {
  const inv = M0.clone().invert(), pts = [], p = v3(0, 0, 0), M4 = new THREE.Matrix4();
  obj.updateMatrixWorld(true);
  obj.traverse(m => { if (!m.isMesh || m.isInstancedMesh || m.isSkinnedMesh) return; const a = m.geometry.attributes.position, st = Math.max(1, Math.ceil(a.count / max));
    M4.multiplyMatrices(inv, m.matrixWorld); for (let i = 0; i < a.count; i += st) { p.fromBufferAttribute(a, i).applyMatrix4(M4); pts.push(p.x, p.y, p.z); } });
  return pts;
}
export function physShape(obj, kind, M0) { // M0: the object's world matrix without scale -> collider in body space
  const pts = physPts(obj, M0), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < pts.length; i++) { lo[i % 3] = Math.min(lo[i % 3], pts[i]); hi[i % 3] = Math.max(hi[i % 3], pts[i]); }
  const c = lo.map((x, i) => (x + hi[i]) / 2), h = lo.map((x, i) => Math.max(.004, (hi[i] - x) / 2));
  if (kind === 'ball') return RAPIER.ColliderDesc.ball(Math.max(...h)).setTranslation(...c);
  if (kind === 'hull') { const d = RAPIER.ColliderDesc.convexHull(new Float32Array(pts)); if (d) return d; }
  return RAPIER.ColliderDesc.cuboid(...h).setTranslation(...c);
}
export function physTri(objs) { // world-space triangle soup (static ground / walls)
  const V = [], I = [], p = v3(0, 0, 0);
  for (const obj of [].concat(objs)) { obj.updateMatrixWorld(true); obj.traverse(m => { if (!m.isMesh || m.isSkinnedMesh) return; const g = m.geometry, a = g.attributes.position, o = V.length / 3;
    for (let i = 0; i < a.count; i++) { p.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld); V.push(p.x, p.y, p.z); }
    if (g.index) for (let i = 0; i < g.index.count; i++) I.push(o + g.index.getX(i)); else for (let i = 0; i < a.count; i++) I.push(o + i); }); }
  return RAPIER.ColliderDesc.trimesh(new Float32Array(V), new Uint32Array(I));
}
export const unscaled = M => { const p = v3(0, 0, 0), q = new THREE.Quaternion(); M.decompose(p, q, v3(0, 0, 0)); return [p, q, new THREE.Matrix4().compose(p, q, v3(1, 1, 1))]; };

// ---- ragdoll layout: [part, bone, parent part, tip, radius (x height), mass share, hinge 'knee' | 'elbow' | null, soft cone limit (rad) for ball joints]
export const RAGP = [
  ['pelvis', 'Body', null, 'Chest', .085, .27], ['chest', 'Chest', 'pelvis', 'Neck', .095, .2, null, .35], // one lower-spine body: a light part between two heavy ones goes unstable
  ['head', 'Head', 'chest', '+head', .065, .08, null, .45],
  ...['L', 'R'].flatMap(s => [['arm' + s, 'UpperArm' + s, 'chest', 'LowerArm' + s, .03, .028, null, 1.7], ['fore' + s, 'LowerArm' + s, 'arm' + s, '+hand', .028, .022, 'elbow'],
    ['thigh' + s, 'UpperLeg' + s, 'pelvis', 'LowerLeg' + s, .05, .1, null, 1.1], ['shin' + s, 'LowerLeg' + s, 'thigh' + s, 'Foot' + s, .04, .045, 'knee'], ['foot' + s, 'Foot' + s, 'shin' + s, '+toe', .028, .015, null, .6]]),
];

export function ragBuild(P, B, R, k) {
  const { a, o } = R, m = a.mixer, A = a.g, bone = n => a.o.getObjectByName(n); a.o.updateMatrixWorld(true);
  const up = v3(0, 1, 0), fwd = v3(0, 0, 1).applyQuaternion(wq(m.frames ? a.o : A)).setY(0).normalize();
  const H = Math.max(.5, (wp(bone('Head')).y - wp(A).y) * 1.08), bit = 1 << (1 + k % 15), groups = (bit << 16) | ((o.puppet ? 0x7fff : 0xffff) & ~bit), parts = {};
  for (const [name, bn, par, tipN, rad, share, hinge, lim] of RAGP) {
    const b = bone(bn); if (!b) throw new Error(`ragdoll: no bone ${bn} on ${a.kind}`);
    const p = wp(b), tip = tipN === '+head' ? p.clone().addScaledVector(up, .13 * H) : tipN === '+hand' ? wp(bone('Wrist' + name.slice(-1))).addScaledVector(wp(bone('Wrist' + name.slice(-1))).sub(p).normalize(), .085 * H)
      : tipN === '+toe' ? p.clone().addScaledVector(fwd, .13 * H).addScaledVector(up, -.04 * H) : wp(bone(tipN));
    const d = tip.clone().sub(p), L = Math.max(.02, d.length()), r = rad * H, mass = o.mass * share;
    const body = B.w.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(p.x, p.y, p.z).setAngularDamping(.4).setLinearDamping(.05).setCcdEnabled(true));
    B.w.createCollider(RAPIER.ColliderDesc.capsule(L / 2, r).setTranslation(d.x / 2, d.y / 2, d.z / 2).setRotation(RQ(new THREE.Quaternion().setFromUnitVectors(up, d.clone().normalize())))
      .setMass(mass).setFriction(.9).setRestitution(.05).setCollisionGroups(groups), body);
    // body frame = world-aligned at the build pose; bone world quat = body quat * off
    parts[name] = { name, b, par, body, r, tipL: name.startsWith('foot') ? bone('LowerLeg' + name.slice(-1)).worldToLocal(p.clone()) : null, off: wq(b), offI: wq(b).invert(), dir: d.clone().normalize(), L, mass, lim, hinge, p0: p };
  }
  for (const q of Object.values(parts)) if (q.par) { const pp = parts[q.par], anc = q.p0.clone().sub(pp.p0); let jd; q.pp = pp;
    if (o.puppet) { q.j = B.w.createImpulseJoint(RAPIER.JointData.spherical(RV(anc), { x: 0, y: 0, z: 0 }), pp.body, q.body, true); q.j.setContactsEnabled(false); } // puppetStep moves its anchor with the animation
    else if (q.hinge) { // knee / elbow: true hinge, limited to bend one way (angle measured from this build pose)
      const u = pp.dir, l = q.dir; let ax = u.clone().cross(l); if (ax.length() < .15) ax = u.clone().cross(q.hinge === 'knee' ? fwd.clone().negate() : fwd); ax.normalize();
      const bend = Math.atan2(u.clone().cross(l).dot(ax), u.dot(l)); q.ax = ax;
      jd = RAPIER.JointData.revolute(RV(anc), { x: 0, y: 0, z: 0 }, RV(ax)); const j = B.w.createImpulseJoint(jd, pp.body, q.body, true);
      j.setLimits(-bend - .02, (q.hinge === 'knee' ? 2.5 : 2.4) - bend); j.setContactsEnabled(false);
    } else { const j = B.w.createImpulseJoint(RAPIER.JointData.spherical(RV(anc), { x: 0, y: 0, z: 0 }), pp.body, q.body, true); j.setContactsEnabled(false); } }
  // muscle inertia: each joint turns everything below it
  const kids = n => Object.values(parts).filter(q => q.par === n), sub = q => [q, ...kids(q.name).flatMap(sub)];
  for (const q of Object.values(parts)) q.own = q.mass * (q.L * q.L / 12 + (q.r * q.r) / 4);
  for (const q of Object.values(parts)) if (q.par) q.I = Math.min(sub(q).reduce((s, c) => s + c.mass * (c.p0.distanceTo(q.p0) + c.L / 2) ** 2, 0) / 1.5 + q.mass * q.L * q.L / 12, 2.5 * Math.min(q.own, parts[q.par].own));
  if (o.puppet) for (const q of Object.values(parts)) if (q.name !== 'pelvis') { q.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true); q.body.setGravityScale(0, true); q.body.setAngularDamping(0); q.body.setLinearDamping(0); }
  R.B = { parts, list: Object.values(parts), H, fwd, M: o.mass, prev: null, live: !!o.puppet };
}
// the clip pose at sim time T, as body-frame targets (world pos + body quat per part)
export function ragTarget(R, T, dt) {
  const m = R.a.mixer; unmod(m); if (R.o.puppet) drive(m, T + dt, { ...R.sh, lt: T }); else poseAt(m, T + dt, T); R.a.g.updateMatrixWorld(true); if (!R.B) return null;
  const out = {}; for (const q of R.B.list) out[q.name] = { p: wp(q.b), q: wq(q.b).multiply(q.offI) }; return out;
}
export function ragStep(P, B, R, T, tg) {
  const { o } = R, S = R.B, u = T - o.at;
  if (u < 0 || !S.live) { // animated: kinematic bodies follow the clip (they still shove props around)
    if (u >= 0) { // the hit: go physical, keeping the clip's velocity
      const pv = S.prev || tg, k = PHZ / PREC;
      for (const q of S.list) { const b = q.body, t1 = tg[q.name], t0 = pv[q.name]; b.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
        b.setLinvel(RV(t1.p.clone().sub(t0.p).multiplyScalar(k)), true); const dq = t1.q.clone().multiply(t0.q.clone().invert()); if (dq.w < 0) dq.set(-dq.x, -dq.y, -dq.z, -dq.w);
        const ang = 2 * Math.acos(Math.min(1, dq.w)), ax = v3(dq.x, dq.y, dq.z); b.setAngvel(RV(ax.lengthSq() > 1e-12 ? ax.normalize().multiplyScalar(ang * k) : ax), true); }
      S.live = true; S.hitDue = true; return; // the hit lands next step: a body switched from kinematic has no mass until Rapier steps once
    }
    for (const q of S.list) { const t1 = tg[q.name]; q.body.setNextKinematicTranslation(RV(t1.p)); q.body.setNextKinematicRotation(RQ(t1.q)); }
    S.prev = tg; return;
  }
  if (S.hitDue) { S.hitDue = false; const h = o.hit; if (h) { const q = S.parts[h.part || 'chest'], c = q.body.translation(), d = v3(...(h.dir || [0, 0, -1])).normalize();
        q.body.applyImpulseAtPoint(RV(d.clone().multiplyScalar(h.impulse ?? 60)), { x: c.x, y: c.y + (h.up ?? .05) * S.H, z: c.z }, true); } }
  // ---- behaviour: muscle strength, balance assist, protective arms
  const str = o.tone + (o.stun - o.tone) * Math.exp(-u / 1.4), bal = o.stagger > 0 ? smooth(1 - u / o.stagger) : 0, pel = S.parts.pelvis.body, ch = S.parts.chest.body;
  const chUp = v3(0, 1, 0).applyQuaternion(PQ(ch.rotation()).multiply(S.parts.chest.off)).normalize(), tilt = Math.acos(THREE.MathUtils.clamp(chUp.y, -1, 1));
  const vel = PV(pel.linvel()), pY = pel.translation().y - P.groundAt(pel.translation().x, pel.translation().z);
  const falling = smooth((tilt - .45) / .4) * smooth((pY - .18 * S.H) / (.15 * S.H)) * o.protect; // tipping over, not down yet
  const fallDir = v3(chUp.x, 0, chUp.z).lengthSq() > 1e-4 ? v3(chUp.x, 0, chUp.z).normalize() : v3(vel.x, 0, vel.z).normalize();
  if (bal > 0) { // stagger: a fading "hand of god" holds the pelvis up and the trunk upright, so the hit plays out on the feet first
    const yT = tg.pelvis.p.y; pel.applyImpulse({ x: 0, y: bal * S.M * (9.81 + 40 * (yT - pel.translation().y) - 9 * vel.y) * PDT, z: 0 }, true);
    for (const [q, w] of [[S.parts.pelvis, .5], [S.parts.chest, 1]]) { const b = q.body, e = qErr(tg[q.name].q, PQ(b.rotation())), wv = PV(b.angvel());
      b.applyTorqueImpulse(RV(e.multiplyScalar(PW2 * .5).sub(wv.multiplyScalar(2 * Math.sqrt(PW2 * .5))).multiplyScalar(bal * w * 2.5 * q.own / (1 + 2 * Math.sqrt(PW2 * .5) * PDT) * PDT)), true); }
  }
  if (!S.rest && u > .3 && pY < .3 * S.H && vel.length() < .8) { // landed: freeze what the body looks like now as the new muscle target
    S.rest = {}; S.restT = T; for (const q of S.list) if (q.pp) S.rest[q.name] = PQ(q.pp.body.rotation()).invert().multiply(PQ(q.body.rotation())); }
  for (const q of S.list) { if (!q.pp) continue;
    const b = q.body, pb = q.pp.body, qp = PQ(pb.rotation()), qc = PQ(b.rotation());
    let rel = tg[q.pp.name].q.clone().invert().multiply(tg[q.name].q), s = str; // clip target, relative to the parent part
    if (falling > 0 && /^arm|^fore/.test(q.name)) { // reach toward the ground ahead of the fall, elbows a little bent
      const want = fallDir.clone().multiplyScalar(q.name.startsWith('arm') ? .9 : 1.3).add(v3(0, -1, 0)).normalize(), cur = q.dir.clone().applyQuaternion(qc);
      const reachQ = new THREE.Quaternion().setFromUnitVectors(cur, want).multiply(qc), rr = qp.clone().invert().multiply(reachQ);
      rel.slerp(rr, falling); s = Math.max(s, .7 * falling);
    }
    if (falling > 0 && /head|belly|chest/.test(q.name)) s = Math.max(s, .7); // trunk + neck stay firm in the fall (no dough)
    if (S.rest) { rel = S.rest[q.name]; s = o.tone + (s - o.tone) * Math.exp(-(T - S.restT) / .5); } // down: hold the landed pose
    const e = qErr(qp.clone().multiply(rel), qc), ang = e.length(), wr = PV(b.angvel()).sub(PV(pb.angvel()));
    const kp = PW2 * s + (q.lim && ang > q.lim ? PW2 * 3 * (ang - q.lim) / ang : 0), kd = 2 * .9 * Math.sqrt(PW2 * Math.max(s, .15));
    const tau = e.multiplyScalar(kp).sub(wr.multiplyScalar(kd)).multiplyScalar(q.I / (1 + kd * PDT + kp * PDT * PDT)), mx = q.I * PW2 * 1.5; if (tau.length() > mx) tau.setLength(mx);
    const J = tau.multiplyScalar(PDT); b.applyTorqueImpulse(RV(J), true); pb.applyTorqueImpulse(RV(J.negate()), true);
  }
}
// rotation that takes b to a, as a world axis * angle
export const qErr = (a, b) => { const e = a.clone().multiply(b.clone().invert()); if (e.w < 0) e.set(-e.x, -e.y, -e.z, -e.w); const s = Math.sqrt(1 - Math.min(1, e.w * e.w)); return s < 1e-6 ? v3(0, 0, 0) : v3(e.x, e.y, e.z).multiplyScalar(2 * Math.acos(Math.min(1, e.w)) / s); };

export function physWorld(P, dt) {
  const w = new RAPIER.World({ x: 0, y: P.g, z: 0 }); w.timestep = PDT; w.integrationParameters.numSolverIterations = 8;
  const B = { w, rec: [], bodies: [], dt }, gr = P.ground;
  P.groundAt = typeof gr === 'number' ? () => gr : typeof gr === 'function' ? gr : gr.userData?.h || (() => 0);
  if (typeof gr === 'number') w.createCollider(RAPIER.ColliderDesc.cuboid(500, 1, 500).setTranslation(0, gr - 1, 0).setFriction(.8).setCollisionGroups(GROUND_G));
  else if (typeof gr === 'function' || gr.userData?.h) { // height function -> triangle grid over `area`
    const f = typeof gr === 'function' ? gr : gr.userData.h, [cx, cz, S] = P.area, n = Math.ceil(S / .25), V = [], I = [];
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) { const x = cx - S / 2 + S * i / n, z = cz - S / 2 + S * j / n; V.push(x, f(x, z), z); }
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const a = i * (n + 1) + j, b = a + n + 1; I.push(a, a + 1, b, b, a + 1, b + 1); }
    w.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(V), new Uint32Array(I)).setFriction(.8).setCollisionGroups(GROUND_G));
  } else w.createCollider(physTri(gr).setFriction(.8).setCollisionGroups(GROUND_G));
  for (const [obj, shape] of P.statics) { sceneOf(obj).updateMatrixWorld(true);
    if (shape === 'mesh') { w.createCollider(physTri(obj).setFriction(.7)); continue; }
    const [p, q, M0] = unscaled(obj.matrixWorld), b = w.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(p.x, p.y, p.z).setRotation(RQ(q)));
    w.createCollider(physShape(obj, shape, M0).setFriction(.7), b); }
  for (const it of P.items) { const { o } = it, [p, q, M0] = unscaled(it.rest);
    const b = w.createRigidBody((o.at > 0 ? RAPIER.RigidBodyDesc.kinematicPositionBased() : RAPIER.RigidBodyDesc.dynamic()).setTranslation(p.x, p.y, p.z).setRotation(RQ(q)).setCcdEnabled(true).setAngularDamping(.05));
    const d = physShape(it.obj, o.shape || 'box', M0).setFriction(o.friction ?? .6).setRestitution(o.bounce ?? .15); if (o.mass) d.setMass(o.mass); else d.setDensity(o.density ?? 400);
    w.createCollider(d, b); B.bodies.push({ it, b, woke: !(o.at > 0) }); if (!(o.at > 0)) wake(b, o); }
  // ragdolls: built from the clip pose at shot time 0
  // (automatic puppets: only the actors that are in this shot and not in somebody else's physics)
  const other = P.auto ? new Set(P.s.userData.physP.filter(X => X !== P).flatMap(X => X.rags.map(R => R.a))) : null, seen = o => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
  B.rags = P.rags.filter(R => !other || (!other.has(R.a) && seen(R.a.g) && !R.a.mixer.noSolid)).map(R => ({ ...R }));
  B.rags.forEach((R, k) => { R.sh = P.sh; ragTarget(R, 0, dt); ragBuild(P, B, R, k); });
  const obst = new Map(), tall = new Set(), wall = []; for (const R of B.rags) if (R.o.puppet) { if (R.o.against !== 'auto') R.o.against.forEach(o => obst.set(o, R.o.shape)); else { const N = puppetNear(P, R, dt); N.near.forEach(([o, k]) => obst.set(o, R.o.shape || k)); wall.push(...N.wall); } }
  for (const [o, shape] of obst) { const z = new THREE.Box3().setFromObject(o), big = z.max.y - z.min.y > 1.2;
    if (shape === 'mesh' || big) { const c = w.createCollider(physTri(o).setFriction(.3)); if (big) tall.add(c.handle); continue; } /* the real surface: a seated actor sits *in* the chair's box */
    const [p, q, M0] = unscaled(o.matrixWorld), b = w.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(p.x, p.y, p.z).setRotation(RQ(q)));
    w.createCollider(physShape(o, 'box', M0).setFriction(.3), b); }
  if (wall.length) tall.add(w.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(wall), new Uint32Array(wall.length / 3).map((_, i) => i)).setFriction(.3)).handle);
  if (tall.size) { B.tall = [...tall].map(h => w.getCollider(h)); for (const R of B.rags) if (R.o.puppet) R.shell = v3(0, 0, 0); }
  // pre-roll: a start pose already inside a prop is pushed out before shot time 0 (the puppet holds still at its first pose)
  const pup = B.rags.filter(R => R.o.puppet); if (pup.length) { const t0 = pup.map(R => ragTarget(R, 0, dt)); for (let i = 0; i < 60; i++) { pup.forEach((R, k) => puppetStep(R, t0[k], PREC - 1)); w.step(); } }
  B.rags.forEach(R => R.o.puppet && (R.anim = ragTarget(R, 0, dt)));
  return B;
}
export const wake = (b, o) => { if (o.v) b.setLinvel(RV(v3(...o.v)), true); if (o.w) b.setAngvel(RV(v3(...o.w)), true); };
// one record: snapshot, then PREC steps (with the controls of this moment)
export function physRecord(P, B) {
  const r = B.rec.length, T = r * PREC / PHZ, snap = [];
  for (const x of B.bodies) { const p = x.b.translation(), q = x.b.rotation(); snap.push(p.x, p.y, p.z, q.x, q.y, q.z, q.w); }
  // a ragdoll part: its pose. A puppet part: what the physics changed, as an offset + a turn from the animated pose (< 1 degree = nothing)
  for (const R of B.rags) for (const q of R.B.list) { const p = q.body.translation(), qq = q.body.rotation(); if (!R.o.puppet) { snap.push(p.x, p.y, p.z, qq.x, qq.y, qq.z, qq.w); continue; }
    const a = R.anim[q.name], e = qErr(PQ(qq), a.q), k = R.hit?.[CHAIN(q.name)] ? smooth(e.length() / (2 * D) - .5) : 0; e.clampLength(0, 1.2); if (q.name === 'pelvis') snap.push(p.x - a.p.x, p.y - a.p.y, p.z - a.p.z, 0, 0, 0, 0); else snap.push(0, 0, 0, e.x * k, e.y * k, e.z * k, 0); }
  B.rec.push(new Float32Array(snap));
  const tg = B.rags.map(R => ragTarget(R, T + PREC / PHZ, B.dt)); // where the clip will be at the next record
  B.rags.forEach((R, k) => { if (!R.o.puppet) return; R.anim = Object.fromEntries(Object.entries(tg[k]).map(([n, x]) => [n, { p: x.p.clone(), q: x.q }])); if (R.shell) shellMove(B, R, tg[k]); });
  for (let i = 0; i < PREC; i++) { const ts = T + i / PHZ;
    for (const x of B.bodies) if (!x.woke && ts >= x.it.o.at) { x.b.setBodyType(RAPIER.RigidBodyType.Dynamic, true); wake(x.b, x.it.o); x.woke = true; }
    B.rags.forEach((R, k) => { if (R.o.puppet) puppetStep(R, tg[k], i); else if (i === 0 || R.B.live) ragStep(P, B, R, ts, tg[k]); });
    B.w.step(); if (i === 0) B.rags.forEach(R => R.hit = {}); // which limbs touch something in this record
    for (const R of B.rags) if (R.o.puppet) for (const q of R.B.list) B.w.contactPairsWith(q.body.collider(0), c => B.w.contactPair(q.body.collider(0), c, m => { for (let n = 0; n < m.numContacts(); n++) if (m.contactDist(n) < .002) R.hit[CHAIN(q.name)] = true; }));
    for (const R of B.rags) if (R.B.live) for (const q of R.B.list) { const w = PV(q.body.angvel()); if (w.length() > 30) q.body.setAngvel(RV(w.setLength(30)), true); } }
  B.rags.forEach((R, k) => { if (R.o.puppet) R.B.prev = tg[k]; });
}
export function physApply(P, t, sh) {
  const on = !P.beats || P.beats.includes(sh.beat), T = Math.max(0, sh.lt || 0), dt = t - (sh.lt || 0); P.sh = sh;
  if (!on) { for (const it of P.items) physPut(it.obj, it.rest); return; }
  if (P.auto && !P.rags.length) return; const key = P.rags.length ? dt.toFixed(3) : '0', B = P.cache[key] ||= physWorld(P, dt), need = Math.floor(T * PHZ / PREC) + 2 + (P.rags.some(R => R.o.puppet) ? LOOK : 0);
  if (B.rec.length < need) { while (B.rec.length < need) physRecord(P, B); for (const R of B.rags) drive(R.a.mixer, t, sh); } // baking posed the actors: back to now
  const x = T * PHZ / PREC, k = Math.min(Math.floor(x), B.rec.length - 2), f = Math.min(1, x - k), A = B.rec[k], C = B.rec[k + 1];
  const read = i => { const j = i * 7, p = v3(A[j] + (C[j] - A[j]) * f, A[j + 1] + (C[j + 1] - A[j + 1]) * f, A[j + 2] + (C[j + 2] - A[j + 2]) * f);
    const q = new THREE.Quaternion(A[j + 3], A[j + 4], A[j + 5], A[j + 6]).slerp(new THREE.Quaternion(C[j + 3], C[j + 4], C[j + 5], C[j + 6]), f); return [p, q]; };
  B.bodies.forEach((x, i) => { const [p, q] = read(i); physPut(x.it.obj, new THREE.Matrix4().compose(p, q, x.it.sc)); });
  let i = B.bodies.length;
  for (const R of B.rags) { const S = R.B; if (R.o.puppet) { puppetApply(R, B, i, t, sh, x); i += S.list.length; continue; } if (T < R.o.at) { i += S.list.length; continue; }
    const m = R.a.mixer; for (const q of S.list) { const [p, qb] = read(i++), b = q.b; touch(m, b); setWorldQ(b, qb.multiply(q.off));
      const at = q.tipL ? q.pp.b.localToWorld(q.tipL.clone()) : q.name === 'pelvis' ? p : null; // feet hang off Root: pin them to the shin's end (no stretch)
      if (at) { b.position.copy(b.parent.worldToLocal(at)); b.updateMatrixWorld(true); } } }
}
export const physPut = (o, M) => { o.parent.updateMatrixWorld(true); new THREE.Matrix4().copy(o.parent.matrixWorld).invert().multiply(M).decompose(o.position, o.quaternion, o.scale); };

// ---- puppet mode
export const CHAIN = n => (/L$/.test(n) ? 'L' : /R$/.test(n) ? 'R' : 'T') + (/^(arm|fore)/.test(n) ? 'a' : /^(thigh|shin|foot)/.test(n) ? 'l' : '');
// what is within reach of the actor's path (hips sampled every .5 s over 8 s): near = props, their own boxes, per mesh (a table top and its legs apart;
// the real triangles for what the actor sits or lies in), wall = the steep triangles of rooms, houses, big rocks
export function puppetNear(P, R, dt) {
  const own = new Set(); P.s.userData.mix?.forEach(m => m.getRoot().traverse(o => own.add(o))); P.items.forEach(it => it.obj.traverse(o => own.add(o)));
  const hips = []; for (let T = 0; T <= 8; T += .5) { ragTarget(R, T, dt); hips.push(R.B.parts.pelvis.b.getWorldPosition(v3(0, 0, 0))); }
  const near = [], wall = [], tb = new THREE.Box3(), V = [0, 1, 2].map(() => v3(0, 0, 0)), n = v3(0, 0, 0), e = v3(0, 0, 0); P.s.updateMatrixWorld(true);
  P.s.traverse(o => { if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || own.has(o) || o.material.transparent || o.material.isMeshBasicMaterial) return;
    let v = o.visible; o.traverseAncestors(a => { v &&= a.visible; }); if (!v) return;
    o.geometry.boundingBox || o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld), z = b.getSize(v3(0, 0, 0));
    if (z.y < .05 || b.max.y < .08 || !hips.some(h => b.distanceToPoint(h) < 1.3)) return; // floors, rugs, far away
    if (!(z.x > 2.5 && z.z > 2.5)) { near.push([o, b.containsPoint(hips[0]) ? 'mesh' : undefined]); return; }
    const a = o.geometry.attributes.position, ix = o.geometry.index, N = ix ? ix.count : a.count;
    for (let i = 0; i + 2 < N; i += 3) { V.forEach((p, k) => p.fromBufferAttribute(a, ix ? ix.getX(i + k) : i + k).applyMatrix4(o.matrixWorld)); tb.setFromPoints(V); if (tb.max.y - tb.min.y < .3) continue;
      n.subVectors(V[1], V[0]).cross(e.subVectors(V[2], V[0])).normalize(); if (Math.abs(n.y) < .4 && hips.some(h => tb.distanceToPoint(h) < 1.5)) V.forEach(p => wall.push(p.x, p.y, p.z)); } });
  return { near, wall };
}
// the whole body against walls: the trunk (hips, chest, head as balls) is pushed out of what is tall, sideways only, so it slides along; the push fades when there is room again
export function shellMove(B, R, tg) {
  const off = R.shell, H = R.B.H, p = v3(0, 0, 0); off.multiplyScalar(.97);
  for (let it = 0; it < 6; it++) { let worst = .001; const push = v3(0, 0, 0);
    for (const [n, r, up] of [['pelvis', .1, 0], ['chest', .1, .05], ['head', .1, .06]]) { p.copy(tg[n].p).add(off); p.y += up * H;
      for (const c of B.tall) { const q = c.projectPoint(RV(p), false); if (!q) continue; const d = v3(p.x - q.point.x, 0, p.z - q.point.z), h = d.length(), dep = Math.abs(p.y - q.point.y) < r * H ? r * H - Math.hypot(h, p.y - q.point.y) : 0; if (dep > worst && h > 1e-5) { worst = dep; push.copy(d).multiplyScalar(dep / h); } } }
    if (worst <= .001) break; off.add(push); }
  if (off.lengthSq() > 1e-8) for (const x of Object.values(tg)) x.p.add(off);
}
// every part is steered by velocity onto the animated pose (reached at the next record if nothing is in the way): no forces, so no
// instability; contacts and joints are solved after, so a blocked limb stops at the surface. The pelvis is the animation itself (kinematic).
// The joints hold exactly what the animation holds at this moment (a fixed hinge or shoulder would bend the pose with nothing touching it).
export function puppetStep(R, tg, i) {
  const S = R.B, pv = S.prev || tg, left = (PREC - i) / PHZ, x = (i + 1) / PREC;
  for (const q of S.list) { const b = q.body, t1 = tg[q.name];
    if (q.name === 'pelvis') { const t0 = pv[q.name]; b.setNextKinematicTranslation(RV(t0.p.clone().lerp(t1.p, x))); b.setNextKinematicRotation(RQ(t0.q.clone().slerp(t1.q, x))); continue; }
    const pt = tg[q.pp.name]; q.j.setAnchor1(RV(t1.p.clone().sub(pt.p).applyQuaternion(pt.q.clone().invert())));
    const v = t1.p.clone().add(PV(b.localCom()).applyQuaternion(t1.q)).sub(PV(b.worldCom())).divideScalar(left); // Rapier's linear velocity is that of the centre of mass, not of the bone
    if (v.length() > 8) v.setLength(8);
    const e = qErr(t1.q, PQ(b.rotation())).divideScalar(left); if (e.length() > 40) e.setLength(40);
    b.setLinvel(RV(v), true); b.setAngvel(RV(e), true); }
}
// the recorded corrections around time x (records), weighted by a Gaussian (40 ms), on top of the animated pose of exactly this moment
export const LOOK = 14;
export function puppetApply(R, B, i0, t, sh, x) {
  const S = R.B, m = R.a.mixer, c = Math.floor(x), w = []; let W = 0; for (let k = c - LOOK; k <= c + LOOK; k++) { const g = Math.exp(-((k - x) ** 2) / (2 * 4.8 ** 2)); W += g; w.push([B.rec[Math.min(B.rec.length - 1, Math.max(0, k))], g]); }
  R.a.g.updateMatrixWorld(true); const anim = S.list.map(q => wq(q.b)), footY = { L: wp(S.parts.footL.b).y, R: wp(S.parts.footR.b).y }; let moved = false;
  S.list.forEach((q, j) => { const o = (i0 + j) * 7, b = q.b, sum = at => { const r = v3(0, 0, 0); for (const [rec, g] of w) r.x += rec[o + at] * g, r.y += rec[o + at + 1] * g, r.z += rec[o + at + 2] * g; return r.divideScalar(W); };
    if (q.name === 'pelvis') { const d = sum(0); if (d.length() > .0005) { moved = true; for (const k of [b, R.a.o.getObjectByName('FootL'), R.a.o.getObjectByName('FootR')]) { touch(m, k); k.position.copy(k.parent.worldToLocal(wp(k).add(d))); k.updateMatrixWorld(true); } } return; }
    const r = sum(3), ang = r.length(); if (ang < .001 && !moved) return; moved = true; touch(m, b); setWorldQ(b, new THREE.Quaternion().setFromAxisAngle(ang > 1e-6 ? r.divideScalar(ang) : r.set(0, 1, 0), ang).multiply(anim[j]));
    if (q.tipL) { b.position.copy(b.parent.worldToLocal(q.pp.b.localToWorld(q.tipL.clone()))); b.updateMatrixWorld(true); } });
  // a leg pressed against something may not push its foot into the floor
  if (moved) for (const f of ['L', 'R']) { const q = S.parts['foot' + f], y = footY[f], now = wp(q.b); if (now.y < y - .01) ik2(m, S.parts['thigh' + f].b, S.parts['shin' + f].b, q.b, now.setY(y), R.B.fwd, true); }
  if (moved && m.props) props(m, t, sh.lt || 0); // held things follow the corrected hands
}
