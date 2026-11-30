import { AbsoluteFill } from 'remotion';
import { H, W } from '../core/util.js';

// QA draft overlay: shot / frame / samples at the top, a red ring + note on every flag (shown for 6 frames)
export function QaLabel({ sh, idx, f, scan }) {
	const box = {
		position: 'absolute',
		fontFamily: 'Menlo, monospace',
		fontWeight: 700,
		color: '#fff',
		background: '#000c',
		padding: '6px 14px',
		borderRadius: 10
	};
	return (
		<AbsoluteFill>
			<div style={{ ...box, left: 20, top: 20, fontSize: 44 }}>
				#{idx} {sh.set}/{sh.cam} {sh.beat || ''} f{f} mb{scan.mb[f]}
			</div>
			{scan.qa
				.filter(q => f >= q.f && f < q.f + 6)
				.map((q, i) => (
					<div key={i}>
						<div
							style={{
								position: 'absolute',
								left: q.x * W - 70,
								top: q.y * H - 70,
								width: 140,
								height: 140,
								border: '8px solid #ff2020',
								borderRadius: '50%'
							}}
						/>
						{i < 6 && (
							<div style={{ ...box, left: 20, top: 90 + i * 62, fontSize: 40, color: '#ff8080' }}>
								{i < 5 ? q.what : '+ more (report.txt)'}
							</div>
						)}
					</div>
				))}
		</AbsoluteFill>
	);
}
