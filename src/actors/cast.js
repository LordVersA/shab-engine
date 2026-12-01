import { unknown } from '../core/strict.js';
import { AS } from '../assets/library.js';

export const clipOf = (kind, name) => {
	const c = AS[kind].animations.find(c => c.name.split('|').pop() === name);
	if (!c)
		throw new Error(
			`${kind}: ${unknown(
				'clip',
				name,
				AS[kind].animations.map(c => c.name.split('|').pop())
			)}`
		);
	return c;
};
// cast: every Quaternius character -> rig family (m / f bind pose), which picks the retargeted UAL clips (tools/bake/ual_bake.mjs).
// New ones (Poly Pizza, CC0): businessman casualman worker punkman swat | woman2 suitwoman soldierwoman punkwoman adventurerwoman
export const CAST = {
	adventurer: 'm',
	king: 'm',
	farmer: 'm',
	businessman: 'm',
	casualman: 'm',
	worker: 'm',
	punkman: 'm',
	swat: 'm',
	woman: 'f',
	hooded: 'f',
	woman2: 'f',
	suitwoman: 'f',
	soldierwoman: 'f',
	punkwoman: 'f',
	adventurerwoman: 'f'
};
// Quaternius characters ship every material as 40% metal, roughness ~.3: cloth and skin shine like chrome (and sparkle).
// Real values per material, once at load (clones share these materials).
export function matte(scene) {
	scene.traverse(m => {
		if (!m.isMesh) return;
		const x = m.material,
			n = x.name;
		if (/Metal|Gold/.test(n)) {
			x.metalness = 0.85;
			x.roughness = 0.4;
		} else if (/^Eye$|Black$/.test(n) && /Head/.test(m.name)) {
			x.metalness = 0;
			x.roughness = 0.35;
		} else {
			x.metalness = 0;
			x.roughness = /Skin/.test(n) ? 0.62 : /Hair|Eyebrows/.test(n) ? 0.7 : 0.88;
		}
	});
}
