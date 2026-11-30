import { useEffect, useMemo, useState } from 'react';
import { AbsoluteFill, cancelRender, continueRender, delayRender, useCurrentFrame, useVideoConfig } from 'remotion';
import { H, W } from '../core/util.js';
import { theme } from './theme.js';

// Captions: one glass panel over the whole video. It stays on screen, eases its size from sentence to sentence, and the text crossfades inside it.
// Words light up as they are spoken; a hairline draws itself under the sentence. The hook has no panel, only bigger type at the top.
const FS = 56,
	LH = 1.62,
	PAD = [46, 24],
	HOOK_FS = 92;
const ease = x => {
	x = Math.min(1, Math.max(0, x));
	return x * x * x * (x * (6 * x - 15) + 10);
};
let CTX;
const textW = (t, fs, wt) => {
	CTX ||= document.createElement('canvas').getContext('2d');
	CTX.font = `${wt} ${fs}px Vazirmatn`;
	return CTX.measureText(t).width;
};
// one or two lines, as equal as possible
function layout(words, fs, wt, max) {
	const w = (a, b) =>
			textW(
				words
					.slice(a, b)
					.map(x => x.w)
					.join(' '),
				fs,
				wt
			),
		n = words.length;
	if (w(0, n) <= max || n < 2) return { lines: [words], w: w(0, n) };
	let best = [1e9, 1];
	for (let i = 1; i < n; i++) {
		const m = Math.max(w(0, i), w(i, n)),
			s = m + (/[،؛:….,;!?؟]$/.test(words[i - 1].w) && m <= max ? -240 : 0);
		if (s < best[0]) best = [s, i];
	} // a break at punctuation wins
	const i = best[1];
	return { lines: [words.slice(0, i), words.slice(i)], w: Math.max(w(0, i), w(i, n)) };
}
function captionList(tl, fps) {
	const L = tl
		.flatMap(sh =>
			sh.chunks.map((c, ci) => ({
				sh,
				big: !!sh.hook,
				end: sh.from + c.from + c.dur,
				in: Math.max(
					ci ? sh.from + c.from - 4 : sh.from - 6 + (sh.title ? 7 : 0),
					sh.from + (sh.title ? (sh.titleDur ? Math.round(sh.titleDur * fps) : sh.dur) : 0)
				),
				words: (c.words || c.text.split(' ').map((w, i) => ({ w, at: i * 4 }))).map(w => ({ w: w.w, at: sh.from + c.from + w.at }))
			}))
		)
		.filter(c => c.in < c.end);
	L.forEach((c, i) => {
		const n = L[i + 1];
		c.linked = !!n && n.big === c.big && n.in - c.end <= 16;
		c.out = c.linked ? n.in : Math.min(c.end + 6, n ? n.in : 1e9);
		Object.assign(c, layout(c.words, c.big ? HOOK_FS : FS, c.big ? 800 : 500, c.big ? 900 : 780));
		c.h = c.lines.length * FS * LH;
	});
	return L;
}
function CapText({ c, f, a, y, blur }) {
	const accent = c.sh.horror ? '#ff5a4a' : theme.color,
		fs = c.big ? HOOK_FS : FS;
	let k = 0;
	return (
		<div
			dir={theme.dir}
			style={{
				position: 'absolute',
				inset: 0,
				display: 'flex',
				flexDirection: 'column',
				justifyContent: 'center',
				alignItems: 'center',
				opacity: a,
				transform: `translateY(${y}px)`,
				filter: blur > 0.1 ? `blur(${blur}px)` : undefined,
				fontFamily: 'Vazirmatn',
				fontWeight: c.big ? 800 : 500,
				fontSize: fs,
				lineHeight: c.big ? 1.35 : LH
			}}>
			{c.lines.map((l, i) => (
				<div key={i} style={{ whiteSpace: 'pre' }}>
					{l.map((w, j) => {
						const n = k,
							nx = c.words[++k],
							held = c.words.slice(0, n).some(x => x.w.endsWith('…')),
							said = ease((f - w.at + 3) / 7),
							hot = c.sh.verse ? 1 : said * (nx ? 1 - ease((f - nx.at + 2) / 9) : 1);
						return (
							<span
								key={j}
								style={{
									opacity: held ? said : 0.42 + 0.58 * said, // words after «…» stay hidden until spoken (a reveal)
									color: `color-mix(in srgb, color-mix(in srgb, ${accent} 72%, white) ${Math.round(hot * 100)}%, #fbf4ea)`,
									textShadow: `0 2px ${c.big ? 26 : 12}px rgba(0,0,0,${c.big ? 0.85 : 0.55})`
								}}>
								{w.w}
								{j < l.length - 1 ? ' ' : ''}
							</span>
						);
					})}
				</div>
			))}
		</div>
	);
}
export function Captions({ tl }) {
	const f = useCurrentFrame(),
		{ fps } = useVideoConfig(),
		[ok, setOk] = useState(false);
	useEffect(() => {
		const h = delayRender('caption font');
		Promise.all([500, 800].flatMap(w => ['سلام', 'Hello'].map(t => document.fonts.load(`${w} 56px Vazirmatn`, t))))
			.then(() => {
				setOk(true);
				continueRender(h);
			})
			.catch(cancelRender);
	}, []);
	const L = useMemo(() => (ok ? captionList(tl, fps) : []), [ok, tl, fps]),
		i = L.findIndex(c => f >= c.in && f < c.out),
		c = L[i];
	if (!c) return null;
	const p = i > 0 && L[i - 1].linked ? L[i - 1] : null,
		k = ease((f - c.in) / 11),
		end = c.linked ? 1 : 1 - ease((f - c.out + 7) / 7),
		tin = ease((f - c.in - (p ? 3 : 0)) / 10),
		tout = p ? 1 - ease((f - c.in) / 7) : 0;
	const texts = (
		<>
			{tout > 0 && <CapText c={p} f={f} a={tout} y={-14 * (1 - tout)} blur={7 * (1 - tout)} />}
			<CapText c={c} f={f} a={tin} y={16 * (1 - tin)} blur={7 * (1 - tin)} />
		</>
	);
	if (c.big)
		return (
			<AbsoluteFill style={{ opacity: end }}>
				<div style={{ position: 'absolute', left: 0, right: 0, top: 290, height: 300 }}>{texts}</div>
			</AbsoluteFill>
		);
	const accent = c.sh.horror ? '#ff5a4a' : theme.color,
		mix = (a, b) => (p ? a + (b - a) * k : b),
		w = mix(p?.w, c.w) + 2 * PAD[0],
		h = mix(p?.h, c.h) + 2 * PAD[1],
		show = (p ? 1 : k) * end;
	const t0 = c.words[0].at,
		prog = Math.min(1, Math.max(0, (f - t0) / Math.max(1, c.end - 4 - t0))),
		rtl = theme.dir === 'rtl';
	return (
		<AbsoluteFill style={{ opacity: show }}>
			<div
				style={{
					position: 'absolute',
					left: (W - w) / 2,
					top: H - 560 - h / 2,
					width: w,
					height: h,
					borderRadius: 30,
					overflow: 'hidden',
					transform: p ? undefined : `translateY(${14 * (1 - k)}px)`,
					background: `linear-gradient(160deg, ${c.sh.horror ? 'rgba(34,8,8,.66), rgba(12,3,3,.56)' : 'rgba(30,24,34,.60), rgba(9,7,11,.54)'})`,
					backdropFilter: 'blur(22px) saturate(1.3)'
				}}>
				{texts}
				<div
					style={{
						position: 'absolute',
						bottom: 0,
						height: 4,
						width: `${prog * 100}%`,
						[rtl ? 'right' : 'left']: 0,
						background: `linear-gradient(${rtl ? 270 : 90}deg, ${accent}00, ${accent})`,
						boxShadow: `0 0 14px ${accent}`
					}}
				/>
				<div
					style={{
						position: 'absolute',
						inset: 0,
						borderRadius: 30,
						padding: 2,
						background: `linear-gradient(150deg, rgba(255,255,255,.34), rgba(255,255,255,.05) 45%, ${accent}77)`,
						WebkitMask: 'linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0)',
						mask: 'linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0)'
					}}
				/>
			</div>
		</AbsoluteFill>
	);
}
