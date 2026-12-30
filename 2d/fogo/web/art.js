// The house as one illustration, painted at rest in world coordinates. Every physical piece owns
// the pixels nearest to it, so the drawn furniture moves, chars and breaks with the physics.
const ART_VS = `#version 300 es
layout(location=0) in vec4 box;layout(location=1) in vec4 pose;layout(location=2) in vec4 info;
uniform vec2 world,offset;
out vec2 rest;flat out vec4 data;
void main(){
  vec2 corner=vec2(gl_VertexID&1,gl_VertexID>>1);
  rest=mix(box.xy,box.zw,corner);
  float c=cos(info.x),s=sin(info.x);vec2 d=rest-pose.xy;
  vec2 p=pose.zw+vec2(c*d.x-s*d.y,s*d.x+c*d.y);
  data=info;
  gl_Position=vec4((p+offset)/world*2.-1.,0,1);
}`;

const ART_FS = `#version 300 es
precision highp float;
in vec2 rest;flat in vec4 data;out vec4 color;uniform sampler2D art,owner;uniform vec2 world;uniform bool shadow;
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
void main(){
  vec2 uv=rest/world;
  vec4 o=texture(owner,uv);
  if(abs(o.r*255.+o.g*65280.-data.y)>.5)discard;
  vec4 c=texture(art,vec2(uv.x,uv.y));
  if(c.a<.02)discard;
  if(shadow){color=vec4(0,0,0,.34*c.a);return;}
  vec3 base=c.rgb/c.a;
  float wet=floor(data.z/2.)/9.,charred=clamp(data.z-floor(data.z/2.)*2.,0.,1.),heat=data.w;
  base*=1.-.42*wet;
  float patchy=noise(rest*9.)*.55+noise(rest*27.)*.3+noise(rest*71.)*.15;
  float black=smoothstep(patchy*.85,patchy*.85+.18,charred*1.75);
  base=mix(base,vec3(.045,.038,.035),black);
  float crack=smoothstep(.08,.0,abs(noise(rest*19.)-.5))*black;
  base=mix(base,vec3(.16,.12,.10),crack*.7);
  base=mix(base,vec3(.50,.47,.45),smoothstep(.65,.95,charred)*step(.62,noise(rest*33.)));
  float glow=smoothstep(280.,750.,heat),vein=smoothstep(.11,.0,abs(noise(rest*17.+7.)-.5));
  base+=vec3(1.,.34,.04)*glow*(.18+1.5*vein)*(.25+charred)*(.7+.5*noise(rest*9.+heat*.05));
  color=vec4(base*c.a,c.a);
}`;

