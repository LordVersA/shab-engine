// What carry() promises, measured on the drawn skin: while it is held, the object is touched, and the hand does not move on it.
import * as THREE from 'three';
import { v3 } from '../core/util.js';
import { screen } from './space.js';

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
function nearest(obj, P) {
	const T = new THREE.Triangle(),
		c = v3(0, 0, 0);
	let best = Infinity;
	obj.traverse(m => {
		if (!m.isMesh || !m.visible) return;
		const g = m.geometry.attributes.position,
			ix = m.geometry.index,
			W = Array.from({ length: g.count }, (_, i) => v3(0, 0, 0).fromBufferAttribute(g, i).applyMatrix4(m.matrixWorld));
		for (let i = 0; i < (ix ? ix.count : g.count); i += 3) {
			T.set(...[0, 1, 2].map(e => W[ix ? ix.getX(i + e) : i + e]));
			for (const p of P) best = Math.min(best, T.closestPointToPoint(p, c).distanceTo(p));
		}
	});
	return best;
}
export function gripCheck(mix) {
	const all = mix.flatMap(m =>
		(m.carries || []).flatMap(C => C.sides.map(s => ({ C, s, root: m.getRoot(), kind: m.kind, slip: 0, gap: null })))
	);
	return {
		sample({ f, lt, cam }) {
			for (const c of all) {
				const { K, obj } = c.C;
				if (!c.C.a.g.visible || lt < Math.max(K.grab, 0) || lt > K.drop) continue;
				const P = (c.skin ||= handSkin(c.root, c.s)).map(skinAt),
					xy = screen(P[0], cam),
					L = P.map(p => obj.worldToLocal(p.clone()).multiply(obj.getWorldScale(v3(0, 0, 0))));
				if (!xy) continue;
				if (!c.first) {
					c.first = L;
					c.gap = nearest(obj, P);
					Object.assign(c, { f, xy });
				}
				const d = Math.max(...L.map((p, i) => p.distanceTo(c.first[i])));
				if (d > c.slip) Object.assign(c, { slip: d, f, xy });
			}
		},
		finish: () =>
			all.flatMap(({ C, s, kind, slip, gap, f, xy }) => {
				const say = what => ({ f, what: `${kind}: ${s === 'L' ? 'left' : 'right'} hand ${what} (${C.name})`, ...xy }),
					out = [];
				if (gap > GAP) out.push(say(`does not touch what it carries: ${Math.round(gap * 1000)} mm away`));
				if (slip > SLIP) out.push(say(`slides ${Math.round(slip * 1000)} mm on what it carries`));
				return out;
			}),
		all
	};
}
