// The scheme of src/solver.blood as WebGL2 passes, for grids that the workers cannot step in real time.
// Each step: advect, face flux, outflow limit, height, velocity and foam, and the column of the fall ring.
// Each face flux is written once and read by the two cells that share it, so that no water is made.
const GPU_BLOCK = 32;

// Quads of BLOCK x BLOCK cells. A block with no water in or beside it is not drawn.
const GPU_VS = `${HEAD}
uniform sampler2D uOcc;
uniform ivec2 uSize;
uniform int uCull, uLip;
uniform float uCell;
void main() {
  ivec2 blocks = uSize / ${GPU_BLOCK};
  ivec2 b = ivec2(gl_InstanceID % blocks.x, gl_InstanceID / blocks.x);
  bool live = uCull == 0;
  for (int j = -1; j <= 1 && !live; j++) for (int i = -1; i <= 1; i++) {
    if (texelFetch(uOcc, clamp(b + ivec2(i, j), ivec2(0), blocks - 1), 0).r > 0.5) { live = true; break; }
  }
  // Where the fall lands, water arrives with no wet neighbour.
  float x = float(b.x * ${GPU_BLOCK}) * uCell, z = float(b.y * ${GPU_BLOCK}) * uCell;
  if (x > 116.0 && x < 128.0 && z > 52.0 && z < 76.0) live = true;
  vec2 corner = vec2((gl_VertexID & 1), (gl_VertexID >> 1) & 1);
  vec2 at = (vec2(b) + corner) * float(${GPU_BLOCK}) / vec2(uSize);
  gl_Position = live ? vec4(at * 2.0 - 1.0, 0.0, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;

const GPU_HEAD = `${HEAD}
uniform ivec2 uSize;
uniform float uDt, uCell, uOpening;
uniform int uGateCol, uLipCol, uSlot, uSpread, uFirst;
const float G = 9.81, EPS = 0.0005, UMAX = 11.0, MANNING2 = 0.0009, SILL = 22.0, GATE_Z = 55.0, GATE_HALF = 2.4;
ivec2 keep(ivec2 c) { return clamp(c, ivec2(0), uSize - 1); }
bool border(ivec2 c) { return c.x <= 0 || c.y <= 0 || c.x >= uSize.x - 1 || c.y >= uSize.y - 1; }
bool gateRow(int j) { return abs((float(j) + 0.5) * uCell - GATE_Z) < GATE_HALF; }
`;

const GPU_PASSES = {
  // Semi-Lagrangian velocity, foam and mud. The weights come from the offset alone.
  advect: `${GPU_HEAD}
uniform sampler2D uS, uC;
out vec4 A;
vec4 at(sampler2D t, ivec2 c) { return texelFetch(t, keep(c), 0); }
float pick(sampler2D t, int channel, ivec2 c, vec2 off) {
  off = clamp(off, -0.999, 0.999);
  ivec2 o = c - ivec2(off.x < 0.0 ? 1 : 0, off.y < 0.0 ? 1 : 0);
  vec2 f = vec2(off.x < 0.0 ? off.x + 1.0 : off.x, off.y < 0.0 ? off.y + 1.0 : off.y);
  float a = mix(at(t, o)[channel], at(t, o + ivec2(1, 0))[channel], f.x);
  float b = mix(at(t, o + ivec2(0, 1))[channel], at(t, o + ivec2(1, 1))[channel], f.x);
  return mix(a, b, f.y);
}
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  A = vec4(0.0);
  if (border(c)) return;
  float r = uDt / uCell;
  vec4 s = at(uS, c), west = at(uS, c - ivec2(1, 0)), south = at(uS, c - ivec2(0, 1));
  float cv = (s.z + at(uS, c + ivec2(1, 0)).z + south.z + at(uS, c + ivec2(1, -1)).z) * 0.25;
  float cu = (s.y + west.y + at(uS, c + ivec2(0, 1)).y + at(uS, c + ivec2(-1, 1)).y) * 0.25;
  if (s.y != 0.0 || cv != 0.0 || west.y != 0.0) A.r = pick(uS, 1, c, -vec2(s.y, cv) * r);
  if (s.z != 0.0 || cu != 0.0 || south.z != 0.0) A.g = pick(uS, 2, c, -vec2(cu, s.z) * r);
  if (s.x > EPS) {
    vec2 m = vec2(s.y + west.y, s.z + south.z) * 0.5;
    A.b = pick(uC, 0, c, -m * r);
    A.a = pick(uC, 1, c, -m * r);
  }
}`,
  // The depth that each face carries, times its speed, and what goes over the lip.
  flux: `${GPU_HEAD}
