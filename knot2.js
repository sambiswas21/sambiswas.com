// The small knot at the bottom of the page: a mood ring for the workspace.
// Visitors see a calm, ordinary knot. On a device where Sam has opened a
// notebook, it reads one saved number (how loaded the three notebooks are,
// counts only, never the lines) and changes shape: loose and faint when
// there is little open, pulled tight and dense when there is a lot. Each line
// carried over three or more times hangs off it as a loose thread.
(function () {
  var pre = document.getElementById('knot2');
  if (!pre) return;
  var COLS = 110, ROWS = 50, U = 900, V = 40;
  var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)');
  var RAMPS = ['  ..,,-~::', ' .,-~:;=!*#%@', ' .:-=+*#%@@'];
  // shape at light (0), normal (0.5) and heavy (1)
  var SHAPES = [{ R: 0.3, k: 0.85, s: 1.04, h: 1.15, op: 0.5, sp: 0.5 }, { R: 0.45, k: 1, s: 1, h: 1.1, op: 0.8, sp: 1 }, { R: 0.56, k: 1.3, s: 0.82, h: 0.75, op: 0.95, sp: 1.5 }];
  var pts = null, ramp = RAMPS[1], speed = 1, threads = [];

  function load() {
    var open = 0, stale = 0, any = false;
    ['mumbai', 'la', 'ny'].forEach(function (c) {
      try { var o = JSON.parse(localStorage.getItem('ws-load:' + c)); if (o) { any = true; open += o.open || 0; stale += o.stale || 0; } } catch (e) {}
    });
    if (!any) return { L: 0.5, fray: 0 };   // visitors, or a device that never unlocked
    return { L: Math.max(0, Math.min(1, open / 16)), fray: Math.min(12, stale) };
  }
  function mix(a, b, f) { var o = {}; for (var k in a) o[k] = a[k] + (b[k] - a[k]) * f; return o; }
  function build() {
    var st = load(), L = st.L, p = L < 0.5 ? mix(SHAPES[0], SHAPES[1], L * 2) : mix(SHAPES[1], SHAPES[2], (L - 0.5) * 2);
    ramp = RAMPS[L < 0.25 ? 0 : L < 0.75 ? 1 : 2]; speed = p.sp; pre.style.opacity = p.op.toFixed(2);
    pts = [];
    function curve(u) { var r = 2 + p.k * Math.cos(3 * u); return [r * Math.cos(2 * u) * p.s, r * Math.sin(2 * u) * p.s, p.h * Math.sin(3 * u)]; }
    for (var i = 0; i < U; i++) {
      var u = i / U * Math.PI * 2, c = curve(u), n = curve(u + 0.001);
      var t = [n[0] - c[0], n[1] - c[1], n[2] - c[2]], tl = Math.hypot(t[0], t[1], t[2]); t = [t[0] / tl, t[1] / tl, t[2] / tl];
      var d = c[0] * t[0] + c[1] * t[1], N = [c[0] - d * t[0], c[1] - d * t[1], -d * t[2]], nl = Math.hypot(N[0], N[1], N[2]) || 1;
      N = [N[0] / nl, N[1] / nl, N[2] / nl];
      var B = [t[1] * N[2] - t[2] * N[1], t[2] * N[0] - t[0] * N[2], t[0] * N[1] - t[1] * N[0]];
      for (var j = 0; j < V; j++) {
        var v = j / V * Math.PI * 2, cv = Math.cos(v), sv = Math.sin(v);
        var nx = cv * N[0] + sv * B[0], ny = cv * N[1] + sv * B[1], nz = cv * N[2] + sv * B[2];
        pts.push(c[0] + p.R * nx, c[1] + p.R * ny, c[2] + p.R * nz, nx, ny, nz);
      }
    }
    // loose threads: fixed columns and lengths, so they stay put as it turns
    threads = []; var seed = 11;
    function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
    for (var f = 0; f < st.fray; f++) threads.push({ col: Math.floor(20 + rnd() * 70), len: 6 + Math.floor(rnd() * 9), ph: rnd() * 6.28 });
  }

  var L0 = [-0.45, 0.65, -0.62], ll = Math.hypot(L0[0], L0[1], L0[2]); L0 = [L0[0] / ll, L0[1] / ll, L0[2] / ll];
  var zb = new Float32Array(COLS * ROWS), out = new Array(COLS * ROWS);
  function frame(A, Bg, time) {
    var cA = Math.cos(A), sA = Math.sin(A), cB = Math.cos(Bg), sB = Math.sin(Bg), K2 = 9, K1 = COLS * K2 * 0.105, cy = ROWS * 0.42;
    zb.fill(0); out.fill(' ');
    for (var k = 0; k < pts.length; k += 6) {
      var x = pts[k], y = pts[k + 1], z = pts[k + 2], nx = pts[k + 3], ny = pts[k + 4], nz = pts[k + 5];
      var y1 = y * cA - z * sA, z1 = y * sA + z * cA, x2 = x * cB + z1 * sB, z2 = -x * sB + z1 * cB;
      var ny1 = ny * cA - nz * sA, nz1 = ny * sA + nz * cA, nx2 = nx * cB + nz1 * sB, nz2 = -nx * sB + nz1 * cB;
      var ooz = 1 / (z2 + K2), px = Math.round(COLS / 2 + K1 * ooz * x2), py = Math.round(cy - K1 * ooz * y1 * 0.5);
      if (px < 0 || px >= COLS || py < 0 || py >= ROWS) continue;
      var idx = py * COLS + px; if (ooz <= zb[idx]) continue; zb[idx] = ooz;
      var lum = nx2 * L0[0] + ny1 * L0[1] + nz2 * L0[2];
      out[idx] = ramp[1 + Math.floor((0.08 + 0.92 * Math.max(0, lum)) * (ramp.length - 2))];
    }
    threads.forEach(function (th) {
      var low = -1;
      for (var r = ROWS - 1; r >= 0; r--) if (out[r * COLS + th.col] !== ' ') { low = r; break; }
      if (low < 0) return;
      for (var s = 1; s <= th.len; s++) {
        var row = low + s; if (row >= ROWS) break;
        var col = th.col + Math.round(Math.sin(time / 900 + th.ph + s * 0.25) * s / 5);
        if (col < 0 || col >= COLS) continue;
        out[row * COLS + col] = s < 3 ? ':' : s > th.len - 2 ? '.' : (s % 3 ? '\'' : '.');
      }
    });
    var lines = []; for (var q = 0; q < ROWS; q++) lines.push(out.slice(q * COLS, q * COLS + COLS).join(''));
    pre.textContent = lines.join('\n');
  }

  var A = 0.9, Bg = 0.2, last = 0, raf = 0, seen = false;
  function tick(t) {
    raf = requestAnimationFrame(tick);
    if (t - last < 40) return; last = t;
    A += 0.0066 * speed; Bg += 0.0121 * speed;
    frame(A, Bg, t);
  }
  function run() {
    cancelAnimationFrame(raf); raf = 0;
    if (!seen || (still && still.matches)) { frame(A, Bg, 0); return; }
    raf = requestAnimationFrame(tick);
  }
  build(); frame(A, Bg, 0);
  if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { seen = es[0].isIntersecting; run(); }).observe(pre);
  else { seen = true; run(); }
  // a notebook just changed (this tab or another): reshape
  function again() { build(); if (!raf) frame(A, Bg, 0); }
  window.addEventListener('ws-load', again);
  window.addEventListener('storage', function (e) { if (e.key && e.key.indexOf('ws-load:') === 0) again(); });
})();
