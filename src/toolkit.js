import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { M, archShape, cloth, cvs, glowMat, noiseCanvas, pick, rng, std, tex, v2, v3 } from './util.js';
import { BASE } from './stage.js';
import { CARPETS, TILE, carpetTex } from './textures.js';

// ================= iso toolkit =================
export const D = Math.PI / 180, CAMDIST = 150;
export const NRM = new Map();
export function nrm(c, k) { const key = c; if (!NRM.has(key)) { const w = c.width, h = c.height, src = c.getContext('2d').getImageData(0, 0, w, h).data, [o, g] = cvs(w, h), img = g.createImageData(w, h);
  const L = (x, y) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const dx = (L(x + 1, y) - L(x - 1, y)) * k, dy = (L(x, y + 1) - L(x, y - 1)) * k, l = Math.hypot(dx, dy, 1), i = (y * w + x) * 4;
    img.data[i] = (-dx / l * .5 + .5) * 255; img.data[i + 1] = (dy / l * .5 + .5) * 255; img.data[i + 2] = (1 / l * .5 + .5) * 255; img.data[i + 3] = 255; }
  g.putImageData(img, 0, 0); NRM.set(key, o); } return NRM.get(key); }
export const pbr = (c, rep, o = {}, k = 3, wuv) => { const m = std({ map: tex(c, true, rep), normalMap: tex(nrm(c, k), false, rep), ...o }); if (wuv) m.userData.wuv = wuv; return m; };

// merges thousands of static pieces into one mesh per material, with world-space (box-projected) UVs
export class Batch {
  constructor() { this.m = new Map(); this.o = new THREE.Object3D(); }
  add(geo, mat, p = [0, 0, 0], r = [0, 0, 0], s = 1, pm) {
    const o = this.o; o.position.set(...p); o.rotation.set(...r); typeof s === 'number' ? o.scale.setScalar(s) : o.scale.set(...s); o.updateMatrix();
    const g = geo.index ? geo.toNonIndexed() : geo.clone(); g.applyMatrix4(pm ? pm.clone().multiply(o.matrix) : o.matrix);
    for (const k in g.attributes) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!this.m.has(mat)) this.m.set(mat, []); this.m.get(mat).push(g);
  }
  build(parent, cast = true) {
    for (const [mat, gs] of this.m) {
      const g = mergeGeometries(gs), ws = mat.userData.wuv;
      if (ws) { const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
        for (let i = 0; i < p.count; i++) { const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
          if (ay >= ax && ay >= az) uv.setXY(i, p.getX(i) / ws, p.getZ(i) / ws); else if (ax >= az) uv.setXY(i, p.getZ(i) / ws, p.getY(i) / ws); else uv.setXY(i, p.getX(i) / ws, p.getY(i) / ws); } }
      const m = new THREE.Mesh(g, mat); m.castShadow = cast && !mat.userData.noCast; m.receiveShadow = true; parent.add(m);
    }
  }
}

export const BOX = new THREE.BoxGeometry(1, 1, 1), PLANE = new THREE.PlaneGeometry(1, 1), DOME = new THREE.SphereGeometry(1, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2);
export const JAR = new THREE.LatheGeometry([[0, 0], [.12, .02], [.2, .16], [.17, .34], [.09, .42], [.11, .46]].map(v2), 12);
export const SACK = new THREE.SphereGeometry(.3, 12, 8), CRATE = new RoundedBoxGeometry(.6, .5, .6, 1, .04), CYL = new THREE.CylinderGeometry(1, 1, 1, 14);
export const ARCHG = {}; export const archG = (w, h) => ARCHG[w + '_' + h] ||= new THREE.ShapeGeometry(archShape(w, h), 6);
export const TENTC = (() => { const [c, g] = cvs(128, 128); g.fillStyle = '#2e2620'; g.fillRect(0, 0, 128, 128); for (let x = 0; x < 128; x += 32) { g.fillStyle = '#4a3c30'; g.fillRect(x, 0, 10, 128); g.fillStyle = '#7a3a2a'; g.fillRect(x + 14, 0, 3, 128); } return c; })();
export const SAND = (() => { const c = noiseCanvas(256, 23, 12), g = c.getContext('2d'); g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(0, 0, 256, 256); return c; })();

