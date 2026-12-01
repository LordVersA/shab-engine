// Checks every shot of a video against its sets before the first frame, and reports all problems at once.
import { EASE } from '../core/math.js';
import { unknown } from '../core/strict.js';
import { LOOKS } from '../render/looks.js';

export function validate(tl, SETS, SHOTS, SFX, OVERLAYS) {
	const bad = [];
	tl.forEach((sh, i) => {
		const set = SETS[sh.set],
			say = m => bad.push(`shot ${i} (${sh.set}${sh.beat ? '/' + sh.beat : ''}): ${m}`);
		const known = (what, name, names) => {
			if (!names.includes(name)) say(unknown(what, name, names));
		};
		known('camera', sh.cam, Object.keys(set.cams));
		if (sh.beat !== undefined)
			set.beats
				? known('beat', sh.beat, set.beats)
				: say(`the set doesn't list its beats; add beats: ['${sh.beat}', ...] to what it returns`);
		for (const P of set.scene.userData.physP || []) for (const b of P.beats || []) if (set.beats) known('beat', b, set.beats);
		const marks = Object.keys(set.marks || {});
		for (const [k, q] of [
			['follow', sh.follow],
			['rack.to', sh.rack?.to],
			['focus', set.cams[sh.cam]?.focus],
			['focus', sh.camOverride?.focus]
		])
			if (typeof q === 'string') known(`mark (${k})`, q, marks);
		if (sh.ease) known('ease', sh.ease, Object.keys(EASE));
		for (const l of [sh.look, set.post?.look]) if (l) known('look', l, Object.keys(LOOKS));
		if (set.ground) known('ground sound', set.ground, Object.keys(SFX));
		for (const [, name] of sh.sfx || []) if (!name.includes('/')) known('sound effect', name, Object.keys(SFX));
		if (sh.overlay) known('overlay', sh.overlay, Object.keys(OVERLAYS));
		if (!set.post && !SHOTS.some(s => s.set === sh.set)) say('the set has no post (grade)');
		if (!(sh.dur > 0)) say(`length is ${sh.dur} frames`);
	});
	if (bad.length) throw new Error(`${bad.length} problem(s) in the shot list:\n` + [...new Set(bad)].join('\n'));
}
