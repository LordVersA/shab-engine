// The checker on demo/qa_cases.js: planted mistakes must be reported, innocent look-alikes must not.
//   node tools/test/qa_test.mjs [name part]     --lab = list what it reports on every Lab shot instead
import { bundle } from '@remotion/bundler';
import { openBrowser, renderStill, selectComposition } from '@remotion/renderer';
import fs from 'fs';
const arg = process.argv[2],
	lab = arg === '--lab',
	opt = { chromiumOptions: { gl: 'angle' }, timeoutInMilliseconds: 1500000 },
	inputProps = lab ? { lab } : { only: arg },
	src = fs.readFileSync('demo/qa_cases.js', 'utf8'),
	want = Object.fromEntries(
		[...src.matchAll(/^\t(\w+): \[\s*(null|\/.+?\/)(?=,)/gm)].map(m => [m[1], m[2] === 'null' ? null : new RegExp(m[2].slice(1, -1))])
	);
const serveUrl = await bundle({ entryPoint: 'demo/qa_entry.jsx', publicDir: 'public', symlinkPublicDir: true }),
	b = await openBrowser('chrome', opt),
	got = [];
const onBrowserLog = l =>
	/^(GRIP|CONTACT) /.test(l.text)
		? lab && console.log(l.text)
		: l.text.startsWith('CASE ')
			? got.push(JSON.parse(l.text.slice(5)))
			: l.type === 'error' && console.log(l.text.slice(0, 300));
const composition = await selectComposition({ serveUrl, id: 'QA', inputProps, puppeteerInstance: b, ...opt });
await renderStill({ composition, serveUrl, inputProps, puppeteerInstance: b, ...opt, output: 'out/qa_test.png', onBrowserLog });
await b.close({ silent: true });
fs.rmSync(serveUrl, { recursive: true, force: true });
let missed = 0,
	wrong = 0,
	n = 0;
for (const { name, qa, error, ms } of got) {
	if (error) {
		console.log(error);
		process.exit(1);
	}
	const said = qa.map(q => `f${q.f} ${q.what}`).join(' | ');
	if (lab) {
		console.log(`${name} ${ms}ms${said && '\n   ! ' + said.replaceAll(' | ', '\n   ! ')}`);
		continue;
	}
	n++;
	const ok = want[name] ? qa.some(q => want[name].test(q.what)) : !qa.length;
	if (!ok) want[name] ? missed++ : wrong++;
	if (!ok || arg) console.log(ok ? 'ok    ' : want[name] ? 'MISSED' : 'FALSE ', name, said && `: ${said}`);
}
if (lab) process.exit(0);
const bad = got.filter(g => want[g.name]).length;
console.log(`checker: ${bad - missed} of ${bad} mistakes reported, ${wrong} of ${n - bad} innocent cases wrongly reported`);
process.exit(missed || wrong || !n || (!arg && n !== Object.keys(want).length) ? 1 : 0);
