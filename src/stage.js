// The renderer: loads the assets, builds every registered set, then camera + pose + render per frame (view, draw) and the motion / QA scan.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { HorizontalTiltShiftShader } from 'three/addons/shaders/HorizontalTiltShiftShader.js';
import { VerticalTiltShiftShader } from 'three/addons/shaders/VerticalTiltShiftShader.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import RAPIER from '@dimforge/rapier3d-compat';
import { H, W, v3 } from './util.js';
import { ENVX, GLBX, HDRX, PH, SHOTS, STORY_SETS } from './common.js';
import { AS, CAMDIST, D, PALMS, isoDir, makeMats, texReady } from './toolkit.js';
import { Bokeh2Pass, CAST, EASE, FX_LAYER, LENS, MM, SDF, SHAFT_T, drive, lutTex, matte, sat, smooth } from './rig.js';
import { SPLAT_LAYER } from './splat.js';

export let BASE = 'assets/'; // public/assets, set by init
export let ENV, ENV_DAY, ENV_NIGHT, ENV_SKY; // ENV_SKY: ENV_DAY without the sun disc, for blurred sky backgrounds
export const SETS = {};
export let READY;
export const init = base => READY ||= (async () => {
  BASE = base;
  // ================= renderer & pipeline =================
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1); renderer.setSize(W, H, false);
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
  ENV = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), .04).texture;
  const pm = new THREE.PMREMGenerator(renderer), gl = new GLTFLoader(), rg = new HDRLoader();
  // Cap the sun/moon disc in these HDRIs (half-float bits sort like the values): sets add their own sun, and r187's PMREM keeps all of the disc's energy (r160 lost much of it).
  const HDR_CAP = { goegap: 30000, moonlit_golf: 30000, narrow_moonlit_road: 35000, graveyard_pathways: 45000 };
  const loadHdr = async (url, capTo) => { const t = await rg.loadAsync(url), cap = capTo ?? HDR_CAP[url.match(/(\w+)\.hdr/)[1]], d = t.image.data; if (cap) { const k = THREE.DataUtils.toHalfFloat(cap); for (let i = 0; i < d.length; i++) if (d[i] > k) d[i] = k; } return t; };
  [ENV_DAY, ENV_NIGHT] = (await Promise.all(['goegap', 'moonlit_golf'].map(h => loadHdr(`${BASE}hdr/${h}.hdr`)))).map(t => pm.fromEquirectangular(t).texture);
  await Promise.all(HDRX.map(async h => ENVX[h] = pm.fromEquirectangular(await loadHdr(`${BASE}hdr/${h}.hdr`)).texture)); // extra HDRIs (src/common.js)
  ENV_SKY = pm.fromEquirectangular(await loadHdr(`${BASE}hdr/goegap.hdr`, 20)).texture;
  await Promise.all(['camel', ...PALMS, 'adventurer', 'hooded', 'king', 'farmer', 'woman', 'bear', 'bearcub'].map(async k => AS[k] = await gl.loadAsync(`${BASE}models/${k}.glb`)));
  await Promise.all(PH.map(async k => AS[k] = await gl.loadAsync(`${BASE}models/ph/${k}/${k}.gltf`))); // Poly Haven CC0 props
  await Promise.all(GLBX.map(async k => AS[k] = await gl.loadAsync(`${BASE}models/${k}.glb`))); // extra CC0 models (src/common.js)
  SDF.idx = await (await fetch(`${BASE}models/gen/sdf.json`)).json(); SDF.bin = new Int8Array(await (await fetch(`${BASE}models/gen/sdf.bin`)).arrayBuffer());
  const UAL = Object.fromEntries(await Promise.all(['m', 'f'].map(async k => [k, (await Promise.all(['ual', 'gen'].map(async d => (await fetch(`${BASE}models/${d}/${k}.json`)).json()))).flat().map(c => Object.assign(THREE.AnimationClip.parse(c), { root: c.root, hand: c.hand }))])));
  for (const [k, fam] of Object.entries(CAST)) { AS[k] ||= await gl.loadAsync(`${BASE}models/${k}.glb`); AS[k].animations.push(...UAL[fam]); matte(AS[k].scene); } // cast (src/rig.js) + Quaternius UAL 1+2 (CC0), tools/ual_bake.mjs
  makeMats();
  
  const GRADE = {
    uniforms: { tDiffuse: { value: null }, time: { value: 0 }, grain: { value: 0 }, vignette: { value: 0 }, ca: { value: 0 }, distort: { value: 0 }, halation: { value: 0 }, lut: { value: null }, lutAmt: { value: 0 }, sat: { value: 1 }, contrast: { value: 1 }, tint: { value: new THREE.Vector3(1, 1, 1) }, res: { value: new THREE.Vector2(W, H) } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform sampler2D tDiffuse; uniform float time, grain, vignette, ca, sat, contrast, distort, halation, lutAmt; uniform highp sampler3D lut; uniform vec3 tint; uniform vec2 res; varying vec2 vUv;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      void main(){ vec2 a = vec2(res.x / res.y, 1.), d = vUv - .5; float r2 = dot(d * a, d * a) / dot(.5 * a, .5 * a); vec2 uv = .5 + d * (1. + distort * r2) / (1. + distort); d = uv - .5; vec3 c;
        c.r = texture2D(tDiffuse, uv + d*ca*6.*r2).r; c.g = texture2D(tDiffuse, uv).g; c.b = texture2D(tDiffuse, uv - d*ca*6.*r2).b;
        vec3 hl = vec3(0.); for (int i = 0; i < 12; i++) { float an = float(i) * .5236 + .26; vec2 o = vec2(cos(an) * res.y / res.x, sin(an)) * .005; hl += max(texture2D(tDiffuse, uv + o).rgb - .72, 0.) + .6 * max(texture2D(tDiffuse, uv + o * 2.4).rgb - .72, 0.); }
        c += halation * vec3(1., .3, .1) * dot(hl, vec3(.4, .4, .2)) / 12.; // halation: film's red glow around highlights
        float l = dot(c, vec3(.299,.587,.114)); c = mix(vec3(l), c, sat); c = (c - .5)*contrast + .5; c *= tint; c = mix(c, texture(lut, clamp(c, 0., 1.) * (32. / 33.) + .5 / 33.).rgb, lutAmt); // film look (src/rig.js LOOKS)
        c *= 1. - vignette*dot(d,d)*2.2; c += (hash(vUv*res + fract(time)*91.) - .5)*grain; gl_FragColor = vec4(c, 1.); }`,
  };
  const mkCam = () => new THREE.OrthographicCamera(-1, 1, 1, -1, 60, 320);
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 }));
  const renderPass = new RenderPass(new THREE.Scene(), mkCam()); composer.addPass(renderPass);
  const gtao = new GTAOPass(new THREE.Scene(), mkCam(), W, H);
  for (const m of [gtao.gtaoMaterial, gtao.pdMaterial, gtao.depthRenderMaterial]) if (m && m.defines && 'PERSPECTIVE_CAMERA' in m.defines) { m.defines.PERSPECTIVE_CAMERA = 1; m.needsUpdate = true; }
  gtao._overrideVisibility = function () { this.scene.traverse(o => { if (o.visible && (o.isPoints || o.isLine || (o.material && (o.material.transparent || o.material.isMeshBasicMaterial)))) { o.visible = false; this._visibilityCache.push(o); } }); };
  gtao.updateGtaoMaterial({ samples: 16, thickness: 1, distanceExponent: 1.5, scale: 1.1 }); gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, samples: 16 }); gtao.blendIntensity = .9;
  for (const m of [gtao.gtaoMaterial, gtao.pdMaterial]) { const f = m.fragmentShader; m.fragmentShader = f.replace(/void main\(\)\s*\{/, '$& if (textureLod(tNormal, vUv, 0.).a < .5) discard;'); if (m.fragmentShader === f) throw new Error('AO patch'); } // splats (normal alpha 0) get no AO, their light is baked in
  composer.addPass(gtao);
  const bokeh = new Bokeh2Pass(); composer.addPass(bokeh); // physical DOF (src/rig.js)
  const tiltH = new ShaderPass(HorizontalTiltShiftShader), tiltV = new ShaderPass(VerticalTiltShiftShader); tiltH.uniforms.h.value = 2.2 / W; tiltV.uniforms.v.value = 2.2 / H; composer.addPass(tiltH); composer.addPass(tiltV);
  const bloom = new UnrealBloomPass(new THREE.Vector2(W, H), 1, .5, .8); composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const grade = new ShaderPass(GRADE); composer.addPass(grade);
  
  await document.fonts.load('800 44px Vazirmatn');
  await RAPIER.init({}); // physics WASM (src/phys.js)
  // shot camera. cams: { t, hh, elev, yaw, fov | lens (mm), dof, roll, focus }; shot: push, move { t, yaw, elev, hh, lens|fov (dolly zoom), roll }, ease,
  // follow (set.marks name) + followOff + followK, rack { to, at, len }, shake [[at s, amp, decay]], handheld (drift scale)
  const view = (shot, ctx) => {
    const set = SETS[shot.set], c = { ...set.cams[shot.cam], ...(shot.camOverride || {}) };
    const e = sat(shot.lp || 0), mv = shot.move || {}, k = EASE[shot.ease || 'inout'](e); // eased dolly / arc / crane
    c.hh *= 1 - (shot.push || 0) * e;
    const mvT = (mv.t || [0, 0, 0]).map(x => x * k); c.t = c.t.map((x, i) => x + mvT[i]);
    c.yaw = (c.yaw ?? 45) + (mv.yaw || 0) * k; c.elev = (c.elev ?? 35.264) + (mv.elev || 0) * k; if (mv.hh) c.hh *= 1 + mv.hh * k;
    const f0 = c.lens ? LENS(c.lens) : c.fov ?? 22, f1 = mv.lens ? LENS(mv.lens) : mv.fov ?? f0, fov = f0 + (f1 - f0) * k; // framing (hh) holds while the lens changes = dolly zoom
    const dist = c.hh / Math.tan(fov * D / 2), cam = new THREE.PerspectiveCamera(fov, W / H, Math.max(.2, dist * .08), dist + 300);
    return { sh: shot, set, c, cam, dist, fov, mvT, roll: (c.roll || 0) + (mv.roll || 0) * k, dir: isoDir(c.yaw, c.elev), ctx };
  };
  const mark = (set, q) => typeof q === 'string' ? set.marks[q].getWorldPosition(v3(0, 0, 0)) : q.isObject3D ? q.getWorldPosition(v3(0, 0, 0)) : v3(...q);
  // the whole set at time t: set animation, every actor (clip + fingers + feet + gaze), then physics (props + ragdolls, src/phys.js), then the moves between actors (reach),
  // then objects passed between hands (give; frame(T) re-poses the set at shot time T to take grip offsets)
  function poseAll(set, t, sh, noGive) {
    const u = set.scene.userData; set.anim.forEach(f => f(t, sh)); (u.mix || []).forEach(m => drive(m, t, sh)); (u.phys || []).forEach(f => f(t, sh)); (u.reach || []).forEach(f => f(t, sh));
    if (u.give && !noGive) { const lt = sh.lt || 0, frame = T => poseAll(set, t - lt + T, { ...sh, lt: T, lp: lt ? sh.lp * T / lt : 0 }, true); u.give.forEach(f => f(t, sh, frame)); }
  }
  // camera at time t (draw + scan): target, slow pan, handheld drift, shake impulses, roll; jitter = sub-pixel view offset
  function aim(v, t, jitter) {
    const { set, c, cam, sh, dir } = v, lt = sh.lt || 0;
    const tg = v3(...c.t);
    if (sh.follow) tg.lerp(mark(set, sh.follow).add(v3(...(sh.followOff || [0, .9, 0]))).add(v3(...v.mvT)), sh.followK ?? 1);
    const pan = Math.sin(t * .15) * c.hh * .015; tg.addScaledVector(v3(dir.z, 0, -dir.x).normalize(), pan);
    tg.add(v3(Math.sin(t * 1.3), Math.sin(t * 1.7 + 1) * .6, Math.cos(t * 1.1)).multiplyScalar(c.hh * .004 * (sh.handheld ?? 1))); // handheld drift
    let sk = 0; for (const [at, amp, dec = 4] of sh.shake || []) if (lt >= at) sk += amp * Math.exp(-dec * (lt - at)); // impulses: blasts, impacts
    if (sk) tg.add(v3(Math.sin(lt * 47), Math.sin(lt * 53 + 2), Math.sin(lt * 41 + 4)).multiplyScalar(c.hh * .03 * sk));
    cam.position.copy(tg).addScaledVector(dir, v.dist); cam.lookAt(tg);
    const roll = v.roll + sk * Math.sin(lt * 31) * 1.5; if (roll) cam.rotateZ(roll * D);
    if (jitter) cam.setViewOffset(W, H, jitter[0], jitter[1], W, H);
    cam.updateMatrixWorld();
  }
  // o: { i: sample index (motion blur accumulates into the canvas), jitter: [px, py] sub-pixel AA, grainT: grain clock (same for all samples) }
  function draw(v, t, o = {}) {
    const { set, c, cam, sh } = v, p = sh.post;
    if (set.lastT !== t || set.lastSh !== sh) { poseAll(set, t, sh); set.lastT = t; set.lastSh = sh; }
    aim(v, t, o.jitter);
    const fg = set.scene.fog; if (fg) { fg.o ||= [fg.near - CAMDIST, fg.far - CAMDIST]; fg.near = v.dist + fg.o[0]; fg.far = v.dist + fg.o[1]; }
    cam.layers.enable(FX_LAYER); const camNoFx = cam.clone(); camNoFx.layers.disable(FX_LAYER); camNoFx.layers.enable(SPLAT_LAYER); for (const g of set.scene.userData.splats || []) g.sort(cam); SHAFT_T.value = t; // light shafts: main render only
    renderPass.scene = gtao.scene = set.scene; renderPass.camera = cam; gtao.camera = camNoFx;
    gtao.updateGtaoMaterial({ radius: p.ao });
    [tiltH, tiltV].forEach(x => x.enabled = false);
    // focus: the target (or cams.focus); rack pulls it to another point/mark over [at, at + len] of the shot
    const fwd = cam.getWorldDirection(v3(0, 0, 0)), fdist = q => mark(set, q).sub(cam.position).dot(fwd);
    let fd = c.focus ? fdist(c.focus) : v.dist;
    if (sh.rack) fd += (fdist(sh.rack.to) - fd) * smooth(((sh.lp || 0) - (sh.rack.at ?? .5)) / (sh.rack.len ?? .25));
    const U = bokeh.uniforms; bokeh.scene = set.scene; bokeh.camera = camNoFx; bokeh.enabled = !sh.nodof;
    U.focalDepth.value = Math.max(.3, fd); U.focalLength.value = MM(v.fov); U.fstop.value = 4 / Math.max(.05, c.dof ?? p.dof ?? 1); // dof 1 = f/4, 2 = f/2, .5 = f/8
    U.seed.value = (o.i || 0) * 1.618; // new spiral rotation per motion-blur sample
    [bloom.strength, bloom.radius, bloom.threshold] = p.bloom; bloom.strength **= 2; // r160 bloom blended by its own alpha (= 3 x strength), r187 only multiplies by 3: squaring keeps the old look
    for (const [k, val] of Object.entries(p.grade)) { if (Array.isArray(val)) grade.uniforms[k].value.set(...val); else grade.uniforms[k].value = val; }
    grade.uniforms.distort.value = p.distort ?? sat((v.fov - 30) / 60) * .14; // wide lenses bow a little
    grade.uniforms.time.value = o.grainT ?? t;
    grade.uniforms.halation.value = p.halation ?? 1.8;
    const look = sh.look ?? p.look ?? 'kodak'; grade.uniforms.lut.value = lutTex(look); grade.uniforms.lutAmt.value = look === 'none' ? 0 : sh.lookAmt ?? p.lookAmt ?? .6; // film look
    renderer.toneMappingExposure = p.exposure;
    renderer.shadowMap.needsUpdate = true;
    // three lets scene.environmentIntensity replace a material's own envMapIntensity; materials that set one (water, wet ground) get the product through their own envMap.
    const sc = set.scene, own = [];
    sc.traverse(o => { if (o.castShadow && o.shadow && !o.shadow.bias && !o.shadow.normalBias) o.shadow.bias = -.0005; }); /* a light with no bias stripes the surfaces it lights */
    sc.traverse(o => { if (o.material) for (const m of [].concat(o.material)) if (m.isMeshStandardMaterial && m.envMapIntensity !== 1 && !m.envMap && sc.environment) { own.push([m, m.envMapIntensity]); m.envMap = sc.environment; m.envMapIntensity *= sc.environmentIntensity; } });
    composer.render();
    for (const [m, e] of own) { m.envMap = null; m.envMapIntensity = e; }
    const g = v.ctx; g.globalAlpha = 1 / ((o.i || 0) + 1); g.drawImage(renderer.domElement, 0, 0, g.canvas.width, g.canvas.height); g.globalAlpha = 1;
  }

  // One pass over a shot without rendering (pose every frame + aim the camera). Returns
  //  steps: footfalls for the sound track [{ f, vol }], a visible foot coming down to its lowest height; louder closer to the camera
  //  mb:    motion-blur samples per frame: 1 when nothing on screen moves, up to 6 for fast motion
  //         (blur length = half the frame's largest screen motion, 180° shutter; one sample per ~2 px of blur)
  //  qa:    flags for tools/qa.sh [{ f, what, x, y }] (x, y = screen position 0-1), at most one per actor and kind: feet floating / sinking,
  //         actors through each other, a head inside a prop or wall, one-frame pose pops. Heuristics: check the flagged frame by eye.
  const ANKLE = .02, QB = ['Hips', 'Chest', 'Head', 'WristL', 'WristR', 'FootL', 'FootR'];
  const LIMBS = [['UpperArmL', 'LowerArmL', 'left arm'], ['LowerArmL', 'WristL', 'left forearm'], ['UpperArmR', 'LowerArmR', 'right arm'], ['LowerArmR', 'WristR', 'right forearm'],
    ['UpperLegL', 'LowerLegL', 'left thigh'], ['LowerLegL', 'FootL', 'left shin'], ['UpperLegR', 'LowerLegR', 'right thigh'], ['LowerLegR', 'FootR', 'right shin'], ['Hips', 'Chest', 'body'], ['Neck', 'Head', 'head']];
  // a point is really inside a mesh when a ray from it first leaves through a back face (double-sided for the test)
  const RAYD = v3(.31, .9, .22).normalize(), rin = new THREE.Raycaster(), _n = v3(0, 0, 0);
  const inside = (m, p) => { const sd = m.material.side; m.material.side = THREE.DoubleSide; rin.set(p, RAYD); rin.far = 3; const h = rin.intersectObject(m, false)[0]; m.material.side = sd;
    return !!h && h.face && _n.copy(h.face.normal).transformDirection(m.matrixWorld).dot(RAYD) > 0 && h.distance > .025; };
  function scan(sh, fps, from) {
    const set = SETS[sh.set], N = sh.dur, mix = set.scene.userData.mix || [], roots = mix.map(m => m.getRoot());
    const shown = o => { let v = o.visible; o.traverseAncestors(q => { v &&= q.visible; }); return v; };
    const owned = new Set(); roots.forEach(r => r.traverse(o => owned.add(o)));
    const meshes = []; set.scene.traverse(o => { if (o.isMesh && !o.isSkinnedMesh && !owned.has(o) && !o.userData.splat && (o.material.isShadowMaterial || !(o.material.transparent || o.material.isMeshBasicMaterial))) meshes.push(o); });
    const limbs = roots.map(r => LIMBS.map(([x, y, part]) => [r.getObjectByName(x), r.getObjectByName(y), part])), LP = roots.map(() => []);
    const cams = [], bones = roots.map(r => QB.map(n => r.getObjectByName(n))), BP = roots.map(() => QB.map(() => [])), MP = meshes.map(() => []), MV = [];
    for (let f = 0; f < N; f++) {
      const s = { ...sh, lt: f / fps, lp: f / N }, t = 1 + (from + f) / fps, v = view(s);
      poseAll(set, t, s); set.scene.updateMatrixWorld(true); aim(v, t); cams.push(v.cam);
      roots.forEach((r, a) => { const on = shown(r); bones[a].forEach((b, k) => BP[a][k][f] = on && b ? b.getWorldPosition(v3(0, 0, 0)) : null);
        if (on && f % 3 === 0) LP[a][f] = limbs[a].flatMap(([x, y, part]) => x && y ? [.25, .5, .75].map(u => ({ p: x.getWorldPosition(v3(0, 0, 0)).lerp(y.getWorldPosition(v3(0, 0, 0)), u), part })) : []); });
      const vis = meshes.map(shown); MV.push(vis); meshes.forEach((m, k) => MP[k][f] = vis[k] ? v3(0, 0, 0).setFromMatrixPosition(m.matrixWorld) : null);
      if (f === 0) var box = meshes.map(m => { m.geometry.boundingBox || m.geometry.computeBoundingBox(); return new THREE.Box3().copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld); });
    }
    set.lastT = null;
    const scr = (p, f) => { const q = p.clone().project(cams[f]); return q.z < 1 && Math.abs(q.x) < 1.1 && Math.abs(q.y) < 1.1 ? q : null; };
    const on = (p, f) => { const q = scr(p, f); return q && Math.abs(q.x) < .95 && Math.abs(q.y) < .95; }; // flags only well inside the frame
    const xy = (p, f) => { const q = p.clone().project(cams[f]); return { x: +((q.x + 1) / 2).toFixed(2), y: +((1 - q.y) / 2).toFixed(2) }; };
    // motion blur: largest on-screen motion between frames (bones + every prop/building point, so camera moves count too)
    const tracks = [...BP.flat(), ...MP], d = [0];
    for (let f = 1; f < N; f++) { let m = 0;
      for (const P of tracks) { const p = P[f], q = P[f - 1]; if (!p || !q) continue; const a = scr(p, f), b = scr(q, f - 1); if (a && b) m = Math.max(m, Math.hypot((a.x - b.x) * W, (a.y - b.y) * H) / 2); }
      d.push(m); }
    d[0] = d[1] ?? 0; const n1 = d.map(x => x * .5 < 1.5 ? 1 : Math.min(6, Math.ceil(x * .5 / 2) + 1));
    const mb = n1.map((_, f) => Math.max(...n1.slice(Math.max(0, f - 2), f + 3))); // widen so the count never pops in mid-move
    // footfalls (sound) and feet vs the ground under them (QA)
    const steps = [], qa = [], ray = new THREE.Raycaster(), down = v3(0, -1, 0);
    const ground = (p, f) => { ray.set(v3(p.x, p.y + .25, p.z), down); ray.far = 4; const h = ray.intersectObjects(meshes.filter((_, k) => MV[f][k]), false)[0]; return h ? h.point.y : null; };
    BP.forEach((A, a) => {
      [5, 6].forEach(k => { const P = A[k], ys = P.filter(Boolean).map(p => p.y); if (!ys.length) return; const g = Math.min(...ys); let lifted = false;
        for (let f = 1; f < N; f++) { const p = P[f], q = P[f - 1]; if (!p || !q) { lifted = false; continue; }
          if (p.y > g + .04) lifted = true;
          if (lifted && p.y <= g + .015 && q.y > g + .015) { lifted = false; const cp = v3(0, 0, 0).setFromMatrixPosition(cams[f].matrixWorld); steps.push({ f, vol: Math.min(1, 4 / p.distanceTo(cp)) }); } } });
      // lowest foot every 6 frames (one flag per actor per shot): never within 6 cm of the ground = floating; deepest > 6 cm below = sinking
      let lo = Infinity, at = null, deep = 0, dat = null;
      for (let f = 0; f < N; f += 6) { const fs = [A[5][f], A[6][f]].filter(Boolean); if (!fs.length || !on(fs[0], f)) continue;
        const p = fs.reduce((x, y) => x.y < y.y ? x : y), g = ground(p, f); if (g === null) continue; const gap = p.y - g - ANKLE;
        if (gap < lo) { lo = gap; at = [f, p]; } if (gap < deep) { deep = gap; dat = [f, p]; } }
      if (deep < -.06) qa.push({ f: dat[0], what: `feet ${Math.round(-deep * 100)} cm under the ground`, ...xy(dat[1], dat[0]) });
      else if (at && lo > .06) qa.push({ f: at[0], what: `feet ${Math.round(lo * 100)} cm above the ground (whole shot)`, ...xy(at[1], at[0]) });
      // one-frame pops (hips, chest, head; hands and feet kick and swing too fast to judge): a jump > 6 cm out of near-stillness (the frame before moved < 1/3
      // of it), so fast but smooth moves (kicks, runs) don't count; first one per actor
      const dl = (P, f) => P[f] && P[f - 1] ? P[f].distanceTo(P[f - 1]) : null;
      for (const k of [0, 1, 2]) { const P = A[k], f = P.findIndex((p, f) => { const d = f > 1 && dl(P, f), d0 = d && dl(P, f - 1); return d > .06 && d0 !== null && d0 < d / 3 && on(p, f); });
        if (f > 0) { qa.push({ f, what: `${QB[k]} pops in one frame`, ...xy(P[f], f) }); break; } }
      // head inside a prop / wall (props that move are skipped: carried; rooms and floors are skipped: people stand in them)
      let hit = -99; for (let f = 0; f < N; f += 3) { const h = A[2][f]; if (!h || f - hit < 30) continue;
        const k = box.findIndex((b, k) => { if (!MV[f][k] || !MP[k][0] || !MP[k][N - 1] || MP[k][0].distanceTo(MP[k][N - 1]) > .01) return false;
          const z = b.getSize(v3(0, 0, 0)); return !(z.x > 2.5 && z.z > 2.5) && z.y > .05 && b.clone().expandByScalar(-.05).containsPoint(h) && inside(meshes[k], h); }); // box first (cheap), then the real mesh: merged batches have huge boxes
        if (k >= 0 && on(h, f)) { hit = f; qa.push({ f, what: `head inside ${meshes[k].name || meshes[k].parent?.name || 'a prop'}`, ...xy(h, f) }); } }
    });
    // two actors through each other: chests closer than 28 cm
    for (let a = 0; a < BP.length; a++) for (let b = a + 1; b < BP.length; b++)
      for (let f = 0; f < N; f += 2) { const p = BP[a][1][f], q = BP[b][1][f]; if (!p || !q) continue;
        if (Math.hypot(p.x - q.x, p.z - q.z) < .22 && Math.abs(p.y - q.y) < .5 && on(p, f)) { qa.push({ f, what: 'two people inside each other', ...xy(p, f) }); break; } }
    // arms / legs / body inside a static prop (its own mesh, not just its box): first hit per actor; rooms and floors are skipped
    const solid = box.map((b, k) => { if (!MP[k][0] || !MP[k][N - 1] || MP[k][0].distanceTo(MP[k][N - 1]) > .01) return false; const z = b.getSize(v3(0, 0, 0)); return !(z.x > 2.5 && z.z > 2.5) && z.y > .05; });
    const SOL = solid.flatMap((x, k) => x ? [k] : []);
    LP.forEach((F, a) => { const near = {}; outer: for (let f = 0; f < N; f += 3) { const c = BP[a][0][f]; if (!c) continue;
      const cand = near[f] = SOL.filter(k => MV[f][k] && box[k].distanceToPoint(c) < 1.3); if (!cand.length) continue; // props within reach only
      for (const { p, part } of F[f] || []) { if (!on(p, f)) continue;
      const k = cand.find(k => box[k].containsPoint(p) && inside(meshes[k], p)) ?? -1;
      if (k >= 0) { qa.push({ f, what: `${part} inside ${meshes[k].name || meshes[k].parent?.name || 'a prop'}`, ...xy(p, f) }); break outer; } } } });
    // one person's limb inside another's body (within 7 cm of the spine / 6 cm of the head centre)
    const segD = (p, a, b) => { const ab = b.clone().sub(a), u = Math.max(0, Math.min(1, p.clone().sub(a).dot(ab) / ab.lengthSq())); return p.distanceTo(a.clone().addScaledVector(ab, u)); };
    for (let a = 0; a < LP.length; a++) for (let b = 0; b < LP.length; b++) { if (a === b) continue;
      for (let f = 0; f < N; f += 3) { const h = BP[b][0][f], c = BP[b][1][f], hd = BP[b][2][f]; if (!h || !c || !BP[a][0][f] || BP[a][0][f].distanceTo(h) > 1.6) continue;
        const x = (LP[a][f] || []).find(({ p, part }) => part !== 'body' && part !== 'head' && (segD(p, h, c) < .07 || (hd && p.distanceTo(hd) < .06)));
        if (x && on(x.p, f)) { qa.push({ f, what: `${x.part} inside another person`, ...xy(x.p, f) }); break; } } }
    return { steps: steps.sort((a, b) => a.f - b.f), mb, qa: qa.sort((a, b) => a.f - b.f) };
  }
  // builds the named sets (once each) and waits for their textures and real places (src/splat.js); nothing else is built
  const need = async keys => {
    for (const k of keys) { if (!STORY_SETS[k]) throw new Error(`unknown set '${k}'`); SETS[k] ||= STORY_SETS[k](); }
    await texReady(); await Promise.all(keys.flatMap(k => SETS[k].scene.userData.splats || []).map(g => g.load()));
  };
  return { SHOTS, SETS, view, draw, scan, need };
})();