// ---------- external assets (Poly Haven textures/HDRIs, Quaternius + Poly by Google models) ----------
export const LM = new THREE.LoadingManager(); let loading = false, waiting = []; LM.onStart = () => loading = true; LM.onLoad = () => { loading = false; waiting.splice(0).forEach(f => f()); };
export const texReady = () => loading ? new Promise(r => waiting.push(r)) : Promise.resolve(); // every texture asked for so far is loaded
export const TL = new THREE.TextureLoader(LM), AS = {}, PALMS = ['palm1', 'palm2', 'palm3'];
export function ptex(id, rep) { const ld = (m, srgb) => { const t = TL.load(`${BASE}tex/${id}_${m}.jpg`); t.wrapS = t.wrapT = THREE.RepeatWrapping; if (rep) t.repeat.set(...rep); t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  const arm = ld('arm'); return { map: ld('diff', true), normalMap: ld('nor_gl'), aoMap: arm, roughnessMap: arm, roughness: 1 }; }
export const pw = (id, wuv, color) => { const m = std({ ...ptex(id), color }); m.userData.wuv = wuv; return m; };
export const HEIGHT = {};
export function fit(key, obj) { if (!HEIGHT[key]) { const o = AS[key].scene; o.updateMatrixWorld(true); HEIGHT[key] = new THREE.Box3().setFromObject(o, true).getSize(v3(0, 0, 0)).y; } return 1 / HEIGHT[key]; }
export function prop(parent, key, pos, h, ry = 0) { const g = new THREE.Group(), o = AS[key].scene.clone(true); o.scale.setScalar(h * fit(key)); o.traverse(m => { if (m.isMesh) m.castShadow = m.receiveShadow = true; }); g.add(o); g.position.set(...pos); g.rotation.y = ry; parent.add(g); return g; }
export const ROBES = ['#6a2a24', '#2a3a5a', '#8a6a3a', '#3a4a32', '#4a2a44', '#c8b48a', '#2e2a26', '#7a4a2a', '#e6dcc4', '#1f4a4a', '#5a5048'];
export const CLOTH = /Brown|Green|Blue|Beige|Red|White|Orange|Grey|Black|LightBrown|DarkBrown/;
const hash = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 1) % 2147483645 + 1; };
export function actor(scene, kind, { clip = 'Idle_Neutral', robe = false, t0 = 0, speed = 1 } = {}) {
  const src = AS[kind], o = cloneSkinned(src.scene), g = new THREE.Group(), R = rng(hash(`${kind} ${scene.children.length} ${scene.userData.mix?.length}`)); // robe colours: the same on every load
  o.scale.setScalar(1.75 * fit(kind)); g.add(o); scene.add(g);
  const tint = {}; o.traverse(m => { if (!m.isMesh) return; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; if (m.name === 'Sword') m.visible = false;
    const n = m.material.name; if (kind === 'king' && n === 'Gold') { m.material = m.material.clone(); m.material.color.set('#e8dcc0'); }
    else if (robe && CLOTH.test(n) && !/Skin|Hair|Eye/.test(n)) { m.material = m.material.clone(); m.material.color.set(tint[n] ||= pick(ROBES, R)); m.material.roughness = .9; } });
  const mixer = new THREE.AnimationMixer(o), a = src.animations.find(c => c.name.split('|').pop() === clip) || src.animations[0];
  mixer.clipAction(a).play(); mixer.kind = kind; mixer.t0 = t0; mixer.speed = speed; (scene.userData.mix ||= []).push(mixer);
  return mixer.a = { g, o, mixer };
}
export function hold(act, obj, off = [0, -.16, 0]) { act.mixer.setTime(0); act.g.updateMatrixWorld(true); const b = act.o.getObjectByName('WristR');
  obj.position.copy(b.getWorldPosition(v3(0, 0, 0))).add(v3(...off)); act.g.parent.add(obj); obj.updateMatrixWorld(true); b.attach(obj); }

