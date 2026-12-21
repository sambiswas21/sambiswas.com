// Private workspaces behind the three city names.
//
// How private is this? The site is static and its code is public, so nothing
// here can stop someone reading the code. What protects the notes is that they
// are ENCRYPTED with a key derived from the password (PBKDF2 + AES-GCM) and
// stored only in this browser (localStorage). The password itself is never
// stored; the code only holds a check value derived from it with 250,000
// rounds of hashing, so guessing is slow. Notes do not sync between devices.
(function () {
  var SALT = 'sambiswas.com/workspaces/v1';
  var CHECK = '58ab360ba4aa3b4cbe43bf6cb35e1ff975ba7d99567a573cad451b6bf8ed7652';
  var ROUNDS = 250000;
  var NAMES = { mumbai: 'personal', la: 'school', ny: 'work' };

  var $ = function (id) { return document.getElementById(id); };
  var ws = $('ws'), lock = $('wsLock'), book = $('wsBook'), form = $('wsForm'), pass = $('wsPass'),
      title = $('wsTitle'), busy = false,
      dateForm = $('wsDateForm'), dateIn = $('wsDate'), dateText = $('wsDateText'),
      prev = $('wsPrev'), next = $('wsNext'), count = $('wsCount'),
      add = $('wsAdd'), input = $('wsNew'), list = $('wsList');
  var enc = new TextEncoder(), dec = new TextDecoder();
  var key = null, current = null, pages = [], page = 0, items = [], opener = null;

  function hex(buf) { return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
  function b64(buf) { return btoa(String.fromCharCode.apply(null, new Uint8Array(buf))); }
  function unb64(s) { return Uint8Array.from(atob(s), function (c) { return c.charCodeAt(0); }); }

  async function derive(pw) {
    var base = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits', 'deriveKey']);
    var bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode(SALT + '/verify'), iterations: ROUNDS, hash: 'SHA-256' }, base, 256);
    if (hex(bits) !== CHECK) return null;
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: enc.encode(SALT + '/key'), iterations: ROUNDS, hash: 'SHA-256' },
      base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }

  function store(name) { return 'ws:' + name; }
  async function load(name) {
    var raw = null;
    try { raw = localStorage.getItem(store(name)); } catch (e) {}
    var fresh = [{ date: '', items: [] }];
    if (!raw) return fresh;
    try {
      var o = JSON.parse(raw);
      var pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(o.iv) }, key, unb64(o.ct));
      var data = JSON.parse(dec.decode(pt));
      if (Array.isArray(data)) return [{ date: '', items: data }];   // older single-list format
      return data.pages && data.pages.length ? data.pages : fresh;
    } catch (e) { return fresh; }
  }
  async function save() {
    var iv = crypto.getRandomValues(new Uint8Array(12));
    var ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, enc.encode(JSON.stringify({ pages: pages })));
    try { localStorage.setItem(store(current), JSON.stringify({ iv: b64(iv), ct: b64(ct) })); } catch (e) {}
  }

  // One line per item: checkbox, the sentence, and a small × at the right edge.
  function render() {
    list.textContent = '';
    items.forEach(function (it, i) {
      var li = document.createElement('li');
      if (it.state === 'done') li.className = 'done';
      var cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = it.state === 'done';
      cb.setAttribute('aria-label', 'done: ' + it.text);
      cb.addEventListener('change', function () { it.state = cb.checked ? 'done' : 'open'; render(); save(); });
      var t = document.createElement('span'); t.className = 'txt'; t.textContent = it.text; t.title = it.text;
      var del = document.createElement('button'); del.type = 'button'; del.className = 'del'; del.textContent = '×';
      del.setAttribute('aria-label', 'delete: ' + it.text);
      del.addEventListener('click', function () { items.splice(i, 1); render(); save(); input.focus(); });
      li.appendChild(cb); li.appendChild(t); li.appendChild(del);
      list.appendChild(li);
    });
  }

  // ----- dated pages -----
  function blank(pg) { return !pg.date && !pg.items.length; }
  function showPage() {
    var pg = pages[page]; items = pg.items;
    if (pg.date) { dateText.textContent = pg.date; dateText.hidden = false; dateIn.hidden = true; }
    else { dateIn.value = ''; dateIn.hidden = false; dateText.hidden = true; }
    count.textContent = pages.length > 1 ? (page + 1) + ' / ' + pages.length : '';
    prev.disabled = page === 0;
    next.disabled = page === pages.length - 1 && blank(pg);   // nothing to flip to, and nothing to start a new page from
    render();
  }
  function go(to) {
    // An untouched page is dropped when you flip away from it.
    if (blank(pages[page]) && pages.length > 1) { pages.splice(page, 1); if (to > page) to--; }
    if (to >= pages.length) pages.push({ date: '', items: [] });
    page = Math.max(0, Math.min(to, pages.length - 1));
    showPage(); save();
  }
  prev.addEventListener('click', function () { go(page - 1); });
  next.addEventListener('click', function () { go(page + 1); });

  // Accepts 12/21/26, 12 21 26, 12-21-26 or 122126; stores MM/DD/YY.
  function parseDate(v) {
    var d = v.replace(/\D/g, '');
    if (d.length !== 6) return null;
    var m = +d.slice(0, 2), day = +d.slice(2, 4);
    if (m < 1 || m > 12 || day < 1 || day > 31) return null;
    return d.slice(0, 2) + '/' + d.slice(2, 4) + '/' + d.slice(4, 6);
  }
  dateForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var v = parseDate(dateIn.value);
    if (!v) { dateIn.select(); return; }
    pages[page].date = v; showPage(); save(); input.focus();
  });
  dateText.addEventListener('click', function () {
    dateIn.value = pages[page].date; dateText.hidden = true; dateIn.hidden = false; dateIn.focus(); dateIn.select();
  });
  dateIn.addEventListener('blur', function () {
    if (pages[page] && pages[page].date && !dateIn.hidden) showPage();   // leave an edit untouched: show the saved date again
  });

  async function openBook(name) {
    current = name; title.textContent = NAMES[name];
    pages = await load(name);
    page = pages.length - 1;
    lock.hidden = true; book.hidden = false; showPage(); input.focus();
  }

  function show(name, btn) {
    opener = btn; current = name;
    ws.hidden = false; document.body.style.overflow = 'hidden';
    pass.value = '';
    book.hidden = true; lock.hidden = false; pass.focus();
  }
  function hide() {
    // Closing locks everything again: the key and the notes are dropped from
    // memory, so every city click asks for the password afresh.
    key = null; items = []; pages = []; page = 0; current = null; list.textContent = ''; input.value = '';
    book.hidden = true;
    ws.hidden = true; document.body.style.overflow = ''; pass.value = '';
    if (opener) opener.focus();
  }

  Array.prototype.forEach.call(document.querySelectorAll('.city'), function (b) {
    b.addEventListener('click', function () { show(b.dataset.ws, b); });
  });
  Array.prototype.forEach.call(ws.querySelectorAll('[data-close]'), function (b) { b.addEventListener('click', hide); });
  ws.addEventListener('keydown', function (e) { if (e.key === 'Escape') hide(); });
  ws.addEventListener('pointerdown', function (e) { if (e.target === ws || e.target === lock) hide(); });

  // Enter submits. Nothing is ever shown on the lock screen except the field:
  // an empty or wrong password just clears quietly.
  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    if (busy || !pass.value || !window.crypto || !crypto.subtle) return;
    busy = true;
    var k = await derive(pass.value);
    busy = false; pass.value = '';
    if (!k) { pass.focus(); return; }
    key = k;
    openBook(current);
  });

  add.addEventListener('submit', function (e) {
    e.preventDefault();
    var v = input.value.trim(); if (!v) return;
    items.push({ text: v, state: 'open', at: Date.now() });
    input.value = ''; showPage(); save();
  });
})();
