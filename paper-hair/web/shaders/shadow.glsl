// Light visibility: a shadow map of the mannequin and deep opacity maps of the hair
// (Yuksel and Keyser, 2008).
uniform mat4 u_light;
uniform highp sampler2DShadow u_solid;
uniform highp sampler2D u_front;
uniform highp sampler2D u_layers;

// Depth range of the light projection in meters, and the limits of the layers behind the front.
const float RANGE = 1.2;
const vec4 LAYERS = vec4(0.004, 0.012, 0.030, 0.090);

vec3 lightSpace(vec3 p) { return (u_light * vec4(p, 1.0)).xyz * 0.5 + 0.5; }

float solidShadow(vec3 p, float bias) {
  vec3 s = lightSpace(p);
  if (s.x <= 0.0 || s.y <= 0.0 || s.x >= 1.0 || s.y >= 1.0) return 1.0;
  float sum = 0.0;
  vec2 texel = 1.0 / vec2(textureSize(u_solid, 0));
  for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++) sum += texture(u_solid, vec3(s.xy + vec2(x, y) * texel * 1.6, s.z - bias));
  return sum / 9.0;
}

float depthAt(vec2 uv, float z) {
  float d = (z - texture(u_front, uv).r) * RANGE;
  if (d <= 0.0) return 0.0;
  vec4 o = texture(u_layers, uv);
  if (d < LAYERS.x) return mix(0.0, o.x, d / LAYERS.x);
  if (d < LAYERS.y) return mix(o.x, o.y, (d - LAYERS.x) / (LAYERS.y - LAYERS.x));
  if (d < LAYERS.z) return mix(o.y, o.z, (d - LAYERS.y) / (LAYERS.z - LAYERS.y));
  return mix(o.z, o.w, clamp((d - LAYERS.z) / (LAYERS.w - LAYERS.z), 0.0, 1.0));
}

// Number of strands between the point and the key light, filtered.
float opticalDepth(vec3 p) {
  vec3 s = lightSpace(p);
  if (s.x <= 0.0 || s.y <= 0.0 || s.x >= 1.0 || s.y >= 1.0) return 0.0;
  vec2 texel = 2.2 / vec2(textureSize(u_front, 0));
  return 0.25 * (depthAt(s.xy + texel * vec2(0.5, 0.2), s.z) + depthAt(s.xy + texel * vec2(-0.2, 0.5), s.z)
    + depthAt(s.xy + texel * vec2(-0.5, -0.2), s.z) + depthAt(s.xy + texel * vec2(0.2, -0.5), s.z));
}
