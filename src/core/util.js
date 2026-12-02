import * as THREE from 'three';

// Canvas, colour, geometry and particle helpers.

export const W = 1080,
	H = 1920;
// ================= utilities =================
export const rng = s => () => (s = (s * 16807) % 2147483647) / 2147483647;
export const pick = (a, R) => a[Math.floor(R() * a.length)];
export const v2 = ([x, y]) => new THREE.Vector2(x, y);
export const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
export const shown = o => {
	for (let p = o; p; p = p.parent) if (!p.visible) return false;
	return true;
};
