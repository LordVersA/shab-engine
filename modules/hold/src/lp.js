// minimise c.x subject to A x = b, x >= 0 (A: m x n, row-major). Dense two-phase simplex, Bland's rule late on.
// Ported from Handhold (MIT, see NOTICE), src/core/grasp/lp.ts.
export function solveLP(A, b, c, m, n) {
	const cols = n + m + 1,
		rhs = cols - 1,
		T = new Float64Array((m + 1) * cols),
		basis = new Int32Array(m),
		EPS = 1e-9,
		obj = m * cols;
	let scale = 0;
	for (let i = 0; i < m; i++) {
		const s = b[i] < 0 ? -1 : 1;
		for (let j = 0; j < n; j++) T[i * cols + j] = s * A[i * n + j];
		T[i * cols + n + i] = 1;
		T[i * cols + rhs] = s * b[i];
		basis[i] = n + i;
		scale += Math.abs(b[i]);
	}
	const pivot = (r, col) => {
		const pr = r * cols,
			pv = T[pr + col];
		for (let j = 0; j < cols; j++) T[pr + j] /= pv;
		for (let i = 0; i <= m; i++) {
			const f = T[i * cols + col];
			if (i === r || f === 0) continue;
			for (let j = 0; j < cols; j++) T[i * cols + j] -= f * T[pr + j];
		}
		basis[r] = col;
	};
	const run = limit => {
		for (let it = 0; it < 600; it++) {
			let col = -1,
				best = -EPS;
			for (let j = 0; j < limit; j++)
				if (T[obj + j] < best) {
					col = j;
					if (it >= 250) break;
					best = T[obj + j];
				}
			if (col < 0) return;
			let row = -1,
				ratio = Infinity;
			for (let i = 0; i < m; i++) {
				const a = T[i * cols + col];
				if (a <= EPS || (basis[i] >= n && a <= 1e-7)) continue;
				const q = T[i * cols + rhs] / a;
				if (q < ratio - 1e-12 || (q < ratio + 1e-12 && row >= 0 && basis[i] < basis[row])) {
					ratio = q;
					row = i;
				}
			}
			if (row < 0) return;
			pivot(row, col);
		}
	};
	for (let j = 0; j < cols; j++) {
		if (j >= n && j < n + m) continue;
		let s = 0;
		for (let i = 0; i < m; i++) s += T[i * cols + j];
		T[obj + j] = -s;
	}
	run(n);
	if (-T[obj + rhs] > 1e-7 * (1 + scale)) return { feasible: false, value: Infinity };
	for (let i = 0; i < m; i++)
		if (basis[i] >= n)
			for (let j = 0; j < n; j++)
				if (Math.abs(T[i * cols + j]) > 1e-7) {
					pivot(i, j);
					break;
				}
	for (let j = 0; j < cols; j++) T[obj + j] = j < n ? c[j] : 0;
	for (let i = 0; i < m; i++) {
		if (basis[i] >= n) continue;
		const f = c[basis[i]];
		if (f) for (let j = 0; j < cols; j++) T[obj + j] -= f * T[i * cols + j];
	}
	run(n);
	let value = 0;
	for (let i = 0; i < m; i++) if (basis[i] < n) value += c[basis[i]] * T[i * cols + rhs];
	return { feasible: true, value };
}
