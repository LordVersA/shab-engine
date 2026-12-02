import { gazeTarget } from './gaze.js';
import { driveBody, finishGaze } from './drive.js';
import { props } from './handle.js';

// the whole set at time t: set animation, every actor (clip + fingers + feet + gaze), then physics (props + ragdolls, src/phys.js), then the moves between actors (reach),
// then objects passed between hands (give; frame(T) re-poses the set at shot time T to take grip offsets)
export function poseAll(set, t, sh, noGive, noLays) {
	const u = set.scene.userData,
		lt = sh.lt || 0,
		at = T => ({ ...sh, lt: T, lp: sh.fps && sh.dur ? (T * sh.fps) / sh.dur : lt ? (sh.lp * T) / lt : 0 });
	const mix = u.mix || [],
		phys = u.phys || [];
	const actorsAt = (T, watched) => {
		const now = T === lt ? t : t - lt + T,
			shot = T === lt ? sh : at(T);
		set.anim.forEach(f => f(now, shot));
		// For a puppet looking at a bone, only those two rigs contribute to this physics sample.
		const target = watched?.gaze.target;
		let rigs = mix;
		if (target?.isBone) {
			const parents = new Set();
			for (let o = target; o; o = o.parent) parents.add(o);
			rigs = mix.filter(m => m === watched || parents.has(m.getRoot()));
		}
		for (const m of rigs) driveBody(m, now, shot);
		// Snapshot both ends of a mutual look before either head turns.
		const watchers = watched ? [watched] : mix.filter(m => m.gaze?.head);
		const targets = watchers.map(m => gazeTarget(m, now, shot));
		watchers.forEach((m, i) => finishGaze(m, now, shot, targets[i]));
	};
	// A physics bake can sample other times. Replay earlier worlds before applying this world’s recorded offsets.
	const applyPhysics = stop => {
		actorsAt(lt);
		for (const apply of phys) {
			if (apply === stop) break;
			apply(t, sh, actorsAt, () => applyPhysics(apply));
		}
	};
	applyPhysics();
	(u.reach || []).forEach(f => f(t, sh));
	if (!noLays) u.lays?.(t, lt, T => poseAll(set, t - lt + T, at(T), true, true)); // hands laid on things and people (lay.js), now that everybody is where they are
	for (const m of u.mix || []) if (m.sits && m.props) props(m, t, lt);
	if (u.give && !noGive) {
		const frame = T => poseAll(set, t - lt + T, at(T), true);
		u.give.forEach(f => f(t, sh, frame));
	}
}