// Paints the house. The context has world units with y up.
function paintHouse(g) {
  const box = (x, y, w, h, fill, r = 0.02) => {
    g.fillStyle = fill;
    g.beginPath();
    g.roundRect(x, y, w, h, r);
    g.fill();
    g.strokeStyle = 'rgb(20 10 5 / 0.55)';
    g.lineWidth = 0.016;
    g.stroke();
  };
  const shade = (x0, y0, x1, y1, stops) => {
    const grad = g.createLinearGradient(x0, y0, x1, y1);
    stops.forEach((color, i) => grad.addColorStop(i / (stops.length - 1), color));
    return grad;
  };
  let seed = 7;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  // A run of boards along a line, each with its own tone and grain.
  const planks = (x0, y0, x1, y1, width, tones, length = 0.9) => {
    const total = Math.hypot(x1 - x0, y1 - y0);
    g.save();
    g.translate(x0, y0);
    g.rotate(Math.atan2(y1 - y0, x1 - x0));
    for (let at = 0; at < total;) {
      const size = Math.min(total - at, length * (0.7 + random() * 0.6));
      box(at, -width / 2, size, width, tones[Math.floor(random() * tones.length)], 0.015);
      g.strokeStyle = 'rgb(30 14 6 / 0.35)';
      g.lineWidth = 0.007;
      for (let k = 0; k < 4; k++) {
        const y = -width / 2 + width * random();
        g.beginPath();
        g.moveTo(at + 0.03, y);
        g.bezierCurveTo(at + size * 0.3, y + 0.02, at + size * 0.7, y - 0.02, at + size - 0.03, y);
        g.stroke();
      }
      g.fillStyle = '#2a1a10';
      for (const x of [at + 0.05, at + size - 0.05]) {
        g.beginPath();
        g.arc(x, 0, 0.012, 0, 7);
        g.fill();
      }
      g.fillStyle = 'rgb(255 220 170 / 0.16)';
      g.fillRect(at, width / 2 - 0.025, size, 0.018);
      at += size;
    }
    g.restore();
  };
  const oak = ['#8a5a30', '#7c4e28', '#93633a'];
  const dark = ['#5e3a20', '#6a4226', '#553419'];
  const pale = ['#a9804f', '#b58c5a', '#9c7444'];

  // Frame of the house: outer walls, floors, inner walls, posts.
  for (const [x, y0, y1] of [[2.3, 0.45, 0.66], [2.3, 2.55, 4.05], [2.3, 4.95, 6.9], [13.7, 0.45, 1.65], [13.7, 2.6, 4.05], [13.7, 4.95, 6.9]]) planks(x, y0, x, y1, 0.19, dark, 0.7);
  for (const [x0, x1, y] of [[2.36, 6.95, 3.15], [7.72, 13.64, 3.15], [2.36, 8.65, 5.7], [9.45, 13.64, 5.7]]) planks(x0, y, x1, y, 0.18, oak);
  planks(7.75, 2.3, 7.75, 3.12, 0.15, dark);
  planks(8.6, 5.0, 8.6, 5.68, 0.15, dark);
  planks(11.1, 5.78, 11.1, 7.18, 0.15, dark);
  // Doors with panels and a knob.
  const door = (x, y0, y1) => {
    box(x - 0.08, y0, 0.16, y1 - y0, shade(x - 0.08, 0, x + 0.08, 0, ['#6d3f22', '#a8693a', '#6d3f22']), 0.02);
    for (let k = 0; k < 3; k++) box(x - 0.045, y0 + 0.12 + k * (y1 - y0 - 0.14) / 3, 0.09, (y1 - y0) / 3 - 0.14, '#7d4a28');
    g.fillStyle = '#ffd36a';
    g.beginPath();
    g.arc(x + 0.045, y0 + (y1 - y0) * 0.45, 0.03, 0, 7);
    g.fill();
  };
  door(2.3, 0.63, 2.57);
  door(7.75, 0.46, 2.33);
  door(8.6, 3.23, 5.03);
  // Windows: a wooden frame around the glass.
  for (const [x, y0, y1] of [[2.3, 4.05, 4.95], [13.7, 1.65, 2.6], [13.7, 4.05, 4.95]]) {
    box(x - 0.045, y0, 0.09, y1 - y0, shade(x - 0.045, 0, x + 0.045, 0, ['#8fd0ef', '#d7f2ff', '#6fb2da']), 0.01);
    for (const y of [y0, (y0 + y1) / 2, y1]) box(x - 0.09, y - 0.03, 0.18, 0.06, '#e8d9bd', 0.015);
  }
  // Roof: beams under rows of tiles.
  const roof = [[2.1, 6.83], [6.0, 8.15], [9.9, 7.2], [12.3, 7.2], [13.9, 6.83]];
  for (let i = 0; i < roof.length - 1; i++) {
    const [x0, y0] = roof[i];
    const [x1, y1] = roof[i + 1];
    planks(x0, y0, x1, y1, 0.12, dark);
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 0.22);
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n;
      g.save();
      g.translate(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t + 0.075);
      g.rotate(Math.atan2(y1 - y0, x1 - x0));
      box(-0.13, -0.035, 0.26, 0.1, ['#9c3f2c', '#b04a32', '#8a3626', '#a54530'][Math.floor(random() * 4)], 0.04);
      g.restore();
    }
  }
  // Water tank: riveted steel with a band.
  for (const [x, y, w, h] of [[9.93, 7.26, 2.24, 0.13], [9.93, 7.26, 0.14, 1.16], [12.03, 7.26, 0.14, 1.16]]) {
    box(x, y, w, h, shade(x, y, x + (w > h ? 0 : w), y + (w > h ? h : 0), ['#3f4a57', '#aab6c4', '#3f4a57']), 0.03);
    g.fillStyle = '#d8dee6';
    for (let k = 0; k < 6; k++) {
      g.beginPath();
      g.arc(w > h ? x + 0.2 + k * 0.36 : x + w / 2, w > h ? y + h / 2 : y + 0.12 + k * 0.19, 0.018, 0, 7);
      g.fill();
    }
  }

  // Kitchen: counter with cupboards, shelf with jars, stove with oven, the oil pan.
  box(2.72, 0.5, 1.76, 0.7, shade(0, 0.5, 0, 1.2, ['#4d6b62', '#5f8277']), 0.03);
  for (const x of [2.82, 3.64]) {
    box(x, 0.58, 0.74, 0.54, '#6f958a', 0.03);
    g.fillStyle = '#e8d9bd';
    g.fillRect(x + 0.3, 0.98, 0.14, 0.035);
  }
  box(2.66, 1.18, 1.9, 0.15, shade(0, 1.18, 0, 1.33, ['#7c4e28', '#b98a55']), 0.03);
  box(4.82, 0.47, 1.06, 0.84, shade(4.82, 0, 5.88, 0, ['#2f343c', '#7a828e', '#3b414a']), 0.05);
  box(4.98, 0.58, 0.74, 0.46, '#1a1d22', 0.04);
  box(5.04, 0.64, 0.62, 0.3, shade(5.04, 0.64, 5.66, 0.94, ['#20343f', '#4d6f80', '#20343f']), 0.03);
  box(5.05, 0.99, 0.6, 0.035, '#c9d0d8');
  for (const x of [4.98, 5.16, 5.34]) {
    g.fillStyle = '#d5dbe2';
    g.beginPath();
    g.arc(x, 1.14, 0.045, 0, 7);
    g.fill();
  }
  box(4.86, 1.28, 0.98, 0.07, '#15171b');
  for (const [x, y, w, h] of [[4.96, 1.34, 0.78, 0.07], [4.96, 1.34, 0.08, 0.37], [5.66, 1.34, 0.08, 0.37]]) box(x, y, w, h, shade(x, 0, x + w, 0, ['#2a2d33', '#666d78', '#2a2d33']));
  planks(2.62, 2.3, 4.66, 2.3, 0.1, oak, 0.7);
  for (let k = 0; k < 6; k++) {
    const x = 2.85 + k * 0.3;
    box(x, 2.34, 0.18, 0.16 + random() * 0.12, ['#b9d8c8', '#d9b06a', '#c46a52', '#9fb7d8'][k % 4], 0.05);
    box(x + 0.02, 2.33 + 0.17 + 0.05, 0.14, 0.04, '#6b4a2a');
  }
  // A towel on a line.
  box(5.0, 2.25, 1.2, 0.28, shade(5.0, 0, 6.2, 0, ['#c8453f', '#f0e6d2', '#c8453f', '#f0e6d2', '#c8453f', '#f0e6d2', '#c8453f']), 0.05);
  g.strokeStyle = '#8a6a44';
  g.lineWidth = 0.025;
  for (const x of [5.0, 6.2]) {
    g.beginPath();
    g.moveTo(x, 2.47);
    g.lineTo(x, 3.1);
    g.stroke();
  }

  // Living room: table, sofa, curtain, mantel.
  for (const x of [8.75, 9.85]) box(x - 0.055, 0.45, 0.11, 0.8, shade(x - 0.05, 0, x + 0.05, 0, ['#5e3a20', '#a8744a', '#5e3a20']), 0.03);
  box(8.52, 1.18, 1.56, 0.14, shade(0, 1.18, 0, 1.32, ['#6a4226', '#b07d4c']), 0.05);
  box(9.0, 1.3, 0.6, 0.025, '#e8e0cc');
  const velvet = shade(0, 0.45, 0, 1.55, ['#5d1420', '#a8323c', '#c04a50']);
  box(10.38, 0.45, 1.8, 0.33, velvet, 0.1);
  box(10.36, 0.72, 0.3, 0.92, velvet, 0.14);
  box(11.9, 0.72, 0.3, 0.52, velvet, 0.13);
  for (let k = 0; k < 2; k++) {
    box(10.66 + k * 0.64, 0.68, 0.6, 0.2, shade(0, 0.68, 0, 0.9, ['#97232f', '#d1555b']), 0.09);
    box(10.68 + k * 0.64, 0.86, 0.58, 0.46, shade(0, 0.86, 0, 1.32, ['#8c1f2b', '#bd414a']), 0.16);
  }
  box(11.55, 0.9, 0.3, 0.24, '#e7b04a', 0.08);
  const curtain = (x, y0, y1, a, b) => {
    for (let k = 0; k < 5; k++) box(x - 0.2 + k * 0.08, y0 + Math.sin(k * 2.1) * 0.03, 0.095, y1 - y0, shade(x - 0.2 + k * 0.08, 0, x - 0.105 + k * 0.08, 0, [a, b, a]), 0.045);
    box(x - 0.26, y1 - 0.02, 0.52, 0.07, '#d9b06a', 0.03);
    box(x - 0.2, y0 + (y1 - y0) * 0.4, 0.4, 0.07, '#e7b04a', 0.02);
  };
  curtain(13.45, 0.95, 2.85, '#3d0f18', '#a5303a');
  planks(12.95, 1.82, 13.58, 1.82, 0.11, pale, 0.7);
  box(13.12, 1.88, 0.16, 0.22, '#4f8a9a', 0.06);

  // Bedroom: frame, mattress, blanket, pillow, wardrobe, curtain.
  box(2.76, 3.24, 0.14, 1.2, shade(2.76, 0, 2.9, 0, ['#4d2d17', '#8a5a30', '#4d2d17']), 0.04);
  box(4.92, 3.24, 0.12, 0.62, '#6a4226', 0.04);
  box(2.82, 3.44, 2.2, 0.2, shade(0, 3.44, 0, 3.64, ['#5e3a20', '#9a6a3c']), 0.04);
  box(2.88, 3.62, 2.1, 0.24, shade(0, 3.62, 0, 3.86, ['#c9c4b6', '#f4efe2']), 0.08);
  box(3.6, 3.62, 1.4, 0.3, shade(3.6, 3.62, 5.0, 3.92, ['#2f5d86', '#5b93bd', '#2f5d86']), 0.1);
  g.strokeStyle = '#e7d9a8';
  g.lineWidth = 0.02;
  for (let x = 3.75; x < 4.95; x += 0.22) {
    g.beginPath();
    g.moveTo(x, 3.64);
    g.lineTo(x + 0.08, 3.9);
    g.stroke();
  }
  box(2.96, 3.82, 0.55, 0.2, shade(0, 3.82, 0, 4.02, ['#d8d2c2', '#fffaf0']), 0.09);
  box(5.54, 3.23, 1.02, 1.74, shade(5.54, 0, 6.56, 0, ['#5e3a20', '#96653a', '#5e3a20']), 0.03);
  for (const x of [5.63, 6.07]) {
    box(x, 3.34, 0.4, 1.46, '#80522d', 0.03);
    box(x + 0.05, 3.42, 0.3, 0.62, '#8f5f35', 0.02);
    box(x + 0.05, 4.12, 0.3, 0.6, '#8f5f35', 0.02);
  }
  g.fillStyle = '#ffd36a';
  for (const x of [5.99, 6.11]) {
    g.beginPath();
    g.arc(x, 4.08, 0.028, 0, 7);
    g.fill();
  }
  box(5.48, 4.9, 1.14, 0.1, '#7c4e28', 0.02);
  curtain(2.55, 3.65, 5.1, '#1f3f3a', '#4f9a86');

  // Study: desk with papers, bookshelf with books of many colours, curtain.
  for (const x of [9.1, 10.3]) box(x - 0.055, 3.23, 0.11, 0.76, '#6a4226', 0.03);
  box(8.94, 3.94, 1.52, 0.13, shade(0, 3.94, 0, 4.07, ['#6a4226', '#a8744a']), 0.04);
  box(10.0, 3.55, 0.34, 0.38, '#7d4a28', 0.02);
  box(9.25, 4.07, 0.36, 0.02, '#f2ecdc');
  box(9.75, 4.07, 0.1, 0.14, '#3c6a8a', 0.03);
  for (const x of [11.2, 12.9]) box(x - 0.06, 3.23, 0.12, 1.82, shade(x - 0.06, 0, x + 0.06, 0, ['#4d2d17', '#96653a', '#4d2d17']), 0.02);
  box(11.14, 4.96, 1.82, 0.1, '#7c4e28', 0.02);
  const covers = ['#b23a3a', '#2f6f8f', '#d8a23a', '#4f7a45', '#70467f', '#d9d2bf', '#a85a2a'];
  for (let shelf = 0; shelf < 3; shelf++) {
    const y = 3.75 + shelf * 0.55;
    planks(11.2, y, 12.9, y, 0.08, oak, 1.8);
    for (let x = 11.28; x < 12.82;) {
      const w = 0.055 + random() * 0.05;
      const h = 0.26 + random() * 0.14;
      const tone = covers[Math.floor(random() * covers.length)];
      box(x, y + 0.04, w, h, shade(x, 0, x + w, 0, [tone, '#f3e2c0', tone, tone]), 0.008);
      box(x + 0.01, y + 0.04 + h * 0.65, w - 0.02, 0.035, '#f0d58a', 0.004);
      x += w + 0.008;
    }
  }
  curtain(13.45, 3.7, 5.1, '#3a2a52', '#8567a8');

  // Attic: slatted crates with a stencil.
  for (let k = 0; k < 3; k++) {
    const x = 3.2 + k * 0.8;
    box(x - 0.04, 5.79, 0.63, 0.72, shade(x, 0, x + 0.6, 0, ['#8a6236', '#b58c5a', '#8a6236']), 0.02);
    for (const y of [5.83, 6.13, 6.41]) box(x - 0.02, y, 0.59, 0.07, '#a9804f', 0.01);
    g.strokeStyle = '#6b4a2a';
    g.lineWidth = 0.06;
    g.beginPath();
    g.moveTo(x + 0.03, 5.9);
    g.lineTo(x + 0.52, 6.4);
    g.stroke();
  }
}
