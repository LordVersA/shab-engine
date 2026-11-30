// Runs engine source files in Node without the browser parts they import: their imports are replaced by the values in `give` (a missing one only fails if it is used).
// evalSrc(['actors/ik.js', ...], { THREE, ... }, ['ik2']) -> { ik2 }. Files are joined in the given order; formatting doesn't matter.
import fs from 'fs';
export const evalSrc = (files, give, want) => {
	const code = files
		.map(f =>
			fs
				.readFileSync(new URL(`../../src/${f}`, import.meta.url), 'utf8')
				.replace(/^import\b[^;]*;[ \t]*$/gm, '')
				.replace(/^export (?=const|let|function|class)/gm, '')
		)
		.join('\n');
	return new Function(...Object.keys(give), `${code}\nreturn { ${want.join(', ')} };`)(...Object.values(give));
};