export let MAT;
export function makeMats() {
  MAT = {
    adobe: pw('clay_plaster', 2.5, '#f6dcb8'), adobe2: pw('patterned_clay_plaster', 2.5, '#e2c29c'),
    brick: pw('red_sandstone_wall', 1.4, '#ffffff'), brickD: pw('red_sandstone_wall', 1.4, '#9a8a7a'),
    plaster: pw('patterned_clay_plaster', 3, '#f6e8d0'), tile: Object.assign(std({ map: tex(TILE), roughness: .35 }), { userData: { wuv: 1.4 } }),
    dark: std({ color: '#140e0a', roughness: 1 }), door: std({ color: '#4a2e1e', roughness: .7 }), wood: std({ color: '#5a3a22', roughness: .8 }),
    glow: glowMat('#ffb15c', 2.4), clay: std({ color: '#a8603a', roughness: .6 }), blueclay: std({ color: '#2f6f86', roughness: .4 }),
    bark: std({ color: '#5e4632', roughness: 1 }), frond: std({ color: '#4c6c2c', roughness: .75, side: THREE.DoubleSide }), date: std({ color: '#8a3a14' }),
    leaf: std({ color: '#4a6a30', roughness: .9, flatShading: true }), leaf2: std({ color: '#5f7a34', roughness: .9, flatShading: true }),
    rock: std({ ...ptex('rock_boulder_dry'), color: '#d8b898', flatShading: true }), sackM: cloth('#c9b48a'), crateM: std({ color: '#7a5a3a', roughness: .85 }),
    rugs: CARPETS.map(p => std({ map: carpetTex(p), roughness: 1, side: THREE.DoubleSide })),
    tent: Object.assign(std({ map: tex(TENTC, true, [2, 1]), roughness: 1, side: THREE.DoubleSide }), {}),
    water: new THREE.MeshPhysicalMaterial({ color: '#163c40', roughness: .06, metalness: 0, clearcoat: 1, clearcoatRoughness: .05, envMapIntensity: 1.2 }),
  };
  MAT.glow.userData.noCast = true;
}

