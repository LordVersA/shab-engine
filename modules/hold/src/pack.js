import { Matrix4, Quaternion, Vector3 } from 'three';
import { boneQuats } from './hand.js';

// A solved hold as plain numbers for the engine: where the wrist bone is in the prop's space, the finger bones closed and open, and the way the hand comes in.
const r5 = a => a.map(x => Math.round(x * 1e5) / 1e5);
export function packHold(H, g) {
	const p = new Vector3(),
		q = new Quaternion();
	g.wrist.decompose(p, q, new Vector3());
	const open = g.ang.slice();
	for (const J of H.joints) for (const d of J.dofs) if (d.kind === 'flex') open[d.i] *= J.finger.thumb ? 0.2 : 0.35;
	const quats = a => Object.fromEntries(Object.entries({ ...H.meta, ...boneQuats(H, a) }).map(([n, x]) => [n, r5(x.toArray())])),
		// out of the prop: back out of the palm, for fingertip holds back along the fingers as well
		back = H.normal.clone().multiplyScalar(-1);
	if (!['wrap', 'hook', 'press'].includes(g.type)) back.multiplyScalar(0.3).addScaledVector(H.up, -1).normalize();
	return {
		p: r5(p.toArray()),
		q: r5(q.multiply(H.wristRest).toArray()),
		back: r5(back.transformDirection(new Matrix4().copy(g.wrist)).toArray()),
		closed: quats(g.ang),
		open: quats(open)
	};
}
