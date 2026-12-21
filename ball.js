// Tap anywhere: a small football drops from a random spot at the top,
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
    var pre = document.getElementById('sculpture');
    var r = pre ? pre.getBoundingClientRect() : null;
    var x;
    // Mostly aim somewhere above the sculpture so it usually gets hit.
    if (r && r.bottom > 0 && r.top < H && Math.random() < 0.85) x = rand(r.left + r.width * 0.12, r.right - r.width * 0.12);
    else x = rand(W * 0.1, W * 0.9);
    var rad = Math.max(9, Math.min(16, W / 70));
    balls.push({ x: x, y: -rad - rand(0, 40), vx: rand(-60, 60), vy: rand(0, 120), r: rad, a: rand(0, 6.28), e: rand(0.55, 0.8), cool: 0 });
    if (balls.length > MAX) balls.shift();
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
      b.cool = 0.08;
      return;
    }
  }

  function drawBall(b) {
    g.save();
    g.translate(b.x, b.y); g.rotate(b.a);
    var r = b.r;
    g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2);
    g.fillStyle = '#f5f5f4'; g.fill();
    g.lineWidth = Math.max(1, r * 0.08); g.strokeStyle = '#111'; g.stroke();
    // Centre pentagon plus five spokes to partial panels at the rim.
    g.beginPath();
    for (var i = 0; i < 5; i++) {
      var t = -Math.PI / 2 + i * Math.PI * 2 / 5;
      var x = Math.cos(t) * r * 0.36, y = Math.sin(t) * r * 0.36;
      if (i) g.lineTo(x, y); else g.moveTo(x, y);
    }
    g.closePath(); g.fillStyle = '#111'; g.fill();
    for (var j = 0; j < 5; j++) {
      var u = -Math.PI / 2 + j * Math.PI * 2 / 5;
      g.beginPath();
      g.moveTo(Math.cos(u) * r * 0.36, Math.sin(u) * r * 0.36);
      g.lineTo(Math.cos(u) * r * 0.72, Math.sin(u) * r * 0.72);
      g.stroke();
      g.beginPath();
      g.arc(Math.cos(u) * r * 1.02, Math.sin(u) * r * 1.02, r * 0.3, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
  }

  function step(now) {
    var dt = Math.min(0.033, (now - prev) / 1000); prev = now;
    g.clearRect(0, 0, W, H);
    for (var i = balls.length - 1; i >= 0; i--) {
      var b = balls[i];
      // Two half-steps keep fast balls from tunnelling through thin parts.
      for (var s = 0; s < 2; s++) {
        var h = dt / 2;
        b.vy += 1700 * h;
        b.x += b.vx * h; b.y += b.vy * h;
        b.cool -= h;
        collide(b);
      }
      b.a += b.vx * dt / b.r;
      if (b.y - b.r > H + 20 || b.x < -100 || b.x > W + 100) { balls.splice(i, 1); continue; }
      drawBall(b);
    }
    if (balls.length) raf = requestAnimationFrame(step);
    else { raf = 0; g.clearRect(0, 0, W, H); }
  }

  document.addEventListener('pointerdown', function (e) {
    if (e.target.closest && e.target.closest('a, button')) return; // links keep working normally
    spawn();
  });
})();
