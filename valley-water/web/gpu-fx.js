// Extremo only: a million or more particles that live on the GPU, and the lit mist at the foot of the fall.
const PARTICLE_UPDATE = `${HEAD}
uniform sampler2D uP, uV, uState, uMarks, uBed;
uniform float uStepTime, uSeed;
layout(location = 0) out vec4 P; // position, age
layout(location = 1) out vec4 V; // velocity, kind * 100 + life
const vec2 WORLD = vec2(220.0, 110.0);
uint seed_;
float rnd() {
  seed_ = seed_ * 747796405u + 2891336453u;
  uint w = ((seed_ >> ((seed_ >> 28u) + 4u)) ^ seed_) * 277803737u;
  return float(((w >> 22u) ^ w) >> 8u) / 16777216.0;
}
void main() {
  ivec2 id = ivec2(gl_FragCoord.xy);
  int n = id.x + id.y * textureSize(uP, 0).x;
  seed_ = uint(n) * 2654435761u + uint(uSeed * 977.0);
  vec4 p = texelFetch(uP, id, 0), v = texelFetch(uV, id, 0);
  float kind = floor(v.w / 100.0), life = v.w - kind * 100.0;
  float age = p.w + uStepTime;
  float dt = uStepTime;
  P = p; V = v;
  if (p.w < life) {
    vec3 at = p.xyz, speed = v.xyz;
    if (kind == 1.0) {
      speed *= 1.0 - dt * 1.6;
      speed.y += dt * 0.35;
    } else {
      speed.y -= 9.81 * dt;
      speed.xz *= 1.0 - dt * 0.25;
    }
    at += speed * dt;
    vec2 uv = at.xz / WORLD;
    float surface = texture(uBed, uv).r + texture(uState, uv).r;
    if (kind != 1.0 && speed.y < 0.0 && at.y < surface) {
      // Falling water that lands throws part of itself up again; the rest is gone.
      if (kind == 2.0 && rnd() < 0.18) {
        P = vec4(at.x, surface + 0.02, at.z, 0.0);
        V = vec4(speed.x * 0.3 + (rnd() - 0.4) * 2.5, 0.6 + rnd() * 2.8, speed.z + (rnd() - 0.5) * 2.0, 0.3 + rnd() * 0.7);
      } else P = vec4(at, 1000.0);
      return;
    }
    if (kind == 1.0 && at.y < surface) at.y = surface;
    P = vec4(at, age);
    V = vec4(speed, v.w);
    return;
  }
  // Dead: each particle keeps one task, and looks for water that calls for it.
  P = vec4(0.0, -50.0, 0.0, 1000.0);
  V = vec4(0.0);
  int task = n % 20;
  float lipU = 120.0 / WORLD.x - 0.002;
  if (task < 9 || task >= 17) {
    float z = 56.0 + rnd() * 17.0;
    vec4 lip = texture(uState, vec2(lipU, z / WORLD.y));
    float speed = lip.r > 0.004 ? max(lip.g, 0.65 * sqrt(9.81 * lip.r)) : 0.0;
    float flow = lip.r * speed;
    if (task < 9) {
      if (rnd() > flow * dt * 0.6) return;
      float y = texture(uBed, vec2(lipU, z / WORLD.y)).r + lip.r * (0.15 + 0.95 * rnd());
      P = vec4(120.0 + rnd() * 0.3, y, z, rnd() * dt);
      V = vec4(speed * (0.7 + 0.6 * rnd()), rnd() * 0.4 - 0.15, (rnd() - 0.5) * 0.6, 200.0 + 1.7);
      return;
    }
    if (rnd() < flow * dt * 0.012) {
      float x = 123.2 + rnd() * 1.6;
      vec2 uv = vec2(x, z) / WORLD;
      P = vec4(x, texture(uBed, uv).r + texture(uState, uv).r + rnd() * 0.5, z, 0.0);
      V = vec4((rnd() - 0.2) * 1.6, 0.3 + rnd() * 1.5, (rnd() - 0.5) * 1.4, 100.0 + 1.0 + rnd() * 2.0);
    }
    return;
  }
  // Spray where the stream breaks, and at the front.
  for (int k = 0; k < 6; k++) {
    vec2 at = vec2(46.0 + rnd() * 130.0, 30.0 + rnd() * 50.0);
    vec2 uv = at / WORLD;
    vec4 s = texture(uState, uv);
    if (s.r < 0.03) continue;
    float speed = length(s.gb);
    bool front = texture(uMarks, uv).g < 0.1 && speed > 0.8;
    if (!front && (speed < 3.0 || s.a < 0.6)) continue;
    if (rnd() > (front ? 0.04 : (s.a - 0.55) * dt * 7.0)) return;
    P = vec4(at.x, texture(uBed, uv).r + s.r + 0.02, at.y, 0.0);
    V = vec4(s.g * 0.75 + (rnd() - 0.5) * 1.4, 0.3 + rnd() * (0.6 + speed * 0.35), s.b * 0.75 + (rnd() - 0.5) * 1.4, 0.35 + rnd() * 0.75);
    return;
  }
}`;

