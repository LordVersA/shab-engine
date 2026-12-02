// Runs the checker on qa_cases.js (and, with props.lab, on every Lab shot) and logs what it reports. Used by tools/test/qa_test.mjs.
import { useEffect } from 'react';
import { Composition, continueRender, delayRender, getInputProps, registerRoot, staticFile } from 'remotion';
import './air.js';
import './carry.js';
import './contact.js';
import './moments.js';
import './place.js';
import './kitchen.js';
import './rigtest.js';
import * as lab from './lab.js';
import { init } from '../src/index.js';
import { FONT } from '../src/video/theme.js';
import { SHOTS } from './qa_cases.js';

async function run() {
	const E = await init(staticFile('assets/')),
		{ only, lab: all } = getInputProps();
	for (const sh of all ? lab.timeline(30) : SHOTS.filter(s => !only || s.name.includes(only))) {
		await E.need([sh.set]);
		const t = performance.now(),
			{ qa } = E.scan(sh, 30, sh.from, true);
		console.log(
			'CASE ' +
				JSON.stringify({ name: sh.name || `${sh.set}/${sh.cam} ${sh.beat || ''} @${sh.from}`, ms: Math.round(performance.now() - t), qa })
		);
	}
}
const Runner = () => {
	useEffect(() => {
		const h = delayRender('qa');
		run()
			.catch(e => console.log('CASE ' + JSON.stringify({ error: e.stack })))
			.then(() => continueRender(h));
	}, []);
	return <style>{FONT}</style>;
};
registerRoot(() => <Composition id="QA" component={Runner} width={64} height={64} fps={30} durationInFrames={1} />);
