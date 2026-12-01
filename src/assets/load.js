// Loads every asset the sets can use: HDR environments, props, characters, clips, hand-collision volumes.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { CAST, matte } from '../actors/cast.js';
import { SDF } from '../actors/guard.js';
import { HOLDS } from '../actors/carry.js';
import { BASE, setEnv } from '../core/state.js';
import { makeMats } from '../scene/materials.js';
import { ENVX, GLBX, HDRX, PH } from './catalog.js';
import { AS, LM, PALMS, texReady } from './library.js';

export async function loadAssets(renderer) {
	const ENV = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
	const pm = new THREE.PMREMGenerator(renderer),
		gl = new GLTFLoader(LM),
		rg = new HDRLoader(LM),
		get = async f => {
			const r = await fetch(BASE + f);
			if (!r.ok) throw new Error(`${f}: ${r.status} ${r.statusText}`);
			return r;
		};
	// Cap the sun/moon disc in these HDRIs (half-float bits sort like the values): sets add their own sun, and r187's PMREM keeps all of the disc's energy (r160 lost much of it).
	const HDR_CAP = { goegap: 30000, moonlit_golf: 30000, narrow_moonlit_road: 35000, graveyard_pathways: 45000 };
	const loadHdr = async (url, capTo) => {
		const t = await rg.loadAsync(url),
			cap = capTo ?? HDR_CAP[url.match(/(\w+)\.hdr/)[1]],
			d = t.image.data;
		if (cap) {
			const k = THREE.DataUtils.toHalfFloat(cap);
			for (let i = 0; i < d.length; i++) if (d[i] > k) d[i] = k;
		}
		return t;
	};
	const [ENV_DAY, ENV_NIGHT] = (await Promise.all(['goegap', 'moonlit_golf'].map(h => loadHdr(`${BASE}hdr/${h}.hdr`)))).map(
		t => pm.fromEquirectangular(t).texture
	);
	await Promise.all(HDRX.map(async h => (ENVX[h] = pm.fromEquirectangular(await loadHdr(`${BASE}hdr/${h}.hdr`)).texture))); // extra HDRIs (src/assets/catalog.js)
	const ENV_SKY = pm.fromEquirectangular(await loadHdr(`${BASE}hdr/goegap.hdr`, 20)).texture;
	await Promise.all(
		['camel', ...PALMS, 'adventurer', 'hooded', 'king', 'farmer', 'woman', 'bear', 'bearcub'].map(
			async k => (AS[k] = await gl.loadAsync(`${BASE}models/${k}.glb`))
		)
	);
	await Promise.all(PH.map(async k => (AS[k] = await gl.loadAsync(`${BASE}models/ph/${k}/${k}.gltf`)))); // Poly Haven CC0 props
	await Promise.all(GLBX.map(async k => (AS[k] = await gl.loadAsync(`${BASE}models/${k}.glb`)))); // extra CC0 models (src/assets/catalog.js)
	SDF.idx = await (await get('models/gen/sdf.json')).json();
	SDF.bin = new Int8Array(await (await get('models/gen/sdf.bin')).arrayBuffer());
	// baked holds (modules/hold/tools/bake.mjs). A project that never calls carry() has none; carry() says so when one is missing
	const holds = await fetch(BASE + 'models/gen/holds.json');
	if (holds.ok) Object.assign(HOLDS, await holds.json());
	else if (holds.status !== 404) throw new Error(`models/gen/holds.json: ${holds.status} ${holds.statusText}`);
	const UAL = Object.fromEntries(
		await Promise.all(
			['m', 'f'].map(async k => [
				k,
				(await Promise.all(['ual', 'gen'].map(async d => (await get(`models/${d}/${k}.json`)).json())))
					.flat()
					.map(c => Object.assign(THREE.AnimationClip.parse(c), { root: c.root, hand: c.hand }))
			])
		)
	);
	for (const [k, fam] of Object.entries(CAST)) {
		if (!(k in AS)) AS[k] = await gl.loadAsync(`${BASE}models/${k}.glb`);
		AS[k].animations.push(...UAL[fam]);
		matte(AS[k].scene);
	} // cast (src/actors, src/render) + Quaternius UAL 1+2 (CC0), tools/bake/ual_bake.mjs
	setEnv({ ENV, ENV_DAY, ENV_NIGHT, ENV_SKY });
	makeMats();
	await texReady();
}
