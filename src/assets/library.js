import { strict } from '../core/strict.js';
import * as THREE from 'three';
import { BASE } from '../core/state.js';
import { v3 } from '../core/util.js';

// ---------- external assets (Poly Haven textures/HDRIs, Quaternius + Poly by Google models) ----------
export const LM = new THREE.LoadingManager();
let loading = false,
	waiting = [];
LM.onStart = () => (loading = true);
LM.onLoad = () => {
	loading = false;
	waiting.splice(0).forEach(f => f());
};
export const FAILED = []; // files that didn't load
LM.onError = url => FAILED.push(url);
// every texture asked for so far is loaded; throws if any is missing or damaged
export const texReady = async () => {
	if (loading) await new Promise(r => waiting.push(r));
	if (FAILED.length) throw new Error(`${FAILED.length} file(s) missing or damaged:\n${[...new Set(FAILED)].join('\n')}`);
};
export const TL = new THREE.TextureLoader(LM),
	AS = strict('model', {}),
	PALMS = ['palm1', 'palm2', 'palm3'];
export function ptex(id, rep) {
	const ld = (m, srgb) => {
		const t = TL.load(`${BASE}tex/${id}_${m}.jpg`);
		t.wrapS = t.wrapT = THREE.RepeatWrapping;
		if (rep) t.repeat.set(...rep);
		t.anisotropy = 8;
		if (srgb) t.colorSpace = THREE.SRGBColorSpace;
		return t;
	};
	const arm = ld('arm');
	return { map: ld('diff', true), normalMap: ld('nor_gl'), aoMap: arm, roughnessMap: arm, roughness: 1 };
}
export const HEIGHT = {};
export function fit(key, obj) {
	if (!HEIGHT[key]) {
		const o = AS[key].scene;
		o.updateMatrixWorld(true);
		HEIGHT[key] = new THREE.Box3().setFromObject(o, true).getSize(v3(0, 0, 0)).y;
	}
	return 1 / HEIGHT[key];
}
export function prop(parent, key, pos, h, ry = 0) {
	const g = new THREE.Group(),
		o = AS[key].scene.clone(true);
	o.scale.setScalar(h * fit(key));
	o.traverse(m => {
		if (m.isMesh) m.castShadow = m.receiveShadow = true;
	});
	g.add(o);
	g.position.set(...pos);
	g.rotation.y = ry;
	parent.add(g);
	return g;
}
