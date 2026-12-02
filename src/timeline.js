// shared by every video: shots + line/word timings -> Remotion frames
// -> [{ ...shot, from, dur, chunks: [{ text, from, dur }] }], all in frames; chunks are shot-relative
export const makeTimeline = (T, SHOTS) => fps => {
	const F = x => Math.round(x * fps),
		lines = [...T.lines],
		out = [];
	SHOTS.forEach(sh => {
		const previous = out.at(-1),
			from = previous ? previous.from + previous.dur : 0;
		if (sh.outro) {
			const dur = F(2.6),
				boundary = i => Math.round((i * dur) / sh.lines.length);
			out.push({ ...sh, from, dur, chunks: sh.lines.map((text, i) => ({ text, from: boundary(i), dur: boundary(i + 1) - boundary(i) })) });
			return;
		}
		const mine = lines.splice(0, sh.lines.length),
			next = lines[0];
		const end = next ? F((mine.at(-1).end + next.start) / 2) : F(mine.at(-1).end + 1.2);
		const chunks = mine.flatMap(l => {
			const size = sh.verse ? l.words.length : Math.ceil(l.words.length / Math.ceil(l.words.length / 10)),
				c = []; // whole sentences (up to 10 words) on screen
			for (let i = 0; i < l.words.length; i += size) {
				const w = l.words.slice(i, i + size),
					last = i + size >= l.words.length;
				c.push({
					text: w.map(x => x.w).join(' '),
					from: F(w[0].start) - from,
					dur: F(last ? l.end + 0.15 : w.at(-1).end) - F(w[0].start),
					words: w.map(x => ({ w: x.w, at: F(x.start) - F(w[0].start) }))
				});
			}
			return c;
		});
		out.push({ ...sh, from, dur: end - from, chunks });
	});
	return out;
};
