// Visual parameters of the page. Physics parameters are in src/tune.blood, shader parameters in web/shaders/tune.glsl.
/* eslint-disable no-unused-vars */
// Jelly colors by shape: pudding, big cube, bear, donut, sphere, small cube.
const TINTS = [
  [0.98, 0.72, 0.16], [0.56, 0.24, 0.78], [0.92, 0.09, 0.13], [0.36, 0.82, 0.18], [1.0, 0.43, 0.07], [0.12, 0.48, 0.95],
];
// Radius of the soft occlusion under each shape.
const RADII = [0.72, 0.72, 0.62, 0.66, 0.52, 0.42];
const BLOCK_HALF = [0.34, 0.26, 0.34];
const LIGHT_MAP_SIZE = 1024;
const MAX_DPR = 1.5;
const MAX_PIXELS = 1920 * 1200;
// Size of a lattice cell and of a render surface cell, on a desktop and on a touch device.
const CELLS = { desktop: [0.21, 0.065], touch: [0.3, 0.09] };
