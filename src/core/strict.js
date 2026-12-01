// Wrong names stop the render instead of quietly drawing something else.
const distance = (a, b) => {
	let row = [...Array(b.length + 1).keys()];
	for (let i = 1; i <= a.length; i++)
		row = row.reduce((r, up, j) => [...r, j ? Math.min(up + 1, r[j - 1] + 1, row[j - 1] + (a[i - 1] !== b[j - 1])) : i], []);
	return row[b.length];
};
// "no clip 'Idle_Lop' (did you mean 'Idle_Loop'?)"
export function unknown(what, name, names) {
	const near = [...names].map(n => [distance(String(name).toLowerCase(), n.toLowerCase()), n]).sort((a, b) => a[0] - b[0])[0];
	return (
		`no ${what} '${name}'` +
		(near ? (near[0] <= 3 ? ` (did you mean '${near[1]}'?)` : `. There is: ${[...names].slice(0, 40).join(', ')}`) : '')
	);
}
export const check = (what, name, names) => {
	if (!names.includes(name)) throw new Error(unknown(what, name, names));
	return name;
};
// a lookup table whose missing keys throw. To ask whether a key is there: `key in table`
export const strict = (what, o) =>
	new Proxy(o, {
		get: (t, k) => {
			if (typeof k === 'string' && !(k in t)) throw new Error(unknown(what, k, Object.keys(t)));
			return t[k];
		}
	});
// the bone of an actor; bones(a, ['Neck', 'Head'])
export const bone = (a, name) => {
	const b = a.o.getObjectByName(name);
	if (!b) {
		const names = [];
		a.o.traverse(o => o.isBone && names.push(o.name));
		throw new Error(`${a.kind || a.mixer?.kind || 'actor'}: ${unknown('bone', name, names)}`);
	}
	return b;
};
