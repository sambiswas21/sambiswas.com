// Clicking the name sends a ripple across the whole page, left to right,
// for about two seconds, then everything settles back.
(function () {
  var name = document.querySelector('.name');
  var map = document.getElementById('rippleMap');
  var shift = document.getElementById('rippleShift');
  if (!name || !map || !shift) return;
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
  var DUR = 2000, running = false;

  name.addEventListener('click', function (e) {
    e.preventDefault();
    window.scrollTo({ top: 0, behavior: still && still.matches ? 'auto' : 'smooth' });
    if (running || (still && still.matches)) return;
    running = true;
    document.body.style.filter = 'url(#ripple)';
    var t0 = performance.now();
    (function step(now) {
      var p = Math.min(1, (now - t0) / DUR);
      var env = Math.sin(Math.PI * p);           // rises, peaks mid-way, fades out
      map.setAttribute('scale', (38 * env).toFixed(1));
      shift.setAttribute('dx', (p * 900).toFixed(1)); // noise slides left to right
      if (window.siteWaves) window.siteWaves.surge(p, env);
      if (p < 1) { requestAnimationFrame(step); return; }
      map.setAttribute('scale', '0');
      document.body.style.filter = '';
      if (window.siteWaves) window.siteWaves.surge(0, 0);
      running = false;
    })(t0);
  });
})();
