// tools/qa.mjs <dir>: reads <dir>/log.txt (QA lines logged by Video.jsx), writes <dir>/report.txt and the ffmpeg frame picks for tools/qa.sh
import { execFileSync } from 'child_process';
import fs from 'fs';
const DARK = 32,
	BURNT = 0.15,
	dir = process.argv[2],
	first = +(process.argv[3] || 0),
	seen = new Map();
for (const m of fs.readFileSync(`${dir}/log.txt`, 'utf8').matchAll(/QA (\{.*\})/g)) {
	const j = JSON.parse(m[1]);
	seen.set(j.i, j);
} // tabs repeat shots
const shots = [...seen.values()].sort((a, b) => a.i - b.i),
	fps = 30,
	ts = f => `${Math.floor(f / fps / 60)}:${((f / fps) % 60).toFixed(1).padStart(4, '0')}`;
// the picture itself, a third and two thirds into each shot, without the label at the top: too dark to read, or burnt out
const light = f => {
	const px = execFileSync('ffmpeg', [
		'-v',
		'error',
		'-ss',
		String(f / fps),
		'-i',
		`${dir}/draft.mp4`,
		'-frames:v',
		'1',
		'-vf',
		'crop=iw:ih*.8:0:ih*.2,scale=54:77:flags=area,format=gray',
		'-f',
		'rawvideo',
		'-'
	]).sort();
	return { p90: px[Math.floor(px.length * 0.9)], burnt: px.filter(v => v > 250).length / px.length };
};
for (const s of shots) {
	const L = [1 / 3, 2 / 3].map(u => light(s.from - first + Math.floor(s.dur * u))),
		f = Math.floor(s.dur / 3),
		dark = Math.max(...L.map(l => l.p90)),
		burnt = Math.min(...L.map(l => l.burnt));
	if (dark < DARK) s.qa.push({ f, what: `too dark to read: 90% of the picture is below ${dark} of 255`, x: 0.5, y: 0.5 });
	if (burnt > BURNT) s.qa.push({ f, what: `${Math.round(burnt * 100)}% of the picture is burnt out white`, x: 0.5, y: 0.5 });
}
const all = shots.flatMap(s => s.qa.map(q => ({ ...q, s, g: s.from + q.f }))),
	groups = new Map();
// the same thing in the same set (a prop that stands wrong is wrong in every shot): one flag, the other shots listed behind it
for (const q of all) {
	const k = `${q.s.set} ${q.what.replace(/\d+/g, '#')} ${/floats|sunk/.test(q.what) ? q.what : (q.who ?? '')}`,
		g = groups.get(k);
	if (!g) groups.set(k, { ...q, also: [] });
	else if (g.s !== q.s) g.also.push(q.s.i);
}
const flags = [...groups.values()];
const frames = shots.reduce((n, s) => n + s.dur, 0),
	cost = shots.reduce((n, s) => n + s.mb.reduce((a, b) => a + b, 0), 0);
const out = [
	`${shots.length} shots, ${frames} frames. Motion blur: ${cost} samples vs ${frames * 6} at a fixed 6 (${((frames * 6) / cost).toFixed(1)}x fewer renders)`,
	''
];
for (const s of shots)
	out.push(
		`#${s.i} ${s.set}/${s.cam} ${s.beat || ''} @${ts(s.from)} ${s.dur}f  mb avg ${(s.mb.reduce((a, b) => a + b, 0) / s.dur).toFixed(1)} max ${Math.max(...s.mb)}`,
		...flags
			.filter(q => q.s === s)
			.map(
				q =>
					`   ! f${q.f} (${ts(s.from + q.f)}) ${q.what}  at ${Math.round(q.x * 100)}%,${Math.round(q.y * 100)}%${q.also.length ? `  (also in ${[...new Set(q.also)].map(i => '#' + i).join(' ')})` : ''}`
			)
	);
out.push(
	'',
	flags.length
		? `${flags.length} flags (${all.length} with repeats). Look at each one on flags.png / the draft before you call it false.`
		: 'No flags.'
);
fs.writeFileSync(`${dir}/report.txt`, out.join('\n') + '\n');
const sel = fr => fr.map(f => `eq(n\\,${f})`).join('+');
fs.writeFileSync(`${dir}/shots.sel`, sel(shots.map(s => s.from - first + (s.dur >> 1))));
fs.writeFileSync(`${dir}/flags.sel`, sel([...new Set(flags.map(q => q.g - first + 1))].slice(0, 48)));