uniform sampler2D uS, uA;
out vec4 F;
float depth(ivec2 c) { return texelFetch(uS, keep(c), 0).r; }
float carried(ivec2 d, float most) {
  float h = depth(d);
  if (h <= most) return h;
  float around = (depth(d - ivec2(1, 0)) + depth(d + ivec2(1, 0)) + depth(d - ivec2(0, 1)) + depth(d + ivec2(0, 1))) * 0.25;
  return max(h - max(around - most, 0.0), 0.0);
}
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  F = vec4(0.0);
  if (border(c)) return;
  float r = uDt / uCell, most = 2.0 * uCell / (G * uDt);
  vec4 s = texelFetch(uS, c, 0), a = texelFetch(uA, c, 0);
  bool gate = c.x == uGateCol && gateRow(c.y);
  float ux = gate ? s.y : a.r;
  ivec2 donor = ux > 0.0 ? c : c + ivec2(1, 0);
  if (c.x != uLipCol && ux != 0.0 && donor.x > 0 && donor.x < uSize.x - 1) {
    float deep = carried(donor, most);
    F.r = r * ux * (c.x == uGateCol ? min(deep, uOpening) : deep);
  }
  float uz = a.g;
  ivec2 below = uz > 0.0 ? c : c + ivec2(0, 1);
  if (uz != 0.0 && below.y > 0 && below.y < uSize.y - 1) F.g = r * uz * carried(below, most);
  if (c.x == uLipCol && s.x > EPS) F.b = r * max(a.r, 0.65 * sqrt(G * s.x)) * s.x;
}`,
  // The share of its outflow that each cell can pay.
  limit: `${GPU_HEAD}
uniform sampler2D uS, uF;
out vec4 K;
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  vec4 f = texelFetch(uF, c, 0);
  float out_ = max(f.r, 0.0) + max(f.g, 0.0) + f.b
    + max(-texelFetch(uF, keep(c - ivec2(1, 0)), 0).r, 0.0) + max(-texelFetch(uF, keep(c - ivec2(0, 1)), 0).g, 0.0);
  float h = texelFetch(uS, c, 0).r;
  K = vec4(out_ > h ? h / out_ : 1.0);
}`,
  height: `${GPU_HEAD}
uniform sampler2D uS, uF, uK, uRing;
out vec4 H;
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  float h = texelFetch(uS, c, 0).r;
  if (border(c)) { H = vec4(h); return; }
  vec4 f = texelFetch(uF, c, 0);
  float k = texelFetch(uK, c, 0).r;
  float taken = min(f.b * k, h);
  h -= taken;
  if (f.r != 0.0) h -= f.r * (f.r > 0.0 ? k : texelFetch(uK, c + ivec2(1, 0), 0).r);
  if (f.g != 0.0) h -= f.g * (f.g > 0.0 ? k : texelFetch(uK, c + ivec2(0, 1), 0).r);
  float west = texelFetch(uF, c - ivec2(1, 0), 0).r;
  if (west != 0.0) h += west * (west > 0.0 ? texelFetch(uK, c - ivec2(1, 0), 0).r : k);
  float south = texelFetch(uF, c - ivec2(0, 1), 0).g;
  if (south != 0.0) h += south * (south > 0.0 ? texelFetch(uK, c - ivec2(0, 1), 0).r : k);
  if (c.x >= uFirst && c.x < uFirst + uSpread) h += texelFetch(uRing, ivec2(uSlot, c.y), 0).r / float(uSpread);
  H = vec4(max(h, 0.0));
}`,
  velocity: `${GPU_HEAD}
