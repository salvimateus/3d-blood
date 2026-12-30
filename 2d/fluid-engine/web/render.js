// WebGL2 renderer of the engine: a cached background, the terrain from its distance field,
// instanced capsules and grains, and screen space passes for water and goo.
const NOISE = `
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*noise(p);p=p*2.03+17.1;a*=.5;}return s;}
`;

const FULL = `#version 300 es
out vec2 uv;
void main(){uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(uv*2.-1.,0,1);}`;

// Themes: 0 valley at dusk, 1 harbour room, 2 desert dig site, 3 sewer.
const BACKGROUND = `#version 300 es
precision highp float;
in vec2 uv;out vec4 color;uniform vec2 world;uniform int theme;
${NOISE}
float ridge(float x,float base,float amp,float f,float seed){return base+amp*(fbm(vec2(x*f+seed,seed))-.45)*2.;}
void main(){
  vec2 p=uv*world;vec3 c;
  if(theme==0){
    c=mix(vec3(.98,.70,.48),vec3(.28,.34,.62),smoothstep(.25,1.,uv.y));
    c+=vec3(1.,.75,.45)*exp(-length(p-vec2(11.6,6.4))*1.3)*.7;
    c=mix(c,vec3(1.,.93,.76),smoothstep(.52,.48,length(p-vec2(11.6,6.4))));
    float cl=fbm(p*vec2(.45,1.5)+3.);c=mix(c,vec3(1.,.80,.68),smoothstep(.55,.82,cl)*smoothstep(.55,.9,uv.y)*.65);
    for(int i=0;i<4;i++){float k=float(i);float h=ridge(p.x,6.0-k*1.25,1.5-k*.2,.32+k*.1,k*7.3+1.);
      vec3 m=mix(vec3(.55,.46,.62),vec3(.10,.19,.22),k/3.);
      if(i>1){float t=abs(fract(p.x*(2.6+k)+noise(vec2(p.x*7.,k)))-.5);h+=max(0.,.34-t*.8)*(noise(vec2(floor(p.x*(2.6+k)),k))+.2);}
      float a=smoothstep(.02,-.02,p.y-h);c=mix(c,mix(m,vec3(.86,.62,.55),smoothstep(h-2.2,h-3.6,p.y)*(.55-k*.13)),a);}
  }else if(theme==1){
    c=mix(vec3(.06,.13,.19),vec3(.13,.27,.34),uv.y);
    vec2 t=fract(p*vec2(.9,1.8)+vec2(floor(p.y*1.8)*.5,0));c*=.93+.09*smoothstep(.02,.05,min(t.x,t.y));
    vec2 w=p-vec2(8.,6.6);float win=length(w*vec2(.55,1.))-1.75;
    vec3 sea=mix(vec3(.95,.66,.45),vec3(.36,.52,.72),smoothstep(-1.2,1.4,w.y));
    sea=mix(sea,vec3(.10,.24,.36)+.08*noise(p*vec2(3.,14.)),smoothstep(.02,-.02,w.y+.45));
    sea+=vec3(1.,.8,.5)*exp(-length(w-vec2(.9,-.1))*4.);
    float isle=w.y+.45-max(0.,.3-abs(w.x+1.6)*.35-noise(vec2(w.x*6.,1.))*.08);
    sea=mix(sea,vec3(.12,.16,.24),smoothstep(.02,-.02,isle)*smoothstep(-.02,.02,w.y+.45));
    c=mix(c,sea,smoothstep(.01,-.01,win));
    c=mix(c,vec3(.55,.38,.18),smoothstep(.02,0.,abs(win)-.14));
    c+=vec3(.9,.7,.4)*.22*exp(-length((p-vec2(1.6,8.4))*vec2(1,.8))*.9);
    c+=vec3(.9,.7,.4)*.22*exp(-length((p-vec2(14.4,8.4))*vec2(1,.8))*.9);
  }else if(theme==2){
    c=mix(vec3(.99,.80,.52),vec3(.33,.58,.78),smoothstep(.2,1.,uv.y));
    c=mix(c,vec3(1.,.96,.82),smoothstep(.75,.7,length(p-vec2(3.2,7.1))));
    c+=vec3(1.,.8,.4)*exp(-length(p-vec2(3.2,7.1))*.9)*.45;
    for(int i=0;i<3;i++){float k=float(i);float h=ridge(p.x,4.6-k*1.2,.9,.2+k*.08,k*11.+4.);
      if(i==0)h=max(h,4.2+1.1*smoothstep(.45,.62,noise(vec2(p.x*.7,3.)))+.08*noise(vec2(p.x*5.,1.)));
      vec3 m=mix(vec3(.82,.55,.45),vec3(.58,.33,.22),k/2.);m*=.95+.08*sin(p.y*13.+fbm(p*2.)*4.);
      c=mix(c,m,smoothstep(.02,-.02,p.y-h));}
    float crane=min(max(abs(p.x-13.6)-.07,p.y-7.4),max(abs(p.y-7.4)-.07,abs(p.x-12.6)-1.7));
    crane=min(crane,max(abs(p.x-11.2)-.02,abs(p.y-6.6)-.8));
    c=mix(c,vec3(.45,.29,.25),smoothstep(.02,0.,crane)*.8);
  }else if(theme==4){
    c=mix(vec3(.13,.16,.30),vec3(.015,.025,.07),uv.y);
    c+=step(.9965,hash(floor(p*38.)))*vec3(.8,.85,1.)*smoothstep(.3,.7,uv.y);
    float moon=length(p-vec2(15.0,8.0));c=mix(c,vec3(.93,.93,.84)*(.85+.2*fbm(p*9.)),smoothstep(.34,.31,moon));c+=vec3(.5,.6,.85)*exp(-moon*2.2)*.3;
    float hill=1.1+fbm(vec2(p.x*.5,3.))*1.1;c=mix(c,vec3(.03,.05,.09),smoothstep(.03,-.03,p.y-hill));
    float roof=p.x<6.?6.85+(p.x-2.15)*.338:p.x<9.9?8.15-(p.x-6.)*.244:p.x<12.3?7.2:7.2-(p.x-12.3)*.23;
    float inside=step(2.3,p.x)*step(p.x,13.7)*step(.45,p.y)*step(p.y,roof);
    if(inside>0.){
      vec3 wall;float level=p.y<3.15?0.:p.y<5.7?1.:2.;
      if(level==0.&&p.x<7.75){vec2 t=fract(p*3.2);wall=vec3(.42,.52,.50)*(.9+.12*step(.06,min(t.x,t.y)));}
      else if(level==0.){wall=vec3(.55,.33,.24)*(.88+.16*step(.5,fract(p.x*3.4)));}
      else if(level==1.&&p.x<8.6){wall=vec3(.34,.36,.55)+.10*step(length(fract(p*2.6)-.5),.14);}
      else if(level==1.){wall=vec3(.30,.44,.31)*(.9+.12*step(.5,fract(p.x*5.)));}
      else wall=vec3(.30,.22,.16)*(.75+.4*noise(vec2(p.x*9.,p.y*.7)));
      wall*=.85+.25*fbm(p*2.);
      float floorY=level==0.?.45:level==1.?3.15:5.7;
      wall=mix(wall,wall*.6,smoothstep(.22,.17,p.y-floorY));
      wall*=.72+.28*smoothstep(0.,.5,p.y-floorY);
      vec2 frame=abs(p-vec2(9.6,2.15))-vec2(.42,.3);float picture=max(frame.x,frame.y);
      wall=mix(wall,vec3(.62,.45,.2),smoothstep(.02,0.,abs(picture)-.035));
      if(picture<0.)wall=mix(vec3(.3,.5,.62),vec3(.2,.34,.18),smoothstep(.05,-.05,p.y-2.1-.12*sin(p.x*7.)));
      float clock=length(p-vec2(3.5,4.75));wall=mix(wall,vec3(.86,.83,.72),smoothstep(.26,.24,clock));wall=mix(wall,vec3(.2),smoothstep(.02,0.,max(abs(p.x-3.5)-.008,abs(p.y-4.83)-.08))*step(clock,.24));
      c=wall*.85;
    }
    float chimney=max(abs(p.x-13.2)-.25,max(.45-p.y,p.y-7.9));c=mix(c,vec3(.24,.14,.12)*(.8+.3*step(.1,fract(p.y*6.))),smoothstep(.01,-.01,chimney));
  }else if(theme==5){
    c=mix(vec3(.20,.23,.26),vec3(.11,.13,.17),uv.y);
    vec2 g=p*vec2(1.5,3.);g.x+=mod(floor(g.y),2.)*.5;vec2 b=fract(g);c*=.82+.24*hash(floor(g));c*=.7+.3*smoothstep(.02,.08,min(min(b.x,1.-b.x),min(b.y,1.-b.y)*.6));
  }else{
    c=vec3(.085,.115,.10);
    vec2 g=p*vec2(1.6,3.2);g.x+=mod(floor(g.y),2.)*.5;vec2 b=fract(g);float id=hash(floor(g));
    float brick=smoothstep(.0,.09,min(min(b.x,1.-b.x)*.6,min(b.y,1.-b.y)*.3)*3.);
    c=mix(c*.55,vec3(.14,.16,.13)*(.7+.6*id),brick);
    c*=.75+.5*fbm(p*3.);
    c=mix(c,vec3(.12,.24,.08),smoothstep(.55,.75,fbm(p*.9+5.))*.8);
    c*=1.-.35*smoothstep(.6,.85,noise(vec2(p.x*5.,p.y*.35)));
    float pipe=min(abs(p.y-6.9)-.22,max(abs(p.x-12.9)-.2,6.9-p.y));
    float shade=1.-min(abs(p.y-6.9),abs(p.x-12.9))*2.6;
    c=mix(c,vec3(.20,.17,.13)*(.5+shade)*(.8+.4*fbm(p*8.)),smoothstep(.02,0.,pipe));
    c+=vec3(.55,.9,.35)*.2*exp(-length(p-vec2(4.2,8.2))*.8)+vec3(1.,.62,.25)*.22*exp(-length(p-vec2(13.8,4.6))*.9);
  }
  float v=length((uv-.5)*vec2(1.2,1.));c*=1.-v*v*.45;
  c+=(hash(uv*919.)-.5)/160.;
  color=vec4(c,1);
}`;

