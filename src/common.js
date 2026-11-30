// Shared set helpers.
// A set's anim(t, sh): sh.beat picks what is on stage, sh.lt is seconds since the shot started.
import * as THREE from 'three';
import { AS, CAMDIST, CLOTH, actor, ptex } from './toolkit.js';
import { ENV_NIGHT } from './stage.js';
import { M, particles, shadowize, std, v3 } from './util.js';

export const STORY_SETS = {}; // name -> builder; a video's sets register here: Object.assign(STORY_SETS, { mySet: setMySet })
export const SHOTS = [];     // storyboard shots: grades for sets that don't carry their own `post`
export const G = (o = {}) => ({ grain: .03, vignette: .45, ca: .0008, sat: 1.05, contrast: 1.05, tint: [1, 1, 1], ...o });
export const NIGHT = (s, bg, seed) => {
  s.background = new THREE.Color(bg); s.fog = new THREE.Fog(bg, CAMDIST + 4, CAMDIST + 60); s.environment = ENV_NIGHT;
  s.add(new THREE.HemisphereLight('#4a5ca0', '#120c08', .6));
  const moon = new THREE.DirectionalLight('#a8c0ff', 2.2); moon.position.set(-22, 30, -4); shadowize(moon, 26, 4096); s.add(moon);
  M(new THREE.PlaneGeometry(200, 200), std({ ...ptex('dry_mud_field_001', [60, 60]), color: '#b89878' }), null, s, { r: [-Math.PI / 2, 0, 0], cast: false });
};
// one actor per pose; beats switch visibility. hold: 'end' freezes the clip's last frame (Death = lying down)
export function pose(s, kind, clip, pos, look, o = {}) {
  const a = actor(s, kind, { clip, ...o }); a.kind = kind; a.g.position.set(...pos);
  if (typeof look === 'number') a.g.rotation.y = look; else a.g.lookAt(look[0], pos[1], look[1]);
  if (o.hold === 'end') a.mixer.hold = AS[kind].animations.find(c => c.name.endsWith(clip)).duration - .02;
  return a; // hair/backpack sway: sway(a) in _rig.js, off for now
}
export const recolor = (a, col) => a.o.traverse(m => { if (m.isMesh && CLOTH.test(m.material.name) && !/Skin|Hair|Eye/.test(m.material.name)) { m.material = m.material.clone(); m.material.color.set(col); } });
export const show = (map, beat) => { for (const k in map) for (const o of [].concat(map[k])) (o.g || o).visible = k.split(' ').includes(beat); };
export const GOLD = std({ color: '#ffc23a', metalness: 1, roughness: .25, emissive: '#6a4200', emissiveIntensity: .6 });


// ---- Poly Haven CC0 props (real-world metres, loaded by the engine from assets/models/ph/<id>/<id>.gltf) ----
export const PH = ['wooden_crate_01', 'wooden_crate_02', 'old_military_crate', 'wooden_military_crate', 'ammo_box', 'vintage_suitcase', 'wooden_barrels_01', 'barrel_03',
  'metal_jerrycan', 'metal_jerrycan_green', 'wooden_bucket_01', 'cement_bag', 'compost_bags', 'stone_fire_pit', 'folding_wooden_stool', 'wooden_picnic_table',
  'wine_bottles_01', 'wooden_lantern_01', 'dead_tree_trunk', 'dead_tree_trunk_02', 'rock_moss_set_01', 'namaqualand_boulder_02', 'boulder_01', 'grass_medium_01', 'tree_stump_01', 'wooden_ladder',
  'sledgehammer_01', 'trowel_01', 'plastic_monobloc_chair_01', 'street_lamp_01', 'mounted_fluorescent_lights', 'old_bed_frame', 'painted_wooden_chair_01', 'vintage_oil_lamp',
  'flower_gazania', 'potted_plant_02', 'wooden_candlestick', 'brass_candleholders', 'wooden_bucket_02', 'plastic_bottle_gallon', 'painted_wooden_table',
  'metal_office_desk', 'office_notepads', 'clipboard', 'stationery_supplies', 'drawer_cabinet', 'hanging_industrial_lamp', 'wall_clock', 'fancy_picture_frame_01',
  'painted_wooden_bench', 'standing_chalkboard_01', 'wooden_bookshelf_worn', 'book_encyclopedia_set_01', 'ArmChair_01', 'CoffeeTable_01', 'mantel_clock_01', 'desk_lamp_arm_01',
  'bolt_action_rifle_7_62', 'pine_tree_01', 'covered_car', 'wooden_display_shelves_01', 'Television_01', 'round_spectacles', 'portable_cassette_player'];
