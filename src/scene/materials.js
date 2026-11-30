import * as THREE from 'three';
import { ptex } from '../assets/library.js';
import { cvs, hdr, tex } from '../core/canvas.js';
import { TENTC } from './shapes.js';
import { CARPETS, TILE, carpetTex } from './textures.js';

export const std = o => new THREE.MeshStandardMaterial({ roughness: 0.9, ...o });
export const cloth = col => {
	const sheenColor = new THREE.Color(col).offsetHSL(0, 0, 0.25); // the base is darkened for the sheen here: r160 did it in the shader (.157 x sheen), r187 only at grazing angles
	return new THREE.MeshPhysicalMaterial({
		color: new THREE.Color(col).multiplyScalar(1 - 0.13 * Math.max(...sheenColor)),
		roughness: 0.85,
		sheen: 1,
		sheenRoughness: 0.5,
		sheenColor
	});
};
export const glowMat = (col, k) => new THREE.MeshBasicMaterial({ color: hdr(col, k) });
export const volMat = (col, k) =>
	new THREE.ShaderMaterial({
		transparent: true,
		depthWrite: false,
		blending: THREE.AdditiveBlending,
		side: THREE.DoubleSide,
		uniforms: { c: { value: hdr(col, 1) }, k: { value: k }, time: { value: 0 } },
		vertexShader: `varying float vY; varying vec3 vN; varying vec3 vV; varying vec3 vP; void main(){ vY = uv.y; vP = position; vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
		fragmentShader: `uniform vec3 c; uniform float k, time; varying float vY; varying vec3 vN; varying vec3 vV; varying vec3 vP;
    void main(){ float f = clamp(abs(dot(normalize(vN + vec3(1e-5)), normalize(vV + vec3(1e-5)))), 0., 1.); f *= f;
      float y = clamp(vY, 0., 1.); float ends = smoothstep(0., .25, y) * smoothstep(1., .8, y) ;
      float dust = .75 + .25*sin(vP.y*3. + time*.6 + vP.x*5.);
      gl_FragColor = vec4(clamp(c * f * ends * dust * k, 0., 8.), 1.); }`
	});
export const NRM = new Map();
export function nrm(c, k) {
	const key = c;
	if (!NRM.has(key)) {
		const w = c.width,
			h = c.height,
			src = c.getContext('2d').getImageData(0, 0, w, h).data,
			[o, g] = cvs(w, h),
			img = g.createImageData(w, h);
		const L = (x, y) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
		for (let y = 0; y < h; y++)
			for (let x = 0; x < w; x++) {
				const dx = (L(x + 1, y) - L(x - 1, y)) * k,
					dy = (L(x, y + 1) - L(x, y - 1)) * k,
					l = Math.hypot(dx, dy, 1),
					i = (y * w + x) * 4;
				img.data[i] = ((-dx / l) * 0.5 + 0.5) * 255;
				img.data[i + 1] = ((dy / l) * 0.5 + 0.5) * 255;
				img.data[i + 2] = ((1 / l) * 0.5 + 0.5) * 255;
				img.data[i + 3] = 255;
			}
		g.putImageData(img, 0, 0);
		NRM.set(key, o);
	}
	return NRM.get(key);
}
export const pbr = (c, rep, o = {}, k = 3, wuv) => {
	const m = std({ map: tex(c, true, rep), normalMap: tex(nrm(c, k), false, rep), ...o });
	if (wuv) m.userData.wuv = wuv;
	return m;
};
export const pw = (id, wuv, color) => {
	const m = std({ ...ptex(id), color });
	m.userData.wuv = wuv;
	return m;
};
export let MAT;
export function makeMats() {
	MAT = {
		adobe: pw('clay_plaster', 2.5, '#f6dcb8'),
		adobe2: pw('patterned_clay_plaster', 2.5, '#e2c29c'),
		brick: pw('red_sandstone_wall', 1.4, '#ffffff'),
		brickD: pw('red_sandstone_wall', 1.4, '#9a8a7a'),
		plaster: pw('patterned_clay_plaster', 3, '#f6e8d0'),
		tile: Object.assign(std({ map: tex(TILE), roughness: 0.35 }), { userData: { wuv: 1.4 } }),
		dark: std({ color: '#140e0a', roughness: 1 }),
		door: std({ color: '#4a2e1e', roughness: 0.7 }),
		wood: std({ color: '#5a3a22', roughness: 0.8 }),
		glow: glowMat('#ffb15c', 2.4),
		clay: std({ color: '#a8603a', roughness: 0.6 }),
		blueclay: std({ color: '#2f6f86', roughness: 0.4 }),
		bark: std({ color: '#5e4632', roughness: 1 }),
		frond: std({ color: '#4c6c2c', roughness: 0.75, side: THREE.DoubleSide }),
		date: std({ color: '#8a3a14' }),
		leaf: std({ color: '#4a6a30', roughness: 0.9, flatShading: true }),
		leaf2: std({ color: '#5f7a34', roughness: 0.9, flatShading: true }),
		rock: std({ ...ptex('rock_boulder_dry'), color: '#d8b898', flatShading: true }),
		sackM: cloth('#c9b48a'),
		crateM: std({ color: '#7a5a3a', roughness: 0.85 }),
		rugs: CARPETS.map(p => std({ map: carpetTex(p), roughness: 1, side: THREE.DoubleSide })),
		tent: Object.assign(std({ map: tex(TENTC, true, [2, 1]), roughness: 1, side: THREE.DoubleSide }), {}),
		water: new THREE.MeshPhysicalMaterial({
			color: '#163c40',
			roughness: 0.06,
			metalness: 0,
			clearcoat: 1,
			clearcoatRoughness: 0.05,
			envMapIntensity: 1.2
		})
	};
	MAT.glow.userData.noCast = true;
}
export const GOLD = std({ color: '#ffc23a', metalness: 1, roughness: 0.25, emissive: '#6a4200', emissiveIntensity: 0.6 });
