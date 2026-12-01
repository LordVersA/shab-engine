import { Vector3 } from 'three';
import { Relief } from './relief.js';

const UP = new Vector3(0, 1, 0);
// The seat of a prop, from its mesh. floor: y of the ground; fwd: the way one sits; c: a point of the plane one sits in (the middle of the seat, sideways).
// near: about how high it is, where there is a choice.
// Returns { y, front, rear, back } : seat height, how far it reaches along fwd (from c), and the backrest's map (null = none within reach).
export function findSeat(tris, { floor, fwd, c, near }) {
	const top = new Relief(tris, UP),
		side = new Vector3().crossVectors(UP, fwd),
		at = (f, s) => c.clone().addScaledVector(fwd, f).addScaledVector(side, s),
		col = [];
	for (let f = -1.2; f <= 1.2; f += 0.02)
		for (const s of [-0.08, 0, 0.08])
			for (const h of top.heights(at(f, s)))
				if (near == null ? h > floor + 0.15 && h < floor + 0.85 : Math.abs(h - near) < 0.12) col.push([f, h]);
	// the seat is the height with the most surface; of two that are as good, the upper (a seat's underside is as big as its top)
	let y = 0,
		most = 0;
	for (const [, h] of col) {
		const n = new Set(col.filter(([, x]) => x <= h + 1e-4 && x > h - 0.05).map(([f]) => Math.round(f * 50))).size;
		if (n > most * 1.1 || (n >= most * 0.9 && h > y && h < y + 0.12)) [y, most] = [h, Math.max(n, most)];
	}
	if (most < 8) return null; // less than 16 cm deep is no seat
	const on = col.filter(([, h]) => h <= y + 0.02 && h > y - 0.07).map(([f]) => f);
	const front = Math.max(...on),
		rear = Math.min(...on),
		back = new Relief(tris, fwd),
		ceil = c.dot(fwd) + front - 0.2,
		rest = [];
	// a backrest is a surface above the seat behind the sitter, over at least three levels
	for (let h = 0.15; h < 0.6; h += 0.03)
		for (const s of [-0.1, -0.05, 0, 0.05, 0.1]) {
			const p = c.clone().addScaledVector(side, s);
			p.y = y + h;
			const d = back.height(p, ceil);
			if (d > c.dot(fwd) + rear - 0.2) rest.push(Math.round(h * 100));
		}
	return { y, front, rear, top, back: new Set(rest).size >= 3 ? back : null, ceil };
}
