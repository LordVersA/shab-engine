// Checks on people. sample() runs on the live pose (every 3rd frame), finish() on the recorded tracks.
import * as THREE from 'three';
import { v3 } from '../core/util.js';
import { depth, screen, seen, under } from './space.js';

const LIMBS = [
	['UpperArmL', 'LowerArmL', 'left arm'],
	['LowerArmL', 'WristL', 'left forearm'],
	['UpperArmR', 'LowerArmR', 'right arm'],
	['LowerArmR', 'WristR', 'right forearm'],
	['WristL', 'Middle3L', 'left hand'],
	['WristR', 'Middle3R', 'right hand'],
	['UpperLegL', 'LowerLegL', 'left thigh'],
	['LowerLegL', 'FootL', 'left shin'],
	['UpperLegR', 'LowerLegR', 'right thigh'],
	['LowerLegR', 'FootR', 'right shin'],
	['Hips', 'Chest', 'body'],
	['Neck', 'Head', 'head']
];
const at = b => b.getWorldPosition(v3(0, 0, 0));
const segD = (p, a, b) => {
	const ab = b.clone().sub(a),
		u = Math.max(0, Math.min(1, p.clone().sub(a).dot(ab) / ab.lengthSq()));
	return p.distanceTo(a.clone().addScaledVector(ab, u));
};
// skin vertices to test against the ground: all over the body, many on the soles
function skin(root) {
	const out = [];
	root.traverse(m => {
		if (!m.isSkinnedMesh || !m.visible) return;
		const by = {},
			{ skinIndex: I, skinWeight: w } = m.geometry.attributes;
		for (let i = 0; i < I.count; i++) {
			let k = 0;
			for (let c = 1; c < 4; c++) if (w.getComponent(i, c) > w.getComponent(i, k)) k = c;
			(by[I.getComponent(i, k)] ||= []).push(i);
		}
		for (const [b, list] of Object.entries(by)) {
			const foot = /Foot|Toe/i.test(m.skeleton.bones[b].name),
				step = Math.max(1, Math.floor(list.length / (foot ? 40 : 10)));
			for (let i = 0; i < list.length; i += step) out.push({ m, i: list[i], foot });
		}
	});
	return out;
}
const worldOf = ({ m, i }) => m.localToWorld(m.getVertexPosition(i, v3(0, 0, 0)));

