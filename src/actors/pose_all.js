import { drive } from './drive.js';

// the whole set at time t: set animation, every actor (clip + fingers + feet + gaze), then physics (props + ragdolls, src/phys.js), then the moves between actors (reach),
// then objects passed between hands (give; frame(T) re-poses the set at shot time T to take grip offsets)
export function poseAll(set, t, sh, noGive, noLays) {
	const u = set.scene.userData,
		lt = sh.lt || 0,
		at = T => ({ ...sh, lt: T, lp: lt ? (sh.lp * T) / lt : 0 });
	set.anim.forEach(f => f(t, sh));
	(u.mix || []).forEach(m => drive(m, t, sh));
	(u.phys || []).forEach(f => f(t, sh));
	(u.reach || []).forEach(f => f(t, sh));
	if (!noLays) u.lays?.(t, lt, T => poseAll(set, t - lt + T, at(T), true, true)); // hands laid on things and people (lay.js), now that everybody is where they are
	if (u.give && !noGive) {
		const frame = T => poseAll(set, t - lt + T, at(T), true);
		u.give.forEach(f => f(t, sh, frame));
	}
}
