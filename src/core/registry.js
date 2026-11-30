// Shared set helpers.
// A set's anim(t, sh): sh.beat picks what is on stage, sh.lt is seconds since the shot started.

export const STORY_SETS = {}; // name -> builder; a video's sets register here: Object.assign(STORY_SETS, { mySet: setMySet })
export const SHOTS = []; // storyboard shots: grades for sets that don't carry their own `post`
export const G = (o = {}) => ({ grain: 0.03, vignette: 0.45, ca: 0.0008, sat: 1.05, contrast: 1.05, tint: [1, 1, 1], ...o });
