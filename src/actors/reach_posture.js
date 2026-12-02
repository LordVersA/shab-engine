// The head leads, then the trunk turns and bends from the waist. Feet keep the underlying clip's pose.
import * as THREE from 'three';
import { sat, smooth } from '../core/math.js';
import { bone } from '../core/strict.js';
import { D } from '../core/units.js';
import { v3 } from '../core/util.js';
import { setWorldQ, touch, wp, wq } from './ik.js';

export function reachPosture(a, side) {
	const waist = bone(a, 'Abdomen'),
		chest = bone(a, 'Chest'),
		neck = bone(a, 'Neck'),
		head = bone(a, 'Head'),
		arm = bone(a, 'UpperArm' + side),
		elbow = bone(a, 'LowerArm' + side),
		wrist = bone(a, 'Wrist' + side);
	const rotate = (b, q) => {
		touch(a.mixer, b);
		setWorldQ(b, q.multiply(wq(b)));
	};
	return (target, phase, weight) => {
		if (phase <= 0 || weight <= 0) return;
		const trunk = smooth((phase - 0.2) / 0.7) * weight;
		if (trunk > 0) {
			const facing = wq(a.mixer.frames ? a.o : a.g);
			const up = v3(0, 1, 0).applyQuaternion(facing);
			const direction = target.clone().sub(wp(chest)).applyQuaternion(facing.clone().invert());
			const yaw = THREE.MathUtils.clamp(Math.atan2(direction.x, direction.z), -1, 1) * 25 * D;
			rotate(chest, new THREE.Quaternion().setFromAxisAngle(up, yaw * trunk));
			const p = wp(arm),
				length = p.distanceTo(wp(elbow)) + wp(elbow).distanceTo(wp(wrist));
			const stretch = sat((p.distanceTo(target) / length - 0.82) / 0.45);
			const axis = up.cross(target.clone().sub(wp(waist))).normalize();
			if (stretch && axis.lengthSq()) rotate(waist, new THREE.Quaternion().setFromAxisAngle(axis, 26 * D * stretch * trunk));
		}
		const direction = target.clone().sub(wp(head));
		if (direction.lengthSq() < 1e-10) return;
		const forward = v3(0, 0, 1).applyQuaternion(wq(head));
		const aim = new THREE.Quaternion().setFromUnitVectors(forward, direction.normalize());
		const turn = new THREE.Quaternion().rotateTowards(aim, 60 * D);
		rotate(neck, new THREE.Quaternion().slerp(turn, smooth(phase / 0.42) * weight));
	};
}
