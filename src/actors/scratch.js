// Reused temporaries (no allocation per bone). Valid only until the next call that uses them.
import * as THREE from 'three';

export const _q = new THREE.Quaternion(),
	_q2 = new THREE.Quaternion(),
	_v = new THREE.Vector3(),
	_f = new THREE.Vector3(),
	I = new THREE.Quaternion();
