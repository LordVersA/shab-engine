import { v3 } from '../core/util.js';

// sway(a): hair tips + backpacks trail the head/chest motion (lagged spring look) and move a little in the wind.
// The models have no hair/cloth bones, so it is done in the vertex shader on those materials.
export const SWAY_LAG = [
	[0.06, 0.5],
	[0.12, 0.32],
	[0.2, 0.18]
]; // seconds back, weight
export let SWAY_ID = 0;
export function sway(a) {
	const head = a.o.getObjectByName('Head'),
		chest = a.o.getObjectByName('Chest');
	if (!head || !chest) return a;
	const U = [[], []],
		h = a.g.scale.y * 1.75; // character height-ish (metres)
	a.o.traverse(m => {
		if (!m.isMesh) return;
		const hair = /Hair/.test(m.material.name),
			pack = /Backpack|Cape|Cloak/.test(m.name);
		if (!hair && !pack) return;
		const u = {
			swayOff: { value: v3(0, 0, 0) },
			swayPiv: { value: v3(0, 0, 0) },
			swayR: { value: (0.14 * h) / 1.75 },
			swayRigid: { value: pack ? 0.55 : 0 },
			swayT: { value: 0 },
			k: hair ? 2 : 0.9,
			bi: hair ? 0 : 1,
			up: hair ? (0.2 * h) / 1.75 : 0
		};
		m.material = m.material.clone();
		const id = ++SWAY_ID;
		m.material.customProgramCacheKey = () => 'sway' + id;
		m.material.onBeforeCompile = sh => {
			Object.assign(sh.uniforms, u);
			sh.vertexShader =
				'uniform vec3 swayOff, swayPiv; uniform float swayR, swayRigid, swayT;\n' +
				sh.vertexShader.replace(
					'#include <skinning_vertex>',
					`#include <skinning_vertex>
        { vec4 wp = modelMatrix * vec4(transformed, 1.); float w = swayRigid > 0. ? swayRigid : smoothstep(.03, swayR, distance(wp.xyz, swayPiv));
          vec3 wind = vec3(sin(swayT * 2.3 + wp.y * 4.) * .7 + sin(swayT * 5.1 + wp.x * 9.) * .3, 0., cos(swayT * 1.9 + wp.y * 3.) * .6) * .008;
          wp.xyz += (swayOff + wind * (1. - swayRigid)) * w; transformed = (inverse(modelMatrix) * wp).xyz; }`
				);
		};
		U[u.bi].push(u);
	});
	if (U[0].length + U[1].length) a.mixer.sway = { a, bones: [head, chest], U };
	return a;
}
