// The gas on the GPU: a grid of velocity, temperature, fuel, oxygen, smoke, vapour and colour, stored
// as horizontal slices side by side in flat textures. Blood gives the sources; the shaders do the rest.
//
// Advection is semi-Lagrangian with a MacCormack correction, then vorticity confinement and a pressure
// projection whose target divergence carries the expansion of the burning gas (after Nguyen, Fedkiw
// and Jensen 2002). Combustion is the one-step reaction of Fire-X (Wrede et al. 2025, Eqs. 5 to 7):
// an Arrhenius rate, heat per unit of fuel, oxygen taken by the stoichiometric share.
const WIDE = 6.4;
const TALL = 9.6;
const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
`;
const FULL_VS = `${HEAD}
out vec2 vUv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

function glProgram(gl, vs, fs) {
  const compile = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(`${gl.getShaderInfoLog(shader)}\n${source.split('\n').slice(0, 3).join(' ')}`);
    return shader;
  };
  const program = gl.createProgram();
  gl.attachShader(program, compile(gl.VERTEX_SHADER, vs));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  const places = new Map();
  const at = (name) => {
    if (!places.has(name)) places.set(name, gl.getUniformLocation(program, name));
    return places.get(name);
  };
  return { program, at };
}

function glTexture(gl, format, width, height, filter = gl.LINEAR) {
  const t = gl.createTexture();
  gl.activeTexture(gl.TEXTURE15);
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texStorage2D(gl.TEXTURE_2D, 1, format, width, height);
  for (const [key, value] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) {
    gl.texParameteri(gl.TEXTURE_2D, key, value);
  }
  return t;
}

function glTarget(gl, textures, depth) {
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  textures.forEach((t, k) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + k, gl.TEXTURE_2D, t, 0));
  if (depth) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
  gl.drawBuffers(textures.length ? textures.map((_, k) => gl.COLOR_ATTACHMENT0 + k) : [gl.NONE]);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('framebuffer');
  return fbo;
}

// Reads a float target back with no stall.
function glReader(gl, width, height) {
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
  gl.bufferData(gl.PIXEL_PACK_BUFFER, width * height * 16, gl.DYNAMIC_COPY);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  let fence = null;
  const data = new Float32Array(width * height * 4);
  return {
    data,
    get busy() { return fence !== null; },
    start(fbo) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fbo);
      gl.readBuffer(gl.COLOR_ATTACHMENT0);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.FLOAT, 0);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
    },
    poll() {
      if (!fence || gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED) return false;
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, data);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.deleteSync(fence);
      fence = null;
      return true;
    },
  };
}

// The layout of a grid of nx x ny x nz cells: ny slices of nx x nz, `cols` to a row.
function atlas(nx, ny, nz) {
  const cols = Math.ceil(Math.sqrt(ny * nz / nx));
  const rows = Math.ceil(ny / cols);
  return { nx, ny, nz, cols, width: nx * cols, height: nz * rows };
}

// GLSL that addresses a grid in a flat texture.
const gridGlsl = (g) => `
const ivec3 N = ivec3(${g.nx}, ${g.ny}, ${g.nz});
const int COLS = ${g.cols};
const vec2 ATLAS = vec2(${g.width}.0, ${g.height}.0);
const float CELL = ${(WIDE / g.nx).toFixed(6)};
ivec2 texel(ivec3 c) { return ivec2((c.y % COLS) * N.x + c.x, (c.y / COLS) * N.z + c.z); }
ivec3 cellOf(vec2 frag) {
  ivec2 p = ivec2(frag);
  return ivec3(p.x % N.x, (p.y / N.z) * COLS + p.x / N.x, p.y % N.z);
}
vec4 fetch(sampler2D t, ivec3 c) { return texelFetch(t, texel(clamp(c, ivec3(0), N - 1)), 0); }
vec4 slice(sampler2D t, int y, vec2 xz) {
  vec2 o = vec2((y % COLS) * N.x, (y / COLS) * N.z);
  return texture(t, (o + xz) / ATLAS);
}
// p in cells: the centre of cell c is c + 0.5.
vec4 sampleGrid(sampler2D t, vec3 p) {
  vec2 xz = clamp(p.xz, vec2(0.5), vec2(N.xz) - 0.5);
  float y = clamp(p.y - 0.5, 0.0, float(N.y - 1));
  int y0 = int(y);
  return mix(slice(t, y0, xz), slice(t, min(y0 + 1, N.y - 1), xz), y - float(y0));
}
bool outside(vec3 p) { return p.x < 0.0 || p.z < 0.0 || p.x > float(N.x) || p.z > float(N.z) || p.y > float(N.y); }
`;

