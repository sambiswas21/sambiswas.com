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
  function close() { cancelAnimationFrame(raf); raf = 0; box.hidden = true; page.hidden = true; art.textContent = ''; document.body.style.overflow = ''; btn.focus(); }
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
  var COLS = 96, ROWS = 58, RAMP = " .,-~:;=!*#%@";
  var L = [-0.45, 0.65, 0.62], ll = Math.hypot(L[0], L[1], L[2]); L = [L[0] / ll, L[1] / ll, L[2] / ll];
  function ell(x, y, z, a, b, c) { var k0 = Math.hypot(x / a, y / b, z / c), k1 = Math.hypot(x / (a * a), y / (b * b), z / (c * c)); return k0 * (k0 - 1) / (k1 || 1e-6); }
  function smin(a, b, k) { var h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }
  function ear(x, y, z, side, wig) {
    // a rounded ear leaning outward from the top of the head
    var ang = side * (0.5 + wig), c = Math.cos(ang), s = Math.sin(ang);
    var px = x - side * 0.62, py = y - 1.2;
    var rx = c * px + s * py, ry = -s * px + c * py;
    return ell(rx, ry - 0.3, z, 0.26, 0.55, 0.14);
  }
  var T = 0;
  function sdf(x, y, z) {
    var wig = Math.sin(T * 2.1) * 0.07;
    var d = ell(x, y - 0.3, z, 1.05, 0.9, 0.85);                        // head
    d = smin(d, ell(x, y + 0.95, z, 0.62, 0.55, 0.55), 0.3);            // body
    d = smin(d, ear(x, y, z, 1, wig), 0.15);
    d = smin(d, ear(x, y, z, -1, -wig), 0.15);
    d = smin(d, ell(x - 0.35, y + 1.45, z - 0.1, 0.2, 0.13, 0.24), 0.1); // feet
    d = smin(d, ell(x + 0.35, y + 1.45, z - 0.1, 0.2, 0.13, 0.24), 0.1);
    d = smin(d, ell(x - 0.62, y + 0.8, z - 0.15, 0.15, 0.28, 0.15), 0.1); // arms
    d = smin(d, ell(x + 0.62, y + 0.8, z - 0.15, 0.15, 0.28, 0.15), 0.1);
    d = smin(d, ell(x, y - 0.12, z - 0.83, 0.08, 0.06, 0.06), 0.04);      // button nose
    return d;
  }
  // big dark eyes (with a glint) and a small smile, painted on the face
  function face(x, y, z) {
    if (z < 0.35) return null;
    for (var sd = -1; sd <= 1; sd += 2) {
      var ex = (x - sd * 0.38) / 0.19, ey = (y - 0.45) / 0.24;
      if (ex * ex + ey * ey < 1) { var gx = ex + 0.35, gy = ey - 0.4; return gx * gx + gy * gy < 0.12 ? 1 : 0.02; }
    }
    var mx = x / 0.2, my = (y + 0.08 + 0.12 * (1 - mx * mx)) / 0.035;
    if (Math.abs(mx) < 1 && Math.abs(my) < 1) return 0.05;
    return null;
  }
  function draw() {
    var yaw = Math.sin(T * 0.6) * 0.45, cy = Math.cos(yaw), sy = Math.sin(yaw), out = [];
    var bob = Math.sin(T * 2.1) * 0.04;
    for (var r = 0; r < ROWS; r++) {
      var line = '';
      for (var c = 0; c < COLS; c++) {
        var u = (c - COLS / 2) / (COLS / 2) * 2.4, v = -(r - ROWS / 2) / (ROWS / 2) * 2.4 + 0.1 - bob;
        // orthographic ray along -z in the creature's turned frame
        var ox = u * cy, oz = -u * sy;   // start in front of the creature, then march toward it
        var px = ox + sy * 4, py = v, pz = oz + cy * 4, t = 0, hit = false;
        for (var i = 0; i < 48; i++) {
          var d = sdf(px * cy - pz * sy, py, px * sy + pz * cy);
          if (d < 0.01) { hit = true; break; }
          t += d; px -= sy * d; pz -= cy * d;
          if (t > 8) break;
        }
        if (!hit) { line += ' '; continue; }
        var qx = px * cy - pz * sy, qy = py, qz = px * sy + pz * cy, e = 0.01;
        var nx = sdf(qx + e, qy, qz) - sdf(qx - e, qy, qz), ny = sdf(qx, qy + e, qz) - sdf(qx, qy - e, qz), nz = sdf(qx, qy, qz + e) - sdf(qx, qy, qz - e);
        var nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
        var lum = 0.15 + 0.85 * (nx * L[0] + ny * L[1] + nz * L[2]);
        var fc = face(qx, qy, qz); if (fc !== null) lum = fc;
        line += RAMP[1 + Math.floor((0.08 + 0.92 * Math.max(0, Math.min(1, lum))) * (RAMP.length - 2))];
      }
      out.push(line);
    }
    art.textContent = out.join('\n');
  }
  var last = 0, still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)');
  function tick(t) { raf = requestAnimationFrame(tick); if (t - last < 50) return; last = t; T = t / 1000; draw(); }
  function start() { T = 0; draw(); if (!(still && still.matches)) raf = requestAnimationFrame(tick); }
})();
