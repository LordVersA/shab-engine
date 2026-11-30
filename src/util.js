// Canvas, colour, geometry and particle helpers.
import * as THREE from 'three';

export const W = 1080, H = 1920;

// ================= utilities =================
export const rng = s => () => (s = (s * 16807) % 2147483647) / 2147483647;
export const pick = (a, R) => a[Math.floor(R() * a.length)];
export const v2 = ([x, y]) => new THREE.Vector2(x, y);
export const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
export const cvs = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
export const tex = (c, srgb = true, rep) => { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; if (rep) t.repeat.set(...rep); t.anisotropy = 4; return t; };
export const hdr = (hex, k) => new THREE.Color(hex).multiplyScalar(k);
export const shade = (hex, k) => '#' + new THREE.Color(hex).multiplyScalar(k).getHexString();
export function gradTex(stops) { const [c, g] = cvs(4, 512), gr = g.createLinearGradient(0, 0, 0, 512); stops.forEach(([p, col]) => gr.addColorStop(p, col)); g.fillStyle = gr; g.fillRect(0, 0, 4, 512); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; }
export function noiseCanvas(size, seed, scale) {
  const [c, g] = cvs(size, size), img = g.createImageData(size, size), R = rng(seed), N = 64, grid = Array.from({ length: N * N }, R);
  const v = (x, y) => grid[((y % N + N) % N) * N + ((x % N + N) % N)], sm = t => t * t * (3 - 2 * t);
  const n = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), xf = sm(x - xi), yf = sm(y - yi); return (v(xi, yi) * (1 - xf) + v(xi + 1, yi) * xf) * (1 - yf) + (v(xi, yi + 1) * (1 - xf) + v(xi + 1, yi + 1) * xf) * yf; };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { let s = 0, a = .5, f = scale / size; for (let o = 0; o < 4; o++) { s += a * n(x * f * (1 << o), y * f * (1 << o)); a *= .5; }
    const i = (y * size + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = s * 255; img.data[i + 3] = 255; }
  g.putImageData(img, 0, 0); return c;
}
export const std = o => new THREE.MeshStandardMaterial({ roughness: .9, ...o });
export const cloth = col => { const sheenColor = new THREE.Color(col).offsetHSL(0, 0, .25); // the base is darkened for the sheen here: r160 did it in the shader (.157 x sheen), r187 only at grazing angles
  return new THREE.MeshPhysicalMaterial({ color: new THREE.Color(col).multiplyScalar(1 - .13 * Math.max(...sheenColor)), roughness: .85, sheen: 1, sheenRoughness: .5, sheenColor }); };
export const glowMat = (col, k) => new THREE.MeshBasicMaterial({ color: hdr(col, k) });
export function M(geo, mat, p, parent, o = {}) {
  const m = new THREE.Mesh(geo, mat); if (p) m.position.set(...p);
  if (o.r) m.rotation.set(...o.r); if (o.s !== undefined) typeof o.s === 'number' ? m.scale.setScalar(o.s) : m.scale.set(...o.s);
  m.castShadow = o.cast ?? true; m.receiveShadow = true; parent.add(m); return m;
}
export function shadowize(l, half, size = 2048) { l.castShadow = true; l.shadow.mapSize.set(size, size); Object.assign(l.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 1, far: 220 }); l.shadow.bias = -.0005; l.shadow.normalBias = .03; }
export function folds(geo, amt, freq, ymax) { const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), r = Math.hypot(x, z); if (r < 1e-4) continue;
    const a = Math.atan2(x, z), r2 = r + amt * Math.sin(a * freq + y * 1.3) * (1 - .7 * Math.min(y / ymax, 1)); p.setXYZ(i, Math.sin(a) * r2, y, Math.cos(a) * r2); }
  geo.computeVertexNormals(); return geo; }
export function archPts(p, x, w, h, y = 0) { p.moveTo(x - w / 2, y); p.lineTo(x - w / 2, y + h); p.quadraticCurveTo(x - w / 2, y + h + w * .42, x, y + h + w * .7); p.quadraticCurveTo(x + w / 2, y + h + w * .42, x + w / 2, y + h); p.lineTo(x + w / 2, y); p.closePath(); }
export const archShape = (w, h) => { const s = new THREE.Shape(); archPts(s, 0, w, h); return s; };
export function archWall(len, h, holes, depth, mat) {
  const s = new THREE.Shape(); s.moveTo(-len / 2, 0); s.lineTo(len / 2, 0); s.lineTo(len / 2, h); s.lineTo(-len / 2, h); s.closePath();
  holes.forEach(o => { const p = new THREE.Path(); archPts(p, o.x, o.w, o.h, o.y ?? .02); s.holes.push(p); });
  const m = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 10 }), mat); m.castShadow = m.receiveShadow = true; return m;
}
export const ONION = [[1, 0], [1.07, .22], [1.12, .48], [1.06, .78], [.88, 1.08], [.6, 1.34], [.3, 1.55], [.08, 1.74], [0, 1.84]].map(v2);
export function particles(n, box, col, size, seed) {
  const a = new Float32Array(n * 3), r = rng(seed);
  for (let i = 0; i < n; i++) a.set([box[0] + r() * (box[3] - box[0]), box[1] + r() * (box[4] - box[1]), box[2] + r() * (box[5] - box[2])], i * 3);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3));
  return new THREE.Points(g, new THREE.PointsMaterial({ color: col, size, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }));
}
export function stars(scene, n = 600) { const a = new Float32Array(n * 3), r = rng(5); for (let i = 0; i < n; i++) { const th = r() * Math.PI * 2, ph = r() * 1.2; a.set([Math.cos(th) * Math.sin(ph) * 150, Math.cos(ph) * 150, Math.sin(th) * Math.sin(ph) * 150], i * 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3));
  scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: hdr('#ffffff', 2.2), size: 1.5 * W / 540, sizeAttenuation: false, fog: false }))); }
export const volMat = (col, k) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  uniforms: { c: { value: hdr(col, 1) }, k: { value: k }, time: { value: 0 } },
  vertexShader: `varying float vY; varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ vY = uv.y; vP = position; vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
  fragmentShader: `uniform vec3 c; uniform float k, time; varying float vY; varying vec3 vN; varying vec3 vV; varying vec3 vP;
    void main(){ float f = clamp(abs(dot(normalize(vN + vec3(1e-5)), normalize(vV + vec3(1e-5)))), 0., 1.); f *= f;
      float y = clamp(vY, 0., 1.); float ends = smoothstep(0., .25, y) * smoothstep(1., .8, y) ;
      float dust = .75 + .25*sin(vP.y*3. + time*.6 + vP.x*5.);
      gl_FragColor = vec4(clamp(c * f * ends * dust * k, 0., 8.), 1.); }` });

