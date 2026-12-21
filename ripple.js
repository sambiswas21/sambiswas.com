// Clicking the name sends a ripple across the whole page, left to right,
// for about two seconds, then everything settles back.
(function () {
  var name = document.querySelector('.name');
  var map = document.getElementById('rippleMap');
  var shift = document.getElementById('rippleShift');
  if (!name || !map || !shift) return;
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
  var DUR = 2000, running = false;
  // Phones and tablets: the full-page distortion filter is too heavy for
  // mobile GPUs (it causes a blank flash), so they get a lighter ripple that
  // sways the sculpture and surges the backdrop lines instead.
  var lite = window.matchMedia && window.matchMedia('(pointer: coarse), (max-width: 760px)');
  var stage = document.querySelector('.stage');

  name.addEventListener('click', function (e) {
    e.preventDefault();
    window.scrollTo({ top: 0, behavior: still && still.matches ? 'auto' : 'smooth' });
    if (running || (still && still.matches)) return;
    running = true;
    var light = lite && lite.matches;
    if (!light) document.body.style.filter = 'url(#ripple)';
    var t0 = performance.now();
    (function step(now) {
      var p = Math.min(1, (now - t0) / DUR);
      var env = Math.sin(Math.PI * p);           // rises, peaks mid-way, fades out
      if (light) {
        if (stage) stage.style.transform = 'translateX(' + (Math.sin(p * Math.PI * 3) * 14 * env).toFixed(1) + 'px) skewX(' + (Math.sin(p * Math.PI * 3 - 0.8) * 6 * env).toFixed(2) + 'deg)';
      } else {
        map.setAttribute('scale', (38 * env).toFixed(1));
        shift.setAttribute('dx', (p * 900).toFixed(1)); // noise slides left to right
      }
      if (window.siteWaves) window.siteWaves.surge(p, env);
      if (p < 1) { requestAnimationFrame(step); return; }
      map.setAttribute('scale', '0');
      document.body.style.filter = '';
      if (stage) stage.style.transform = '';
      if (window.siteWaves) window.siteWaves.surge(0, 0);
      running = false;
    })(t0);
  });
})();