uniform sampler2D uS, uA, uC, uH, uBed, uRing;
layout(location = 0) out vec4 S;
layout(location = 1) out vec4 C;
float drive(float hl, float bl, float hr, float br, float on) {
  float el = bl + hl, er = br + hr;
  bool dryL = hl <= EPS, dryR = hr <= EPS;
  if ((dryL && dryR) || (dryL && bl > er) || (dryR && br > el)) return 0.0;
  float step_ = clamp(er - el, -(hl + 1.1 * uCell), hr + 1.1 * uCell);
  float w = on - G * uDt / uCell * step_;
  if ((w > 0.0 && dryL) || (w < 0.0 && dryR)) return 0.0;
  float deep = max(w > 0.0 ? hl : hr, 0.015);
  return clamp(w / (1.0 + uDt * G * MANNING2 * abs(w) / (deep * sqrt(deep))), -UMAX, UMAX);
}
float depth(ivec2 c) { return texelFetch(uH, keep(c), 0).r; }
float ground_(ivec2 c) { return texelFetch(uBed, keep(c), 0).r; }
vec4 moved(ivec2 c) { return texelFetch(uA, keep(c), 0); }
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  float h = depth(c);
  vec4 old = texelFetch(uC, c, 0);
  S = vec4(h, 0.0, 0.0, 0.0);
  C = vec4(0.0, 0.0, old.z, 0.0);
  if (border(c)) return;
  ivec2 X = ivec2(1, 0), Z = ivec2(0, 1);
  float b = ground_(c), hx = depth(c + X), hz = depth(c + Z);
  vec4 a = moved(c);
  float cu = a.r, cv = a.g;
  if (hx <= EPS && h > EPS) cu = max(cu, moved(c - X).r);
  if (h <= EPS && hx > EPS) cu = min(cu, moved(c + X).r);
  if (hz <= EPS && h > EPS) cv = max(cv, moved(c - Z).g);
  if (h <= EPS && hz > EPS) cv = min(cv, moved(c + Z).g);
  float u = drive(h, b, hx, ground_(c + X), cu), v = drive(h, b, hz, ground_(c + Z), cv);
  if (c.x == uLipCol) u = h > EPS ? min(max(a.r, 0.65 * sqrt(G * h)), UMAX) : 0.0;
  if (c.x == uGateCol && gateRow(c.y)) {
    u = 0.0;
    if (uOpening >= 0.02) {
      float el = b + h, er = ground_(c + X) + hx;
      float speed = 0.85 * sqrt(2.0 * G * max(max(el, er) - max(min(el, er), SILL), 0.0));
      u = el > er ? (h > EPS ? speed : 0.0) : (hx > EPS ? -speed : 0.0);
    }
  }
  float share = c.x >= uFirst && c.x < uFirst + uSpread ? texelFetch(uRing, ivec2(uSlot, c.y), 0).r / float(uSpread) : 0.0;
  float mixing = share > 0.0 ? share / (h + share) : 0.0;
  u = mix(u, 3.0, mixing);
  S = vec4(h, u, v, 0.0);
  if (h <= EPS) return;
  float uw = moved(c - X).r, vs = moved(c - Z).g;
  vec2 m = vec2(u + uw, v + vs) * 0.5;
  float speed2 = dot(m, m);
  float foam = a.b * (1.0 - uDt / 2.2), mud = a.a * (1.0 - uDt / 24.0);
  int wide = max(int(0.17 / uCell + 0.5), 1);
  float squeeze = -(a.r - moved(c - X * wide).r + a.g - moved(c - Z * wide).g) / (uCell * float(wide));
  foam += max(squeeze - 2.8, 0.0) * 0.3 * uDt * min(h * 8.0, 1.0);
  if (speed2 > 6.0) {
    float level = b + h;
    // Slope over the width of a cell of the Ultra grid, so that both grids break alike.
    int reach = max(int(0.17 / uCell + 0.5), 1);
    float he = depth(c + X * reach), hw = depth(c - X * reach), hn = depth(c + Z * reach), hs = depth(c - Z * reach);
    float xr = he > EPS ? ground_(c + X * reach) + he : level, xl = hw > EPS ? ground_(c - X * reach) + hw : level;
    float zr = hn > EPS ? ground_(c + Z * reach) + hn : level, zl = hs > EPS ? ground_(c - Z * reach) + hs : level;
    float steep = min((abs(xr - xl) + abs(zr - zl)) * 0.5 / (uCell * float(reach)), 1.2);
    foam += max(steep - 0.5, 0.0) * min(speed2 - 6.0, 25.0) * 0.09 * uDt;
  }
  float ever = old.z;
  if (ever < 1.0) {
    if (ever == 0.0) { ever = 0.03; foam = max(foam, 0.55); }
    ever = min(ever + uDt / 30.0, 1.0);
    mud = max(mud, 1.15 - ever);
  }
  foam += mixing * 2.0 + share * 3.0;
  C = vec4(min(foam, 1.0), mud, ever, 0.0);
}`,
  ring: `${GPU_HEAD}
