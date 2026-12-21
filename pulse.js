// Two small things for the "pulse" page.
// 1) Visits: when someone leaves the site, one tiny note goes to the sync
//    server: device kind, new or returning, which sections they saw, how
//    long they stayed, and the site that sent them. Never from Sam's own
//    devices (any device where a notebook has been unlocked).
// 2) The secret door: draw an "S" on an empty part of the page (mouse or
//    finger). It opens the same lock screen as the notebooks; the password
//    (or Touch ID) then shows the pulse page.
(function () {
  var SYNC = 'https://notes.4swvcfr6h8.workers.dev';

  // ----- visits -----
  var mine = false; try { mine = !!localStorage.getItem('ws:me'); } catch (e) {}
  if (!mine && /^(www\.)?sambiswas\.com$/.test(location.hostname)) {
    var seen = { top: 1 }, t0 = Date.now(), sent = false, isNew = false;
    try { isNew = !localStorage.getItem('pv'); localStorage.setItem('pv', '1'); } catch (e) {}
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) seen[e.target.id] = 1; }); }, { threshold: 0.4 });
      ['about', 'contact'].forEach(function (id) { var el = document.getElementById(id); if (el) io.observe(el); });
    }
    document.addEventListener('click', function (e) {
      var t = e.target.closest && e.target.closest('.city, #touchBtn');
      if (t) seen[t.id === 'touchBtn' ? 'touch' : 'notebook'] = 1;
    }, true);
    var ref = ''; try { var r = document.referrer && new URL(document.referrer).hostname; if (r && r !== location.hostname) ref = r; } catch (e) {}
    var send = function () {
      if (sent) return; sent = true;
      try { if (localStorage.getItem('ws:me')) return; } catch (e) {}   // unlocked during this visit: it was Sam
      var body = JSON.stringify({ d: matchMedia('(pointer: coarse)').matches ? 'm' : 'd', n: isNew, s: Object.keys(seen), sec: (Date.now() - t0) / 1000, ref: ref });
      var blob = new Blob([body], { type: 'text/plain' });
      if (!(navigator.sendBeacon && navigator.sendBeacon(SYNC + '/hit', blob))) fetch(SYNC + '/hit', { method: 'POST', body: body, keepalive: true }).catch(function () {});
    };
    document.addEventListener('visibilitychange', function () { if (document.hidden) send(); });
    window.addEventListener('pagehide', send);
  }

  // ----- the "S" -----
  // Points are resampled, scaled into a unit box and compared with a drawn S
  // (top right, round to the left, across the middle, round to the right,
  // ending bottom left). Close enough on average = it's an S.
  var S = [];
  (function () {
    // two arcs joined in the middle, in screen terms (y grows downward), the
    // way a hand writes an S: from top right, over the top and down the left
    // to the middle, then round the right side and out at bottom left
    for (var i = 0; i <= 16; i++) { var a = -0.25 * Math.PI - i / 16 * 1.25 * Math.PI; S.push([0.5 + 0.5 * Math.cos(a), 0.25 + 0.25 * Math.sin(a)]); }
    for (var j = 1; j <= 16; j++) { var b = -0.5 * Math.PI + j / 16 * 1.25 * Math.PI; S.push([0.5 + 0.5 * Math.cos(b), 0.75 + 0.25 * Math.sin(b)]); }
  })();
  function resample(p, n) {
    var len = 0, out = [p[0]];
    for (var i = 1; i < p.length; i++) len += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
    var step = len / (n - 1), acc = 0, pts = p.slice();
    for (var k = 1; k < pts.length; k++) {
      var d = Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
      if (acc + d >= step && d > 0) {
        var t = (step - acc) / d, q = [pts[k - 1][0] + t * (pts[k][0] - pts[k - 1][0]), pts[k - 1][1] + t * (pts[k][1] - pts[k - 1][1])];
        out.push(q); pts.splice(k, 0, q); acc = 0;
      } else acc += d;
    }
    while (out.length < n) out.push(p[p.length - 1]);
    return out.slice(0, n);
  }
  function box(p) {
    var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    p.forEach(function (q) { x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); });
    return { x0: x0, y0: y0, w: x1 - x0, h: y1 - y0 };
  }
  var TPL = resample(S, 32);
  function isS(p) {
    if (p.length < 12) return false;
    var b = box(p);
    if (b.h < 70 || b.w < 25 || b.h / b.w > 5 || b.w / b.h > 1.6) return false;   // a real, roughly upright S
    var q = resample(p, 32).map(function (pt) { return [(pt[0] - b.x0) / b.w, (pt[1] - b.y0) / b.h]; });
    var err = 0; for (var i = 0; i < 32; i++) err += Math.hypot(q[i][0] - TPL[i][0], q[i][1] - TPL[i][1]);
    return err / 32 < 0.17;
  }
  var path = null;
  function blank(t) { return !(t.closest && t.closest('a, button, input, textarea, pre, h2, p, .ws, .bar, .links')); }
  function start(x, y, t) { path = blank(t) ? [[x, y]] : null; }
  function move(x, y) { if (path && path.length < 600) path.push([x, y]); }
  function end() {
    var p = path; path = null;
    if (p && isS(p) && window.siteWorkspace) window.siteWorkspace.open('pulse');
  }
  // pointer events for mouse and pen; touch events for fingers (they keep
  // arriving even while the page scrolls under the finger)
  document.addEventListener('pointerdown', function (e) { if (e.pointerType !== 'touch' && e.button === 0) start(e.clientX, e.clientY, e.target); });
  document.addEventListener('pointermove', function (e) { if (e.pointerType !== 'touch') move(e.clientX, e.clientY); });
  document.addEventListener('pointerup', function (e) { if (e.pointerType !== 'touch') end(); });
  document.addEventListener('touchstart', function (e) { if (e.touches.length === 1) start(e.touches[0].clientX, e.touches[0].clientY, e.target); else path = null; }, { passive: true });
  document.addEventListener('touchmove', function (e) { if (e.touches.length === 1) move(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
  document.addEventListener('touchend', end, { passive: true });
  // exposed for testing the shape
  window.sitePulse = { isS: isS, template: S };
})();
