// The rules of modules/README.md. Usage: node tools/test/modules_test.mjs (also runs every module's own tests)
import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
const root = new URL('../..', import.meta.url).pathname,
	bad = [];
process.chdir(root);
const names = fs
		.readdirSync('modules', { withFileTypes: true })
		.filter(d => d.isDirectory())
		.map(d => d.name),
	walk = d =>
		!fs.existsSync(d)
			? []
			: fs
					.readdirSync(d, { withFileTypes: true })
					.flatMap(e => (e.isDirectory() ? walk(`${d}/${e.name}`) : /\.(m?js|jsx)$/.test(e.name) ? [`${d}/${e.name}`] : [])),
	imports = f => [...fs.readFileSync(f, 'utf8').matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g)].map(m => m[1]),
	to = (f, i) => path.normalize(path.join(path.dirname(f), i)),
	pkg = {};
for (const n of names) {
	const need = ['package.json', 'src/index.js', 'README.md'].filter(f => !fs.existsSync(`modules/${n}/${f}`));
	if (need.length) bad.push(`modules/${n}: no ${need.join(', ')}`);
	pkg[n] = fs.existsSync(`modules/${n}/package.json`) ? JSON.parse(fs.readFileSync(`modules/${n}/package.json`)) : {};
	if (pkg[n].name !== `@shab/${n}`) bad.push(`modules/${n}: package name should be @shab/${n}`);
	const uses = pkg[n].shab?.uses || [];
	for (const u of uses) if (!names.includes(u)) bad.push(`modules/${n}: uses "${u}", which does not exist`);
	for (const f of walk(`modules/${n}/src`))
		for (const i of imports(f)) {
			const t = i.startsWith('.') ? to(f, i) : null;
			if (!t) {
				if (!Object.keys(pkg[n].peerDependencies || {}).some(p => i === p || i.startsWith(p + '/')))
					bad.push(`${f}: "${i}" is not in peerDependencies`);
			} else if (!t.startsWith(`modules/${n}/src/`) && !uses.some(u => t === `modules/${u}/src/index.js`)) bad.push(`${f}: imports ${t}`);
		}
}
const circle = (n, seen) => (seen.includes(n) ? [...seen, n] : (pkg[n]?.shab?.uses || []).map(u => circle(u, [...seen, n])).find(Boolean));
for (const n of names) {
	const c = circle(n, []);
	if (c) bad.push(`circle: ${c.join(' -> ')}`);
}
for (const f of ['src', 'demo', 'tools'].flatMap(walk))
	for (const i of imports(f)) {
		const t = i.startsWith('.') ? to(f, i) : '';
		if (t.startsWith('modules/') && !/^modules\/[^/]+\/src\/index\.js$/.test(t))
			bad.push(`${f}: imports ${t}; only a module's src/index.js may be imported`);
	}
console.log(bad.length ? bad.join('\n') : `modules: ${names.join(', ')}: boundaries ok`);
let code = bad.length ? 1 : 0;
for (const n of names) {
	const T = walk(`modules/${n}/test`).filter(f => f.endsWith('.test.mjs'));
	if (T.length && spawnSync('node', ['--test', '--test-reporter=dot', ...T], { stdio: 'inherit' }).status) code = 1;
}
process.exit(code);
