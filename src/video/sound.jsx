import { Audio, Sequence, staticFile } from 'remotion';

// sound effects (public/sfx, CC0: Kenney Impact Sounds + RPG Audio, OpenGameArt); n picks a variant so repeats don't sound identical
const VAR =
	(base, k, pad = 3) =>
	n =>
		`sfx/${base}${String(((n % k) + k) % k).padStart(pad, '0')}.ogg`;
export const SFX = {
	dirt: VAR('footstep', 10, 2),
	wood: VAR('footstep_wood_', 5),
	concrete: VAR('footstep_concrete_', 5),
	grass: VAR('footstep_grass_', 5),
	punch: VAR('impactPunch_heavy_', 5),
	fall: VAR('impactSoft_heavy_', 5),
	thud: VAR('impactWood_heavy_', 5),
	metal: VAR('impactMetal_light_', 5),
	cloth: n => `sfx/cloth${(n % 4) + 1}.ogg`
};
export const STEP_VOL = 0.45;
export const SfxAt = ({ f, src, vol }) => (
	<Sequence from={f} layout="none">
		<Audio src={staticFile(src)} volume={vol} />
	</Sequence>
);
