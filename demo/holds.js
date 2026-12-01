// The Lab's holds, solved by modules/hold/tools/bake.mjs. Prop space in metres, at the prop's scale in the set.
// axis = along the bar (press: out of the face); from = the side the palm comes from (press: where the fingers point).
const bail = y => ({ type: 'hook', at: [0, y, -0.003], axis: [1, 0, 0] });
export const HOLDS = {
	lantern: { who: ['worker'], prop: 'wooden_lantern_01', scale: 0.8, R: { ...bail(0.411), from: [0, 0, 1] } },
	bucket: { who: ['farmer'], prop: 'wooden_bucket_01', scale: 0.8, L: { ...bail(0.436), from: [0, 0, 1] } },
	bottle: {
		who: ['woman'],
		prop: 'plastic_bottle_gallon',
		scale: 0.8,
		R: { type: 'wrap', at: [0, 0.1, 0], axis: [0, 1, 0], from: [0.5, 0, -0.85] }
	},
	hammer: { who: ['worker'], prop: 'sledgehammer_01', scale: 1, R: { type: 'wrap', at: [0, -0.3, 0], axis: [0, 1, 0] } },
	hammer2: {
		who: ['farmer'],
		prop: 'sledgehammer_01',
		scale: 1,
		R: { type: 'wrap', at: [0, -0.15, 0], axis: [0, 1, 0] },
		L: { type: 'wrap', at: [0, -0.5, 0], axis: [0, 1, 0] }
	},
	crate: {
		who: ['farmer'],
		prop: 'wooden_crate_02',
		scale: 0.45,
		R: { type: 'press', at: [-0.107, 0.1, 0], axis: [-1, 0, 0], from: [0, 0, 1] },
		L: { type: 'press', at: [0.107, 0.1, 0], axis: [1, 0, 0], from: [0, 0, 1] }
	}
};