const COPY = `#version 300 es
precision highp float;in vec2 uv;out vec4 color;uniform sampler2D image,other;uniform float angle,aspect;
// A tilted tank: the picture turns, and what it uncovers shows the room, which stays still.
void main(){vec2 p=(uv-.5)*vec2(aspect,1);vec2 q=vec2(cos(angle)*p.x-sin(angle)*p.y,sin(angle)*p.x+cos(angle)*p.y)/vec2(aspect,1)+.5;
  color=all(equal(q,clamp(q,0.,1.)))?texture(image,q):texture(other,uv);}`;

const TERRAIN = `#version 300 es
precision highp float;
in vec2 uv;out vec4 color;
uniform sampler2D field,kinds;uniform vec2 world,cells;uniform float h;uniform int theme;
${NOISE}
vec2 at(vec2 p){return (p/h+1.5)/cells;}
float dist(vec2 p){return texture(field,at(p)).r;}
void main(){
  vec2 p=uv*world;
  float d=dist(p),aa=fwidth(p.x);
  float shade=smoothstep(.16,-.1,dist(p+vec2(-.16,.2)));
  vec4 under=vec4(0,0,0,.34*shade);
  float solid=smoothstep(aa,-aa,d);
  if(solid<=0.){color=under;return;}
  int m=int(texture(kinds,at(p+vec2(h*.5))).r*255.+.5);
  vec2 n=vec2(dist(p+vec2(.06,0))-dist(p-vec2(.06,0)),dist(p+vec2(0,.06))-dist(p-vec2(0,.06)));
  n/=max(length(n),1e-4);
  float grain=fbm(p*9.),big=fbm(p*1.7);
  vec3 c;
  if(m==2){c=mix(vec3(.30,.18,.11),vec3(.50,.32,.18),big);c*=.8+.4*grain;c+=step(.83,noise(p*17.))*.08;}
  else if(m==3){c=vec3(.42,.46,.50)*(.85+.3*noise(p*vec2(2.,40.)));vec2 r=fract(p*3.)-.5;c+=.18*smoothstep(.09,.05,length(r));}
  else if(m==4){c=vec3(.48,.30,.15)*(.75+.5*noise(vec2(p.x*3.,p.y*26.+fbm(p*2.)*6.)));}
  else if(m==5){c=vec3(.55,.75,.82)+.25*smoothstep(.6,.9,noise(vec2((p.x+p.y)*3.,1.)));}
  else if(m==6){vec2 g=p*vec2(2.2,3.6);g.x+=mod(floor(g.y),2.)*.5;vec2 b=fract(g);
    c=vec3(.46,.44,.43)*(.75+.4*hash(floor(g)))*(.82+.36*grain);c*=.55+.45*smoothstep(.0,.1,min(min(b.x,1.-b.x),min(b.y,1.-b.y)*.6));}
  else{vec2 g=p*2.3+vec2(fbm(p*2.),fbm(p*2.+9.));vec2 i=floor(g),f=fract(g);float a=8.,s=8.;float id=0.;
    for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec2 o=vec2(x,y);vec2 q=o+vec2(hash(i+o),hash(i+o+37.))-f;float l=dot(q,q);if(l<a){s=a;a=l;id=hash(i+o+5.);}else if(l<s)s=l;}
    float crack=smoothstep(.02,.22,sqrt(s)-sqrt(a));
    c=mix(vec3(.25,.22,.26),vec3(.47,.38,.34),id)*(.75+.5*grain)*(.6+.4*crack);}
  if(theme==2&&m!=3&&m!=4)c=mix(c,c*vec3(1.35,1.05,.72),.8);
  if(theme==3)c*=vec3(.62,.72,.58);
  float depth=-d;
  c*=1.-.45*smoothstep(.05,.7,depth);
  float light=dot(n,normalize(vec2(-.45,.9)));
  c+=max(light,0.)*smoothstep(.13,0.,depth)*vec3(.45,.33,.2);
  c*=1.-max(-light,0.)*smoothstep(.16,0.,depth)*.55;
  if((m==1||m==2)&&theme==0){
    float tuft=.09+.07*noise(vec2(p.x*23.,p.y*4.));
    float grass=smoothstep(.45,.75,n.y)*smoothstep(tuft+.02,tuft-.02,depth);
    c=mix(c,mix(vec3(.16,.34,.14),vec3(.55,.66,.22),noise(p*31.))*(1.15-depth*4.),grass);}
  if(theme==3&&m!=3){float slime=smoothstep(.3,.7,n.y)*smoothstep(.1,.02,depth)*smoothstep(.4,.6,noise(p*5.));c=mix(c,vec3(.2,.32,.1),slime);}
  c*=1.-.55*smoothstep(aa*3.,0.,depth);
  color=vec4(c*solid+under.rgb*(1.-solid),solid+under.a*(1.-solid));
}`;

