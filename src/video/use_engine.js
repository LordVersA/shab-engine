import { useEffect, useState } from 'react';
import { cancelRender, continueRender, delayRender, staticFile } from 'remotion';
import { init } from '../render/stage.js';

let engine; // shared across shots; one WebGL renderer for the whole video
const ready = new Set(); // sets that are built and loaded
export function useEngine(sets) {
	const [e, setE] = useState(sets.every(k => ready.has(k)) ? engine : undefined);
	useEffect(() => {
		if (e) return;
		const h = delayRender('three.js sets');
		init(staticFile('assets/'))
			.then(async x => {
				await x.need(sets);
				sets.forEach(k => ready.add(k));
				engine = x;
				setE(x);
				continueRender(h);
			})
			.catch(cancelRender);
	}, [e]);
	return e;
}
