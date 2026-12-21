// Draws the flowing line backdrop: stacked curves over two soft ridges.
// window.siteWaves.surge(p) redraws it with a swell travelling left to right
// (p from 0 to 1); ripple.js calls it when the name is clicked.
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
  function draw(progress, strength) {
    var front = -300 + progress * 2200;
    for (var i = 0; i < N; i++) {
      var t = i / (N - 1), d = '';
      for (var x = -40; x <= 1640; x += 20) {
        var r1 = 300 * Math.exp(-Math.pow((x - 1230) / 290, 2)) * (1 - 0.45 * t);
        var r2 = 170 * Math.exp(-Math.pow((x - 330) / 240, 2)) * (1 - 0.6 * t);
        var y = 330 + t * 620 - r1 - r2 + 22 * Math.sin(x / 210 + t * 2.4);
        if (strength) {
          var env = Math.exp(-Math.pow((x - front) / 260, 2));
          y += strength * env * (90 * Math.sin((x - front) / 55 - t * 3) * (1 - 0.4 * t));
        }
        d += (x === -40 ? 'M' : 'L') + x + ' ' + y.toFixed(1) + ' ';
      }
      paths[i].setAttribute('d', d);
    }
  }
  draw(0, 0);
  window.siteWaves = { surge: draw };
})();
