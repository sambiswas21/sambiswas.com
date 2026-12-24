// The twelve plush friends behind "touch". All original characters: one
// signed-distance scene ray-marched on the GPU, then a second pass that
// turns the picture into coloured text characters, like the knot.
// touch.js opens the page and runs the shelf; this file only draws.
(function () {
  var NAMES = ['Pip', 'Clover', 'Biscuit', 'Ember', 'Guac', 'Butter', 'Bao', 'Olive', 'Nori', 'Dot', 'Aayu', 'Santa Mouse'];
  var KINDS = ['big-eared something', 'bunny', 'bear', 'dragon', 'avocado', 'toast', 'steamed bun', 'octopus', 'penguin', 'toadstool', 'cloud unicorn', 'mouse in a santa hat'];
  var REACH = [.72, .7, .74, .74, .62, .5, 1.05, .86, .82, .8, .74, .76];      // how far forward the arms go round a friend
  var GAP = [1.06, .88, .94, .9, .96, 1.0, 1.16, 1.06, .9, 1.3, .98, 1.0];   // how far from the middle each one stands in a hug
  var RAMP = '.,-~:;=!*#%@';

  var SCENE = `#version 300 es
precision highp float; out vec4 O;
uniform vec2 res, org, span; uniform float yawV, T, lift; uniform int N, id;
uniform vec4 A0, A1, B0, B1; // x,y,lean,yaw | side,hug,wiggle,squash
uniform float glad;
float ell(vec3 p, vec3 r){ float k0=length(p/r), k1=length(p/(r*r)); return k0*(k0-1.)/max(k1,1e-5); }
float cap(vec3 p, vec3 a, vec3 b, float r){ vec3 q=p-a,d=b-a; return length(q-d*clamp(dot(q,d)/dot(d,d),0.,1.))-r; }
float rbox(vec3 p, vec3 b, float r){ vec3 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r; }
mat2 R(float a){ float c=cos(a),s=sin(a); return mat2(c,-s,s,c); }
float h13(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float noi(vec3 x){ vec3 i=floor(x),f=fract(x); f=f*f*(3.-2.*f);
 return mix(mix(mix(h13(i),h13(i+vec3(1,0,0)),f.x),mix(h13(i+vec3(0,1,0)),h13(i+vec3(1,1,0)),f.x),f.y),mix(mix(h13(i+vec3(0,0,1)),h13(i+vec3(1,0,1)),f.x),mix(h13(i+vec3(0,1,1)),h13(i+vec3(1,1,1)),f.x),f.y),f.z); }
uniform float reach;
vec3 C; // colour of the nearest part, carried along with the distance
void add(inout float d, float e, vec3 c, float k){ float h=clamp(.5+.5*(d-e)/k,0.,1.); C=mix(C,c,smoothstep(.25,.75,h)); d=mix(d,e,h)-k*h*(1.-h); }
vec3 mir(vec3 p){ return vec3(abs(p.x),p.yz); }
// arms: at the sides, or round the friend. s = side of the friend, h = hug
void arms(inout float d, vec3 p, float s, float h, float w, float y, vec3 c, float r){
  float lv=s*.13; r*=1.+.12*h;                                   // one friend hugs high, the other low, so the arms cross
  vec3 a=vec3(s*w,y,.1), b=mix(vec3(s*(w+.24),y-.5,.22), vec3(s*(w+.5),y+.1,-.35), h);
  add(d, cap(p,a,b,r), c, .1);
  a=vec3(-s*w,y,.1); b=mix(vec3(-s*(w+.24),y-.5,.22), vec3(s*(w+.62),y+.02+lv,reach), h);
  vec3 m=mix((a+b)*.5, vec3(s*w*.25,y-.12+lv*.6,reach+.12), h);
  add(d, min(cap(p,a,m,r),cap(p,m,b,r)), c, .1); }
void feet(inout float d, vec3 p, float x, vec3 c, vec3 r){ vec3 q=mir(p); add(d, ell(q-vec3(x,-1.38,.2),r), c, .08); }
float map(vec3 p, float s, float h, float w){
  float d=1e3; vec3 q=mir(p), e; C=vec3(1);
  if(id==0){ vec3 c=vec3(.66,.60,.60), i=vec3(.93,.72,.70);                       // Pip: enormous ears
    d=ell(p-vec3(0,.3,0),vec3(1.05,.9,.85)); C=c; add(d,ell(p-vec3(0,-.85,0),vec3(.68,.68,.58)),mix(c,vec3(.95,.9,.85),smoothstep(.55,.35,length(p.xy-vec2(0,-.85)))*step(0.,p.z)),.25);
    e=q-vec3(.66,.92,0); e.xy=R(-.72+w)*e.xy; float ea=ell(e-vec3(0,.42,0),vec3(.36,.68,.15)); add(d,ea,mix(c,i,smoothstep(.02,.1,e.z)*smoothstep(.3,.2,length((e.xy-vec2(0,.42))*vec2(1.,.55)))),.12);
    arms(d,p,s,h,.55,-.62,c,.17); feet(d,p,.34,c,vec3(.25,.17,.32)); }
  else if(id==1){ vec3 c=vec3(.97,.90,.82), i=vec3(.96,.72,.72);                  // Clover: one ear up, one tipped over
    d=ell(p-vec3(0,.32,0),vec3(.84,.76,.74)); C=c; add(d,ell(p-vec3(0,-.82,0),vec3(.64,.7,.56)),c,.2);
    e=p-vec3(-.36,.85,-.05); e.xy=R(-.12+w)*e.xy; add(d,ell(e-vec3(0,.6,0),vec3(.21,.68,.13)),mix(c,i,smoothstep(.02,.09,e.z)*smoothstep(.13,.08,abs(e.x))),.1);
    e=p-vec3(.36,.85,-.05); e.xy=R(.2-w)*e.xy; add(d,cap(e,vec3(0),vec3(0,.5,0),.16),c,.1); e-=vec3(0,.62,.02); e.xy=R(2.0-w)*e.xy; add(d,ell(e-vec3(0,.34,.04),vec3(.2,.44,.13)),mix(c,i,smoothstep(.02,.09,e.z)*smoothstep(.13,.08,abs(e.x))),.12);
    add(d,length(p-vec3(0,-1.0,-.6))-.22,vec3(1),.05); arms(d,p,s,h,.5,-.56,c,.155); feet(d,p,.33,c,vec3(.22,.17,.36)); }
  else if(id==2){ vec3 c=vec3(.78,.52,.31), l=vec3(.95,.82,.64);                  // Biscuit: honey bear
    d=ell(p-vec3(0,.35,0),vec3(.9,.8,.76)); C=c; add(d,ell(p-vec3(0,-.8,0),vec3(.76,.74,.64)),mix(c,l,smoothstep(.5,.36,length((p.xy-vec2(0,-.86))*vec2(1.,.9)))*step(0.,p.z)),.2);
    e=q-vec3(.68,.98,0); add(d,ell(e,vec3(.3,.3,.17)),mix(c,l,smoothstep(.05,.13,e.z)*smoothstep(.2,.14,length(e.xy))),.08);
    add(d,ell(p-vec3(0,.12,.64),vec3(.34,.26,.22)),l,.06); arms(d,p,s,h,.62,-.55,c,.18); feet(d,p,.42,mix(c,l,smoothstep(.45,.5,p.z)),vec3(.26,.24,.28)); }
  else if(id==3){ vec3 c=vec3(.93,.49,.38), l=vec3(1.,.85,.66), g=vec3(.99,.76,.38); // Ember: small dragon
    d=ell(p-vec3(0,.36,0),vec3(.86,.74,.76)); C=c; float st=smoothstep(.35,.65,abs(fract(p.y*5.)-.5)*2.); add(d,ell(p-vec3(0,-.8,0),vec3(.68,.72,.6)),mix(c,l*(.92+.08*st),smoothstep(.46,.36,abs(p.x)*1.25)*smoothstep(.0,.2,p.z)),.2);
    add(d,ell(p-vec3(0,.14,.62),vec3(.42,.27,.26)),mix(c,l,.45),.12);
    e=q-vec3(.42,1.02,0); e.xy=R(.35)*e.xy; add(d,cap(e,vec3(0),vec3(0,.3,-.05),.11-.05*clamp(e.y*3.,0.,1.)),l,.05);
    for(int k=0;k<3;k++){ float f=float(k); add(d,ell(p-vec3(0,1.13-.3*f*f*.35,-.12-.33*f),vec3(.09,.2-.02*f,.16)),g,.04); }
    e=q-vec3(.72,-.42,-.38); e.xy=R(.9+w*2.)*e.xy; add(d,ell(e-vec3(0,.34,0),vec3(.27,.46,.08)),g,.06);
    add(d,cap(p,vec3(.2,-1.2,-.4),vec3(.95,-1.25,-.35),.17),c,.12); arms(d,p,s,h,.54,-.55,c,.155); feet(d,p,.36,c,vec3(.24,.18,.34)); }
  else if(id==4){ vec3 c=vec3(.33,.47,.24), l=vec3(.86,.89,.55), b=vec3(.55,.33,.20); // Guac: half an avocado
    float a=length((p-vec3(0,-.42,0))/vec3(1.,1.,.62))-.98, t=length((p-vec3(0,.72,0))/vec3(1.,1.,.72))-.58; float k=.75, hh=clamp(.5+.5*(a-t)/k,0.,1.); d=(mix(a,t,hh)-k*hh*(1.-hh))*.75;
    float cut=p.z-.36; d=max(d,cut)-.06; float a2=length(p.xy-vec2(0,-.42))-.98, t2=length(p.xy-vec2(0,.72))-.58, h2=clamp(.5+.5*(a2-t2)/k,0.,1.); C=mix(c,l,smoothstep(.2,.34,p.z)*smoothstep(-.12,-.2,mix(a2,t2,h2)-k*h2*(1.-h2)));
    add(d,ell(p-vec3(0,-.62,.36),vec3(.44,.44,.3)),b,.04); add(d,cap(p,vec3(0,1.25,0),vec3(.05,1.48,0),.06),b,.05); e=p-vec3(.2,1.5,0); e.xy=R(1.1+w)*e.xy; add(d,ell(e,vec3(.12,.26,.06)),vec3(.5,.68,.34),.03);
    arms(d,p,s,h,.86,-.3,c,.14); feet(d,p,.38,c,vec3(.21,.16,.3)); }
  else if(id==5){ vec3 c=vec3(.72,.44,.22), l=vec3(.98,.86,.62), b=vec3(1.,.88,.42);   // Butter: a slice of toast
    float bx=rbox(p-vec3(0,-.3,0),vec3(.92,1.,.3),.24), tp=min(length((q-vec3(.52,.66,0))/vec3(1,1,.62))-.5, rbox(p-vec3(0,.68,0),vec3(.6,.42,.3),.24)); d=1e3; add(d,bx,c,.01); add(d,tp*.8,c,.18); d-=.03;
    float in2=min(max(abs(p.x)-.76,abs(p.y+.3)-.84),length(q.xy-vec2(.5,.64))-.36); in2=min(in2,max(abs(p.x)-.5,abs(p.y-.6)-.36)); C=mix(c,l,smoothstep(.04,-.05,in2)*step(.05,p.z));
    e=p-vec3(-.12,1.24,.02); e.xy=R(-.14+w*.5)*e.xy; add(d,rbox(e,vec3(.3,.14,.24),.08),b,.05); add(d,ell(p-vec3(.3,.93,.3),vec3(.1,.24,.06)),b,.08);
    arms(d,p,s,h,.9,-.35,c,.14); feet(d,p,.42,c,vec3(.22,.17,.32)); }
  else if(id==6){ vec3 c=vec3(.98,.95,.90), t=vec3(.80,.62,.42);                 // Bao: a steamed bun in its paper
    float an=atan(p.x,p.z), pl=.045*sin(an*11.+p.y*2.5)*smoothstep(.1,1.,p.y); d=ell(p-vec3(0,-.32,0),vec3(1.2,1.02,1.02))+pl; C=c;
    add(d,ell(p-vec3(0,.72,0),vec3(.34,.26,.34))+pl*.8,c,.35); add(d,length((p-vec3(0,1.,0))*vec3(1.,1.1,1.))-.13,c*.97,.1); C*=1.-.09*smoothstep(-.01,-.045,pl);
    float zz=abs(fract(an*4.)-.5)*.22; e=p-vec3(0,-1.14,0); float cup=max(ell(e,vec3(1.12,.62,1.0)),e.y-.12-zz); add(d,cup-.03,t,.02);
    arms(d,p,s,h,.96,-.42,c,.155); }
  else if(id==7){ vec3 c=vec3(.62,.49,.76), l=vec3(.86,.75,.92);                 // Olive: octopus
    d=ell(p-vec3(0,.3,0),vec3(1.02,1.06,.92)); C=c; float sp=length(p.xy-vec2(-.5,.98)); sp=min(sp,length(p.xy-vec2(-.24,1.12))+.05); C=mix(C,l,smoothstep(.15,.11,sp)*step(0.,p.z));
    for(int k=0;k<7;k++){ float a=float(k)/7.*6.2832+.45, cu=.12*sin(T*1.7+float(k)); vec3 o=vec3(sin(a),0,cos(a)); vec3 a1=o*.45+vec3(0,-.62,0), b1=o*(.86+cu*.3)+vec3(0,-1.28,0), c1=o*1.2+vec3(0,-1.22+cu*.5+.08,0); add(d,min(cap(p,a1,b1,.2),cap(p,b1,c1,.17)),mix(c,l,smoothstep(-1.28,-1.42,p.y)),.13); }
    arms(d,p,s,h,.74,-.42,c,.165); }
  else if(id==8){ vec3 c=vec3(.25,.31,.43), l=vec3(.97,.96,.93), o=vec3(.97,.65,.28); // Nori: penguin
    d=ell(p-vec3(0,.38,0),vec3(.86,.82,.78)); C=c; add(d,ell(p-vec3(0,-.72,0),vec3(.84,.82,.7)),c,.3);
    float f=min(length((q.xy-vec2(.27,.38))*vec2(1.,.9))-.36,length((p.xy-vec2(0,-.72))*vec2(1.,.88))-.6); C=mix(C,l,smoothstep(.03,-.03,f)*smoothstep(.1,.25,p.z));
    add(d,ell(p-vec3(0,.2,.8),vec3(.17,.1,.17)),o,.02); add(d,cap(p,vec3(0,1.12,0),vec3(.12,1.36,-.05),.06),c,.08); add(d,cap(p,vec3(-.02,1.1,0),vec3(-.12,1.3,-.02),.05),c,.08);
    arms(d,p,s,h,.7,-.42,c,.15); feet(d,p,.36,o,vec3(.27,.12,.38)); }
  else if(id==10){ vec3 c=vec3(.95,.55,.67), l=vec3(1.,.86,.84);                  // Aayu: a pink unicorn with a cloud for a mane
    float fl=.05*noi(p*8.); d=ell(p-vec3(0,.3,0),vec3(.9,.78,.78))-fl; C=c; add(d,ell(p-vec3(0,-.82,0),vec3(.72,.72,.62))-fl,mix(c,l,smoothstep(.5,.34,length((p.xy-vec2(0,-.86))*vec2(1.1,.9)))*step(0.,p.z)),.2);
    add(d,ell(p-vec3(0,.0,.6),vec3(.46,.34,.27)),l,.08);
    e=q-vec3(.74,.86,-.02); e.xy=R(-.75+w)*e.xy; add(d,ell(e-vec3(0,.18,0),vec3(.16,.33,.1)),mix(c,l,smoothstep(.02,.07,e.z)),.08);
    e=p-vec3(.05,-.1,.84); e.xy=R(-.1+w)*e.xy; e.z+=.9*e.y*e.y; float tl=clamp(-e.y/.17,0.,1.); // a soft tongue: narrow at the mouth, round at the tip, curling down the chin
    add(d,(length(vec3(e.x,e.y+.17*tl,e.z*2.))-mix(.075,.105,tl))*.6,vec3(.93,.36,.43)*(1.-.22*smoothstep(.022,.0,abs(e.x))*smoothstep(.95,.5,tl)),.012);
    for(int k=0;k<9;k++){ float f=float(k), a=f*.4+.05; vec3 o=k<6?vec3(-.95*sin(a),.3+.82*cos(a),.12+.1*sin(f*2.)):vec3((f-7.)*.26+.1,1.0+.06*sin(f*3.),.3); // puffs over the head and down one side
      vec3 m=.5+.5*cos(vec3(0,2.1,4.2)+f*.8+T*.5); add(d,length(p-o)-.25-.03*sin(f*2.3)-fl,mix(vec3(.72,.88,.95),vec3(.95,.9,.98),m.x)*mix(vec3(1),vec3(.9,1.,.93),m.y),.07); }
    e=p-vec3(0,1.12,.3); float hy=clamp(e.y/.62,0.,1.); add(d,cap(e,vec3(0),vec3(0,.66,.12),.2-.15*hy)*.8,mix(vec3(.62,.5,.86),vec3(.93,.88,1.),smoothstep(-.2,.2,sin(e.y*32.+e.x*14.))),.02);
    add(d,length(p-vec3(.72,-1.02,-.35))-.26-fl,vec3(.78,.88,.96),.06); add(d,length(p-vec3(.98,-.8,-.4))-.2-fl,vec3(.9,.9,.98),.06);
    arms(d,p,s,h,.56,-.55,c,.17); feet(d,p,.38,mix(c,vec3(.62,.5,.86),smoothstep(.36,.42,p.z)),vec3(.24,.2,.32)); }
  else if(id==11){ vec3 c=vec3(.74,.60,.48), l=vec3(.98,.90,.79), k=vec3(.95,.66,.66), r=vec3(.86,.16,.17), t=vec3(.99,.97,.93), g=vec3(.22,.52,.33); // Santa Mouse
    d=ell(p-vec3(0,.3,0),vec3(.86,.74,.76)); C=c; add(d,ell(p-vec3(0,-.84,0),vec3(.7,.7,.6)),mix(c,l,smoothstep(.5,.36,length((p.xy-vec2(0,-.92))*vec2(1.1,.9)))*step(0.,p.z)),.2);
    e=q-vec3(.9,.66,-.08); e.xy=R(w)*e.xy; add(d,ell(e,vec3(.36,.38,.11)),mix(c,k,smoothstep(.02,.07,e.z)*smoothstep(.29,.23,length(e.xy))),.06);
    add(d,ell(p-vec3(0,.08,.66),vec3(.34,.23,.32)),l,.12); add(d,length(p-vec3(0,.2,.97))-.085,vec3(.93,.42,.46),.02);
    vec3 nk=p-vec3(0,-.32,.02); add(d,length(vec2(length(nk.xz)-.56,nk.y))-.12,g,.03); add(d,rbox(p-vec3(.24,-.62,.6),vec3(.11,.26,.05),.05),mix(g,l,step(p.y,-.78)),.03);   // scarf
    add(d,min(cap(p,vec3(-.3,-1.32,-.4),vec3(-1.02,-1.34,-.3),.065),cap(p,vec3(-1.02,-1.34,-.3),vec3(-1.2,-.88+w,-.3),.055)),k,.05);
    e=p-vec3(0,.93,0); e.xy=R(.1)*e.xy; add(d,ell(e-vec3(0,.12,0),vec3(.58,.42,.54)),r,.03); add(d,cap(e,vec3(.04,.36,0),vec3(.34,.68,0),.24),r,.16); add(d,cap(e,vec3(.36,.68,0),vec3(.8,.46+w,.12),.13),r,.12);   // the hat, tip flopped over
    float fz=.05*noi(p*10.); add(d,length(vec2(length(e.xz*vec2(1.,1.06))-.56,e.y+.02))-.12-fz,t,.02); add(d,length(e-vec3(.92,.3+w,.16))-.17-fz,t,.02);
    arms(d,p,s,h,.56,-.56,c,.15); feet(d,p,.36,k,vec3(.22,.14,.36)); }
  else { vec3 c=vec3(.98,.93,.84), r=vec3(.80,.33,.29);                          // Dot: toadstool
    d=ell(p-vec3(0,-.5,0),vec3(.76,1.08,.7)); C=c; e=p-vec3(0,.36,0); float k=max(ell(e,vec3(1.3,1.02,1.16)),-(e.y+.02))-.09;
    vec3 n=normalize(e/vec3(1.3,1.02,1.16)); float sp=1.; sp=min(sp,distance(n,normalize(vec3(-.42,.5,.75)))/1.15); sp=min(sp,distance(n,normalize(vec3(.35,.8,.5)))); sp=min(sp,distance(n,normalize(vec3(.72,.26,.6)))/.9); sp=min(sp,distance(n,normalize(vec3(-.9,.25,.25)))); sp=min(sp,distance(n,normalize(vec3(-.35,.95,-.1)))); sp=min(sp,distance(n,normalize(vec3(.05,.2,.95)))/.7);
    add(d,k,mix(mix(r,c,smoothstep(.24,.2,sp)),vec3(.95,.84,.74),smoothstep(.02,-.05,e.y)),.05); arms(d,p,s,h,.6,-.62,c,.145); feet(d,p,.34,c,vec3(.23,.16,.32)); }
  return d; }
vec3 loc(vec3 p, vec4 a, float sq){ p.xy-=a.xy; p.y+=1.5; p.xy=R(-a.z)*p.xy; p.y/=sq; p.xz*=sqrt(sq); p.y-=1.5; float c=cos(a.w),s=sin(a.w); return vec3(c*p.x-s*p.z,p.y,s*p.x+c*p.z); }
float one(vec3 p, vec4 a, vec4 b){ vec3 q=p-vec3(a.xy,0.)-vec3(0,.2,0); float bd=length(q)-2.45; if(bd>.3) return bd; return map(loc(p,a,b.w),b.x,b.y,b.z)*.86*min(b.w,1.); }
float scene(vec3 p){ float d=one(p,A0,A1); if(N>1){ vec3 c=C; float e=one(p,B0,B1); if(e<d) d=e; else C=c; } return d; }
// eyes, cheeks, mouth, drawn on whichever plush this point is on
vec4 fp(){ // eye x, eye y, size, mouth y
  if(id==0) return vec4(.40,.40,.135,.08); if(id==1) return vec4(.33,.38,.11,.1); if(id==2) return vec4(.36,.44,.11,.03); if(id==3) return vec4(.38,.50,.115,.06);
  if(id==4) return vec4(.24,.52,.095,.3); if(id==5) return vec4(.34,.12,.11,-.12); if(id==6) return vec4(.38,-.12,.115,-.34); if(id==7) return vec4(.38,.22,.135,-.06); if(id==8) return vec4(.29,.42,.11,-9.); if(id==10) return vec4(.38,.4,.125,-.02); if(id==11) return vec4(.36,.42,.115,.02); return vec4(.26,-.32,.10,-.54); }
void face(vec3 p, inout vec3 c, inout float gl, float g){
  if(p.z<.1) return; vec4 f=fp(); vec2 e=vec2(abs(p.x)-f.x,p.y-f.y); float r=f.z; vec3 ink=vec3(.13,.09,.09);
  c=mix(c,vec3(.97,.56,.55),.55*smoothstep(1.5,.2,length((e-vec2(r*1.35,-r*1.75))/vec2(r*1.2,r*.85))));
  float open=length(e/vec2(r,r*1.18*(1.-.8*smoothstep(0.,.6,g)))), arc=max(abs(length(e-vec2(0,-r*.35))-r)-r*.2,-(e.y+r*.1));
  if(g<.6){ float m=smoothstep(1.06,.94,open); c=mix(c,ink,m); gl=m; vec2 hi=vec2(p.x-sign(p.x)*f.x+r*.3,p.y-f.y-r*.4); c=mix(c,vec3(1),smoothstep(.34,.26,length(hi)/r)*step(g,.25)); }
  else c=mix(c,ink,smoothstep(.012,-.006,arc));
  if(id==1||id==0||id==2){ float ny=id==2?.22:id==1?.2:.2; float n=length((p.xy-vec2(0,ny))*vec2(1.,1.35)); c=mix(c,id==2?ink:vec3(.86,.45,.45),smoothstep(.085,.07,n)); }
  if(id==10) c=mix(c,vec3(.32,.09,.13),smoothstep(1.1,.85,length((p.xy-vec2(.03,-.085))/vec2(.135,.05))));   // the open mouth behind the tongue
  if(id==10) c=mix(c,vec3(.75,.32,.42),smoothstep(.035,.025,length(vec2(abs(p.x)-.13,p.y-.13))));
  if(id==3){ c=mix(c,vec3(.6,.25,.2),smoothstep(.035,.025,length(vec2(abs(p.x)-.13,p.y-.24)))); }
  float mw=.13+.04*g; vec2 m=vec2(p.x,p.y-f.w); float md=max(abs(m.y-(m.x*m.x/mw-.05))-.016,abs(m.x)-mw); c=mix(c,ink,smoothstep(.01,-.006,md)*.9); }
vec3 nrm(vec3 p){ vec2 e=vec2(.012,-.012); return normalize(e.xyy*scene(p+e.xyy)+e.yyx*scene(p+e.yyx)+e.yxy*scene(p+e.yxy)+e.xxx*scene(p+e.xxx)); }
void main(){ vec2 uv=((gl_FragCoord.xy-org)*2./res-1.)*span; uv.y+=lift;
  float cy=cos(yawV),sy=sin(yawV); vec3 ro=vec3(0,.9,11.), rd=normalize(vec3(uv.x,uv.y-.9+.0,-11.)); 
  ro.xz=mat2(cy,sy,-sy,cy)*ro.xz; rd.xz=mat2(cy,sy,-sy,cy)*rd.xz;
  float t=7.4,mn=1e3,tm=0.; bool hit=false; for(int i=0;i<80;i++){ float d=scene(ro+rd*t); if(d<mn){mn=d;tm=t;} if(d<.004){hit=true;break;} t+=d; if(t>14.5) break; }
  vec3 p=ro+rd*(hit?t:tm);
  float fz=noi(p*vec3(34.,34.,34.))*.6+noi(p*85.)*.4, a=1.; if(!hit){ a=smoothstep(0.,1.,1.-mn/(.012+.05*fz*fz)); if(a<=.01){ O=vec4(0); return; } }
  scene(p); vec3 c=C, n=nrm(p); float g1=glad, gl=0.;
  vec3 la=loc(p,A0,A1.w); if(N>1){ float da=one(p,A0,A1), db=one(p,B0,B1); if(db<da) la=loc(p,B0,B1.w); } face(la,c,gl,g1);
  float tex=noi(la*vec3(46.,30.,46.)+noi(la*9.)*3.); vec3 nn=normalize(n+(1.-gl)*.34*(vec3(noi(la*40.),noi(la*40.+7.),noi(la*40.+13.))-.5));
  vec3 L=normalize(vec3(-.55,.95,.75)); L.xz=mat2(cy,sy,-sy,cy)*L.xz; float wr=clamp((dot(nn,L)+.45)/1.45,0.,1.), sky=.5+.5*nn.y, nv=clamp(dot(n,-rd),0.,1.);
  float ao=1.; for(int i=1;i<4;i++){ float h=.11*float(i); ao-=(h-min(scene(p+n*h),h))*1.05/float(i); } ao=clamp(ao,.25,1.);
  float sh=1.; { float s=.12; for(int i=0;i<14;i++){ float d=scene(p+n*.03+L*s); sh=min(sh,7.*d/s); s+=clamp(d,.06,.3); if(sh<.02||s>3.) break; } sh=clamp(sh,0.,1.); sh=mix(.42,1.,sh); }
  vec3 lin=pow(c,vec3(1.75)); vec3 col=lin*(vec3(1.18,1.1,.99)*wr*sh+vec3(.52,.53,.57)*sky*ao+vec3(.16,.1,.08)*(1.-sky)*ao);
  col*=mix(1.,.89+.24*tex,1.-gl); col+=(1.-gl)*(lin*.55+.05)*pow(1.-nv,2.4)*(.55+.6*fz)*ao;
  if(gl>.5){ vec3 hv=normalize(L-rd); col+=pow(max(dot(n,hv),0.),60.)*.22; }
  col=1.-exp(-col*1.62); col=sqrt(clamp(col,0.,1.)); O=vec4(col*a,a); }`;

  // second pass: one glyph per cell, brighter spots get denser characters
  var GLYPHS = `#version 300 es
precision highp float; out vec4 O;
uniform sampler2D pic, font; uniform vec2 at, cell, cells, org, ss; uniform float H, al;
void main(){
  vec2 p=(vec2(gl_FragCoord.x,H-gl_FragCoord.y)-at)/cell, c=floor(p), f=p-c;
  if(c.x<0.||c.y<0.||c.x>=cells.x||c.y>=cells.y) discard;
  vec4 s=vec4(0); ivec2 o=ivec2(org)+ivec2(c.x,cells.y-1.-c.y)*ivec2(ss);
  for(int y=0;y<int(ss.y);y++) for(int x=0;x<int(ss.x);x++) s+=texelFetch(pic,o+ivec2(x,y),0);
  s/=ss.x*ss.y; if(s.a<.47) discard;
  vec3 k=s.rgb/s.a; float hi=max(max(k.r,k.g),max(k.b,.004)), q=pow(clamp((hi-.16)/.8,0.,1.),1.35), me=(k.r+k.g+k.b)/3.;
  k=clamp((me+(k-me)*1.25)*(.5+.5*q)/hi,0.,1.);
  float g=min(11.,floor(q*12.)), a=texture(font,vec2((g+clamp(f.x,.02,.98))/12.,f.y)).a*al;
  O=vec4(k*a,a); }`;
  var QUAD = '#version 300 es\nvoid main(){vec2 v=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(v*2.-1.,0,1);}';

  function Stage(canvas) {
    var g = canvas.getContext('webgl2', { alpha: false, antialias: false });
    if (!g) return null;
    var par = g.getExtension('KHR_parallel_shader_compile');
    function program(src) {
      var p = g.createProgram(), u = {};
      [[g.VERTEX_SHADER, QUAD], [g.FRAGMENT_SHADER, src]].forEach(function (d) { var o = g.createShader(d[0]); g.shaderSource(o, d[1]); g.compileShader(o); g.attachShader(p, o); });
      g.linkProgram(p);
      return { p: p, u: function (n) { return n in u ? u[n] : (u[n] = g.getUniformLocation(p, n)); } };
    }
    var scene = program(SCENE), glyphs = program(GLYPHS), pics = [], fonts = [];
    // true once the browser has finished building the shaders (it works on them in the background)
    this.ready = function () { return !par || (g.getProgramParameter(scene.p, par.COMPLETION_STATUS_KHR) && g.getProgramParameter(glyphs.p, par.COMPLETION_STATUS_KHR)); };
    this.lost = function () { return g.isContextLost(); };
    // an off-screen picture, w x h samples
    this.picture = function (slot, w, h) {
      var o = pics[slot]; if (o && o.w >= w && o.h >= h) return;
      if (o) { g.deleteTexture(o.t); g.deleteFramebuffer(o.f); }
      o = pics[slot] = { w: w, h: h, t: g.createTexture(), f: g.createFramebuffer() };
      g.bindTexture(g.TEXTURE_2D, o.t); g.texStorage2D(g.TEXTURE_2D, 1, g.RGBA8, w, h);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.NEAREST); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.NEAREST);
      g.bindFramebuffer(g.FRAMEBUFFER, o.f); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, o.t, 0);
    };
    // the character set at an exact cell size, so settled text is crisp
    this.font = function (slot, cw, ch) {
      cw = Math.max(1, Math.round(cw)); ch = Math.max(1, Math.round(ch));
      var o = fonts[slot]; if (o && o.cw === cw && o.ch === ch) return;
      if (o) g.deleteTexture(o.t);
      var c = document.createElement('canvas'), x; c.width = cw * 12; c.height = ch; x = c.getContext('2d');
      x.font = '700 ' + ch * 1.02 + 'px "JetBrains Mono", monospace'; x.textAlign = 'center'; x.fillStyle = '#fff';
      for (var i = 0; i < 12; i++) x.fillText(RAMP[i], (i + 0.5) * cw, 0.82 * ch);
      o = fonts[slot] = { cw: cw, ch: ch, t: g.createTexture() };
      g.bindTexture(g.TEXTURE_2D, o.t); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, c);
      [[g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]].forEach(function (q) { g.texParameteri(g.TEXTURE_2D, q[0], q[1]); });
    };
    // ray-march friends o.P of kind o.id into picture `slot`, at (x, y), w x h samples
    this.march = function (slot, x, y, w, h, o) {
      var u = scene.u;
      g.bindFramebuffer(g.FRAMEBUFFER, pics[slot].f); g.useProgram(scene.p); g.disable(g.BLEND);
      g.viewport(x, y, w, h);
      g.uniform2f(u('org'), x, y); g.uniform2f(u('res'), w, h); g.uniform2f(u('span'), o.sx, o.sy);
      g.uniform1f(u('yawV'), o.yaw || 0); g.uniform1f(u('T'), o.T || 0); g.uniform1f(u('lift'), o.lift || 0); g.uniform1f(u('glad'), o.glad || 0);
      g.uniform1i(u('id'), o.id); g.uniform1i(u('N'), o.P.length); g.uniform1f(u('reach'), REACH[o.id]);
      o.P.forEach(function (q, i) { g.uniform4f(u('AB'[i] + '0'), q.x, q.y, q.lean, q.yaw); g.uniform4f(u('AB'[i] + '1'), q.s, q.h, q.wig, q.sq); });
      g.drawArrays(g.TRIANGLES, 0, 3);
    };
    this.clear = function () { g.bindFramebuffer(g.FRAMEBUFFER, null); g.viewport(0, 0, canvas.width, canvas.height); g.clearColor(0, 0, 0, 1); g.clear(g.COLOR_BUFFER_BIT); };
    // put cells n x m of a picture on the page at device pixel (x, y), cell cw x ch
    this.print = function (slot, px, py, ss, n, m, x, y, cw, ch, font, alpha) {
      var u = glyphs.u, l = Math.max(0, Math.floor(x)), r = Math.min(canvas.width, Math.ceil(x + n * cw)), t = Math.max(0, Math.floor(y)), b = Math.min(canvas.height, Math.ceil(y + m * ch));
      if (r <= l || b <= t || alpha <= 0) return;
      g.bindFramebuffer(g.FRAMEBUFFER, null); g.useProgram(glyphs.p); g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
      g.viewport(l, canvas.height - b, r - l, b - t);
      g.activeTexture(g.TEXTURE1); g.bindTexture(g.TEXTURE_2D, fonts[font].t); g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, pics[slot].t);
      g.uniform1i(u('pic'), 0); g.uniform1i(u('font'), 1); g.uniform1f(u('H'), canvas.height); g.uniform1f(u('al'), alpha);
      g.uniform2f(u('at'), x, y); g.uniform2f(u('cell'), cw, ch); g.uniform2f(u('cells'), n, m); g.uniform2f(u('org'), px, py); g.uniform2f(u('ss'), ss[0], ss[1]);
      g.drawArrays(g.TRIANGLES, 0, 3);
    };
    this.ok = true;
  }
  window.sitePlush = { NAMES: NAMES, KINDS: KINDS, GAP: GAP, stage: function (c) { var s = new Stage(c); return s.ok ? s : null; } };
})();
