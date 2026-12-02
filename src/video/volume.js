import { sat } from '../core/math.js';

// Independent fades can overlap on short clips.
export const fadeVolume = (frame, end, fadeIn, fadeOut) => sat(Math.min(frame / fadeIn, (end - frame) / fadeOut));

export function musicVolume(frame, fps, frames, vo) {
	const bed = vo.file ? (vo.bed ?? 0.13) : 0.5,
		out = vo.file ? Math.max(0.4, bed + 0.15) : bed,
		voEnd = Math.max(0, Math.min(Math.round(vo.duration * fps), frames - 28));
	let level = vo.file ? bed + (out - bed) * sat((frame - voEnd) / 12) : bed;
	for (const [start, length] of vo.dips || []) {
		const down = (frame - start * fps + 6) / 6,
			up = ((start + length) * fps + 4 - frame) / 4;
		level *= 1 - 0.96 * sat(Math.min(down, up));
	}
	return level * fadeVolume(frame, frames - 1, 10, 14);
}
