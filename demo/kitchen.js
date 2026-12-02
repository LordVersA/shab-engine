// Kitchen: a generated house far off, the code-built freezer (door swings open), cleaver and fork laid on a table with onTop. Composition "Lab".
import * as THREE from 'three';
import { ENV_DAY, G, M, STORY_SETS, cleaver, fork, freezer, onTop, ph, shadowize, smooth, std } from '../src/index.js';

function setKitchen() {
	const s = new THREE.Scene(),
		sun = new THREE.DirectionalLight('#fff2e0', 2.2);
	s.environment = ENV_DAY;
	s.environmentIntensity = 0.45;
	s.background = new THREE.Color('#b8b4aa');
	s.add(new THREE.HemisphereLight('#e6ecf4', '#7a7068', 0.9), sun);
	sun.position.set(3, 5, 4);
	shadowize(sun, 4, 2048);
	M(new THREE.PlaneGeometry(8, 8).rotateX(-Math.PI / 2), std({ color: '#a8a296' }), [0, 0, 0], s, { cast: false });
	M(new THREE.PlaneGeometry(8, 3), std({ color: '#d8d2c4' }), [0, 1.5, -0.6], s, { cast: false });
	const table = ph(s, 'painted_wooden_table', [-1.1, 0, 0.3], 0),
		F = freezer(s, [new THREE.Box3().setFromObject(table).max.x + 0.35 + 0.3, 0, -0.29], 0), // measured: 35 cm clear of the table
		c = cleaver(),
		f = fork(),
		house = ph(s, 'stone_manor_house', [0, 0, -60], 0); // made with prop_gen from a photo
	for (const [o, x, yaw] of [
		[c, -1.2, 0.4],
		[f, -0.9, -0.2]
	]) {
		o.rotation.set(-Math.PI / 2, 0, yaw);
		o.position.set(x, 2, 0.35);
		s.add(o);
		onTop(o, table, 0.0005);
	}
	return {
		scene: s,
		anim: [
			(t, sh = {}) => {
				F.open(smooth(sh.lt / 2));
				house.visible = sh.beat === 'house';
			}
		],
		ground: 'concrete',
		beats: ['kitchen', 'tools', 'house'],
		cams: {
			kitchen: { t: [0.1, 0.9, 0], hh: 2.1, elev: 8, yaw: 25, lens: 35, dof: 0.6 },
			house: { t: [0, 7, -60], hh: 20, elev: 4, yaw: 25, lens: 35, dof: 0.3 },
			tools: { t: [-1.05, 0.78, 0.35], hh: 0.42, elev: 55, yaw: 0, lens: 60, dof: 0.8 }
		},
		post: { exposure: 1, ao: 1.1, bloom: [0.2, 0.5, 1.2], grade: G({ contrast: 1.05, vignette: 0.4 }) }
	};
}
Object.assign(STORY_SETS, { kitchen: setKitchen });
