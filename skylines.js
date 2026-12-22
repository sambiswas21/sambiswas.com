// The three city skylines, drawn on a grid of text characters (used by
// door.js). One unit is one row; a column is 0.6 wide; y goes up from the
// ground. Each scene returns ch (the character per cell) and al (its
// brightness), painted back to front from boxes, polygons, domes and lines.
(function () {
  const C = 236,
    R = 50,
    CW = 0.6,
    W = C * CW;
  const RAMP = ' .,-~:;=!*#%@';
  function seeded(s) {
    return () => {
      s |= 0;
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function scene(seed) {
    const ch = new Array(C * R).fill(''),
      al = new Float32Array(C * R),
      rnd = seeded(seed);
    const put = (c, r, k, a) => {
      if (c < 0 || c >= C || r < 0 || r >= R) return;
      ch[r * C + c] = k;
      al[r * C + c] = a;
    };
    const lumch = (l) => RAMP[1 + Math.floor(Math.max(0, Math.min(0.999, l)) * (RAMP.length - 1))];
    // f(x,y)-> undefined (leave), 0 (erase) or brightness
    function shape(f, d = 1, x0 = 0, x1 = W) {
      for (let r = 0; r < R; r++)
        for (let c = Math.max(0, Math.floor(x0 / CW)); c < Math.min(C, Math.ceil(x1 / CW)); c++) {
          const l = f((c + 0.5) * CW, r + 0.5, c, r);
          if (l === undefined) continue;
          if (l <= 0) put(c, r, '', 0);
          else put(c, r, lumch(l), d * (0.42 + 0.58 * l));
        }
    }
    function box(x, w, y0, y1, o = {}) {
      const d = o.d ?? 1,
        split = o.split ?? 0.62,
        s = o.s ?? 2,
        b = o.b ?? 0,
        tw = {};
      shape(
        (X, Y, c, r) => {
          const u = (X - x) / w + 0.5;
          if (u < 0 || u > 1 || Y < y0 || Y > y1) return;
          const lit = u < split;
          let l = lit ? 0.84 - 0.26 * u : 0.27;
          if (r === Math.ceil(y1) - 1) return lit ? 0.95 : 0.45;
          if (o.grid) {
            if (r % 2 === 0 || c % 3 === 0) l *= 0.55;
          } else if (o.band) {
            if (r % 2) l *= 0.5;
          } else if (c % s === 0) l *= 0.52;
          const q = rnd();
          if (q < 0.05) l = 0.98;
          else if (q < 0.16) l *= 0.6;
          return l + b;
        },
        d,
        x - w / 2,
        x + w / 2,
      );
    }
    function poly(p, l, d = 1) {
      const xs = p.map((a) => a[0]);
      shape(
        (x, y, c, r) => {
          let k = false;
          for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
            const [a, b] = p[i],
              [e, f] = p[j];
            if (b > y !== f > y && x < ((e - a) * (y - b)) / (f - b) + a) k = !k;
          }
          if (k) return typeof l === 'function' ? l(x, y, c, r) : l;
        },
        d,
        Math.min(...xs),
        Math.max(...xs),
      );
    }
    function line(x0, y0, x1, y1, a = 0.7, k) {
      const n = Math.ceil(Math.max(Math.abs(x1 - x0) / CW, Math.abs(y1 - y0)) * 1.5) + 1,
        s = (y1 - y0) / (x1 - x0 || 1e-6),
        g = k || (Math.abs(s) > 2.6 ? '|' : Math.abs(s) < 0.35 ? '-' : s > 0 ? '/' : '\\');
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        put(Math.floor((x0 + (x1 - x0) * t) / CW), Math.floor(y0 + (y1 - y0) * t), g, a);
      }
    }
    const ell = (cx, cy, rx, ry, l, d = 1, half) =>
      shape(
        (x, y) => {
          const u = (x - cx) / rx,
            v = (y - cy) / ry;
          if (u * u + v * v > 1 || (half && y < cy)) return;
          return typeof l === 'function' ? l(u, v) : l;
        },
        d,
        cx - rx,
        cx + rx,
      );
    const back = (lo, hi, x0 = 0, x1 = W, d = 0.3, env) => {
      let x = x0;
      while (x < x1) {
        const w = 3 + rnd() * 5,
          e = env ? env((x + w / 2) / W) : 1;
        box(x + w / 2, w, 0, (lo + rnd() * (hi - lo)) * e, { d, s: 2 + Math.floor(rnd() * 2), band: rnd() < 0.3 });
        x += w * 0.92;
      }
    };
    return { ch, al, rnd, put, shape, box, poly, line, ell, back };
  }

  // Pieces drawn on their own as well, so flight.js can stand them up in 3D.
  function sign({ put }, c, row0) {
    const F = {
      H: ['1001', '1001', '1111', '1001', '1001'],
      O: ['0110', '1001', '1001', '1001', '0110'],
      L: ['1000', '1000', '1000', '1000', '1111'],
      Y: ['1001', '1001', '0110', '0110', '0110'],
      W: ['10001', '10001', '10101', '11011', '10001'],
      D: ['1110', '1001', '1001', '1001', '1110'],
    };
    const by = [0, 1, 0, 0, 1, 0, 0, 1, 0];
    [...'HOLLYWOOD'].forEach((L, i) => {
      const g = F[L],
        b = row0 + by[i];
      const wd = g[0].length;
      for (let r = -1; r < 6; r++) for (let k = -1; k <= wd; k++) put(c + k, b + r, '', 0);
      g.forEach((row, j) =>
        [...row].forEach((v, k) => {
          if (v === '1') put(c + k, b + 4 - j, '@', 1);
        }),
      );
      c += wd + 1;
    });
  }
  function palm({ put, ell }, x, h, b, sz = 1) {
    for (let y = 0; y < h; y += 0.5) {
      const t = y / h,
        px = x + b * t * t;
      for (const o of [-1, 2]) put(Math.floor(px / CW) + o, Math.floor(y), '', 0);
      put(Math.floor(px / CW), Math.floor(y), y % 2 < 1 ? '#' : '%', 0.95);
      put(Math.floor(px / CW) + 1, Math.floor(y), '!', 0.55);
    }
    const cx = x + b,
      cy = h;
    for (const [a, l] of [
      [-0.35, 6],
      [0.1, 6.4],
      [0.55, 5.6],
      [1.05, 4.6],
      [1.57, 3.6],
      [2.1, 4.6],
      [2.6, 5.6],
      [3.04, 6.4],
      [3.5, 6],
    ])
      for (let q = 0; q < 1; q += 0.035) {
        const L = l * sz * q,
          X = cx + Math.cos(a) * L,
          Y = cy + Math.sin(a) * L * 0.95 - q * q * 3.4 * sz;
        const k = q < 0.35 ? '@' : q < 0.7 ? '#' : '*';
        put(Math.floor(X / CW), Math.floor(Y), k, 1 - 0.3 * q);
        if (q > 0.2 && q < 0.92) put(Math.floor(X / CW), Math.floor(Y) - 1, Math.cos(a) > 0 ? '\\' : '/', 0.6);
      }
    ell(cx, cy - 0.4, 1, 0.9, 0.9);
  }
  function gateway({ shape, box, ell, line }, g) {
    shape(
      (x, y) => {
        if (Math.abs(x - g) < 15 && y < 21) return 0;
      },
      1,
      g - 14.5,
      g + 14.5,
    );
    shape(
      (x, y, c, r) => {
        const u = Math.abs(x - g);
        if (u > 13 || y > (u < 6.6 ? 20 : 16)) return;
        const arch = (cx, w, h) => {
          const a = Math.abs(x - cx);
          return a < w && y < h - 1.25 * Math.pow(a / w, 1.7) * w * 0.8;
        };
        if (arch(g, 3.3, 14.5)) return 0;
        if (arch(g - 9.8, 1.6, 9.5) || arch(g + 9.8, 1.6, 9.5)) return 0;
        const top = u < 6.6 ? 20 : 16;
        if (top - y < 1) return 0.98;
        if (Math.abs(y - (top - 3.5)) < 0.5) return 0.4;
        if (Math.abs(u - 6.4) < 0.5) return 0.95;
        return (x < g + 4 ? 0.8 : 0.5) * ((r + c) % 3 ? 1 : 0.72);
      },
      1,
      g - 13,
      g + 13,
    );
    for (const q of [-5.8, 5.8]) {
      box(g + q, 2.4, 20, 23.5, { split: 0.6 });
      ell(g + q, 23.5, 1.5, 2, 0.95, 1, true);
      line(g + q, 25, g + q, 27, 0.95, '|');
    }
    for (const q of [-12, 12]) {
      box(g + q, 2, 16, 18, { split: 0.6 });
      ell(g + q, 18, 1.2, 1.5, 0.9, 1, true);
    }
  }
  function props() {
    const s = scene(3);
    palm(s, 9, 30, 1.6, 1.1);
    sign(s, 40, 0);
    gateway(s, 79);
    return s;
  }

  function ny() {
    const s = scene(7),
      { box, poly, line, ell, shape, put } = s;
    s.back(9, 21, 20, 112, 0.26);
    s.back(5, 14, 24, 108, 0.45);
    // 432 Park
    box(77, 4.4, 0, 33, { grid: 1, d: 0.8 });
    // Chrysler
    box(62, 9, 0, 20, { d: 0.95 });
    box(62, 6.6, 20, 27, { d: 0.95, s: 3 });
    shape(
      (x, y) => {
        const u = Math.abs(x - 62),
          h = 3.4 * Math.pow(Math.max(0, 1 - (y - 27) / 8), 0.75);
        if (y < 27 || y > 35 || u > h) return;
        const k = Math.floor(y - 27 + u * 1.3) % 2;
        return (k ? 0.95 : 0.4) * (x < 63 ? 1 : 0.6);
      },
      1,
      56,
      68,
    );
    line(62, 35, 62, 41, 0.95, '|');
    // Empire State
    box(43, 15, 0, 9);
    box(43, 12, 9, 14);
    box(43, 9.4, 14, 30, { s: 3 });
    box(43, 7, 30, 32.5);
    box(43, 4.4, 32.5, 35);
    box(43, 2.6, 35, 39, { split: 0.5 });
    line(43, 39, 43, 46, 0.95, '|');
    // One WTC: tall chamfered triangles
    shape(
      (x, y) => {
        if (y > 37) return;
        const h = 5.6 - 2 * (y / 37),
          u = (x - 94) / h;
        if (Math.abs(u) > 1) return;
        const m = y / 37;
        const e = Math.abs(u) < 1 - m;
        if (Math.abs(Math.abs(u) - (1 - m)) < 0.09) return 0.98;
        return e ? (u < 0 ? 0.62 : 0.5) : u < 0 ? 0.8 : 0.24;
      },
      1,
      86,
      102,
    );
    line(94, 37, 94, 47, 0.95, '|');
    box(86, 6, 0, 17, { d: 0.9 });
    box(103, 6, 0, 20, { d: 0.85, band: 1 });
    box(70, 6, 0, 16, { d: 0.9 });
    box(53, 5, 0, 13, { d: 0.9 });
    box(33, 6, 0, 17, { d: 0.8 });
    box(27, 6, 0, 11, { d: 0.8 });
    // Brooklyn Bridge
    const deck = 8,
      T = [115, 134];
    shape(
      (x, y) => {
        if (x > 104 && y < deck + 11) return 0;
      },
      1,
      105.5,
      W,
    );
    s.back(3, 7, 106, W, 0.22);
    line(104, deck, W, deck, 0.95, '=');
    line(104, deck - 1, W, deck - 1, 0.5, '-');
    const cab = (x) => {
      const a = T[0],
        b = T[1],
        top = 20;
      if (x < a) return deck + (top - deck) * Math.pow(Math.max(0, 1 - (a - x) / 12), 1.6);
      if (x < b) {
        const u = ((x - a) / (b - a)) * 2 - 1;
        return deck + 1 + (top - deck - 1) * u * u;
      }
      return deck + (top - deck) * Math.pow(Math.max(0, 1 - (x - b) / 12), 1.6);
    };
    for (let x = 104; x < W; x += 0.3) {
      const y = cab(x),
        sl = (cab(x + 0.3) - cab(x - 0.3)) / 0.6;
      if (Math.floor(x / 0.6) % 3 === 0) line(x, deck + 1, x, y, 0.38, ':');
    }
    for (let x = 104; x < W; x += 0.3) {
      const y = cab(x),
        sl = (cab(x + 0.3) - cab(x - 0.3)) / 0.6;
      put(Math.floor(x / 0.6), Math.floor(y), Math.abs(sl) < 0.35 ? '-' : sl > 0 ? '/' : '\\', 0.9);
    }
    for (const t of T)
      shape(
        (x, y) => {
          const u = Math.abs(x - t);
          if (u > 4 || y > 21.5) return;
          if (y > 20.5) return 0.95;
          const a = Math.abs(u - 1.8);
          if (y > deck + 1 && y < 17.5 && a < 0.95 * (y < 14.5 ? 1 : Math.sqrt(Math.max(0, (17.5 - y) / 3)))) return 0;
          return (x < t + 1 ? 0.8 : 0.42) * (Math.floor(y) % 2 ? 1 : 0.8);
        },
        1,
        t - 4,
        t + 4,
      );
    // Liberty
    const X = 13;
    box(X, 13, 0, 3, { band: 1, d: 0.8 });
    poly(
      [
        [X - 4.2, 3],
        [X + 4.2, 3],
        [X + 3, 11],
        [X - 3, 11],
      ],
      (x, y) => (x < X + 0.8 ? 0.72 : 0.3) * (Math.floor(y) % 3 ? 1 : 0.6),
    );
    box(X, 7, 11, 12);
    poly(
      [
        [X - 3, 12],
        [X + 3, 12],
        [X + 2.3, 20],
        [X + 1.7, 24],
        [X - 1.7, 24],
        [X - 2.2, 19],
      ],
      (x, y, c) => (x < X + 0.7 ? 0.9 : 0.4) * (c % 2 ? 1 : 0.68),
    );
    ell(X, 25.6, 1.25, 1.6, 0.88);
    for (const a of [-1.15, -0.6, 0, 0.6, 1.15])
      line(X + Math.sin(a) * 1.4, 26.6 + Math.cos(a) * 0.6, X + Math.sin(a) * 3, 26.8 + Math.cos(a) * 2.2, 0.9);
    poly(
      [
        [X - 1.4, 23.6],
        [X - 2.6, 22.6],
        [X - 4.4, 30],
        [X - 3.3, 30.4],
      ],
      0.85,
    );
    box(X - 3.9, 2.4, 30, 31, { split: 1 });
    ell(X - 3.9, 32.4, 0.9, 1.5, 0.99);
    poly(
      [
        [X + 1.4, 19.4],
        [X + 3.7, 20.4],
        [X + 3.3, 16.4],
        [X + 1.2, 16],
      ],
      0.55,
    );
    return s;
  }

  function la() {
    const s = scene(21),
      { box, poly, line, ell, shape, put } = s;
    // hills
    const hill = (x) =>
      11 +
      7 * Math.sin(x * 0.045 + 0.5) +
      3 * Math.sin(x * 0.11 + 1.2) +
      1.2 * Math.sin(x * 0.31) +
      9 * Math.exp(-Math.pow((x - 41) / 17, 2));
    shape((x, y) => {
      const h = hill(x);
      if (y > h) return;
      const g = (hill(x + 1) - hill(x - 1)) / 2;
      const e = h - y;
      return e < 1 ? 0.62 : Math.max(0.03, 0.26 + g * 0.35 - e * 0.02 + 0.06 * Math.sin(x * 1.7 + y * 2.3));
    }, 0.62);
    sign(s, 44, 14);
    // Griffith observatory on the right hill
    const gx = 123,
      gy = Math.floor(hill(gx)) + 0;
    box(gx, 17, gy - 1, gy + 2, { s: 3 });
    box(gx, 7, gy + 1, gy + 4, { s: 3 });
    ell(gx, gy + 4, 3.1, 3.4, (u, v) => 0.95 - 0.6 * Math.max(0, u * 0.8 + 0.15), 1, true);
    for (const q of [-7.4, 7.4]) ell(gx + q, gy + 2, 1.8, 2, (u) => 0.9 - 0.5 * Math.max(0, u), 1, true);
    // downtown
    const env = (u) => Math.max(0.3, 1 - Math.pow(Math.abs(u - 0.54) / 0.24, 2));
    s.back(13, 24, 51, 101, 0.4, env);
    box(58, 7, 0, 17, { d: 0.8, band: 1 });
    box(96, 7, 0, 17, { d: 0.8 });
    box(101, 6, 0, 11, { d: 0.75, band: 1 });
    box(52, 6, 0, 11, { d: 0.75 });
    box(66, 8, 0, 26, { d: 0.9, s: 3 }); // Aon
    // Wilshire Grand: curved sail crown and spire
    shape(
      (x, y) => {
        const u = (x - 75.5) / 4.6;
        if (Math.abs(u) > 1) return;
        const h = 33 + 4 * Math.sqrt(Math.max(0, 1 - Math.pow((u + 1) / 2 - 0.0, 2)));
        if (y > h) return;
        if (h - y < 1) return 0.98;
        return (u < 0.35 ? 0.78 - 0.12 * u : 0.3) * (Math.floor(y) % 2 ? 1 : 0.62);
      },
      1,
      70,
      81,
    );
    line(72, 37, 72, 45, 0.95, '|');
    // US Bank Tower: stepped round tower with a crown
    for (const [w, a, b] of [
      [11.4, 0, 24],
      [9.4, 24, 31],
      [7.4, 31, 35],
    ])
      shape(
        (x, y, c, r) => {
          const u = (x - 87.5) / (w / 2);
          if (Math.abs(u) > 1 || y < a || y > b) return;
          if (b - y < 1) return 0.95;
          return (0.88 * Math.sqrt(1 - u * u * 0.8) - Math.max(0, u) * 0.5 + 0.05) * (c % 3 ? 1 : 0.6);
        },
        1,
        80,
        95,
      );
    for (let k = -5; k <= 5; k++) put(Math.floor(87.5 / CW) + k, 35, k % 2 ? '|' : '#', 0.95);
    // City Hall
    box(105, 15, 0, 6);
    box(105, 7.6, 6, 20, { s: 3 });
    box(105, 5.6, 20, 23, { s: 2 });
    poly(
      [
        [102.4, 23],
        [107.6, 23],
        [105.5, 28],
        [104.5, 28],
      ],
      (x, y) => (x < 105.3 ? 0.95 : 0.4) * (Math.floor(y) % 2 ? 1 : 0.7),
    );
    line(105, 28, 105, 30, 0.95, '|');
    // street palms
    palm(s, 9, 33, 2, 1.15);
    palm(s, 19, 24, -1.5, 0.95);
    palm(s, 28, 10, 1.2, 0.65);
    palm(s, 134, 29, -2.5, 1.1);
    palm(s, 47, 8, -1, 0.55);
    return s;
  }

  function mumbai() {
    const s = scene(5),
      { box, poly, line, ell, shape, put } = s;
    s.back(10, 25, 52, W, 0.24);
    s.back(6, 15, 56, W, 0.36);
    // twin towers and stacked tower behind
    for (const x of [96, 102.5]) {
      box(x, 5, 0, 31, { d: 0.6, grid: 1 });
      poly(
        [
          [x - 2.5, 31],
          [x + 2.5, 31],
          [x, 36],
        ],
        (X) => (X < x + 0.4 ? 0.85 : 0.35),
        0.7,
      );
    }
    [
      [0, 7],
      [8, 13],
      [14, 20],
      [21, 26],
      [27, 32],
    ].forEach(([a, b], i) => box(132 + (i % 2 ? 0.8 : -0.6), 9 - (i % 3) * 1.4, a, b, { d: 0.6, band: 1 }));
    // sea link: two pylons, cable fans
    const deck = 8,
      P = [17, 42];
    line(0, deck, 58, deck, 0.98, '=');
    line(0, deck - 1, 58, deck - 1, 0.6, '-');
    for (let x = 3; x < 56; x += 6.5)
      if (P.every((p) => Math.abs(p - x) > 3)) for (let y = 0; y < deck - 1; y++) put(Math.floor(x / CW), y, '|', 0.55);
    for (const p of P) {
      for (let i = 1; i <= 9; i++)
        for (const d of [-1, 1]) {
          const x = p + d * (1.5 + i * 1.13);
          line(p, 18 + i * 2, x, deck + 1, 0.34 + 0.03 * i);
        }
      for (const d of [-1, 1])
        for (let y = 0; y < 39; y += 0.4) {
          const o = y < deck ? 1.6 + y * 0.22 : 3.4 * (1 - (y - deck) / 31);
          for (let k = 0; k < 2; k++)
            put(Math.floor((p + d * o) / CW) + k * (d > 0 ? 1 : -1) * 0 + k, Math.floor(y), d < 0 ? '#' : '%', d < 0 ? 1 : 0.75);
        }
    }
    // Taj Mahal Palace
    const tx = 113;
    box(tx, 40, 0, 11, { s: 3, split: 0.8 });
    for (let c = Math.floor((tx - 20) / CW); c < (tx + 20) / CW; c++)
      for (const y of [3, 6, 9]) if (c % 3 === 1) put(c, y, '', 0);
    box(tx, 9, 11, 15, { s: 3 });
    ell(
      tx,
      15,
      4.7,
      7.6,
      (u, v) => 0.98 - 0.62 * Math.max(0, u * 0.75 + 0.2) - (Math.abs(Math.sin(u * 7)) < 0.25 ? 0.25 : 0),
      1,
      true,
    );
    line(tx, 22, tx, 26, 0.95, '|');
    for (const q of [-18.4, -9.4, 9.4, 18.4]) {
      box(tx + q, 3.8, 11, 13.5, { s: 3 });
      ell(tx + q, 13.5, 2.1, 3.2, (u) => 0.95 - 0.55 * Math.max(0, u + 0.1), 1, true);
      line(tx + q, 16.5, tx + q, 18.4, 0.9, '|');
    }
    gateway(s, 79);
    return s;
  }
  window.siteSkylines = { C, R, ny, la, mumbai, props };
})();
