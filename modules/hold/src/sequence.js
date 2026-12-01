// Solves a whole motion at once (idea from Momentum's SequenceSolver, MIT, see NOTICE): every frame has its own residuals, neighbouring frames are
// tied by the change of the correction's speed, so a hold that begins at frame 20 already shapes frame 5. Gauss-Newton on a banded system.
//   n frames, d values each; residual(f, x, out) -> fills m numbers for frame f; smooth[j] = weight of the second difference of value j,
//   ends = true, or [start, end]: the correction starts and ends at zero with zero speed (it has to meet the untouched clip).
export function solveSequence({ n, d, m, residual, smooth, iters = 20, ends = true, x = new Float64Array(n * d) }) {
	const N = n * d,
		B = 3 * d, // bandwidth: frame f touches f + 1 and f + 2
		[e0, e1] = [].concat(ends, ends),
		free = f => (!e0 || f > 1) && (!e1 || f < n - 2),
		R = Array.from({ length: n }, () => new Float64Array(m)),
		J = Array.from({ length: d }, () => new Float64Array(m)),
		t = new Float64Array(m),
		A = new Float64Array(N * B), // A[i * B + k] = entry (i + k, i)
		g = new Float64Array(N),
		at = (y, f) => y.subarray(f * d, f * d + d),
		second = (y, f, j) => y[(f - 1) * d + j] - 2 * y[f * d + j] + y[(f + 1) * d + j];
	const cost = y => {
		let c = 0;
		for (let f = 0; f < n; f++) {
			residual(f, at(y, f), t);
			for (let i = 0; i < m; i++) c += t[i] * t[i];
		}
		for (let f = 1; f < n - 1; f++) for (let j = 0; j < d; j++) c += (smooth[j] * second(y, f, j)) ** 2;
		return c;
	};
	let c = cost(x),
		lam = 1e-3;
	for (let it = 0; it < iters; it++) {
		A.fill(0);
		g.fill(0);
		for (let f = 0; f < n; f++) {
			const y = Float64Array.from(at(x, f));
			residual(f, y, R[f]);
			for (let j = 0; j < d; j++) {
				const o = y[j];
				y[j] = o + 1e-4;
				residual(f, y, J[j]);
				y[j] = o;
				for (let i = 0; i < m; i++) J[j][i] = (J[j][i] - R[f][i]) / 1e-4;
			}
			for (let j = 0; j < d; j++) {
				let s = 0;
				for (let i = 0; i < m; i++) s += J[j][i] * R[f][i];
				g[f * d + j] += s;
				for (let k = j; k < d; k++) {
					let h = 0;
					for (let i = 0; i < m; i++) h += J[j][i] * J[k][i];
					A[(f * d + j) * B + k - j] += h;
				}
			}
		}
		for (let f = 1; f < n - 1; f++)
			for (let j = 0; j < d; j++) {
				const w = smooth[j] ** 2,
					s = second(x, f, j),
					i = [(f - 1) * d + j, f * d + j, (f + 1) * d + j];
				[1, -2, 1].forEach((a, p) => {
					g[i[p]] += w * a * s;
					[1, -2, 1].forEach((b, q) => q >= p && (A[i[p] * B + i[q] - i[p]] += w * a * b));
				});
			}
		for (let f = 0; f < n; f++)
			if (!free(f))
				for (let j = 0; j < d; j++) {
					const i = f * d + j;
					g[i] = 0;
					for (let k = 0; k < B; k++) A[i * B + k] = 0;
					for (let k = 1; k < B && k <= i; k++) A[(i - k) * B + k] = 0;
					A[i * B] = 1;
				}
		let better = false;
		for (let tr = 0; tr < 8 && !better; tr++) {
			const dx = banded(A, g, N, B, lam),
				y = x.map((v, i) => v - dx[i]),
				c2 = cost(y);
			if (c2 < c) {
				better = c2 < c * 0.9999;
				x = y;
				c = c2;
				lam = Math.max(1e-7, lam / 5);
				if (!better) return { x, cost: c };
			} else lam *= 6;
		}
		if (!better) break;
	}
	return { x, cost: c };
}
function banded(A, b, N, B, lam) {
	const L = Float64Array.from(A),
		x = Float64Array.from(b);
	for (let i = 0; i < N; i++) L[i * B] = L[i * B] * (1 + lam) + 1e-9;
	for (let i = 0; i < N; i++) {
		const e = Math.min(B, N - i),
			p = (L[i * B] = Math.sqrt(Math.max(L[i * B], 1e-12)));
		for (let k = 1; k < e; k++) L[i * B + k] /= p;
		for (let k = 1; k < e; k++) {
			const v = L[i * B + k];
			if (v) for (let q = k; q < e; q++) L[(i + k) * B + q - k] -= v * L[i * B + q];
		}
	}
	for (let i = 0; i < N; i++) {
		x[i] /= L[i * B];
		for (let k = 1; k < Math.min(B, N - i); k++) x[i + k] -= L[i * B + k] * x[i];
	}
	for (let i = N; i--;) {
		for (let k = 1; k < Math.min(B, N - i); k++) x[i] -= L[i * B + k] * x[i + k];
		x[i] /= L[i * B];
	}
	return x;
}
