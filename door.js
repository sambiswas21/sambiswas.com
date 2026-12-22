// City doorways. Clicking a city glides the page up to the knot, whose
// characters flow into that city's skyline (skylines.js) behind the lock
// screen. The password field takes typing from the first moment; unlocking or
// closing part-way simply cuts the animation short.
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
    var cell = Math.ceil(fs * L.dpr * 1.5), a = document.createElement('canvas');
    a.width = cell * CHARS.length; a.height = cell;
    var g = a.getContext('2d');
    g.font = '300 ' + fs * L.dpr + 'px "JetBrains Mono", ui-monospace, monospace'; g.fillStyle = FG;
    for (var i = 0; i < CHARS.length; i++) g.fillText(CHARS[i], i * cell + cell * 0.2, cell * 0.75);
    atlas = { c: a, cell: cell, ox: cell * 0.2, oy: cell * 0.75 };
  }
  function stamp(g, k, x, y, a) {
    if (a <= 0.004 || k < 0) return;
    g.globalAlpha = a > 1 ? 1 : a;
    g.drawImage(atlas.c, k * atlas.cell, 0, atlas.cell, atlas.cell, x * L.dpr - atlas.ox, y * L.dpr - atlas.oy, atlas.cell, atlas.cell);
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
    var wa = calm ? inn : ease((u - 1.7) / 1.4), T = calm ? 0 : u;
    if (wa > 0) for (i = 0; i < water.length; i++) {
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
      if (cv) { restore(); cv.remove(); cv = null; }
      if (!S[name] || window.innerHeight < 560) return;     // too short to fit a city and the field
      city = name; sky = scene(name);
      calm = !!(still && still.matches);
      cv = document.createElement('canvas'); cv.className = 'door'; cv.setAttribute('aria-hidden', 'true'); cx = cv.getContext('2d');
      document.body.appendChild(cv);
      layout(); pool();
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
    // Back from the notebook: the flight in reverse. False if it can't play.
    leave: function (name, done) {
      return !!(S[name] && canFly() && window.siteFlight.start({ name: name, sky: scene(name), geo: geometry(name), back: true, done: done }));
    },
    // Cut any flight short.
    finish: function () { if (window.siteFlight) window.siteFlight.finish(); },
    // Closed: back to where the page was, the city fading away over it.
    close: function () {
      if (!cv) return;
      var c = cv; cv = null;
      restore(); c.classList.add('out');
      setTimeout(function () { c.remove(); }, 380);
    }
  };
})();