uniform sampler2D uS, uF, uK;
out vec4 value;
void main() {
  ivec2 c = ivec2(uLipCol, int(gl_FragCoord.y));
  value = vec4(min(texelFetch(uF, c, 0).b * texelFetch(uK, c, 0).r, texelFetch(uS, c, 0).r));
}`,
  occupancy: `${GPU_HEAD}
uniform sampler2D uS;
out vec4 wet;
void main() {
  ivec2 o = ivec2(gl_FragCoord.xy) * ${GPU_BLOCK};
  wet = vec4(0.0);
  for (int j = 0; j < ${GPU_BLOCK}; j++) for (int i = 0; i < ${GPU_BLOCK}; i++) {
    if (texelFetch(uS, o + ivec2(i, j), 0).r > EPS) { wet = vec4(1.0); return; }
  }
}`,
  init: `${GPU_HEAD}
uniform sampler2D uBed;
layout(location = 0) out vec4 S;
layout(location = 1) out vec4 C;
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  float h = c.x <= uGateCol ? max(25.0 - texelFetch(uBed, c, 0).r, 0.0) : 0.0;
  S = vec4(h, 0.0, 0.0, 0.0);
  C = vec4(0.0, 0.0, h > EPS ? 1.0 : 0.0, 0.0);
}`,
  // What the renderer reads: depth, velocity at the centre and foam, then mud and wetness.
  display: `${GPU_HEAD}
uniform sampler2D uS, uC;
layout(location = 0) out vec4 D;
layout(location = 1) out vec4 E;
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  vec4 s = texelFetch(uS, c, 0), k = texelFetch(uC, c, 0);
  D = vec4(s.x, (s.y + texelFetch(uS, keep(c - ivec2(1, 0)), 0).y) * 0.5, (s.z + texelFetch(uS, keep(c - ivec2(0, 1)), 0).z) * 0.5, k.x);
  E = vec4(k.y, k.z, 0.0, 0.0);
}`,
  // The same on the small grid that Blood reads for the camera, the objects and the sound.
  proxy: `${GPU_HEAD}
uniform sampler2D uS, uC;
uniform ivec2 uSmall;
layout(location = 0) out vec4 D;
layout(location = 1) out vec4 E;
void main() {
  ivec2 c = ivec2((floor(gl_FragCoord.xy) + 0.5) * vec2(uSize) / vec2(uSmall));
  vec4 s = texelFetch(uS, c, 0), k = texelFetch(uC, c, 0);
  D = vec4(s.x, (s.y + texelFetch(uS, keep(c - ivec2(1, 0)), 0).y) * 0.5, (s.z + texelFetch(uS, keep(c - ivec2(0, 1)), 0).z) * 0.5, k.x);
  E = vec4(k.y, k.z, 0.0, 0.0);
}`,
  // Sums of depth by block: all, the upper lake, the lower lake, and the top speed.
  sum: `${GPU_HEAD}
