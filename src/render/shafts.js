import * as THREE from 'three';
import { H, rng, v3 } from '../core/util.js';

// ---- light shafts: shaft(s, from, to, { r0, r1, color, k, dust }) = a soft beam (window, gap in trees, lantern) with dust drifting in it.
// Additive cone on layer 2 (only the main render sees it, not the AO / DOF depth passes); moves only as a function of t.
export const FX_LAYER = 2,
	SHAFT_T = { value: 0 };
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
export function shaft(s, from, to, { r0 = 0.25, r1 = 1, color = '#ffd7a0', k = 0.35, dust = 250 } = {}) {
	const A = v3(...from),
		B = v3(...to),
		L = A.distanceTo(B),
		col = new THREE.Color(color),
		add = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false };
	const m = new THREE.Mesh(
		new THREE.CylinderGeometry(r0, r1, L, 48, 1, true),
		new THREE.ShaderMaterial({
			...add,
			side: THREE.DoubleSide,
			uniforms: { color: { value: col }, k: { value: k }, t: SHAFT_T },
			vertexShader:
				'varying vec3 vP, vN, vL; varying float vH; void main() { vH = uv.y; vL = position; vN = normalMatrix * normal; vec4 mv = modelViewMatrix * vec4(position, 1.); vP = mv.xyz; gl_Position = projectionMatrix * mv; }',
			fragmentShader: SHAFT_FS
		})
	);
	m.position.copy(A).add(B).multiplyScalar(0.5);
	m.quaternion.setFromUnitVectors(v3(0, 1, 0), A.clone().sub(B).normalize());
	m.layers.set(FX_LAYER);
	if (dust) {
		const g = new THREE.BufferGeometry(),
			R = rng(dust * 7 + Math.round(L * 100)),
			sd = new Float32Array(dust * 4).map(() => R());
		g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(dust * 3), 3));
		g.setAttribute('seed', new THREE.BufferAttribute(sd, 4));
		const d = new THREE.Points(
			g,
			new THREE.ShaderMaterial({
				...add,
				uniforms: {
					color: { value: col },
					k: { value: k },
					t: SHAFT_T,
					L: { value: L },
					r0: { value: r0 },
					r1: { value: r1 },
					px: { value: 0.012 * H * 0.5 }
				},
				vertexShader: DUST_VS,
				fragmentShader: DUST_FS
			})
		);
		d.frustumCulled = false;
		d.layers.set(FX_LAYER);
		m.add(d);
	}
	s.add(m);
	return m;
}
