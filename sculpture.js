// A trefoil-knot tube rendered as shaded text characters, turning slowly.
// Pure math, no libraries: sample the surface, project it, keep the nearest
// point per character cell, and pick a character by how much light it gets.
(function () {
  var pre = document.getElementById('sculpture');
  if (!pre) return;

  var COLS = 150, ROWS = 56;
  var RAMP = " .,-~:;=!*#%@";
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');

  // Precompute surface points and normals of the knot tube once.
  var pts = [];
  var U = 1500, V = 56, R = 0.45;
  function curve(u) {
    var r = 2 + Math.cos(3 * u);
    return [r * Math.cos(2 * u), r * Math.sin(2 * u), 1.1 * Math.sin(3 * u)];
  }
  for (var i = 0; i < U; i++) {
    var u = i / U * Math.PI * 2;
    var c = curve(u), n = curve(u + 0.001);
    var t = [n[0] - c[0], n[1] - c[1], n[2] - c[2]];
    var tl = Math.hypot(t[0], t[1], t[2]); t = [t[0] / tl, t[1] / tl, t[2] / tl];
    // Frame: N points away from the knot's centre axis, B completes it.
    var a = [c[0], c[1], 0];
    var d = a[0] * t[0] + a[1] * t[1] + a[2] * t[2];
    var N = [a[0] - d * t[0], a[1] - d * t[1], a[2] - d * t[2]];
    var nl = Math.hypot(N[0], N[1], N[2]) || 1; N = [N[0] / nl, N[1] / nl, N[2] / nl];
    var B = [t[1] * N[2] - t[2] * N[1], t[2] * N[0] - t[0] * N[2], t[0] * N[1] - t[1] * N[0]];
    for (var j = 0; j < V; j++) {
      var v = j / V * Math.PI * 2, cv = Math.cos(v), sv = Math.sin(v);
      var nx = cv * N[0] + sv * B[0], ny = cv * N[1] + sv * B[1], nz = cv * N[2] + sv * B[2];
      pts.push(c[0] + R * nx, c[1] + R * ny, c[2] + R * nz, nx, ny, nz);
    }
  }

  var L = [-0.45, 0.65, -0.62], ll = Math.hypot(L[0], L[1], L[2]);
  L = [L[0] / ll, L[1] / ll, L[2] / ll];
  var zbuf = new Float32Array(COLS * ROWS), out = new Array(COLS * ROWS);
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
      zbuf[idx] = ooz;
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
    wave: function (p, env) {
      wP = p; wEnv = env;
      if (still && still.matches) frame(A, Bang);
    }
  };

  var A = 0.9, Bang = 0.2, last = 0, raf = 0, spinSpeed = 0.0121, wP = 0, wEnv = 0;
  function tick(t) {
    raf = requestAnimationFrame(tick);
    if (t - last < 33) return; // ~30 fps is plenty for text
    last = t;
    A += 0.0066; Bang += 0.0121;
    frame(A, Bang);
  }
  function start() { cancelAnimationFrame(raf); if (still && still.matches) frame(A, Bang); else raf = requestAnimationFrame(tick); }
  if (still && still.addEventListener) still.addEventListener('change', start);
  start();
})();
