import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { M, cloth, folds, glowMat, hdr, particles, std, v2, v3 } from './util.js';
import { faceTex } from './textures.js';

// ================= characters =================
export function makeTraveler(col, lanternCol, lit = true, shadowLight = false) {
  const g = new THREE.Group(), skin = std({ color: '#d9a882', roughness: .6 }), wood = std({ color: '#4a2e1e', roughness: .7 }), metal = std({ color: '#2a2a2e', roughness: .45, metalness: .7 });
  M(folds(new THREE.LatheGeometry([[.27, 0], [.25, .3], [.2, .6], [.15, .78], [.09, .86]].map(v2), 40), .018, 9, .86), cloth(col), null, g);
  M(new THREE.SphereGeometry(.1, 24, 16), skin, [0, .96, 0], g);
  M(new THREE.LatheGeometry([[.135, .82], [.14, .96], [.115, 1.07], [.06, 1.15], [0, 1.18]].map(v2), 32, .9, Math.PI * 2 - 1.8), Object.assign(cloth(col), { side: THREE.DoubleSide }), null, g);
  M(new RoundedBoxGeometry(.24, .3, .13, 2, .03), std({ color: '#6b4a2e', roughness: .7 }), [0, .62, -.2], g);
  M(new THREE.CylinderGeometry(.06, .06, .3, 16), std({ color: '#8a7a5a' }), [0, .8, -.2], g, { r: [0, 0, Math.PI / 2] });
  M(new THREE.CylinderGeometry(.016, .02, 1.3, 8), wood, [.24, .64, .06], g, { r: [0, 0, -.1] });
  const lantern = new THREE.Group(); lantern.position.set(.31, 1.24, .08); g.add(lantern);
  const glass = M(new THREE.CylinderGeometry(.045, .045, .1, 12), lit ? glowMat(lanternCol, 7) : std({ color: '#5a4a30', roughness: .3 }), null, lantern, { cast: false });
  M(new THREE.ConeGeometry(.07, .06, 12), metal, [0, .08, 0], lantern); M(new THREE.CylinderGeometry(.06, .06, .02, 12), metal, [0, -.06, 0], lantern);
  let light = null;
  if (lit) { light = new THREE.PointLight(lanternCol, 3.5, 7, 1.7); if (shadowLight) { light.castShadow = true; light.shadow.mapSize.set(1024, 1024); light.shadow.bias = -.002; light.shadow.camera.near = .05; } lantern.add(light); }
  return { g, lantern, glass, light };
}
export function makeElder(robe, turban, sit = false) {
  const g = new THREE.Group(), skin = std({ color: '#c99a78', roughness: .6 });
  M(folds(new THREE.LatheGeometry((sit ? [[.36, 0], [.34, .2], [.24, .45], [.16, .62], [.1, .68]] : [[.3, 0], [.28, .35], [.22, .7], [.16, .9], [.1, .98]]).map(v2), 40), .02, 8, 1), cloth(robe), null, g);
  const hy = sit ? .78 : 1.08;
  M(new THREE.SphereGeometry(.11, 24, 16), skin, [0, hy, 0], g);
  M(new THREE.ConeGeometry(.075, .24, 16), std({ color: '#e8e4dc' }), [0, hy - .13, .07], g, { r: [Math.PI - .25, 0, 0] });
  M(new THREE.TorusGeometry(.1, .05, 12, 24), cloth(turban), [0, hy + .09, 0], g, { r: [Math.PI / 2, 0, 0] });
  M(new THREE.SphereGeometry(.1, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), cloth(turban), [0, hy + .1, 0], g);
  return g;
}
export function makeCamel(kneel = false, col = '#b98a5a', bag = '#8a2a2a') {
  const g = new THREE.Group(), fur = new THREE.MeshPhysicalMaterial({ color: col, roughness: 1, sheen: .6, sheenColor: new THREE.Color(col).offsetHSL(0, 0, .2) });
  const by = kneel ? .55 : 1.45;
  M(new THREE.SphereGeometry(.5, 32, 20), fur, [0, by, 0], g, { s: [1.35, .75, .62] });
  M(new THREE.SphereGeometry(.32, 24, 16), fur, [-.05, by + .36, 0], g, { s: [1.15, 1, .9] });
  const neck = new THREE.CatmullRomCurve3([v3(.5, by + .05, 0), v3(.82, by + .12, 0), v3(1.0, by + .5, 0), v3(1.04, by + .82, 0)]);
  M(new THREE.TubeGeometry(neck, 20, .13, 12, false), fur, null, g);
  M(new THREE.CapsuleGeometry(.11, .3, 6, 12), fur, [1.17, by + .88, 0], g, { r: [0, 0, Math.PI / 2 - .25] });
  for (const z of [-.08, .08]) { M(new THREE.ConeGeometry(.03, .08, 8), fur, [1.02, by + 1.02, z], g); M(new THREE.SphereGeometry(.022, 8, 6), std({ color: '#111' }), [1.13, by + .97, z * 1.2], g); }
  if (!kneel) for (const [x, z] of [[.45, .18], [.45, -.18], [-.45, .18], [-.45, -.18]]) M(new THREE.CylinderGeometry(.075, .05, by - .05, 10), fur, [x, (by - .05) / 2, z], g);
  else for (const z of [.22, -.22]) M(new RoundedBoxGeometry(1.1, .22, .26, 2, .09), fur, [.15, .12, z], g);
  for (const z of [.34, -.34]) M(new RoundedBoxGeometry(.5, .4, .14, 2, .05), cloth(bag), [-.12, by - .02, z], g);
  M(new THREE.BoxGeometry(.75, .05, .95), cloth(bag), [-.08, by + .3, 0], g, { r: [0, 0, 0] });
  M(new THREE.CylinderGeometry(.025, .015, .5, 6), fur, [-.72, by - .15, 0], g, { r: [0, 0, -.4] });
  return g;
}
export function makeHost(eye, timeU) {
  const host = new THREE.Group();
  const robeMat = new THREE.MeshPhysicalMaterial({ color: '#1c1a2a', roughness: .82, sheen: 1, sheenRoughness: .45, sheenColor: new THREE.Color(eye).multiplyScalar(.35) });
  robeMat.onBeforeCompile = sh => { sh.uniforms.uTime = timeU; sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
    float k = 1.0 - smoothstep(0.0, 0.9, position.y); float ang = atan(position.x, position.z);
    transformed.xz += normalize(position.xz + 1e-4) * sin(uTime*2.2 + ang*6.0 + position.y*5.0) * 0.035 * k;`); };
  M(folds(new THREE.LatheGeometry([[.64, 0], [.62, .3], [.56, .7], [.5, 1], [.45, 1.25], [.4, 1.42]].map(v2), 64), .03, 9, 1.42), robeMat, null, host);
  const hoodG = folds(new THREE.LatheGeometry([[.64, 1.08], [.6, 1.35], [.55, 1.62], [.48, 1.9], [.37, 2.18], [.2, 2.42], [.03, 2.56]].map(v2), 64, .72, Math.PI * 2 - 1.44), .015, 7, 2.6);
  M(hoodG, robeMat, null, host); M(hoodG, new THREE.MeshStandardMaterial({ color: '#050407', roughness: 1, side: THREE.BackSide }), null, host);
  M(new THREE.SphereGeometry(.36, 24, 16), new THREE.MeshBasicMaterial({ color: '#030205' }), [0, 1.8, -.04], host, { s: [1, 1.25, .7] });
  M(new RoundedBoxGeometry(.48, .36, .04, 3, .06), std({ color: '#0a0a10', roughness: .2, metalness: .6 }), [0, 1.8, .2], host, { r: [-.08, 0, 0] });
  const open = faceTex('calm', eye, false), shut = faceTex('calm', eye, true);
  const face = M(new THREE.PlaneGeometry(.44, .32), new THREE.MeshBasicMaterial({ map: open, transparent: true, color: hdr('#ffffff', 2.4) }), [0, 1.8, .224], host, { r: [-.08, 0, 0], cast: false });
  const fpl = new THREE.PointLight(eye, 1, 1.8, 2); fpl.position.set(0, 1.8, .45); host.add(fpl);
  for (const s of [-1, 1]) {
    const curve = new THREE.CatmullRomCurve3([v3(s * .42, 1.32, 0), v3(s * .4, .98, .22), v3(s * .2, .78, .46), v3(s * .04, .74, .52)]);
    M(new THREE.TubeGeometry(curve, 24, .1, 16, false), robeMat, null, host);
    M(new THREE.TorusGeometry(.1, .018, 8, 24), glowMat(eye, 2), [s * .04, .74, .52], host, { r: [0, s * .9, 0], cast: false });
  }
  M(new THREE.TorusGeometry(.655, .012, 8, 96), glowMat(eye, 2.2), [0, .1, 0], host, { r: [Math.PI / 2, 0, 0], cast: false });
  return { g: host, face, open, shut };
}
export function makeFire(parent, pos, anim) {
  const g = new THREE.Group(); g.position.set(...pos); parent.add(g);
  const wood = std({ color: '#3a2618' }), ember = glowMat('#ff5a1a', 3);
  for (let i = 0; i < 4; i++) { const l = M(new THREE.CylinderGeometry(.06, .07, .9, 8), wood, [0, .12, 0], g, { r: [Math.PI / 2 - .25, i * Math.PI / 4, 0] }); }
  for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; M(new THREE.DodecahedronGeometry(.13), std({ color: '#5a554e' }), [Math.cos(a) * .55, .06, Math.sin(a) * .55], g, { s: [1, .6, 1] }); }
  M(new THREE.SphereGeometry(.22, 16, 8), ember, [0, .05, 0], g, { s: [1, .3, 1], cast: false });
  const flames = [];
  for (let i = 0; i < 5; i++) { const f = M(new THREE.ConeGeometry(.16 - i * .02, .7 - i * .06, 12, 1, true), new THREE.MeshBasicMaterial({ color: hdr(i < 2 ? '#ff6a1a' : '#ffc04a', 3 + i), transparent: true, opacity: .55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), [(i % 3 - 1) * .08, .45, ((i + 1) % 3 - 1) * .08], g, { cast: false }); flames.push(f); }
  const light = new THREE.PointLight('#ff8a3a', 14, 18, 1.6); light.position.set(0, .8, 0); light.castShadow = true; light.shadow.mapSize.set(1024, 1024); light.shadow.bias = -.003; g.add(light);
  const sparks = particles(80, [-.4, .3, -.4, .4, 4, .4], hdr('#ffb050', 3), .05, 9); g.add(sparks);
  anim.push(t => {
    const f = .8 + .2 * Math.sin(t * 17) * Math.sin(t * 7.3); light.intensity = 14 * f;
    flames.forEach((m, i) => { m.scale.set(1 + .15 * Math.sin(t * 11 + i), .8 + .35 * Math.abs(Math.sin(t * 6.5 + i * 2)), 1); m.rotation.y = t * (1 + i * .3); });
    const p = sparks.geometry.attributes.position; for (let i = 0; i < p.count; i++) { let y = p.getY(i) + .03; if (y > 4) y = .3; p.setY(i, y); p.setX(i, p.getX(i) + Math.sin(t * 3 + i) * .004); } p.needsUpdate = true;
  });
  return g;
}


