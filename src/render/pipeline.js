// Post-processing chain: render -> AO -> DOF -> tilt shift -> bloom -> output -> grade. draw.js sets its knobs every frame.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { HorizontalTiltShiftShader } from 'three/addons/shaders/HorizontalTiltShiftShader.js';
import { VerticalTiltShiftShader } from 'three/addons/shaders/VerticalTiltShiftShader.js';
import { H, W } from '../core/util.js';
import { Bokeh2Pass } from './dof.js';
import { GRADE } from './grade.js';

export function makePipeline(renderer) {
	const mkCam = () => new THREE.OrthographicCamera(-1, 1, 1, -1, 60, 320);
	const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 }));
	const renderPass = new RenderPass(new THREE.Scene(), mkCam());
	composer.addPass(renderPass);
	const gtao = new GTAOPass(new THREE.Scene(), mkCam(), W, H);
	for (const m of [gtao.gtaoMaterial, gtao.pdMaterial, gtao.depthRenderMaterial])
		if (m && m.defines && 'PERSPECTIVE_CAMERA' in m.defines) {
			m.defines.PERSPECTIVE_CAMERA = 1;
			m.needsUpdate = true;
		}
	gtao._overrideVisibility = function () {
		this.scene.traverse(o => {
			if (o.visible && (o.isPoints || o.isLine || (o.material && (o.material.transparent || o.material.isMeshBasicMaterial)))) {
				o.visible = false;
				this._visibilityCache.push(o);
			}
		});
	};
	gtao.updateGtaoMaterial({ samples: 16, thickness: 1, distanceExponent: 1.5, scale: 1.1 });
	gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, samples: 16 });
	gtao.blendIntensity = 0.9;
	for (const m of [gtao.gtaoMaterial, gtao.pdMaterial]) {
		const f = m.fragmentShader;
		m.fragmentShader = f.replace(/void main\(\)\s*\{/, '$& if (textureLod(tNormal, vUv, 0.).a < .5) discard;');
		if (m.fragmentShader === f) throw new Error('AO patch');
	} // splats (normal alpha 0) get no AO, their light is baked in
	composer.addPass(gtao);
	const bokeh = new Bokeh2Pass();
	composer.addPass(bokeh); // physical DOF (dof.js)
	const tiltH = new ShaderPass(HorizontalTiltShiftShader),
		tiltV = new ShaderPass(VerticalTiltShiftShader);
	tiltH.uniforms.h.value = 2.2 / W;
	tiltV.uniforms.v.value = 2.2 / H;
	composer.addPass(tiltH);
	composer.addPass(tiltV);
	const bloom = new UnrealBloomPass(new THREE.Vector2(W, H), 1, 0.5, 0.8);
	composer.addPass(bloom);
	composer.addPass(new OutputPass());
	const grade = new ShaderPass(GRADE);
	composer.addPass(grade);
	return { composer, renderPass, gtao, bokeh, tiltH, tiltV, bloom, grade };
}
