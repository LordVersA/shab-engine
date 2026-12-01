// Wrong names must stop the render: each mistake below has to be reported, and a correct shot list must pass.
import assert from 'assert';
import { bone, check, strict } from '../../src/core/strict.js';
import { validate } from '../../src/qa/validate.js';

const T = strict('clip', { Idle_Loop: 1, Walk: 2 });
assert.equal(T.Walk, 2);
assert.ok(!('Run' in T));
assert.throws(() => T.Idle_Lop, /no clip 'Idle_Lop' \(did you mean 'Idle_Loop'\?\)/);
assert.throws(() => check('hand', 'r', ['R', 'L']), /did you mean 'R'/);
assert.throws(() => bone({ kind: 'bear', o: { getObjectByName: () => undefined, traverse() {} } }, 'Nek'), /bear: no bone 'Nek'/);

const set = { cams: { wide: {} }, beats: ['day'], marks: { car: 1 }, ground: 'dirt', post: {}, scene: { userData: { physP: [] } } };
const shot = {
	set: 'yard',
	cam: 'wide',
	beat: 'day',
	dur: 30,
	look: 'kodak',
	ease: 'inout',
	follow: 'car',
	sfx: [
		[0, 'thud'],
		[1, 'own/file.mp3']
	]
};
const run = (s, st = {}) => validate([{ ...shot, ...s }], { yard: { ...set, ...st } }, [], { thud: 1, dirt: 1 }, { map: 1 });
run({});
run({ beat: undefined });
const wrong = [
	[{ cam: 'wid' }, /no camera 'wid' \(did you mean 'wide'/],
	[{ beat: 'dy' }, /no beat 'dy'/],
	[{ follow: 'cra' }, /no mark \(follow\) 'cra'/],
	[{ rack: { to: 'x' } }, /mark \(rack\.to\)/],
	[{ camOverride: { focus: 'x' } }, /mark \(focus\)/],
	[{ ease: 'fast' }, /no ease 'fast'/],
	[{ look: 'kodk' }, /did you mean 'kodak'/],
	[{ sfx: [[0, 'thd']] }, /did you mean 'thud'/],
	[{ overlay: 'mapp' }, /did you mean 'map'/],
	[{ dur: NaN }, /length is NaN/],
	[{}, /doesn't list its beats/, { beats: undefined }],
	[{}, /no ground sound 'mud'/, { ground: 'mud' }],
	[{}, /no look 'x'/, { post: { look: 'x' } }],
	[{}, /no post/, { post: undefined }],
	[{}, /no beat 'nite'/, { scene: { userData: { physP: [{ beats: ['nite'] }] } } }],
	[{ cam: 'a1b2c3', look: 'a1b2c3' }, /^2 problem/]
];
for (const [s, re, st] of wrong)
	assert.throws(
		() => run(s, st),
		e => re.test(e.message),
		`not caught: ${re}`
	);
console.log(`names: ${wrong.length + 3} kinds of mistake caught`);