// Draws the particles with the fragment shader of the drops of Blood.
const PARTICLE_VS = `${HEAD}${FRAME}
uniform sampler2D uP, uV;
out vec2 vQuad;
out float vKind, vLife, vDistance, vSeed;
out vec3 vWorld;
void main() {
  int w = textureSize(uP, 0).x;
  ivec2 id = ivec2(gl_InstanceID % w, gl_InstanceID / w);
  vec4 p = texelFetch(uP, id, 0), v = texelFetch(uV, id, 0);
  float kind = floor(v.w / 100.0), life = v.w - kind * 100.0;
  vKind = kind; vSeed = fract(float(gl_InstanceID) * 0.618);
  vLife = clamp(1.0 - p.w / max(life, 0.001), 0.0, 1.0);
  if (p.w >= life) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec2 corner = vec2(gl_VertexID == 1 || gl_VertexID == 2 ? 1.0 : -1.0, gl_VertexID >= 2 ? 1.0 : -1.0);
  vec3 to = uEye - p.xyz;
  vec3 view = normalize(to);
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), view));
  float size = kind == 1.0 ? 0.18 + p.w * 0.28 : (kind == 2.0 ? 0.007 + vSeed * 0.016 : 0.005 + vSeed * 0.011);
  size *= kind == 1.0 ? 1.0 : clamp(length(to) / 22.0, 0.3, 1.0);
  vec3 along = cross(view, right) * size, across = right * size;
  if (kind != 1.0) {
    vec3 motion = v.xyz - view * dot(v.xyz, view);
    float speed = length(motion);
    if (speed > 0.3) {
      vec3 dir = motion / speed;
      along = dir * (size + speed * (kind == 2.0 ? 0.03 : 0.01) * clamp(length(to) / 22.0, 0.4, 1.0));
      across = normalize(cross(dir, view)) * size;
    }
  }
  vWorld = p.xyz + across * corner.x + along * corner.y;
  vQuad = corner;
  vDistance = length(to);
  gl_Position = uViewProj * vec4(vWorld, 1.0);
}`;

// Mist that the sun shines through: the shadow map cuts it into rays.
const MIST_FS = `${HEAD}${FRAME}${SHADOW}
in vec2 vUv;
out vec4 color;
uniform sampler2D uDepth;
uniform vec3 uRight, uUp, uForward;
uniform vec2 uTan;
uniform float uFlow;
void main() {
  vec2 q = vUv * 2.0 - 1.0;
  vec3 ray = uForward + uRight * q.x * uTan.x + uUp * q.y * uTan.y;
  float len = length(ray);
  vec3 d = ray / len;
  vec3 low = vec3(120.5, 3.5, 54.0), high = vec3(131.0, 14.0, 75.0);
  vec3 a = (low - uEye) / d, b = (high - uEye) / d;
  vec3 first = min(a, b), last = max(a, b);
  float from = max(max(first.x, first.y), max(first.z, 0.5)), to = min(last.x, min(last.y, last.z));
  float z = texture(uDepth, vUv).r * 2.0 - 1.0;
  float wall = 2.0 * 0.5 * 700.0 / (700.5 - z * 699.5) * len;
  to = min(to, wall);
  if (to <= from) discard;
  float stepLength = (to - from) / 28.0;
  float t = from + stepLength * fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584))));
  float clear = 1.0;
  vec3 light = vec3(0.0);
  float ahead = pow(max(dot(d, uSun), 0.0), 3.0);
  for (int i = 0; i < 28; i++, t += stepLength) {
    vec3 p = uEye + d * t;
    vec2 foot = vec2((p.x - 124.2) / 3.4, (p.z - 64.0) / 7.0);
    float near = exp(-dot(foot, foot) * 1.4) * exp(-max(p.y - 4.8, 0.0) * 0.42);
    if (near < 0.02) continue;
    float puff = texture(uNoise, p.xz * 0.11 + vec2(uTime * 0.021, p.y * 0.07 - uTime * 0.05)).a
      * texture(uNoise, p.zy * 0.19 + vec2(-uTime * 0.04, -uTime * 0.09)).a;
    float density = near * smoothstep(0.14, 0.52, puff) * uFlow * 0.2;
    float sun = sunlight(p, vec3(0.0, 1.0, 0.0));
    vec3 lit = vec3(0.30, 0.40, 0.56) + SUN_COLOR * sun * (0.3 + 1.1 * ahead);
    float taken = 1.0 - exp(-density * stepLength);
    light += clear * taken * lit * 0.85;
    clear *= 1.0 - taken;
  }
  color = vec4(light, 1.0 - clear);
}`;

