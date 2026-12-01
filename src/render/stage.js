// init(): the renderer, the assets and the physics engine, once. Returns what the Remotion layer calls: need, view, scan, draw.
import { check } from '../core/strict.js';
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { texReady } from '../assets/library.js';
import { loadAssets } from '../assets/load.js';
import { SHOTS, STORY_SETS } from '../core/registry.js';
import { SETS, setBase } from '../core/state.js';
import { H, W } from '../core/util.js';
import { scan } from '../qa/scan.js';
import { view } from './camera.js';
import { makeDraw } from './draw.js';
import { makePipeline } from './pipeline.js';

export let READY;
export const init = base =>
	(READY ||= (async () => {
		setBase(base);
		const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
		renderer.setPixelRatio(1);
		renderer.setSize(W, H, false);
		renderer.toneMapping = THREE.AgXToneMapping;
		renderer.shadowMap.enabled = true;
		renderer.shadowMap.type = THREE.PCFShadowMap;
		renderer.shadowMap.autoUpdate = false;
		await loadAssets(renderer);
		const draw = makeDraw(renderer, makePipeline(renderer));
		if (!(await document.fonts.load('800 44px Vazirmatn')).length) throw new Error('the Vazirmatn font did not load');
		await RAPIER.init({}); // physics WASM (src/physics/)
		// builds the named sets (once each) and waits for their textures and real places (src/world/splat.js); nothing else is built
		const need = async keys => {
			for (const k of keys) {
				check('set', k, Object.keys(STORY_SETS));
				SETS[k] ||= STORY_SETS[k]();
			}
			await texReady();
			await Promise.all(keys.flatMap(k => SETS[k].scene.userData.splats || []).map(g => g.load()));
		};
		return { SHOTS, SETS, view, draw, scan, need };
	})());
