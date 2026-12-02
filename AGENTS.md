# shab-engine: map for coding agents

A set is a function returning `{ scene, anim, marks, cams, post }`; a video is a list of shots. Frames render in any order,
so **everything must be a pure function of time**: no springs, no history, no `Math.random()`, no accumulated deltas.

## Where things are (`src/`)

| looking for | file |
|---|---|
| what a set may import | `index.js` (re-exports; add a line when you add a file) |
| seeds, vectors, frame size / easing / canvas textures | `core/util.js` / `core/math.js` / `core/canvas.js` |
| degrees, camera distance / reused temporaries / physics constants | `core/units.js` / `actors/scratch.js` / `physics/shared.js` |
| strict tables, `check`, `bone`: wrong names throw / every shot checked before frame 1 | `core/strict.js` / `qa/validate.js` |
| registered sets / built sets, ENV, BASE / label translation | `core/registry.js` / `core/state.js` / `core/lang.js` |
| **which assets load** / how / textures and models by name | `assets/catalog.js` / `assets/load.js` / `assets/library.js` |
| put a person in a set; show by beat; keep apart | `actors/actor.js` (`pose`, `show`, `separate`) |
| play clips / blend them / the per-frame order for one actor | `actors/perform.js` / `actors/drive.js` (`drive`, `poseAt`) |
| order for the whole set (anim, actors, physics, moments) | `actors/pose_all.js` |
| walking and avoidance / gaze, blinks / characters | `actors/walk.js` / `actors/gaze.js` / `actors/cast.js` |
| arm and foot IK / fingers / hands out of the own body | `actors/ik.js` / `actors/hands.js` / `actors/guard.js` |
| **really hold a thing** (`carry`: grab, carry, put down) | `actors/carry.js`, `actors/carry_path.js`; holds are listed in a project's holds.js and solved by `modules/hold/tools/bake.mjs` |
| **really sit** (`sit`: sit down, sit, get up; cushions give way) | `actors/sit.js`, `actors/sit_path.js`, `actors/dent.js` |
| **hands laid on things and people** (`lay`) / lean, hug, hold hands (`leanOn`, `hug`, `clasp`) | `actors/lay.js` (`spots.js`) / `actors/touching.js` |
| carry things the old way / reach, handshake, pass / hair sway | `actors/handle.js` / `actors/moments.js` / `actors/sway.js` |
| physics manual and API | `physics/physics.js` |
| falls / limbs stopping at surfaces / stepping and recording / colliders | `physics/{ragdoll,puppet,world,shapes}.js` |
| init / one frame's draw / post-processing chain | `render/{stage,draw,pipeline}.js` |
| camera moves / lens mm / DOF / grade / film looks / light shafts | `render/{camera,lens,dof,grade,looks,shafts}.js` |
| materials / merged meshes / geometry / generated textures | `scene/{materials,batch,mesh,shapes,textures}.js` |
| lights / ground / props / plants / buildings / people of primitives / iso | `scene/{light,ground,props,nature,buildings,figurines,figures,iso}.js` |
| **one object out of a multi-object model** (`phPart`) / **a prop on the measured top of another** (`onTop`) | `scene/props.js` |
| shared set pieces (day light, cards, mountains, labels) | `scene/kit.js` |
| weather, haze / crowds / particles / Gaussian splats | `world/{weather,crowd,particles,splat}.js` |
| footsteps, motion blur count / QA checks: people / props and camera / ray casts | `qa/scan.js` / `qa/people.js` / `qa/props.js` / `qa/{space,bvh}.js` |
| QA of contacts: gap, depth, sliding on the drawn skin | `qa/contact.js` |
| self-contained parts (`hold`: grasps on real skin; `body`: skin, seats, palms on surfaces) and their rules | `modules/<name>/`, `modules/README.md` |
| Remotion layer: root, shot, captions, title, sound | `Video.jsx`, `video/*` |
| video → composition / script timings → frames | `composition.jsx` / `timeline.js` |

`tools/`: `bake/` (clips, collision volumes, light trees), `generate/` (AI props, AI motion, splats), `test/`, plus `render.sh`, `qa.sh`, `frames.mjs`.
`demo/` is the Lab, the test composition. `refs/` are its reference frames. `assets/` is not in git.

## Rules

- Search first, then read only the part you need. Keep a file to one topic, under about 300 lines.
- Read `ENV*`, `BASE`, `MAT` while building a set, never at module load (they are set by `init`).
- Nothing falls back silently: look names up through `strict`, `check`, `bone` or `clipOf`. A set whose shots use `beat` returns `beats: [...]`.
- A new prop or HDRI goes in `assets/catalog.js`.
- Install packages in the project that owns `node_modules`; a second copy of three.js breaks everything.

## Before a commit

```sh
npm run format    # Prettier; run it once at the end, not after every edit
npm test          # floor contact, clip chaining, hands
npm run test:qa   # the checker finds every planted mistake and nothing else (demo/qa_cases.js); add a case with every new check
npm run frames    # the Lab must look the same; sheets of what changed are in out/frames/diff
```

Accept an intended visual change with `npm run frames:save`, after looking at the sheets.
