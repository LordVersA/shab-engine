// Constants and Rapier <-> three conversions.
import * as THREE from 'three';
import { v3 } from '../core/util.js';

export const GROUND_BIT = 0x8000,
	GROUND_G = (GROUND_BIT << 16) | 0xffff,
	PHZ = 240,
	PREC = 2,
	PDT = 1 / PHZ,
	PW2 = (2 * Math.PI * 3.5) ** 2; // step rate, record every PREC steps, muscle stiffness at strength 1 (3.5 Hz)
export const PQ = q => new THREE.Quaternion(q.x, q.y, q.z, q.w),
	PV = v => v3(v.x, v.y, v.z),
	RV = v => ({ x: v.x, y: v.y, z: v.z }),
	RQ = q => ({ x: q.x, y: q.y, z: q.z, w: q.w });
