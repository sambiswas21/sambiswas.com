// The flight between a city's skyline and its notebook: down an avenue, up the
// face of a tower and in through the one lit window, which holds the real
// notebook page. Closing a notebook plays it backwards.
// The city is a list of boxes, ray-cast once per text character on the
// graphics chip (WebGL2), so it stays smooth. door.js starts it; without
// WebGL2 start() returns false and door.js falls back to a plain fade.
(function () {
  var S = window.siteSkylines, ws = document.getElementById('ws');
  if (!S || !ws || !S.props) return;

  var IN = 3.7, OUT = 2.7, FADE = 0.55;             // seconds: in, back out, and the skyline melting into the homepage
  var D0 = 150, TZ = 236, FAR = 34, TOP = 260;      // the skyline's distance, the tower's, how close we climb, the tower's height
  var GLYPHS = '.,-~:;=!*#%@|/\\o', FG = '#ecebe8', MAXBOX = 240;

  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function mix(a, b, t) { return a + (b - a) * t; }
  function ease(x) { x = clamp(x, 0, 1); return x * x * x * (10 + x * (6 * x - 15)); }
  function rnd(a, b, c) { var n = Math.sin(a * 127.1 + b * 311.7 + (c || 0) * 74.7) * 43758.5453; return n - Math.floor(n); }

  // ----- the three cities -----
  // Landmarks are [x, width, height, z, depth], where the flat skyline has them.
  // tx: the avenue and tower; over: how high we cross the first roofs;
  // flat: the parts left and right of these stay flat scenery; cut: when the flat skyline is behind us.
  var CITIES = {
    ny: { tx: 71, turn: 1.3, over: 17, flat: [22, 106], cut: 12, near: [14, 26], back: [14, 24], width: [8, 8],
      marks: [[43, 15, 9, 0, 12], [43, 12, 14, 1, 10], [43, 9.4, 30, 2, 8], [43, 7, 32.5, 3, 6], [43, 4.4, 35, 4, 4], [43, 2.6, 39, 5, 2],
        [62, 9, 20, 0, 9], [62, 6.6, 27, 1, 7], [62, 4, 31, 2, 4], [62, 2, 34, 3, 2], [77, 4.4, 33, 2, 5], [94, 10.4, 37, 2, 10],
        [86, 6, 17, 0, 8], [103, 6, 20, 0, 8], [70, 6, 16, 0, 6], [53, 5, 13, 0, 7], [33, 6, 17, 0, 8], [27, 6, 11, 0, 8]] },
    // between US Bank Tower and City Hall, then a boulevard of palms with the hills behind
    la: { tx: 97.2, turn: 2.3, over: 21, flat: [50, 110], cut: 12, near: [7, 8], back: [9, 14], width: [10, 9], palms: true, hills: true,
      marks: [[58, 7, 17, 0, 8], [96, 6, 16, 0, 7], [52, 6, 11, 0, 7], [66, 8, 26, 0, 8], [75.5, 9.2, 36, 1, 9], [87.5, 11.4, 24, 0, 11], [87.5, 9.4, 31, 1, 9],
        [87.5, 7.4, 35, 2, 7], [105, 15, 6, 0, 10], [105, 7.6, 20, 1, 7], [105, 5.6, 23, 2, 5]] },
    // straight through the arch of the Gateway of India
    mumbai: { tx: 79, turn: 2.6, over: 7.2, flat: [999, 999], cut: 5, near: [9, 14], back: [16, 38], width: [6, 6], lamps: true, marks: [] }
  };

  function build(name, WW, WH) {
    var C = CITIES[name], tx = C.tx, B = [], n = 0;
    function box(x, w, h, z, d, o) {
      o = o || {};
      B.push({ a: x - w / 2, b: x + w / 2, h: h, y0: 0, z: z, e: z + d, fw: o.fw || 2.1, fh: o.fh || 2.4, kind: 0, id: B.length + 1, col: 0, row: 0, k: 1 });
    }
    // a flat cut-out from the props sheet: columns c0..c1, rows from 0, k units per row
    function card(x, y, z, c0, c1, rows, k) {
      var w = (c1 - c0) * 0.6 * k;
      B.push({ a: x - w / 2, b: x + w / 2, h: y + rows * k, y0: y, z: z, e: z + 0.01, fw: 1, fh: 1, kind: 2, id: B.length + 1, col: c0, row: 0, k: k });
    }
    // a palm, drawn from curves so it stays sharp close up
    function palm(x, z, h) { B.push({ a: x - h * 0.4, b: x + h * 0.4, h: h * 1.25, y0: 0, z: z, e: z + 0.01, fw: h, fh: rnd(x, z) - 0.5, kind: 3, id: B.length + 1, col: 0, row: 0, k: 1 }); }
    C.marks.forEach(function (m) { box.apply(null, m); });
    for (var z = 16; z < TZ - 8; z += 15 + 3 * rnd(z, 3)) {
      [-1, 1].forEach(function (side) {
        var x = tx + side * 7.5;
        for (var k = 0; k < 7; k++) {
          var w = C.width[0] + rnd(z, k, side + 5) * C.width[1], r = k ? C.back : C.near;
          var h = r[0] + rnd(z, k, side + 9) * r[1];
          if (name === 'mumbai' && k && rnd(n, 7) < 0.45) h *= 0.4;         // low houses between the towers
          box(x + side * w / 2, w, h, z, 9 + rnd(k, z, 2) * 4, { fw: 1.5 + rnd(n, 1) * 1.2, fh: 2 + rnd(n, 2) * 0.9 });
          x += side * (w + (rnd(n, 4) < 0.3 ? 3 : 0.6)); n++;
        }
      });
    }
    if (C.palms) for (z = 13; z < TZ - 16; z += 21) [-1, 1].forEach(function (side) { palm(tx + side * 6.6, z + (side > 0 ? 9 : 0), 17 + 6 * rnd(z, side)); });
    if (C.hills) card(tx - 58, 47, 335, 39, 91, 6, 1.1);
    box(tx, 24, TOP, TZ, 14, { fw: WW * 1.5, fh: WH * 2.05 });
    B[B.length - 1].kind = 1;
    for (var i = 0; i < 16; i++) box(tx - 95 + i * 12.5, 9 + rnd(i, 8) * 5, 16 + rnd(i, 9) * 40, TZ + 34 + rnd(i, 3) * 50, 12, { fw: 1.8 });
    return B.sort(function (p, q) { return p.z - q.z; });
  }

  // ----- shaders -----
  var VS = '#version 300 es\nvoid main(){vec2 p=vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.;gl_Position=vec4(p,0,1);}';
  var HEAD = '#version 300 es\nprecision highp float;precision highp int;precision highp usampler2D;precision highp sampler2D;\n';
  var LIB = [
    'uniform vec4 uGrid;',                          // left edge and waterline from the lens centre, character width and height
    'uniform vec3 uCam;uniform vec4 uRot;uniform float uF;',
    'float h2(float a,float b,float c){uvec3 v=uvec3(ivec3(floor(vec3(a,b,c)))+20011);v=v*1664525u+1013904223u;v.x+=v.y*v.z;v.y+=v.z*v.x;v.z+=v.x*v.y;v^=v>>16u;v.x+=v.y*v.z;return float(v.x&0xffffffu)/16777216.;}',
    'vec2 centre(ivec2 p){return vec2(uGrid.x+(float(p.x)+.5)*uGrid.z,uGrid.y-(float(p.y)+.5)*uGrid.w);}',
    'vec2 roll(vec2 p){return vec2(p.x*uRot.x+p.y*uRot.y,-p.x*uRot.y+p.y*uRot.x);}'
  ].join('\n');
  // Pass 1: what each character cell looks at. Out: id and face, brightness, distance, kind.
  // kinds: 1 building, 2 street, 3 water, 4 star, 5 cut-out, 6 hill
  var RAYS = HEAD + LIB + [
    'uniform sampler2D uBox;uniform sampler2D uProps;uniform int uN;uniform vec4 uFx;uniform vec4 uCity;out uvec4 o;',   // uFx: blur, stars, -, -; uCity: tx, lamps, hills, tower foot
    'vec4 B(int i,int k){return texelFetch(uBox,ivec2(i,k),0);}',
    'float hill(float x){return 58.+9.*sin(x*.021+4.2)+4.*sin(x*.067)+1.5*sin(x*.21);}',
    // trunk height 1; lean; w: half a character, so far-off palms keep their fronds
    'float palm(vec2 p,float lean,float w){float c=lean*.12;if(p.y<1.){float x=p.x-c*p.y*p.y;if(abs(x)<max(.017,w))return x<0.?.95:.5;}',
    ' vec2 v=p-vec2(c,1.);float best=0.;for(int i=0;i<8;i++){float s=i<4?-1.:1.,j=float(i&3),L=.36-.05*j,q=v.x*s/L;if(q<0.||q>1.)continue;',
    '  float y=(.05+.115*j)*q*2.-(.3+.03*j)*q*q+.02,e=v.y-y,t=.021*(1.-q)+.008;if(e<max(t,w)&&e>-max(t*(fract(q*13.)<.6?2.6:1.),w))best=max(best,e>-t?.92-.3*q:.5);}return best;}',
    'void main(){',
    ' vec2 q=roll(centre(ivec2(gl_FragCoord.xy)))/uF;float cp=uRot.z,sp=uRot.w;vec3 d=vec3(q.x,-q.y*cp+sp,cp+q.y*sp);',
    ' if(abs(d.x)<1e-6)d.x=1e-6;if(abs(d.y)<1e-6)d.y=1e-6;d.z=max(d.z,1e-4);',
    ' float best=1e9;int hit=-1,face=0;float cg=0.,ca=0.;',
    ' for(int i=0;i<uN;i++){vec4 p=B(i,0),r=B(i,1),m=B(i,2);',
    '  float t0=(r.x-uCam.z)/d.z;if(t0>=best)break;',
    '  if(m.x>2.5){if(t0<5.)continue;vec2 h=uCam.xy+d.xy*t0;if(h.x<p.x||h.x>=p.y||h.y<0.||h.y>=p.z||h2(h.x*9.,h.y*9.,1.)>(t0-5.)/9.)continue;',
    '   float l=palm(vec2(h.x-(p.x+p.y)*.5,h.y)/r.z,r.w,.3*t0/uF*uGrid.w/r.z);if(l>0.){best=t0;hit=i;face=0;cg=1.+floor(l*11.99);ca=l;}continue;}',
    '  if(m.x>1.5){if(t0<.3)continue;vec2 h=uCam.xy+d.xy*t0;if(h.x<p.x||h.x>=p.y||h.y<p.w||h.y>=p.z)continue;',
    '   vec4 t=texelFetch(uProps,ivec2(m.z+(h.x-p.x)/(.6*r.w),(h.y-p.w)/r.w),0);if(t.g>.02){best=t0;hit=i;face=0;cg=t.r*255.;ca=t.g;}continue;}',
    '  float t1=(r.y-uCam.z)/d.z;int f=0;',
    '  float ta=(p.x-uCam.x)/d.x,tb=(p.y-uCam.x)/d.x;int g=1;if(ta>tb){float s=ta;ta=tb;tb=s;g=2;}if(ta>t0){t0=ta;f=g;}t1=min(t1,tb);',
    '  ta=-uCam.y/d.y;tb=(p.z-uCam.y)/d.y;if(ta>tb){float s=ta;ta=tb;tb=s;}if(ta>t0){t0=ta;f=3;}t1=min(t1,tb);',
    '  if(t0>t1||t0<.05||t0>=best)continue;best=t0;hit=i;face=f;}',
    ' o=uvec4(0);',
    ' if(hit>=0){vec4 p=B(hit,0),r=B(hit,1),m=B(hit,2);uint D=uint(min(best*64.,65000.));',
    '  if(m.x>1.5){o=uvec4(uint(cg+.5),uint(ca*(r.x>300.?uCity.z:1.)*65535.),D,5);return;}',
    '  vec3 h=uCam+d*best;float l=.3;bool tower=m.x>.5;',
    '  if(face<3){float u=face>0?h.z-r.x:h.x-(tower?uCity.x:p.x),y=h.y-(tower?uCity.w:0.);vec2 w=vec2(u/r.z,y/r.w)+(tower?.5:0.);vec2 i=floor(w),f=w-i;',
    '   bool pane=tower?abs(f.x-.5)<.333&&abs(f.y-.5)<.244:f.x>.24&&f.x<.8&&f.y>.24&&f.y<.76;',
    '   l=face==0?.52:face==1?.66:.24;float q=h2(i.x+m.y*7.,i.y,float(face));',
    '   if(pane)l=q<.13?.98:q<.24?.6:.07;else if(f.y<.1||(tower&&f.y>.93))l*=1.35;',
    '   if(p.z-h.y<.7)l=.95;',
    '   float s=uFx.x*clamp(42./best,0.,1.);if(s>0.){float a=face>0?h.z:h.x,v=h2(a*1.4,h.y/13.+h2(a*2.,4.,0.)*5.,0.);l=mix(l,.1+.88*v*v,s);}}',
    '  o=uvec4(uint(m.y*4.)+uint(face),uint(clamp(l,0.,1.)*65535.),D,1);return;}',
    ' float l=0.,t=1.;uint kind=0u;',
    ' if(d.y<0.){t=-uCam.y/d.y;vec3 g=uCam+d*t;float m=abs(g.x-uCity.x);',
    '  if(g.z>-2.&&t<420.&&m<8.5){kind=2u;bool lane=m<.35&&mod(g.z,7.)<3.6,car=abs(m-3.4)<.55&&h2(g.z/3.2,g.x>uCity.x?1.:2.,0.)<.34;',
    '   l=car?.99:lane?.6:m>6.4?.3:.05;if(uCity.y>.5&&abs(m-6.7)<.5&&mod(g.z,6.)<1.6)l=1.;}',
    '  else if(g.z<=-2.&&t<400.){kind=3u;float v=h2(g.x/1.3,g.z/2.2,0.);l=v>.66?.2+.25*(v-.66):0.;}}',
    ' if(kind==0u&&uCity.z>0.){float th=(340.-uCam.z)/d.z;vec2 h=uCam.xy+d.xy*th;float e=hill(h.x)-h.y;',
    '  if(e>0.&&h.y>0.){kind=6u;t=th;l=e<1.3?.62:max(.05,.3-e*.012+.1*sin(h.x*.9+h.y*1.7));l*=uCity.z;}}',
    ' if(kind==0u&&uFx.y>0.&&d.y>0.){kind=4u;t=1.;vec2 s=vec2(d.x*230.,d.y*150.+7.);l=h2(s.x,s.y,0.)>.986?(.35+.6*h2(s.x,s.y,3.))*uFx.y:0.;}',
    ' o=uvec4(0u,uint(clamp(l,0.,1.)*65535.),uint(min(t*64.,65000.)),kind);}'
  ].join('\n');
  // Pass 2: which character each cell shows, and how bright.
  var CELLS = HEAD + LIB + [
    'uniform usampler2D uHit;uniform sampler2D uSky;uniform vec4 uMix;uniform vec4 uFlat;uniform float uUnit;out vec4 o;',  // uMix: dissolve, blur, water, flat skyline's distance; uFlat: left, right, columns, rows
    'float ease(float x){x=clamp(x,0.,1.);return x*x*x*(10.+x*(6.*x-15.));}',
    'uvec4 H(ivec2 p){return texelFetch(uHit,clamp(p,ivec2(0),textureSize(uHit,0)-1),0);}',
    'void main(){ivec2 p=ivec2(gl_FragCoord.xy);float g=0.,a=0.;',
    ' if(uMix.w>0.){vec2 q=roll(centre(p))*uMix.w/uUnit/150.;vec2 u=vec2(uCam.x+q.x,uCam.y-q.y);ivec2 s=ivec2(floor(u/vec2(.6,1.)));',
    '  if(s.x>=0&&s.y>=0&&float(s.x)<uFlat.z&&float(s.y)<uFlat.w){vec4 t=texelFetch(uSky,s,0);bool side=u.x<uFlat.x||u.x>uFlat.y;',
    '   if(t.g>0.&&(side||h2(float(s.x),float(s.y),0.)>uMix.x)){float b=t.g*(side?1.-ease(uMix.y*2.5):1.);if(b>.02){g=t.r*255.;a=b;}}}}',
    ' if(a==0.&&uMix.x>0.&&h2(float(p.x),float(p.y),9.)<uMix.x*1.02){uvec4 h=H(p);uint k=h.w;float l=float(h.y)/65535.,D=float(h.z)/64.;',
    '  if(k==1u){float fog=max(.24,exp(-D/250.));g=1.+floor(min(l,.999)*12.);if(uMix.y*clamp(42./D,0.,1.)>.4&&(h.x&3u)<3u)g=l>.42?13.:l>.2?5.:1.;a=(.24+.86*l)*fog;',
    '   uvec4 L=H(p-ivec2(1,0)),R=H(p+ivec2(1,0));float LD=L.w==1u?float(L.z)/64.:1e9;',
    '   if((L.w!=1u||(L.x>>2)!=(h.x>>2))&&D<LD-1.){g=13.;a=fog;}else if(R.w==1u&&R.x!=h.x&&(R.x>>2)==(h.x>>2)){g=13.;a=.95*fog;}}',
    '  else if(k==5u){g=float(h.x);a=l*max(.35,exp(-D/200.))*(1.-.7*uMix.y);}',
    '  else if(l>.02){float fog=max(.12,exp(-D/90.));',
    '   if(k==2u){g=l>.9?16.:l>.5?13.:1.;a=(l*.95+.05)*fog*1.3;}',
    '   else if(k==3u){g=(p.y&1)==1?4.:3.;a=l*uMix.z*fog;}',
    '   else if(k==4u){g=l>.7?9.:1.;a=l;}',
    '   else if(k==6u){g=1.+floor(min(l,.999)*12.);a=l*.6;}}}',
    ' o=vec4(g/255.,clamp(a,0.,1.),0,1);}'
  ].join('\n');
  // Pass 3: the characters themselves, and the window with the notebook behind it.
  var PAINT = HEAD + [
    'uniform sampler2D uCells;uniform sampler2D uAtlas;uniform vec4 uGrid;uniform vec4 uSize;uniform vec4 uPane;uniform vec4 uGlow;uniform vec2 uGlyph;out vec4 o;',
    // uSize: css width, height, dpr; uPane: x, y, w, h; uGlow: shown, light, frame
    'void main(){vec2 p=vec2(gl_FragCoord.x,uSize.y*uSize.z-gl_FragCoord.y)/uSize.z;vec2 c=vec2((p.x-uGrid.x)/uGrid.z,(uGrid.y+.2*uGrid.w-p.y)/uGrid.w);',
    ' ivec2 i=ivec2(floor(c));vec2 f=c-floor(c);vec4 k=texelFetch(uCells,i,0);float n=floor(k.r*255.+.5),a=0.;vec3 fg=vec3(.925,.922,.91),lamp=vec3(.957,.949,.925);',
    ' if(n>.5){vec2 z=vec2(textureSize(uAtlas,0));vec2 at=vec2((n-1.)*(uGlyph.x+2.)+1.+f.x*uGrid.z*uSize.z,uGlyph.y-f.y*uGrid.w*uSize.z);a=texture(uAtlas,at/z).a*k.g;}',
    ' o=vec4(fg*a,1.);',
    ' if(uGlow.x>0.){vec2 d=abs(p-uPane.xy-uPane.zw*.5)-uPane.zw*.5;float e=max(d.x,d.y),t=clamp(uPane.z*.009,1.,10.);',
    '  if(e<0.)o=uGlow.x<1.?vec4(mix(o.rgb,lamp,uGlow.x),1.):vec4(lamp*uGlow.y,uGlow.y);',
    '  else if(e<t)o=vec4(mix(o.rgb,fg,uGlow.z*uGlow.x),1.);}}'
  ].join('\n');

  // ----- the graphics side, made once and kept -----
  var cv = null, gl = null, G = null, broken = false;
  function setup() {
    if (broken) return false;
    if (gl && !gl.isContextLost()) return true;
    if (cv) cv.remove();
    cv = document.createElement('canvas'); cv.className = 'flight'; cv.setAttribute('aria-hidden', 'true');
    gl = cv.getContext('webgl2', { alpha: true, antialias: false, depth: false, powerPreference: 'high-performance' });
    if (!gl) { broken = true; return false; }
    function program(fs) {
      var p = gl.createProgram();
      [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]].forEach(function (s) { var o = gl.createShader(s[0]); gl.shaderSource(o, s[1]); gl.compileShader(o); gl.attachShader(p, o); });
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { broken = !gl.isContextLost(); return null; }
      var u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (var i = 0; i < n; i++) { var a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
      return { p: p, u: u };
    }
    function tex(linear) {
      var t = gl.createTexture(), m = linear ? gl.LINEAR : gl.NEAREST;
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, m); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, m);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    }
    G = { rays: program(RAYS), cells: program(CELLS), paint: program(PAINT), box: tex(), props: tex(), sky: tex(), atlas: tex(true), hit: tex(), out: tex(), f1: gl.createFramebuffer(), f2: gl.createFramebuffer() };
    if (!G.rays || !G.cells || !G.paint) { gl = null; return false; }
    gl.bindVertexArray(gl.createVertexArray());
    gl.bindTexture(gl.TEXTURE_2D, G.box); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, MAXBOX, 3, 0, gl.RGBA, gl.FLOAT, null);
    sheet(G.props, S.props());
    return true;
  }
  // A character grid as a texture: glyph number and brightness.
  function sheet(t, s) {
    var d = new Uint8Array(S.C * S.R * 4);
    for (var i = 0; i < s.ch.length; i++) if (s.ch[i]) { d[i * 4] = GLYPHS.indexOf(s.ch[i]) + 1; d[i * 4 + 1] = Math.round(255 * Math.min(1, Math.pow(s.al[i], 0.72) * 1.08)); }
    gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, S.C, S.R, 0, gl.RGBA, gl.UNSIGNED_BYTE, d);
  }

  var L, C, M;            // screen layout (from door.js), city settings, and this flight's measurements
  function prepare(name, sky, geo) {
    if (!setup()) return false;
    L = geo; C = CITIES[name];
    var c0 = -Math.ceil(L.x0 / L.cw) - 1, r0 = -Math.ceil((L.h - L.base) / L.fs) - 2;
    var ww = 2.4 * Math.sqrt(L.w / L.h), wh = ww * L.h / L.w, f = D0 * L.fs;
    M = { cols: Math.ceil((L.w - L.x0) / L.cw) + 1 - c0, rows: Math.ceil(L.base / L.fs) + 2 - r0, gx: L.x0 + c0 * L.cw, gy: L.base - r0 * L.fs, f: f, ww: ww, wh: wh, end: f * ww / L.w,
      ty: 25 + wh * 2.05 * Math.round(221 / (wh * 2.05)), x: (L.from + L.cols / 2) * 0.6, lens: L.base - 9.4 * L.fs, boxes: build(name, ww, wh), data: new Float32Array(MAXBOX * 12) };
    cv.width = Math.round(L.w * L.dpr); cv.height = Math.round(L.h * L.dpr);
    cv.style.width = L.w + 'px'; cv.style.height = L.h + 'px';
    sheet(G.sky, sky);
    var a = document.createElement('canvas'), x = a.getContext('2d');
    M.gw = Math.ceil(L.cw * L.dpr); M.gh = Math.ceil(L.fs * L.dpr);
    a.width = (M.gw + 2) * GLYPHS.length; a.height = M.gh;
    x.font = '300 ' + L.fs * L.dpr + 'px "JetBrains Mono", ui-monospace, monospace'; x.fillStyle = FG;
    for (var i = 0; i < GLYPHS.length; i++) { x.save(); x.beginPath(); x.rect(i * (M.gw + 2), 0, M.gw + 2, M.gh); x.clip(); x.fillText(GLYPHS[i], i * (M.gw + 2) + 1, M.gh - L.fs * L.dpr * 0.2); x.restore(); }
    gl.bindTexture(gl.TEXTURE_2D, G.atlas); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, a);
    gl.bindTexture(gl.TEXTURE_2D, G.hit); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16UI, M.cols, M.rows, 0, gl.RGBA_INTEGER, gl.UNSIGNED_SHORT, null);
    gl.bindTexture(gl.TEXTURE_2D, G.out); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, M.cols, M.rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    [[G.f1, G.hit], [G.f2, G.out]].forEach(function (p) { gl.bindFramebuffer(gl.FRAMEBUFFER, p[0]); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, p[1], 0); });
    return true;
  }

  function use(prog, textures) {
    gl.useProgram(prog.p);
    Object.keys(textures).forEach(function (n, i) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, textures[n]); gl.uniform1i(prog.u[n], i); });
    return prog.u;
  }
  function boxes(cam) {
    var n = 0, d = M.data, reach = 1.35 * Math.max(M.gx + L.w, L.w / 2) / M.f;
    M.boxes.forEach(function (b) {
      if (b.e <= cam.z + 0.2 || n >= MAXBOX) return;
      if (Math.max(b.a - cam.x, cam.x - b.b) > (b.e - cam.z) * reach + 4) return;      // off to the side
      d.set([b.a, b.b, b.h, b.y0], n * 4); d.set([b.z, b.e, b.fw, b.kind === 2 ? b.k : b.fh], (MAXBOX + n) * 4); d.set([b.kind, b.id, b.col, 0], (MAXBOX * 2 + n) * 4); n++;
    });
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, G.box); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, MAXBOX, 3, gl.RGBA, gl.FLOAT, d);
    return n;
  }

  // One moment of the flight. s = 0 is the skyline, 1 is the open notebook.
  function draw(s) {
    var A = ease(s / 0.5), P = ease((s - 0.7) / 0.3), tx = C.tx;
    var d = mix(D0 + TZ, FAR, 1 - Math.pow(1 - A, 1.35)); if (P > 0) d = M.end + (d - M.end) * Math.pow(1 - P, 1.6);
    var go = Math.min(1, 1 - (mix(D0 + TZ, FAR, 1 - Math.pow(1 - A, 1.35)) - FAR) / (D0 + TZ - FAR));
    function up(t) { return ease((t - 0.36) / 0.42); }
    var k = up(s), speed = (up(s + 0.004) - up(s - 0.004)) / 0.008 * (M.ty - 7) * 0.245;
    var low = mix(mix(9.4, C.over, ease(go * 2.2)), 7, ease((go - 0.45) / 0.5));
    var cam = { x: M.x + (tx - M.x) * ease(go * C.turn) + Math.sin(clamp(go / 0.93, 0, 1) * Math.PI * 2) * 1.6 * (1 - k), y: mix(low, M.ty, k), z: TZ - d };
    var pitch = 0.34 * ease((s - 0.27) / 0.17) * (1 - ease((s - 0.46) / 0.18));
    var roll = -0.075 * Math.sin(clamp((go - 0.05) / 0.85, 0, 1) * Math.PI * 2) * ease(s * 4) * ease((1 - s) * 5) * (1 - k);
    var solid = ease((go - 0.035) / 0.16), blur = ease((speed - 9) / 30), lens = mix(M.lens, L.h / 2, ease(s / 0.4));
    var grid = [M.gx - L.w / 2, M.gy - lens, L.cw, L.fs], rot = [Math.cos(roll), Math.sin(roll), Math.cos(pitch), Math.sin(pitch)];
    function common(u) { gl.uniform4fv(u.uGrid, grid); gl.uniform3f(u.uCam, cam.x, cam.y, cam.z); gl.uniform4fv(u.uRot, rot); if (u.uF) gl.uniform1f(u.uF, M.f); }

    var n = boxes(cam), u;
    gl.viewport(0, 0, M.cols, M.rows);
    gl.bindFramebuffer(gl.FRAMEBUFFER, G.f1);
    u = use(G.rays, { uBox: G.box, uProps: G.props }); common(u);
    gl.uniform1i(u.uN, solid > 0 ? n : 0); gl.uniform4f(u.uFx, blur, ease(k * 3), 0, 0); gl.uniform4f(u.uCity, tx, C.lamps ? 1 : 0, C.hills ? ease((go - 0.3) / 0.25) : 0, 25);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, G.f2);
    u = use(G.cells, { uHit: G.hit, uSky: G.sky }); common(u);
    gl.uniform4f(u.uMix, solid, blur, 1 - ease(go * 3), -cam.z > C.cut ? -cam.z : 0); gl.uniform4f(u.uFlat, C.flat[0], C.flat[1], S.C, S.R); gl.uniform1f(u.uUnit, L.fs);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, cv.width, cv.height);
    u = use(G.paint, { uCells: G.out, uAtlas: G.atlas });
    // the lit window, with the real page scaled to sit exactly inside it
    var sc = M.f / d, w = M.ww * sc, h = M.wh * sc, px = L.w / 2 + (tx - cam.x) * sc - w / 2, py = lens + (cam.y - M.ty) * sc - h / 2;
    var vis = pitch < 0.0005 ? ease((s - 0.64) / 0.07) : 0;
    gl.uniform4f(u.uGrid, M.gx, M.gy, L.cw, L.fs); gl.uniform4f(u.uSize, L.w, cv.height / L.dpr, L.dpr, 0); gl.uniform2f(u.uGlyph, M.gw, M.gh);
    gl.uniform4f(u.uPane, px, py, w, h); gl.uniform4f(u.uGlow, vis, 1 - ease((w / L.w - 0.07) / 0.34), 1 - ease((s - 0.95) / 0.05), 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    ws.style.transform = 'translate(' + px + 'px,' + py + 'px) scale(' + w / L.w + ')';
    // the floor counter beside the tower
    var no = ease((s - 0.5) / 0.08) * (1 - ease((s - 0.69) / 0.05));
    floor.style.opacity = no * 0.9;
    if (no > 0) { floor.firstChild.textContent = Math.max(1, Math.round(1 + k * 103)); floor.style.transform = 'translate(' + Math.min(L.w - 96, L.w / 2 + (tx + 12 - cam.x) * M.f / d + 20) + 'px,' + (L.h / 2 - 46) + 'px)'; }
  }

  // ----- playing it -----
  var floor = null, run = null, raf = 0;
  function tick(now) {
    if (!run) return;
    raf = requestAnimationFrame(tick);
    var dt = now - run.last; run.last = now;
    if (dt > 0) { run.t += Math.min(dt, 50) / 1000; run.n++; if (dt < 500) run.sum += dt; }      // a stall pauses the flight instead of skipping it
    if (run.n === 6 && run.sum > 200 && L.dpr > 1) {                                             // slow machine: fewer pixels, same picture
      prepare(run.name, run.sky, Object.assign({}, L, { dpr: 1 })); run.n = run.sum = 0;
    }
    if (gl.isContextLost() || (run.n === 12 && run.sum > 1100)) return finish();                 // hopelessly slow: straight there
    if (run.back) {
      var s = run.from * (1 - run.t / (OUT * run.from));
      if (s > 0) { run.s = s; draw(s); return; }
      if (!run.landed) { run.landed = true; draw(0); cv.classList.add('out'); reveal(); run.end = run.t + FADE; }
      if (run.t > run.end) finish();
    } else {
      run.s = run.t / IN;
      if (run.s >= 1) finish(); else draw(run.s);
    }
  }
  function reveal() {                      // the notebook is out of the picture
    if (!run || run.cleared) return; run.cleared = true;
    ws.style.transform = ws.style.transformOrigin = ws.style.willChange = '';
    if (window.siteSculpture) window.siteSculpture.pause(false);
    if (run.done) run.done();
  }
  function finish() {
    if (!run) return;
    cancelAnimationFrame(raf);
    reveal(); run = null;
    window.removeEventListener('keydown', onKey, true); window.removeEventListener('wheel', finish); window.removeEventListener('resize', onResize);
    cv.classList.remove('out'); cv.remove(); floor.remove();
    cv.width = cv.height = 1;              // give the memory back
  }
  function onKey(e) {
    if (!run) return;
    if (run.back) { e.preventDefault(); e.stopPropagation(); finish(); }   // must not press the city's button again
    else if (e.key !== 'Escape') finish();                                 // on the way in the key still lands in the notebook; Esc turns round
  }
  function onResize() { if (window.innerWidth !== L.w || (L.w >= 700 && window.innerHeight !== L.h)) finish(); }

  window.siteFlight = {
    // Build the shaders ahead of time, so unlocking has nothing to wait for.
    warm: function (name, sky, geo) { if (run) return; try { if (prepare(name, sky, geo)) { floor = floor || counter(); draw(0.3); } } catch (e) { broken = true; } ws.style.transform = ''; },
    // o: name, sky, geo, back, done. False if it can't play here.
    start: function (o) {
      var from = run && !run.back ? run.s : 1;
      if (run) { if (o.back) run.done = null; finish(); }
      try { if (!prepare(o.name, o.sky, o.geo)) return false; } catch (e) { broken = true; return false; }
      floor = floor || counter();
      run = { name: o.name, sky: o.sky, back: !!o.back, from: Math.max(0.02, from), s: 0, t: 0, n: 0, sum: 0, last: performance.now(), done: o.done };
      cv.style.opacity = ''; document.body.appendChild(cv); document.body.appendChild(floor);
      ws.style.transformOrigin = '0 0'; ws.style.willChange = 'transform';
      draw(run.back ? run.from : 0);
      if (!run.back) ws.style.transform = '';          // the notebook lays itself out at full size first
      if (window.siteSculpture) window.siteSculpture.pause(true);
      window.addEventListener('keydown', onKey, true); window.addEventListener('wheel', finish, { passive: true }); window.addEventListener('resize', onResize);
      raf = requestAnimationFrame(tick);
      return true;
    },
    finish: finish,
    busy: function () { return !!run; }
  };
  function counter() {
    var f = document.createElement('div'); f.className = 'flight-floor'; f.setAttribute('aria-hidden', 'true');
    f.appendChild(document.createElement('b')); f.appendChild(document.createTextNode('floor'));
    return f;
  }
  document.addEventListener('pointerdown', function (e) { if (run && e.target === cv) { e.preventDefault(); finish(); } });
})();
