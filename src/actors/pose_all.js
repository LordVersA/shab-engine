import { drive } from './drive.js';

// the whole set at time t: set animation, every actor (clip + fingers + feet + gaze), then physics (props + ragdolls, src/phys.js), then the moves between actors (reach),
// then objects passed between hands (give; frame(T) re-poses the set at shot time T to take grip offsets)
export function poseAll(set, t, sh, noGive) {
	const u = set.scene.userData;
	set.anim.forEach(f => f(t, sh));
	(u.mix || []).forEach(m => drive(m, t, sh));
	(u.phys || []).forEach(f => f(t, sh));
	(u.reach || []).forEach(f => f(t, sh));
	if (u.give && !noGive) {
		const lt = sh.lt || 0,
			frame = T => poseAll(set, t - lt + T, { ...sh, lt: T, lp: lt ? (sh.lp * T) / lt : 0 }, true);
		u.give.forEach(f => f(t, sh, frame));
	}
}