// ---------- props ----------
export function house(B, R, x, z, w, d, h, night) {
  const wall = R() < .5 ? MAT.adobe : MAT.adobe2, b = (p, s, m = wall) => B.add(BOX, m, p, [0, 0, 0], s);
  b([x, h / 2, z], [w, h, d]);
  const pt = .14, ph = .4; b([x, h + ph / 2, z + d / 2 - pt / 2], [w, ph, pt]); b([x, h + ph / 2, z - d / 2 + pt / 2], [w, ph, pt]); b([x + w / 2 - pt / 2, h + ph / 2, z], [pt, ph, d - 2 * pt]); b([x - w / 2 + pt / 2, h + ph / 2, z], [pt, ph, d - 2 * pt]);
  const r = R();
  if (r < .2) { const bx = x - w / 2 + .62, bz = z - d / 2 + .62, bh = h + 2.2 + R() * 1.8; b([bx, bh / 2, bz], [1.1, bh, 1.1]); b([bx, bh + .08, bz], [1.28, .16, 1.28]);
    for (let k = -1; k <= 1; k++) { b([bx + .56, bh - .8, bz + k * .3], [.04, 1.1, .14], MAT.dark); b([bx + k * .3, bh - .8, bz + .56], [.14, 1.1, .04], MAT.dark); } }
  else if (r < .36) B.add(DOME, MAT.plaster, [x, h, z], [0, 0, 0], [Math.min(w, d) * .32, Math.min(w, d) * .26, Math.min(w, d) * .32]);
  if (R() < .35) { const hx = x + w / 2 - .75, hz = z - d / 2 + .75; b([hx, h + .8, hz], [1.1, 1.6, 1.1]); B.add(archG(.5, .7), MAT.door, [hx, h, hz + .56]); }
  if (R() < .45) for (let k = 0; k < 2 + R() * 3; k++) B.add(JAR, R() < .3 ? MAT.blueclay : MAT.clay, [x + (R() - .5) * (w - .9), h, z + (R() - .5) * (d - .9)], [0, 0, 0], 1 + R() * .5);
  if (R() < .22) B.add(PLANE, pick(MAT.rugs, R), [x + (R() - .5) * (w - 1.3), h + ph - .55, z + d / 2 + .02], [0, 0, 0], [.85, 1.15, 1]);
  if (R() < .6) B.add(archG(.8, 1.3), MAT.door, [x + (R() - .5) * (w - 1.2), 0, z + d / 2 + .01]); else B.add(archG(.8, 1.3), MAT.door, [x + w / 2 + .01, 0, z + (R() - .5) * (d - 1.2)], [0, Math.PI / 2, 0]);
  for (let k = 0; k < 1 + R() * 2.5; k++) { const wy = 1.4 + R() * Math.max(.1, h - 2.3), m = night && R() < .5 ? MAT.glow : MAT.dark;
    if (R() < .5) B.add(archG(.36, .42), m, [x + (R() - .5) * (w - .8), wy, z + d / 2 + .01]); else B.add(archG(.36, .42), m, [x + w / 2 + .01, wy, z + (R() - .5) * (d - .8)], [0, Math.PI / 2, 0]); }
}
// grid city with streets every 5th row/column; skip(x,z) leaves room for set pieces
export function city(B, R, x0, x1, z0, z1, night, skip, step = 3.5) {
  const lamps = [];
  for (let i = 0, x = x0; x < x1; i++, x += step) for (let j = 0, z = z0; z < z1; j++, z += step) {
    if (i % 5 === 2 || j % 5 === 2) { if (night && i % 5 === 2 && j % 5 === 2) lamps.push([x + step / 2, z + step / 2]); continue; }
    const cx = x + step / 2 + (R() - .5) * .3, cz = z + step / 2 + (R() - .5) * .3; if (skip && skip(cx, cz)) continue; if (R() < .06) continue;
    house(B, R, cx, cz, step - .7 - R() * .5, step - .7 - R() * .5, 2.4 + R() * 3, night);
  }
  return lamps;
}
export const FROND = (() => { const L = 2.6, g = new THREE.PlaneGeometry(.62, L, 2, 10); g.translate(0, L / 2, 0); const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i), t = y / L, x = p.getX(i) * (1 - t * .8); p.setX(i, x); p.setZ(i, -.55 * t + 1.5 * t * t + Math.abs(x) * .35); }
  g.rotateX(Math.PI / 2); g.computeVertexNormals(); return g; })();
