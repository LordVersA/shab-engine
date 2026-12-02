// What carry() promises, measured on the drawn skin: while it is held, the object is touched, and the hand does not move on it.
import { nearest, propTris } from '../../modules/body/src/index.js';
import { v3 } from '../core/util.js';
import { screen, shown } from './space.js';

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
	const all = mix.flatMap(m =>
		(m.carries || []).flatMap(C => C.sides.map(s => ({ C, s, root: m.getRoot(), kind: m.kind, slip: 0, gap: null })))
	);
	return {
		sample({ f, lt, cam }) {
			const surfaces = new Map();
			for (const c of all) {
				const { K, obj } = c.C;
				if (!shown(c.root) || !shown(obj) || lt < Math.max(K.grab, 0) || lt > K.drop) continue;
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
				if (slip > SLIP) out.push(say(`slides ${Math.round(slip * 1000)} mm on what it carries`, slipAt));
				return out;
			}),
		all
	};
}
