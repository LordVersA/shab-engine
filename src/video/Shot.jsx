import { useLayoutEffect, useMemo, useRef } from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import { H, W } from '../core/util.js';
import { Myopia } from './Myopia.jsx';
import { MB, QA, THUMB } from './options.js';
import { OVERLAYS } from './overlays.js';
import { QaLabel } from './QaLabel.jsx';
import { SFX, STEP_VOL, SfxAt } from './sound.jsx';
import { theme } from './theme.js';
import { TitleCard } from './TitleCard.jsx';
import { useEngine } from './use_engine.js';

const HALTON = [
	[0.5, 0.333],
	[0.25, 0.667],
	[0.75, 0.111],
	[0.125, 0.444],
	[0.625, 0.778],
	[0.375, 0.222],
	[0.875, 0.556],
	[0.0625, 0.889]
];
// Story sets carry their own grade; the old sets borrow it from the storyboard shot that uses the same set + camera.
const postFor = (E, sh) =>
	E.SETS[sh.set].post || (E.SHOTS.find(s => s.set === sh.set && s.cam === sh.cam && !s.extra) || E.SHOTS.find(s => s.set === sh.set)).post;

export function Shot({ sh, globalFrom, idx }) {
	const E = useEngine([sh.set]),
		ref = useRef(),
		frame = useCurrentFrame(),
		{ fps } = useVideoConfig();
	const scan = useMemo(() => {
		if (!E) return null;
		const r = E.scan(sh, fps, globalFrom);
		if (QA)
			console.log(
				'QA ' + JSON.stringify({ i: idx, from: globalFrom, dur: sh.dur, set: sh.set, cam: sh.cam, beat: sh.beat, mb: r.mb, qa: r.qa })
			);
		return r;
	}, [E]);
	useLayoutEffect(() => {
		if (!E || !scan) return;
		// motion blur: average n renders spread over a 180° shutter (half a frame), each jittered sub-pixel (= anti-aliasing too)
		const n = sh.mb ?? MB ?? scan.mb[frame] ?? 6,
			post = postFor(E, sh),
			ctx = ref.current.getContext('2d');
		for (let i = 0; i < n; i++) {
			const f = frame + (n > 1 ? (i / (n - 1) - 0.5) * 0.5 : 0),
				v = E.view({ ...sh, post, lt: f / fps, lp: f / sh.dur }, ctx);
			E.draw(v, 1 + (globalFrom + f) / fps, {
				i,
				grainT: 1 + (globalFrom + frame) / fps,
				jitter: n > 1 ? [HALTON[i % 8][0] - 0.5, HALTON[i % 8][1] - 0.5] : null
			}); // t starts at 1 s
		}
	}, [E, frame, scan]);
	// footsteps found by the engine + the shot's own effects: sfx: [[seconds, name, volume]]
	const steps = (sh.steps !== false && scan?.steps) || [],
		ground = E?.SETS[sh.set].ground || 'dirt';
	const Overlay = sh.overlay && OVERLAYS[sh.overlay];
	if (sh.overlay && !Overlay) throw new Error(`unknown overlay '${sh.overlay}'`);
	const titleEnd = sh.titleDur ? Math.round(sh.titleDur * fps) : sh.dur,
		titleOn = THUMB || (sh.title && frame < titleEnd); // titleDur (s): the card, then captions
	return (
		<AbsoluteFill>
			<canvas ref={ref} width={W} height={H} style={{ width: '100%', height: '100%' }} />
			{steps.map((x, i) => (
				<SfxAt key={'st' + i} f={x.f} src={SFX[ground](i + globalFrom)} vol={x.vol * STEP_VOL} />
			))}
			{(sh.sfx || []).map(([at, name, vol = 0.8], i) => (
				<SfxAt key={'fx' + i} f={Math.round(at * fps)} src={SFX[name] ? SFX[name](i + globalFrom) : name} vol={vol} />
			))}
			{sh.myopia && <Myopia m={sh.myopia} lt={frame / fps} />}
			{sh.tag && frame / fps < sh.tag[3] && (
				<div
					dir={theme.dir}
					style={{
						position: 'absolute',
						left: sh.tag[1],
						top: sh.tag[2],
						padding: '8px 30px',
						borderRadius: 14,
						background: '#f2ead8',
						color: '#1e1a16',
						fontFamily: 'Vazirmatn',
						fontWeight: 800,
						fontSize: 54,
						boxShadow: '0 8px 30px #0008'
					}}>
					{sh.tag[0]}
				</div>
			)}
			{Overlay && <Overlay p={frame / sh.dur} color={theme.color} />}
			{titleOn && <TitleCard t={THUMB || sh.title} f={THUMB ? 40 : frame} fps={fps} dur={THUMB ? 1e9 : titleEnd} />}
			{QA && scan && <QaLabel sh={sh} idx={idx} f={frame} scan={scan} />}
		</AbsoluteFill>
	);
}
