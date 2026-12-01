// Air: test yard for _world.js (weather + haze + wet/snowy ground, background crowds). Not a video; composition "Lab".
// Beats: dust, rain, snow, mist (weather on the same street) and market, protest (crowds).
import * as THREE from 'three';
import {
	CAMDIST,
	ENV_DAY,
	ENV_SKY,
	G,
	M,
	STORY_SETS,
	crowd,
	ground,
	haze,
	ph,
	pose,
	ptex,
	shadowize,
	std,
	walkPath,
	weather
} from '../src/index.js';

function setAir() {
	const s = new THREE.Scene(),
		anim = [];
	s.background = ENV_SKY;
	s.environment = ENV_DAY;
	s.backgroundBlurriness = 0.5;
	s.fog = new THREE.Fog('#d8c8b0', CAMDIST + 14, CAMDIST + 130);
	const hemi = new THREE.HemisphereLight('#ffeedd', '#4a3a2a', 0.35),
		sun = new THREE.DirectionalLight('#ffd8a8', 3);
	s.add(hemi, sun);
	shadowize(sun, 24, 4096);
	sun.shadow.bias = -0.0004;
	const gm = std({ ...ptex('cobblestone_floor_08', [40, 40]), color: '#b8a890' }),
		dirt = std({ ...ptex('dry_mud_field_001', [60, 60]), color: '#b89a78' });
	const street = M(new THREE.PlaneGeometry(40, 120), gm, null, s, { r: [-Math.PI / 2, 0, 0], cast: false });
	ground(street);
	M(new THREE.PlaneGeometry(200, 200), dirt, [0, -0.02, 0], s, { r: [-Math.PI / 2, 0, 0], cast: false });
	// a street of crates, barrels and a few stalls so the air has something to sit in front of
	for (let i = 0; i < 12; i++) {
		const z = -30 + i * 5;
		ph(s, i % 2 ? 'wooden_barrels_01' : 'wooden_crate_02', [i % 2 ? -5 : 5.5, 0, z], i, 1);
		ph(s, 'wooden_crate_01', [i % 2 ? 5 : -5.5, 0, z + 2], i * 0.7, 0.9);
	}
	// weather on the street (camera looks down it from z = 8)
	const W = {
		dust: weather(s, 'dust', { at: [0, 2], wind: [4, 0.5] }),
		rain: weather(s, 'rain', { at: [0, 2], wind: [0.8, 0] }),
		snow: weather(s, 'snow', { at: [0, 2], wind: [0.6, 0] }),
		mist: weather(s, 'mist', { at: [0, -2], r: 18, wind: [0.3, 0] })
	};
	Object.values(W).forEach(w => anim.push(t => w.update(t)));
	const walker = pose(s, 'woman', 'Walk', [0, 0, 0], 0);
	walkPath(
		walker,
		[
			[-0.6, 0, -4],
			[0, 0, 1],
			[0.4, 0, 6]
		],
		{ v: 1.1 }
	);
	// crowds: a market (talkers, walkers crossing) and a protest facing a speaker on a crate
	const market = crowd(s, 40, { area: [-7, 22, 7, 32], walk: 0.25, dir: [1, 0], seed: 3 });
	const speaker = pose(s, 'businessman', 'Idle_Rail_Call', [0, 0.5, 54], [0, 46]);
	ph(s, 'wooden_crate_02', [0, 0, 54], 0, 1.1);
	const protest = crowd(s, 34, { area: [-6, 44, 6, 51.5], look: [0, 54], mood: 'protest', keep: [[0, 54, 1.6]], gap: 0.72, seed: 9 });
	const L = {
		// sun, hemi, fog/haze, ground
		dust: () => {
			sun.color.set('#ffc890');
			sun.intensity = 2.2;
			hemi.intensity = 0.5;
			haze(s, '#d4b48c', 8, 60);
			ground(street, {});
		},
		rain: () => {
			sun.color.set('#b8c4d4');
			sun.intensity = 0.5;
			hemi.intensity = 0.9;
			haze(s, '#7d8894', 6, 70);
			ground(street, { wet: 1 });
		},
		snow: () => {
			sun.color.set('#e8eef8');
			sun.intensity = 0.8;
			hemi.intensity = 1;
			haze(s, '#b4bcc8', 10, 90);
			ground(street, { snow: 0.9 });
		},
		mist: () => {
			sun.color.set('#ffe0c0');
			sun.intensity = 1.2;
			hemi.intensity = 0.8;
			haze(s, '#c8ccd0', 5, 45);
			ground(street, { wet: 0.4 });
		},
		day: () => {
			sun.color.set('#ffd8a8');
			sun.intensity = 3;
			hemi.intensity = 0.35;
			s.fog = new THREE.Fog('#d8c8b0', CAMDIST + 14, CAMDIST + 130);
			s.background = ENV_SKY;
			ground(street, {});
		}
	};
	let cur;
	anim.unshift((t, sh = {}) => {
		const b = sh.beat || 'market',
			m = L[b] ? b : 'day';
		if (cur !== m) {
			cur = m;
			L[m]();
			sun.position.set(...(m === 'dust' ? [-20, 9, -10] : [-14, 18, 6]));
		}
		for (const k in W) W[k].visible = k === b;
		walker.g.visible = !!W[b];
	});
	return {
		scene: s,
		anim,
		marks: {},
		beats: ['dust', 'rain', 'snow', 'mist', 'market', 'protest'],
		cams: {
			street: { t: [0, 1.2, 2], hh: 2.6, elev: 6, yaw: 0, lens: 35, dof: 0.2 },
			market: { t: [0, 1.1, 28], hh: 3.2, elev: 12, yaw: 0, lens: 35, dof: 0.2 },
			protest: { t: [0, 1.4, 51], hh: 3.2, elev: 10, yaw: 180, lens: 35, dof: 0.2 }
		},
		post: { exposure: 1, ao: 1.1, bloom: [0.3, 0.5, 0.9], grade: G({ contrast: 1.06, vignette: 0.4 }) }
	};
}
Object.assign(STORY_SETS, { air: setAir });
