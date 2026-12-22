// The flight between a city's skyline and its notebook: down an avenue, up the
// face of a tower and in through the one lit window, which holds the real
// notebook page. Los Angeles goes to a mansion in the hills instead, and into a
// glass on a table by its pool; Mumbai to a film set, and into the camera's lens. Closing a notebook plays it backwards.
// The city is a list of boxes, ray-cast once per text character on the
// graphics chip (WebGL2), so it stays smooth. door.js starts it; without
// WebGL2 start() returns false and door.js falls back to a plain fade.
(function () {
  var S = window.siteSkylines, ws = document.getElementById('ws');
  if (!S || !ws) return;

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
    // over the Hollywood sign to a mansion in the hills, and into the glass on its poolside table (HILLS)
    la: { flat: [999, 999], cut: 3 },
    // through the arch of the Gateway of India, down a gully and onto a film set, into the camera's lens (STUDIO)
    mumbai: { flat: [999, 999], cut: 2 }
  };

  function build(name, WW, WH) {
    if (PLACES[name]) return PLACES[name].build();
    var C = CITIES[name], tx = C.tx, B = [], n = 0;
    function box(x, w, h, z, d, o) {
      o = o || {};
      B.push({ a: x - w / 2, b: x + w / 2, h: h, y0: 0, z: z, e: z + d, fw: o.fw || 2.1, fh: o.fh || 2.4, kind: 0, id: B.length + 1 });
    }
    C.marks.forEach(function (m) { box.apply(null, m); });
    for (var z = 16; z < TZ - 8; z += 15 + 3 * rnd(z, 3)) {
      [-1, 1].forEach(function (side) {
        var x = tx + side * 7.5;
        for (var k = 0; k < 7; k++) {
          var w = C.width[0] + rnd(z, k, side + 5) * C.width[1], r = k ? C.back : C.near;
          var h = r[0] + rnd(z, k, side + 9) * r[1];
          box(x + side * w / 2, w, h, z, 9 + rnd(k, z, 2) * 4, { fw: 1.5 + rnd(n, 1) * 1.2, fh: 2 + rnd(n, 2) * 0.9 });
          x += side * (w + (rnd(n, 4) < 0.3 ? 3 : 0.6)); n++;
        }
      });
    }
    box(tx, 24, TOP, TZ, 14, { fw: WW * 1.5, fh: WH * 2.05 });
    B[B.length - 1].kind = 1;
    for (var i = 0; i < 16; i++) box(tx - 95 + i * 12.5, 9 + rnd(i, 8) * 5, 16 + rnd(i, 9) * 40, TZ + 34 + rnd(i, 3) * 50, 12, { fw: 1.8 });
    return B.sort(function (p, q) { return p.z - q.z; });
  }

  // The house on the hill. Boxes: x from, to, y from, to, z from, to, material
  // (1 white concrete, 2 lit glass walls, 3 wooden deck, 4 pool, 5 cushions, 6 stone).
  function mansion() {
    var B = [];
    function add(a, b, y0, h, z, e, mat, bay) { B.push({ a: a, b: b, h: h, y0: y0, z: z, e: e, fw: mat, fh: bay || 2.2, kind: 0, id: B.length + 1 }); }
    function palm(x, y, z, h) { B.push({ a: x - h * 0.4, b: x + h * 0.4, h: h * 1.25, y0: y, z: z, e: z + 0.01, fw: h, fh: rnd(x, z) - 0.5, kind: 3, id: B.length + 1 }); }
    add(-21, 23, -0.3, 0, -8.6, -5.2, 3); add(-21, -15, -0.3, 0, -5.2, 0, 3); add(11, 23, -0.3, 0, -5.2, 0, 3); add(-21, 23, -0.3, 0, 0, 14, 3);
    add(-20, 22, -5, -0.3, -8.2, 14, 6); add(-22, 24, -0.55, -0.3, -9, 14, 1);
    add(-15, 11, -0.3, -0.06, -5.2, 0, 4);
    // ground floor, first floor hung out to the right, a small top floor, and the slabs between them
    add(-13, 15, 0, 3.4, 4, 13, 2, 2.4); add(-16, 18, 3.4, 3.9, 2.2, 14, 1);
    add(-3, 20, 3.9, 7.1, 3, 13, 2, 2.9); add(-5, 22.5, 7.1, 7.6, 1.6, 14, 1);
    add(3, 13, 7.6, 10.2, 5, 12, 2, 2); add(1.5, 15, 10.2, 10.6, 4, 13, 1);
    add(-8, -5, 0, 11.6, 3.4, 7, 6); add(17, 17.4, 0, 3.4, 2.6, 3, 1); add(-15.4, -15, 0, 3.4, 2.6, 3, 1);
    add(-13, -8, 3.9, 6.4, 6, 13, 2, 1.7); add(-14, -8, 6.4, 6.8, 5, 13, 1);
    // loungers along the water
    [3.2, 5.2, -5.4, -7.4].forEach(function (x) { add(x, x + 0.75, 0.22, 0.36, -7.6, -5.9, 5); add(x, x + 0.75, 0.36, 0.95, -6, -5.86, 5); });
    palm(-18, 0, 1.5, 10); palm(-23.5, -1, 5, 13); palm(21, 0, -3, 9); palm(26, -1, 7, 14); palm(-17.5, 0, -6, 6.5); palm(30, -3, 1, 10); palm(-29, -3, 0, 11);
    return B;
  }
  // The gully, the studio and the film being shot. Boxes: x from, to, y from, to,
  // z from, to, material (1 gully house, 2 balcony, 3 shop sign, 5 far tower, 6 truss, 7 studio wall, 8 camera and gear).
  function gully() {
    var B = [];
    function add(a, b, y0, h, z, e, mat, k) { B.push({ a: Math.min(a, b), b: Math.max(a, b), h: h, y0: y0, z: z, e: e, fw: mat, fh: k || 0, kind: 0, id: B.length + 1 }); }
    function card(kind, x, half, y, h, z, a, b, c, d) { B.push({ a: x - half, b: x + half, h: y + h, y0: y, z: z, e: z + 0.01, fw: a || 0, fh: b || 0, kind: kind, id: B.length + 1, c: c || 0, d: d || 0 }); }
    [-1, 1].forEach(function (side) {
      for (var z = -64, n = 0; z < -20.4; n++) {
        var len = Math.min(-20.4 - z, 4.4 + 3.4 * rnd(n, side, 1)); if (-20.4 - z - len < 2) len = -20.4 - z;
        var x = side * (1.38 + 0.3 * rnd(n, side, 2)), h = 6.6 + 5 * rnd(n, side, 3), k = 3 + n * 2 + side;
        add(x, side * 11, 0, h, z, z + len, 1, k);
        if (rnd(n, side, 4) < 0.7) { add(x - side * 0.5, x, 3.3, 3.42, z + 0.8, z + len - 0.9, 2); add(x - side * 0.5, x - side * 0.46, 3.42, 4.15, z + 0.8, z + len - 0.9, 2); }
        if (rnd(n, side, 5) < 0.6) add(x - side * 0.45, x, 2.5, 2.58, z + 0.4, z + len * 0.6, 2);
        if (rnd(n, side, 6) < 0.62 && z < -29) add(x - side * 0.8, x, 2.72, 3.22, z + 0.25, z + 0.32, 3, rnd(n, side, 13));
        if (rnd(n, side, 7) < 0.6) add(x - side * 0.34, x, 5.1, 5.6, z + len * 0.5, z + len * 0.5 + 0.8, 8);
        if (rnd(n, side, 8) < 0.5) add(x - side * 0.4, x, 0, 0.45 + 0.4 * rnd(n, 9), z + len * 0.7, z + len * 0.7 + 0.5, 8);
        z += len;
      }
      for (var i = 0; i < 9; i++) add(side * (8 + i * 6), side * (13 + i * 6), 0, 13 + 20 * rnd(i, side, 11), -58 + 34 * rnd(i, side, 12), -20 + 12 * rnd(i, side), 5, i + 1);
      add(side * 1.8, side * 12, 0, 8.6, -20.4, -20, 7); add(side * 11.7, side * 12, 0, 8.6, -20, 8, 7);
      add(side * 3, side * 3.15, 6.3, 6.5, -20, 6, 6);
      card(8, side * 2.3, 0.64, 2.6, 1.1, 0.8); add(side * 2.28, side * 2.32, 0, 2.6, 0.82, 0.86, 8);
      card(8, side * 4.7, 0.64, 3.6, 1.1, 1.8); add(side * 4.68, side * 4.72, 0, 3.6, 1.82, 1.86, 8);
      add(side * 0.4, side * 0.46, 0, 0.06, -1.3, 4, 8);
    });
    for (var i = 0; i < 6; i++) add(-22 + i * 8, -16 + i * 8, 0, 22 + 22 * rnd(i, 21), 14 + 9 * rnd(i, 22), 30, 5, i + 20);
    add(-1.8, 1.8, 3.2, 8.6, -20.4, -20, 7); add(-12, 12, 0, 8.6, 7.8, 8, 7); add(-12, 12, 8.6, 8.8, -20.4, 8, 7);
    [-15.5, -10.5, -5.5, -0.5].forEach(function (z) { add(-11.7, 11.7, 6.5, 6.85, z, z + 0.2, 6); });
    card(6, 0, 1.36, 3.3, 0.58, -20.5);
    for (i = 0; i < 5; i++) card(7, 0, 1.6, 3.6, 1.2, -60 + i * 8, 0, 0.35, 0.95, 1.55);
    [-55, -50.5, -43, -38.5, -31, -25.5].forEach(function (z, i) { card(4, 0, 1.6, 3.5 + 0.8 * rnd(i, 5), 2, z, 1 + i, 0, 1.95); });
    card(3, 1, 0.5, 0, 1.9, -47, 2, 0); card(3, -1, 0.5, 0, 1.9, -33.5, 2, 0);
    // the set, and the dancers in rows either side of the way through
    card(5, 0, 5.4, 0, 5.9, -14.5); card(7, 0, 6, 4, 1.6, -12.5, 0, 0.7, 1.5, 6); card(7, 0, 6, 4.2, 1.6, -7.5, 0, 0.7, 1.5, 6);
    [[-11.6, 1.7, 3.1], [-9.2, 1.25, 2.6, 3.9], [-6.6, 1.45, 2.9], [-4.1, 1.3, 2.7]].forEach(function (row, j) {
      row.slice(1).forEach(function (x, k) { [-1, 1].forEach(function (side) { card(3, side * x, 0.68, 0, 2.1, row[0] + k * 0.3, (j + k) % 2, j * 0.5 + (side > 0 ? 0 : 3.14) * (k % 2)); }); });
    });
    // the camera on its dolly, and the crew around it
    add(-0.19, 0.19, 1.36, 1.64, 0.012, 0.1, 8); add(-0.13, 0.13, 1.36, 1.66, 0.1, 0.62, 8); card(10, 0, 0.38, 1.65, 0.38, 0.14); card(11, 1.5, 0.22, 0.98, 0.46, 0.04); add(0.14, 0.21, 1.52, 1.62, 0.2, 0.5, 8);
    add(-0.045, 0.045, 0.3, 1.36, 0.25, 0.34, 8); add(-0.6, 0.6, 0.1, 0.3, -0.1, 1.5, 8);
    card(3, 0.3, 0.5, 0.3, 1.9, 0.8, 2, 0); card(3, -1.35, 0.5, 0, 1.9, 0.3, 3, 0); card(3, 1.5, 0.5, 0, 1.9, 0.1, 2, 0); card(9, 0.95, 1.4, 0, 3, 0.05);
    add(-1.62, -1.08, 0.42, 0.48, 0.32, 0.8, 8); add(-1.62, -1.08, 0.6, 1.15, 0.8, 0.84, 8);
    return B;
  }
  // The camera's way there: [moment, distance, sideways and height (both per unit of distance), tilt].
  // at: where that place's origin lies in the skyline's own units; mid: the height of the page in it; r: its half size;
  // page: when the real page takes over; secs: in and out.
  var PLACES = {
    la: { shader: 'hills', build: mansion, at: [45, 40, 165], mid: 0.806, r: 0.05, page: 0.866, secs: [5.4, 3.8], roll: 0.05,
      way: [[0, 0, 0, 0, 0], [0.27, 172, -0.03, -0.088, 0.035], [0.47, 46, -0.06, 0.15, -0.105], [0.63, 15, -0.05, 0.215, -0.19], [0.77, 1.7, 0.015, 0.25, -0.235], [0.865, 0.42, 0, 0.15, 0], [0.93, 0.21, 0, 0.075, 0], [1, 0, 0, 0, 0]] },
    mumbai: { shader: 'studio', build: gully, at: [79, 0, 72], mid: 1.5, r: 0.06, page: 0.885, secs: [6.4, 4.4], roll: 0.03,
      way: [[0, 0, 0, 0, 0], [0.17, 74, 0, 0.035, 0], [0.27, 53, 0.002, 0.012, 0.01], [0.36, 42, -0.007, 0.008, 0.02], [0.45, 31, 0.01, 0.01, 0.02], [0.54, 20.5, 0, 0.012, 0.01], [0.64, 11, 0, 0.01, 0], [0.75, 4, 0, 0.012, 0], [0.84, 1, 0, 0, 0], [0.9, 0.38, 0, 0, 0], [0.945, 0.2, 0, 0, 0], [1, 0, 0, 0, 0]] }
  };
  // Smooth curve through the points, never overshooting.
  function curve(k, i, s) {
    var n = 0; while (n < k.length - 2 && s > k[n + 1][0]) n++;
    function slope(j) { return (k[j + 1][i] - k[j][i]) / (k[j + 1][0] - k[j][0]); }
    function tan(j) { if (j <= 0 || j >= k.length - 1) return 0; var a = slope(j - 1), b = slope(j); return a * b <= 0 ? 0 : 2 * a * b / (a + b); }
    var h = k[n + 1][0] - k[n][0], t = clamp((s - k[n][0]) / h, 0, 1), u = 1 - t;
    return u * u * (1 + 2 * t) * k[n][i] + t * t * (3 - 2 * t) * k[n + 1][i] + h * t * u * (u * tan(n) - t * tan(n + 1));
  }

  // S T U D I O, five by five dots a letter
  var SIGN = ['0111110000011100000111110', '1111100100001000010000100', '1000110001100011000101110', '1111010001100011000111110', '0111000100001000010001110', '0111010001100011000101110'].map(function (b) { return parseInt(b, 2); });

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
  // trunk height 1; lean; w: half a character, so far-off palms keep their fronds
  var PALM = ['float palm(vec2 p,float lean,float w){float c=lean*.12;if(p.y<1.){float x=p.x-c*p.y*p.y;if(abs(x)<max(.017,w))return x<0.?.95:.5;}',
    ' vec2 v=p-vec2(c,1.);float best=0.;for(int i=0;i<8;i++){float s=i<4?-1.:1.,j=float(i&3),L=.36-.05*j,q=v.x*s/L;if(q<0.||q>1.)continue;',
    '  float y=(.05+.115*j)*q*2.-(.3+.03*j)*q*q+.02,e=v.y-y,t=.021*(1.-q)+.008;if(e<max(t,w)&&e>-max(t*(fract(q*13.)<.6?2.6:1.),w))best=max(best,e>-t?.92-.3*q:.5);}return best;}'].join('\n');
  // Pass 1: what each character cell looks at. Out: id and face, brightness, distance, kind.
  // kinds: 1 building, 2 street, 3 water, 4 star; HILLS also uses 7 a finished character, 8 one drawn on the glass
  var RAYS = HEAD + LIB + [
    'uniform sampler2D uBox;uniform int uN;uniform vec4 uFx;uniform vec4 uCity;out uvec4 o;',   // uFx: blur, stars, -, -; uCity: tx, -, -, tower foot
    'vec4 B(int i,int k){return texelFetch(uBox,ivec2(i,k),0);}',
    'void main(){',
    ' vec2 q=roll(centre(ivec2(gl_FragCoord.xy)))/uF;float cp=uRot.z,sp=uRot.w;vec3 d=vec3(q.x,-q.y*cp+sp,cp+q.y*sp);',
    ' if(abs(d.x)<1e-6)d.x=1e-6;if(abs(d.y)<1e-6)d.y=1e-6;d.z=max(d.z,1e-4);',
    ' float best=1e9;int hit=-1,face=0;',
    ' for(int i=0;i<uN;i++){vec4 p=B(i,0),r=B(i,1);',
    '  float t0=(r.x-uCam.z)/d.z;if(t0>=best)break;',
    '  float t1=(r.y-uCam.z)/d.z;int f=0;',
    '  float ta=(p.x-uCam.x)/d.x,tb=(p.y-uCam.x)/d.x;int g=1;if(ta>tb){float s=ta;ta=tb;tb=s;g=2;}if(ta>t0){t0=ta;f=g;}t1=min(t1,tb);',
    '  ta=-uCam.y/d.y;tb=(p.z-uCam.y)/d.y;if(ta>tb){float s=ta;ta=tb;tb=s;}if(ta>t0){t0=ta;f=3;}t1=min(t1,tb);',
    '  if(t0>t1||t0<.05||t0>=best)continue;best=t0;hit=i;face=f;}',
    ' o=uvec4(0);',
    ' if(hit>=0){vec4 p=B(hit,0),r=B(hit,1),m=B(hit,2);uint D=uint(min(best*64.,65000.));',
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
    '   l=car?.99:lane?.6:m>6.4?.3:.05;}',
    '  else if(g.z<=-2.&&t<400.){kind=3u;float v=h2(g.x/1.3,g.z/2.2,0.);l=v>.66?.2+.25*(v-.66):0.;}}',
    ' if(kind==0u&&uFx.y>0.&&d.y>0.){kind=4u;t=1.;vec2 s=vec2(d.x*230.,d.y*150.+7.);l=h2(s.x,s.y,0.)>.986?(.35+.6*h2(s.x,s.y,3.))*uFx.y:0.;}',
    ' o=uvec4(0u,uint(clamp(l,0.,1.)*65535.),uint(min(t*64.,65000.)),kind);}'
  ].join('\n');
  // The Hollywood hills: a mountainside, a mansion with a pool, a table and the
  // glass that holds the notebook. Measured in metres from the foot of the table.
  var HILLS = HEAD + LIB + [
    'uniform sampler2D uBox;uniform int uN;uniform vec4 uFx;uniform vec4 uPage;out uvec4 o;',      // uFx: stars, glass, time, -; uPage: half width, half height, centre height
    'vec4 B(int i,int k){return texelFetch(uBox,ivec2(i,k),0);}',
    'float ss(float a,float b,float x){x=clamp((x-a)/(b-a),0.,1.);return x*x*(3.-2.*x);}',
    'float land(vec2 p){float x=p.x,z=p.y,h=z<0.?-38.*(1.-exp(z/44.)):z*.36-ss(85.,200.,z)*60.;',
    ' h+=(5.*sin(x*.041+z*.021+.6)+2.6*sin(x*.093-z*.05+1.)+1.1*sin(x*.21+z*.17)+.5*sin(x*.47-z*.39))*(.5+.5*ss(0.,60.,abs(z)));',
    ' float e=max(max(-25.-x,x-27.),max(-9.4-z,z-15.));return mix(-.5,h,ss(0.,9.,e));}',
    PALM,
    'void put(float g,float a,float t,uint k){o=uvec4(uint(g+.5),uint(clamp(a,0.,1.)*65535.),uint(min(t*64.,65000.)),k);}',
    'float ramp(float l){return 1.+floor(clamp(l,0.,.999)*12.);}',
    'void main(){',
    ' vec2 q=roll(centre(ivec2(gl_FragCoord.xy)))/uF;float cp=uRot.z,sp=uRot.w;vec3 d=vec3(q.x,-q.y*cp+sp,cp+q.y*sp),e=uCam;float unit=uGrid.w/uF;',
    ' if(abs(d.x)<1e-6)d.x=1e-6;if(abs(d.y)<1e-6)d.y=1e-6;d.z=max(d.z,1e-4);o=uvec4(0);',
    // the glass: what is drawn on it, and how it bends what is behind it
    ' const float R=.05,Y0=.752,Y1=.862,W=.846;float ga=0.,gg=0.,gt=0.;bool inside=false;',
    ' {float a=dot(d.xz,d.xz),b=dot(e.xz,d.xz),c=dot(e.xz,e.xz)-R*R,k=b*b-a*c;float n0=-b/a,cell=unit*max(n0,0.);',
    '  if(n0>0.){float side=(e.x*d.z-e.z*d.x)/sqrt(a)/R;',                                             // -1..1 across the glass
    '   float ym=e.y+d.y*n0;float edge=max(.07,cell*.62/R);',
    '   if(k>0.){float t0=(-b-sqrt(k))/a,y=e.y+d.y*t0;gt=t0;if(t0>0.&&y>Y0&&y<Y1){inside=true;',
    '     if(abs(side)>1.-edge){ga=1.;gg=10.;}else if(side>-.78&&side<-.66&&y>Y0+.02&&y<Y1-.02){ga=.85;gg=8.;}else if(side>-.6&&side<-.56&&y>Y0+.03&&y<Y1-.03){ga=.35;gg=5.;}else if(side>.7&&side<.75&&y>Y0+.05&&y<Y1-.012){ga=.45;gg=13.;}',
    '     if(y<Y0+.008){ga=.95;gg=9.;}}',
    '    float tr=(Y1-e.y)/d.y;if(tr>0.){vec2 h=e.xz+d.xz*tr;float m=length(h);if(abs(m-R)<max(.0014,cell*(.35+.5*abs(h.y)/m/abs(d.y)))&&abs(h.x)<R*1.03){inside=true;ga=1.;gg=10.;}}',
    '    float tw=(W-e.y)/d.y;if(tw>0.&&ga<.5){vec2 h=e.xz+d.xz*tw;float m=length(h);if(m<R&&m>R*.95-cell*.5*abs(h.y)/m/abs(d.y)){ga=.6;gg=7.;}}',
    '    if(abs(d.y)<.03&&ga<.9){if(abs(ym-Y1)<cell*.5&&abs(side)<1.){ga=1.;gg=10.;inside=true;}else if(abs(ym-W)<cell*.5&&abs(side)<1.){ga=.55;gg=3.;}}}',
    '   ga*=uFx.y;',
    '   if(ga>.02&&cell<.03){put(gg,ga,max(gt,.001),8u);return;}',
    '   float yp=e.y-d.y*e.z/d.z,xp=e.x-d.x*e.z/d.z;if(e.z<0.&&abs(xp)<uPage.x+cell*.3&&abs(yp-uPage.z)<uPage.y+cell*.3){put(12.,1.,-e.z,7u);return;}',
    '   if(inside&&e.y+d.y*n0<W){e+=d*n0;d.x-=side*1.15*d.z;d.y*=1.05;d=normalize(d);}}}',            // water bends the view
    ' float best=1e9,soft=mix(.42,1.,ss(.4,5.,-uCam.z));int hit=-1,face=0;',            // close to the glass, what is behind it dims
    ' for(int i=0;i<uN;i++){vec4 p=B(i,0),r=B(i,1),m=B(i,2);float t0=(r.x-e.z)/d.z;if(t0>=best)continue;',
    '  if(m.x>2.5){if(t0<.5)continue;vec2 h=e.xy+d.xy*t0;h.y-=p.w;if(h.x<p.x||h.x>=p.y||h.y<0.||h.y>=p.z)continue;',
    '   float l=palm(vec2(h.x-(p.x+p.y)*.5,h.y)/r.z,r.w,.3*t0*unit/r.z);if(l>0.){best=t0;hit=-2;put(ramp(l),l*max(.4,exp(-t0/220.)),t0,7u);}continue;}',
    '  float t1=(r.y-e.z)/d.z;int f=0;if(d.z<0.){float s=t0;t0=t1;t1=s;}float ta=(p.x-e.x)/d.x,tb=(p.y-e.x)/d.x;int g=1;if(ta>tb){float s=ta;ta=tb;tb=s;g=2;}if(ta>t0){t0=ta;f=g;}t1=min(t1,tb);',
    '  ta=(p.w-e.y)/d.y;tb=(p.z-e.y)/d.y;g=4;if(ta>tb){float s=ta;ta=tb;tb=s;g=3;}if(ta>t0){t0=ta;f=g;}t1=min(t1,tb);if(t0>t1||t0<.002||t0>=best)continue;best=t0;hit=i;face=f;}',
    // table: a round stone top on one leg
    ' {float t=(.75-e.y)/d.y;if(t>0.&&t<best){vec2 h=e.xz+d.xz*t;float m=length(h);if(m<.46){best=t;hit=-3;float g=exp(-max(0.,m-.05)*9.),v=h2(h.x*70.,h.y*36.,2.);float l=.16+.62*g*uFx.y+(v>.8?.12:0.);if(m>.446-unit*t*.6*abs(h.y)/m/abs(d.y))l=.9;if(m<.052)l=.75;put(ramp(l),.2+.8*l,t,7u);}}',
    '  float a=dot(d.xz,d.xz),b=dot(e.xz,d.xz);vec2 rr=vec2(.46,.045);for(int j=0;j<2;j++){float c=dot(e.xz,e.xz)-rr[j]*rr[j],k=b*b-a*c;if(k<=0.)continue;t=(-b-sqrt(k))/a;float y=e.y+d.y*t;if(t<=0.||t>=best)continue;if(j==0?(y>.7&&y<.75):(y>0.&&y<.7)){best=t;hit=-3;float l=j==0?.85:.6;put(ramp(l),l,t,7u);}}}',
    ' if(hit>=0){vec4 p=B(hit,0),r=B(hit,1),m=B(hit,2);vec3 h=e+d*best;float l=.3,u=face==1||face==2?h.z:h.x;int M=int(r.z+.5);',
    '  if(M==4&&face==3){float w=sin(h.x*1.9+2.*sin(h.z*1.7+uFx.z*1.3)+uFx.z)*sin(h.z*4.3-uFx.z*1.7+sin(h.x*.9));float n=h2(h.x*3.,h.z*7.,floor(uFx.z*3.));',
    '   l=.5+.28*w+(n>.93?.35:0.);float rim=min(min(h.x-p.x,p.y-h.x),min(h.z-r.x,r.y-h.z));if(rim<.16)l=.98;put(l>.9?12.:l>.7?10.:l>.55?9.:l>.4?7.:4.,(.3+.7*l)*max(.55,exp(-best/200.)),best,7u);return;}',
    '  if(M==2){float b=(u-(face==0?p.x:r.x))/r.w,f=fract(b),y=(h.y-p.w)/(p.z-p.w);float v=h2(floor(b),m.y,4.);',
    '   if(face<3){l=v<.14?.2:.7+.2*v+.12*y;if(abs(f-.5)<.12&&y>.72&&y<.86&&v>.45)l=.99;if(y<.24&&v>.3&&f>.2&&f<.8)l=.2;if(v>.82&&f>.3&&f<.42&&y<.55)l=.12;if(f<.05||f>.95||y>.965)l=.08;}else l=.4;}',
    '  else if(M==3){l=face==3?(fract(h.z*2.2)<.14?.1:.24+.12*h2(h.x*.6,h.z*2.2,1.)):.34;if(face==3){float g=max(0.,1.-length(h.xz)/1.6);l+=.12*g;}}',
    '  else if(M==5){l=face==3?.95:.5;}',
    '  else if(M==6){float c=h2(floor(u*1.3+floor(h.y*2.)*.5),h.y*2.,6.);l=.22+.34*c;}',
    '  else{l=face==3?.78:face==0?.74:face==4?.5:.4;if(face==0&&p.z-h.y<.12)l=.98;}',
    '  o=uvec4(uint(m.y*4.)+uint(min(face,3)),uint(clamp(l*soft,0.,1.)*65535.),uint(min(best*64.,65000.)),1);}',
    // the mountainside
    ' if(d.z>0.){float t=max(.5,hit==-1?0.:0.),far=min(best,430.);t=max(t,best<40.?best:1.);bool on=false;float dt=0.;',
    '  if(best>=40.||hit==-1)for(int i=0;i<84;i++){vec3 h=e+d*t;float g=h.y-land(h.xz);if(g<.02*t*.2){on=true;break;}dt=max(g*.55,.25+t*.004);t+=dt;if(t>far)break;}',
    '  if(on&&t<far){vec3 h=e+d*t;float a=land(h.xz),sl=land(h.xz+vec2(1.6,0.))-a,sz=land(h.xz+vec2(0.,1.6))-a;float l=clamp(.17-sl*.16+sz*.03,.03,.42),fine=t<45.?3.:1.,v=h2(h.x*.8*fine,h.z*.45*fine,0.);if(v>.72)l+=.13;else if(v<.25)l*=.4;',
    '   float n=h2(h.x*.16,h.z*.1,8.);bool lamp=n>.965&&fract(h.x*.16)<.3&&fract(h.z*.1)<.4&&abs(h.x)>34.;if(lamp)l=1.4;',
    '   float pool=exp(-max(0.,length(h.xz-vec2(1.,2.))-24.)*.09);l+=.12*pool;put(lamp?12.:ramp(l),lamp?.9:(.1+.95*l)*max(.4,exp(-t/300.)),t,7u);best=t;hit=-4;}}',
    ' if(hit==-1){vec2 m=vec2(d.x/d.z+.17,d.y/d.z-.2-uRot.w*0.);float r=length(m)/.034;',
    '  if(d.y<0.&&e.y+d.y*200.<-39.){float t=(-39.-e.y)/d.y;vec3 h=e+d*t;float v=h2(h.x/1.3,h.z/2.2,0.);if(v>.66)put(3.,(.2+.25*(v-.66))*max(.1,exp(-t/90.)),t,7u);}',
    '  else if(r<1.&&d.z>0.){float c=h2(m.x*150.,m.y*150.,3.);float l=.95-.3*ss(.55,1.,r)-(c>.7?.25:0.);put(ramp(l),l*uFx.x,900.,7u);}',
    '  else if(d.y>0.){vec2 s=vec2(d.x*230.,d.y*150.+7.);float k=h2(s.x,s.y,0.);if(k>.984){float l=.35+.6*h2(s.x,s.y,3.);put(l>.7?9.:1.,l*uFx.x,900.,7u);}}}',
    '}'
  ].join('\n');
  // Mumbai: a narrow gully, a film studio at the end of it, a song being shot,
  // and the camera's lens. In metres from the ground under the lens.
  var STUDIO = HEAD + LIB + [
    'uniform sampler2D uBox;uniform int uN;uniform vec4 uFx;uniform vec4 uPage;out uvec4 o;',      // as in HILLS
    'vec4 B(int i,int k){return texelFetch(uBox,ivec2(i,k),0);}',
    'float ss(float a,float b,float x){x=clamp((x-a)/(b-a),0.,1.);return x*x*(3.-2.*x);}',
    'void put(float g,float a,float t,uint k){o=uvec4(uint(g+.5),uint(clamp(a,0.,1.)*65535.),uint(min(t*64.,65000.)),k);}',
    'float ramp(float l){return 1.+floor(clamp(l,0.,.999)*12.);}',
    'float cap(vec2 p,vec2 a,vec2 b,float r){vec2 v=b-a,q=p-a;return length(q-v*clamp(dot(q,v)/dot(v,v),0.,1.))-r;}',
    // someone, 1.7 m tall and lit from behind. what: 0 woman dancing, 1 man dancing, 2 crew standing, 3 seated
    'float person(vec2 p,int what,float ph,float w){float t=uFx.z*3.4+ph,s=what<2?sin(t):0.,u=.5+.5*s,e;vec2 hip=vec2(.06*s,.95),nk=vec2(-.02*s,1.36);',
    ' if(what==3)p.y+=.38;float skin=min(length(p-vec2(.02*s,1.57))-.1,cap(p,nk,vec2(.02*s,1.5),.05)),cloth=cap(p,nk-vec2(0.,.07),hip,what==0?.115:.145);bool skirt=false;',
    ' if(what==0){skin=min(skin,length(p-vec2(-.07+.02*s,1.63))-.07);skin=min(skin,min(cap(p,nk+vec2(.13,0.),mix(vec2(.4,1.12),vec2(.35,1.62),u),.042),cap(p,mix(vec2(.4,1.12),vec2(.35,1.62),u),mix(vec2(.2,.98),vec2(.16,1.98),u),.036)));',
    '  skin=min(skin,min(cap(p,nk-vec2(.13,0.),mix(vec2(-.35,1.62),vec2(-.4,1.12),u),.042),cap(p,mix(vec2(-.35,1.62),vec2(-.4,1.12),u),mix(vec2(-.16,1.98),vec2(-.2,.98),u),.036)));',
    '  if(p.y>.07&&p.y<.97){float k=(.97-p.y)/.9;e=abs(p.x-hip.x*(1.-k)+.1*cos(t)*k*k)-mix(.12,.5,pow(k,.8));cloth=min(cloth,e*.85);skirt=true;}}',
    ' else{float a=what==1?.34*s:0.;vec2 l1=what==1?vec2(.42,1.42+a*.3):vec2(.24,1.12),l2=what==1?vec2(.52,1.72+a*.7):what==3?vec2(.12,1.0):vec2(.2,.9);',
    '  cloth=min(cloth,min(cap(p,nk+vec2(.15,-.02),l1,.05),cap(p,nk-vec2(.15,.02),vec2(-l1.x,l1.y-a*.6),.05)));skin=min(skin,min(cap(p,l1,l2,.038),cap(p,vec2(-l1.x,l1.y-a*.6),vec2(-l2.x,l2.y-a*1.4),.038)));',
    '  if(what==1&&p.y>.5&&p.y<1.)cloth=min(cloth,abs(p.x-hip.x)-mix(.23,.15,(p.y-.5)*2.));float k=what==1?.1*max(0.,s):0.,m=what==1?.1*max(0.,-s):0.;if(what==3)cloth=min(cloth,min(cap(p,hip,vec2(.2,.86),.09),cap(p,vec2(.2,.86),vec2(.2,.42),.06)));',
    '  else cloth=min(cloth,min(cap(p,hip+vec2(.08,-.05),vec2(.13,.06+k),.068),cap(p,hip-vec2(.08,.05),vec2(-.13,.06+m),.068)));}',
    ' float d=min(skin,cloth);if(d>w*.5)return 0.;if(d>-max(.013,w*.62))return .97;float fold=.08*sin(p.x*46.+p.y*7.);if(skin<cloth)return p.y>1.6&&what<4&&length(p-vec2(0.,1.6))<.1?.12:.72+p.x*.6;if(what>1)return .3+fold-p.x*.35;',
    ' if(skirt&&p.y<.93){float k=fract(p.y*5.5);return p.y<.19?.93:k<.2?.85:.46+.24*step(.5,fract(atan(p.x,1.2-p.y)*9.))-p.x*.25;}return .58+fold-p.x*.5;}',
    // flat things at one depth: 4 washing line, 5 palace arch, 6 the sign, 7 bulbs on a wire, 8 film light, 9 boom pole, 10 film reels, 11 clapperboard
    'uniform int uFont[6];',
    'float card(int kind,vec2 p,vec4 a,float w){',
    ' if(kind==4){float y=p.y-a.y+.22*(1.-p.x*p.x*.45)-.02*sin(uFx.z*2.+p.x*4.);if(abs(y)<max(.012,w*.5))return .7;float c=p.x*1.7+a.x*9.,i=floor(c),f=fract(c),v=h2(i,a.x*77.,1.),n=.35+.75*h2(i,a.x*77.,2.);if(v<.2||f<.08||f>.92||y>0.||y<-n)return 0.;',
    '  if(v>.75&&(f<.3||f>.7)&&y<-.28)return 0.;return v<.45?(fract(y*7.)<.4?.9:.5):v<.75?.78-.25*step(.8,fract(f*4.)):.62;}',
    ' if(kind==5){float x=abs(p.x),h=2.7+1.75*(1.-pow(min(x/1.75,1.),1.7))-.13*abs(sin(x*6.6));float k=x<1.75?p.y-h:1.;float side=max(x-1.75,p.y-2.7);if(x<1.75&&p.y<h)return 0.;',
    '  float g=x<1.75?p.y-h:max(x-1.75,0.);if(g<max(.09,w))return .97;if(g<.3)return fract((p.y+x)*3.2)<.45?.98:.3;float q=abs(x-3.5);if(q<.85&&p.y<1.9+.9*(1.-pow(q/.85,1.8)))return p.y<.9?(fract(x*6.)<.3||fract(p.y*6.)<.3?.55:.08):.06;if(q<1.&&p.y<3.1)return .75;',
    '  if(p.y>5.4&&(fract(x*1.6)<.35))return 0.;if(p.y>5.05)return .85;vec2 j=abs(fract(vec2(p.x+p.y,p.x-p.y)*1.9)-.5);return min(j.x,j.y)<.12?.62:.26;}',
    ' if(kind==6){p*=2.5;vec2 c=vec2(p.x+3.1,1.2-p.y)/.172;if(min(min(p.x+3.35,3.35-p.x),min(p.y,1.4-p.y))<.09)return fract((p.x+p.y)*3.)<.5?.99:.45;c.y-=1.;int i=int(floor(c.x/6.));vec2 f=vec2(c.x-6.*float(i),c.y);if(i<0||i>5||f.x<0.||f.x>=5.||f.y<0.||f.y>=5.)return .05;',
    '  return ((uFont[i]>>(24-int(f.x)-5*int(f.y)))&1)==1?1.:.05;}',
    ' if(kind==7){float x=p.x/a.z,y=p.y-a.y+a.w*(1.-x*x);if(abs(x)>1.)return 0.;float f=abs(fract(p.x*1.4)-.5)/1.4;if(length(vec2(f,y+.07))<max(.055,w*.6))return 1.;return abs(y)<max(.008,w*.45)?.3:0.;}',
    ' if(kind==8){float m=length(p-vec2(0.,.45));if(m<.3)return 1.;if(m<.36)return .5;if(m<.41)return .95;vec2 q=abs(p-vec2(0.,.45));if(max(q.x,q.y)<.62&&max(q.x,q.y)>.46&&min(q.x,q.y)<.34)return .32;return 0.;}',
    ' if(kind==9){float m=cap(p,vec2(-.55,2.72),vec2(1.15,1.75),.013);if(m<w*.4)return .8;return cap(p,vec2(-.72,2.62),vec2(-.5,2.66),.055)<w*.3?.6:0.;}',
    // the film reels on the camera, and the clapperboard
    ' if(kind==10){p.x=abs(p.x)-.185;p.y-=.185;float m=length(p),a=atan(p.y,p.x);if(m>.18)return 0.;if(m>.18-max(.018,w*.7))return .98;if(m<.035)return .95;return m>.06&&m<.135&&fract(a*.796+.1)<.62?.1:.5;}',
    ' if(kind==11){vec2 q=abs(p-vec2(0.,.13));if(p.y>.27){float y=p.y-.3-max(0.,.2-p.x)*.25;return abs(y)<.035&&abs(p.x)<.2?(fract((p.x+p.y)*9.)<.5?.98:.15):0.;}if(q.x>.2)return 0.;return q.x>.2-max(.014,w*.6)||p.y<max(.014,w*.6)?.95:abs(p.y-.17)<max(.008,w*.4)||(p.y<.17&&abs(p.x)<max(.008,w*.4))?.6:.14;}return 0.;}',
    'const vec3 LT[4]=vec3[4](vec3(-2.3,3.05,.8),vec3(2.3,3.05,.8),vec3(-4.7,4.05,1.8),vec3(4.7,4.05,1.8));',
    'void main(){',
    ' vec2 q=roll(centre(ivec2(gl_FragCoord.xy)))/uF;float cp=uRot.z,sp=uRot.w;vec3 d=vec3(q.x,-q.y*cp+sp,cp+q.y*sp),e=uCam;float unit=uGrid.w/uF,near=-e.z;',
    ' if(abs(d.x)<1e-6)d.x=1e-6;if(abs(d.y)<1e-6)d.y=1e-6;d.z=max(d.z,1e-4);o=uvec4(0);',
    // the lens: a metal ring, glass with a sheen on it, the page inside, dark rings behind
    ' {float t=(-.02-e.z)/d.z,c=unit*max(near,0.);vec2 h=e.xy+d.xy*t-vec2(0.,uPage.z);float m=length(h),a=atan(h.y,h.x);const float R=.06;',
    '  if(t>0.&&m<R*1.36){if(m>R){float k=(m/R-1.)/.36;float l=k<.2?.98:k<.62?(fract(a*13.)<.5?.55:.2):k<.75?.12:.85;put(ramp(l),(.2+.8*l)*uFx.y,t,8u);if(uFx.y>.02)return;}',
    '   else if(c<.012){float g=0.;if(m>R*.8&&m<R*.88&&a>1.75&&a<2.85)g=.95;else if(m>R*.68&&m<R*.72&&a>1.95&&a<2.6)g=.6;else if(m>R*.84&&m<R*.88&&a>-1.2&&a<-.45)g=.5;else if(length(h-R*vec2(-.42,.5))<R*.07)g=.9;else if(length(h-R*vec2(.36,-.47))<R*.045)g=.6;',
    '    g*=uFx.y;if(g>.03){put(g>.8?11.:9.,g,t,8u);return;}}',
    '   t=near/d.z;h=e.xy+d.xy*t-vec2(0.,uPage.z);if(abs(h.x)<uPage.x+c*.3&&abs(h.y)<uPage.y+c*.3){put(12.,1.,t,7u);return;}',
    '   if(m<R){m=length(e.xy+d.xy*(.03-e.z)/d.z-vec2(0.,uPage.z))/R;float l=m>.86?.08:m>.78?.6:m>.6?.12:m>.54?.42:.05;put(ramp(l),.2+.7*l,t,7u);return;}}}',
    ' float best=1e9,soft=mix(.4,1.,ss(.35,3.,near)),cl=0.;int hit=-1,face=0;',
    ' for(int i=0;i<uN;i++){vec4 p=B(i,0),r=B(i,1),m=B(i,2);float t0=(r.x-e.z)/d.z;if(t0>=best)continue;',
    '  if(m.x>2.5){if(t0<.25)continue;vec2 h=e.xy+d.xy*t0;if(h.x<p.x||h.x>=p.y||h.y<p.w||h.y>=p.z)continue;float w=t0*unit;h-=vec2((p.x+p.y)*.5,p.w);int k=int(m.x+.5);',
    '   float l=k==3?person(h,int(r.z+.5),r.w,w):card(k,h,vec4(r.z,m.z,m.w,r.w),w);if(l>0.&&(t0>1.6||h2(h.x*40.,h.y*40.,1.)<(t0-.25)/1.35)){best=t0;hit=i;face=5;cl=l;}continue;}',
    '  float t1=(r.y-e.z)/d.z;int f=0;float ta=(p.x-e.x)/d.x,tb=(p.y-e.x)/d.x;int g=1;if(ta>tb){float s=ta;ta=tb;tb=s;g=2;}if(ta>t0){t0=ta;f=g;}t1=min(t1,tb);',
    '  ta=(p.w-e.y)/d.y;tb=(p.z-e.y)/d.y;g=4;if(ta>tb){float s=ta;ta=tb;tb=s;g=3;}if(ta>t0){t0=ta;f=g;}t1=min(t1,tb);if(t0>t1||t0<.01||t0>=best)continue;best=t0;hit=i;face=f;}',
    ' float tg=-e.y/d.y;bool ground=tg>0.&&tg<best;if(ground)best=tg;vec3 h=e+d*best;',
    // glare from the film lights, seen from inside or through the studio door
    ' float g=0.;{vec3 w=e+d*((-20.-e.z)/d.z);bool see=e.z>-20.||(abs(w.x)<1.8&&w.y<3.2&&w.y>0.);if(see&&(hit<0||h.z>-20.||ground))for(int j=0;j<4;j++){vec3 v=LT[j]-e;float k=dot(v,d)/dot(d,d);if(k<.2)continue;vec3 z=v-d*k;float b=best>k-.3?1.:.45;g+=b*(.8*exp(-length(z)*1.55)+.34*exp(-abs(z.y)*9.-abs(z.x)*.4));}',
    '  g=min(g,.95)*soft*soft*soft;}',
    ' float lamp=exp(-abs(mod(h.z+64.,8.)-4.)*.55);',
    ' if(ground){float l,x=h.x,z=h.z;if(z<-72.){float v=h2(x/1.3,z/2.2,0.);if(v>.66)put(3.,(.2+.25*(v-.66))*max(.1,exp(-best/90.)),best,7u);return;}',
    '  if(z<-20.){float j=h2(floor(x*1.6+floor(z*1.1)*.5),z*1.1,2.);l=.08+.12*j+(.1+.34*j)*lamp*exp(-x*x*.5)+.62*exp(-abs(x)*1.7)*exp((z+20.)*.075)*(.45+.55*h2(x*5.,z*2.3,3.));if(abs(abs(x)-1.05)<.05)l=.05;}',
    '  else{l=mod(floor(x)+floor(z),2.)<1.?.1:.26;for(int j=0;j<4;j++)l+=.5*exp(-abs(x-LT[j].x*(.35+.65*clamp((h.z-e.z)/(LT[j].z-e.z),0.,1.)))*2.4)*exp(-max(0.,-z)*.07)*(.5+.5*h2(x*6.,z*3.,4.));}',
    '  l=l*soft+g;put(ramp(l),(.1+.9*l)*max(.35,exp(-best/120.)),best,7u);return;}',
    ' if(hit<0){if(g>.03){put(ramp(g),g,best,7u);return;}if(d.y>0.){vec2 s=vec2(d.x*230.,d.y*150.+7.);float k=h2(s.x,s.y,0.);if(k>.986){float l=.35+.6*h2(s.x,s.y,3.);put(l>.7?9.:1.,l*uFx.x,900.,7u);}}return;}',
    ' vec4 p=B(hit,0),r=B(hit,1),m=B(hit,2);if(face==5){int k=int(m.x+.5);float l=min(1.,cl*soft+(cl<.9?g*.7:0.));if(k==4)l*=.55+.5*lamp;put(ramp(l),(.14+.9*l)*max(.45,exp(-best/110.)),best,7u);return;}',
    ' int M=int(r.z+.5);float l=.3,u=face==1||face==2?h.z:h.x;',
    ' if(M==1){float seed=r.w,y=h.y,fl=floor(y/2.9),fy=fract(y/2.9),b=(u-(face==0?p.x:r.x))/2.1,f=fract(b),v=h2(b,fl,seed);l=.2+.1*h2(u*2.5,y*2.5,seed);',
    '  if(face<3){if(fl<.5){if(v<.34)l=f>.1&&f<.9&&y<2.45?(fract(y*5.)<.3?.62:.24):.42;else if(v<.62){l=f>.1&&f<.9&&y<2.4?(y<.85?.3:fract(y*2.6)<.14?.25:.62+.36*h2(u*7.,y*5.,seed)):.4;}else if(v<.82){l=f>.25&&f<.7&&y<2.15?(abs(f-.47)<.02?.5:.06):.34;if(f>.22&&f<.73&&y<2.25&&l>.3)l=.72;}',
    '    else if(f>.2&&f<.8&&y>.9&&y<2.1)l=h2(b*3.,y*1.6,seed)<.6?.6:.38;if(y>2.45&&y<2.62)l=.8;}',
    '   else{bool win=f>.24&&f<.76&&fy>.26&&fy<.8;if(win){l=v<.42?(fract(f*9.)<.25?.4:.93):fract(f*9.)<.25?.32:.06;}else if(f>.19&&f<.81&&fy>.2&&fy<.86)l=.66;if(fy<.05)l=.6;if(f<.035)l=.7;}l*=.6+.62*lamp;}else l=.3;if(p.z-y<.16)l=.8;}',
    ' else if(M==2){l=face==0?.8:face==3?.4:.6;if(p.z-p.w>.4&&face<3)l=fract(u*5.)<.36||p.z-h.y<.09?.85:.06;}',
    ' else if(M==3){vec2 c=vec2((h.x-p.x)/(p.y-p.x),(h.y-p.w)/(p.z-p.w));l=.12;if(min(min(c.x,1.-c.x),min(c.y,1.-c.y))<.08)l=.9;else if(c.y>.62&&c.y<.76&&c.x>.14&&c.x<.86)l=1.;else if(c.y>.24&&c.y<=.62){float k=fract(c.x*4.5+r.w);if(k<.24||(k<.7&&h2(c.x*4.5+r.w,c.y*6.,r.w*91.)<.5))l=1.;}}',
    ' else if(M==5){float b=(u-(face==0?p.x:r.x))/2.,f=fract(b),y=h.y/3.1,v=h2(b,y,r.w);l=.16;if(f>.25&&f<.75&&fract(y)>.3&&fract(y)<.75)l=v<.22?.85:.05;if(p.z-h.y<.4)l=.6;}',
    ' else if(M==7){l=fract(u*2.4)<.3?.2:.11;if(h.z<-20.05&&face==0){l=fract(h.x*1.6)<.25?.42:.24;if(abs(h.x)<2.1&&h.y<3.5)l=.97;if(p.z-h.y<.25)l=.8;}else if(face==0&&h.z>6.)l=fract(u*.5)<.03?.3:.09;}',
    ' else if(M==6){l=face==0?(fract((u+h.y)*2.2)<.4?.5:.16):.34;}',
    ' else{l=face==0?.36:face==3?.6:.22;vec2 c=vec2(min(h.x-p.x,p.y-h.x),min(h.y-p.w,p.z-h.y));if(face==0&&min(c.x,c.y)<max(.012,best*unit*.7))l=.9;l*=mix(.7,1.,soft);}',
    ' l=min(1.,l*(M>7?1.:soft)+g*.8);o=uvec4(uint(m.y*4.)+uint(min(face,3)),uint(l*65535.),uint(min(best*64.,65000.)),1);}'
  ].join('\n');
  // Pass 2: which character each cell shows, and how bright.
  var CELLS = HEAD + LIB + [
    'uniform usampler2D uHit;uniform sampler2D uSky;uniform vec4 uMix;uniform vec4 uFlat;uniform float uUnit;out vec4 o;',  // uMix: dissolve, blur, water, flat skyline's distance; uFlat: left, right, columns, rows
    'float ease(float x){x=clamp(x,0.,1.);return x*x*x*(10.+x*(6.*x-15.));}',
    'uvec4 H(ivec2 p){return texelFetch(uHit,clamp(p,ivec2(0),textureSize(uHit,0)-1),0);}',
    'void main(){ivec2 p=ivec2(gl_FragCoord.xy);float g=0.,a=0.,over=0.;',
    ' if(uMix.w>0.){vec2 q=roll(centre(p))*uMix.w/uUnit/150.;vec2 u=vec2(uCam.x+q.x,uCam.y-q.y);ivec2 s=ivec2(floor(u/vec2(.6,1.)));',
    '  if(s.x>=0&&s.y>=0&&float(s.x)<uFlat.z&&float(s.y)<uFlat.w){vec4 t=texelFetch(uSky,s,0);bool side=u.x<uFlat.x||u.x>uFlat.y;',
    '   if(t.g>0.&&(side||h2(float(s.x),float(s.y),0.)>uMix.x)){float b=t.g*(side?1.-ease(uMix.y*2.5):1.);if(b>.02){g=t.r*255.;a=b;}}}}',
    ' if(a==0.&&uMix.x>0.&&h2(float(p.x),float(p.y),9.)<uMix.x*1.02){uvec4 h=H(p);uint k=h.w;float l=float(h.y)/65535.,D=float(h.z)/64.;',
    '  if(k==1u){float fog=max(.24,exp(-D/250.));g=1.+floor(min(l,.999)*12.);if(uMix.y*clamp(42./D,0.,1.)>.4&&(h.x&3u)<3u)g=l>.42?13.:l>.2?5.:1.;a=(.24+.86*l)*fog;',
    '   uvec4 L=H(p-ivec2(1,0)),R=H(p+ivec2(1,0));float LD=L.w==1u?float(L.z)/64.:1e9;',
    '   if((L.w!=1u||(L.x>>2)!=(h.x>>2))&&D<LD-1.){g=13.;a=fog;}else if(R.w==1u&&R.x!=h.x&&(R.x>>2)==(h.x>>2)){g=13.;a=.95*fog;}}',
    '  else if(k>=7u){g=float(h.x);a=l;over=k==8u?1.:0.;}',
    '  else if(l>.02){float fog=max(.12,exp(-D/90.));',
    '   if(k==2u){g=l>.9?16.:l>.5?13.:1.;a=(l*.95+.05)*fog*1.3;}',
    '   else if(k==3u){g=(p.y&1)==1?4.:3.;a=l*uMix.z*fog;}',
    '   else if(k==4u){g=l>.7?9.:1.;a=l;}}}',
    ' o=vec4(g/255.,clamp(a,0.,1.),over,1);}'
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
    '  if(e<0.)o=uGlow.x<1.?vec4(mix(o.rgb,lamp,uGlow.x),1.):mix(vec4(lamp*uGlow.y,uGlow.y),vec4(fg,1.),a*k.b);',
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
    G = { program: program, cells: program(CELLS), paint: program(PAINT), box: tex(), sky: tex(), atlas: tex(true), hit: tex(), out: tex(), f1: gl.createFramebuffer(), f2: gl.createFramebuffer() };
    if (!G.cells || !G.paint) { gl = null; return false; }
    gl.bindVertexArray(gl.createVertexArray());
    gl.bindTexture(gl.TEXTURE_2D, G.box); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, MAXBOX, 3, 0, gl.RGBA, gl.FLOAT, null);
    return true;
  }
  // A character grid as a texture: glyph number and brightness.
  function sheet(t, s) {
    var d = new Uint8Array(S.C * S.R * 4);
    for (var i = 0; i < s.ch.length; i++) if (s.ch[i]) { d[i * 4] = GLYPHS.indexOf(s.ch[i]) + 1; d[i * 4 + 1] = Math.round(255 * Math.min(1, Math.pow(s.al[i], 0.72) * 1.08)); }
    gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, S.C, S.R, 0, gl.RGBA, gl.UNSIGNED_BYTE, d);
  }

  var L, C, W, M;         // screen layout (from door.js), city settings, the place it leads to (PLACES), and this flight's measurements
  function prepare(name, sky, geo) {
    if (!setup()) return false;
    L = geo; C = CITIES[name]; W = PLACES[name];
    var way = W ? W.shader : 'rays';
    if (!G[way] && !(G[way] = G.program({ rays: RAYS, hills: HILLS, studio: STUDIO }[way]))) return false;
    var c0 = -Math.ceil(L.x0 / L.cw) - 1, r0 = -Math.ceil((L.h - L.base) / L.fs) - 2;
    var ww = 2.4 * Math.sqrt(L.w / L.h), wh = ww * L.h / L.w, f = D0 * L.fs;
    M = { cols: Math.ceil((L.w - L.x0) / L.cw) + 1 - c0, rows: Math.ceil(L.base / L.fs) + 2 - r0, gx: L.x0 + c0 * L.cw, gy: L.base - r0 * L.fs, f: f, ww: ww, wh: wh, end: f * ww / L.w,
      ty: 25 + wh * 2.05 * Math.round(221 / (wh * 2.05)), x: (L.from + L.cols / 2) * 0.6, lens: L.base - 9.4 * L.fs, boxes: build(name, ww, wh), data: new Float32Array(MAXBOX * 12) };
    if (W) {
      M.ww = Math.min(W.r * 1.5, W.r * 1.6 * L.w / L.h); M.wh = M.ww * L.h / L.w; M.end = f * M.ww / L.w;
      M.way = W.way.map(function (p) { return p.slice(); });
      var far = W.at[2] + D0; M.way[0] = [0, far, (M.x - W.at[0]) / far, (9.4 - W.at[1] - W.mid) / far, 0]; M.way[M.way.length - 1][1] = M.end;
      M.way.forEach(function (p) { p[1] = Math.log(Math.max(p[1], M.end)); });
    }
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
      if ((b.e <= cam.z + 0.2 && !W) || n >= MAXBOX) return;
      if (!W && Math.max(b.a - cam.x, cam.x - b.b) > (b.e - cam.z) * reach + 4) return;      // off to the side
      d.set([b.a, b.b, b.h, b.y0], n * 4); d.set([b.z, b.e, b.fw, b.fh], (MAXBOX + n) * 4); d.set([b.kind, b.id, b.c || 0, b.d || 0], (MAXBOX * 2 + n) * 4); n++;
    });
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, G.box); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, MAXBOX, 3, gl.RGBA, gl.FLOAT, d);
    return n;
  }

  // One moment of the flight. s = 0 is the skyline, 1 is the open notebook.
  function draw(s) {
    if (W) return drawPlace(s);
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
    u = use(G.rays, { uBox: G.box }); common(u);
    gl.uniform1i(u.uN, solid > 0 ? n : 0); gl.uniform4f(u.uFx, blur, ease(k * 3), 0, 0); gl.uniform4f(u.uCity, tx, 0, 0, 25);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, G.f2);
    u = use(G.cells, { uHit: G.hit, uSky: G.sky }); common(u);
    gl.uniform4f(u.uMix, solid, blur, 1 - ease(go * 3), -cam.z > C.cut ? -cam.z : 0); gl.uniform4f(u.uFlat, C.flat[0], C.flat[1], S.C, S.R); gl.uniform1f(u.uUnit, L.fs);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    var sc = M.f / d;
    paint(L.w / 2 + (tx - cam.x) * sc, lens + (cam.y - M.ty) * sc, sc, pitch < 0.0005 ? ease((s - 0.64) / 0.07) : 0, s);
    // the floor counter beside the tower
    var no = ease((s - 0.5) / 0.08) * (1 - ease((s - 0.69) / 0.05));
    floor.style.opacity = no * 0.9;
    if (no > 0) { floor.firstChild.textContent = Math.max(1, Math.round(1 + k * 103)); floor.style.transform = 'translate(' + Math.min(L.w - 96, L.w / 2 + (tx + 12 - cam.x) * M.f / d + 20) + 'px,' + (L.h / 2 - 46) + 'px)'; }
  }

  // Last pass: the characters, and the real page scaled to sit exactly in its place.
  function paint(x, y, sc, vis, s) {
    var w = M.ww * sc, h = M.wh * sc, px = x - w / 2, py = y - h / 2, u;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, cv.width, cv.height);
    u = use(G.paint, { uCells: G.out, uAtlas: G.atlas });
    gl.uniform4f(u.uGrid, M.gx, M.gy, L.cw, L.fs); gl.uniform4f(u.uSize, L.w, cv.height / L.dpr, L.dpr, 0); gl.uniform2f(u.uGlyph, M.gw, M.gh);
    gl.uniform4f(u.uPane, px, py, w, h); gl.uniform4f(u.uGlow, vis, 1 - ease(W ? (s - W.page - 0.026) / 0.05 : (w / L.w - 0.07) / 0.34), 1 - ease((s - 0.95) / 0.05), 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    ws.style.transform = 'translate(' + px + 'px,' + py + 'px) scale(' + w / L.w + ')';
  }

  // The cities that lead somewhere of their own (PLACES).
  function drawPlace(s) {
    var d = Math.exp(curve(M.way, 1, s)), x = curve(M.way, 2, s) * d, y = curve(M.way, 3, s) * d, pitch = curve(M.way, 4, s), roll = W.roll * Math.sin(clamp(s / 0.6, 0, 1) * Math.PI * 2);
    var lens = mix(M.lens, L.h / 2, ease(s / 0.3)), grid = [M.gx - L.w / 2, M.gy - lens, L.cw, L.fs], rot = [Math.cos(roll), Math.sin(roll), Math.cos(pitch), Math.sin(pitch)], u;
    function common(u, a, b, c) { gl.uniform4fv(u.uGrid, grid); gl.uniform3f(u.uCam, a, b, c); gl.uniform4fv(u.uRot, rot); if (u.uF) gl.uniform1f(u.uF, M.f); }
    var n = boxes({ x: x, y: y, z: -d });
    gl.viewport(0, 0, M.cols, M.rows); gl.bindFramebuffer(gl.FRAMEBUFFER, G.f1);
    u = use(G[W.shader], { uBox: G.box }); common(u, x, y + W.mid, -d);
    gl.uniform1i(u.uN, n); gl.uniform4f(u.uFx, ease((s - 0.08) / 0.2), 1 - ease((s - 0.9) / 0.09), s * W.secs[0], 0);
    if (u['uFont[0]']) gl.uniform1iv(u['uFont[0]'], SIGN); gl.uniform4f(u.uPage, M.ww / 2, M.wh / 2, W.mid, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindFramebuffer(gl.FRAMEBUFFER, G.f2);
    u = use(G.cells, { uHit: G.hit, uSky: G.sky }); var fz = W.at[2] - d; common(u, W.at[0] + x, W.at[1] + W.mid + y, fz);
    gl.uniform4f(u.uMix, ease((s - 0.03) / 0.14), 0, 1, -fz > C.cut ? -fz : 0); gl.uniform4f(u.uFlat, C.flat[0], C.flat[1], S.C, S.R); gl.uniform1f(u.uUnit, L.fs);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    var sc = M.f / d; paint(L.w / 2 - x * sc, lens + y * sc, sc, s > 0.5 && Math.abs(pitch) < 0.0005 ? ease((s - W.page) / 0.025) : 0, s);
    floor.style.opacity = 0;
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
      var s = run.from * (1 - run.t / ((W ? W.secs[1] : OUT) * run.from));
      if (s > 0) { run.s = s; draw(s); return; }
      if (!run.landed) { run.landed = true; draw(0); cv.classList.add('out'); reveal(); run.end = run.t + FADE; }
      if (run.t > run.end) finish();
    } else {
      run.s = run.t / (W ? W.secs[0] : IN);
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
