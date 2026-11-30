// In-scene labels: Video.jsx sets globalThis.LANG before init; every label goes through tr(). A video adds its translations: Object.assign(EN, { ... })

export const EN = {};
export const EN_MODE = () => globalThis.LANG === 'en';
export const tr = s => (EN_MODE() && EN[s]) || s;
