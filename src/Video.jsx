import { useMemo } from 'react';
import { validate } from './qa/validate.js';
import { OVERLAYS } from './video/overlays.js';
import { SFX } from './video/sound.jsx';
import { AbsoluteFill, Audio, Sequence, interpolate, staticFile, useVideoConfig } from 'remotion';
import { Captions } from './video/Captions.jsx';
import { THUMB } from './video/options.js';
import { Shot } from './video/Shot.jsx';
import { FONT, theme } from './video/theme.js';
import { useEngine } from './video/use_engine.js';

export { OVERLAYS };

const runs = tl =>
	tl.reduce((r, sh) => {
		const l = r[r.length - 1];
		if (l && l[2] === sh.set && l[0] + l[1] === sh.from) l[1] += sh.dur;
		else r.push([sh.from, sh.dur, sh.set]);
		return r;
	}, []);

export const Video = ({ tl, ep: { VO, MUSIC, ACCENT_COLOR: color, LANG } }) => {
	theme.color = color;
	theme.dir = LANG === 'en' ? 'ltr' : 'rtl';
	globalThis.LANG = LANG; // before init: the sets' labels read it
	const E = useEngine([...new Set(tl.map(sh => sh.set))]);
	useMemo(() => E && validate(tl, E.SETS, E.SHOTS, SFX, OVERLAYS), [E, tl]);
	const { fps, durationInFrames: N } = useVideoConfig(),
		voEnd = Math.min(Math.round(VO.duration * fps), N - 28); // short tail: keep the envelope monotonic
	// music ducked under the voice, swells for the outro, fades out at the loop point
	// no VO (captions only): music carries the video at full level; VO.dips = [[seconds, length]] = the music drops out (held silence before a twist)
	const bed = VO.file ? (VO.bed ?? 0.13) : 0.5, // VO.bed: per-video music level under the voice
		out = VO.file ? Math.max(0.4, bed + 0.15) : 0.5,
		cl = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }; // outro still swells above a raised bed
	const dip = f =>
		(VO.dips || []).reduce(
			(k, [s, l]) => k * interpolate(f, [s * fps - 6, s * fps, (s + l) * fps, (s + l) * fps + 4], [1, 0.04, 0.04, 1], cl),
			1
		);
	const music = f => interpolate(f, [0, 10, voEnd, voEnd + 12, N - 15, N - 1], [0, bed, bed, out, out, 0], cl) * dip(f);
	return (
		<AbsoluteFill style={{ background: '#000' }}>
			<style>{FONT}</style>
			{VO.file && <Audio src={staticFile(VO.file)} />}
			{MUSIC && <Audio src={staticFile(MUSIC)} volume={music} />}
			{E &&
				runs(tl).flatMap(([from, dur, set], r) =>
					Object.entries(E.SETS[set].amb || {}).map(([k, v]) => (
						<Sequence key={`amb${r}${k}`} from={from} durationInFrames={dur} layout="none">
							<Audio
								src={staticFile(`sfx/amb_${k}.mp3`)}
								loop
								volume={f => interpolate(f, [0, 12, dur - 12, dur], [0, v, v, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })}
							/>
						</Sequence>
					))
				)}
			{tl.map((sh, i) => (
				<Sequence key={i} from={sh.from} durationInFrames={sh.dur}>
					<Shot sh={sh} globalFrom={sh.from} idx={i} />
				</Sequence>
			))}
			{!THUMB && <Captions tl={tl} />}
		</AbsoluteFill>
	);
};
