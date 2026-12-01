// What sit(), lay(), leanOn(), hug() and clasp() promise, measured on the drawn skin and the drawn mesh: it touches, it does not sink in, it does not slide.
import { depth, nearest, propTris, Relief, Skin } from '../../modules/body/src/index.js';
import { phase } from '../actors/sit.js';
import { SEAT } from '../actors/sit_path.js';
import { v3 } from '../core/util.js';
import { screen, shown } from './space.js';

const LIMIT = { gap: 0.01, deep: 0.02, slip: 0.012, foot: 0.015 }, // metres
	at = b => b.getWorldPosition(v3(0, 0, 0)),
	thin = (P, n) => P.filter((_, i) => i % Math.max(1, Math.floor(P.length / n)) === 0);
export function contactCheck(mix) {
	const skins = new Map(),
		skin = m => skins.get(m) || skins.set(m, new Skin(m.getRoot())).get(m),
		all = [],
		add = (m, what, read) => all.push({ m, what, read, gap: -1, deep: -1, slip: -1, foot: -1 });
	for (const m of mix) {
		const root = m.getRoot(),
			B = n => root.getObjectByName(n);
		for (const S of m.sits || [])
			add(m, 'the seat', (lt, c) => {
				const [dir] = phase(S, lt);
				if (!dir) return (c.foot0 = null);
				const P = skin(m).points(SEAT),
					tris = propTris(S.seat),
					low = new Relief(tris, v3(0, 1, 0)).low(P, S.P.seat.y + 0.1),
					still = 'LR'[S.P.still];
				const ft = at(B('Foot' + still));
				c.foot0 ||= ft;
				return {
					p: at(B('Hips')),
					gap: dir === 'sit' ? (low < 0 ? 0 : nearest(P, tris)) : 0,
					deep: -low - (S.K.soft || 0),
					foot: Math.hypot(ft.x - c.foot0.x, ft.z - c.foot0.z)
				};
			});
		for (const L of m.laid || [])
			add(
				m,
				`${L.side === 'L' ? 'left' : 'right'} hand on ${L.name || (typeof L.K.spot === 'string' ? L.K.spot : 'the thing')}`,
				(lt, c) => {
					if (!(L.w > 0.999)) return (c.first = null);
					const H = skin(m).points(new RegExp(`^(Wrist|Index.|Middle.|Ring.|Pinky.)${L.side}$`)),
						other = L.on.mixer && skin(L.on.mixer),
						tris = L.name ? other.tris(/^(Wrist|Index|Middle|Ring|Pinky)/) : other ? L.now.tris : propTris(L.on),
						W = B('Wrist' + L.side),
						w = at(W),
						palm = skin(m).points(new RegExp(`^(Wrist|Middle1|Ring1)${L.side}$`)),
						o = {
							p: w,
							gap: nearest(thin(H, 120), tris),
							deep: L.name ? depth(H, tris) : -new Relief(tris, L.now.n).low(palm, w.dot(L.now.n) + 0.05)
						};
					if (L.K.elbow)
						o.gap = Math.max(o.gap, nearest(thin(skin(m).points(new RegExp(`^(LowerArm|UpperArm)${L.side}$`)), 200), tris) - 0.01);
					if (!other) {
						const l = L.on.worldToLocal(w.clone()).multiply(L.on.getWorldScale(v3(0, 0, 0)));
						c.first ||= l;
						o.slip = l.distanceTo(c.first);
					}
					return o;
				}
			);
		for (const T of m.touches || [])
			add(m, T.what, () => {
				if (!(T.w > 0.999)) return null;
				const g = T.gap();
				return { p: at(B('Chest')), gap: g > 0 && T.near ? T.near() : Math.max(0, g), deep: Math.max(-g, -(T.heads?.() ?? 0)) };
			});
	}
	return {
		sample({ f, lt, cam }) {
			for (const c of all) {
				if (!shown(c.m.getRoot())) continue;
				const r = c.read(lt, c),
					xy = r && screen(r.p, cam);
				if (!xy) continue;
				c.seen = true;
				for (const k of Object.keys(LIMIT)) if (r[k] > c[k]) Object.assign(c, { [k]: r[k], ['at_' + k]: { f, ...xy } });
			}
		},
		finish() {
			const say = { gap: 'does not touch', deep: 'is inside', slip: 'slides on', foot: 'feet slide at' };
			return all.flatMap(c =>
				Object.keys(LIMIT)
					.filter(k => c[k] > LIMIT[k])
					.map(k => ({ what: `${c.m.kind}: ${say[k]} (${c.what}): ${Math.round(c[k] * 1000)} mm`, ...c['at_' + k] }))
			);
		},
		report: () =>
			all
				.filter(c => c.seen)
				.map(c => `${c.m.kind} ${c.what}: ` + Object.keys(LIMIT).filter(k => c[k] > -1).map(k => `${k} ${(c[k] * 1000).toFixed(1)}`).join(' ')) // prettier-ignore
	};
}
