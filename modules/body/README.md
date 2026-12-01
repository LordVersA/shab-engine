# body

Measures how a drawn body meets things: seats found on a prop's mesh, skin against surfaces, hands laid on them.

- `skin.js` the skin of any bones where it is now. `relief.js` a surface seen from one side (gap, depth), plain distance and depth inside a closed shell.
- `seat.js` where one sits on a prop: height, edges, backrest. `palm.js` a hand on a surface (`curl`) or round something (`wrap`).

Used by `src/actors/sit.js`, `lay.js`, `touching.js`, `dent.js` and checked by `src/qa/contact.js`. Examples: `demo/contact.js`.
