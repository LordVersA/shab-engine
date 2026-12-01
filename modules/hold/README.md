# hold

Finds how a character's hand holds a prop: wrist placement and finger angles, solved against the hand's real skin and the prop's real mesh.

- `hand.js` the hand read from a rig: joints, ranges, skin, pads. `solid.js` signed distance to a prop.
- `grasp.js` search (wrap, hook, press, pinch, tripod, clamp). `refine.js` least squares on the skin. `wrench.js` can it carry the weight.
- `check.js` independent measurement; it shares no distances with the solver.

- `pair.js` two hands on one prop. `press.js` flat hands. `pack.js` a hold as plain numbers.
- `upper.js` spine, arms and wrists as one chain. `sequence.js` solves a whole motion at once (reach, lift, carry, put down).

Use: list a project's holds in a `holds.js` (see `demo/holds.js`), solve them with `node modules/hold/tools/bake.mjs holds.js`
(pictures in `out/holds/`: look at them), and call `carry()` in the set (`src/actors/carry.js`; example: `demo/carry.js`).
The result, `assets/models/gen/holds.json`, is not in git, like every asset. A hold is for one character at one prop size; `carry` refuses any other.

`npm run measure -- farmer` prints what the checker finds. `npm test` in the engine grasps with one character, `npm run test:grasps` with all.

Learned from Handhold, 25th-procedural-hands and Momentum (MIT, see NOTICE). `tools/reference.sh` fetches them into `reference/`, for reading only.
