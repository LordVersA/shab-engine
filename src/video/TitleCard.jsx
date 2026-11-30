import { AbsoluteFill, interpolate, spring } from 'remotion';
import { theme } from './theme.js';

// Title card: big bold title + a red warning badge (e.g. «بر اساس واقعیت»); slams in, holds, fades
export function TitleCard({ t: [title, badge, warn = true], f, fps, dur }) {
	const k = spring({ frame: f, fps, config: { damping: 13, stiffness: 140 } }),
		b = spring({ frame: f - 10, fps, config: { damping: 12, stiffness: 160 } });
	const out = interpolate(f, [dur - 8, dur], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }),
		pulse = 0.75 + 0.25 * Math.sin(f / 4);
	return (
		<AbsoluteFill
			style={{
				justifyContent: 'center',
				alignItems: 'center',
				background: `radial-gradient(ellipse at 50% 50%, rgba(0,0,0,${0.55 * out}), rgba(0,0,0,${0.2 * out}) 70%)`,
				opacity: out
			}}>
			<div
				dir={theme.dir}
				style={{
					fontFamily: 'Vazirmatn',
					fontWeight: 800,
					fontSize: 150,
					lineHeight: 1.15,
					color: '#fff6e6',
					textAlign: 'center',
					maxWidth: 980,
					transform: `scale(${1.25 - 0.25 * k})`,
					opacity: k,
					textShadow: `0 6px 30px rgba(0,0,0,.95), 0 0 60px ${theme.color}88`
				}}>
				{title}
			</div>
			<div
				dir={theme.dir}
				style={{
					marginTop: 50,
					display: 'flex',
					alignItems: 'center',
					gap: 22,
					padding: '18px 44px',
					borderRadius: 999,
					background: 'rgba(30,4,4,.82)',
					border: `5px solid ${theme.color}`,
					boxShadow: `0 0 ${40 * pulse}px ${theme.color}cc`,
					transform: `scale(${b})`,
					fontFamily: 'Vazirmatn',
					fontWeight: 800,
					fontSize: 76,
					color: '#fff'
				}}>
				{warn && (
					<svg width="78" height="70" viewBox="0 0 24 22">
						<path d="M12 1 L23 21 H1 Z" fill={theme.color} stroke="#fff" strokeWidth="1.2" strokeLinejoin="round" />
						<rect x="11" y="7" width="2" height="7.5" rx="1" fill="#fff" />
						<circle cx="12" cy="17.6" r="1.25" fill="#fff" />
					</svg>
				)}
				{badge}
			</div>
		</AbsoluteFill>
	);
}