uniform sampler2D uS;
uniform ivec2 uSmall;
out vec4 total;
void main() {
  ivec2 size = uSize / uSmall, o = ivec2(gl_FragCoord.xy) * size;
  int lower = int(158.0 / uCell);
  total = vec4(0.0);
  for (int j = 0; j < size.y; j++) for (int i = 0; i < size.x; i++) {
    ivec2 c = o + ivec2(i, j);
    vec4 s = texelFetch(uS, c, 0);
    total.r += s.r;
    if (c.x <= uGateCol) total.g += s.r; else if (c.x >= lower) total.b += s.r;
    if (s.r > EPS) total.a = max(total.a, length(s.yz));
  }
}`,
  air: `${GPU_HEAD}
uniform sampler2D uRing;
out vec4 total;
void main() {
  total = vec4(0.0);
  int slots = textureSize(uRing, 0).x, j = int(gl_FragCoord.y);
  for (int k = 0; k < slots; k++) total.r += texelFetch(uRing, ivec2(k, j), 0).r;
}`,
};

// Builds a program from a vertex and a fragment source, with cached uniform places.
function glProgram(gl, vs, fs, units, varyings) {
  const compile = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  };
  const program = gl.createProgram();
  gl.attachShader(program, compile(gl.VERTEX_SHADER, vs));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fs));
  if (varyings) gl.transformFeedbackVaryings(program, varyings, gl.SEPARATE_ATTRIBS);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  const places = new Map();
  const at = (name) => {
    if (!places.has(name)) places.set(name, gl.getUniformLocation(program, name));
    return places.get(name);
  };
  gl.useProgram(program);
  units.forEach((name, unit) => gl.uniform1i(at(name), unit));
  return { program, at };
}

function glTexture(gl, format, width, height, filter = gl.NEAREST) {
  const t = gl.createTexture();
  gl.activeTexture(gl.TEXTURE15);
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texStorage2D(gl.TEXTURE_2D, 1, format, width, height);
  for (const [key, value] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) {
    gl.texParameteri(gl.TEXTURE_2D, key, value);
  }
  return t;
}

function glTarget(gl, textures) {
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  textures.forEach((t, k) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + k, gl.TEXTURE_2D, t, 0));
  gl.drawBuffers(textures.map((_, k) => gl.COLOR_ATTACHMENT0 + k));
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('framebuffer');
  return fbo;
}

// Reads float targets back with no stall: the pixels go to buffers, and a fence says when they are there.
function glReader(gl) {
  let pending = null;
  return {
    get busy() { return pending !== null; },
    start(parts) {
      for (const part of parts) {
        part.buffer ??= (() => {
          const b = gl.createBuffer();
          gl.bindBuffer(gl.PIXEL_PACK_BUFFER, b);
          gl.bufferData(gl.PIXEL_PACK_BUFFER, part.width * part.height * 16, gl.STREAM_READ);
          return b;
        })();
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, part.fbo);
        gl.readBuffer(gl.COLOR_ATTACHMENT0 + (part.attachment ?? 0));
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, part.buffer);
        gl.readPixels(0, 0, part.width, part.height, gl.RGBA, gl.FLOAT, 0);
      }
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      pending = { parts, fence: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) };
      gl.flush();
    },
    poll() {
      if (!pending || gl.getSyncParameter(pending.fence, gl.SYNC_STATUS) !== gl.SIGNALED) return false;
      for (const part of pending.parts) {
        part.data ??= new Float32Array(part.width * part.height * 4);
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, part.buffer);
        gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, part.data);
      }
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.deleteSync(pending.fence);
      pending = null;
      return true;
    },
  };
}

function createGpuSolver(gl, { nx, nz }) {
  if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('float targets');
  gl.getExtension('OES_texture_float_linear');
  const dx = 220 / nx;
  const dt = Math.min(0.55 * dx / 11, 0.02); // the step of the solver of the workers
  const fallSlots = Math.floor(1.2 / dt) + 1;
  const gateCol = Math.floor(48 / dx);
  const lipCol = Math.floor(120 / dx - 0.5);
  const small = { nx: 640, nz: 320 };
  const sumSize = { nx: 256, nz: 128 };
  const blocks = (nx / GPU_BLOCK) * (nz / GPU_BLOCK);

  const UNITS = ['uS', 'uA', 'uF', 'uK', 'uH', 'uC', 'uBed', 'uRing', 'uOcc'];
  const full = `${HEAD}