function createGpuFx(gl, gpu, count) {
  const width = 1024;
  const height = Math.ceil(count / width);
  const total = width * height;
  const full = `${HEAD}
out vec2 vUv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;
  const update = glProgram(gl, full, PARTICLE_UPDATE, ['uP', 'uV', 'uState', 'uMarks', 'uBed']);
  const draw = glProgram(gl, PARTICLE_VS, SHADERS.drops[1], ['uP', 'uV']);
  const mist = glProgram(gl, full, MIST_FS, []);
  gl.useProgram(draw.program);
  gl.uniform1i(draw.at('uNoise'), 3);
  gl.uniform1i(draw.at('uDepth'), 6);
  gl.useProgram(mist.program);
  gl.uniform1i(mist.at('uNoise'), 3);
  gl.uniform1i(mist.at('uShadow'), 4);
  gl.uniform1i(mist.at('uDepth'), 6);
  const sets = [0, 1].map(() => {
    const p = glTexture(gl, gl.RGBA32F, width, height);
    const v = glTexture(gl, gl.RGBA32F, width, height);
    return { p, v, fbo: glTarget(gl, [p, v]) };
  });
  const vao = gl.createVertexArray();
  let now = 0;
  let seed = 0;
  // Every particle starts dead: its age is past a life of nothing.
  for (const set of sets) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, set.fbo);
    gl.clearBufferfv(gl.COLOR, 0, [0, -50, 0, 1000]);
    gl.clearBufferfv(gl.COLOR, 1, [0, 0, 0, 0]);
  }
  const bind = (unit, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); };

  return {
    count: total,
    update(dt) {
      if (dt <= 0) return;
      seed = (seed + 1) % 4000000;
      gl.useProgram(update.program);
      gl.bindVertexArray(vao);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      for (let unit = 0; unit < 9; unit++) bind(unit, null);
      bind(0, sets[now].p); bind(1, sets[now].v); bind(2, gpu.display); bind(3, gpu.marks); bind(4, gpu.bed);
      gl.bindFramebuffer(gl.FRAMEBUFFER, sets[1 - now].fbo);
      gl.viewport(0, 0, width, height);
      gl.uniform1f(update.at('uStepTime'), Math.min(dt, 0.033));
      gl.uniform1f(update.at('uSeed'), seed);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      now = 1 - now;
    },
    // Called by the renderer between its own passes, with its blending already on.
    drawParticles(uniforms, width_, height_) {
      uniforms(draw);
      bind(0, sets[now].p); bind(1, sets[now].v);
      gl.uniform1f(draw.at('uThin'), 0.55);
      gl.uniform2f(draw.at('uScreen'), width_, height_);
      gl.uniform2f(draw.at('uNearFar'), 0.5, 700);
      gl.bindVertexArray(vao);
      gl.drawArraysInstanced(gl.TRIANGLE_FAN, 0, 4, total);
    },
    drawMist(uniforms, camera, flow) {
      if (flow < 0.5) return;
      uniforms(mist);
      gl.uniform3fv(mist.at('uRight'), camera.subarray(19, 22));
      gl.uniform3fv(mist.at('uUp'), camera.subarray(22, 25));
      gl.uniform3fv(mist.at('uForward'), camera.subarray(25, 28));
      gl.uniform2fv(mist.at('uTan'), camera.subarray(28, 30));
      gl.uniform1f(mist.at('uFlow'), Math.min(1, flow / 18));
      gl.bindVertexArray(vao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
}