export function palm(parent, R, x, y, z, h = 4.2 + R() * 2.2) {
  const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); const top = v3((R() - .5) * 1.4, h, (R() - .5) * 1.4);
  M(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([v3(0, 0, 0), v3(top.x * .2, h * .5, top.z * .2), top]), 12, .16, 8), MAT.bark, null, g);
  for (let i = 0; i < 12; i++) { const f = M(FROND, MAT.frond, top.toArray(), g); f.rotation.set((R() - .5) * .5 - .15, i / 12 * Math.PI * 2 + R() * .3, 0, 'YXZ'); f.scale.setScalar(.8 + R() * .4); }
  for (let i = 0; i < 5; i++) M(new THREE.SphereGeometry(.13, 8, 6), MAT.date, [top.x + (R() - .5) * .45, h - .25, top.z + (R() - .5) * .45], g);
  return g;
}
export function tree(parent, R, x, y, z, s = 1) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.scale.setScalar(s); parent.add(g);
  M(new THREE.CylinderGeometry(.11, .2, 1.8, 8), MAT.bark, [0, .9, 0], g);
  for (let k = 0; k < 7; k++) M(new THREE.IcosahedronGeometry(.55 + R() * .45, 1), R() < .5 ? MAT.leaf : MAT.leaf2, [(R() - .5) * 1.4, 2 + R() * 1.1, (R() - .5) * 1.4], g);
  return g;
}
export function tent(parent, x, z, ry, sc = 1) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; g.scale.setScalar(sc); parent.add(g);
  const geo = new THREE.PlaneGeometry(4.4, 3.4, 22, 12); geo.rotateX(-Math.PI / 2); const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const X = p.getX(i), Z = p.getZ(i), ridge = 1 - Math.pow(Math.abs(Z) / 1.7, 1.4) * .8; p.setY(i, (1.9 - .22 * Math.abs(Math.sin(X / 4.4 * Math.PI * 2))) * ridge); }
  geo.computeVertexNormals(); M(geo, MAT.tent, null, g);
  M(new THREE.PlaneGeometry(4.4, .5), MAT.tent, [0, .25, -1.7], g);
  for (const X of [-2.2, 0, 2.2]) M(new THREE.CylinderGeometry(.04, .04, 1.9, 6), MAT.wood, [X, .95, 0], g);
  M(new THREE.PlaneGeometry(2.4, 1.6), MAT.rugs[1], [0, .02, -.2], g, { r: [-Math.PI / 2, 0, 0], cast: false });
  for (const X of [-.8, .8]) M(new THREE.CapsuleGeometry(.18, .5, 4, 8), cloth('#7a2a2a'), [X, .18, -1.1], g, { r: [0, 0, Math.PI / 2] });
  return g;
}
export const PG = { robe: new THREE.LatheGeometry([[.24, 0], [.22, .3], [.17, .62], [.12, .8], [.08, .86]].map(v2), 14), head: new THREE.SphereGeometry(.1, 12, 8), tur: new THREE.SphereGeometry(.12, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), basket: new THREE.CylinderGeometry(.17, .12, .14, 10) };
export const CM = new Map(), cm = c => { if (!CM.has(c)) CM.set(c, cloth(c)); return CM.get(c); };
export const SKIN = std({ color: '#c99a78', roughness: .6 });
export const PCOL = ['#7a2a2a', '#2a4a7a', '#c98b2e', '#3f6a4a', '#5a3a5a', '#d8c8a0', '#3a3a44', '#8a5a3a', '#efe4cc', '#1f5a5a'];
export function person(R) { const g = new THREE.Group(); M(PG.robe, cm(pick(PCOL, R)), null, g); M(PG.head, SKIN, [0, .96, 0], g); M(PG.tur, cm(pick(['#efe4cc', '#d8c8a0', '#1a1a1a', '#3a4a6a'], R)), [0, 1, 0], g, { s: [1, .9, 1] });
  if (R() < .2) M(PG.basket, std({ color: '#a8804a' }), [0, 1.16, 0], g); g.scale.setScalar(1.45 * (.88 + R() * .16)); return g; }
export function cargo(B, R, x, z, n = 6) { for (let k = 0; k < n; k++) { const px = x + (R() - .5) * 1.6, pz = z + (R() - .5) * 1.6, t = R();
  if (t < .4) B.add(SACK, MAT.sackM, [px, .22, pz], [0, R() * 3, 0], [1, .75, .8]); else if (t < .75) B.add(CRATE, MAT.crateM, [px, .25, pz], [0, R() * 3, 0]); else B.add(JAR, MAT.clay, [px, 0, pz], [0, 0, 0], 1.3); } }
export function scatter(parent, geo, mat, n, R, fn, cast = true) {
  const im = new THREE.InstancedMesh(geo, mat, n), o = new THREE.Object3D(); let k = 0;
  for (let i = 0; i < n * 4 && k < n; i++) { const r = fn(R); if (!r) continue; o.position.set(...r.p); o.rotation.set(R() * .4, R() * 6.3, R() * .4); o.scale.set(...(r.s || [1, 1, 1])); o.updateMatrix(); im.setMatrixAt(k++, o.matrix); }
  im.count = k; im.castShadow = cast; im.receiveShadow = true; parent.add(im); return im;
}
export const isoDir = (yaw, elev) => v3(Math.sin(yaw * D) * Math.cos(elev * D), Math.sin(elev * D), Math.cos(yaw * D) * Math.cos(elev * D));
// screen axes on the ground for the default 45° yaw: up-screen and right-screen
export const UP = v3(-Math.SQRT1_2, 0, -Math.SQRT1_2), RIGHT = v3(Math.SQRT1_2, 0, -Math.SQRT1_2);
export const at = (u, r, y = 0) => [UP.x * u + RIGHT.x * r, y, UP.z * u + RIGHT.z * r];

