// Values that exist only after init(). Live bindings: import them and read them when building a set, never at module load.
export let BASE = 'assets/'; // public/assets, set by init
export let ENV, ENV_DAY, ENV_NIGHT, ENV_SKY; // ENV_SKY: ENV_DAY without the sun disc, for blurred sky backgrounds
export const SETS = {}; // name -> built set
export const setBase = b => {
	BASE = b;
};
export const setEnv = e => {
	({ ENV, ENV_DAY, ENV_NIGHT, ENV_SKY } = e);
};
