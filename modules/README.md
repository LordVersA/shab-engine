# Modules

Parts of the engine that stand on their own. Each is a folder in this repository (not a git submodule):

    modules/<name>/
      package.json      name "@shab/<name>", "exports": "./src/index.js", "shab": { "uses": [other modules] }
      src/index.js      the only way in, for the engine and for other modules
      test/*.test.mjs   run by `npm run test:modules`
      tools/            optional
      README.md

Rules, checked by `tools/test/modules_test.mjs`:

1. `src/` imports its own files, `three` / the packages in its `peerDependencies`, and `modules/<other>/src/index.js` for the modules listed in `shab.uses`. Never `engine/src`: what it needs from the engine is passed in.
2. The engine, the demo and the episodes import `modules/<name>/src/index.js`, nothing deeper.
3. `uses` has no circles.

To turn a part of `src/` into a module: move the files, pass in what it took from the engine, export through `index.js`, and leave a re-export in `src/index.js` so sets keep working.
