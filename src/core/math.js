import { strict } from './strict.js';
// Rig + lens upgrades. Everything is a pure function of time,
// because Remotion renders frames out of order: no springs, no history, no mixer.update(delta) accumulation.

export const sat = x => Math.min(1, Math.max(0, x)),
	smooth = x => ((x = sat(x)), x * x * (3 - 2 * x));
export const EASE = strict('ease', { inout: smooth, in: x => x * x, out: x => 1 - (1 - x) * (1 - x), linear: x => x });
