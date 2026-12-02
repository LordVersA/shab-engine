# shab-engine

A code-driven 3D video creation engine. You describe sets, actors, cameras and shots in JavaScript; it renders finished
vertical video (1080×1920) with acting, physics, sound and captions. Props can come from an **AI model generator** (photo → 3D model)
and performances from an **AI motion generator** (text → movement), both running locally.

![Frames from the Lab demo](docs/demo.jpg)

Built on [three.js](https://threejs.org), [Remotion](https://www.remotion.dev) and [Rapier](https://rapier.rs).

## What it does

- **AI models:** `tools/generate/prop_gen.py` turns one photo into a clean, real-size PBR prop (macOS Vision cutout → TRELLIS.2).
- **AI motion:** `tools/generate/motion_gen.py` turns a sentence ("A person falls to their knees and cries…") into motion (Kimodo). `gen_bake.mjs` retargets it onto
  the characters and solves foot and body contact with the floor.
- **Acting:** clip sequences with inertialized blending, walk paths with avoidance, gaze, blinks, finger poses, foot and hand IK, picking up and passing objects,
  handshakes.
- **Physics:** rigid props, active ragdolls, and "puppet" actors whose limbs stop at walls, furniture and other people.
- **Camera and look:** real lenses, depth of field, dolly zoom, rack focus, follow, shake, adaptive motion blur, film looks, halation, ambient occlusion, light shafts.
- **World:** rain, snow, dust, mist, crowds, real places as Gaussian splats.
- **Sound and text:** automatic footsteps, ambience, effects, music ducking, word-timed captions (right-to-left supported).
- **QA:** a draft render that flags floating feet, limbs inside props or people, and one-frame pops.

A set's frame is a pure function of time, so frames can render in any order.

## Run

Needs Node 20+, ffmpeg and a GPU. The scripts are written for macOS on Apple silicon.

```sh
npm install
npm run studio                          # the "Lab" composition: every feature on its own
npm test                                # floor contact, clip chaining and hands, measured
npm run qa                              # draft render of Lab with flags
npm run format                          # Prettier
npm run frames                          # does Lab still look the same? (npm run frames:save accepts a new look)
tools/render.sh Lab out/lab.mp4         # final render, HEVC
```

> **Assets are not in this repository.** Characters, props, textures, HDRIs, splats and the baked clips (about 1.5 GB) go in `assets/`, which
> `public/assets` points to. `assets/CREDITS.txt` lists the sources. Until they are in place, the code is readable and builds, but Lab and the tests can't run.

The AI tools are optional and need their own installs: TRELLIS.2 (MLX) in `~/trellis-mlx`, Kimodo in `~/kimodo-models` (or `KIMODO_DIR`).

## Make a video

A set is a function that returns a scene, its animation and its cameras:

```js
import * as THREE from 'three';
import { DAY, G, STORY_SETS, perform, pose } from 'shab-engine/src/index.js';

function setYard() {
  const s = new THREE.Scene();
  DAY(s, '#c9a98a', [-9, 14, 6], '#ffe0b8', 3);
  const a = pose(s, 'farmer', 'Idle_Loop', [0, 0, 0], 0);
  perform(a, [[0, 'Idle_Loop'], [1.5, 'cry_knees', .5]]);
  return { scene: s, anim: [], marks: { a: a.g },
    cams: { wide: { t: [0, 1, 0], hh: 2.6, elev: 6, yaw: 20, lens: 35, dof: 1 } },
    post: { exposure: 1, ao: 1.1, bloom: [.25, .5, 1.2], grade: G() } };
}
Object.assign(STORY_SETS, { yard: setYard });
```

Use `reachFor(actor, 'R', target, 1.8)` when a character should look, turn, and lean before reaching a wrist target at 1.8 seconds. The target may be a world point, an Object3D marker, or a function of shot time (`(t, sh) => [x, y, z]`). The options `time`, `hold`, and `grip` control preparation time, time at contact, and finger closure. Place the target within leaning distance of the planted feet.

For a pickup, use the prop's existing baked grip and opt into the same preparation. The hand comes from the selected grip. The Lab's `contact_pickup` shot uses this sequence.

```js
carry(actor, bottle, 'bottle', {
  wholeBody: true,
  grab: 1.8,
  drop: 3.8,
  at: [-0.08, -0.3, 0.32]
});
```

A video module exports `VO`, `MUSIC`, `ACCENT_COLOR` and `timeline(fps)` (a list of shots: set, camera, start, length, captions).
`comp('MyVideo', module)` from `src/composition.jsx` makes it a Remotion composition. `demo/` is a complete working example.

## Layout

| path | contents |
|---|---|
| `src/index.js` | everything a set may import |
| `src/core`, `src/assets` | maths, seeds, shared state; what loads and how |
| `src/actors`, `src/physics` | acting, walking, hands, IK; ragdolls, props, puppets |
| `src/scene`, `src/world` | materials, geometry, lights, set pieces; weather, crowds, real places |
| `src/render`, `src/qa` | renderer, camera, post-processing; the automatic checks |
| `src/video`, `src/{Video,composition}.jsx`, `src/timeline.js` | the Remotion layer: captions, sound, motion blur |
| `AGENTS.md` | which file does what, for people and coding agents |
| `demo/` | the Lab |
| `tools/` | generators, bakes, tests, QA, render |
| `sources/` | inputs of the bakes: generated motion, animation library |

Third-party assets keep their own licences (see `assets/CREDITS.txt`). Remotion needs a company licence for some commercial use.
