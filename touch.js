// "touch" in the footer is a small door: a password (checked against a
// derived value, never stored in the code) opens a blank page with Pip, a
// little big-eared creature drawn in the same characters as the knot.
// Note: the code is public, so this is a keepsake, not a vault.
(function () {
  var btn = document.getElementById('touchBtn'), box = document.getElementById('tg');
  if (!btn || !box) return;
  var CHECK = '7b53158a65539b8d2fd8064ac759639b65be6ac2f6dfea01d39c02c988292792';
  var SALT = 'sambiswas.com/touch/v1';
  var lockEl = document.getElementById('tgLock'), form = document.getElementById('tgForm'), pass = document.getElementById('tgPass'),
      page = document.getElementById('tgPage'), art = document.getElementById('tgArt'), busy = false, raf = 0;
  var enc = new TextEncoder();
  function hex(b) { return Array.prototype.map.call(new Uint8Array(b), function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); }
  async function ok(pw) {
    var base = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']);
    var bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode(SALT), iterations: 200000, hash: 'SHA-256' }, base, 256);
    return hex(bits) === CHECK;
  }
  function open() { box.hidden = false; lockEl.hidden = false; page.hidden = true; pass.value = ''; document.body.style.overflow = 'hidden'; pass.focus(); }
  function close() { cancelAnimationFrame(raf); raf = 0; ev = null; box.hidden = true; page.hidden = true; art.textContent = ''; document.body.style.overflow = ''; btn.focus(); }
  btn.addEventListener('click', open);
  box.addEventListener('pointerdown', function (e) { if (e.target === box || e.target === lockEl) close(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !box.hidden) close(); });
  Array.prototype.forEach.call(box.querySelectorAll('[data-tclose]'), function (b) { b.addEventListener('click', close); });
  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    if (busy || !pass.value || !window.crypto || !crypto.subtle) return;
    busy = true; var good = await ok(pass.value); busy = false; pass.value = '';
    if (!good) { pass.focus(); return; }
    lockEl.hidden = true; page.hidden = false; start();
  });

  // ----- Pip: a signed-distance creature, ray-marched into characters -----
  // Click Pip and a second Pip drops in from the top, lands with a bounce,
  // and the two shuffle together and hug. Click again and the visitor
  // floats back up.
  var COLS = 104, ROWS = 58, RAMP = " .,-~:;=!*#%@";
  var L = [-0.45, 0.65, 0.62], ll = Math.hypot(L[0], L[1], L[2]); L = [L[0] / ll, L[1] / ll, L[2] / ll];
  function ell(x, y, z, a, b, c) { var k0 = Math.hypot(x / a, y / b, z / c), k1 = Math.hypot(x / (a * a), y / (b * b), z / (c * c)); return k0 * (k0 - 1) / (k1 || 1e-6); }
  function smin(a, b, k) { var h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }
  function mixv(a, b, t) { return a + (b - a) * t; }
  function ease(t) { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }
  function ear(x, y, z, side, wig) {
    var ang = side * (0.5 + wig), c = Math.cos(ang), s = Math.sin(ang);
    var px = x - side * 0.62, py = y - 1.2;
    var rx = c * px + s * py, ry = -s * px + c * py;
    return ell(rx, ry - 0.3, z, 0.26, 0.55, 0.14);
  }
  // one Pip in its own frame. s = which side its partner is on (+1 right),
  // h = how far into the hug (0 standing, 1 arms around the other)
  function pip(x, y, z, s, h, wig) {
    var d = ell(x, y - 0.3, z, 1.05, 0.9, 0.85);
    d = smin(d, ell(x, y + 0.95, z, 0.62, 0.55, 0.55), 0.3);
    d = smin(d, ear(x, y, z, 1, wig), 0.15);
    d = smin(d, ear(x, y, z, -1, -wig), 0.15);
    d = smin(d, ell(x - 0.35, y + 1.45, z - 0.1, 0.2, 0.13, 0.24), 0.1);
    d = smin(d, ell(x + 0.35, y + 1.45, z - 0.1, 0.2, 0.13, 0.24), 0.1);
    // arms: hanging at the sides, or reaching round the partner
    var ix = mixv(0.62 * s, 1.0 * s, h), iy = mixv(-0.8, -0.55, h), iz = mixv(0.15, 0.2, h), irx = mixv(0.15, 0.42, h), iry = mixv(0.28, 0.14, h);
    var ox = mixv(-0.62 * s, 0.55 * s, h), oy = mixv(-0.8, -0.45, h), oz = mixv(0.15, 0.62, h), orx = mixv(0.15, 0.5, h), ory = mixv(0.28, 0.13, h);
    d = smin(d, ell(x - ix, y - iy, z - iz, irx, iry, 0.15), 0.1);
    d = smin(d, ell(x - ox, y - oy, z - oz, orx, ory, 0.15), 0.1);
    d = smin(d, ell(x, y - 0.12, z - 0.83, 0.08, 0.06, 0.06), 0.04);
    return d;
  }
  function face(x, y, z, glad) {
    if (z < 0.35) return null;
    for (var sd = -1; sd <= 1; sd += 2) {
      var ex = (x - sd * 0.38) / 0.19, ey = (y - 0.45) / (0.24 * (1 - 0.75 * glad));   // eyes close happily in the hug
      if (ex * ex + ey * ey < 1) { var gx = ex + 0.35, gy = ey - 0.4; return glad < 0.5 && gx * gx + gy * gy < 0.12 ? 1 : 0.02; }
    }
    var mx = x / 0.2, my = (y + 0.08 + 0.12 * (1 - mx * mx)) / 0.035;
    if (Math.abs(mx) < 1 && Math.abs(my) < 1) return 0.05;
    return null;
  }

  var T = 0, ev = null;   // ev: { t0, back } the moment of the last click
  // where each Pip is right now: offset, height, lean, turn and hug amount
  function poses() {
    var wig = Math.sin(T * 2.1) * 0.07, A = { x: 0, y: 0, lean: 0, yaw: 0, s: 1, h: 0, wig: wig, glad: 0 }, B = null;
    if (!ev) return [A];
    var k = T - ev.t0;
    if (!ev.back) {
      var slide = ease(k / 1.0), fall = Math.min(1, k / 0.9);
      A.x = mixv(0, -1.35, slide);
      var kb = k - 0.9, by = fall < 1 ? 6.5 * (1 - fall * fall) : 0.28 * Math.exp(-kb * 5) * Math.abs(Math.sin(kb * 7));   // drop, then a soft settling bounce
      B = { x: 1.35, y: by, lean: 0, yaw: 0, s: -1, h: 0, wig: -wig, glad: 0 };
      var close = ease((k - 1.3) / 1.3), hug = ease((k - 2.0) / 1.2);
      A.x = mixv(A.x, -0.98, close); B.x = mixv(B.x, 0.98, close);
      A.yaw = 0.45 * close; B.yaw = -0.45 * close;
      A.lean = -0.12 * hug; B.lean = 0.12 * hug;
      A.h = B.h = hug; A.glad = B.glad = hug;
      var rock = Math.sin((k - 3.2) * 1.4) * 0.05 * ease((k - 3.2) / 1.0); A.lean += rock; B.lean += rock;
    } else {
      var p = ease(k / 1.0), up = Math.max(0, k - 0.7);
      A.x = mixv(-0.98, 0, ease((k - 0.7) / 1.1)); A.yaw = 0.45 * (1 - p); A.h = A.glad = 1 - p;
      B = { x: 0.98 + 0.3 * p, y: up * up * 4, lean: 0, yaw: -0.45 * (1 - p), s: -1, h: 1 - p, wig: -wig, glad: 1 - p };
      if (k > 2.4) { ev = null; return [A]; }
    }
    return B ? [A, B] : [A];
  }
  // a point in the scene, seen from one Pip's own frame
  function local(P, x, y, z) {
    x -= P.x; y -= P.y;
    var cl = Math.cos(P.lean), sl = Math.sin(P.lean), yy = y + 1.5;   // lean from the feet
    var lx = cl * x + sl * yy, ly = -sl * x + cl * yy - 1.5;
    var cy = Math.cos(P.yaw), sy = Math.sin(P.yaw);
    return [cy * lx - sy * z, ly, sy * lx + cy * z];
  }
  var PS = [];
  function scene(x, y, z) {
    var d = 1e9;
    for (var i = 0; i < PS.length; i++) {
      // far from this Pip: its bounding sphere is a cheap, safe distance
      var P = PS[i], bx = x - P.x, by = y - P.y - 0.25, bound = Math.sqrt(bx * bx + by * by + z * z) - 2.3, di;
      if (bound > 0.25) di = bound;
      else { var q = local(P, x, y, z); di = pip(q[0], q[1], q[2], P.s, P.h, P.wig); }
      d = i ? smin(d, di, 0.12) : di;
    }
    return d;
  }
  function draw() {
    PS = poses();
    var apart = Math.min(1, Math.abs(PS[0].x) / 0.98);   // 0 alone in the middle, 1 once there are two
    var yaw = Math.sin(T * 0.6) * mixv(0.45, 0.12, apart), cy = Math.cos(yaw), sy = Math.sin(yaw);
    var bob = Math.sin(T * 2.1) * 0.04, span = 2.4 + 0.75 * apart, out = [];
    for (var r = 0; r < ROWS; r++) {
      var line = '';
      for (var c = 0; c < COLS; c++) {
        var u = (c - COLS / 2) / (COLS / 2) * span, v = -(r - ROWS / 2) / (ROWS / 2) * span * (ROWS / COLS) * (96 / 58) + 0.1 - bob;
        var px = u * cy + sy * 4, py = v, pz = -u * sy + cy * 4, t = 0, hit = false;
        for (var i = 0; i < 40; i++) {
          var d = scene(px * cy - pz * sy, py, px * sy + pz * cy);
          if (d < 0.015) { hit = true; break; }
          t += d; px -= sy * d; pz -= cy * d;
          if (t > 9) break;
        }
        if (!hit) { line += ' '; continue; }
        var qx = px * cy - pz * sy, qy = py, qz = px * sy + pz * cy, e = 0.01;
        // four samples (tetrahedron) instead of six for the surface direction
        var a1 = scene(qx + e, qy - e, qz - e), a2 = scene(qx - e, qy - e, qz + e), a3 = scene(qx - e, qy + e, qz - e), a4 = scene(qx + e, qy + e, qz + e);
        var nx = a1 - a2 - a3 + a4, ny = -a1 - a2 + a3 + a4, nz = -a1 + a2 - a3 + a4;
        var nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
        var lum = 0.15 + 0.85 * (nx * L[0] + ny * L[1] + nz * L[2]);
        // the face of whichever Pip this point belongs to
        var best = 0, bd = 1e9;
        if (PS.length > 1) for (var j = 0; j < PS.length; j++) { var w = local(PS[j], qx, qy, qz), dj = pip(w[0], w[1], w[2], PS[j].s, PS[j].h, PS[j].wig); if (dj < bd) { bd = dj; best = j; } }
        var lq = local(PS[best], qx, qy, qz), fc = face(lq[0], lq[1], lq[2], PS[best].glad);
        if (fc !== null) lum = fc;
        line += RAMP[1 + Math.floor((0.08 + 0.92 * Math.max(0, Math.min(1, lum))) * (RAMP.length - 2))];
      }
      out.push(line);
    }
    // a small heart rises between them while they hug
    var hk = ev && !ev.back ? T - ev.t0 - 3.4 : -1;
    if (hk > 0) {
      var H = ['  @@   @@  ', ' @@@@ @@@@ ', ' @@@@@@@@@ ', '  @@@@@@@  ', '   @@@@@   ', '    @@@    ', '     @     '];
      var top = Math.round(6 - Math.min(hk, 3) * 1.2), left = Math.round(COLS / 2 - 5), fadeCh = hk < 0.5 ? ':' : hk < 1 ? '*' : '#';
      for (var a = 0; a < H.length; a++) {
        var row = top + a; if (row < 0 || row >= ROWS) continue;
        var arr = out[row].split('');
        for (var b = 0; b < H[a].length; b++) if (H[a][b] !== ' ') arr[left + b] = fadeCh;
        out[row] = arr.join('');
      }
    }
    art.textContent = out.join('\n');
  }
  art.addEventListener('click', function () {
    if (ev && T - ev.t0 < (ev.back ? 2.4 : 3.4)) return;      // let the moment finish
    ev = { t0: T, back: !!ev };
    if (!raf) raf = requestAnimationFrame(tick);   // plays even with reduced motion: you asked for it
  });
  art.style.cursor = 'pointer';
  var last = 0, still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)');
  function tick(t) { raf = requestAnimationFrame(tick); if (t - last < 30) return; last = t; T = t / 1000; draw(); }
  // (T runs on the page clock, so a click lines up with the animation)
  function start() { ev = null; T = performance.now() / 1000; draw(); if (!(still && still.matches)) raf = requestAnimationFrame(tick); }
})();
