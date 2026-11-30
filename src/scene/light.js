import * as THREE from 'three';
import { ptex } from '../assets/library.js';
import { ENV_NIGHT } from '../core/state.js';
import { CAMDIST } from '../core/units.js';
import { std } from './materials.js';
import { M, shadowize } from './mesh.js';

export const NIGHT = (s, bg, seed) => {
	s.background = new THREE.Color(bg);
	s.fog = new THREE.Fog(bg, CAMDIST + 4, CAMDIST + 60);
	s.environment = ENV_NIGHT;
	s.add(new THREE.HemisphereLight('#4a5ca0', '#120c08', 0.6));
	const moon = new THREE.DirectionalLight('#a8c0ff', 2.2);
	moon.position.set(-22, 30, -4);
	shadowize(moon, 26, 4096);
	s.add(moon);
	M(new THREE.PlaneGeometry(200, 200), std({ ...ptex('dry_mud_field_001', [60, 60]), color: '#b89878' }), null, s, {
		r: [-Math.PI / 2, 0, 0],
		cast: false
	});
};
// warm/cool back light that cuts characters out of the background (no shadows)
export const rim = (s, pos, col, k) => {
	const l = new THREE.DirectionalLight(col, k);
	l.position.set(...pos);
	s.add(l);
	return l;
};
