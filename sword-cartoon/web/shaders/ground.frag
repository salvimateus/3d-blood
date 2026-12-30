//#include common
//#include light

in vec3 v_world;
in vec3 v_local;
in vec3 v_normal;
in vec3 v_color;
in vec4 v_look;
in vec4 v_shadow;
out vec4 fragment;

// A soft mossy patch with the contact shadow of the rock on it.
void main() {
  vec2 p = v_world.xz;
  float wavy = length(p * vec2(1.0, 1.15)) + 0.07 * sin(p.x * 5.0 + p.y * 3.0) + 0.05 * sin(p.y * 9.0 - p.x * 4.0);
  float patch_alpha = 1.0 - smoothstep(1.05, 1.75, wavy);
  vec3 c = mix(vec3(0.62, 0.82, 0.28), vec3(0.36, 0.66, 0.30), smoothstep(0.3, 1.5, wavy));
  float contact = 1.0 - smoothstep(0.55, 1.35, length(p * vec2(0.95, 1.2)));
  contact = max(contact, 0.8 * (1.0 - smoothstep(0.1, 0.45, length(p - vec2(0.92, 0.38)))));
  float dark = clamp(contact * 0.75 + (1.0 - shadow(v_shadow)) * 0.45, 0.0, 0.85);
  c = mix(c, vec3(0.20, 0.14, 0.38), dark);
  float alpha = max(patch_alpha * 0.95, dark * 0.5 * (1.0 - smoothstep(1.6, 2.3, wavy)));
  fragment = vec4(c * alpha, alpha);
}
