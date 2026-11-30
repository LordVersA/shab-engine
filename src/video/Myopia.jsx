import { AbsoluteFill, interpolate } from 'remotion';
import { H, W } from '../core/util.js';

// near-sighted view: the frame is blurred except inside an almond lens. m = { blur, open, rim, y, dark }: numbers or [[s, value], ...] keyframes.
// open 0-1 = how much of the lens is clear, rim = lens size (1 = frame width; none = no lens), y = its offset (px)
export function Myopia({ m, lt }) {
	const v = (k, d) => {
		const x = m[k];
		if (x === undefined || !Array.isArray(x)) return x ?? d;
		return interpolate(
			lt,
			x.map(p => p[0]),
			x.map(p => p[1]),
			{ extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: u => u * u * (3 - 2 * u) }
		);
	};
	const blur = v('blur', 0),
		open = v('open', 0),
		rim = v('rim', 0),
		dark = v('dark', 0),
		cx = W / 2,
		cy = 800 + v('y', 0);
	const path = k =>
		Array.from({ length: 73 }, (_, i) => {
			const a = (i / 72) * 2 * Math.PI,
				n = Math.sin(a),
				w = 500 * rim * k;
			return `${i ? 'L' : 'M'}${(cx + w * Math.cos(a)).toFixed(1)} ${(cy + 0.76 * w * Math.sign(n) * Math.abs(n) ** 1.35).toFixed(1)}`;
		}).join(' ') + 'Z';
	return (
		<AbsoluteFill>
			{blur > 0.3 && (
				<div
					style={{
						position: 'absolute',
						inset: 0,
						backdropFilter: `blur(${blur}px) saturate(1.1)`,
						clipPath: rim && open > 0.01 ? `path(evenodd, "M0 0H${W}V${H}H0Z ${path(open)}")` : undefined
					}}
				/>
			)}
			{rim > 0 && rim < 3.4 && (
				<svg width={W} height={H} style={{ position: 'absolute', inset: 0, filter: 'blur(1.5px) drop-shadow(0 10px 24px #0009)' }}>
					<path d={path(1)} fill={open < 0.99 ? 'rgba(255,244,220,.05)' : 'none'} stroke="#2a1810" strokeWidth={44 * rim} />
					<path d={path(1.012)} fill="none" stroke="#8a5a34" strokeWidth={9 * rim} opacity=".8" />
				</svg>
			)}
			{dark > 0 && <AbsoluteFill style={{ background: `rgba(16,12,14,${dark})` }} />}
		</AbsoluteFill>
	);
}
