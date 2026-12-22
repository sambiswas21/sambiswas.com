// A trefoil-knot tube rendered as shaded text characters, turning slowly.
// Pure math, no libraries: sample the surface, project it, keep the nearest
// point per character cell, and pick a character by how much light it gets.
(function () {
  var pre = document.getElementById('sculpture');
  if (!pre) return;

  var COLS = 150, ROWS = 56;
  var RAMP = " .,-~:;=!*#%@";
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');

  // Surface points and normals of the knot tube. Built once; rebuilt each
  // frame only while the knot is unravelling (see "sam" below), where m
  // blends the trefoil into a straight rod (0 = knot, 1 = straight).
  var U = 1500, V = 56, R = 0.45;
  var pts = new Float32Array(U * V * 6);
  function curve(u, m) {
    var r = 2 + Math.cos(3 * u);
    var kx = r * Math.cos(2 * u), ky = r * Math.sin(2 * u), kz = 1.1 * Math.sin(3 * u);
    if (!m) return [kx, ky, kz];
    var lx = (u / Math.PI - 1) * 4.4;     // the same tube laid out flat, left to right
    return [kx + (lx - kx) * m, ky * (1 - m), kz * (1 - m)];
  }
  function build(m) {
    var k = 0, rad = R * (1 - 0.35 * m);
    for (var i = 0; i < U; i++) {
      var u = i / U * Math.PI * 2;
      var c = curve(u, m), n = curve(u + 0.001, m);
      var t = [n[0] - c[0], n[1] - c[1], n[2] - c[2]];
      var tl = Math.hypot(t[0], t[1], t[2]) || 1; t = [t[0] / tl, t[1] / tl, t[2] / tl];
      // Frame: N points away from the knot's centre axis (towards +z once straight), B completes it.
      var a = [c[0] * (1 - m), c[1] * (1 - m), 3 * m];
      var d = a[0] * t[0] + a[1] * t[1] + a[2] * t[2];
      var N = [a[0] - d * t[0], a[1] - d * t[1], a[2] - d * t[2]];
      var nl = Math.hypot(N[0], N[1], N[2]) || 1; N = [N[0] / nl, N[1] / nl, N[2] / nl];
      var B = [t[1] * N[2] - t[2] * N[1], t[2] * N[0] - t[0] * N[2], t[0] * N[1] - t[1] * N[0]];
      for (var j = 0; j < V; j++) {
        var v = j / V * Math.PI * 2, cv = Math.cos(v), sv = Math.sin(v);
        var nx = cv * N[0] + sv * B[0], ny = cv * N[1] + sv * B[1], nz = cv * N[2] + sv * B[2];
        pts[k++] = c[0] + rad * nx; pts[k++] = c[1] + rad * ny; pts[k++] = c[2] + rad * nz;
        pts[k++] = nx; pts[k++] = ny; pts[k++] = nz;
      }
    }
  }
  build(0);

  var L = [-0.45, 0.65, -0.62], ll = Math.hypot(L[0], L[1], L[2]);
  L = [L[0] / ll, L[1] / ll, L[2] / ll];
  var zbuf = new Float32Array(COLS * ROWS), out = new Array(COLS * ROWS);
  var who = new Int32Array(COLS * ROWS);     // which surface point each character shows (used by door.js)
  var occ = new Uint8Array(COLS * ROWS); // 1 where a character is drawn (used by ball.js)

  function frame(A, Bang) {
    var cA = Math.cos(A), sA = Math.sin(A), cB = Math.cos(Bang), sB = Math.sin(Bang);
    zbuf.fill(0); out.fill(' ');
    var K2 = 9, K1 = COLS * K2 * 0.105;
    for (var k = 0; k < pts.length; k += 6) {
      var x = pts[k], y = pts[k + 1], z = pts[k + 2];
      var nx = pts[k + 3], ny = pts[k + 4], nz = pts[k + 5];
      // Rotate about X by A, then about Y by Bang.
      var y1 = y * cA - z * sA, z1 = y * sA + z * cA;
      var x2 = x * cB + z1 * sB, z2 = -x * sB + z1 * cB;
      var ny1 = ny * cA - nz * sA, nz1 = ny * sA + nz * cA;
      var nx2 = nx * cB + nz1 * sB, nz2 = -nx * sB + nz1 * cB;
      var ooz = 1 / (z2 + K2);
      var px = Math.round(COLS / 2 + K1 * ooz * x2);
      var py = Math.round(ROWS / 2 - K1 * ooz * y1 * 0.5);
      if (wEnv > 0) {
        // Travelling wave (ripple.js): columns near the moving front bob up and down.
        var dcol = px - (-24 + wP * (COLS + 48));
        py += Math.round(wEnv * 4 * Math.exp(-(dcol * dcol) / 324) * Math.sin(dcol / 3.5));
      }
      if (px < 0 || px >= COLS || py < 0 || py >= ROWS) continue;
      var idx = py * COLS + px;
      if (ooz <= zbuf[idx]) continue;
      zbuf[idx] = ooz; who[idx] = k;
      var lum = nx2 * L[0] + ny1 * L[1] + nz2 * L[2];
      var s = 1 + Math.floor((0.08 + 0.92 * Math.max(0, lum)) * (RAMP.length - 2));
      out[idx] = RAMP[s];
    }
    for (var q = 0; q < occ.length; q++) occ[q] = out[q] === ' ' ? 0 : 1;
    var lines = [];
    for (var r = 0; r < ROWS; r++) lines.push(out.slice(r * COLS, r * COLS + COLS).join(''));
    pre.textContent = lines.join('\n');
  }

  // Size the characters so the sculpture spans about 70% of the screen width.
  function fit() {
    var narrow = window.innerWidth < 700;
    var w = window.innerWidth * (narrow ? 0.94 : 0.7), h = window.innerHeight * 0.62;
    var size = Math.min(w / (COLS * 0.6), h / ROWS);
    pre.style.fontSize = Math.max(4, size).toFixed(2) + 'px';
  }
  fit();
  window.addEventListener('resize', fit);

  // Collision helper for ball.js: is the screen point (x, y) on the sculpture,
  // and which way does its surface face there? The normal is estimated from
  // which nearby character cells are filled, so it follows the rotation.
  window.siteSculpture = {
    probe: function (x, y) {
      var r = pre.getBoundingClientRect();
      if (x < r.left || x >= r.right || y < r.top || y >= r.bottom) return null;
      var cw = r.width / COLS, chh = r.height / ROWS;
      var c = Math.floor((x - r.left) / cw), w = Math.floor((y - r.top) / chh);
      if (!occ[w * COLS + c]) return null;
      var sx = 0, sy = 0;
      for (var dy = -3; dy <= 3; dy++) for (var dx = -3; dx <= 3; dx++) {
        var cc = c + dx, rr = w + dy;
        if (cc < 0 || cc >= COLS || rr < 0 || rr >= ROWS || !occ[rr * COLS + cc]) continue;
        sx += dx * cw; sy += dy * chh;
      }
      var nx = -sx, ny = -sy, l = Math.hypot(nx, ny);
      if (l < 1e-3) { nx = x - (r.left + r.width / 2); ny = y - (r.top + r.height / 2); l = Math.hypot(nx, ny) || 1; }
      return { nx: nx / l, ny: ny / l, spin: spinSpeed };
    },
    // For door.js, whose characters land on the knot while it turns: the
    // characters that will show in a given number of seconds, as [column, row, surface point] ...
    cells: function (ahead) {
      var a = [], n = ahead * 30;
      frame(A + 0.0066 * n, Bang + 0.0121 * n);
      for (var i = 0; i < occ.length; i++) if (occ[i]) a.push([i % COLS, Math.floor(i / COLS), who[i]]);
      frame(A, Bang);
      return { cols: COLS, rows: ROWS, size: parseFloat(pre.style.fontSize), list: a };
    },
    // ... then, once a frame, view(now), and at(point, o) for each: o becomes
    // its column and row (not rounded), its character, and whether it is in front.
    view: function (now) {
      var f = raf ? Math.max(0, Math.min(1, (now - last) / 33.4)) : 0, a = A + 0.0066 * f, b = Bang + 0.0121 * f;
      eye = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)];
    },
    at: function (k, o) {
      var y1 = pts[k + 1] * eye[0] - pts[k + 2] * eye[1], z1 = pts[k + 1] * eye[1] + pts[k + 2] * eye[0];
      var ny = pts[k + 4] * eye[0] - pts[k + 5] * eye[1], n1 = pts[k + 4] * eye[1] + pts[k + 5] * eye[0];
      var ooz = 1 / (-pts[k] * eye[3] + z1 * eye[2] + 9), K = COLS * 9 * 0.105 * ooz;
      o[0] = COLS / 2 + K * (pts[k] * eye[2] + z1 * eye[3]); o[1] = ROWS / 2 - K * y1 * 0.5;
      var lum = (pts[k + 3] * eye[2] + n1 * eye[3]) * L[0] + ny * L[1] + (-pts[k + 3] * eye[3] + n1 * eye[2]) * L[2];
      o[2] = RAMP[1 + Math.floor((0.08 + 0.92 * Math.max(0, lum)) * (RAMP.length - 2))];
      var q = Math.round(o[1]) * COLS + Math.round(o[0]); o[3] = q >= 0 && q < zbuf.length && ooz > zbuf[q] * 0.97;
    },
    pause: function (on) { if (on) { cancelAnimationFrame(raf); raf = 0; } else if (!raf) start(); },
    wave: function (p, env) {
      wP = p; wEnv = env;
      if (still && still.matches) frame(A, Bang);
    }
  };

  var A = 0.9, Bang = 0.2, last = 0, raf = 0, eye = null, spinSpeed = 0.0121, wP = 0, wEnv = 0;
  function tick(t) {
    raf = requestAnimationFrame(tick);
    if (t - last < 33) return; // ~30 fps is plenty for text
    last = t;
    A += 0.0066; Bang += 0.0121;
    if (unravel) {
      var k = (t - unravel.t0) / 1000, m;
      if (k < 1.6) m = ease(k / 1.6); else if (k < 3) m = 1; else if (k < 4.8) m = 1 - ease((k - 3) / 1.8); else { unravel = null; m = 0; }
      build(m);
      // turn to face the viewer while straight, so the rod lies flat across the page
      var tA = unravel ? unravel.A : A, tB = unravel ? unravel.B : Bang;
      frame(A + (tA - A) * m, Bang + (tB - Bang) * m);
      return;
    }
    frame(A, Bang);
  }
  // Type "sam" anywhere on the page (not in a text field) and the knot
  // unties itself into a straight line, holds, then ties itself back up.
  var unravel = null, typed = '';
  function ease(x) { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }
  function nearest(a, to) { return to + Math.round((a - to) / (2 * Math.PI)) * 2 * Math.PI; }
  document.addEventListener('keydown', function (e) {
    var el = e.target, tag = el && el.tagName;
    if (e.metaKey || e.ctrlKey || e.altKey || tag === 'INPUT' || tag === 'TEXTAREA' || (el && el.isContentEditable)) return;
    var ws = document.getElementById('ws'); if (ws && !ws.hidden) return;
    if (e.key.length !== 1) return;
    typed = (typed + e.key.toLowerCase()).slice(-3);
    if (typed === 'sam' && !unravel) {
      typed = '';
      // the flat-on view nearest to where the knot is now, so it doesn't whip round
      unravel = { t0: performance.now(), A: nearest(A, 0), B: nearest(Bang, 0) };
      if (still && still.matches) { build(1); frame(unravel.A, unravel.B); var u0 = unravel; setTimeout(function () { if (unravel === u0) { unravel = null; build(0); frame(A, Bang); } }, 3000); }
    }
  });
  function start() { cancelAnimationFrame(raf); if (still && still.matches) frame(A, Bang); else raf = requestAnimationFrame(tick); }
  if (still && still.addEventListener) still.addEventListener('change', start);
  start();
})();