// extra GLBs (assets/models/<k>.glb) and HDR environments (assets/hdr/<k>.hdr -> ENVX[k]), loaded by the engine at init
export const GLBX = ['pickup', 'bed_single', 'ewer'], HDRX = ['graveyard_pathways', 'hospital_room', 'narrow_moonlit_road', 'kloofendal_overcast', 'unfinished_office_night', 'reading_room', 'old_room', 'misty_dawn', 'modern_buildings_night'], ENVX = {};
export function ph(parent, key, pos, ry = 0, sc = 1) {
  const o = AS[key].scene.clone(true); o.traverse(m => { if (m.isMesh) m.castShadow = m.receiveShadow = true; });
  o.position.set(...pos); o.rotation.y = ry; o.scale.setScalar(sc); parent.add(o); return o;
}
// many copies of one prop as instanced meshes: fn(i) -> [x, z, ry, scale, y] or null
export function phMany(parent, key, n, fn) {
  const src = AS[key].scene, list = Array.from({ length: n }, (_, i) => fn(i)).filter(Boolean), mt = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  src.updateMatrixWorld(true);
  src.traverse(m => { if (!m.isMesh) return; const im = new THREE.InstancedMesh(m.geometry, m.material, list.length); im.castShadow = im.receiveShadow = true; im.frustumCulled = false;
    list.forEach(([x, z, ry, sc, y = 0], i) => im.setMatrixAt(i, mt.compose(v3(x, y, z), q.setFromEuler(e.set(0, ry, 0)), v3(sc, sc, sc)).multiply(m.matrixWorld)));
    parent.add(im); });
}
// ground that stays flat where the action is and rolls into hills outside it
export function terrain(s, id, col, rep = 60, amp = 4, flat = 16) {
  const g = new THREE.PlaneGeometry(260, 260, 180, 180), p = g.attributes.position;
  const H = (x, y) => THREE.MathUtils.smoothstep(Math.hypot(x, y), flat, flat * 2.6) * amp * (Math.sin(x * .09) * Math.cos(y * .07) + .5 * Math.sin(x * .23 + y * .17) + .25 * Math.sin(x * .61 - y * .47) + .6);
  for (let i = 0; i < p.count; i++) p.setZ(i, H(p.getX(i), p.getY(i)));
  g.computeVertexNormals();
  const m = M(g, std({ ...ptex(id, [rep, rep]), color: col }), null, s, { r: [-Math.PI / 2, 0, 0], cast: false });
  m.userData.h = (x, z) => H(x, -z); return m; // ground height at world (x, z), for footIK
}
// warm/cool back light that cuts characters out of the background (no shadows)
export const rim = (s, pos, col, k) => { const l = new THREE.DirectionalLight(col, k); l.position.set(...pos); s.add(l); return l; };
// drifting motes (dust, ash, snow): fall < 0 falls, > 0 rises; positions are a pure function of t (frames render out of order)
export function motes(s, n, box, col, size, fall, seed, opacity = .6) {
  const m = particles(n, box, col, size, seed); m.material.blending = THREE.NormalBlending; m.material.opacity = opacity; s.add(m);
  const p = m.geometry.attributes.position, y0 = Float32Array.from({ length: p.count }, (_, i) => p.getY(i)), x0 = Float32Array.from({ length: p.count }, (_, i) => p.getX(i)), hgt = box[4] - box[1];
  return t => { for (let i = 0; i < p.count; i++) { p.setY(i, box[1] + (((y0[i] - box[1] + fall * t) % hgt) + hgt) % hgt); p.setX(i, x0[i] + Math.sin(t * .7 + i) * .15); } p.needsUpdate = true; };
}
// blocking safety net: push each mover out of every other visible body (xz circles, radius .r, default .35)
export function separate(movers, bodies) {
  for (const a of movers) { const A = a.g || a; if (!A.visible) continue;
    for (const b of bodies) { const B = b.g || b; if (B === A || !B.visible) continue;
      const dx = A.position.x - B.position.x, dz = A.position.z - B.position.z, d = Math.hypot(dx, dz), r = (A.r ?? .35) + (B.r ?? .35);
      if (d < r && d > 1e-4) { A.position.x = B.position.x + dx / d * r; A.position.z = B.position.z + dz / d * r; } } }
}
