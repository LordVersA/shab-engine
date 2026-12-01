// Renders one sample of a frame: pose the set, aim the camera, set every pass, accumulate into the shot's canvas.
import { poseAll } from '../actors/pose_all.js';
import { sat, smooth } from '../core/math.js';
import { CAMDIST } from '../core/units.js';
import { v3 } from '../core/util.js';
import { SPLAT_LAYER } from '../world/splat.js';
import { aim, mark } from './camera.js';
import { MM } from './lens.js';
import { lutTex } from './looks.js';
import { FX_LAYER, SHAFT_T } from './shafts.js';

export const makeDraw = (renderer, { composer, renderPass, gtao, bokeh, tiltH, tiltV, bloom, grade }) => {
	// o: { i: sample index (motion blur accumulates into the canvas), jitter: [px, py] sub-pixel AA, grainT: grain clock (same for all samples) }
	function draw(v, t, o = {}) {
		const { set, c, cam, sh } = v,
			p = sh.post;
		if (set.lastT !== t || set.lastSh !== sh) {
			poseAll(set, t, sh);
			set.lastT = t;
			set.lastSh = sh;
		}
		aim(v, t, o.jitter);
		const fg = set.scene.fog;
		if (fg) {
			fg.o ||= [fg.near - CAMDIST, fg.far - CAMDIST];
			fg.near = v.dist + fg.o[0];
			fg.far = v.dist + fg.o[1];
		}
		cam.layers.enable(FX_LAYER);
		const camNoFx = cam.clone();
		camNoFx.layers.disable(FX_LAYER);
		camNoFx.layers.enable(SPLAT_LAYER);
		for (const g of set.scene.userData.splats || []) g.sort(cam);
		SHAFT_T.value = t; // light shafts: main render only
		renderPass.scene = gtao.scene = set.scene;
		renderPass.camera = cam;
		gtao.camera = camNoFx;
		gtao.updateGtaoMaterial({ radius: p.ao });
		[tiltH, tiltV].forEach(x => (x.enabled = false));
		// focus: the target (or cams.focus); rack pulls it to another point/mark over [at, at + len] of the shot
		const fwd = cam.getWorldDirection(v3(0, 0, 0)),
			fdist = q => mark(set, q).sub(cam.position).dot(fwd);
		let fd = c.focus ? fdist(c.focus) : v.dist;
		if (sh.rack) fd += (fdist(sh.rack.to) - fd) * smooth(((sh.lp || 0) - (sh.rack.at ?? 0.5)) / (sh.rack.len ?? 0.25));
		const U = bokeh.uniforms;
		bokeh.scene = set.scene;
		bokeh.camera = camNoFx;
		bokeh.enabled = !sh.nodof;
		U.focalDepth.value = Math.max(0.3, fd);
		U.focalLength.value = MM(v.fov);
		U.fstop.value = 4 / Math.max(0.05, c.dof ?? p.dof ?? 1); // dof 1 = f/4, 2 = f/2, .5 = f/8
		U.seed.value = (o.i || 0) * 1.618; // new spiral rotation per motion-blur sample
		[bloom.strength, bloom.radius, bloom.threshold] = p.bloom;
		bloom.strength **= 2; // r160 bloom blended by its own alpha (= 3 x strength), r187 only multiplies by 3: squaring keeps the old look
		for (const [k, val] of Object.entries(p.grade)) {
			if (Array.isArray(val)) grade.uniforms[k].value.set(...val);
			else grade.uniforms[k].value = val;
		}
		grade.uniforms.distort.value = p.distort ?? sat((v.fov - 30) / 60) * 0.14; // wide lenses bow a little
		grade.uniforms.time.value = o.grainT ?? t;
		grade.uniforms.halation.value = p.halation ?? 1.8;
		const look = sh.look ?? p.look ?? 'kodak';
		grade.uniforms.lut.value = lutTex(look);
		grade.uniforms.lutAmt.value = look === 'none' ? 0 : (sh.lookAmt ?? p.lookAmt ?? 0.6); // film look
		renderer.toneMappingExposure = p.exposure;
		renderer.shadowMap.needsUpdate = true;
		// three lets scene.environmentIntensity replace a material's own envMapIntensity; materials that set one (water, wet ground) get the product through their own envMap.
		const sc = set.scene,
			own = [];
		sc.traverse(o => {
			if (o.isLight && o.shadow) o.shadow.autoUpdate = o.intensity > 0; // a lamp that is off draws no shadow map
			if (o.castShadow && o.shadow && !o.shadow.bias && !o.shadow.normalBias) o.shadow.bias = -0.0005;
		}); /* a light with no bias stripes the surfaces it lights */
		sc.traverse(o => {
			if (o.material)
				for (const m of [].concat(o.material))
					if (m.isMeshStandardMaterial && m.envMapIntensity !== 1 && !m.envMap && sc.environment) {
						own.push([m, m.envMapIntensity]);
						m.envMap = sc.environment;
						m.envMapIntensity *= sc.environmentIntensity;
					}
		});
		composer.render();
		for (const [m, e] of own) {
			m.envMap = null;
			m.envMapIntensity = e;
		}
		const g = v.ctx;
		g.globalAlpha = 1 / ((o.i || 0) + 1);
		g.drawImage(renderer.domElement, 0, 0, g.canvas.width, g.canvas.height);
		g.globalAlpha = 1;
	}
	return draw;
};
