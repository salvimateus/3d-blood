// The look of a burning world: pieces that char and glow, the light of the flames with shadows,
// and the pass that draws flame, smoke and steam from the fields of the simulation.
const PIECE_FS = `#version 300 es
precision highp float;
in vec2 p;flat in vec4 seg;flat in vec4 data;out vec4 color;uniform bool shadow;
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
void main(){
  vec2 a=seg.xy,d=seg.zw-a,q=p-a;float l=length(d);vec2 t=l>1e-4?d/l:vec2(1,0),n=vec2(-t.y,t.x);
  float along=dot(q,t),h=clamp(along,0.,l);vec2 away=q-t*h;float dist=length(away)-data.x,aa=fwidth(p.x);
  float cover=smoothstep(aa,-aa,dist);
  int m=int(data.y+.5);
  float wet=floor(data.z/2.)/9.,charred=clamp(data.z-floor(data.z/2.)*2.,0.,1.),heat=data.w;
  if(m==1&&!shadow){ // straw: many thin blades
    float blades=0.;for(int i=0;i<3;i++){float k=float(i);blades+=smoothstep(.006,.002,abs(dot(q,n)-(k-1.)*.016-.012*sin(along*14.+k*3.)));}
    cover*=clamp(blades,0.,1.);}
  if(cover<=0.)discard;
  if(shadow){color=vec4(0,0,0,.35*smoothstep(0.,-.08,dist));return;}
  vec2 local=vec2(along,dot(q,n));float s=clamp(local.y/data.x,-1.,1.);
  vec3 nrm=vec3(away/max(data.x,1e-4),sqrt(max(0.,1.-dot(away,away)/(data.x*data.x))));
  vec3 L=normalize(vec3(-.4,.7,.6));float diff=max(dot(nrm,L),0.),spec=pow(max(dot(nrm,normalize(L+vec3(0,0,1))),0.),28.);
  vec3 c;float shine=.08,alpha=1.;
  float grain=noise(vec2(along*5.,s*7.+noise(p*4.)*3.));
  if(m==1)c=mix(vec3(.62,.48,.18),vec3(.96,.82,.40),noise(p*40.));
  else if(m==2)c=vec3(.94,.92,.86)*(.82+.28*noise(p*30.));
  else if(m==3)c=vec3(.90,.86,.74)*(.9+.2*step(.5,fract(local.y*90.)))*(.85+.3*hash(vec2(floor(seg.x*19.),floor(seg.y*23.))));
  else if(m==4)c=mix(vec3(.28,.14,.07),vec3(.55,.33,.16),grain);
  else if(m==5)c=mix(vec3(.17,.11,.07),vec3(.30,.22,.13),grain);
  else if(m==6){c=vec3(.10,.095,.09)+noise(p*25.)*.10;shine=.35;}
  else if(m==7){c=vec3(.075,.075,.085)*(.8+.6*step(.5,fract(atan(q.y,q.x)*7.+along*11.)));shine=.3;}
  else if(m==8){c=vec3(.93,.86,.66);shine=.3;}
  else if(m==26)c=vec3(.2,.16,.12);
  else if(m==9){c=vec3(.12,.58,.52);shine=.9;}
  else if(m==10)c=mix(vec3(.45,.33,.17),vec3(.72,.57,.31),step(.5,fract((along+local.y*1.6)*14.)));
  else if(m==11)c=vec3(.46,.45,.44)*(.7+.6*noise(p*13.));
  else if(m==12){c=vec3(.60,.23,.15)*(.75+.5*noise(p*17.));c=mix(c,vec3(.75,.70,.62),step(.93,fract(along*5.5)));}
  else if(m==13){c=vec3(.62,.83,.92);alpha=.28+.6*smoothstep(.45,1.,length(away)/data.x);shine=1.6;}
  else if(m==14||m==19){c=m==19?vec3(.78,.16,.10):vec3(.45,.50,.58)*(.85+.25*noise(local*vec2(3.,60.)));shine=.9;
    if(m==19&&fract(along*3.)>.82)c=vec3(.9,.85,.7);}
  else if(m==15){c=vec3(.80,.45,.24);shine=1.1;}
  else if(m==16){c=vec3(.90,.94,.96)*(.8+.3*noise(p*45.));shine=.5;}
  else if(m==17){c=vec3(.72,.90,1.);alpha=.72;shine=1.5;}
  else if(m==20)c=vec3(.16,.15,.15)+step(.6,noise(p*60.))*.2;
  else if(m==21){c=mix(vec3(.85,.14,.16),vec3(.98,.8,.2),step(.5,fract(along*7.)));shine=.6;}
  else if(m==22)c=mix(vec3(.24,.13,.07),vec3(.46,.28,.14),grain)*(.9+.1*step(.03,fract(along*2.9)));
  else if(m==23){c=mix(vec3(.50,.09,.12),vec3(.70,.18,.17),noise(vec2(local.y*55.,along*3.)));c*=.8+.3*sin(along*26.+noise(p*6.)*3.);}
  else if(m==24)c=mix(vec3(.45,.28,.13),vec3(.66,.46,.23),grain)*(.75+.25*step(.06,fract(local.y*11.)));
  else if(m==25){c=vec3(.42,.45,.42)*(.8+.3*step(.5,fract((along+local.y)*16.)));}
  else c=vec3(.6);
  c*=1.-.45*wet;shine+=wet*.6;
  // Char eats the colour, in patches, and cracks.
  float patchy=noise(p*16.)*.6+noise(p*41.)*.4;
  float black=smoothstep(patchy*.8,patchy*.8+.2,charred*1.7);
  if(m!=13&&m!=14&&m!=15&&m!=17){
    c=mix(c,vec3(.045,.038,.035),black);
    float crack=smoothstep(.09,.0,abs(noise(p*23.)-.5))*black;
    c=mix(c,vec3(.14,.11,.10),crack*.6);
    if(charred>.55&&(m==3||m==10||m==1||m==2||m==23))c=mix(c,vec3(.55,.52,.49),smoothstep(.55,.9,charred)*noise(p*30.));
  }
  c=c*(.35+.8*diff)+spec*shine*vec3(1.,.9,.75);
  c*=1.-.55*smoothstep(-.022,0.,dist);
  // Embers in the cracks, and the glow of hot metal and stone.
  float glow=smoothstep(280.,750.,heat);
  if(m==14||m==15||m==11||m==12||m==19){
    vec3 hot=mix(vec3(.55,.02,0.),mix(vec3(1.,.35,0.),vec3(1.,.82,.35),smoothstep(750.,1000.,heat)),smoothstep(500.,780.,heat));
    c=mix(c,hot,smoothstep(420.,800.,heat)*(m==14||m==15?.95:.5));
  }else{
    float vein=smoothstep(.12,.0,abs(noise(p*19.+7.)-.5));
    c+=vec3(1.,.32,.04)*glow*(.25+1.4*vein)*(.3+charred)*(.7+.5*noise(p*9.+heat*.05));
  }
  color=vec4(c*cover*alpha,cover*alpha);
}`;

