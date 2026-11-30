import { D } from '../core/units.js';

// focal length (mm) -> vertical FOV: Super35 (24.9 mm) shot vertical for 9:16
export const LENS = mm => (2 * Math.atan(12.45 / mm)) / D,
	MM = fov => 12.45 / Math.tan((fov * D) / 2);
