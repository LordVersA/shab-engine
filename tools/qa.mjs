// tools/qa.mjs <dir>: reads <dir>/log.txt (QA lines logged by Video.jsx), writes <dir>/report.txt and the ffmpeg frame picks for tools/qa.sh
import fs from 'fs';
const dir = process.argv[2],
	seen = new Map();
for (const m of fs.readFileSync(`${dir}/log.txt`, 'utf8').matchAll(/QA (\{.*\})/g)) {
	const j = JSON.parse(m[1]);
	seen.set(j.i, j);
} // tabs repeat shots
const shots = [...seen.values()].sort((a, b) => a.i - b.i),
	fps = 30,
	ts = f => `${Math.floor(f / fps / 60)}:${((f / fps) % 60).toFixed(1).padStart(4, '0')}`;
const flags = shots.flatMap(s => s.qa.map(q => ({ ...q, s, g: s.from + q.f })));
const frames = shots.reduce((n, s) => n + s.dur, 0),
	cost = shots.reduce((n, s) => n + s.mb.reduce((a, b) => a + b, 0), 0);
const out = [
	`${shots.length} shots, ${frames} frames. Motion blur: ${cost} samples vs ${frames * 6} at a fixed 6 (${((frames * 6) / cost).toFixed(1)}x fewer renders)`,
	''
];
for (const s of shots)
	out.push(
		`#${s.i} ${s.set}/${s.cam} ${s.beat || ''} @${ts(s.from)} ${s.dur}f  mb avg ${(s.mb.reduce((a, b) => a + b, 0) / s.dur).toFixed(1)} max ${Math.max(...s.mb)}`,
		...s.qa.map(q => `   ! f${q.f} (${ts(s.from + q.f)}) ${q.what}  at ${Math.round(q.x * 100)}%,${Math.round(q.y * 100)}%`)
	);
out.push('', flags.length ? `${flags.length} flags. They are heuristics: check each one on flags.png / the draft.` : 'No flags.');
fs.writeFileSync(`${dir}/report.txt`, out.join('\n') + '\n');
const sel = fr => fr.map(f => `eq(n\\,${f})`).join('+');
fs.writeFileSync(`${dir}/shots.sel`, sel(shots.map(s => s.from + (s.dur >> 1))));
fs.writeFileSync(`${dir}/flags.sel`, sel([...new Set(flags.map(q => q.g + 1))].slice(0, 48)));
