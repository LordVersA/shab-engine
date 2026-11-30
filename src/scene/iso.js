import { D } from '../core/units.js';
import { v3 } from '../core/util.js';

export const isoDir = (yaw, elev) => v3(Math.sin(yaw * D) * Math.cos(elev * D), Math.sin(elev * D), Math.cos(yaw * D) * Math.cos(elev * D));
// screen axes on the ground for the default 45° yaw: up-screen and right-screen
export const UP = v3(-Math.SQRT1_2, 0, -Math.SQRT1_2),
	RIGHT = v3(Math.SQRT1_2, 0, -Math.SQRT1_2);
export const at = (u, r, y = 0) => [UP.x * u + RIGHT.x * r, y, UP.z * u + RIGHT.z * r];
