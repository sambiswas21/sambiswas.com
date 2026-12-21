// Draws the flowing line backdrop: stacked curves over two soft ridges.
// window.siteWaves.surge(p) redraws it with a swell travelling left to right
// (p from 0 to 1); ripple.js calls it when the name is clicked.
//
// The waves also follow the live weather in one of Sam's cities, by the time
// in Los Angeles: midnight to 8am Mumbai, 8am to 4pm New York, 4pm to
// midnight Los Angeles. Calm and clear = a slow, smooth drift; wind = faster
// and taller; rain = choppy little ripples; storms = all of it. Weather comes
// from Open-Meteo (free, no key) and is checked every 30 minutes.
(function () {
  var svg = document.getElementById('waves');
  if (!svg) return;
  var NS = 'http://www.w3.org/2000/svg';
  var N = 64, paths = [];
  for (var i = 0; i < N; i++) {
    var p = document.createElementNS(NS, 'path');
    var t = i / (N - 1);
    p.setAttribute('fill', 'none');
    p.setAttribute('stroke', '#ffffff');
    p.setAttribute('stroke-opacity', (0.05 + 0.26 * Math.max(0, 1 - Math.abs(t - 0.25) * 1.6)).toFixed(3));
    p.setAttribute('stroke-width', '1.4');
    svg.appendChild(p);
    paths.push(p);
  }

  // weather state: what is shown now eases toward the target
  var cur = { energy: 0, chop: 0 }, target = { energy: 0, chop: 0 }, phase = 0, chopPhase = 0;
  var surge = { p: 0, s: 0 };

  function draw(progress, strength) {
    if (progress !== undefined) { surge.p = progress; surge.s = strength || 0; }
    var front = -300 + surge.p * 2200, amp = 22 * (1 + 1.3 * cur.energy), chop = 11 * cur.chop;
    for (var i = 0; i < N; i++) {
      var t = i / (N - 1), d = '';
      for (var x = -40; x <= 1640; x += 20) {
        var r1 = 300 * Math.exp(-Math.pow((x - 1230) / 290, 2)) * (1 - 0.45 * t);
        var r2 = 170 * Math.exp(-Math.pow((x - 330) / 240, 2)) * (1 - 0.6 * t);
        var y = 330 + t * 620 - r1 - r2 + amp * Math.sin(x / 210 + t * 2.4 + phase);
        if (chop) y += chop * Math.sin(x / 38 - t * 5 + chopPhase) * Math.sin(x / 97 + t * 3 + chopPhase * 0.6);
        if (surge.s) {
          var env = Math.exp(-Math.pow((x - front) / 260, 2));
          y += surge.s * env * (90 * Math.sin((x - front) / 55 - t * 3) * (1 - 0.4 * t));
        }
        d += (x === -40 ? 'M' : 'L') + x + ' ' + y.toFixed(1) + ' ';
      }
      paths[i].setAttribute('d', d);
    }
  }

  // ----- the weather -----
  var CITIES = {
    mumbai: { lat: 19.076, lon: 72.8777 },
    ny: { lat: 40.7128, lon: -74.006 },
    la: { lat: 34.0522, lon: -118.2437 }
  };
  function cityNow() {
    var h = +new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: 'America/Los_Angeles' }).format(new Date());
    return h < 8 ? 'mumbai' : h < 16 ? 'ny' : 'la';
  }
  function fromWeather(w) {
    var wind = +w.wind_speed_10m || 0, code = +w.weather_code || 0, rain = +w.precipitation || 0;
    var energy = Math.max(0, Math.min(1, (wind - 5) / 35)), chop = 0;
    if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82) || rain > 0) chop = Math.min(1, 0.45 + rain / 6);
    if (code >= 71 && code <= 77) chop = Math.max(chop, 0.3);
    if (code >= 95) { chop = 1; energy = Math.max(energy, 0.85); }
    return { energy: energy, chop: chop };
  }
  var lastCity = null;
  function check() {
    var name = cityNow(), c = CITIES[name];
    fetch('https://api.open-meteo.com/v1/forecast?latitude=' + c.lat + '&longitude=' + c.lon + '&current=wind_speed_10m,weather_code,precipitation&wind_speed_unit=kmh')
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { if (j && j.current) { target = fromWeather(j.current); lastCity = name; window.siteWaves.now = { city: name, weather: j.current, energy: target.energy, chop: target.chop }; } })
      .catch(function () {});
  }

  // ----- motion -----
  var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)'), raf = 0, last = 0, onScreen = true;
  function tick(now) {
    raf = requestAnimationFrame(tick);
    if (now - last < 45) return;
    var dt = Math.min(0.1, (now - (last || now)) / 1000); last = now;
    cur.energy += (target.energy - cur.energy) * Math.min(1, dt * 0.5);
    cur.chop += (target.chop - cur.chop) * Math.min(1, dt * 0.5);
    phase += dt * (0.06 + 0.5 * cur.energy);
    chopPhase += dt * (0.8 + 1.6 * cur.energy);
    draw();
  }
  function run() {
    cancelAnimationFrame(raf); raf = 0; last = 0;
    if (onScreen && !(still && still.matches)) raf = requestAnimationFrame(tick);
    else { cur.energy = target.energy; cur.chop = target.chop; draw(); }
  }
  draw(0, 0);
  window.siteWaves = {
    surge: function (p, s) { draw(p, s); },
    // for trying it out from the console: siteWaves.set(1, 1) = storm
    set: function (energy, chop) { target = { energy: energy, chop: chop }; if (!raf) run(); }
  };
  if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { onScreen = es[0].isIntersecting; run(); }).observe(svg);
  else run();
  if (still && still.addEventListener) still.addEventListener('change', run);
  check(); setInterval(check, 30 * 60 * 1000);
  // the city changes on the hour boundaries even between weather checks
  setInterval(function () { if (cityNow() !== lastCity) check(); }, 5 * 60 * 1000);
})();
