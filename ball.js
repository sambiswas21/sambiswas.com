// Tap anywhere: a small American football, drawn in the same shaded text
// characters as the sculpture, drops from a random spot at the top,
// bounces off the rotating sculpture wherever its surface happens to face,
// and falls away. Every drop differs: start point, sideways drift, bounciness
// and the sculpture's rotation at the moment of impact all vary.
(function () {
  var cv = document.createElement('canvas');
  cv.className = 'balls';
  cv.setAttribute('aria-hidden', 'true');
  document.body.appendChild(cv);
  var g = cv.getContext('2d');
  var balls = [], raf = 0, prev = 0, dpr = 1, W = 0, H = 0;
  var MAX = 10;

  function size() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  size();
  window.addEventListener('resize', size);

  function rand(a, b) { return a + Math.random() * (b - a); }

  function spawn() {
    if (balls.length >= MAX) return; // cap reached: ignore the tap, never remove a ball early
    var pre = document.getElementById('sculpture');
    var r = pre ? pre.getBoundingClientRect() : null;
    var x;
    // Mostly aim somewhere above the sculpture so it usually gets hit.
    if (r && r.bottom > 0 && r.top < H && Math.random() < 0.85) x = rand(r.left + r.width * 0.12, r.right - r.width * 0.12);
    else x = rand(W * 0.1, W * 0.9);
    var len = Math.max(42, Math.min(80, W / 18));   // half-length of the ball
    var rad = len * 0.62;                            // collision radius
    balls.push({ x: x, y: -len - rand(0, 40), vx: rand(-60, 60), vy: rand(0, 120), r: rad, A: len, B: len * 0.58,
                 a: rand(0, 6.28), w: rand(-4, 4), e: rand(0.55, 0.8), cool: 0 });
    if (!raf) { prev = performance.now(); raf = requestAnimationFrame(step); }
  }

  function collide(b) {
    var S = window.siteSculpture;
    if (!S || b.cool > 0) return;
    // Probe a ring of points on the ball's edge.
    for (var k = 0; k < 10; k++) {
      var t = k / 10 * Math.PI * 2;
      var px = b.x + Math.cos(t) * b.r, py = b.y + Math.sin(t) * b.r;
      var hit = S.probe(px, py);
      if (!hit) continue;
      var nx = hit.nx, ny = hit.ny;
      var vn = b.vx * nx + b.vy * ny;
      if (vn >= 0) continue; // already moving away
      b.vx -= (1 + b.e) * vn * nx;
      b.vy -= (1 + b.e) * vn * ny;
      // The surface is turning, so it flicks the ball along its tangent too.
      var flick = rand(80, 220) * (Math.random() < 0.5 ? -1 : 1) * (0.5 + hit.spin * 40);
      b.vx += -ny * flick; b.vy += nx * flick;
      b.x += nx * 3; b.y += ny * 3;
      b.w = rand(-9, 9) + flick / 40;              // a hit sets it tumbling
      b.cool = 0.08;
      return;
    }
  }

  var RAMP = " .,-~:;=!*#%@";
  var fs = 10, cw = 6, fsTick = 0, fontStr = '';
  function fontSize() {
    var pre = document.getElementById('sculpture');
    var f = pre ? parseFloat(getComputedStyle(pre).fontSize) : 10;
    fs = Math.max(5, (f || 10) * 0.85); cw = fs * 0.6;
    fontStr = '300 ' + fs + 'px "JetBrains Mono", ui-monospace, monospace';
    g.font = fontStr;
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ecebe8';
  }

  // Shade a prolate "football" (long axis A, short axis B) cell by cell in
  // text characters, rotated by b.a, with a lace stripe across the top.
  function drawBall(b) {
    var ca = Math.cos(b.a), sa = Math.sin(b.a), A = b.A, B = b.B;
    var lx = -0.5, ly = -0.65, lz = 0.58;
    for (var py = -A; py <= A; py += fs) {
      for (var px = -A; px <= A; px += cw) {
        // Into the ball's own frame.
        var u = px * ca + py * sa, v = -px * sa + py * ca;
        var q = (u * u) / (A * A) + (v * v) / (B * B);
        if (q >= 1) continue;
        // Pointed tips: narrow the width toward the ends.
        var taper = 1 - Math.pow(Math.abs(u) / A, 2.2) * 0.35;
        if ((v * v) / (B * B * taper * taper) + (u * u) / (A * A) >= 1) continue;
        var z = Math.sqrt(1 - q);
        var nu = u / (A * A), nv = v / (B * B), nz = z / B;
        var nl = Math.hypot(nu, nv, nz);
        // Back to screen space for the light.
        var nx = (nu * ca - nv * sa) / nl, ny = (nu * sa + nv * ca) / nl;
        var lum = Math.max(0, nx * lx + ny * ly + (nz / nl) * lz);
        var ch = RAMP[1 + Math.floor((0.1 + 0.9 * lum) * (RAMP.length - 2))];
        // Laces: a seam along the long axis with cross stitches.
        var au = Math.abs(u), av = Math.abs(v);
        if (au < A * 0.42 && av < B * 0.11) ch = '=';
        else if (au < A * 0.42 && av < B * 0.32 && (Math.abs(((u / (A * 0.14)) % 1 + 1) % 1 - 0.5) > 0.38)) ch = '|';
        // White stripes near each tip.
        else if (au > A * 0.62 && au < A * 0.7) ch = ':';
        g.fillText(ch, b.x + px, b.y + py);
      }
    }
  }

  // Footballs knock into each other instead of passing through.
  function collidePairs() {
    for (var i = 0; i < balls.length; i++) {
      for (var j = i + 1; j < balls.length; j++) {
        var a = balls[i], b = balls[j];
        var dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), min = a.r + b.r;
        if (d >= min || d < 1e-3) continue;
        var nx = dx / d, ny = dy / d, push = (min - d) / 2;
        a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push;
        var rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (rv > 0) continue;
        var jimp = -(1 + 0.7) * rv / 2;
        a.vx -= jimp * nx; a.vy -= jimp * ny; b.vx += jimp * nx; b.vy += jimp * ny;
        a.w += rand(-3, 3); b.w += rand(-3, 3);
      }
    }
  }

  function step(now) {
    var dt = Math.min(0.033, (now - prev) / 1000); prev = now;
    g.clearRect(0, 0, W, H);
    if (!(fsTick++ % 30)) fontSize(); else { g.font = fontStr; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ecebe8'; }
    for (var i = balls.length - 1; i >= 0; i--) {
      var b = balls[i];
      // Two half-steps keep fast balls from tunnelling through thin parts.
      for (var s = 0; s < 2; s++) {
        var h = dt / 2;
        b.vy += 1450 * h;
        b.x += b.vx * h; b.y += b.vy * h;
        b.cool -= h;
        collide(b);
      }
      b.a += b.w * dt;
    }
    collidePairs();
    for (var i = balls.length - 1; i >= 0; i--) {
      var b = balls[i];
      // Side edges act as soft walls so balls always fall out the bottom.
      if (b.x < b.r) { b.x = b.r; b.vx = Math.abs(b.vx) * 0.6; }
      if (b.x > W - b.r) { b.x = W - b.r; b.vx = -Math.abs(b.vx) * 0.6; }
      if (b.y - b.A > H + 20) { balls.splice(i, 1); continue; }
      drawBall(b);
    }
    if (balls.length) raf = requestAnimationFrame(step);
    else { raf = 0; g.clearRect(0, 0, W, H); }
  }

  // ripple.js: balls near the passing wave front get lifted and pushed along.
  window.siteBalls = {
    wave: function (front, env) {
      for (var i = 0; i < balls.length; i++) {
        var d = balls[i].x - front;
        if (Math.abs(d) < 90) { balls[i].vy -= 55 * env; balls[i].vx += 12 * env; balls[i].w += 0.3 * env; }
      }
    }
  };

  document.addEventListener('pointerdown', function (e) {
    if (!e.target.closest) return;
    if (e.target.closest('a, button')) return;   // links keep working normally
    if (!e.target.closest('.hero')) return;      // only the top screen drops footballs
    spawn();
  });
})();
