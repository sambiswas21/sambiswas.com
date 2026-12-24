// "touch" in the footer is a small door: a password (checked against a
// derived value, never stored in the code) opens a shelf of eleven plush
// friends drawn in coloured characters (plush.js). Click one and it opens;
// click it and a twin drops in for a hug; click again and the twin floats off.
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
  function open() { box.hidden = false; lockEl.hidden = false; page.hidden = true; pass.value = ''; document.body.style.overflow = 'hidden'; pass.focus(); prepare(); }
  function close() { cancelAnimationFrame(raf); raf = 0; box.hidden = true; page.hidden = true; document.body.style.overflow = ''; btn.focus(); }
  btn.addEventListener('click', open);
  box.addEventListener('pointerdown', function (e) { if (e.target === box || e.target === lockEl) close(); });
  document.addEventListener('keydown', function (e) { if (e.key !== 'Escape' || box.hidden) return; if (cur && !page.hidden) back(); else close(); });
  Array.prototype.forEach.call(box.querySelectorAll('[data-tclose]'), function (b) { b.addEventListener('click', close); });
  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    if (busy || !pass.value || !window.crypto || !crypto.subtle) return;
    busy = true; var good = await ok(pass.value); busy = false; pass.value = '';
    if (!good) { pass.focus(); return; }
    lockEl.hidden = true; page.hidden = false; start();
  });

  // ----- the shelf -----
  var X = window.sitePlush, still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)');
  var shelf = document.getElementById('tgShelf'), grid = document.getElementById('tgGrid'), one = document.getElementById('tgOne'),
      nameEl = document.getElementById('tgName'), hit = document.getElementById('tgHit'), heart = document.getElementById('tgHeart');
  var stage = null, tiles = [], cur = null, hov = -1, T = 0, t0 = -1, W = 0, H = 0, dpr = 1, S = null, B = null;
  var SPAN = 2.15, OPEN = 0.95, SS = [2, 3], slow = 0;      // SS: samples per character cell, across and down
  function cl(x) { return Math.max(0, Math.min(1, x)); }
  function ez(t) { t = cl(t); return t * t * (3 - 2 * t); }
  function ez2(t) { t = cl(t); return t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2; }
  function mx(a, b, t) { return a + (b - a) * t; }
  function calm() { return !!(still && still.matches); }

  // the shaders start building while the password is being typed
  function prepare() {
    if (stage || !X) return;
    stage = X.stage(art);
    if (document.fonts) document.fonts.load('700 10px "JetBrains Mono"').then(function () { S = null; }, function () {});
    art.addEventListener('webglcontextlost', function (e) { e.preventDefault(); });
    art.addEventListener('webglcontextrestored', function () { stage = X.stage(art); S = null; });
  }
  if (X) X.NAMES.forEach(function (n, i) {
    var b = document.createElement('button'); b.type = 'button'; b.className = 'tg-tile'; b.setAttribute('aria-label', n + ', ' + X.KINDS[i]);
    b.innerHTML = '<span class="tg-box"></span><span class="tg-nm">' + n + '</span><span class="tg-dot" aria-hidden="true"></span>';
    b.addEventListener('pointerenter', function (e) { if (e.pointerType !== 'touch') hov = i; });
    b.addEventListener('pointerleave', function () { if (hov === i) hov = -1; });
    b.addEventListener('focus', function () { if (b.matches(':focus-visible')) hov = i; });
    b.addEventListener('blur', function () { if (hov === i) hov = -1; });
    b.addEventListener('click', function () { pick(i); });
    grid.appendChild(b); tiles.push({ b: b, box: b.firstChild, was: -1 });
  });
  function pick(i) {
    if (cur) return;
    cur = { id: i, open: T, back: 0, ev: null }; hov = -1;
    nameEl.textContent = X.NAMES[i]; hit.setAttribute('aria-label', X.NAMES[i] + ': click for a hug'); one.hidden = false; hit.focus({ preventScroll: true });
  }
  function back() { if (cur && !cur.back && T - cur.open > OPEN) cur.back = T; }
  document.getElementById('tgBack').addEventListener('click', back);
  hit.addEventListener('click', function () {
    if (!cur || cur.back || T - cur.open < OPEN * 0.8) return;
    var e = cur.ev;
    if (e && T - e.t < (e.up ? 2.0 : 3.4)) return;           // let the moment finish
    cur.ev = { t: T, up: !!(e && !e.up) };
  });

  // where the friend, and its twin, are right now
  function poses() {
    var wig = calm() ? 0 : Math.sin(T * 2.1) * 0.05, br = calm() ? 1 : 1 + 0.011 * Math.sin(T * 2.4), G = X.GAP[cur.id], F = 1.95 * fit;
    var P = { x: 0, y: 0, lean: 0, yaw: 0, s: 1, h: 0, wig: wig, sq: br }, e = cur.ev;
    if (!e) return { P: [P], glad: 0, heart: -1 };
    var k = T - e.t, Q;
    if (!e.up) {
      var fk = (k - 0.1) / 0.85, kb = k - 0.95;
      var y = fk < 1 ? 6.2 * (1 - Math.pow(Math.max(0, fk), 2)) : 0.34 * Math.exp(-kb * 4.5) * Math.abs(Math.sin(kb * 7.5));   // drop, then settle
      var sq = fk < 1 ? 1 + 0.1 * cl(fk * 2) : 1 - 0.2 * Math.exp(-kb * 6) * Math.cos(kb * 15);
      P.x = mx(0, -F * 0.72, ez(k / 0.9)); if (fk >= 1) P.y = Math.exp(-kb * 7) * 0.12 * Math.sin(Math.min(3.14, kb * 6));
      Q = { x: F * 0.72, y: y, lean: 0, yaw: 0, s: -1, h: 0, wig: -wig, sq: sq * (2 - br) };
      var c = ez((k - 1.7) / 1.1), h = ez((k - 2.15) / 1.0), step = (1 - c) * c * 4;      // shuffle together, then hug
      P.x = mx(P.x, -G, c); Q.x = mx(Q.x, G, c); P.y += 0.09 * Math.abs(Math.sin(k * 9)) * step; Q.y += 0.09 * Math.abs(Math.sin(k * 9 + 1)) * step;
      P.yaw = 0.5 * c * (1 - h * 0.5); Q.yaw = -P.yaw; P.lean = 0.09 * h; Q.lean = -0.09 * h; P.h = Q.h = h;
      var squeeze = 1 + 0.035 * Math.sin(cl((k - 2.9) / 0.7) * Math.PI); P.sq *= squeeze; Q.sq *= squeeze;
      var rock = Math.sin((k - 3.3) * 1.7) * 0.045 * ez((k - 3.3) / 0.9); P.lean += rock; Q.lean += rock;
      return { P: [P, Q], glad: h, heart: k - 3 };
    }
    var g = 1 - ez(k / 0.8), u = Math.max(0, k - 0.6);
    P.x = mx(-G, 0, ez((k - 0.8) / 1.1)); P.yaw = 0.25 * g; P.lean = 0.09 * g; P.h = g;
    Q = { x: G + 0.45 * (1 - g), y: u * u * 2.6, lean: -0.09 * g + 0.1 * Math.sin(u * 4), yaw: -0.25 * g, s: -1, h: g, wig: -wig - 0.1 * (1 - g), sq: br };
    return { P: Q.y > 7 ? [P] : [P, Q], glad: g, heart: -1 };
  }

  // sizes follow the window: S is the shelf (one box per friend), B the opened page
  var fit = 1;
  function layout() {
    var w = box.clientWidth, h = box.clientHeight, d = Math.min(3, window.devicePixelRatio || 1);
    if (S && w === W && h === H && d === dpr) return;
    W = w; H = h; dpr = d; art.width = Math.round(W * d); art.height = Math.round(H * d);
    var side = tiles[0].box.getBoundingClientRect().width * d, cw = Math.max(2, Math.round(side / 75)), ch = Math.round(cw * 1.68);
    S = { cw: cw, ch: ch, n: Math.ceil(side / cw), m: Math.ceil(side / ch), unit: side / 2 / SPAN };
    var unit = Math.min(H * 0.1767, W / 5.3) * d, bw = Math.max(Math.round(2.6 * d), Math.round(unit * 0.0335));
    B = { unit: unit, cw: bw, ch: Math.round(bw * 1.68), hw: Math.min(W * d / 2 / unit, 3.1), hh: 0.54 * H * d / unit };
    fit = Math.min(1, W * d / 2 / unit / 2.65);
    stage.font(0, S.cw, S.ch); stage.font(1, B.cw, B.ch);
    stage.picture(0, S.n * SS[0] * 6, S.m * SS[1] * 2);
    tiles.forEach(function (t) { var r = t.box.getBoundingClientRect(), o = box.getBoundingClientRect(); t.x = (r.left - o.left + r.width / 2) * d; t.y = (r.top - o.top + r.height / 2) * d; t.was = -1; });
  }
  function shelfPose(i, on) {
    return on ? { x: 0, y: 0.1 * Math.abs(Math.sin(T * 6)), lean: 0.07 * Math.sin(T * 6), yaw: 0, s: 1, h: 0, wig: 0.1 * Math.sin(T * 12), sq: 1 + 0.03 * Math.sin(T * 12) }
              : { x: 0, y: 0, lean: 0, yaw: 0, s: 1, h: 0, wig: 0, sq: 1 };
  }
  function draw() {
    layout();
    var z = 0, quick = calm() ? 0.01 : OPEN;
    if (cur) {
      z = cur.back ? 1 - ez2((T - cur.back) / quick) : ez2((T - cur.open) / quick);
      if (cur.back && T - cur.back >= quick) { var id = cur.id; cur = null; z = 0; one.hidden = true; tiles[id].b.focus({ preventScroll: true }); if (!tiles[id].b.matches(':focus-visible')) hov = -1; }
    }
    var sx = S.n * S.cw / 2 / S.unit, sy = S.m * S.ch / 2 / S.unit, off = 1 - ez(z * 1.6), i, t;
    for (i = 0; i < tiles.length; i++) {
      t = tiles[i]; var on = i === hov && !cur && !calm();
      if (!on && t.was === 0) continue;                         // only the one under the pointer is redrawn
      stage.march(0, (i % 6) * S.n * SS[0], (i / 6 | 0) * S.m * SS[1], S.n * SS[0], S.m * SS[1], { id: i, T: on ? T : 0, P: [shelfPose(i, on)], sx: sx, sy: sy, lift: 0.12, yaw: 0.16 });
      t.was = on ? 1 : 0;
    }
    var p = cur && z > 0 ? poses() : null, n, m, cw, ch, u;
    if (p) {
      cw = mx(S.cw, B.cw, z); ch = mx(S.ch, B.ch, z); u = mx(S.unit, B.unit, z);
      n = Math.ceil(2 * mx(2.3, B.hw, z) * u / cw); m = Math.ceil(2 * mx(2.3, B.hh, z) * u / ch);
      stage.picture(1, n * SS[0], m * SS[1]);
      stage.march(1, 0, 0, n * SS[0], m * SS[1], { id: cur.id, P: p.P, glad: p.glad, T: calm() ? 0 : T, sx: n * cw / 2 / u, sy: m * ch / 2 / u, yaw: mx(0.16, calm() ? 0 : Math.sin((T - cur.open) * 0.7) * 0.1 * (1 - 0.5 * p.glad), z) });
    }
    stage.clear();
    for (i = 0; i < tiles.length; i++) {
      t = tiles[i]; var k = calm() ? 1 : ez((T - t0 - i * 0.07) / 0.7), a = k * off;
      t.dim = mx(t.dim === undefined ? 1 : t.dim, hov < 0 || hov === i || cur ? 1 : 0.72, 0.2);
      if (!cur || cur.id !== i || !p) stage.print(0, (i % 6) * S.n * SS[0], (i / 6 | 0) * S.m * SS[1], SS, S.n, S.m, Math.round(t.x - S.n * S.cw / 2), Math.round(t.y - S.m * S.ch / 2 + 20 * dpr * (1 - k)), S.cw, S.ch, 0, a * t.dim);
      t.b.style.opacity = k;
    }
    shelf.style.opacity = off; shelf.style.pointerEvents = cur ? 'none' : '';
    one.style.opacity = ez((z - 0.75) / 0.25);
    var hk = p && z === 1 ? p.heart : -1;
    if (p) {
      var c = tiles[cur.id], cx = mx(c.x, W * dpr / 2, z), cy = mx(c.y + 0.12 * S.unit, 0.5324 * H * dpr, z);
      stage.print(1, 0, 0, SS, n, m, Math.round(cx - n * cw / 2), Math.round(cy - m * ch / 2), cw, ch, 1, 1);
      if (cur.ev && !cur.ev.up && T - cur.ev.t > 3.2) c.b.classList.add('hugged');
    }
    var ho = hk > 0 ? ez(hk / 0.4) * (1 - ez((hk - 1.7) / 0.9)) : 0;
    heart.style.opacity = ho;
    if (ho) heart.style.transform = 'translate(-50%, -50%) translateY(' + (0.5324 * H - (2.0 + hk * 0.18) * B.unit / dpr) + 'px) scale(' + ez(hk / 0.5).toFixed(3) + ')';
  }
  // the little heart, in characters
  (function () {
    var out = [], r, c;
    for (r = 0; r < 9; r++) { var line = ''; for (c = 0; c < 15; c++) { var x = (c - 7) / 6.1, y = 1.15 - r / 3.6, q = x * x + y * y - 1; line += q * q * q - x * x * y * y * y < 0 ? '@' : ' '; } out.push(line); }
    heart.textContent = out.join('\n');
  })();
  var last = 0;
  function tick(t) {
    raf = requestAnimationFrame(tick);
    if (!stage || stage.lost() || !stage.ready()) return;
    var gap = t - last; last = t; T = t / 1000; if (t0 < 0) t0 = T;
    // a slow machine gets fewer samples per character, once, instead of stutter
    if (cur && gap < 400) { slow = gap > 40 ? slow + 1 : Math.max(0, slow - 1); if (slow > 25 && SS[0] > 1) { SS = [1, 2]; S = null; } }
    draw();
  }
  function start() {
    cur = null; hov = -1; t0 = -1; one.hidden = true; prepare();
    if (!stage) { shelf.classList.add('plain'); return; }
    raf = requestAnimationFrame(tick); tiles[0].b.focus({ preventScroll: true }); tiles[0].b.blur();
  }
})();
