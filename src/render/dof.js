import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';
import { H, W } from '../core/util.js';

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
		super();
		this.scene = this.camera = null;
		this.depthRT = new THREE.WebGLRenderTarget(W, H, {
			minFilter: THREE.NearestFilter,
			magFilter: THREE.NearestFilter,
			type: THREE.HalfFloatType
		});
		this.depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, blending: THREE.NoBlending });
		this.uniforms = {
			tColor: { value: null },
			tDepth: { value: this.depthRT.texture },
			focalDepth: { value: 10 },
			focalLength: { value: 64 },
			fstop: { value: 11 },
			znear: { value: 0.1 },
			zfar: { value: 100 },
			maxblur: { value: 36 },
			seed: { value: 0 },
			res: { value: new THREE.Vector2(W, H) }
		};
		this.fsQuad = new FullScreenQuad(
			new THREE.ShaderMaterial({
				defines: { TAPS: 72 },
				uniforms: this.uniforms,
				vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
				fragmentShader: DOF_FS
			})
		);
	}
	render(renderer, writeBuffer, readBuffer) {
		const ac = renderer.autoClear,
			cc = renderer.getClearColor(new THREE.Color()),
			ca = renderer.getClearAlpha();
		this.scene.overrideMaterial = this.depthMat;
		renderer.autoClear = false;
		renderer.setClearColor(0xffffff, 1);
		renderer.setRenderTarget(this.depthRT);
		renderer.clear();
		renderer.render(this.scene, this.camera);
		this.scene.overrideMaterial = null;
		this.uniforms.tColor.value = readBuffer.texture;
		this.uniforms.znear.value = this.camera.near;
		this.uniforms.zfar.value = this.camera.far;
		renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
		renderer.clear();
		this.fsQuad.render(renderer);
		renderer.setClearColor(cc, ca);
		renderer.autoClear = ac;
	}
}