const EMIT_FS = `#version 300 es
precision highp float;in vec2 uv;out vec4 color;uniform sampler2D fa;uniform vec2 cells;
void main(){
  vec4 g=texture(fa,(uv*(cells-vec2(2,3))+1.)/cells);
  float e=smoothstep(330.,1100.,g.r);
  color=vec4(mix(vec3(1.,.28,.04),vec3(1.,.72,.34),smoothstep(700.,1300.,g.r))*e,1);
}`;

const BLUR_FS = `#version 300 es
precision highp float;in vec2 uv;out vec4 color;uniform sampler2D image;uniform vec2 step_;
void main(){vec3 c=vec3(0);float w[7]=float[7](.20,.17,.13,.09,.05,.025,.01);
  c+=texture(image,uv).rgb*w[0];
  for(int i=1;i<7;i++){c+=(texture(image,uv+step_*float(i)).rgb+texture(image,uv-step_*float(i)).rgb)*w[i];}
  color=vec4(c/1.3,1);}`;

const LIGHT_FS = `#version 300 es
precision highp float;in vec2 uv;out vec4 color;
uniform sampler2D scene,near,far,fb;uniform vec2 cells,world,source;uniform float strength,time,lamp;
vec4 at(vec2 q){return texture(fb,(q*(cells-vec2(2,3))+1.)/cells);}
void main(){
  vec3 base=texture(scene,uv).rgb;
  vec4 g=at(uv);
  // March toward the heart of the fire: what stands between casts a soft moving shadow.
  vec2 to=source/world-uv;float shade=1.;
  float flick=.92+.08*sin(time*17.)*sin(time*7.3);
  for(int i=2;i<=18;i++){vec2 q=uv+to*float(i)/20.;shade*=1.-at(q).a*.13;}
  float reach=1./(1.+length(to*world)*.45);
  vec3 near_=texture(near,uv).rgb,far_=texture(far,uv).rgb;
  vec3 light=(near_*6.+far_*9.)*flick*(.45+.55*shade)+vec3(1.,.50,.18)*strength*reach*(.1+.9*shade)*2.8*flick;
  // The laboratory has two hanging lamps; the house only has the night.
  vec2 p=uv*world;
  vec3 lamps=vec3(1.5,1.35,1.1)*(exp(-length((p-vec2(4.,8.2))*vec2(.6,.33)))+exp(-length((p-vec2(12.,8.2))*vec2(.6,.33))));
  // Small lamps under each ceiling of the house, so that the rooms can be seen at once.
  float inside=smoothstep(.0,.15,p.y-.45)*step(2.2,p.x)*step(p.x,13.8);
  vec3 rooms=vec3(0);
  vec2 bulbs[5]=vec2[5](vec2(4.4,2.95),vec2(10.6,2.95),vec2(4.2,5.45),vec2(10.6,5.45),vec2(7.6,7.3));
  float floors[5]=float[5](.45,.45,3.15,3.15,5.7);
  for(int i=0;i<5;i++){vec2 d=p-bulbs[i];rooms+=vec3(1.,.78,.5)*exp(-length(d*vec2(.55,.9)))*step(floors[i],p.y)*step(p.y,bulbs[i].y+.25)*(i==4?.5:1.);}
  vec3 night=mix(vec3(.62,.70,.98)+rooms*1.15*inside,vec3(.85,.82,.85)+lamps*1.4,lamp);
  vec3 c=base*(night+light);
  c=mix(c,c*vec3(.22,.20,.19),clamp(g.b*1.3,0.,.85));
  c=c/(1.+c*.26);
  color=vec4(c,1);
}`;