function createGas(gl, size, maxSources, maxPieces) {
  if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('float targets');
  gl.getExtension('OES_texture_float_linear');
  const grid = atlas(size.nx, size.ny, size.nz);
  const coarse = atlas(32, 48, 32);
  const G = gridGlsl(grid);
  const { width, height } = grid;
  const make = (format = gl.RGBA16F) => glTexture(gl, format, width, height);
  // Velocity; temperature, fuel, oxygen, smoke; vapour and burning rate; colour and inert gas.
  const state = [0, 1].map(() => [make(), make(), make(), make()]);
  const forward = [make(), make(), make(), make()];
  const sourcesTex = [make(), make(), make()];
  const curl = make();
  const div = make(gl.R32F);
  const pressure = [make(gl.R32F), make(gl.R32F)];
  const fbo = {
    state: state.map((s) => glTarget(gl, s)),
    forward: glTarget(gl, forward),
    sources: glTarget(gl, sourcesTex),
    curl: glTarget(gl, [curl]),
    div: glTarget(gl, [div]),
    pressure: pressure.map((t) => glTarget(gl, [t])),
    velocity: state.map((s) => glTarget(gl, [s[0]])),
  };
  const probeIn = glTexture(gl, gl.RGBA32F, maxPieces, 1, gl.NEAREST);
  const probeOut = glTexture(gl, gl.RGBA32F, maxPieces, 1, gl.NEAREST);
  const coarseTex = glTexture(gl, gl.RGBA32F, coarse.width, coarse.height, gl.NEAREST);
  const sumTex = glTexture(gl, gl.RGBA32F, grid.cols, Math.ceil(grid.ny / grid.cols), gl.NEAREST);
  const probeFbo = glTarget(gl, [probeOut]);
  const coarseFbo = glTarget(gl, [coarseTex]);
  const sumFbo = glTarget(gl, [sumTex]);
  const probes = glReader(gl, maxPieces, 1);
  const coarseRead = glReader(gl, coarse.width, coarse.height);
  // Temperature, velocity: the copy that Blood reads, in the order of its own cells.
  const coarseData = new Float32Array(32 * 48 * 32 * 4);
  for (let k = 0; k < coarseData.length; k += 4) coarseData[k] = 288;

  const sampler = (names) => (p) => names.forEach((n, k) => gl.uniform1i(p.at(n), k));
  const program = (fs, names, vs = FULL_VS) => {
    const p = glProgram(gl, vs, fs);
    gl.useProgram(p.program);
    sampler(names)(p);
    return p;
  };

  // Each source is drawn once for each slice it may touch.
  const SLICES = 2 * Math.ceil(0.5 / (WIDE / grid.nx)) + 1;
  const splat = program(`${HEAD}${G}
in vec3 vAt;
flat in vec4 vPlace, vGive, vColour, vPush;
layout(location = 0) out vec4 E0;
layout(location = 1) out vec4 E1;
layout(location = 2) out vec4 E2;
void main() {
  float d = length(vAt - vPlace.xyz);
  float r = vPlace.w;
  float soft = 1.0 - smoothstep(r * 0.7, r + CELL * 1.5, d);
  if (soft <= 0.0) discard;
  // Gas is given off at the skin; the body itself stops the flow.
  E0 = vec4(vGive.x * soft, vGive.y * soft, vGive.z * soft, vGive.w * (d < r * 0.65 ? 1.0 : 0.0));
  E1 = vec4(vColour.x, vColour.yzw * vColour.x + vColour.yzw) * soft;
  E2 = vec4(vPush.xyz * soft, vPush.w * soft);
}`, [], `${HEAD}${G}
layout(location = 0) in vec4 aPlace;
layout(location = 1) in vec4 aGive;
layout(location = 2) in vec4 aColour;
layout(location = 3) in vec4 aPush;
out vec3 vAt;
flat out vec4 vPlace, vGive, vColour, vPush;
void main() {
  vec3 centre = vec3(aPlace.x + ${(WIDE / 2).toFixed(2)}, aPlace.y, aPlace.z + ${(WIDE / 2).toFixed(2)});
  int j = int(centre.y / CELL) + gl_InstanceID % ${SLICES} - ${(SLICES - 1) / 2};
  float reach = aPlace.w + CELL * 2.0;
  vec2 corner = vec2(gl_VertexID & 1, (gl_VertexID >> 1) & 1) * 2.0 - 1.0;
  vec2 xz = centre.xz + corner * reach;
  float y = (float(j) + 0.5) * CELL;
  vPlace = vec4(centre, aPlace.w); vGive = aGive; vColour = aColour; vPush = aPush;
  vAt = vec3(xz.x, y, xz.y);
  if (j < 0 || j >= N.y || abs(y - centre.y) > reach) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec2 o = vec2((j % COLS) * N.x, (j / COLS) * N.z);
  vec2 at = clamp(xz / CELL, vec2(0.0), vec2(N.xz));
  vAt.xz = at * CELL;
  gl_Position = vec4((o + at) / ATLAS * 2.0 - 1.0, 0.0, 1.0);
}`);

  const ADVECT_HEAD = `${HEAD}${G}
uniform sampler2D uV, uS, uQ, uC;
uniform float uDt;
vec4 ambientS = vec4(288.0, 0.0, uOxygen, 0.0);
`;
  const advect = program(`${HEAD}${G}
uniform sampler2D uV, uS, uQ, uC;
uniform float uDt, uOxygen, uSign;
uniform vec3 uWind;
layout(location = 0) out vec4 V;
layout(location = 1) out vec4 S;
layout(location = 2) out vec4 Q;
layout(location = 3) out vec4 C;
void main() {
  vec3 p = vec3(cellOf(gl_FragCoord.xy)) + 0.5;
  vec3 mid = p - uSign * fetch(uV, ivec3(p)).xyz * uDt / CELL * 0.5;
  vec3 from = p - uSign * sampleGrid(uV, mid).xyz * uDt / CELL;
  if (outside(from)) {
    V = vec4(uWind, 0.0); S = vec4(288.0, 0.0, uOxygen, 0.0); Q = vec4(0.0); C = vec4(0.0);
    return;
  }
  V = sampleGrid(uV, from); S = sampleGrid(uS, from); Q = sampleGrid(uQ, from); C = sampleGrid(uC, from);
}`, ['uV', 'uS', 'uQ', 'uC']);
  // MacCormack: take back half of the error of the round trip, inside the range of the source cells.
  const correct = program(`${HEAD}${G}
uniform sampler2D uV, uS, uQ, uC, uV1, uS1, uQ1, uC1;
uniform float uDt;
layout(location = 0) out vec4 V;
layout(location = 1) out vec4 S;
layout(location = 2) out vec4 Q;
layout(location = 3) out vec4 C;
vec4 fix_(sampler2D old, sampler2D ahead, ivec3 c, vec3 from, vec3 to) {
  vec4 a = fetch(ahead, c);
  vec4 value = a + 0.5 * (fetch(old, c) - sampleGrid(ahead, to));
  ivec3 o = ivec3(floor(from - 0.5));
  vec4 low = vec4(1e9), high = vec4(-1e9);
  for (int k = 0; k < 8; k++) {
    vec4 s = fetch(old, o + ivec3(k & 1, (k >> 1) & 1, k >> 2));
    low = min(low, s); high = max(high, s);
  }
  return clamp(value, min(low, a), max(high, a));
}
void main() {
  ivec3 c = cellOf(gl_FragCoord.xy);
  vec3 p = vec3(c) + 0.5;
  vec3 v = fetch(uV, c).xyz * uDt / CELL;
  vec3 from = p - v, to = p + v;
  V = fix_(uV, uV1, c, from, to); S = fix_(uS, uS1, c, from, to);
  Q = fix_(uQ, uQ1, c, from, to); C = fix_(uC, uC1, c, from, to);
}`, ['uV', 'uS', 'uQ', 'uC', 'uV1', 'uS1', 'uQ1', 'uC1']);

  const react = program(`${HEAD}${G}
uniform sampler2D uV, uS, uQ, uC, uE0, uE1, uE2;
uniform float uDt, uOxygen, uOpen;
uniform vec3 uWind;
layout(location = 0) out vec4 V;
layout(location = 1) out vec4 S;
layout(location = 2) out vec4 Q;
layout(location = 3) out vec4 C;
const float OXYGEN_PER_FUEL = 2.0, HEAT = 14000.0;
void main() {
  ivec3 c = cellOf(gl_FragCoord.xy);
  vec3 v = fetch(uV, c).xyz;
  vec4 s = fetch(uS, c), q = fetch(uQ, c), k = fetch(uC, c);
  vec4 e0 = fetch(uE0, c), e1 = fetch(uE1, c), e2 = fetch(uE2, c);
  float T = s.r, fuel = s.g, oxygen = s.b, smoke = s.a, vapour = q.r;
  // What the sources give.
  fuel = max(fuel, min(fuel + e0.r * uDt * 0.1, 0.18));
  T += e0.g > 0.0 ? min(e0.g * uDt, max(1300.0 - T, 0.0)) : e0.g * uDt;
  vapour += e0.b * uDt;
  smoke += e1.r * uDt * 0.03;
  if (e1.g + e1.b + e1.a > 0.0) k.rgb = mix(k.rgb, clamp(e1.gba, 0.0, 1.0), min(uDt * 12.0, 1.0));
  k.a = min(k.a + e2.a * uDt, 1.0);
  v = mix(v, e2.xyz, min(length(e2.xyz) * uDt * 0.8, 0.85) * step(0.01, length(e2.xyz)));
  // Vapour and carbon dioxide push the air out of the cell.
  float inert = clamp(vapour * 0.35 + k.a, 0.0, 1.0);
  oxygen = min(oxygen, uOxygen * (1.0 - inert * 0.85));
  // One-step reaction.
  float rate = 3.0e6 * exp(-7600.0 / max(T, 250.0));
  float burnt = min(fuel, oxygen / OXYGEN_PER_FUEL) * (1.0 - exp(-min(rate, 4.5) * uDt));
  fuel -= burnt;
  oxygen -= burnt * OXYGEN_PER_FUEL;
  T += burnt * HEAT * (1.0 - 0.35 * clamp(vapour, 0.0, 1.0));
  // Starved fuel makes soot.
  float starved = 1.0 - clamp(oxygen / 0.12, 0.0, 1.0);
  smoke += burnt * (0.4 + starved * 1.2);
  float burning = mix(q.g, burnt / uDt, 0.5);
  // Radiation: a hot cell loses with the fourth power; soot radiates more.
  float hot = T * 0.001;
  T -= min(T - 288.0, uDt * (240.0 + 160.0 * min(smoke, 1.0)) * max(hot * hot * hot * hot - 0.007, 0.0));
  T += (288.0 - T) * min(uDt * 0.35, 1.0);
  T = clamp(T, 200.0, 2400.0);
  // Air comes back from the open sides.
  oxygen += (uOxygen * (1.0 - inert) - oxygen) * min(uDt * (burnt > 0.0 ? 0.25 : 1.1), 1.0) * uOpen;
  fuel *= exp(-uDt * (T < 700.0 ? 1.6 : 0.25));
  smoke *= exp(-uDt * 0.32);
  vapour *= exp(-uDt * 0.8);
  k.rgb *= exp(-uDt * 2.5);
  k.a *= exp(-uDt * 0.9);
  // Buoyancy of the hot gas, weight of the soot, and the wind.
  v.y += uDt * (5.5 * clamp((T - 288.0) / 288.0, 0.0, 5.0) - 0.8 * smoke + 0.9 * vapour);
  v += (uWind - v) * min(uDt * (0.12 + 0.1 * smoothstep(1.0, 3.0, float(c.y) * CELL)), 1.0);
  v *= min(1.0, 9.0 / max(length(v), 0.001));
  if (e0.a > 0.5) v = vec3(0.0);
  V = vec4(v, 0.0);
  S = vec4(T, max(fuel, 0.0), max(oxygen, 0.0), min(smoke, 1.6));
  Q = vec4(min(vapour, 2.0), burning, 0.0, 0.0);
  C = k;
}`, ['uV', 'uS', 'uQ', 'uC', 'uE0', 'uE1', 'uE2']);

  const curlPass = program(`${HEAD}${G}
uniform sampler2D uV;
out vec4 w;
void main() {
  ivec3 c = cellOf(gl_FragCoord.xy);
  vec3 xp = fetch(uV, c + ivec3(1, 0, 0)).xyz, xm = fetch(uV, c - ivec3(1, 0, 0)).xyz;
  vec3 yp = fetch(uV, c + ivec3(0, 1, 0)).xyz, ym = fetch(uV, c - ivec3(0, 1, 0)).xyz;
  vec3 zp = fetch(uV, c + ivec3(0, 0, 1)).xyz, zm = fetch(uV, c - ivec3(0, 0, 1)).xyz;
  vec3 curl = vec3((yp.z - ym.z) - (zp.y - zm.y), (zp.x - zm.x) - (xp.z - xm.z), (xp.y - xm.y) - (yp.x - ym.x)) / (2.0 * CELL);
  w = vec4(curl, length(curl));
}`, ['uV']);
  // Vorticity confinement, and the divergence that the projection has to reach.
  const confine = program(`${HEAD}${G}
uniform sampler2D uV, uW, uS;
uniform float uDt, uStrength;
out vec4 V;
void main() {
  ivec3 c = cellOf(gl_FragCoord.xy);
  vec3 v = fetch(uV, c).xyz;
  vec4 w = fetch(uW, c);
  vec3 grad = vec3(fetch(uW, c + ivec3(1, 0, 0)).a - fetch(uW, c - ivec3(1, 0, 0)).a,
                   fetch(uW, c + ivec3(0, 1, 0)).a - fetch(uW, c - ivec3(0, 1, 0)).a,
                   fetch(uW, c + ivec3(0, 0, 1)).a - fetch(uW, c - ivec3(0, 0, 1)).a);
  float T = fetch(uS, c).r;
  if (length(grad) > 1e-5) v += uDt * uStrength * CELL * cross(normalize(grad), w.xyz) * (0.35 + smoothstep(320.0, 900.0, T));
  V = vec4(v, 0.0);
}`, ['uV', 'uW', 'uS']);
  const divergence = program(`${HEAD}${G}
uniform sampler2D uV, uQ, uS, uE0;
out vec4 d;
vec3 face(ivec3 c, vec3 here) { return fetch(uE0, c).a > 0.5 ? vec3(0.0) : (c.y < 0 ? vec3(0.0) : fetch(uV, c).xyz); }
void main() {
  ivec3 c = cellOf(gl_FragCoord.xy);
  vec3 here = fetch(uV, c).xyz;
  float div = (face(c + ivec3(1, 0, 0), here).x - face(c - ivec3(1, 0, 0), here).x
    + face(c + ivec3(0, 1, 0), here).y - face(c - ivec3(0, 1, 0), here).y
    + face(c + ivec3(0, 0, 1), here).z - face(c - ivec3(0, 0, 1), here).z) / (2.0 * CELL);
  // Burning gas swells: heat release over the temperature.
  float swell = fetch(uQ, c).g * 17000.0 / max(fetch(uS, c).r, 288.0) * 0.22 + fetch(uE0, c).b * 0.25;
  d = vec4(div - min(swell, 14.0));
}`, ['uV', 'uQ', 'uS', 'uE0']);
  const jacobi = program(`${HEAD}${G}
uniform sampler2D uP, uD, uE0;
out vec4 p;
float at_(ivec3 c, float here) {
  // Open sides and top hold the pressure of the air; the ground and solids do not let it through.
  if (c.x < 0 || c.z < 0 || c.x >= N.x || c.z >= N.z || c.y >= N.y) return 0.0;
  if (c.y < 0 || fetch(uE0, c).a > 0.5) return here;
  return fetch(uP, c).r;
}
void main() {
  ivec3 c = cellOf(gl_FragCoord.xy);
  float here = fetch(uP, c).r;
  // Plain Jacobi: relaxing further makes it diverge.
  float sum = at_(c + ivec3(1, 0, 0), here) + at_(c - ivec3(1, 0, 0), here) + at_(c + ivec3(0, 1, 0), here)
    + at_(c - ivec3(0, 1, 0), here) + at_(c + ivec3(0, 0, 1), here) + at_(c - ivec3(0, 0, 1), here);
  p = vec4((sum - fetch(uD, c).r * CELL * CELL) / 6.0);
}`, ['uP', 'uD', 'uE0']);
  const project = program(`${HEAD}${G}
uniform sampler2D uV, uP, uE0;
out vec4 V;
float at_(ivec3 c, float here) {
  if (c.x < 0 || c.z < 0 || c.x >= N.x || c.z >= N.z || c.y >= N.y) return 0.0;
  if (c.y < 0 || fetch(uE0, c).a > 0.5) return here;
  return fetch(uP, c).r;
}
void main() {
  ivec3 c = cellOf(gl_FragCoord.xy);
  if (fetch(uE0, c).a > 0.5) { V = vec4(0.0); return; }
  float here = fetch(uP, c).r;
  vec3 v = fetch(uV, c).xyz - vec3(at_(c + ivec3(1, 0, 0), here) - at_(c - ivec3(1, 0, 0), here),
    at_(c + ivec3(0, 1, 0), here) - at_(c - ivec3(0, 1, 0), here),
    at_(c + ivec3(0, 0, 1), here) - at_(c - ivec3(0, 0, 1), here)) / (2.0 * CELL);
  if (c.y == 0) v.y = max(v.y, 0.0);
  V = vec4(v, 0.0);
}`, ['uV', 'uP', 'uE0']);

  // Per piece: the hottest gas at its skin and the mean oxygen there.
  const probe = program(`${HEAD}${G}
uniform sampler2D uAt, uS;
out vec4 value;
void main() {
  vec4 piece = texelFetch(uAt, ivec2(gl_FragCoord.xy), 0);
  vec3 p = vec3(piece.x + ${(WIDE / 2).toFixed(2)}, piece.y, piece.z + ${(WIDE / 2).toFixed(2)}) / CELL;
  if (outside(p)) { value = vec4(288.0, 0.23, 0.0, 0.0); return; }
  float reach = piece.w / CELL + 1.2;
  float T = 0.0, oxygen = 0.0, mean = 0.0;
  for (int k = 0; k < 7; k++) {
    vec3 o = k == 6 ? vec3(0.0, reach * 2.0, 0.0) : vec3(0.0);
    if (k < 6) o[k / 2] = (k & 1) == 0 ? reach : -reach;
    vec4 s = sampleGrid(uS, p + o);
    T = max(T, s.r); mean += s.r; oxygen += s.b;
  }
  value = vec4(mix(mean / 7.0, T, 0.45), oxygen / 7.0, 0.0, 0.0);
}`, ['uAt', 'uS']);
  const C = gridGlsl(coarse).replace(/const ivec3 N/, 'const ivec3 M').replace(/const int COLS/, 'const int MC');
  const shrink = program(`${HEAD}
uniform sampler2D uS, uV;
const ivec3 N = ivec3(${grid.nx}, ${grid.ny}, ${grid.nz});
const int COLS = ${grid.cols};
ivec2 texel(ivec3 c) { return ivec2((c.y % COLS) * N.x + c.x, (c.y / COLS) * N.z + c.z); }
out vec4 value;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  ivec3 m = ivec3(p.x % ${coarse.nx}, (p.y / ${coarse.nz}) * ${coarse.cols} + p.x / ${coarse.nx}, p.y % ${coarse.nz});
  if (m.y >= ${coarse.ny}) { value = vec4(288.0, 0.0, 0.0, 0.0); return; }
  ivec3 step_ = N / ivec3(${coarse.nx}, ${coarse.ny}, ${coarse.nz});
  float T = 0.0;
  vec3 v = vec3(0.0);
  for (int k = 0; k < 8; k++) {
    ivec3 c = m * step_ + ivec3(k & 1, (k >> 1) & 1, k >> 2) * (step_ / 2) + step_ / 4;
    T = max(T, texelFetch(uS, texel(c), 0).r);
    v += texelFetch(uV, texel(c), 0).xyz;
  }
  value = vec4(T, v / 8.0);
}`, ['uS', 'uV']);
  // For the tests: the sums of each slice.
  const sums = program(`${HEAD}${G}
uniform sampler2D uS, uQ, uV;
uniform int uWhat;
out vec4 total;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  int y = p.y * COLS + p.x;
  total = vec4(0.0);
  if (y >= N.y) return;
  for (int k = 0; k < N.z; k++) for (int i = 0; i < N.x; i++) {
    vec4 s = texelFetch(uS, texel(ivec3(i, y, k)), 0);
    if (uWhat == 0) { total.r += s.r - 288.0; total.g += s.g; total.b += s.b; total.a += any(isnan(s)) || any(isnan(texelFetch(uV, texel(ivec3(i, y, k)), 0))) ? 1.0 : 0.0; }
    else { total.r += texelFetch(uQ, texel(ivec3(i, y, k)), 0).g; total.g = max(total.g, s.r); }
  }
}`, ['uS', 'uQ', 'uV']);

  const sourceBuffer = gl.createBuffer();
  const sourceVao = gl.createVertexArray();
  gl.bindVertexArray(sourceVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, sourceBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, maxSources * 64, gl.DYNAMIC_DRAW);
  for (let k = 0; k < 4; k++) {
    gl.enableVertexAttribArray(k);
    gl.vertexAttribPointer(k, 4, gl.FLOAT, false, 64, k * 16);
    gl.vertexAttribDivisor(k, SLICES);
  }
  gl.bindVertexArray(null);
  const empty = gl.createVertexArray();

  let now = 0;
  const bind = (textures) => {
    for (let k = 0; k < 8; k++) {
      gl.activeTexture(gl.TEXTURE0 + k);
      gl.bindTexture(gl.TEXTURE_2D, textures[k] ?? null);
    }
  };
  const use = (p, target, textures, w = width, h = height) => {
    bind(textures);
    gl.useProgram(p.program);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.viewport(0, 0, w, h);
  };
  const full = () => { gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3); };
  const prepare = () => {
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.SCISSOR_TEST);
  };
  const clear = (target, ...values) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    values.forEach((v, k) => gl.clearBufferfv(gl.COLOR, k, v));
  };
  const zero = [0, 0, 0, 0];
  const air = { oxygen: 0.233, open: 1, wind: [0, 0, 0], vorticity: 12, iterations: 30 };

  function reset() {
    now = 0;
    for (const t of [...fbo.state, fbo.forward]) clear(t, zero, [288, 0, air.oxygen, 0], zero, zero);
    for (const t of fbo.pressure) clear(t, zero);
    coarseData.fill(0);
    for (let k = 0; k < coarseData.length; k += 4) coarseData[k] = 288;
  }
  reset();

  return {
    grid, coarse, air, coarseData, probes,
    get textures() { return state[now]; },
    reset,
    step(dt, sourceData, count) {
      prepare();
      gl.bindBuffer(gl.ARRAY_BUFFER, sourceBuffer);
      if (count) gl.bufferSubData(gl.ARRAY_BUFFER, 0, sourceData.subarray(0, count * 16));
      bind([]);
      clear(fbo.sources, zero, zero, zero);
      if (count) {
        gl.useProgram(splat.program);
        gl.viewport(0, 0, width, height);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.bindVertexArray(sourceVao);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count * SLICES);
        gl.disable(gl.BLEND);
      }
      const [v, s, q, c] = state[now];
      use(advect, fbo.forward, [v, s, q, c]);
      gl.uniform1f(advect.at('uDt'), dt);
      gl.uniform1f(advect.at('uOxygen'), air.oxygen);
      gl.uniform1f(advect.at('uSign'), 1);
      gl.uniform3fv(advect.at('uWind'), air.wind);
      full();
      use(correct, fbo.state[1 - now], [v, s, q, c, ...forward]);
      gl.uniform1f(correct.at('uDt'), dt);
      full();
      now = 1 - now;
      // The sources and the reaction, from the carried state into the other side.
      const [v1, s1, q1, c1] = state[now];
      use(react, fbo.state[1 - now], [v1, s1, q1, c1, ...sourcesTex]);
      gl.uniform1f(react.at('uDt'), dt);
      gl.uniform1f(react.at('uOxygen'), air.oxygen);
      gl.uniform1f(react.at('uOpen'), air.open);
      gl.uniform3fv(react.at('uWind'), air.wind);
      full();
      now = 1 - now;
      use(curlPass, fbo.curl, [state[now][0]]);
      full();
      use(confine, fbo.velocity[1 - now], [state[now][0], curl, state[now][1]]);
      gl.uniform1f(confine.at('uDt'), dt);
      gl.uniform1f(confine.at('uStrength'), air.vorticity);
      full();
      // The confined velocity sits in the other side; the scalars stay here.
      const moved = state[1 - now][0];
      use(divergence, fbo.div, [moved, state[now][2], state[now][1], sourcesTex[0]]);
      full();
      let p = 0;
      for (let k = 0; k < air.iterations; k++) {
        use(jacobi, fbo.pressure[1 - p], [pressure[p], div, sourcesTex[0]]);
        full();
        p = 1 - p;
      }
      use(project, fbo.velocity[now], [moved, pressure[p], sourcesTex[0]]);
      full();
    },
    // Asks for the gas at the pieces and for the small copy; takes what has arrived.
    exchange(places, count) {
      prepare();
      const got = { probes: probes.poll() };
      if (coarseRead.poll()) {
        for (let y = 0; y < coarse.ny; y++) {
          const ox = (y % coarse.cols) * coarse.nx;
          const oy = Math.floor(y / coarse.cols) * coarse.nz;
          for (let z = 0; z < coarse.nz; z++) {
            const from = ((oy + z) * coarse.width + ox) * 4;
            coarseData.set(coarseRead.data.subarray(from, from + coarse.nx * 4), (y * coarse.nz + z) * coarse.nx * 4);
          }
        }
        got.coarse = true;
      }
      if (!probes.busy && count) {
        gl.activeTexture(gl.TEXTURE15);
        gl.bindTexture(gl.TEXTURE_2D, probeIn);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, count, 1, gl.RGBA, gl.FLOAT, places, 0);
        use(probe, probeFbo, [probeIn, state[now][1]], maxPieces, 1);
        full();
        probes.start(probeFbo);
      }
      if (!coarseRead.busy) {
        use(shrink, coarseFbo, [state[now][1], state[now][0]], coarse.width, coarse.height);
        full();
        coarseRead.start(coarseFbo);
      }
      return got;
    },
    // Slow sums over the whole grid, for the tests.
    measure() {
      prepare();
      const w = grid.cols;
      const h = Math.ceil(grid.ny / grid.cols);
      const out = { heat: 0, fuel: 0, oxygen: 0, nan: 0, burn: 0, hottest: 0 };
      for (const what of [0, 1]) {
        use(sums, sumFbo, [state[now][1], state[now][2], state[now][0]], w, h);
        gl.uniform1i(sums.at('uWhat'), what);
        full();
        const data = new Float32Array(w * h * 4);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.FLOAT, data);
        for (let k = 0; k < data.length; k += 4) {
          if (what === 0) { out.heat += data[k]; out.fuel += data[k + 1]; out.oxygen += data[k + 2]; out.nan += data[k + 3]; }
          else { out.burn += data[k]; out.hottest = Math.max(out.hottest, data[k + 1]); }
        }
      }
      return out;
    },
  };
}
