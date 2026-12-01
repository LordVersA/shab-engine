// A small software renderer, so a hold can be looked at without a browser: each hold from three sides.
import fs from 'fs';
import zlib from 'zlib';
import { Vector3 } from 'three';
import { poseJoints, skinPoint } from '../src/hand.js';
const S = 300;
export function sheet(list, file, size = 0.22) {
	const W = S * 6,
		H_ = S * Math.ceil(list.length / 2),
		px = Buffer.alloc(W * H_ * 3, 34);
	list.forEach(([H, solid, g], n) => {
		const M = poseJoints(H, g.ang),
			P = H.V.map(v => skinPoint(v, M, new Vector3()).applyMatrix4(g.wrist)),
			c = P.reduce((s, p) => s.add(p), new Vector3()).divideScalar(P.length),
			n0 = H.normal.clone().transformDirection(g.wrist),
			a0 = H.across.clone().transformDirection(g.wrist),
			u0 = H.up.clone().transformDirection(g.wrist);
		[a0.clone().addScaledVector(n0, 0.5), n0.clone().addScaledVector(a0, 0.4), u0.clone().negate().addScaledVector(n0, 0.9)].forEach(
			(dir, v) => {
				const z = dir.normalize(),
					x = new Vector3().crossVectors(v === 2 ? n0 : u0, z).normalize(),
					y = new Vector3().crossVectors(z, x),
					Z = new Float64Array(S * S).fill(-1e9),
					k = S / size,
					ox = ((n % 2) * 3 + v) * S,
					oy = Math.floor(n / 2) * S;
				const tri = (t, col) => {
					const q = t.map(p => {
							const d = p.clone().sub(c);
							return [S / 2 + d.dot(x) * k, S / 2 - d.dot(y) * k, d.dot(z)];
						}),
						N = t[1].clone().sub(t[0]).cross(t[2].clone().sub(t[0])).normalize(),
						l = 0.25 + 0.75 * Math.abs(N.dot(z) * 0.8 + N.dot(y) * 0.5 + N.dot(x) * 0.2);
					const A = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (q[1][1] - q[0][1]);
					if (Math.abs(A) < 1e-9) return;
					const [x0, x1] = [
							Math.max(0, Math.floor(Math.min(...q.map(a => a[0])))),
							Math.min(S - 1, Math.ceil(Math.max(...q.map(a => a[0]))))
						],
						[y0, y1] = [Math.max(0, Math.floor(Math.min(...q.map(a => a[1])))), Math.min(S - 1, Math.ceil(Math.max(...q.map(a => a[1]))))];
					for (let j = y0; j <= y1; j++)
						for (let i = x0; i <= x1; i++) {
							const w1 = ((i - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (j - q[0][1])) / A,
								w2 = ((q[1][0] - q[0][0]) * (j - q[0][1]) - (i - q[0][0]) * (q[1][1] - q[0][1])) / A;
							if (w1 < 0 || w2 < 0 || w1 + w2 > 1) continue;
							const d = q[0][2] + w1 * (q[1][2] - q[0][2]) + w2 * (q[2][2] - q[0][2]);
							if (d <= Z[j * S + i]) continue;
							Z[j * S + i] = d;
							col.forEach((b, e) => (px[((oy + j) * W + ox + i) * 3 + e] = Math.min(255, b * l)));
						}
				};
				for (const f of H.faces)
					tri(
						f.map(i => P[i]),
						[235, 180, 145]
					);
				for (let t = 0; t < solid.n; t++)
					tri(
						[0, 3, 6].map(o => new Vector3().fromArray(solid.tris, t * 9 + o)),
						[70, 140, 210]
					);
			}
		);
	});
	const crc = b => zlib.crc32(b),
		chunk = (t, d) => {
			const o = Buffer.alloc(12 + d.length);
			o.writeUInt32BE(d.length);
			o.write(t, 4);
			d.copy(o, 8);
			o.writeUInt32BE(crc(o.subarray(4, 8 + d.length)), 8 + d.length);
			return o;
		},
		h = Buffer.alloc(13);
	h.writeUInt32BE(W);
	h.writeUInt32BE(H_, 4);
	h[8] = 8;
	h[9] = 2;
	const raw = Buffer.concat(
		Array.from({ length: H_ }, (_, j) => Buffer.concat([Buffer.from([0]), px.subarray(j * W * 3, (j + 1) * W * 3)]))
	);
	fs.mkdirSync(file.replace(/[^/]*$/, ''), { recursive: true });
	fs.writeFileSync(
		file,
		Buffer.concat([
			Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
			chunk('IHDR', h),
			chunk('IDAT', zlib.deflateSync(raw)),
			chunk('IEND', Buffer.alloc(0))
		])
	);
}
