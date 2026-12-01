import { Matrix4, Quaternion, Vector3 } from 'three';

// A character's hand for the solver, read from its own skeleton and skin. Hand space: the bind pose in world axes, origin at the wrist, metres.
// Joint axes and ranges follow Handhold (MIT, see NOTICE), src/core/hand/build.ts; ours adds spreading, full skin weights and the real skin.
const DEG = Math.PI / 180,
	F = ['Index', 'Middle', 'Ring', 'Pinky', 'Thumb'],
	v3 = () => new Vector3();
const rigid = (p, axis, a, out) => {
	out.makeRotationFromQuaternion(_q.setFromAxisAngle(axis, a));
	_p.copy(p).applyQuaternion(_q);
	return out.setPosition(p.x - _p.x, p.y - _p.y, p.z - _p.z);
};
const _q = new Quaternion(),
	_p = v3(),
	_m = new Matrix4();

export function readHand(root, side, scale) {
	const meshes = [];
	root.traverse(o => o.isSkinnedMesh && meshes.push(o));
	const bind = {}; // bone name -> bind matrix in the mesh's bind space
	// a character has several skeletons whose bind spaces can differ: the one that carries this hand's skin is the reference
	const ref = meshes.map(m => [m, handSkin(m, side)]).sort((a, b) => b[1] - a[1])[0][0];
	for (const m of [ref, ...meshes]) m.skeleton.bones.forEach((b, i) => (bind[b.name] ||= m.skeleton.boneInverses[i].clone().invert()));
	const need = n => {
		if (!bind[n]) throw new Error(`readHand: no bone "${n}"`);
		return bind[n];
	};
	const W = need('Wrist' + side),
		w0 = v3().setFromMatrixPosition(W),
		// bind space of these rigs can be turned or scaled against the world: take axes from the body (up the spine, across the shoulders)
		at = n => v3().setFromMatrixPosition(need(n)),
		Y = at('Head').sub(at('Hips')).normalize(),
		X = at('UpperArmL').sub(at('UpperArmR'));
	X.addScaledVector(Y, -X.dot(Y)).normalize();
	// a forearm keeps its length in every pose
	const unit = at('LowerArm' + side).distanceTo(at('Wrist' + side)),
		k = (scale * worldLen(root, 'LowerArm' + side, 'Wrist' + side)) / unit,
		toHand = new Matrix4().makeBasis(X, Y, v3().crossVectors(X, Y)).transpose();
	toHand.premultiply(new Matrix4().makeScale(k, k, k)).multiply(new Matrix4().makeTranslation(-w0.x, -w0.y, -w0.z));
	const pos = n => at(n).applyMatrix4(toHand);
	const rot = n => {
		const M = new Matrix4().multiplyMatrices(toHand, need(n)),
			q = new Quaternion();
		M.decompose(v3(), q, v3());
		return q;
	};
	// ---- skin: welded vertices with their joints
	const joints = [{ name: 'Wrist', p: pos('Wrist' + side), parent: 0, dofs: [] }],
		fingers = F.map(f => ({ name: f, thumb: f === 'Thumb', bones: (f === 'Thumb' ? [1, 2, 3] : [2, 3, 4]).map(i => f + i + side) })),
		jointOf = {};
	fingers.forEach(f => {
		f.joints = f.bones.map((n, l) => {
			jointOf[n] = joints.length;
			joints.push({ name: n, p: pos(n), parent: l ? joints.length - 1 : 0, dofs: [], finger: f, link: l });
			return joints.length - 1;
		});
	});
	const isHand = n => jointOf[n] || n === 'Wrist' + side || (n.endsWith(side) && F.some(f => n === f + 1 + side)),
		seen = new Map(),
		V = [],
		faces = [];
	for (const m of meshes) {
		const { position: P, skinIndex: I, skinWeight: S } = m.geometry.attributes,
			names = m.skeleton.bones.map(b => b.name),
			id = new Int32Array(P.count).fill(-1),
			wi = names.indexOf('Wrist' + side);
		if (wi < 0) continue;
		const M = toHand.clone().multiply(W).multiply(m.skeleton.boneInverses[wi]).multiply(m.bindMatrix);
		for (let i = 0; i < P.count; i++) {
			const w = {};
			let hand = 0,
				sum = 0;
			for (let c = 0; c < 4; c++) {
				const x = S.getComponent(i, c),
					n = names[I.getComponent(i, c)];
				if (!x) continue;
				sum += x;
				if (isHand(n)) hand += x;
				const j = jointOf[n] || 0;
				w[j] = (w[j] || 0) + x;
			}
			if (hand < 0.5 * sum) continue;
			const p = v3().fromBufferAttribute(P, i).applyMatrix4(M),
				key = p
					.toArray()
					.map(x => Math.round(x * 2e4))
					.join();
			if (!seen.has(key)) {
				seen.set(key, V.length);
				const list = Object.entries(w).map(([j, x]) => [+j, x / sum]);
				V.push({ p, n: v3(), w: list, j: list.reduce((a, b) => (b[1] > a[1] ? b : a))[0] });
			}
			id[i] = seen.get(key);
		}
		const ix = m.geometry.index,
			N = ix ? ix.count : P.count;
		for (let i = 0; i + 2 < N; i += 3) {
			const t = [0, 1, 2].map(c => id[ix ? ix.getX(i + c) : i + c]);
			if (t.every(x => x >= 0) && new Set(t).size === 3) {
				faces.push(t);
				const n = v3().subVectors(V[t[1]].p, V[t[0]].p).cross(v3().subVectors(V[t[2]].p, V[t[0]].p));
				t.forEach(x => V[x].n.add(n));
			}
		}
	}
	V.forEach(v => v.n.normalize());
	// points between the vertices that must stay outside too: the skin there is the average of its corners
	const edges = new Map();
	for (const t of faces)
		for (const [a, b] of [
			[0, 1],
			[1, 2],
			[2, 0]
		]) {
			const e = [t[a], t[b]].sort((x, y) => x - y);
			edges.set(e.join(), e);
		}
	const between = [...edges.values(), ...faces];
	// long edges get two more points (an average that counts one end twice)
	for (const [a, b] of edges.values()) if (V[a].p.distanceTo(V[b].p) > 0.008) between.push([a, a, b], [a, b, b]);
	// and wide faces three more
	for (const [a, b, c] of faces)
		if (v3().subVectors(V[b].p, V[a].p).cross(v3().subVectors(V[c].p, V[a].p)).length() > 6e-5)
			between.push([a, a, b, c], [a, b, b, c], [a, b, c, c]);
	// ---- frame of the palm
	const kn = fingers.map(f => joints[f.joints[0]].p),
		up = kn[1].clone().normalize(),
		across = kn[0].clone().sub(kn[3]);
	across.addScaledVector(up, -across.dot(up)).normalize(); // to the thumb side
	const normal = v3()
		.crossVectors(across, up)
		.multiplyScalar(side === 'R' ? 1 : -1); // out of the palm
	if (normal.dot(joints[fingers[4].joints[1]].p) < 0) throw new Error(`readHand: the palm of hand ${side} faces the wrong way`);
	// ---- joints: axes (a positive angle closes the hand) and ranges, measured from the bind pose
	let dofs = 0;
	const limits = [];
	const dof = (j, axis, lo, hi, kind) => {
		joints[j].dofs.push({ axis: axis.clone().normalize(), i: dofs++, kind });
		limits.push([lo * DEG, hi * DEG]);
	};
	for (const f of fingers) {
		const tipBone = f.bones[2],
			last = joints[f.joints[2]].p,
			mid = joints[f.joints[1]].p,
			dir = last.clone().sub(mid).normalize();
		const own = V.filter(v => v.j === f.joints[2]);
		if (!own.length) throw new Error(`readHand: no skin on "${tipBone}"`);
		f.tip = last.clone().addScaledVector(dir, Math.max(...own.map(v => v.p.clone().sub(last).dot(dir))));
		const pts = [...f.joints.map(j => joints[j].p), f.tip],
			d = pts.slice(1).map((p, i) => p.clone().sub(pts[i]).normalize());
		f.pts = pts;
		f.dirs = d;
		f.face = d.map(x => {
			const n = f.thumb ? across.clone().multiplyScalar(-0.75).addScaledVector(normal, 0.65) : normal.clone();
			return n.addScaledVector(x, -n.dot(x)).normalize();
		}); // where the pad side of each segment faces
		const bend = (a, b, axis) => Math.atan2(v3().crossVectors(a, b).dot(axis), a.dot(b)) / DEG;
		if (f.thumb) {
			dof(f.joints[0], v3().crossVectors(d[0], normal), -15, 50, 'abduct');
			// opposition: the thumb's base rolls so that its pad turns to face the fingers
			const roll = d[0].clone();
			if (v3().crossVectors(roll, f.face[0]).dot(normal) > 0) roll.negate();
			dof(f.joints[0], roll, 0, 50, 'roll');
			const s = normal.clone();
			if (v3().crossVectors(s, d[0]).dot(up) > 0) s.negate();
			dof(f.joints[0], s, -20, 35, 'spread');
			[
				[-10, 30],
				[-10, 55],
				[-10, 78]
			].forEach(([a, b], l) => dof(f.joints[l], v3().crossVectors(d[l], f.face[l]), a, b, 'flex'));
		} else {
			const axis = v3().crossVectors(d[0], normal).normalize();
			dof(f.joints[0], normal, -10, 10, 'spread');
			[
				[-12, 88],
				[0, 105],
				[0, 72]
			].forEach(([a, b], l) => {
				const rest = l ? bend(d[l - 1], d[l], axis) : Math.asin(Math.max(-1, Math.min(1, d[0].dot(normal)))) / DEG;
				dof(f.joints[l], axis, Math.min(0, a - rest), b - rest, 'flex');
			});
		}
	}
	// ---- inscribed balls (search) and pads (the skin that should touch)
	const balls = [],
		pads = [];
	const near = (c, set) => set.reduce((m, v) => Math.min(m, v.p.distanceTo(c)), 1);
	fingers.forEach((f, fi) =>
		f.joints.forEach((j, l) => {
			const own = V.filter(v => v.j === j || (l && v.j === f.joints[l - 1])),
				a = f.pts[l],
				b = f.pts[l + 1],
				n = f.thumb && !l ? 5 : 4;
			for (let i = 0; i < n; i++) {
				const c = a.clone().lerp(b, (i + 0.5) / n),
					r = near(c, own);
				if (r < 0.03) balls.push({ c, r, j, f: fi, l });
			}
			if (f.thumb && !l) return;
			const ok = own.filter(v => v.j === j && v.n.dot(f.face[l]) > 0.6).sort((x, y) => y.n.dot(f.face[l]) - x.n.dot(f.face[l]));
			spread(ok, 5).forEach(v => pads.push({ v, f: fi, l }));
		})
	);
	const palmSkin = V.filter(v => v.j === 0);
	for (let f = 0; f < 4; f++)
		for (const u of [0.4, 0.6, 0.8, 0.97]) {
			const c = kn[f].clone().multiplyScalar(u);
			balls.push({ c, r: near(c, palmSkin), j: 0, f: -1, l: -1 });
		}
	const palmPads = palmSkin.filter(v => v.n.dot(normal) > 0.7 && v.p.dot(up) > 0.35 * kn[1].length());
	spread(palmPads, 10).forEach(v => pads.push({ v, f: -1, l: -1 }));
	// spheres of different fingers that already overlap in the bind pose never count as a collision
	const pairs = [];
	balls.forEach((a, i) =>
		balls.forEach((b, j) => {
			if (j > i && a.f !== b.f && !(a.f < 0 && b.l === 0) && !(b.f < 0 && a.l === 0) && a.c.distanceTo(b.c) > (a.r + b.r) * 1.02)
				pairs.push([i, j]);
		})
	);
	const center = kn[0].clone().add(kn[3]).multiplyScalar(0.5);
	center.addScaledVector(normal, Math.max(...palmPads.map(v => v.p.clone().sub(center).dot(normal).valueOf()).filter(x => x < 0.04)));
	const bones = [...fingers.flatMap(f => f.bones)].map(n => ({ name: n, j: jointOf[n], rest: rot(n), parent: parentOf(root, n) }));
	bones.forEach(b => (b.parentRest = rot(b.parent)));
	return {
		side,
		scale,
		joints,
		fingers,
		V,
		faces,
		between,
		balls,
		pads,
		pairs,
		limits,
		dofs,
		up,
		across,
		normal,
		bones,
		crease: center,
		width: kn[0].distanceTo(kn[3]),
		size: kn[1].length(),
		// the palm bones are never bent by a hold: their own place in the hand
		meta: Object.fromEntries(
			F.slice(0, 4).map(f => [
				f + 1 + side,
				rot('Wrist' + side)
					.invert()
					.multiply(rot(f + 1 + side))
			])
		),
		wristRest: rot('Wrist' + side)
	};
}
const handSkin = (m, side) => {
	const on = m.skeleton.bones.map(b => /^(Wrist|Index|Middle|Ring|Pinky|Thumb)/.test(b.name) && b.name.endsWith(side)),
		{ skinIndex: I, skinWeight: S } = m.geometry.attributes;
	let n = 0;
	for (let i = 0; i < I.count; i++) if (on[I.getX(i)] && S.getX(i) > 0.5) n++;
	return n;
};
const worldLen = (root, a, b) => {
	root.updateMatrixWorld(true);
	const A = root.getObjectByName(a).getWorldPosition(v3()),
		B = root.getObjectByName(b).getWorldPosition(v3());
	return A.distanceTo(B) / v3().setFromMatrixScale(root.matrixWorld).y;
};
const parentOf = (root, n) => root.getObjectByName(n).parent.name;
// k well separated vertices (farthest point first)
function spread(list, k) {
	const out = list.slice(0, 1);
	while (out.length < Math.min(k, list.length)) {
		let best = null,
			bd = -1;
		for (const v of list) {
			const d = Math.min(...out.map(o => o.p.distanceToSquared(v.p)));
			if (d > bd) {
				bd = d;
				best = v;
			}
		}
		out.push(best);
	}
	return out;
}
// joint matrices (hand space -> posed hand space) for the angles
export function poseJoints(H, ang, out) {
	const M = out || H.joints.map(() => new Matrix4());
	H.joints.forEach((J, i) => {
		if (!i) return M[0].identity();
		M[i].copy(M[J.parent]);
		for (const d of J.dofs) if (ang[d.i]) M[i].multiply(rigid(J.p, d.axis, ang[d.i], _m));
	});
	return M;
}
export function skinPoint(v, M, out) {
	out.set(0, 0, 0);
	for (const [j, w] of v.w) out.addScaledVector(_p.copy(v.p).applyMatrix4(M[j]), w);
	return out;
}
// the pose as local quaternions of the character's own bones
export function boneQuats(H, ang) {
	const M = poseJoints(H, ang),
		out = {};
	for (const b of H.bones) {
		const J = H.joints[b.j],
			world = j => new Quaternion().setFromRotationMatrix(M[j]);
		out[b.name] = world(J.parent).multiply(b.parentRest).invert().multiply(world(b.j).multiply(b.rest));
	}
	return out;
}

// every skin point of the pose: the vertices, then the points between them. out: Float64Array of (V + between) * 3
export const skinCount = H => H.V.length + H.between.length;
export function skinAll(H, M, W, out) {
	const p = skinAll.p;
	H.V.forEach((v, i) =>
		skinPoint(v, M, p)
			.applyMatrix4(W)
			.toArray(out, i * 3)
	);
	let o = H.V.length * 3;
	for (const t of H.between)
		for (let k = 0; k < 3; k++) {
			let s = 0;
			for (const i of t) s += out[i * 3 + k];
			out[o++] = s / t.length;
		}
	return out;
}
skinAll.p = new Vector3();
