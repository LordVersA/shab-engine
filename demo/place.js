// Place: test set for real places as Gaussian splats (_splat.js): Aachen old town, actors and props on it. Composition "Lab", last four shots.
import * as THREE from 'three';
import { ENV_DAY, G, STORY_SETS, ph, pose, shadowize, splat, stride } from '../src/index.js';

function setPlace() {
	const s = new THREE.Scene(),
		anim = [],
		sun = new THREE.DirectionalLight('#fff0dc', 2),
		hemi = new THREE.HemisphereLight('#cfdcf0', '#8a8078', 1.3);
	s.environment = ENV_DAY;
	s.environmentIntensity = 0.5;
	s.background = new THREE.Color('#cdd6df');
	s.add(hemi, sun);
	sun.position.set(-9, 14, -9);
	shadowize(sun, 12, 4096);
	const P = splat(s, 'aachen');
	const walker = stride(pose(s, 'woman', 'Walk', [-2, 0, 0], Math.PI / 2), 1.2);
	const a = pose(s, 'farmer', 'Idle_Loop', [1.2, 0, -1.2], [2.2, -1.1]),
		b = pose(s, 'adventurer', 'Idle_Talking_Loop', [2.2, 0, -1.1], [1.2, -1.2]);
	const crate = ph(s, 'wooden_crate_01', [3.2, 0, -2], 0.4),
		top = new THREE.Box3().setFromObject(crate).max.y,
		prop = ph(s, 'ewer', [3.2, top - 0.007, -2]);
	anim.push(t => {
		prop.rotation.y = t * 1.6;
	});
	anim.push((t, sh = {}) => {
		const n = sh.beat === 'night';
		P.setLight(n ? 0.34 : 1.15, n ? '#d8dcea' : '#ffeeda');
		s.background.set(n ? '#0a0e1a' : '#cdd6df');
		sun.color.set(n ? '#9ab8ff' : '#fff0dc');
		sun.intensity = n ? 1.6 : 2.4;
		hemi.intensity = n ? 0.5 : 1.3;
		s.environmentIntensity = n ? 0.08 : 0.5;
	});
	return {
		scene: s,
		anim,
		marks: { walker: walker.g },
		ground: 'concrete',
		beats: ['wide', 'walk', 'close', 'night', 'prop'],
		cams: {
			wide: { t: [0.6, 2.5, -0.6], hh: 4.2, elev: 3, yaw: 212, lens: 24, dof: 0.6 },
			walk: { t: [0, 1, 0], hh: 1.5, elev: 5, yaw: 170, lens: 35, dof: 1 },
			prop: { t: [3.2, top + 0.12, -2], hh: 0.27, elev: 8, yaw: 200, lens: 60, dof: 1 },
			close: { t: [1.75, 1.4, -1.15], hh: 1, elev: 2, yaw: 200, lens: 75, dof: 1.2 },
			night: { t: [0.6, 2.5, -0.6], hh: 4.2, elev: 3, yaw: 212, lens: 24, dof: 0.6 }
		},
		post: { exposure: 1, ao: 1.1, bloom: [0.25, 0.5, 1.2], grade: G({ contrast: 1.06, vignette: 0.5 }) }
	};
}
Object.assign(STORY_SETS, { place: setPlace });