const CAPSULE_VS = `#version 300 es
layout(location=0) in vec4 ends;layout(location=1) in vec4 info;
uniform vec2 world,offset;uniform float grow;
out vec2 p;flat out vec4 seg;flat out vec4 data;
void main(){
  vec2 corner=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;
  vec2 a=ends.xy,b=ends.zw,d=b-a;float l=length(d);vec2 t=l>1e-4?d/l:vec2(1,0),n=vec2(-t.y,t.x);
  float r=info.x>0.?info.x+grow:0.;
  p=(a+b)*.5+t*corner.x*(l*.5+r*1.1)+n*corner.y*r*1.1;
  seg=ends;data=info;data.x=r;
  gl_Position=vec4((p+offset)/world*2.-1.,0,1);
}`;

const CAPSULE_FS = `#version 300 es
precision highp float;
in vec2 p;flat in vec4 seg;flat in vec4 data;out vec4 color;uniform bool shadow;
${NOISE}
void main(){
  vec2 a=seg.xy,d=seg.zw-a,q=p-a;float l=length(d);vec2 t=l>1e-4?d/l:vec2(1,0),n=vec2(-t.y,t.x);
  float along=dot(q,t),h=clamp(along,0.,l);vec2 away=q-t*h;float dist=length(away)-data.x,aa=fwidth(p.x);
  float cover=smoothstep(aa,-aa,dist);
  if(cover<=0.||int(data.y+.5)==11)discard;
  if(shadow){color=vec4(0,0,0,.3*smoothstep(0.,-.09,dist));return;}
  int m=int(data.y+.5);vec2 local=vec2(along,dot(q,n));
  float s=clamp(dot(q,n)/data.x,-1.,1.);vec3 nrm=vec3(away/max(data.x,1e-4),sqrt(max(0.,1.-dot(away,away)/(data.x*data.x))));
  vec3 L=normalize(vec3(-.5,.75,.6));float diff=max(dot(nrm,L),0.),spec=pow(max(dot(nrm,normalize(L+vec3(0,0,1))),0.),32.);
  vec3 c;float shine=.15,alpha=1.;
  if(m==3){c=vec3(.46,.52,.60)*(.85+.25*noise(local*vec2(3.,60.)));shine=.9;
    float rivet=smoothstep(.028,.018,length(vec2(mod(along,.3)-.15,dot(q,n))));c+=rivet*.25;}
  else if(m==4){float g=noise(vec2(along*4.,s*9.+fbm(local*3.)*4.));c=mix(vec3(.33,.18,.08),vec3(.66,.43,.20),g);
    if(l>.3){float band=smoothstep(.045,.03,min(abs(along-.1),abs(along-l+.1)));c=mix(c,vec3(.22,.23,.26),band);}
    float end=length(away)/data.x;if(along<0.||along>l)c=mix(vec3(.72,.53,.30),vec3(.45,.27,.12),step(.5,fract(end*3.2)));}
  else if(m==5){c=vec3(.65,.85,.95);alpha=.3+.6*smoothstep(.5,1.,length(away)/data.x);shine=1.4;}
  else if(m==6){c=vec3(.45,.43,.42)*(.65+.7*fbm(p*11.));shine=.08;}
  else if(m==7){c=vec3(1.,.74,.18)*(.85+.3*noise(p*30.));shine=1.2;}
  else if(m==8){c=vec3(.75,.16,.10)*(.85+.3*noise(p*18.));shine=.5;}
  else if(m==9){c=vec3(.95,.72,.12)*(.85+.3*noise(p*18.));float st=step(.5,fract((along+dot(q,n))*4.));c=mix(c,vec3(.13),st*.0);shine=.55;}
  else if(m==10){c=vec3(.11,.12,.14)*(.8+.5*step(.5,fract(along*9.)));shine=.3;}
  else{c=vec3(.6,.6,.6);}
  c=c*(.42+.75*diff)+spec*shine*vec3(1.,.92,.78);
  c+=vec3(1.,.55,.3)*pow(max(dot(nrm.xy,vec2(.8,-.35)),0.),3.)*.18;
  c*=1.-.6*smoothstep(-.025,0.,dist);
  color=vec4(c*cover*alpha,cover*alpha);
}`;

