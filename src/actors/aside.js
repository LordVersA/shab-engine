import { unmod } from './ik.js';

// solving poses the actor at other moments: this frame's corrections (fingers, feet, gaze, physics) come off first and go back on after
export function aside(a, f) {
	const m = a.mixer,
		keep = [],
		mods = m.mods || [];
	a.g.traverse(o => (o.isBone || o === a.g || o === a.o) && keep.push([o, o.position.clone(), o.quaternion.clone()]));
	if (m.mods) unmod(m);
	const pre = m.pre;
	try {
		return f();
	} finally {
		for (const [o, p, q] of keep) {
			o.position.copy(p);
			o.quaternion.copy(q);
		}
		m.pre = pre;
		m.mods = mods;
		m.modSet = new Set(mods.map(x => x[0]));
		a.g.updateMatrixWorld(true);
	}
}
