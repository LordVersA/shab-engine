// The engine on its own: composition "Lab" shows every feature, no video needed (npm run studio).
import { comp } from '../src/composition.jsx';
import './rigtest.js';
import './air.js';
import './carry.js';
import './contact.js';
import './moments.js';
import './place.js';
import './kitchen.js';
import * as lab from './lab.js';
import { OVERLAYS } from '../src/video/overlays.js';

OVERLAYS.bars = ({ p, color }) => (
	<div style={{ position: 'absolute', left: 0, bottom: 0, height: 24, width: `${p * 100}%`, background: color }} />
);
export const Root = () => <>{comp('Lab', lab)}</>;
