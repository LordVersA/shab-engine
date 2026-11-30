import * as THREE from 'three';
import { BASE } from '../core/state.js';
import { H, W } from '../core/util.js';
import { FX_LAYER } from '../render/shafts.js';
import { M } from '../scene/mesh.js';

// Real places as Gaussian splats (assets/splats/<id>.bin, made by tools/generate/splat_prep.py).
// splat(s, id, { k, tint, ry, floor }): the place at the set's origin, ground at y = 0. Its light is baked in: k = brightness, tint = colour cast.
// floor = radius of the flat invisible ground that catches the actors' shadows (0 = none; floorK = shadow strength). Loaded on the first shot that uses the set (E.need).
// Sorted on the CPU for every render, so a frame never depends on the one before it. Two meshes: the soft splats (FX_LAYER, colour only)
// and hard discs on SPLAT_LAYER that only the AO and DOF passes see (depth + normals).

export const SPLAT_LAYER = 3,
	SPLAT_VS = `uniform highp usampler2D tex; uniform vec2 vp; attribute uint idx; varying vec2 vQ; varying vec4 vC; varying vec3 vN; varying float vZ;
void main() {
  ivec2 p = ivec2(int(idx & 2047u) * 2, int(idx >> 11)); uvec4 A = texelFetch(tex, p, 0), B = texelFetch(tex, p + ivec2(1, 0), 0);
  vec4 mv = modelViewMatrix * vec4(uintBitsToFloat(A.xyz), 1.), cl = projectionMatrix * mv; gl_Position = vec4(0., 0., 2., 1.);
  vC = vec4((uvec4(A.w) >> uvec4(0, 8, 16, 24)) & 255u) / 255.; vZ = -mv.z;
  if (cl.w < .05 || any(greaterThan(abs(cl.xy), vec2(cl.w * 1.5))) || vC.a < CUT) return;
  vec2 a = unpackHalf2x16(B.x), b = unpackHalf2x16(B.y), d = unpackHalf2x16(B.z); mat3 C = mat3(a.x, a.y, b.x, a.y, b.y, d.x, b.x, d.x, d.y) * .25, V = mat3(modelViewMatrix);
  vec2 f = vec2(projectionMatrix[0][0], projectionMatrix[1][1]) * vp * .5 / vZ; vec3 jx = vec3(f.x, 0., f.x * mv.x / vZ) * V, jy = vec3(0., f.y, f.y * mv.y / vZ) * V;
  float xx = dot(jx, C * jx) + BLUR, yy = dot(jy, C * jy) + BLUR, xy = dot(jx, C * jy), m = (xx + yy) * .5, r = length(vec2((xx - yy) * .5, xy));
  vec2 e = abs(xy) < 1e-6 ? (xx >= yy ? vec2(1., 0.) : vec2(0., 1.)) : normalize(vec2(xy, m + r - xx)); float l1 = min(sqrt(m + r), 700.), l2 = min(sqrt(max(m - r, .05)), 700.);
  vQ = position.xy * SIZE; cl.xy += (e * vQ.x * l1 + vec2(-e.y, e.x) * vQ.y * l2) * 2. / vp * cl.w; gl_Position = cl;
  vec2 o = unpackSnorm2x16(B.w); vec3 n = vec3(o, 1. - abs(o.x) - abs(o.y)); if (n.z < 0.) n.xy = (1. - abs(n.yx)) * vec2(n.x >= 0. ? 1. : -1., n.y >= 0. ? 1. : -1.);
  n = normalize(V * n); vN = dot(n, mv.xyz) > 0. ? -n : n; }`;
