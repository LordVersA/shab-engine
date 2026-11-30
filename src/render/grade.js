// Final pass: lens distortion, chromatic aberration, halation, grade, film look, vignette, grain.
import * as THREE from 'three';
import { H, W } from '../core/util.js';

export const GRADE = {
	uniforms: {
		tDiffuse: { value: null },
		time: { value: 0 },
		grain: { value: 0 },
		vignette: { value: 0 },
		ca: { value: 0 },
		distort: { value: 0 },
		halation: { value: 0 },
		lut: { value: null },
		lutAmt: { value: 0 },
		sat: { value: 1 },
		contrast: { value: 1 },
		tint: { value: new THREE.Vector3(1, 1, 1) },
		res: { value: new THREE.Vector2(W, H) }
	},
	vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
	fragmentShader: `uniform sampler2D tDiffuse; uniform float time, grain, vignette, ca, sat, contrast, distort, halation, lutAmt; uniform highp sampler3D lut; uniform vec3 tint; uniform vec2 res; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
    void main(){ vec2 a = vec2(res.x / res.y, 1.), d = vUv - .5; float r2 = dot(d * a, d * a) / dot(.5 * a, .5 * a); vec2 uv = .5 + d * (1. + distort * r2) / (1. + distort); d = uv - .5; vec3 c;
      c.r = texture2D(tDiffuse, uv + d*ca*6.*r2).r; c.g = texture2D(tDiffuse, uv).g; c.b = texture2D(tDiffuse, uv - d*ca*6.*r2).b;
      vec3 hl = vec3(0.); for (int i = 0; i < 12; i++) { float an = float(i) * .5236 + .26; vec2 o = vec2(cos(an) * res.y / res.x, sin(an)) * .005; hl += max(texture2D(tDiffuse, uv + o).rgb - .72, 0.) + .6 * max(texture2D(tDiffuse, uv + o * 2.4).rgb - .72, 0.); }
      c += halation * vec3(1., .3, .1) * dot(hl, vec3(.4, .4, .2)) / 12.; // halation: film's red glow around highlights
      float l = dot(c, vec3(.299,.587,.114)); c = mix(vec3(l), c, sat); c = (c - .5)*contrast + .5; c *= tint; c = mix(c, texture(lut, clamp(c, 0., 1.) * (32. / 33.) + .5 / 33.).rgb, lutAmt); // film look (looks.js)
      c *= 1. - vignette*dot(d,d)*2.2; c += (hash(vUv*res + fract(time)*91.) - .5)*grain; gl_FragColor = vec4(c, 1.); }`
};
