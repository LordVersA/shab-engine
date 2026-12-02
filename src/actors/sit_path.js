// How one person gets into one seat, sits there and gets up again: solved once on the real skin and the real mesh. sit.js plays it.
import * as THREE from 'three';
import { findSeat, level, Skin } from '../../modules/body/src/index.js';
import { v3 } from '../core/util.js';
import { ik2, setWorldQ, touch, unmod, wp, wq } from './ik.js';

const UP = v3(0, 1, 0),
	N = 30; // steps of a way in or out
export const SEAT = /^(Hips|Body|UpperLeg[LR])$/,
	SHIN = /^(LowerLeg[LR])$/,
	BACK = /^(Abdomen|Torso|Chest)$/,
	PELVIS = /^(Hips|Abdomen)$/;
export const ease = x => ((x = Math.min(1, Math.max(0, x))), x * x * x * (x * (6 * x - 15) + 10));
// a clip written straight into the bones (the mixer knows nothing of it): w = how much of it
export class Clip {
	constructor(o, clip) {
		this.dur = clip.duration;
		this.tracks = clip.tracks
			.map(t => {
				const [bone, prop] = t.name.split('.');
				return { b: o.getObjectByName(bone), prop, at: t.createInterpolant() };
			})
			.filter(t => t.b && (t.prop === 'quaternion' || t.prop === 'position'));
	}
	put(m, t, w = 1) {
		for (const { b, prop, at } of this.tracks) {
			touch(m, b);
			const v = at.evaluate(t);
			if (prop === 'quaternion') b.quaternion.slerp(_q.fromArray(v), w);
			else b.position.lerp(_v.fromArray(v), w);
		}
	}
}
const _q = new THREE.Quaternion(),
	_v = v3(0, 0, 0);