export const SPLAT_FS = `uniform vec3 tint, fogC; uniform vec2 fog; varying vec2 vQ; varying vec4 vC; varying float vZ;
void main() { float a = vC.a * exp(-.5 * dot(vQ, vQ)); if (a < .004) discard; vec3 c = pow(vC.rgb, vec3(2.2)); c = c / (1.15 - .25 * max(c.r, max(c.g, c.b))) * tint; gl_FragColor = vec4(mix(c, fogC, smoothstep(fog.x, fog.y, vZ)), a); }`;
export const SPLAT_DEPTH_FS = `#include <packing>
uniform bool dof; varying vec2 vQ; varying vec4 vC; varying vec3 vN;
void main() { if (dot(vQ, vQ) > 1.) discard; gl_FragColor = dof ? packDepthToRGBA(gl_FragCoord.z) : vec4(normalize(vN) * .5 + .5, 0.); }`;
export function splat(s, id, { k = 1, tint = '#ffffff', ry = 0, floor = 8, floorK = 0.45 } = {}) {
	const g = new THREE.Group(),
		geo = new THREE.InstancedBufferGeometry(),
		U = {
			tex: { value: null },
			vp: { value: new THREE.Vector2(W, H) },
			tint: { value: new THREE.Color(tint).multiplyScalar(k) },
			fogC: { value: new THREE.Color() },
			fog: { value: new THREE.Vector2(1e8, 1e9) },
			dof: { value: false }
		};
	geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
	geo.setIndex([0, 1, 2, 0, 2, 3]);
	geo.instanceCount = 0;
	const mesh = (layer, defines, fragmentShader, o) => {
		const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ defines, uniforms: U, vertexShader: SPLAT_VS, fragmentShader, ...o }));
		m.frustumCulled = false;
		m.raycast = () => {};
		m.userData.splat = true;
		m.layers.set(layer);
		g.add(m);
		return m;
	};
	const soft = mesh(FX_LAYER, { CUT: '0.', SIZE: '2.83', BLUR: '.1' }, SPLAT_FS, { transparent: true, depthWrite: false });
	soft.renderOrder = -1;
	const hard = mesh(SPLAT_LAYER, { CUT: '.35', SIZE: '1.', BLUR: '.3' }, SPLAT_DEPTH_FS, {});
	hard.material.allowOverride = false;
	hard.onBeforeRender = r => {
		const t = r.getRenderTarget(),
			d = !!t && !t.depthTexture;
		if (U.dof.value !== d) U.dof.value = d;
		hard.material.uniformsNeedUpdate = true;
	};
	soft.onBeforeRender = (r, sc) => {
		if (sc.fog) {
			U.fogC.value.copy(sc.fog.color);
			U.fog.value.set(sc.fog.near, sc.fog.far);
		}
		soft.material.uniformsNeedUpdate = true;
	};
	g.rotation.y = ry;
	s.add(g);
	g.k = k;
	g.setLight = (k, tint = '#ffffff') => U.tint.value.set(tint).multiplyScalar(k);
	if (floor) {
		const f = M(new THREE.CircleGeometry(floor, 48), new THREE.ShadowMaterial({ opacity: floorK }), [0, 0.01, 0], s, {
			r: [-Math.PI / 2, 0, 0],
			cast: false
		});
		f.receiveShadow = true;
		f.material.depthWrite = false;
	}
	let P,
		N = 0,
		key,
		order;
	const ROWS = 2048;
	g.load = () =>
		(g.ready ||= fetch(`${BASE}splats/${id}.bin`)
			.then(r => {
				if (!r.ok) throw new Error(`splat ${id}: ${r.status}`);
				return r.arrayBuffer();
			})
			.then(b => {
				N = b.byteLength / 32;
				const h = Math.ceil(N / ROWS),
					d = new Uint32Array(ROWS * 8 * h);
				d.set(new Uint32Array(b));
				P = new Float32Array(d.buffer);
				const t = new THREE.DataTexture(d, ROWS * 2, h, THREE.RGBAIntegerFormat, THREE.UnsignedIntType);
				t.internalFormat = 'RGBA32UI';
				t.needsUpdate = true;
				U.tex.value = t;
				order = new THREE.InstancedBufferAttribute(new Uint32Array(N), 1);
				order.setUsage(THREE.DynamicDrawUsage);
				geo.setAttribute('idx', order);
				key = new Uint16Array(N);
			}));
	const cnt = new Uint32Array(65537),
		mv = new THREE.Matrix4();
	g.sort = cam => {
		// back to front along the view direction (counting sort), splats behind the camera dropped
		if (!N) return;
		g.updateWorldMatrix(true, false);
		const e = mv.copy(cam.matrixWorld).invert().multiply(g.matrixWorld).elements,
			sig = e.join();
		if (g.sig === sig) return;
		g.sig = sig;
		const [x, y, z, w] = [-e[2], -e[6], -e[10], -e[14]],
			far = 250,
			n = 65535,
			O = order.array;
		cnt.fill(0);
		let m = 0;
		for (let i = 0, j = 0; i < N; i++, j += 8) {
			const d = P[j] * x + P[j + 1] * y + P[j + 2] * z + w;
			if (d < 0.05) {
				key[i] = 65535;
				continue;
			}
			const q = Math.max(0, n - 1 - (((Math.log2(1 + d) / 8) * n) | 0));
			key[i] = q;
			cnt[q + 1]++;
			m++;
		}
		for (let i = 0; i < n; i++) cnt[i + 1] += cnt[i];
		for (let i = 0; i < N; i++) if (key[i] !== 65535) O[cnt[key[i]]++] = i;
		order.needsUpdate = true;
		geo.instanceCount = m;
	};
	(s.userData.splats ||= []).push(g);
	return g;
}