const GRAIN_VS = `#version 300 es
layout(location=0) in vec4 g;layout(location=1) in vec4 old;
uniform vec2 world;uniform float scale,alpha,swell;
flat out float kind,seed;
void main(){
  vec2 p=g.w<10.&&distance(old.xy,g.xy)<.3?mix(old.xy,g.xy,alpha):g.xy;
  gl_Position=vec4(p/world*2.-1.,0,1);gl_PointSize=g.z*2.*scale*swell;
  kind=g.w<10.?g.w:0.;seed=g.w<10.?fract(float(gl_VertexID)*.618034):g.w-10.;
}`;

const GRAIN_FS = `#version 300 es
precision highp float;flat in float kind,seed;out vec4 color;uniform bool shadow;
void main(){
  vec2 q=gl_PointCoord*2.-1.;q.y=-q.y;float r=dot(q,q);if(r>1.)discard;
  if(shadow){color=vec4(0,0,0,.22);return;}
  int k=int(kind+.5);vec3 c;float gloss=0.;
  if(k==1){c=vec3(.91,.12,.22);gloss=1.;}else if(k==2){c=vec3(1.,.77,.08);gloss=1.;}else if(k==3){c=vec3(.10,.55,.95);gloss=1.;}
  else if(k==4){c=vec3(.93,.95,.98)*(.85+.2*seed);gloss=.5;}
  else{c=mix(vec3(.80,.54,.27),vec3(.98,.78,.45),seed);if(seed>.93)c*=.6;}
  vec3 n=vec3(q,sqrt(1.-r));float diff=max(dot(n,normalize(vec3(-.5,.7,.55))),0.);
  c=c*(.62+.52*diff)+gloss*pow(max(dot(n,normalize(vec3(-.3,.5,.8))),0.),24.)*.8;
  c*=1.-.25*smoothstep(.7,1.,r)*(.5+gloss);
  color=vec4(c,1);
}`;

const WATER_VS = `#version 300 es
layout(location=0) in vec2 pos;layout(location=1) in vec4 info;
uniform vec2 world;uniform float size,back,dt;uniform int mode;
flat out vec3 value;flat out float liquid;
void main(){
  vec2 v=(info.xy*255.-128.)/8.;
  vec2 p=pos*world-v*back*dt;
  gl_Position=vec4(p/world*2.-1.,0,1);
  float dense=info.w*255./40.;
  float code=info.z*255.;
  value=code>197.?vec3(0,length(v),dense):vec3(info.z*1.3,length(v),dense);
  liquid=code>197.?floor((code-200.)/7.+.5):0.;
  gl_PointSize=mode==0?size:size*(.32+.12*fract(float(gl_VertexID)*.618));
  if(mode==1&&dense>=1.3)gl_Position=vec4(2,2,2,1);
}`;

const WATER_FS = `#version 300 es
precision highp float;precision highp int;flat in vec3 value;flat in float liquid;out vec4 color;uniform int mode;
void main(){
  vec2 q=gl_PointCoord*2.-1.;float r=dot(q,q);if(r>1.)discard;
  if(mode==0){float w=(1.-r)*(1.-r);color=vec4(w,w*value.x,w*value.y,w*liquid);return;}
  float a=smoothstep(1.,.4,r)*.85;vec3 tone=liquid<.5?vec3(.55,.8,.95):liquid<1.5?vec3(.9,.6,.15):liquid<2.5?vec3(.7,.85,1.):liquid<3.5?vec3(.95,.88,.6):liquid<4.5?vec3(.97):liquid<5.5?vec3(.25,.55,.4):liquid<6.5?vec3(.8,.62,.35):vec3(.65,.5,.08);
  color=vec4(mix(tone,vec3(1),(liquid<.5?value.x:0.)+.6*smoothstep(.3,0.,length(q+vec2(.25,.3))))*a,a);
}`;

// How much water lies above each pixel, at low resolution so that it stays smooth.
const DEPTH = `#version 300 es
precision highp float;in vec2 uv;out vec4 color;uniform sampler2D splat;uniform float reach,level;
void main(){float d=0.;for(int i=1;i<=28;i++)d+=smoothstep(level*.2,level*2.,texture(splat,uv+vec2(0,float(i)*reach)).r);color=vec4(d/28.);}`;

