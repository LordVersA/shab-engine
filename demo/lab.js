// Lab composition: no voice, one shot per feature in demo/rigtest.js (rack focus, follow cam, dolly zoom, shake).
import { CONTACT } from './contact.js';

export const VO = { duration: 0 };
export const MUSIC = null;
export const ACCENT_COLOR = '#36e0ff';
const SHOTS = [
	{ set: 'rigtest', cam: 'talk', beat: 'talk', secs: 5, rack: { to: 'talker', at: 0.12, len: 0.2 }, move: { yaw: -6 } },
	{ set: 'rigtest', cam: 'walk', beat: 'walk', secs: 4, follow: 'walker', followOff: [0, 1, 0], followK: 0.85, move: { yaw: 25 } },
	{ set: 'rigtest', cam: 'vertigo', beat: 'vertigo', secs: 4, move: { lens: 24 }, ease: 'in', look: 'night', lookAmt: 1 },
	{
		set: 'rigtest',
		cam: 'blast',
		beat: 'blast',
		secs: 4,
		shake: [[0.8, 1.2, 3.5]],
		push: 0.1,
		sfx: [
			[0.8, 'punch', 0.5],
			[1.45, 'fall', 0.45]
		]
	},
	{ set: 'rigtest', cam: 'tumble', beat: 'tumble', secs: 4 },
	{ set: 'rigtest', cam: 'puppet', beat: 'puppet', secs: 5 },
	{ set: 'rigtest', cam: 'lineup', beat: 'lineup', secs: 2, look: 'bleach', lookAmt: 1 },
	{ set: 'rigtest', cam: 'lineup2', beat: 'lineup', secs: 2, look: 'fuji', lookAmt: 1 },
	{ set: 'rigtest', cam: 'path', beat: 'path', secs: 6, look: 'none' },
	{ set: 'rigtest', cam: 'carry', beat: 'carry', secs: 4 },
	{ set: 'rigtest', cam: 'castM', beat: 'lineup', secs: 2 },
	{ set: 'rigtest', cam: 'castF', beat: 'lineup', secs: 2 },
	{ set: 'moments', cam: 'held', secs: 2 },
	{ set: 'moments', cam: 'slope', secs: 9 },
	{ set: 'moments', cam: 'shake', secs: 3.2 },
	{ set: 'moments', cam: 'shoulder', secs: 3 },
	{ set: 'moments', cam: 'pass', secs: 3.5 },
	...['dust', 'rain', 'snow', 'mist'].map(beat => ({ set: 'air', cam: 'street', beat, secs: 3 })),
	{ set: 'air', cam: 'market', beat: 'market', secs: 4 },
	{ set: 'air', cam: 'protest', beat: 'protest', secs: 4 },
	...[0, 1, 2, 3, 4, 5, 6].map(i => ({ set: 'rigtest', cam: 'gen', beat: `gen${i}`, secs: i === 6 ? 3 : 4, look: 'none' })),
	...[6, 8, 6].map((secs, i) => ({ set: 'rigtest', cam: 'gen', beat: `chain${i}`, secs, look: 'none' })),
	...[11.5, 7, 6, 3].map((secs, i) => ({ set: 'rigtest', cam: ['gen', 'gen', 'gen2', 'gen3'][i], beat: `combo${i}`, secs, look: 'none' })),
	...[0, 1].map(i => ({ set: 'rigtest', cam: 'crydown', beat: `gen${i}`, secs: 4, look: 'none' })),
	{ set: 'rigtest', cam: 'solid', beat: 'solid0', secs: 4, look: 'none' },
	{ set: 'rigtest', cam: 'handcam', beat: 'solid1', secs: 4, look: 'none' },
	...['wide', 'walk', 'close', 'night'].map(cam => ({
		set: 'place',
		cam,
		beat: cam,
		secs: 3,
		look: 'kodak',
		...(cam === 'walk'
			? { follow: 'walker', followOff: [0, 1, 0], move: { yaw: 12 } }
			: cam === 'wide'
				? { move: { yaw: 8 }, push: 0.05 }
				: {})
	})),
	{ set: 'place', cam: 'prop', beat: 'prop', secs: 4, look: 'kodak' },
	// the reference frame is taken at 60% of a shot: one length per finger pose (fist, point, relaxed)
	...[1.4, 2.6, 5.5].map(secs => ({ set: 'rigtest', cam: 'handcam', beat: 'solid1', secs, look: 'none' })),
	// text: two caption lines, one line with a reveal, the hook, the danger colour, title card, then tag + overlay + lens blur
	{ set: 'rigtest', cam: 'lineup', beat: 'lineup', secs: 3, text: 'Every caption sits on one glass panel that eases from line to line' },
	{ set: 'rigtest', cam: 'lineup', beat: 'lineup', secs: 2, text: 'A reveal… later' },
	{ set: 'rigtest', cam: 'lineup', beat: 'lineup', secs: 2, text: 'The hook is bigger', hook: true },
	{ set: 'rigtest', cam: 'lineup', beat: 'lineup', secs: 2, text: 'متن فارسی از راست به چپ', horror: true },
	{ set: 'rigtest', cam: 'lineup', beat: 'lineup', secs: 2, title: ['Title', 'badge'] },
	{
		set: 'rigtest',
		cam: 'lineup',
		beat: 'lineup',
		secs: 2,
		tag: ['Tag', 80, 260, 9],
		overlay: 'bars',
		myopia: { blur: 14, open: 0.7, rim: 1 }
	},
	{ set: 'carry', cam: 'lantern', secs: 2 },
	{ set: 'carry', cam: 'bucket', secs: 3 },
	{ set: 'carry', cam: 'bottle', secs: 5 },
	{ set: 'carry', cam: 'bottleClose', secs: 5 },
	{ set: 'carry', cam: 'crate', secs: 5 },
	{ set: 'carry', cam: 'hammer', secs: 2 },
	{ set: 'carry', cam: 'hammer2', secs: 2 },
	...Object.entries(CONTACT).map(([cam, [, secs]]) => ({ set: 'contact_' + cam, cam, secs })),
	{ set: 'kitchen', cam: 'kitchen', beat: 'kitchen', secs: 3, look: 'none' },
	{ set: 'kitchen', cam: 'tools', beat: 'tools', secs: 2, look: 'none' },
	{ set: 'kitchen', cam: 'house', beat: 'house', secs: 2, look: 'none' }
];
export const timeline = fps => {
	let from = 0;
	return SHOTS.map(sh => {
		const dur = Math.round(sh.secs * fps),
			o = { ...sh, from, dur, chunks: sh.text ? [{ text: sh.text, from: 0, dur }] : [] };
		from += dur;
		return o;
	});
};
