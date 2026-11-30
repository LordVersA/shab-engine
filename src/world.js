// Weather + air (rain, snow, blowing dust, ground mist, haze, wet / snowy ground) and background crowds.
// Pasted into the engine after _common.js / _rig.js. Everything is a pure function of t (frames render out of order).
import * as THREE from 'three';
import { cvs, pick, rng, std, tex, v3 } from './util.js';
import { CAMDIST, actor, ptex } from './toolkit.js';
import { clipOf, footIK, walkPath } from './rig.js';

export let W_DOT;
export const wDot = () => W_DOT ||= (() => { const [c, g] = cvs(64, 64), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.45, 'rgba(255,255,255,.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return tex(c); })();
export const wrap = (x, a, w) => a + (((x - a) % w) + w) % w;

// n particles in box [x0,y0,z0,x1,y1,z1] moving at vel (wrapping around the box). streak > 0: lines streak seconds long (rain).
export function drift(n, box, vel, { col = '#fff', size = .04, opacity = .6, wob = 0, streak = 0, seed = 1 } = {}) {
  const r = rng(seed), P0 = Float32Array.from({ length: n * 3 }, (_, i) => box[i % 3] + r() * (box[i % 3 + 3] - box[i % 3])), W = [0, 1, 2].map(k => box[k + 3] - box[k]);
  const g = new THREE.BufferGeometry(), pos = new Float32Array(n * 3 * (streak ? 2 : 1)); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = streak ? new THREE.LineBasicMaterial({ color: col, transparent: true, opacity, depthWrite: false, fog: true })
    : new THREE.PointsMaterial({ color: col, size, map: wDot(), transparent: true, opacity, depthWrite: false, fog: true, sizeAttenuation: true });
  const o = streak ? new THREE.LineSegments(g, mat) : new THREE.Points(g, mat); o.frustumCulled = false;
  o.update = t => { for (let i = 0; i < n; i++) { const p = [0, 1, 2].map(k => wrap(P0[i * 3 + k] + vel[k] * t + (k !== 1 && wob ? Math.sin(t * (.6 + (i % 7) * .1) + i) * wob : 0), box[k], W[k]));
      if (streak) { pos.set(p, i * 6); pos.set([p[0] - vel[0] * streak, p[1] - vel[1] * streak, p[2] - vel[2] * streak], i * 6 + 3); } else pos.set(p, i * 3); }
    g.attributes.position.needsUpdate = true; };
  return o;
}
// soft sprites (dust clouds, ground mist): each lives `life` s, fading in and out while it drifts at vel and grows
export function puffs(n, box, vel, { col = '#fff', size = 3, opacity = .25, life = 6, seed = 1 } = {}) {
  const grp = new THREE.Group(), S = Array.from({ length: n }, () => grp.add(new THREE.Sprite(new THREE.SpriteMaterial({ map: wDot(), color: col, transparent: true, depthWrite: false, fog: true }))) && grp.children.at(-1));
  grp.update = t => S.forEach((sp, i) => { const u = t / life + i / n, cyc = Math.floor(u), ph = u - cyc, r = rng(seed * 997 + i * 131 + cyc * 7919);
    sp.position.set(box[0] + r() * (box[3] - box[0]) + vel[0] * ph * life, box[1] + r() * (box[4] - box[1]) + vel[1] * ph * life, box[2] + r() * (box[5] - box[2]) + vel[2] * ph * life);
    sp.scale.setScalar(size * (.6 + r() * .6) * (1 + ph * .6)); sp.userData.o = Math.sin(Math.PI * ph) * opacity; });
  // fade puffs close to the lens (a sprite in front of the camera would wash out the whole frame)
  S.forEach(sp => sp.onBeforeRender = (r, sc, cam) => sp.material.opacity = sp.userData.o * THREE.MathUtils.smoothstep(sp.position.distanceTo(cam.position) - sp.scale.x / 2, 1, 5));
  return grp;
}
// weather(s, kind, { at: [x, z], r, wind: [x, z], k }): 'rain' | 'snow' | 'dust' | 'mist'. Returns a group: anim.push(w.update), w.visible per beat.
// It covers a box of half-width r around `at` (put it where the camera looks); k scales the amount.
export function weather(s, kind, { at = [0, 0], r = 8, wind = [0, 0], k = 1, col, seed = 7 } = {}) {
  const [cx, cz] = at, [wx, wz] = wind, B = h => [cx - r, 0, cz - r, cx + r, h, cz + r], grp = new THREE.Group(), N = x => Math.round(x * k * r * r / 64); // counts are for r = 8
  if (kind === 'rain') grp.add(drift(N(9000), B(10), [wx, -9, wz], { col: col || '#d0d8e4', opacity: .4, streak: .045, seed }));
  if (kind === 'snow') grp.add(drift(N(9000), B(9), [wx * .6, -.9, wz * .6], { col: col || '#ffffff', size: .06, opacity: .9, wob: .35, seed }));
  if (kind === 'dust') { grp.add(drift(N(9000), B(3), [wx, .15, wz], { col: col || '#a88458', size: .03, opacity: .8, wob: .15, seed }));
    grp.add(puffs(N(60), B(1.5), [wx * .8, .1, wz * .8], { col: col || '#a88058', size: 3, opacity: .28, life: 3, seed })); }
  if (kind === 'mist') grp.add(puffs(N(70), B(.6), [wx * .3 + .1, .02, wz * .3], { col: col || '#dfe4ea', size: 5, opacity: .16, life: 14, seed }));
  s.add(grp); grp.update = t => grp.visible && grp.children.forEach(c => c.update(t)); return grp;
}
// distance haze: col, starting `near` m past the subject, solid at `far`. sky: also paint the background (thick fog / rain)
export function haze(s, col, near, far, sky = far < 90) { s.fog = new THREE.Fog(col, CAMDIST + near, CAMDIST + far); if (sky) s.background = new THREE.Color(col); }
// wet / snow-covered ground: ground(meshes, { wet: 0..1, snow: 0..1 }) on the ground meshes. wet: darker + glossy;
// snow: a snow layer over it (opacity = snow). Call it once while building the set (loads the snow texture), then per beat.
export let W_SNOW;
export function ground(meshes, { wet = 0, snow = 0 } = {}) {
  for (const o of [].concat(meshes)) { const m = o.material, u = m.userData.dry ||= { c: m.color.clone(), r: m.roughness, e: m.envMapIntensity };
    m.color.copy(u.c).multiplyScalar(1 - .5 * wet); m.roughness = u.r * (1 - .75 * wet); m.envMapIntensity = u.e * (1 + 1.5 * wet);
    if (!o.userData.snow) { W_SNOW ||= std({ ...ptex('snow_02', [30, 30]), color: '#f4f6fa', transparent: true, polygonOffset: true, polygonOffsetFactor: -2 });
      const c = new THREE.Mesh(o.geometry, W_SNOW.clone()); c.receiveShadow = true; o.add(c); o.userData.snow = c; }
    if (o.userData.snow) { o.userData.snow.visible = snow > 0; o.userData.snow.material.opacity = snow; } }
}

// ---- crowds of 20-50 extras: random people, outfits, skin and hair; idles, talking pairs, walkers in lanes ----
export const CROWD_KINDS = ['casualman', 'woman', 'farmer', 'woman2', 'businessman', 'suitwoman', 'worker', 'punkwoman', 'adventurer'];
export const CROWD_CLIPS = {
  market: ['Idle_Loop', 'Idle_Talking_Loop', 'Idle_Talking_Loop', 'Idle_FoldArms_Loop', 'Yes', 'Idle_No_Loop', 'Consume'],
  square: ['Idle_Loop', 'Idle_Loop', 'Idle_Talking_Loop', 'Idle_FoldArms_Loop', 'Idle_Rail_Loop'],
  protest: ['Punch_Cross', 'Idle_Rail_Call', 'Yes', 'Idle_Talking_Loop', 'Idle_Loop', 'Idle_No_Loop'],
};
export const OUTFIT = ['#3a4a5a', '#5a3a2a', '#6a6a5a', '#2a2a2a', '#7a5a3a', '#4a5a3a', '#8a7a6a', '#5a2a2a', '#2a3a4a', '#9a8a6a', '#3a3a4a', '#6a4a5a', '#c8c0b0', '#4a4a4a', '#7a3a2a', '#365050'];
export const HAIR = ['#120c08', '#1e140c', '#2e1e12', '#4a3220', '#6a6058', '#9a7a4a'];
// new clothes per cloth material, skin tone and hair colour for one person
export function outfit(a, R, cols = OUTFIT) {
  const skin = .55 + R() * .55, hair = pick(HAIR, R), C = {};
  a.o.traverse(m => { if (!m.isMesh) return; const n = m.material.name; if (/Eye$|Gold/.test(n)) return;
    m.material = m.material.clone();
    if (/Skin/.test(n)) m.material.color.multiplyScalar(skin); else if (/Hair|Eyebrow|Moustache/.test(n)) m.material.color.set(hair); else m.material.color.set(C[n] ||= pick(cols, R)); });
}
// crowd(s, n, { area: [x0, z0, x1, z1], look: [x, z] | null, mood, walk: 0..1, dir: [x, z], keep: [[x, z, r]], gap, seed, kinds, cols, ground })
// look: everyone faces that point (a speaker, a stage); null: market mode (talkers face their nearest neighbour, the rest any way).
// walk: share of people crossing along dir (half each way), each in its own lane, so nobody walks through anybody. keep: empty circles.
export function crowd(s, n, { area = [-6, -6, 6, 6], look = null, mood = 'market', walk = 0, dir = [1, 0], keep = [], gap = .8, seed = 1, kinds = CROWD_KINDS, cols = OUTFIT, ground, v = 1.25 } = {}) {
  const R = rng(seed), [x0, z0, x1, z1] = area, d = v3(dir[0], 0, dir[1]).normalize(), nrm = v3(-d.z, 0, d.x), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const across = p => (p[0] - cx) * nrm.x + (p[1] - cz) * nrm.z, ext = Math.abs((x1 - x0) / 2 * nrm.x) + Math.abs((z1 - z0) / 2 * nrm.z), lenA = Math.abs((x1 - x0) / 2 * d.x) + Math.abs((z1 - z0) / 2 * d.z);
  const nw = Math.round(n * walk), lanes = Array.from({ length: nw }, (_, i) => -ext + (i + .5) * 2 * ext / nw + (R() - .5) * .3), out = [];
  const make = kind => { const a = actor(s, kind, { t0: R() * 10, speed: .9 + R() * .2 }); a.kind = kind; outfit(a, R, cols); if (ground) footIK(a, ground); return a; };
  lanes.forEach((l, i) => { const sg = i % 2 ? 1 : -1, along = (R() - .5) * 2 * lenA, p = (u) => [cx + nrm.x * l + d.x * u, 0, cz + nrm.z * l + d.z * u];
    const a = make(pick(kinds, R)); walkPath(a, [p(along), p(along + sg * 30), p(along + sg * 60)], { v: v * (.85 + R() * .3), acc: .05 }); out.push(a); });
  const pts = [], free = (x, z) => pts.every(q => Math.hypot(q[0] - x, q[1] - z) > gap) && keep.every(([kx, kz, kr]) => Math.hypot(kx - x, kz - z) > kr)
    && lanes.every(l => Math.abs(across([x, z]) - l) > .55);
  for (let tries = 0; pts.length < n - nw && tries < 4000; tries++) { const x = x0 + R() * (x1 - x0), z = z0 + R() * (z1 - z0); if (free(x, z)) pts.push([x, z]); }
  pts.forEach(([x, z]) => { const clip = pick(CROWD_CLIPS[mood] || CROWD_CLIPS.market, R), a = make(pick(kinds, R)); a.g.position.set(x, 0, z);
    a.mixer.stopAllAction(); a.mixer.clipAction(clipOf(a.kind, clip)).play();
    let f = look; if (!f) { const nb = pts.filter(q => q[0] !== x || q[1] !== z).sort((p, q) => Math.hypot(p[0] - x, p[1] - z) - Math.hypot(q[0] - x, q[1] - z))[0];
      f = nb && Math.hypot(nb[0] - x, nb[1] - z) < 1.8 && /Talk|Yes|No/.test(clip) ? nb : [x + Math.sin(R() * 7), z + Math.cos(R() * 7)]; }
    a.g.lookAt(f[0], 0, f[1]); if (look) a.g.rotation.y += (R() - .5) * .6; out.push(a); });
  return out;
}
