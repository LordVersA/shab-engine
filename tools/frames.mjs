// Reference frames: proves that a change to the engine didn't change the picture. Run in the engine (Lab) or in a project that uses it.
//   node tools/frames.mjs check [Comp ...] [--all]    render, compare with refs/; exit code 1 if anything differs. Sheets (old | new | difference) in out/frames/diff
//   node tools/frames.mjs save  [Comp ...] [--all]    accept the picture as it is now: writes refs/ (look at the sheets first)
// One frame per set of every composition; --all = every shot. A frame fails when its worst 16x16 block differs, so a small local change (a hand, a label) counts.
import { bundle } from '@remotion/bundler';
import { getCompositions, openBrowser, renderStill } from '@remotion/renderer';
import { execFileSync } from 'child_process';
import fs from 'fs';
const [mode, ...rest] = process.argv.slice(2),
	all = rest.includes('--all'),
	only = rest.filter(a => a[0] !== '-'),
	LIMIT = 6; // mean difference (0-255) in the worst block; two loads of the same code differ by up to 4 on Lab
if (!['check', 'save'].includes(mode)) {
	console.log(
		fs
			.readFileSync(new URL(import.meta.url), 'utf8')
			.split('\n')
			.slice(1, 4)
			.join('\n')
	);
	process.exit(2);
}
const REFS = 'refs',
	OUT = 'out/frames/new',
	DIFF = 'out/frames/diff',
	opt = { chromiumOptions: { gl: 'angle' }, timeoutInMilliseconds: 600000 },
	inputProps = { mb: 1 };
for (const d of [OUT, DIFF]) {
	fs.rmSync(d, { recursive: true, force: true });
	fs.mkdirSync(d, { recursive: true });
}
fs.mkdirSync(REFS, { recursive: true });
const entryPoint = fs.readFileSync('remotion.config.js', 'utf8').match(/setEntryPoint\('(.+?)'\)/)[1];
const serveUrl = await bundle({ entryPoint, publicDir: 'public', symlinkPublicDir: true });
let b = await openBrowser('chrome', opt);
const comps = await getCompositions(serveUrl, { inputProps, puppeteerInstance: b, ...opt });
for (const o of only)
	if (!comps.some(c => c.id === o)) {
		console.log(`no composition '${o}': ${comps.map(c => c.id).join(' ')}`);
		process.exit(2);
	}
const jobs = comps
	.filter(c => !only.length || only.includes(c.id))
	.flatMap(c => {
		const seen = new Set();
		return c.props.tl.flatMap((s, i) => {
			if (!all && seen.has(s.set)) return [];
			seen.add(s.set);
			return [
				{ c, name: `${c.id}_${all ? `${i}_` : ''}${s.set}.jpg`, frame: Math.min(c.durationInFrames - 1, s.from + Math.round(s.dur * 0.6)) }
			];
		});
	});

const raw = f => execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 28 }),
	W = 540,
	B = 16;
function worst(fa, fb) {
	const a = raw(fa),
		b = raw(fb);
	if (a.length !== b.length) return { d: 255, x: 0, y: 0 };
	const H = a.length / 3 / W,
		cols = Math.ceil(W / B),
		sum = new Float64Array(cols * Math.ceil(H / B)),
		n = new Float64Array(sum.length);
	for (let i = 0; i < a.length; i++) {
		const p = (i / 3) | 0,
			k = ((((p / W) | 0) / B) | 0) * cols + (((p % W) / B) | 0);
		sum[k] += Math.abs(a[i] - b[i]);
		n[k]++;
	}
	let m = 0;
	for (let k = 1; k < sum.length; k++) if (sum[k] / n[k] > sum[m] / n[m]) m = k;
	return { d: sum[m] / n[m], x: (m % cols) * B, y: ((m / cols) | 0) * B };
}

const bad = [],
	logs = new Map();
let n = 0,
	top = 0;
for (const { c, name, frame } of jobs) {
	if (++n % 15 === 0) {
		await b.close({ silent: true }).catch(() => {});
		b = await openBrowser('chrome', opt);
	}
	const f = `${OUT}/${name}`,
		ref = `${REFS}/${name}`;
	try {
		await renderStill({
			composition: c,
			serveUrl,
			inputProps,
			puppeteerInstance: b,
			...opt,
			output: f,
			imageFormat: 'jpeg',
			jpegQuality: 92,
			scale: 0.5,
			frame,
			onBrowserLog: l => {
				if (l.type === 'error') {
					const t = l.text.slice(0, 160);
					logs.set(t, (logs.get(t) || 0) + 1);
				}
			}
		});
	} catch (e) {
		bad.push(`${name}: did not render: ${e.message.split('\n')[0]}`);
		continue;
	}
	if (mode === 'save') continue;
	if (!fs.existsSync(ref)) {
		bad.push(`${name}: no reference yet`);
		continue;
	}
	const w = worst(ref, f);
	top = Math.max(top, w.d);
	if (w.d > LIMIT) {
		bad.push(`${name}: differs by ${w.d.toFixed(1)} at ${w.x},${w.y}`);
		execFileSync('ffmpeg', [
			'-v',
			'error',
			'-y',
			'-i',
			ref,
			'-i',
			f,
			'-filter_complex',
			'[0]format=gbrp,split[a][c];[1]format=gbrp,split[b][d];[c][d]blend=all_mode=difference,lutrgb=r=val*6:g=val*6:b=val*6[e];[a][b][e]hstack=3',
			`${DIFF}/${name}`
		]);
	}
}
await b.close({ silent: true }).catch(() => {});
fs.rmSync(serveUrl, { recursive: true, force: true });
// a reference whose set is gone is a failure too (only when everything was rendered)
const names = new Set(jobs.map(j => j.name)),
	stale = only.length ? [] : fs.readdirSync(REFS).filter(f => f.endsWith('.jpg') && !names.has(f));
for (const [t, k] of logs) console.log(`console error x${k}: ${t}`);
if (mode === 'save') {
	if (!bad.length) {
		for (const j of jobs) fs.copyFileSync(`${OUT}/${j.name}`, `${REFS}/${j.name}`);
		stale.forEach(f => fs.rmSync(`${REFS}/${f}`));
	}
} else stale.forEach(f => bad.push(`${f}: reference without a frame`));
bad.forEach(x => console.log('FAIL', x));
console.log(
	bad.length
		? `${bad.length} of ${jobs.length} failed${mode === 'save' ? ', nothing saved' : `, sheets in ${DIFF}`}`
		: mode === 'save'
			? `${jobs.length} references saved`
			: `${jobs.length} frames match (largest difference ${top.toFixed(1)}, limit ${LIMIT})`
);
process.exit(bad.length ? 1 : 0);
