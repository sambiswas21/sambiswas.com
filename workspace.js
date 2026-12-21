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
  var NAMES = { mumbai: 'mumbai · personal', la: 'los angeles · school', ny: 'new york · internship' };

  var $ = function (id) { return document.getElementById(id); };
  var ws = $('ws'), lock = $('wsLock'), book = $('wsBook'), form = $('wsForm'), pass = $('wsPass'),
      err = $('wsErr'), go = $('wsGo'), kicker = $('wsKicker'), title = $('wsTitle'),
      add = $('wsAdd'), input = $('wsNew'), list = $('wsList');
  var enc = new TextEncoder(), dec = new TextDecoder();
  var key = null, current = null, items = [], opener = null;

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
    if (!raw) return [];
    try {
      var o = JSON.parse(raw);
      var pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(o.iv) }, key, unb64(o.ct));
      return JSON.parse(dec.decode(pt));
    } catch (e) { return []; }
  }
  async function save() {
    var iv = crypto.getRandomValues(new Uint8Array(12));
    var ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, enc.encode(JSON.stringify(items)));
    try { localStorage.setItem(store(current), JSON.stringify({ iv: b64(iv), ct: b64(ct) })); } catch (e) {}
  }

  function render() {
    list.textContent = '';
    if (!items.length) {
      var e = document.createElement('li'); e.className = 'ws-empty'; e.textContent = 'nothing here yet.'; list.appendChild(e); return;
    }
    items.forEach(function (it, i) {
      var li = document.createElement('li');
      if (it.state === 'done') li.className = 'done';
      if (it.state === 'cancelled') li.className = 'cancelled';
      var cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = it.state === 'done';
      cb.setAttribute('aria-label', 'done: ' + it.text);
      cb.addEventListener('change', function () { it.state = cb.checked ? 'done' : 'open'; render(); save(); });
      var t = document.createElement('span'); t.className = 'txt'; t.textContent = it.text;
      var cx = document.createElement('button'); cx.type = 'button'; cx.className = 'act';
      cx.textContent = it.state === 'cancelled' ? 'undo' : 'cancel';
      cx.addEventListener('click', function () { it.state = it.state === 'cancelled' ? 'open' : 'cancelled'; render(); save(); });
      var del = document.createElement('button'); del.type = 'button'; del.className = 'act'; del.textContent = '×';
      del.setAttribute('aria-label', 'remove: ' + it.text);
      del.addEventListener('click', function () { items.splice(i, 1); render(); save(); });
      li.appendChild(cb); li.appendChild(t); li.appendChild(cx); li.appendChild(del);
      list.appendChild(li);
    });
  }

  async function openBook(name) {
    current = name; title.textContent = NAMES[name];
    items = await load(name);
    lock.hidden = true; book.hidden = false; render(); input.focus();
  }

  function show(name, btn) {
    opener = btn; current = name;
    ws.hidden = false; document.body.style.overflow = 'hidden';
    kicker.textContent = NAMES[name]; err.textContent = ''; pass.value = '';
    book.hidden = true; lock.hidden = false; pass.focus();
  }
  function hide() {
    // Closing locks everything again: the key and the notes are dropped from
    // memory, so every city click asks for the password afresh.
    key = null; items = []; current = null; list.textContent = ''; input.value = '';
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

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    if (!window.crypto || !crypto.subtle) { err.textContent = 'this needs the secure (https) version of the site.'; return; }
    go.disabled = true; err.textContent = 'checking…';
    var k = await derive(pass.value);
    go.disabled = false; pass.value = '';
    if (!k) { err.textContent = 'wrong password.'; pass.focus(); return; }
    key = k; err.textContent = '';
    openBook(current);
  });

  add.addEventListener('submit', function (e) {
    e.preventDefault();
    var v = input.value.trim(); if (!v) return;
    items.push({ text: v, state: 'open', at: Date.now() });
    input.value = ''; render(); save();
  });
})();