const FLAME_FS = `#version 300 es
precision highp float;in vec2 uv;out vec4 color;
uniform sampler2D scene,fa,fb,near;uniform vec2 cells,world,tintAt;uniform float time,tint;
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*noise(p);p=p*2.07+11.3;a*=.5;}return s;}
vec2 grid(vec2 q){return (q*(cells-vec2(2,3))+1.)/cells;}
vec3 blackbody(float t){
  vec3 c=mix(vec3(.35,.02,0.),vec3(.95,.20,.01),smoothstep(450.,750.,t));
  c=mix(c,vec3(1.,.52,.05),smoothstep(720.,950.,t));
  c=mix(c,vec3(1.,.80,.30),smoothstep(930.,1200.,t));
  return mix(c,vec3(1.,.95,.78),smoothstep(1200.,1550.,t));
}
void main(){
  vec2 p=uv*world;
  float here=texture(fa,grid(uv)).r;
  vec2 warp=vec2(fbm(p*3.6-vec2(0,time*2.6))-.5,fbm(p*3.6+9.-vec2(0,time*3.1))-.5);
  // Hot air bends what lies behind it.
  vec2 bend=warp*.006*smoothstep(60.,500.,here);
  vec3 c=texture(scene,uv+bend).rgb;
  // Finer tongues than the grid holds, after the refinement idea of Horvath and Geiger.
  vec2 fine=vec2(fbm(p*9.-vec2(0,time*6.5))-.5,fbm(p*9.+4.-vec2(0,time*7.))-.5);
  vec2 q=uv+(warp*.17+fine*.10)/world*smoothstep(100.,600.,here+texture(fa,grid(uv-vec2(0,.02))).r);
  vec4 g=texture(fa,grid(q)),h=texture(fb,grid(q));
  float soot=g.g,vapor=g.b,burn=g.a,t=g.r;
  vec3 lit=texture(near,uv).rgb;
  float body=.6+.8*fbm(p*2.4-vec2(time*.2,time*.7));
  float smoke=1.-exp(-soot*9.*body*body);
  c=mix(c,vec3(.17,.145,.14)*body+lit*.45,smoke*.93);
  float steam=1.-exp(-max(vapor-.05,0.)*5.*body);
  c=mix(c,vec3(.62,.66,.74)*(.55+.45*body)+lit*.5,steam*.8);
  // Separated tongues: noise stretched upward, rising faster than the gas.
  float tongue=fbm(vec2(p.x*7.5+warp.x*5.,p.y*3.2-time*6.5));
  float flame=smoothstep(330.,720.,t+(tongue-.5)*520.)*smoothstep(.015,.2,burn+(t-500.)*.0009);
  float core=smoothstep(820.,1250.,t+(tongue-.5)*300.)*smoothstep(.1,.7,burn);
  vec3 fire=mix(vec3(.78,.13,.0),vec3(1.,.50,.03),smoothstep(420.,780.,t+(tongue-.5)*350.));
  fire=mix(fire,vec3(1.,.83,.26),smoothstep(720.,1050.,t+(tongue-.5)*350.));
  fire=mix(fire,vec3(1.,.97,.85),core);
  fire*=flame*(.75+1.1*tongue)*(1.25+core);
  // A blue root where fresh fuel meets plenty of oxygen, before it gets hot.
  fire+=vec3(.10,.30,1.)*smoothstep(.015,.09,h.r)*smoothstep(.12,.21,h.g)*smoothstep(.04,.4,burn)*(1.-smoothstep(750.,1050.,t))*1.2;
  if(tint!=0.){float k=smoothstep(.9,.15,length(p-tintAt))*abs(sign(tint));
    vec3 other=tint>0.?vec3(.15,1.,.55):vec3(1.,.55,.02);fire=mix(fire,other*dot(fire,vec3(.5)),k*.85);}
  // Exposure curve, then the bloom of the flames on the air around them.
  fire=1.-exp(-fire*1.7);
  c=c*(1.-clamp(max(fire.r,fire.g)*.75,0.,.75))+fire*(1.-smoke*.4);
  c+=texture(near,uv).rgb*.55;
  c+=vec3(1.,.42,.08)*smoothstep(250.,900.,t)*.07;
  c=c/(1.+max(c-1.,0.));
  c+=(hash(uv*911.+time)-.5)/150.;
  color=vec4(c,1);
}`;
