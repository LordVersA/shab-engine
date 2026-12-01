// The grasp tests on the whole cast, one process per character, as many at once as there are cores to spare.
import { spawn } from 'child_process';
import os from 'os';
import { KINDS } from '../test/util.mjs';
const todo = [...KINDS];
let bad = 0;
const work = async () => {
	for (let k; (k = todo.shift());)
		await new Promise(done => {
			let out = '';
			const p = spawn('node', ['--test', '--test-reporter=spec', new URL('../test/grasp.test.mjs', import.meta.url).pathname], {
				env: { ...process.env, CAST: k }
			});
			p.stdout.on('data', d => (out += d));
			p.stderr.on('data', d => (out += d));
			p.on('close', code => {
				console.log(code ? `${k} FAILED\n${out}` : `${k} ok`);
				if (code) bad++;
				done();
			});
		});
};
await Promise.all(Array.from({ length: Math.max(1, os.cpus().length - 2) }, work));
console.log(bad ? `${bad} of ${KINDS.length} characters failed` : `grasps: all ${KINDS.length} characters ok`);
process.exit(bad ? 1 : 0);
