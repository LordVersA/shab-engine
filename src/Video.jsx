import { useMemo } from 'react';
import { validate } from './qa/validate.js';
import { OVERLAYS } from './video/overlays.js';
import { SFX } from './video/sound.jsx';
import { AbsoluteFill, Audio, Sequence, staticFile, useVideoConfig } from 'remotion';
import { Captions } from './video/Captions.jsx';
import { THUMB } from './video/options.js';
import { Shot } from './video/Shot.jsx';
import { FONT, theme } from './video/theme.js';
import { useEngine } from './video/use_engine.js';
import { fadeVolume, musicVolume } from './video/volume.js';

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
	const { fps, durationInFrames: N } = useVideoConfig();
	return (
		<AbsoluteFill style={{ background: '#000' }}>
			<style>{FONT}</style>
			{VO.file && <Audio src={staticFile(VO.file)} />}
			{MUSIC && <Audio src={staticFile(MUSIC)} volume={f => musicVolume(f, fps, N, VO)} />}
			{E &&
				runs(tl).flatMap(([from, dur, set], r) =>
					Object.entries(E.SETS[set].amb || {}).map(([k, v]) => (
						<Sequence key={`amb${r}${k}`} from={from} durationInFrames={dur} layout="none">
							<Audio
								src={staticFile(`sfx/amb_${k}.mp3`)}
								loop
								loopVolumeCurveBehavior="extend"
								volume={f => v * fadeVolume(f, dur, 12, 12)}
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
