import { Composition } from 'remotion';
import { Video } from './Video.jsx';
import { W, H } from './core/util.js';

// a video module (VO, MUSIC, ACCENT_COLOR, LANG?, timeline) -> a Remotion composition
const FPS = 30;
export const comp = (id, e) => {
	const tl = e.timeline(FPS),
		ep = { VO: e.VO, MUSIC: e.MUSIC, ACCENT_COLOR: e.ACCENT_COLOR ?? e.SERIES_COLOR, LANG: e.LANG };
	return (
		<Composition
			key={id}
			id={id}
			component={Video}
			defaultProps={{ tl, ep }}
			durationInFrames={tl.at(-1).from + tl.at(-1).dur}
			fps={FPS}
			width={W}
			height={H}
		/>
	);
};
