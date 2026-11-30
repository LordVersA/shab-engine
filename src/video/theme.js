import { staticFile } from 'remotion';

export const theme = { color: undefined, dir: 'rtl' }; // set per video by <Video ep> (dir: 'ltr' for the English versions)

export const FONT = `@font-face{font-family:Vazirmatn;font-weight:500;src:url(${staticFile('fonts/vazirmatn-arabic-500-normal.woff2')})}
@font-face{font-family:Vazirmatn;font-weight:800;src:url(${staticFile('fonts/vazirmatn-arabic-800-normal.woff2')})}
${[500, 800].map(w => `@font-face{font-family:Vazirmatn;font-weight:${w};unicode-range:U+0000-024F,U+2000-206F,U+20AC,U+2122;src:url(${staticFile(`fonts/vazirmatn-latin-${w}-normal.woff2`)})}`).join('\n')}`; // Latin glyphs (English versions)