const WATER_COMPOSITE = `#version 300 es
precision highp float;
in vec2 uv;out vec4 color;
uniform sampler2D scene,splat,field,under;uniform vec2 world,cells,texel;uniform float h,time,level;uniform int theme;
${NOISE}
float dens(vec2 o){return texture(splat,uv+o*texel).r;}
void main(){
  vec4 base=texture(scene,uv);
  vec4 s=texture(splat,uv);
  float c=s.r*.4+(dens(vec2(1.5,0))+dens(vec2(-1.5,0))+dens(vec2(0,1.5))+dens(vec2(0,-1.5)))*.15;
  float wall=smoothstep(-.035,.0,texture(field,(uv*world/h+1.5)/cells).r);
  float water=smoothstep(level*.75,level*1.15,c)*wall;
  if(water<=0.){color=base;return;}
  vec2 grad=vec2(dens(vec2(3,0))-dens(vec2(-3,0)),dens(vec2(0,3))-dens(vec2(0,-3)));
  vec2 p=uv*world;
  vec2 wob=vec2(noise(p*5.+time*vec2(.7,.3))-.5,noise(p*5.-time*vec2(.2,.8))-.5);
  vec3 behind=texture(scene,uv+wob*.006-grad*.002).rgb;
  float depth=(texture(under,uv).r*2.+texture(under,uv+vec2(texel.x*9.,0)).r+texture(under,uv-vec2(texel.x*9.,0)).r)*.25;
  vec3 top=theme==3?vec3(.30,.55,.22):vec3(.20,.66,.80),deep=theme==3?vec3(.04,.14,.07):vec3(.015,.16,.38);
  vec3 tint=mix(top,deep,depth);
  vec3 col=mix(behind,tint,.56+.3*depth);
  float caust=pow(1.-abs(noise(p*3.3+vec2(time*.5,0))-noise(p*3.3-vec2(0,time*.4))),6.);
  col+=vec3(.35,.7,.75)*caust*(1.-depth)*.22;
  // Deep water: darker to the bottom, with shafts of light, motes and rising bubbles.
  col*=mix(.72,1.,smoothstep(.04,.6,uv.y));
  float lean=p.x+p.y*.38;
  float shaft=smoothstep(.45,.8,noise(vec2(lean*1.7+time*.12,.7)))*(.5+.5*noise(vec2(lean*5.-time*.2,3.)));
  col+=vec3(.16,.42,.5)*shaft*smoothstep(.05,.75,uv.y)*(.35+.5*(1.-depth));
  vec2 mote=p*5.+vec2(sin(time*.23+p.y)*.35,time*.09);
  col+=vec3(.55,.8,.85)*step(.86,hash(floor(mote)))*smoothstep(.09,.02,length(fract(mote)-.5))*.4;
  vec2 rise=vec2(p.x*2.3+sin(p.y*3.+time)*.08,p.y*2.3-time*.8);
  float pick=hash(floor(rise)+7.);
  float ring=abs(length(fract(rise)-.5)-.07-.08*hash(floor(rise)));
  col+=vec3(.7,.92,1.)*step(.93,pick)*smoothstep(.035,.01,ring)*.45*smoothstep(.15,.5,depth);
  float speed=s.b/max(s.r,1e-3);
  col+=vec3(.18,.32,.38)*smoothstep(1.5,6.,speed)*.5;
  float edge=1.-smoothstep(level*1.05,level*2.,c);
  float up=clamp(-grad.y/(length(grad)+.05),0.,1.);
  col=mix(col,vec3(.72,.93,1.),edge*(.35+.55*up));
  col+=vec3(1.)*smoothstep(.82,1.,up)*edge*.35;
  float foam=s.g/max(s.r,1e-3);
  float bubbles=noise(p*24.+wob*3.)*.6+noise(p*51.)*.4;
  col=mix(col,vec3(.93,.97,1.),smoothstep(.3,.95,foam*(.4+1.3*bubbles))*.85);
  // Other liquids by their mean code: fuel, spirit, wax, foam, plastic, sand, oil.
  float kind=s.a/max(s.r,1e-3);
  if(kind>.4){vec4 look=kind<1.5?vec4(.86,.55,.10,.8):kind<2.5?vec4(.62,.78,.95,.55):kind<3.5?vec4(.93,.86,.62,.97):kind<4.5?vec4(.95,.96,.93,1):kind<5.5?vec4(.20,.45,.30,.97):kind<6.5?vec4(.76,.58,.32,1):vec4(.55,.40,.05,.92);
    vec3 own=look.rgb*(.75+.35*(1.-depth)+.15*noise(p*31.));
    col=mix(col,mix(behind,own,look.a),smoothstep(.4,.9,kind));}
  color=vec4(mix(base.rgb,col,water),1);
}`;

const GOO_VS = `#version 300 es
layout(location=0) in vec4 g;layout(location=1) in vec4 old;
uniform vec2 world;uniform float size,alpha;
flat out vec2 value;
void main(){
  vec2 p=distance(old.xy,g.xy)<.3?mix(old.xy,g.xy,alpha):g.xy;
  gl_Position=vec4(p/world*2.-1.,0,1);gl_PointSize=size*(.85+.3*fract(float(gl_VertexID)*.618));
  value=vec2(fract(float(gl_VertexID)*.381966),length(g.zw));
}`;

const GOO_FS = `#version 300 es
precision highp float;flat in vec2 value;out vec4 color;
void main(){vec2 q=gl_PointCoord*2.-1.;float r=dot(q,q);if(r>1.)discard;float w=(1.-r)*(1.-r);color=vec4(w,w*value.x,w*value.y,w);}`;

const GOO_COMPOSITE = `#version 300 es
precision highp float;
in vec2 uv;out vec4 color;
uniform sampler2D scene,splat;uniform vec2 world,texel;uniform float time,level;
${NOISE}
float dens(vec2 o){return texture(splat,uv+o*texel).r;}
void main(){
  vec4 base=texture(scene,uv);
  vec4 s=texture(splat,uv);
  float c=s.r*.4+(dens(vec2(2,0))+dens(vec2(-2,0))+dens(vec2(0,2))+dens(vec2(0,-2)))*.15;
  float goo=smoothstep(level*.85,level*1.1,c);
  float cast1=texture(splat,uv+vec2(-.008,.016)).r;
  vec3 back=base.rgb*(1.-.45*smoothstep(level*.3,level*2.,cast1)*(1.-goo));
  vec3 halo=vec3(.25,.42,.05)*smoothstep(level*.25,level,c)*(1.-goo)*.35;
  if(goo<=0.){color=vec4(back+halo,1);return;}
  vec2 grad=vec2(dens(vec2(4,0))-dens(vec2(-4,0)),dens(vec2(0,4))-dens(vec2(0,-4)));
  float thick=smoothstep(level,level*5.,c);
  vec3 n=normalize(vec3(-grad*1.1/(c+.4),.55));
  vec2 p=uv*world;
  float lumps=fbm(p*7.+vec2(s.g/max(s.r,1e-3)*.6,time*.15));
  n=normalize(n+vec3(noise(p*11.+time*.3)-.5,noise(p*11.-time*.2)-.5,0)*.5);
  vec3 L=normalize(vec3(-.45,.7,.55));
  float diff=max(dot(n,L),0.);
  vec3 col=mix(vec3(.55,.66,.10),vec3(.16,.27,.04),thick);
  col=mix(col,vec3(.34,.20,.08),smoothstep(.52,.72,lumps)*.75);
  float vein=1.-smoothstep(0.,.05,abs(noise(p*4.+fbm(p*3.)*2.5)-.5));
  col=mix(col,vec3(.07,.13,.03),vein*thick*.7);
  float pustule=smoothstep(.74,.82,noise(p*13.+s.g/max(s.r,1e-3)*2.));
  col=mix(col,vec3(.78,.76,.30),pustule*.6);
  col*=.45+.85*diff;
  col=mix(back,col,.72+.26*thick);
  float spec=pow(max(dot(n,normalize(L+vec3(0,0,1))),0.),48.);
  col+=vec3(.95,1.,.8)*spec*1.1+vec3(.8,.9,.55)*pow(max(dot(n,normalize(vec3(.6,-.2,.75))),0.),90.)*.7;
  float edge=1.-smoothstep(level*1.05,level*2.4,c);
  col=mix(col,vec3(.62,.82,.16),edge*.5);
  col*=1.-.55*smoothstep(level*1.25,level*.95,c);
  color=vec4(mix(back+halo,col,goo),1);
}`;

