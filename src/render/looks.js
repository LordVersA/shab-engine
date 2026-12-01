import { check } from '../core/strict.js';
import * as THREE from 'three';
import { sat, smooth } from '../core/math.js';

// ---- film looks: 3D LUTs generated here (no .cube licences). post.look / shot.look: 'kodak' | 'fuji' | 'bleach' | 'night' | 'none'; post.lookAmt 0-1
export const LOOKS = {
	none: c => c,
	kodak: ([r, g, b]) => {
		const l = 0.3 * r + 0.59 * g + 0.11 * b,
			s = (1 - l) ** 2,
			h = l * l,
			S = x => x + (x * x * (3 - 2 * x) - x) * 0.5; // print S-curve, teal shadows, warm highlights, calmer greens
		const gs = g > r && g > b ? 0.8 : 1;
		[r, g, b] = [l + (r - l) * gs, l + (g - l) * gs, l + (b - l) * gs];
		return [S(r) - 0.03 * s + 0.04 * h, S(g) + 0.005 * s + 0.01 * h, S(b) + 0.04 * s - 0.05 * h];
	},
	fuji: ([r, g, b]) => {
		const l = 0.3 * r + 0.59 * g + 0.11 * b,
			s = (1 - l) ** 2; // Eterna: low contrast, lifted blacks, muted, cyan-green shadows
		return [r, g, b].map((x, i) => 0.035 + 0.93 * (l + (x - l) * 0.78) + s * [-0.03, 0.02, 0.025][i]);
	},
	bleach: ([r, g, b]) => {
		const l = 0.3 * r + 0.59 * g + 0.11 * b; // bleach bypass: silver, desaturated, hard
		return [r, g, b].map(x => {
			const y = l + (x - l) * 0.45;
			return y + (y * y * (3 - 2 * y) - y) * 1.1;
		});
	},
	night: ([r, g, b]) => {
		const l = 0.3 * r + 0.59 * g + 0.11 * b,
			w = smooth((l - 0.55) / 0.4); // day for night: dark, blue, little colour; bright practicals (fire, lamps) keep their colour
		return [r, g, b].map((x, i) => {
			const n = Math.pow(l + (x - l) * 0.35, 1.5) * 0.6 * [0.7, 0.9, 1.25][i];
			return n + (x * 0.9 - n) * w;
		});
	}
};
export const LUTS = {};
export function lutTex(name) {
	if (LUTS[name]) return LUTS[name];
	const N = 33,
		d = new Uint8Array(N * N * N * 4),
		f = LOOKS[check('look', name, Object.keys(LOOKS))];
	for (let b = 0; b < N; b++)
		for (let g = 0; g < N; g++)
			for (let r = 0; r < N; r++) {
				const o = f([r / (N - 1), g / (N - 1), b / (N - 1)]),
					i = 4 * (r + N * (g + N * b));
				for (let k = 0; k < 3; k++) d[i + k] = Math.round(sat(o[k]) * 255);
				d[i + 3] = 255;
			}
	const t = new THREE.Data3DTexture(d, N, N, N);
	t.minFilter = t.magFilter = THREE.LinearFilter;
	t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping;
	t.needsUpdate = true;
	return (LUTS[name] = t);
}