void main() { gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0, 0.0, 1.0); }`;
  const programs = {};
  for (const [name, fs] of Object.entries(GPU_PASSES)) {
    const tiled = ['advect', 'flux', 'limit', 'height', 'velocity'].includes(name);
    programs[name] = glProgram(gl, tiled ? GPU_VS : full, fs, UNITS);
    programs[name].tiled = tiled;
  }

  const pair = () => [glTexture(gl, gl.RGBA32F, nx, nz), glTexture(gl, gl.RGBA32F, nx, nz)];
  const S = pair();
  const C = pair();
  const A = glTexture(gl, gl.RGBA32F, nx, nz);
  const F = glTexture(gl, gl.RGBA32F, nx, nz);
  const K = glTexture(gl, gl.R32F, nx, nz);
  const H = glTexture(gl, gl.R32F, nx, nz);
  const bed = glTexture(gl, gl.R32F, nx, nz, gl.LINEAR);
  const ring = glTexture(gl, gl.R32F, fallSlots, nz);
  const occupancy = glTexture(gl, gl.R8, nx / GPU_BLOCK, nz / GPU_BLOCK);
  const display = glTexture(gl, gl.RGBA16F, nx, nz, gl.LINEAR);
  const marks = glTexture(gl, gl.RG16F, nx, nz, gl.LINEAR);
  const proxyState = glTexture(gl, gl.RGBA32F, small.nx, small.nz);
  const proxyExtra = glTexture(gl, gl.RGBA32F, small.nx, small.nz);
  const sums = glTexture(gl, gl.RGBA32F, sumSize.nx, sumSize.nz);
  const air = glTexture(gl, gl.RGBA32F, 1, nz);

  const fbo = {
    state: [glTarget(gl, [S[0], C[0]]), glTarget(gl, [S[1], C[1]])],
    A: glTarget(gl, [A]), F: glTarget(gl, [F]), K: glTarget(gl, [K]), H: glTarget(gl, [H]), ring: glTarget(gl, [ring]),
    occupancy: glTarget(gl, [occupancy]), display: glTarget(gl, [display, marks]), proxy: glTarget(gl, [proxyState, proxyExtra]),
    sums: glTarget(gl, [sums]), air: glTarget(gl, [air]),
  };
  const vao = gl.createVertexArray();
  const bind = (textures) => textures.forEach((t, unit) => {
    if (t === undefined) return;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
  });

  let now = 0;
  let step = 0;
  let opening = 0;

  function run(name, target, width, height, textures) {
    const p = programs[name];
    gl.useProgram(p.program);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.viewport(0, 0, width, height);
    // A texture that is being written must not sit on any unit.
    for (let unit = 0; unit < UNITS.length; unit++) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
    bind(textures);
    gl.uniform2i(p.at('uSize'), nx, nz);
    gl.uniform2i(p.at('uSmall'), width, height);
    gl.uniform1f(p.at('uDt'), dt);
    gl.uniform1f(p.at('uCell'), dx);
    gl.uniform1f(p.at('uOpening'), opening);
    gl.uniform1i(p.at('uGateCol'), gateCol);
    gl.uniform1i(p.at('uLipCol'), lipCol);
    gl.uniform1i(p.at('uSlot'), step % fallSlots);
    gl.uniform1i(p.at('uFirst'), lipCol + Math.floor(3.4 / dx));
    gl.uniform1i(p.at('uSpread'), Math.floor(1.5 / dx) + 1);
    gl.uniform1i(p.at('uCull'), 1);
    if (p.tiled) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, blocks);
    else gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  const clear = (target, value) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.clearBufferfv(gl.COLOR, 0, [value, value, value, value]);
  };
  const prepare = () => {
    gl.bindVertexArray(vao);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.SCISSOR_TEST);
  };
  const markOccupancy = () => run('occupancy', fbo.occupancy, nx / GPU_BLOCK, nz / GPU_BLOCK, [S[now]]);

  return {
    nx, nz, dx, dt, small, sumSize, bed, display, marks, occupancy, fallSlots,
    get step() { return step; },
    // Textures of the units: S, A, F, K, H, C, bed, ring, occupancy.
    advance(steps, gateFrom, gateTo) {
      prepare();
      for (let n = 0; n < steps; n++) {
        opening = (gateFrom + (gateTo - gateFrom) * (n + 1) / steps) * 2.6;
        if (step % 4 === 0) markOccupancy();
        const occ = occupancy;
        run('advect', fbo.A, nx, nz, [S[now], , , , , C[now], , , occ]);
        clear(fbo.F, 0);
        run('flux', fbo.F, nx, nz, [S[now], A, , , , , , , occ]);
        clear(fbo.K, 1);
        run('limit', fbo.K, nx, nz, [S[now], , F, , , , , , occ]);
        clear(fbo.H, 0);
        run('height', fbo.H, nx, nz, [S[now], , F, K, , , , ring, occ]);
        run('velocity', fbo.state[1 - now], nx, nz, [S[now], A, , , H, C[now], bed, ring, occ]);
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(step % fallSlots, 0, 1, nz);
        run('ring', fbo.ring, fallSlots, nz, [S[now], , F, K]);
        gl.disable(gl.SCISSOR_TEST);
        now = 1 - now;
        step += 1;
      }
    },
    reset() {
      prepare();
      opening = 0;
      step = 0;
      now = 0;
      for (const target of [...fbo.state, fbo.A, fbo.F, fbo.H]) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, target);
        gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]);
      }
      clear(fbo.ring, 0);
      for (const k of [0, 1]) run('init', fbo.state[k], nx, nz, [, , , , , , bed]);
      markOccupancy();
    },
    show() {
      prepare();
      run('display', fbo.display, nx, nz, [S[now], , , , , C[now]]);
    },
    // Textures of the latest state, for the particles.
    get state() { return S[now]; },
    proxyParts() {
      prepare();
      run('proxy', fbo.proxy, small.nx, small.nz, [S[now], , , , , C[now]]);
      return [{ fbo: fbo.proxy, width: small.nx, height: small.nz }, { fbo: fbo.proxy, attachment: 1, width: small.nx, height: small.nz }];
    },
    sumParts() {
      prepare();
      run('sum', fbo.sums, sumSize.nx, sumSize.nz, [S[now]]);
      run('air', fbo.air, 1, nz, [, , , , , , , ring]);
      return [{ fbo: fbo.sums, width: sumSize.nx, height: sumSize.nz }, { fbo: fbo.air, width: 1, height: nz }];
    },
    setBed(data, x = 0, y = 0, width = nx, height = nz) {
      gl.activeTexture(gl.TEXTURE15);
      gl.bindTexture(gl.TEXTURE_2D, bed);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, width, height, gl.RED, gl.FLOAT, data);
    },
    // Slow, for the comparison with the solver of the workers only.
    readState() {
      const data = new Float32Array(nx * nz * 4);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fbo.state[now]);
      gl.readBuffer(gl.COLOR_ATTACHMENT0);
      gl.readPixels(0, 0, nx, nz, gl.RGBA, gl.FLOAT, data);
      return data;
    },
  };
}
