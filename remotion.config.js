import { Config } from '@remotion/cli/config';
Config.setEntryPoint('demo/index.jsx');
Config.setChromiumOpenGlRenderer('angle'); // real GPU WebGL for the three.js sets
Config.setConcurrency(1);                  // one heavy WebGL context at a time