export class SitPath {
	// spot: a point over the seat, face: yaw, floor: y; K: sit's options; clips: { idle, in, sit, out } THREE clips
	constructor(a, tris, clips, { spot, near, face, floor, K }) {
		Object.assign(this, { a, o: a.o, K, floor, m: { mods: [], modSet: new Set() } });
		this.clips = Object.fromEntries(Object.entries(clips).map(([k, c]) => [k, new Clip(a.o, c)]));
		this.skin = new Skin(a.o);
		this.fwd = v3(Math.sin(face), 0, Math.cos(face));
		this.side = v3().crossVectors(UP, this.fwd);
		this.seat = findSeat(tris, { floor, fwd: this.fwd, c: spot, near });
		if (!this.seat)
			throw new Error(`sit: no seat under [${spot.toArray().map(x => x.toFixed(2))}] (nothing 15 - 85 cm above the floor there)`);
		this.spot = spot;
		this.press = K.soft || 0.002; // slight contact on rigid seats, authored compression on cushions
		this.place(spot, face);
		this.settle();
		this.lean();
	}
	B(n) {
		return this.o.getObjectByName(n);
	}
	f(p) {
		return p.dot(this.fwd) - this.spot.dot(this.fwd); // how far in front of the spot
	}
	place(p, yaw) {
		const { g } = this.a;
		g.position.copy(g.parent.worldToLocal(v3(p.x, this.floor, p.z)));
		setWorldQ(g, new THREE.Quaternion().setFromAxisAngle(UP, yaw));
		g.updateMatrixWorld(true);
		this.clips.idle.put(this.m, 0);
		g.updateMatrixWorld(true);
		this.feet = ['L', 'R'].map(s => ({ s, p: wp(this.B('Foot' + s)), q: wq(this.B('Foot' + s)) }));
		// the foot that stands further back stays; the other one steps back beside it
		this.still = this.f(this.feet[0].p) < this.f(this.feet[1].p) ? 0 : 1;
	}
	pose(clip, u) {
		unmod(this.m);
		this.clips[clip].put(this.m, u * this.clips[clip].dur);
		this.a.g.updateMatrixWorld(true);
	}
	// the corrections: the body moved by d and turned by `pitch` about the hips, the spine by `spine`, the feet at their goals
	apply(m, { d, pitch, spine, feet }) {
		const B = this.B('Body'),
			tips = feet.map(({ s }) => this.B('LowerLeg' + s).worldToLocal(wp(this.B('Foot' + s)))),
			turn = (b, x) => x && setWorldQ(b, new THREE.Quaternion().setFromAxisAngle(this.side, x).multiply(wq(b)));
		[B, this.B('Abdomen')].forEach(b => touch(m, b));
		B.position.copy(B.parent.worldToLocal(wp(B).add(d)));
		B.updateMatrixWorld(true);
		turn(B, pitch);
		turn(this.B('Abdomen'), spine);
		// the eyes stay up
		['Neck', 'Head'].forEach((n, i) => (touch(m, this.B(n)), turn(this.B(n), -pitch * [0.5, 0.35][i])));
		feet.forEach(({ s, p, q }, i) => {
			const F = this.B('Foot' + s);
			ik2(m, this.B('UpperLeg' + s), this.B('LowerLeg' + s), F, p, this.fwd, false, tips[i]);
			setWorldQ(F, q);
		});
		this.a.g.updateMatrixWorld(true);
	}
	// the seated pose
	settle() {
		const { seat, K, skin, spot } = this,
			G = { d: v3(0, 0, 0), pitch: 0, spine: 0, feet: this.feet.map(x => ({ ...x, p: x.p.clone(), q: x.q.clone() })) },
			put = () => (this.pose('sit', 0), this.apply(this.m, G));
		this.S = G;
		// soles on the floor
		this.pose('idle', 0);
		this.sole = this.feet.map(({ s, p }) => p.y - Math.min(...skin.points(new RegExp('^(Foot|PT)' + s + '$')).map(q => q.y)));
		G.feet.forEach((x, i) => (x.p.y = this.floor + this.sole[i]));
		const thigh = wp(this.B('UpperLegL')).distanceTo(wp(this.B('LowerLegL'))),
			front = seat.front;
		// level: the feet below the knees. A seat too high for these legs: the feet hang
		const footZ = z => G.feet.forEach(x => x.p.addScaledVector(this.fwd, z - this.f(x.p)));
		this.pose('sit', 0);
		G.d.y = seat.y + 0.06 - wp(this.B('Body')).y;
		for (let it = 0; it < 6; it++) {
			put();
			const hip =
				this.f(
					wp(this.B('UpperLegL'))
						.add(wp(this.B('UpperLegR')))
						.multiplyScalar(0.5)
				) - K.forward;
			// back against the backrest, but the knees stay past the edge
			let z = front - thigh * 0.62 - hip;
			if (seat.back && K.back) {
				const g = seat.back.low(
					this.skin.points(PELVIS).filter(p => p.y > seat.y + 0.03),
					seat.ceil
				);
				const knee = this.f(
					wp(this.B('LowerLegL'))
						.add(wp(this.B('LowerLegR')))
						.multiplyScalar(0.5)
				);
				z = Math.max(Number.isFinite(g) ? 0.005 - g : z, front + 0.09 - knee);
			}
			G.d.addScaledVector(this.fwd, z);
			put();
			// the shins hang from the knees; the feet go as far back as they can without the shins touching the seat
			const knee = Math.max(...['L', 'R'].map(s => this.f(wp(this.B('LowerLeg' + s)))));
			this.reach(G, footZ, knee);
			this.drop(G, put);
		}
		if (seat.back && K.back) {
			const gap = x => ((G.spine = -x), put(), -seat.back.low(this.backSkin(), seat.ceil) - 0.004);
			G.spine = -level(gap, -0.3, 0.35, 14);
			put();
			// too far away to lean on: upright
			if (seat.back.low(this.backSkin(), seat.ceil) > 0.02) G.spine = -0.06;
		}
		put();
		this.zf = this.f(G.feet[0].p);
		// where one stands before: the still foot is already where it will be
		const move = this.fwd.clone().multiplyScalar(this.zf - this.f(this.feet[this.still].p)),
			{ g } = this.a;
		g.position.copy(g.parent.worldToLocal(wp(g).add(move)));
		g.updateMatrixWorld(true);
		G.d.sub(move);
		this.feet.forEach(x => x.p.add(move));
		// both feet keep their place across and their turn; only the one steps
		this.S.feet.forEach((x, i) => x.q.copy(this.feet[i].q));
		this.home = { p: g.position.clone(), q: g.quaternion.clone() };
		put();
	}
	seated(re) {
		this.pose('sit', 0);
		this.apply(this.m, this.S);
		const P = this.skin.points(re);
		unmod(this.m);
		return P;
	}
	backSkin() {
		return this.skin.points(BACK).filter(p => p.y > this.seat.y + 0.12);
	}
	reach(G, footZ, knee) {
		let best = null;
		for (let k = 0.1; k >= -0.12; k -= 0.015) {
			footZ(knee + k);
			this.pose('sit', 0);
			this.apply(this.m, G);
			const shin = this.skin.points(SHIN).filter(p => p.y < this.seat.y && p.y > this.seat.y - 0.12),
				clear = Math.min(...shin.map(p => this.f(p))) - this.seat.front;
			if (clear < 0 && best !== null) break;
			best = knee + k;
			if (k <= -0.06) break;
		}
		footZ(best);
	}
	drop(G, put) {
		const y0 = G.d.y,
			low = x => ((G.d.y = y0 + x), this.legs(G), put(), -this.seat.top.low(this.skin.points(SEAT), this.seat.y + 0.1) - this.press);
		// from above down: the first height at which the seat carries the body
		let x = 0.2;
		while (x > -0.4 && !(low(x) > 0)) x -= 0.02;
		const at = -level(v => low(-v), -x - 0.02, -x, 12);
		low(at);
	}
	// feet that cannot reach the floor hang straight below the knees
	legs(G) {
		G.feet.forEach((x, i) => {
			x.p.y = this.floor + this.sole[i];
			this.pose('sit', 0);
			const [A, B, C] = ['UpperLeg', 'LowerLeg', 'Foot'].map(n => wp(this.B(n + x.s))),
				hip = A.clone().add(G.d),
				thigh = A.distanceTo(B),
				shin = B.distanceTo(C),
				len = thigh + shin;
			const h = Math.sqrt(Math.max(0, (len - 0.01) ** 2 - (hip.x - x.p.x) ** 2 - (hip.z - x.p.z) ** 2));
			x.p.y = Math.max(x.p.y, hip.y - h, hip.y - thigh * 0.34 - shin);
		});
	}
	// the way there (dir 'in') at u, 0 standing .. 1 seated; 'out' runs the other way round
	frame(dir, u) {
		const S = this.S,
			inn = dir === 'in',
			s = inn ? ease(u / 0.8) : 1 - ease((u - 0.12) / 0.88),
			step = inn ? ease((u - 0.02) / 0.36) : 1 - ease((u - 0.7) / 0.3),
			feet = S.feet.map((x, i) => {
				const a = this.feet[i],
					k = i === this.still ? s : step,
					p = a.p.clone().lerp(x.p, k);
				if (i !== this.still) p.y = a.p.y + (x.p.y - a.p.y) * s + Math.sin(Math.PI * k) ** 2 * 0.05;
				return { s: x.s, p, q: x.q };
			});
		const T = this[dir + 'Tab'],
			at = (j, f = Math.min(N - 1e-6, u * N), i = Math.floor(f)) => (T ? T[i][j] + (T[i + 1][j] - T[i][j]) * (f - i) : 0);
		const d = S.d.clone().multiplyScalar(s);
		d.y += at(1);
		return { d, pitch: at(0), spine: S.spine * (inn ? ease((u - 0.6) / 0.4) : 1 - ease(u / 0.3)), feet };
	}
	// roughly where the body's weight is
	weight() {
		const w = [['Hips', 0.2], ['Torso', 0.2], ['Chest', 0.2], ['Head', 0.09], ['UpperLegL', 0.07], ['UpperLegR', 0.07], ['LowerLegL', 0.08], ['LowerLegR', 0.08]]; // prettier-ignore
		return w.reduce((s, [n, k]) => s + this.f(wp(this.B(n))) * k, 0) / w.reduce((s, [, k]) => s + k, 0);
	}
	// one leans forward until the weight is over the feet, unless the seat carries it; nothing dips into the seat on the way
	lean() {
		for (const dir of ['in', 'out']) {
			const P = [],
				Y = [];
			for (let i = 0; i <= N; i++) {
				const F = this.frame(dir, i / N),
					over = x => (
						(F.pitch = x),
						this.pose(dir, i / N),
						this.apply(this.m, F),
						this.weight() - (Math.min(...F.feet.map(f => this.f(f.p))) - 0.06)
					);
				over(0);
				const tilt = Math.acos(
					Math.min(
						1,
						wp(this.B('Neck'))
							.sub(wp(this.B('Body')))
							.normalize().y
					)
				);
				const gap = this.seat.top.low(this.skin.points(SEAT), this.seat.y + 0.1);
				Y.push(Math.max(0, -this.press - gap));
				P.push(gap < 0.012 ? null : level(over, 0, Math.max(0, 0.58 - tilt), 10));
			}
			// on the seat nothing is needed: from what was needed last, down to nothing
			const need = P.map(x => x ?? 0);
			need.forEach((_, i) => (P[i] = Math.max(...[-2, -1, 0, 1, 2].map(k => need[i + k] ?? 0))));
			const blur = (L, r, top) =>
				L.map((_, i) => {
					let s = 0,
						w = 0;
					for (let k = -Math.ceil(3 * r); k <= 3 * r; k++) {
						const g = Math.exp(-((k / r) ** 2) / 2);
						s += g * (L[Math.min(N, Math.max(0, i + k))] ?? 0);
						w += g;
					}
					return top ? Math.max(s / w, L[i]) : s / w;
				});
			const win = i => ease(i / N / 0.12) * ease((1 - i / N) / 0.12),
				W = blur(P, 2.5),
				Z = blur(Y, 1.2);
			const T = (this[dir + 'Tab'] = W.map((x, i) => [x * win(i), Z[i] * win(i)]));
			// leaning moved the hips too: what still dips into the seat is lifted
			for (let it = 0; it < 5; it++) {
				const more = T.map((_, i) => {
					this.pose(dir, i / N);
					this.apply(this.m, this.frame(dir, i / N));
					return Math.max(0, -this.press - this.seat.top.low(this.skin.points(SEAT), this.seat.y + 0.1));
				});
				blur(
					more.map((_, i) => Math.max(...[-1, 0, 1].map(k => more[i + k] ?? 0))),
					1
				).forEach((y, i) => (T[i][1] += y * ease(i / 3) * ease((N - i) / 3)));
			}
		}
		// how much of the seat's softness is taken up by then
		for (const dir of ['in', 'out'])
			this[dir + 'Sink'] = Array.from({ length: N + 1 }, (_, i) => {
				this.pose(dir, i / N);
				this.apply(this.m, this.frame(dir, i / N));
				return Math.min(1, Math.max(0, -this.seat.top.low(this.skin.points(SEAT), this.seat.y + 0.1) / this.press));
			});
		unmod(this.m);
	}
	sink(dir, u) {
		const T = this[dir + 'Sink'];
		if (!T) return dir === 'sit' ? 1 : 0;
		const f = Math.min(N - 1e-6, u * N),
			i = Math.floor(f);
		return T[i] + (T[i + 1] - T[i]) * (f - i);
	}
}