export function peopleCheck(roots, kinds, N) {
	const A = roots.map((r, i) => ({
			r,
			kind: kinds[i] || 'someone',
			skin: null,
			limbs: LIMBS.map(([x, y, part]) => [r.getObjectByName(x), r.getObjectByName(y), part]).filter(([x, y]) => x && y),
			wrists: ['WristL', 'WristR', 'Hips'].map(n => r.getObjectByName(n)).filter(Boolean),
			air: [],
			sunk: [],
			hits: new Map(),
			rel: new Map(),
			support: []
		})),
		pairs = new Map();
	const hit = (map, key, f, d, xy, o) => {
		const h = map.get(key) || map.set(key, { n: 0, d: 0, f, xy, ...o }).get(key);
		h.n++;
		if (d > h.d) Object.assign(h, { d, f, xy });
	};
	return {
		A,
		// w: { f, cam, meshes (visible), moving: Set of meshes }
		sample({ f, cam, meshes, moving }) {
			const live = [];
			A.forEach((a, i) => {
				const h = a.r.getObjectByName('Hips');
				if (!h || !a.on) return;
				const c = at(h);
				a.c = c;
				const xy0 = screen(c, cam);
				a.pts = a.limbs.flatMap(([x, y, part]) => {
					const p = at(x),
						q = at(y);
					return [0.25, 0.5, 0.75].map(u => ({ p: p.clone().lerp(q, u), part }));
				});
				live.push(i);
				// supported by anything? the soles, the seat, the back... (every 6th frame)
				if (f % 6 === 0 && a.pts.some(({ p }) => screen(p, cam) && seen(p, cam, meshes))) {
					const near = meshes.filter(m => m.userData.qaBox.distanceToPoint(c) < 2.5);
					let gap = Infinity,
						low = null;
					for (const v of (a.skin ||= skin(a.r))) {
						const p = worldOf(v);
						if (v.foot && (!low || p.y < low.y)) low = p;
						if (gap > 0.03) {
							const g = under(p, near);
							if (g) {
								gap = Math.min(gap, p.y - g.point.y);
								if (p.y - g.point.y < 0.06) a.support.push([f, g.object]);
							}
						}
					}
					if (low && gap < Infinity) a.air.push({ f, gap, xy: screen(low, cam) || xy0 || { x: 0.5, y: 0.5 } });
					const g = low && under(low, near);
					if (g) a.sunk.push({ f, d: g.point.y - low.y, xy: screen(low, cam), on: g.object });
				}
				// limbs inside props
				for (const m of meshes) {
					const b = m.userData.qaBox;
					if (b.distanceToPoint(c) > 1.2 || b.max.y - b.min.y < 0.05) continue;
					if (moving.has(m)) {
						const r =
								a.rel.get(m) ||
								a.rel
									.set(
										m,
										a.wrists.map(() => [])
									)
									.get(m),
							o = b.getCenter(v3(0, 0, 0)); // not its origin: a door turns around that
						a.wrists.forEach((w, k) => r[k].push(at(w).distanceTo(o)));
					}
					for (const { p, part } of a.pts) {
						if (!b.containsPoint(p)) continue;
						const xy = screen(p, cam),
							d = xy ? depth(m, p) : 0;
						if (d && seen(p, cam, meshes, m)) hit(a.hits, `${part} ${m.id}`, f, d, xy, { part, m });
					}
				}
			});
			// people inside each other
			for (const i of live)
				for (const j of live) {
					const a = A[i],
						b = A[j];
					if (a.c.distanceTo(b.c) > 1.6) continue;
					const [h, c, hd] = ['Hips', 'Chest', 'Head'].map(n => at(b.r.getObjectByName(n))),
						ca = at(a.r.getObjectByName('Chest'));
					if (i < j && Math.hypot(ca.x - c.x, ca.z - c.z) < 0.22 && Math.abs(ca.y - c.y) < 0.5 && screen(ca, cam) && seen(ca, cam, meshes))
						hit(pairs, `${i} ${j}`, f, 1, screen(ca, cam), { what: `${a.kind} and ${b.kind}: two people inside each other` });
					if (i === j) {
						// a hand inside its own trunk (the trunk's core, so hands on the belly or crossed arms don't count)
						for (const { p, part } of a.pts) {
							if (!/forearm/.test(part)) continue;
							const d = 0.06 - segD(p, h, c),
								xy = d > 0 && screen(p, cam);
							if (xy && seen(p, cam, meshes)) hit(pairs, `${i} ${part} self`, f, d, xy, { what: `${a.kind}: ${part} inside the own body` });
						}
						continue;
					}
					for (const { p, part } of a.pts) {
						if (part === 'body' || part === 'head' || / hand$/.test(part)) continue; // hands touch others on purpose (hug, lay): contact.js checks them
						const d = Math.max(0.11 - segD(p, h, c), 0.07 - p.distanceTo(hd)),
							xy = d > 0 && screen(p, cam);
						if (xy && seen(p, cam, meshes))
							hit(pairs, `${i} ${part} ${j}`, f, d, xy, { what: `${a.kind}: ${part} inside another person (${b.kind})` });
					}
				}
		},
		// BP[a][k][f]: bone positions of [Hips, Chest, Head, WristL, WristR, FootL, FootR] or null; turn[a][f]: hips rotation; cams[f]
		finish({ BP, turn, cams, moving }) {
			const qa = [];
			A.forEach((a, i) => {
				const say = (f, what, xy) => xy && qa.push({ f, what: `${a.kind}: ${what}`, ...xy, who: i });
				// in the air: the whole time it is visible, or for a second
				let run = [];
				for (const s of [...a.air, null]) {
					if (s && s.gap > 0.04) run.push(s);
					else {
						if (run.length && (run.length >= 6 || run.length === a.air.length)) {
							const l = run.reduce((x, y) => (x.gap < y.gap ? x : y));
							say(l.f, `nothing under the body: ${Math.round(l.gap * 100)} cm above the ground`, l.xy);
							break;
						}
						run = [];
					}
				}
				const deep = a.sunk.filter(s => s.d > 0.055).sort((x, y) => y.d - x.d);
				if (deep.length > 1) {
					const { f, d, xy, on } = deep.find(s => s.xy) || deep[0],
						z = on.userData.qaBox.getSize(v3(0, 0, 0));
					say(f, `feet ${Math.round(d * 100)} cm ${Math.max(z.x, z.z) < 2.5 ? `into ${on.userData.qaName}` : 'under the ground'}`, xy);
				}
				// a limb in a prop for at least two samples; not what the person carries or rides (it keeps its distance to a hand or the hips)
				for (const { n, d, f, xy, part, m } of a.hits.values()) {
					if (n < 2 || d < 0.025) continue;
					if (moving.has(m) && (a.rel.get(m) || []).some(r => r.length > 2 && Math.max(...r) - Math.min(...r) < 0.04)) continue;
					say(f, `${part} inside ${m.userData.qaName} (${Math.max(1, Math.round(d * 100))} cm deep)`, xy);
				}
				// one-frame jumps: far faster than the frame before AND the frame after (a hit or a kick keeps moving afterwards)
				const P = BP[i],
					jump = (d, f, min) => d[f] > min && d[f - 1] !== null && d[f + 1] !== null && d[f - 1] < d[f] / 3 && d[f + 1] < d[f] / 3;
				const vis = f => P[0][f] && screen(P[0][f], cams[f]);
				const T = turn[i].map((q, f) => (f && q && turn[i][f - 1] ? q.angleTo(turn[i][f - 1]) : null)),
					tf = T.findIndex((_, f) => f > 1 && jump(T, f, 0.44) && vis(f));
				let jf = -1;
				for (const [k, min, name] of [
					[0, 0.06, 'hips'],
					[1, 0.06, 'chest'],
					[2, 0.06, 'head'],
					[3, 0.15, 'left hand'],
					[4, 0.15, 'right hand'],
					[5, 0.12, 'left foot'],
					[6, 0.12, 'right foot']
				]) {
					const D = P[k].map((p, f) => (f && p && P[k][f - 1] ? p.distanceTo(P[k][f - 1]) : null));
					jf = D.findIndex((_, f) => f > 1 && jump(D, f, min) && screen(P[k][f], cams[f]));
					if (jf > 0) {
						say(jf, `${name} jumps ${Math.round(D[jf] * 100)} cm in one frame`, screen(P[k][jf], cams[jf]));
						break;
					}
				}
				if (tf > 0) say(tf, `turns ${Math.round(T[tf] * 57.3)} degrees in one frame`, vis(tf));
				// sliding: upright, a foot down and still in height, but moving over the ground faster than .4 m/s for 12 frames or more
				const carried = a.support.some(([, m]) => moving.has(m));
				for (const k of carried ? [] : [5, 6]) {
					const F = P[k],
						lo = Math.min(...F.filter(Boolean).map(p => p.y));
					let n = 0,
						len = 0;
					for (let f = 1; f < N; f++) {
						const p = F[f],
							q = F[f - 1],
							h = P[0][f],
							d = p && q ? Math.hypot(p.x - q.x, p.z - q.z) : 0;
						if (
							p &&
							q &&
							h.y - p.y > 0.5 &&
							p.y < lo + 0.02 &&
							Math.abs(p.y - q.y) < 0.004 &&
							d > 0.4 / 30 &&
							d < 0.2 &&
							screen(p, cams[f])
						) {
							n++;
							len += d;
							if (n >= 12) {
								say(
									f,
									`${k === 5 ? 'left' : 'right'} foot slides over the ground (${Math.round(len * 100)} cm in ${n} frames)`,
									screen(p, cams[f])
								);
								break;
							}
						} else n = len = 0;
					}
					if (n >= 12) break;
				}
			});
			for (const { n, f, xy, what, d } of pairs.values()) if (n >= 2 && d > 0.02) qa.push({ f, what, ...xy });
			return qa;
		}
	};
}
