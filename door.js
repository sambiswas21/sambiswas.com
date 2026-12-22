// City doorways. Clicking a city glides the page up to the knot, whose
// characters flow into that city's skyline (skylines.js) behind the lock
// screen. The password field takes typing from the first moment; unlocking or
// closing part-way simply cuts the animation short. On the way out the
// skyline flows back into the knot, which is already turning as it arrives.
// workspace.js calls siteDoor.open(city), .enter() on unlock, .close() from
// the lock screen and .leave(city) from an open notebook.
(function () {
  var pre = document.getElementById('sculpture'), ws = document.getElementById('ws'), pass = document.getElementById('wsPass'),
      hero = document.getElementById('top'), S = window.siteSkylines;
  if (!pre || !ws || !S) return;
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');

  var GLIDE = 1.0, LIFT = 0.44, FLIGHT = 1.55;      // seconds: page glide, when the knot starts to loosen, one character's trip
  var PHONE_COLS = 130, PHONE_FROM = { ny: 55, la: 44, mumbai: 45 };   // phones show the middle of the scene, larger
  var FG = '#ecebe8', CHARS = '.,-~:;=!*#%@|/\\';

  var scenes = {}, cv = null, cx = null, atlas = null, baked = null, raf = 0;
  var city, sky, P, L, s0, t0, last, slow, late, frames, typedAt, shown, landed, water, calm;

  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  // Minimum-jerk easing: starts and stops with no jolt.
  function ease(x) { x = clamp(x, 0, 1); return x * x * x * (10 + x * (6 * x - 15)); }
  function jump(y) { window.scrollTo({ top: y, behavior: 'instant' }); }

  function geometry(city) {
    var w =window.innerWidth, h = window.innerHeight, phone = w < 700;
    var cols = phone ? PHONE_COLS : S.C, from = phone ? PHONE_FROM[city] : 0;
    var fs = phone ? w * 0.96 / (cols * 0.6) : Math.min(w * 0.885 / (cols * 0.6), h * 0.56 / S.R);
    var base = Math.round(h * (phone ? 0.36 : 0.605));     // the waterline; higher on phones, clear of the keyboard
    return { w: w, h: h, dpr: Math.min(2, window.devicePixelRatio || 1), cols: cols, from: from, fs: fs, cw: fs * 0.6, x0: (w - cols * fs * 0.6) / 2, base: base };
  }
  function layout() {
    L = geometry(city);
    var phone = L.w < 700, fs = L.fs, base = L.base;
    cv.width = Math.round(L.w * L.dpr); cv.height = Math.round(L.h * L.dpr);
    ws.style.setProperty('--door-top', Math.round(base + fs * 10 + (phone ? 6 : 22)) + 'px');
    // every character drawn once, then stamped: far cheaper than drawing text thousands of times a frame
    atlas = letters(fs);
  }
  function letters(fs) {
    var cell = Math.ceil(fs * L.dpr * 1.5), a = document.createElement('canvas');
    a.width = cell * CHARS.length; a.height = cell;
    var g = a.getContext('2d');
    g.font = '300 ' + fs * L.dpr + 'px "JetBrains Mono", ui-monospace, monospace'; g.fillStyle = FG;
    for (var i = 0; i < CHARS.length; i++) g.fillText(CHARS[i], i * cell + cell * 0.2, cell * 0.75);
    return { c: a, cell: cell, ox: cell * 0.2, oy: cell * 0.75, fs: fs };
  }
  // from, z: another set of letters and a scale (the knot's are a little larger)
  function stamp(g, k, x, y, a, from, z) {
    if (a <= 0.004 || k < 0) return;
    var t = from || atlas; z = z || 1;
    g.globalAlpha = a > 1 ? 1 : a;
    g.drawImage(t.c, k * t.cell, 0, t.cell, t.cell, x * L.dpr - t.ox * z, y * L.dpr - t.oy * z, t.cell * z, t.cell * z);
  }

  function bright(q) { return Math.min(1, Math.pow(sky.al[q], 0.72) * 1.08); }
  // every skyline character on screen: x, y, cell
  function targets() {
    var out = [];
    for (var q = 0; q < sky.ch.length; q++) {
      var c = q % S.C - L.from;
      if (sky.ch[q] && c >= 0 && c < L.cols) out.push([L.x0 + c * L.cw, L.base - Math.floor(q / S.C) * L.fs, q]);
    }
    return out;
  }
  // The reflection: a sparse, squashed copy of the lowest rows.
  function pool() {
    water = [];
    for (var r = 0; r < 9; r++) for (var c = 0; c < L.cols; c++) {
      var n = Math.sin(c * 12.9 + r * 78.2) * 43758.5; if (n - Math.floor(n) < 0.3 + r * 0.05) continue;
      var cc = c + L.from + Math.round(Math.sin(r * 2.1 + c * 0.05) * (1 + r * 0.3)), q = Math.floor(r * 2.6) * S.C + cc;
      if (cc < 0 || cc >= S.C || !sky.ch[q]) continue;
      water.push([c, r, sky.al[q] * 0.5 * (1 - r / 9.5), CHARS.indexOf(r % 2 ? '~' : '-')]);
    }
  }

  // Pair the knot's characters with the skyline's, slice by slice and top to
  // top, so neighbours travel together and the knot seems to stretch into the city.
  var SLICES = 46;
  function slices(a) {
    a.sort(function (p, q) { return p[0] - q[0]; });
    var o = [];
    for (var i = 0; i < SLICES; i++) o.push(a.slice(Math.floor(i * a.length / SLICES), Math.floor((i + 1) * a.length / SLICES)).sort(function (p, q) { return p[1] - q[1] || p[0] - q[0]; }));
    return o;
  }
  function lift() {
    var b = pre.getBoundingClientRect(), rows = pre.textContent.split('\n'), src = [];
    rows.forEach(function (l, j) {
      for (var i = 0; i < l.length; i++) if (l[i] !== ' ') src.push([b.left + i * b.width / l.length, b.top + window.scrollY + (j + 0.8) * b.height / rows.length, l[i]]);
    });
    var A = slices(src), B = slices(targets()), k = Math.min(1, L.w / 1500);
    P = []; landed = 0;
    B.forEach(function (to, i) {
      var fr = A[i];
      to.forEach(function (t, j) {
        var s = fr.length ? fr[Math.min(fr.length - 1, Math.floor((j + Math.random() * 0.9) / to.length * fr.length))] : [t[0], t[1], sky.ch[t[2]]];
        var u = s[0] / k, v = s[1] / k;          // a smooth current, shared by neighbours, bends each path
        var f = Math.sin(u * 0.0052 + 1.1) + 0.7 * Math.sin(v * 0.009 + u * 0.003), g = Math.cos(u * 0.0043 - v * 0.006);
        var d = 0.1 + Math.floor(t[2] / S.C) / S.R * 0.42 + 0.26 * (0.5 + 0.5 * Math.sin(u * 0.004 + 0.4)) + Math.random() * 0.2;
        landed = Math.max(landed, d + FLIGHT);
        P.push({ x0: s[0], y0: s[1], k0: CHARS.indexOf(s[2]), x: t[0], y: t[1], k: CHARS.indexOf(sky.ch[t[2]]), al: bright(t[2]), d: d,
          ox: (f * 95 + (Math.random() - 0.5) * 70) * k, oy: (g * 105 + (Math.random() - 0.5) * 70) * k, ph: Math.random() * 6.28, tw: Math.random() < 0.045 });
      });
    });
  }
  // No flight: the finished skyline (reduced motion, or after a resize).
  function settle() {
    landed = 0;
    P = targets().map(function (t) { return { x: t[0], y: t[1], k: CHARS.indexOf(sky.ch[t[2]]), al: bright(t[2]), d: -FLIGHT, tw: !calm && Math.random() < 0.045, ph: Math.random() * 6.28 }; });
  }

  function fly(p, g, sy, out) {
    var e = ease(g), b = Math.sin(Math.PI * e); b *= b;
    out[0] = p.x0 + (p.x - p.x0) * e + p.ox * b;
    out[1] = (p.y0 - sy) * (1 - e) + p.y * e + p.oy * b;
  }
  var a1 = [0, 0], a2 = [0, 0];
  function draw(t) {
    var u = t - LIFT, i, p;
    if (!P) { if (u < 0) return; lift(); }
    var sy = window.scrollY, inn = calm ? ease(t / 0.6) : ease(u / 0.4);
    cx.clearRect(0, 0, cv.width, cv.height);
    cx.globalAlpha = calm ? inn : ease(u / 1.5); cx.fillStyle = '#000'; cx.fillRect(0, 0, cv.width, cv.height);
    if (!calm) {
      pre.style.opacity = 1 - ease(u / 0.45);
      if (u > 0.5 && window.siteSculpture) window.siteSculpture.pause(true);
      if (u > 1.5) hero.style.visibility = 'hidden';
      if (!baked && u > landed) {               // all home: keep one picture of the part that stays still
        baked = document.createElement('canvas'); baked.width = cv.width; baked.height = cv.height;
        var g2 = baked.getContext('2d');
        for (i = 0; i < P.length; i++) if (!P[i].tw) stamp(g2, P[i].k, P[i].x, P[i].y, P[i].al);
      }
    }
    if (baked) { cx.globalAlpha = 1; cx.drawImage(baked, 0, 0); }
    for (i = 0; i < P.length; i++) {
      p = P[i];
      if (baked && !p.tw) continue;
      var g = (u - p.d) / FLIGHT;
      if (g >= 1 || calm) {
        var al = p.al;
        if (p.tw) { var z = u - p.d - FLIGHT; al *= 1 - 0.4 * ease(z) * (0.5 - 0.5 * Math.cos(z * 2 + p.ph * ease(z / 6))); }   // a few windows flicker
        stamp(cx, p.k, p.x, p.y, al * inn); continue;
      }
      if (g < 0) g = 0;
      fly(p, g, sy, a1);
      var m = ease((g - 0.3) / 0.4), a = (0.88 + (p.al - 0.88) * ease((g - 0.35) / 0.65)) * inn;
      if (!slow && g > 0.12 && g < 0.9) {       // a short soft trail while it moves fast
        var kk = m < 0.5 ? p.k0 : p.k;
        fly(p, g - 0.007, sy, a2);
        var w = clamp((Math.hypot(a1[0] - a2[0], a1[1] - a2[1]) - 3) / 6, 0, 1);
        if (w > 0) { stamp(cx, kk, a2[0], a2[1], a * 0.4 * w); fly(p, g - 0.014, sy, a2); stamp(cx, kk, a2[0], a2[1], a * 0.18 * w); }
      }
      if (m < 1) stamp(cx, p.k0, a1[0], a1[1], a * (1 - m));
      if (m > 0) stamp(cx, p.k, a1[0], a1[1], a * m);
    }
    ripples(calm ? inn : ease((u - 1.7) / 1.4), calm ? 0 : u);
  }
  function ripples(wa, T) {
    if (wa > 0) for (var i = 0; i < water.length; i++) {
      var c = water[i][0], r = water[i][1];
      stamp(cx, water[i][3], L.x0 + c * L.cw + Math.sin(r * 1.7 + T * 1.3 + c * 0.05) * (1 + r * 0.35) * L.fs / 6, L.base + L.fs * (1.35 + r), water[i][2] * wa * (0.7 + 0.3 * Math.sin(T * 1.6 + c * 0.21 + r)));
    }
  }

  function tick(now) {
    raf = requestAnimationFrame(tick);
    var dt = now - last;
    if (baked && dt < 45) return;               // the finished city only needs a slow shimmer
    last = now;
    if (dt > 100 && !baked) t0 += dt - 16;      // a stall pauses the motion instead of skipping it
    else if (P && !baked && ++frames > 6 && dt > 26 && ++late > 5) slow = true;   // drop the trails on a slow machine
    var t = Math.max(0, (now - t0) / 1000);
    if (!calm && t < GLIDE + 0.2) jump(s0 * (1 - ease(t / GLIDE)));
    draw(t);
    // the lock screen fades in under the city, sooner if a key is pressed
    if (pass.value && !typedAt) typedAt = now;
    shown = Math.max(shown, calm ? ease(t / 0.5) : ease((t - LIFT - 1.7) / 1.1), typedAt ? ease((now - typedAt) / 250) : 0);
    ws.style.opacity = shown;
    if (calm && t > 0.7) { cancelAnimationFrame(raf); raf = 0; }
  }

  // ----- back into the knot -----
  // Every character leaves from where it stands and lands on a point of the
  // knot's surface, which it follows as the knot turns; then the real knot
  // takes over in the same place. from: [x, y, character, brightness, speed x, speed y].
  var home = null;
  var TRIP = 1.45;
  function melt(from, black, wet, t) {
    var K = window.siteSculpture;
    jump(0); hero.style.visibility = ''; pre.style.animation = 'none'; pre.style.opacity = 0;
    K.pause(false);
    var spots = K.cells(1.9), b = pre.getBoundingClientRect(), cw = b.width / spots.cols, ch = b.height / spots.rows, k = Math.min(1, L.w / 1500);
    var A = slices(from), B = slices(spots.list.map(function (c) { return [b.left + c[0] * cw, b.top + c[1] * ch, c[2]]; })), end = 0, ps = [];
    A.forEach(function (fr, i) {
      var to = B[i], was = -1;
      fr.forEach(function (s, j) {
        var n = Math.floor((j + 0.5) / fr.length * to.length), u = s[0] / k, v = s[1] / k;
        var f = Math.sin(u * 0.0052 + 1.1) + 0.7 * Math.sin(v * 0.009 + u * 0.003), g = Math.cos(u * 0.0043 - v * 0.006);
        // the rooftops go first, in a slow wave across the city
        var d = 0.05 + clamp(1 - (L.base - s[1]) / (S.R * L.fs), 0, 1) * 0.34 + 0.2 * (0.5 + 0.5 * Math.sin(u * 0.004 + 0.4)) + Math.random() * 0.16;
        end = Math.max(end, d + TRIP);
        ps.push({ x: s[0], y: s[1], k: CHARS.indexOf(s[2]), al: s[3], vx: s[4] || 0, vy: s[5] || 0, d: d, to: to[n][2], spare: n === was,
          ox: (f * 80 + (Math.random() - 0.5) * 60) * k, oy: (g * 90 + (Math.random() - 0.5) * 60) * k, lx: s[0], ly: s[1] });
        was = n;
      });
    });
    home = { c: cv, cx: cx, ps: ps, end: end, black: black, wet: wet, u: 0, last: performance.now(), raf: 0, small: atlas, big: letters(spots.size), size: spots.size, cols: spots.cols, rows: spots.rows, late: 0, t0: t || 0 };
    cv = null;
    flow(0, 0); home.raf = requestAnimationFrame(homeward);
  }
  function homeward(now) {
    if (!home) return;
    if (window.innerWidth !== L.w || (L.w >= 700 && window.innerHeight !== L.h)) return landHome();
    var dt = now - home.last; home.last = now;
    if (dt > 26 && home.u > 0.1) home.late++;
    home.u += clamp(dt, 0, 50) / 1000;
    if (home.u > home.end + 0.2) return landHome();
    flow(home.u, dt, now);
    home.raf = requestAnimationFrame(homeward);
  }
  var spot = [0, 0, '', true];
  function flow(u, dt, now) {
    var H = home, g = H.cx, K = window.siteSculpture, b = pre.getBoundingClientRect(), cw = b.width / H.cols, ch = b.height / H.rows;
    var swap = ease((u - H.end + 0.4) / 0.6), over = 1 - swap, black = H.black * (1 - ease((u - 0.1) / 1.4)), W = H.c.width, h = H.c.height;
    pre.style.opacity = swap;
    g.clearRect(0, 0, W, h);
    g.globalAlpha = black; g.fillStyle = '#000'; g.fillRect(0, 0, W, h);
    K.view(now || performance.now());
    var taken = new Uint8Array(H.cols * H.rows);      // one character to a place, as on the knot itself
    for (var i = 0; i < H.ps.length; i++) {
      var p = H.ps[i], e = ease((u - p.d) / TRIP), glide = 0.25 * (1 - Math.exp(-4 * u));
      var x = p.x + p.vx * glide, y = p.y + p.vy * glide, k = p.k, k2 = -1, m = 0, a = p.al * over;
      if (e > 0) {
        K.at(p.to, spot);
        var bow = Math.sin(Math.PI * e), snap = ease((e - 0.9) / 0.1); bow *= bow;
        var c = spot[0] + (Math.round(spot[0]) - spot[0]) * snap, r = spot[1] + (Math.round(spot[1]) - spot[1]) * snap;   // onto the knot's own grid
        x += (b.left + c * cw - x) * e + p.ox * bow; y += (b.top + (r + 0.86) * ch - y) * e + p.oy * bow;
        k2 = CHARS.indexOf(spot[2]); m = ease((e - 0.25) / 0.5);
        a = (p.al + (1 - p.al) * e) * over * (p.spare || !spot[3] ? 1 - ease((e - 0.7) / 0.3) : 1);
        if (snap > 0) { var q0 = Math.round(spot[1]) * H.cols + Math.round(spot[0]); if (taken[q0]) a *= 1 - snap; else if (spot[3] && !p.spare) taken[q0] = 1; }
      }
      var z = 1 + (H.size / L.fs - 1) * e, t = e < 0.5 ? H.small : H.big, q = z * L.fs / t.fs;
      if (dt && H.late < 6) {                    // the same short trail as on the way in
        var dx = (x - p.lx) / dt * 10, dy = (y - p.ly) / dt * 10, w = clamp((Math.hypot(dx, dy) - 3) / 6, 0, 1), kk = m < 0.5 ? k : k2;
        if (w > 0) { stamp(g, kk, x - dx, y - dy, a * 0.4 * w, t, q); stamp(g, kk, x - 2 * dx, y - 2 * dy, a * 0.18 * w, t, q); }
      }
      p.lx = x; p.ly = y;
      if (m < 1) stamp(g, k, x, y, a * (1 - m), t, q);
      if (m > 0) stamp(g, k2, x, y, a * m, t, q);
    }
    if (H.seen && u < 0.3) { g.globalAlpha = 1 - ease(u / 0.3); g.drawImage(H.seen, 0, 0, W, h); }
    if (H.wet && u < 0.6) { cx = g; ripples(H.wet * (1 - ease(u / 0.6)), H.t0 + u); }
  }
  function landHome() {
    if (!home) return;
    cancelAnimationFrame(home.raf); home.c.remove(); home = null;
    pre.style.opacity = '';
  }

  function onResize() {
    // a phone's keyboard or address bar only changes the height; leave the scene alone
    if (window.innerWidth === L.w && (L.w < 700 || window.innerHeight === L.h)) return;
    layout(); pool(); settle(); baked = null;
    t0 = Math.min(t0, performance.now() - 5000);
    if (calm) draw(9);
  }
  // Put the homepage back exactly as it was.
  function restore() {
    cancelAnimationFrame(raf); raf = 0;
    window.removeEventListener('resize', onResize);
    ws.classList.remove('at-door'); ws.style.opacity = '';
    pre.style.opacity = ''; hero.style.visibility = '';
    if (window.siteSculpture) window.siteSculpture.pause(false);
    jump(s0);
    P = baked = null;
  }

  function canvas() {
    cv = document.createElement('canvas'); cv.className = 'door'; cv.setAttribute('aria-hidden', 'true'); cx = cv.getContext('2d');
    document.body.appendChild(cv);
  }
  function scene(name) { return scenes[name] || (scenes[name] = S[name]()); }
  function canFly() { return window.siteFlight && !(still && still.matches) && window.innerHeight >= 560; }
  // The password field stays for a moment and fades, instead of vanishing.
  function fadeCard() {
    var form = document.getElementById('wsForm'), b = form.getBoundingClientRect(), c = form.cloneNode(true), w = document.createElement('div');
    if (!b.width) return;
    c.querySelectorAll('[id]').forEach(function (e) { e.removeAttribute('id'); }); c.removeAttribute('id');
    w.className = 'ws door-card'; w.inert = true; w.setAttribute('aria-hidden', 'true');
    w.style.cssText = 'left:' + b.left + 'px;top:' + b.top + 'px;width:' + b.width + 'px;opacity:' + (ws.style.opacity || 1);
    c.style.width = '100%'; w.appendChild(c); document.body.appendChild(w);
    requestAnimationFrame(function () { requestAnimationFrame(function () { w.style.opacity = 0; }); });
    setTimeout(function () { w.remove(); }, 500);
  }

  window.siteDoor = {
    open: function (name) {
      landHome();
      if (cv) { restore(); cv.remove(); cv = null; }
      if (!S[name] || window.innerHeight < 560) return;     // too short to fit a city and the field
      city = name; sky = scene(name);
      calm = !!(still && still.matches);
      canvas(); layout(); pool();
      s0 = window.scrollY; P = baked = null; slow = false; frames = late = typedAt = shown = 0;
      if (calm) settle();
      pre.style.animation = 'none';
      ws.classList.remove('door-in'); ws.classList.add('at-door'); ws.style.opacity = 0;
      window.addEventListener('resize', onResize);
      if (canFly()) window.siteFlight.warm(name, sky, L);
      t0 = last = performance.now(); raf = requestAnimationFrame(tick);
    },
    // Unlocked: fly into the notebook (flight.js) or, where that can't play, let
    // its black page fade in over the city. done runs once the page is in place.
    enter: function (done) {
      if (!cv) return;
      var c = cv, flies = canFly(); cv = null;
      if (flies) fadeCard();
      restore();
      flies = flies && window.siteFlight.start({ name: city, sky: sky, geo: L, done: done });
      if (flies) { c.classList.add('over'); requestAnimationFrame(function () { c.classList.add('out'); }); }   // the same skyline lies under it
      else ws.classList.add('door-in');
      setTimeout(function () { c.remove(); ws.classList.remove('door-in'); }, 420);
    },
    // Back from the notebook: the flight in reverse, then the skyline into the
    // knot at the top of the homepage. False if it can't play.
    leave: function (name, done) {
      if (!S[name] || !canFly()) return false;
      return window.siteFlight.start({ name: name, sky: scene(name), geo: geometry(name), back: true,
        done: function () { jump(0); done(); },
        land: function (seen) {
          city = name; sky = scene(name); canvas(); layout();
          melt(targets().map(function (t) { return [t[0], t[1], sky.ch[t[2]], bright(t[2])]; }), 1, 0);
          // the flight's last picture fades over ours: its letters sit a hair differently
          home.seen = document.createElement('canvas'); home.seen.width = seen.width; home.seen.height = seen.height;
          home.seen.getContext('2d').drawImage(seen, 0, 0); flow(0, 0);
        } });
    },
    // Cut any flight short.
    finish: function () { if (window.siteFlight) window.siteFlight.finish(); landHome(); },
    // Closed from the lock screen: the city, or as much of it as has formed,
    // flows back into the knot.
    close: function () {
      if (!cv) return;
      if (P && !calm) {
        var u = Math.max(0, (performance.now() - t0) / 1000 - LIFT), sy = window.scrollY, from = P.map(function (p) {
          var g = (u - p.d) / FLIGHT;
          if (g >= 1) return [p.x, p.y, CHARS[p.k], p.al];
          g = Math.max(0, g); fly(p, g, sy, a1); fly(p, g - 0.01, sy, a2);
          var v = 1 / (0.01 * FLIGHT);
          return [a1[0], a1[1], CHARS[g < 0.5 ? p.k0 : p.k], 0.88 + (p.al - 0.88) * ease((g - 0.35) / 0.65), (a1[0] - a2[0]) * v, (a1[1] - a2[1]) * v];
        });
        fadeCard(); s0 = 0; restore();
        melt(from, ease(u / 1.5), ease((u - 1.7) / 1.4), u);
        return;
      }
      var c = cv; cv = null;
      restore(); c.classList.add('out');
      setTimeout(function () { c.remove(); }, 380);
    }
  };
})();
