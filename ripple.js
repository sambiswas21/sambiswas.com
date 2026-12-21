// Clicking the name sends a wave across the page, left to right, for about
// two seconds, then everything settles back.
//
// The wave is drawn by the pieces themselves (backdrop lines, the text
// sculpture, the header links and any footballs in the air) rather than by a
// full-page SVG distortion filter. The filter version re-rendered the whole
// page every frame, which lagged badly with footballs on screen and, once its
// noise slid sideways, dragged everything to the left.
(function () {
  var name = document.querySelector('.name');
  if (!name) return;
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
  var bobbers = Array.prototype.slice.call(document.querySelectorAll('.bar a, .more'));
  var DUR = 2000, running = false;

  name.addEventListener('click', function (e) {
    e.preventDefault();
    window.scrollTo({ top: 0, behavior: still && still.matches ? 'auto' : 'smooth' });
    if (running || (still && still.matches)) return;
    running = true;
    var W = window.innerWidth;
    var centres = bobbers.map(function (el) { var r = el.getBoundingClientRect(); return r.left + r.width / 2; });
    var t0 = performance.now();
    (function step(now) {
      var p = Math.min(1, (now - t0) / DUR);
      var env = Math.sin(Math.PI * p);              // rises, peaks mid-way, fades out
      var front = -0.2 * W + p * 1.4 * W;            // screen x of the wave front
      if (window.siteWaves) window.siteWaves.surge(p, env);
      if (window.siteSculpture && window.siteSculpture.wave) window.siteSculpture.wave(p, env);
      if (window.siteBalls) window.siteBalls.wave(front, env);
      for (var i = 0; i < bobbers.length; i++) {
        var d = centres[i] - front;
        var k = Math.exp(-(d * d) / (180 * 180)) * env;
        bobbers[i].style.transform = k > 0.01 ? 'translateY(' + (-10 * k * Math.sin(d / 60 + 1.2)).toFixed(1) + 'px)' : '';
      }
      if (p < 1) { requestAnimationFrame(step); return; }
      if (window.siteWaves) window.siteWaves.surge(0, 0);
      if (window.siteSculpture && window.siteSculpture.wave) window.siteSculpture.wave(0, 0);
      bobbers.forEach(function (el) { el.style.transform = ''; });
      running = false;
    })(t0);
  });
})();
