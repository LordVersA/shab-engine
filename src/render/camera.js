import { check } from '../core/strict.js';
import * as THREE from 'three';
import { EASE, sat } from '../core/math.js';
import { SETS } from '../core/state.js';
import { D } from '../core/units.js';
import { H, W, v3 } from '../core/util.js';
import { isoDir } from '../scene/iso.js';
import { LENS } from './lens.js';

// shot camera. cams: { t, hh, elev, yaw, fov | lens (mm), dof, roll, focus }; shot: push, move { t, yaw, elev, hh, lens|fov (dolly zoom), roll }, ease,
// follow (set.marks name) + followOff + followK, rack { to, at, len }, shake [[at s, amp, decay]], handheld (drift scale)
export const view = (shot, ctx) => {
	check('camera', shot.cam, Object.keys(SETS[shot.set].cams));
	const set = SETS[shot.set],
		c = { ...set.cams[shot.cam], ...(shot.camOverride || {}) };
	const e = sat(shot.lp || 0),
		mv = shot.move || {},
		k = EASE[shot.ease || 'inout'](e); // eased dolly / arc / crane
	c.hh *= 1 - (shot.push || 0) * e;
	const mvT = (mv.t || [0, 0, 0]).map(x => x * k);
	c.t = c.t.map((x, i) => x + mvT[i]);
	c.yaw = (c.yaw ?? 45) + (mv.yaw || 0) * k;
	c.elev = (c.elev ?? 35.264) + (mv.elev || 0) * k;
	if (mv.hh) c.hh *= 1 + mv.hh * k;
	const f0 = c.lens ? LENS(c.lens) : (c.fov ?? 22),
		f1 = mv.lens ? LENS(mv.lens) : (mv.fov ?? f0),
		fov = f0 + (f1 - f0) * k; // framing (hh) holds while the lens changes = dolly zoom
	const dist = c.hh / Math.tan((fov * D) / 2),
		cam = new THREE.PerspectiveCamera(fov, W / H, Math.max(0.2, dist * 0.08), dist + 300);
	return { sh: shot, set, c, cam, dist, fov, mvT, roll: (c.roll || 0) + (mv.roll || 0) * k, dir: isoDir(c.yaw, c.elev), ctx };
};
export const mark = (set, q) =>
	typeof q === 'string'
		? set.marks[check('mark', q, Object.keys(set.marks || {}))].getWorldPosition(v3(0, 0, 0))
		: q.isObject3D
			? q.getWorldPosition(v3(0, 0, 0))
			: v3(...q);
// camera at time t (draw + scan): target, slow pan, handheld drift, shake impulses, roll; jitter = sub-pixel view offset
export function aim(v, t, jitter) {
	const { set, c, cam, sh, dir } = v,
		lt = sh.lt || 0;
	const tg = v3(...c.t);
	if (sh.follow)
		tg.lerp(
			mark(set, sh.follow)
				.add(v3(...(sh.followOff || [0, 0.9, 0])))
				.add(v3(...v.mvT)),
			sh.followK ?? 1
		);
	const pan = Math.sin(t * 0.15) * c.hh * 0.015;
	tg.addScaledVector(v3(dir.z, 0, -dir.x).normalize(), pan);
	tg.add(v3(Math.sin(t * 1.3), Math.sin(t * 1.7 + 1) * 0.6, Math.cos(t * 1.1)).multiplyScalar(c.hh * 0.004 * (sh.handheld ?? 1))); // handheld drift
	let sk = 0;
	for (const [at, amp, dec = 4] of sh.shake || []) if (lt >= at) sk += amp * Math.exp(-dec * (lt - at)); // impulses: blasts, impacts
	if (sk) tg.add(v3(Math.sin(lt * 47), Math.sin(lt * 53 + 2), Math.sin(lt * 41 + 4)).multiplyScalar(c.hh * 0.03 * sk));
	cam.position.copy(tg).addScaledVector(dir, v.dist);
	cam.lookAt(tg);
	const roll = v.roll + sk * Math.sin(lt * 31) * 1.5;
	if (roll) cam.rotateZ(roll * D);
	if (jitter) cam.setViewOffset(W, H, jitter[0], jitter[1], W, H);
	cam.updateMatrixWorld();
}
