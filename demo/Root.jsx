// The engine on its own: composition "Lab" shows every feature, no video needed (npm run studio).
import { comp } from '../src/composition.jsx';
import './rigtest.js';
import './air.js';
import './moments.js';
import './place.js';
import * as lab from './lab.js';
export const Root = () => <>{comp('Lab', lab)}</>;
