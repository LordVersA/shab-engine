// What carry() promises, measured on the drawn skin: while it is held, the object is touched, and the hand does not move on it.
import { nearest, propTris } from '../../modules/body/src/index.js';
import { v3 } from '../core/util.js';
import { holdW } from '../actors/hands.js';
import { nameOf, screen, shown } from './space.js';

const HAND = /^(Wrist|Index|Middle|Ring|Pinky|Thumb)/;
export const SLIP = 0.005,
	GAP = 0.008; // metres
// up to 60 skin vertices of one hand
function handSkin(root, s) {
	const out = [];
	root.traverse(m => {
		if (!m.isSkinnedMesh || !m.visible) return;
		const { skinIndex: I, skinWeight: w } = m.geometry.attributes;
		for (let i = 0; i < I.count; i++) {
			let k = 0;
			for (let c = 1; c < 4; c++) if (w.getComponent(i, c) > w.getComponent(i, k)) k = c;
			const n = m.skeleton.bones[I.getComponent(i, k)].name;
			if (HAND.test(n) && n.endsWith(s)) out.push({ m, i });
		}
	});
	const step = Math.max(1, Math.floor(out.length / 60));
	return out.filter((_, i) => i % step === 0);
}
const skinAt = ({ m, i }) => m.localToWorld(m.getVertexPosition(i, v3(0, 0, 0)));
export function gripCheck(mix) {
	const entry = (m, C, s, held) => ({ C, s, held, root: m.getRoot(), kind: m.kind, slip: 0, gap: null }),
		all = mix.flatMap(m => [
			...(m.carries || []).flatMap(C => C.sides.map(s => entry(m, C, s, lt => lt >= Math.max(C.K.grab, 0) && lt <= C.K.drop))),
			// the old way (handle): the object rides on the wrist wherever it is; measured the same, so a bottle behind the hand is caught
			...(m.props || []).flatMap(H => {
				const C = { obj: H.obj, name: `${nameOf(H.obj)}, held with handle(): use carry`, old: true };
				return ['R', 'L']
					.filter(s => H.seq.some(([, h]) => h === s || h === 'both'))
					.map(s => entry(m, C, s, lt => holdW(H.seq, lt, s) > 0.99));
			})
		]);
	return {
		sample({ f, lt, cam }) {
			const surfaces = new Map();
			for (const c of all) {
				const { obj } = c.C;
				if (!shown(c.root) || !shown(obj) || !c.held(lt)) continue;
				const P = (c.skin ||= handSkin(c.root, c.s)).map(skinAt),
					xy = P.length && screen(P[0], cam);
				if (!xy) continue;
				if (!surfaces.has(obj)) surfaces.set(obj, propTris(obj));
				const gap = nearest(P, surfaces.get(obj)),
					scale = obj.getWorldScale(v3(0, 0, 0)),
					L = P.map(p => obj.worldToLocal(p).multiply(scale));
				if (c.gap === null || gap > c.gap) Object.assign(c, { gap, gapAt: { f, ...xy } });
				c.first ||= L;
				const d = Math.max(...L.map((p, i) => p.distanceTo(c.first[i])));
				if (d > c.slip) Object.assign(c, { slip: d, slipAt: { f, ...xy } });
			}
		},
		finish: () =>
			all.flatMap(({ C, s, kind, slip, gap, gapAt, slipAt }) => {
				const say = (what, at) => ({ ...at, what: `${kind}: ${s === 'L' ? 'left' : 'right'} hand ${what} (${C.name})` }),
					out = [];
				if (gap > GAP) out.push(say(`does not touch what it carries: ${Math.round(gap * 1000)} mm away`, gapAt));
				if (slip > SLIP && !C.old) out.push(say(`slides ${Math.round(slip * 1000)} mm on what it carries`, slipAt));
				return out;
			}),
		all
	};
}