function createRenderer(canvas, overlay) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('WebGL2 não disponível');
  gl.getExtension('EXT_color_buffer_float');
  const g2 = overlay.getContext('2d');

  const compile = (vs, fs) => {
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    const uniforms = {};
    const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) {
      const { name } = gl.getActiveUniform(program, i);
      uniforms[name] = gl.getUniformLocation(program, name);
    }
    return { program, u: uniforms };
  };

  const programs = {
    background: compile(FULL, BACKGROUND), copy: compile(FULL, COPY), terrain: compile(FULL, TERRAIN),
    capsule: compile(CAPSULE_VS, CAPSULE_FS), grain: compile(GRAIN_VS, GRAIN_FS),
    water: compile(WATER_VS, WATER_FS), waterFull: compile(FULL, WATER_COMPOSITE), depth: compile(FULL, DEPTH),
    goo: compile(GOO_VS, GOO_FS), gooFull: compile(FULL, GOO_COMPOSITE),
  };
  // A page with fire.js has pieces that burn and a gas to draw.
  const burning = typeof FLAME_FS !== 'undefined';
  if (burning) {
    Object.assign(programs, {
      piece: compile(CAPSULE_VS, PIECE_FS), emit: compile(FULL, EMIT_FS), blur: compile(FULL, BLUR_FS),
      light: compile(FULL, LIGHT_FS), flame: compile(FULL, FLAME_FS), art: compile(ART_VS, ART_FS),
    });
  }

  const texture = (filter) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [key, value] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) {
      gl.texParameteri(gl.TEXTURE_2D, key, value);
    }
    return t;
  };
  const target = () => ({ tex: texture(gl.LINEAR), fbo: gl.createFramebuffer(), w: 0, h: 0 });
  const size = (t, w, h, format, type) => {
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, format, w, h, 0, gl.RGBA, type, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, 0);
    t.w = w;
    t.h = h;
  };
  const backdrop = target();
  const scene = target();
  const middle = target();
  const splat = target();
  const under = target();
  const field = texture(gl.LINEAR);
  const kinds = texture(gl.NEAREST);

  const buffer = (layout, instanced) => {
    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    for (const [location, count, type, normalized, stride, offset] of layout) {
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, count, type, normalized, stride, offset);
      if (instanced) gl.vertexAttribDivisor(location, 1);
    }
    return { vao, vbo };
  };
  const upload = (b, data) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, b.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STREAM_DRAW);
  };
  // A pair of buffers for data that is interpolated between the last two states.
  const pair = (stride) => {
    const now = gl.createBuffer();
    const old = gl.createBuffer();
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    [now, old].forEach((vbo, location) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, 4, gl.FLOAT, false, stride, 0);
    });
    return { vao, now, old };
  };
  const water = buffer([[0, 2, gl.UNSIGNED_SHORT, true, 8, 0], [1, 4, gl.UNSIGNED_BYTE, true, 8, 4]]);
  const gasA = texture(gl.LINEAR);
  const gasB = texture(gl.LINEAR);
  const lit = target();
  const glowA = target();
  const glowB = target();
  const glowC = target();
  const glowD = target();
  const capsules = buffer([[0, 4, gl.FLOAT, false, 32, 0], [1, 4, gl.FLOAT, false, 32, 16]], true);
  const grains = pair(16);
  const goo = pair(16);
  const empty = gl.createVertexArray();
  let partData = new Float32Array(0);

  let meta = null;
  let theme = 0;
  let stale = true;
  // Illustration of the parts that were there at the start: see art.js.
  let painted = null;
  const art = texture(gl.LINEAR);
  const owner = texture(gl.NEAREST);
  const figures = buffer([[0, 4, gl.FLOAT, false, 48, 0], [1, 4, gl.FLOAT, false, 48, 16], [2, 4, gl.FLOAT, false, 48, 32]], true);

  function paint(parts, count) {
    const scale = 120;
    const sheet = document.createElement('canvas');
    sheet.width = meta.width * scale;
    sheet.height = meta.height * scale;
    const g = sheet.getContext('2d');
    g.setTransform(scale, 0, 0, -scale, 0, sheet.height);
    paintHouse(g);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.bindTexture(gl.TEXTURE_2D, art);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    // Each pixel goes to the nearest part.
    const pixels = g.getImageData(0, 0, sheet.width, sheet.height).data;
    const w = sheet.width / 2;
    const h = sheet.height / 2;
    const ids = new Uint8Array(w * h * 4);
    const boxes = new Array(count);
    const buckets = new Map();
    for (let i = 0; i < count; i++) {
      const [ax, ay, bx, by, r] = parts.subarray(i * 8, i * 8 + 5);
      if (r <= 0) continue;
      for (let cx = Math.floor((Math.min(ax, bx) - 0.45) * 2); cx <= Math.floor((Math.max(ax, bx) + 0.45) * 2); cx++) {
        for (let cy = Math.floor((Math.min(ay, by) - 0.45) * 2); cy <= Math.floor((Math.max(ay, by) + 0.45) * 2); cy++) {
          const key = cx * 100 + cy;
          if (!buckets.has(key)) buckets.set(key, []);
          buckets.get(key).push(i);
        }
      }
    }
    for (let y = 0; y < h; y++) {
      const wy = (y + 0.5) / (scale / 2);
      for (let x = 0; x < w; x++) {
        if (pixels[((sheet.height - 1 - y * 2) * sheet.width + x * 2) * 4 + 3] < 8) continue;
        const wx = (x + 0.5) / (scale / 2);
        let best = 0.45;
        let found = -1;
        for (const i of buckets.get(Math.floor(wx * 2) * 100 + Math.floor(wy * 2)) ?? []) {
          const o = i * 8;
          const ax = parts[o];
          const ay = parts[o + 1];
          const dx = parts[o + 2] - ax;
          const dy = parts[o + 3] - ay;
          const l = dx * dx + dy * dy;
          const t = l ? Math.max(0, Math.min(1, ((wx - ax) * dx + (wy - ay) * dy) / l)) : 0;
          const d = Math.hypot(wx - ax - dx * t, wy - ay - dy * t) - parts[o + 4];
          if (d < best) {
            best = d;
            found = i;
          }
        }
        if (found < 0) continue;
        const at = (y * w + x) * 4;
        ids[at] = (found + 1) & 255;
        ids[at + 1] = (found + 1) >> 8;
        const b = (boxes[found] ??= [wx, wy, wx, wy, 0]);
        b[0] = Math.min(b[0], wx);
        b[1] = Math.min(b[1], wy);
        b[2] = Math.max(b[2], wx);
        b[3] = Math.max(b[3], wy);
        b[4]++;
      }
    }
    gl.bindTexture(gl.TEXTURE_2D, owner);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, ids);
    const pad = 1 / (scale / 2);
    painted = [];
    for (let i = 0; i < count; i++) {
      const b = boxes[i];
      if (!b || b[4] < 12) continue;
      const [ax, ay, bx, by] = parts.subarray(i * 8, i * 8 + 4);
      painted[i] = { box: [b[0] - pad, b[1] - pad, b[2] + pad, b[3] + pad], ax, ay, angle: Math.atan2(by - ay, bx - ax) };
    }
  }

  const use = (p, uniforms = {}) => {
    gl.useProgram(p.program);
    for (const [name, value] of Object.entries(uniforms)) {
      const location = p.u[name];
      if (location === undefined) continue;
      if (Array.isArray(value)) gl.uniform2f(location, value[0], value[1]);
      else if (Number.isInteger(value) && ['theme', 'mode', 'shadow', 'image', 'scene', 'splat', 'field', 'kinds', 'under', 'other', 'fa', 'fb', 'near', 'far', 'art', 'owner'].includes(name)) gl.uniform1i(location, value);
      else gl.uniform1f(location, value);
    }
  };
  const bind = (unit, tex) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.activeTexture(gl.TEXTURE0);
  };
  const full = (t) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fbo : null);
    gl.viewport(0, 0, t ? t.w : canvas.width, t ? t.h : canvas.height);
  };
  const triangle = () => {
    gl.bindVertexArray(empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const blend = (mode) => {
    if (!mode) return gl.disable(gl.BLEND);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, mode === 'add' ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
  };

  function resize() {
    const { width, height } = canvas;
    size(backdrop, width, height, gl.RGBA8, gl.UNSIGNED_BYTE);
    size(scene, width, height, gl.RGBA8, gl.UNSIGNED_BYTE);
    size(middle, width, height, gl.RGBA8, gl.UNSIGNED_BYTE);
    size(splat, width >> 1, height >> 1, gl.RGBA16F, gl.HALF_FLOAT);
    size(under, width >> 3, height >> 3, gl.RGBA8, gl.UNSIGNED_BYTE);
    size(lit, width, height, gl.RGBA8, gl.UNSIGNED_BYTE);
    for (const t of [glowA, glowB, glowC, glowD]) size(t, width >> 3, height >> 3, gl.RGBA16F, gl.HALF_FLOAT);
    stale = true;
  }

  return {
    resize,
    setup(m, look) {
      painted = null;
      meta = m;
      theme = look;
      stale = true;
    },
    terrain(sdf, material) {
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.bindTexture(gl.TEXTURE_2D, field);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, meta.gridW, meta.gridH, 0, gl.RED, gl.FLOAT, sdf);
      gl.bindTexture(gl.TEXTURE_2D, kinds);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, meta.gridW, meta.gridH, 0, gl.RED, gl.UNSIGNED_BYTE, material);
    },
    // New state from the physics: upload once, draw many times.
    state(now, before) {
      if (now.gasA) {
        for (const [t, data] of [[gasA, now.gasA], [gasB, now.gasB]]) {
          gl.bindTexture(gl.TEXTURE_2D, t);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, meta.gridW, meta.gridH, 0, gl.RGBA, gl.FLOAT, data);
        }
      }
      upload(water, now.water);
      const same = before && before.grainCount === now.grainCount;
      upload({ vbo: grains.now }, now.grains);
      upload({ vbo: grains.old }, same ? before.grains : now.grains);
      upload({ vbo: goo.now }, now.goo);
      upload({ vbo: goo.old }, before && before.gooCount === now.gooCount ? before.goo : now.goo);
    },
    draw(now, before, alpha, time, decorate, tilt = 0) {
      const world = [meta.width, meta.height];
      const cells = [meta.gridW, meta.gridH];
      const scale = canvas.width / meta.width;
      if (stale) {
        full(backdrop);
        blend(null);
        use(programs.background, { world, theme });
        triangle();
        stale = false;
      }
      full(scene);
      blend(null);
      bind(0, backdrop.tex);
      bind(5, backdrop.tex);
      const aspect = canvas.width / canvas.height;
      use(programs.copy, { image: 0, other: 5, angle: -tilt, aspect });
      triangle();

      blend('over');
      bind(1, field);
      bind(2, kinds);
      use(programs.terrain, { field: 1, kinds: 2, world, cells, h: meta.h, theme });
      triangle();

      // Capsules, with both ends interpolated.
      const count = now.partCount;
      if (partData.length !== count * 8) partData = new Float32Array(count * 8);
      const lerp = before && before.partCount === count;
      for (let i = 0; i < count; i++) {
        const o = i * 8;
        for (let k = 0; k < 4; k++) {
          const value = now.parts[o + k];
          const old = lerp ? before.parts[o + k] : value;
          partData[o + k] = Math.abs(value - old) < 0.5 ? old + (value - old) * alpha : value;
        }
        partData[o + 4] = now.parts[o + 4];
        partData[o + 5] = now.parts[o + 5];
        partData[o + 6] = now.parts[o + 6];
        partData[o + 7] = now.parts[o + 7];
      }
      // Painted parts are drawn from the illustration, the others as their material.
      let drawn = 0;
      let figureData = null;
      if (burning && theme === 4 && typeof paintHouse !== 'undefined') {
        if (!painted) paint(now.parts, count);
        figureData = new Float32Array(count * 12);
        for (let i = 0; i < count; i++) {
          const rest = painted[i];
          const o = i * 8;
          if (!rest || partData[o + 4] <= 0) continue;
          const turn = Math.atan2(partData[o + 3] - partData[o + 1], partData[o + 2] - partData[o]) - rest.angle;
          figureData.set([...rest.box, rest.ax, rest.ay, partData[o], partData[o + 1], turn, i + 1, partData[o + 6], partData[o + 7]], drawn * 12);
          drawn++;
          partData[o + 4] = 0;
        }
        upload(figures, figureData.subarray(0, drawn * 12));
      }
      const drawArt = (shadow) => {
        if (!drawn) return;
        bind(9, art);
        bind(10, owner);
        use(programs.art, { world, art: 9, owner: 10, shadow: shadow ? 1 : 0, offset: shadow ? [0.11, -0.14] : [0, 0] });
        gl.bindVertexArray(figures.vao);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, drawn);
      };
      upload(capsules, partData);
      const drawParts = (shadow) => {
        use(burning ? programs.piece : programs.capsule, { world, shadow: shadow ? 1 : 0, offset: shadow ? [0.11, -0.14] : [0, 0], grow: shadow ? 0.03 : 0 });
        gl.bindVertexArray(capsules.vao);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
      };
      const drawGrains = (shadow, source) => {
        if (!source.grainCount) return;
        use(programs.grain, { world, scale, alpha, swell: shadow ? 1.6 : 1.32, shadow: shadow ? 1 : 0 });
        gl.bindVertexArray(grains.vao);
        gl.drawArrays(gl.POINTS, 0, source.grainCount);
      };
      drawArt(true);
      drawParts(true);
      drawGrains(false, now);
      drawArt(false);
      drawParts(false);

      let last = scene;
      if (burning) {
        const pass = (to, program, uniforms) => {
          full(to);
          blend(null);
          use(program, uniforms);
          triangle();
        };
        bind(5, gasA);
        bind(6, gasB);
        pass(glowA, programs.emit, { fa: 5, cells });
        pass(glowB, programs.copy, { image: 0, other: 0, angle: 0, aspect: 1 });
        bind(7, glowA.tex);
        pass(glowB, programs.blur, { image: 7, step_: [2 / glowA.w, 0] });
        bind(7, glowB.tex);
        pass(glowC, programs.blur, { image: 7, step_: [0, 2 / glowA.h] });
        bind(7, glowC.tex);
        pass(glowB, programs.blur, { image: 7, step_: [7 / glowA.w, 0] });
        bind(7, glowB.tex);
        pass(glowD, programs.blur, { image: 7, step_: [0, 7 / glowA.h] });
        bind(0, scene.tex);
        bind(7, glowC.tex);
        bind(8, glowD.tex);
        const strength = Math.min(1.1, Math.sqrt(now.hud[17]) * 0.75);
        pass(lit, programs.light, { scene: 0, near: 7, far: 8, fb: 6, cells, world, source: [now.hud[22], now.hud[23]], strength, time, lamp: theme === 5 ? 1 : 0 });
        last = lit;
      }
      const under0 = last;
      if (now.waterCount) {
        full(splat);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        blend('add');
        const size = Math.max(3, meta.h * scale * 1.15);
        const flow = { world, size, back: 1 - alpha, dt: 1 / 60, mode: 0 };
        use(programs.water, flow);
        gl.bindVertexArray(water.vao);
        gl.drawArrays(gl.POINTS, 0, now.waterCount);
        full(under);
        blend(null);
        bind(3, splat.tex);
        use(programs.depth, { splat: 3, reach: 0.0085, level: 0.62 });
        triangle();
        bind(4, under.tex);
        full(middle);
        blend(null);
        bind(0, under0.tex);
        bind(3, splat.tex);
        use(programs.waterFull, { scene: 0, splat: 3, field: 1, under: 4, world, cells, h: meta.h, texel: [1 / splat.w, 1 / splat.h], time, level: 0.62, theme });
        triangle();
        blend('over');
        use(programs.water, { ...flow, size: size * 2, mode: 1 });
        gl.bindVertexArray(water.vao);
        gl.drawArrays(gl.POINTS, 0, now.waterCount);
        last = middle;
      }
      if (burning) {
        full(null);
        blend(null);
        bind(0, last.tex);
        bind(5, gasA);
        bind(6, gasB);
        bind(7, glowC.tex);
        use(programs.flame, { scene: 0, fa: 5, fb: 6, near: 7, cells, world, time, tint: now.hud[34], tintAt: [now.hud[32], now.hud[33]] });
        triangle();
      } else if (now.gooCount) {
        full(splat);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        blend('add');
        use(programs.goo, { world, size: meta.gooSize * scale * 0.5, alpha });
        gl.bindVertexArray(goo.vao);
        gl.drawArrays(gl.POINTS, 0, now.gooCount);
        full(null);
        blend(null);
        bind(0, last.tex);
        bind(3, splat.tex);
        use(programs.gooFull, { scene: 0, splat: 3, world, texel: [1 / splat.w, 1 / splat.h], time, level: meta.gooLevel });
        triangle();
      } else {
        full(null);
        blend(null);
        bind(0, last.tex);
        use(programs.copy, { image: 0, other: 5, angle: tilt, aspect });
        triangle();
      }

      g2.setTransform(1, 0, 0, 1, 0, 0);
      g2.clearRect(0, 0, overlay.width, overlay.height);
      // World units with y up.
      const k = overlay.width / meta.width;
      g2.setTransform(k, 0, 0, -k, 0, overlay.height);
      g2.translate(meta.width / 2, meta.height / 2);
      g2.rotate(-tilt);
      g2.translate(-meta.width / 2, -meta.height / 2);
      decorate?.(g2, now, time);
    },
  };
}
