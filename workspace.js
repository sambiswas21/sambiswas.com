// Private workspaces behind the three city names.
//
// How private is this? The site is static and its code is public, so nothing
// here can stop someone reading the code. What protects the notes is that they
// are ENCRYPTED with a key derived from the password (PBKDF2 + AES-GCM) and
// stored only in this browser (localStorage). The password itself is never
// stored; the code only holds a check value derived from it with 250,000
// rounds of hashing, so guessing is slow.
//
// Sync: when SYNC is set, each notebook's encrypted copy is also kept on a
// small server (sync/worker.js), so every device sees the same notes. The
// server only ever holds the encrypted copy; the newest copy wins.
(function () {
  var SALT = 'sambiswas.com/workspaces/v1';
  var CHECK = '58ab360ba4aa3b4cbe43bf6cb35e1ff975ba7d99567a573cad451b6bf8ed7652';
  var ROUNDS = 250000;
  var NAMES = { mumbai: 'personal', la: 'school', ny: 'work' };
  var SYNC = 'https://notes.4swvcfr6h8.workers.dev';

  var $ = function (id) { return document.getElementById(id); };
  var ws = $('ws'), lock = $('wsLock'), book = $('wsBook'), form = $('wsForm'), pass = $('wsPass'),
      title = $('wsTitle'), busy = false,
      dateForm = $('wsDateForm'), dateIn = $('wsDate'), ghost = $('wsDateGhost'), dateBox = ghost.parentNode, dateText = $('wsDateText'),
      prev = $('wsPrev'), next = $('wsNext'), count = $('wsCount'),
      add = $('wsAdd'), input = $('wsNew'), list = $('wsList');
  var enc = new TextEncoder(), dec = new TextDecoder();
  var key = null, tok = null, current = null, pages = [], page = 0, items = [], opener = null;

  function hex(buf) { return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
  function b64(buf) { return btoa(String.fromCharCode.apply(null, new Uint8Array(buf))); }
  function unb64(s) { return Uint8Array.from(atob(s), function (c) { return c.charCodeAt(0); }); }

  // The three values made from the password (check, sync token, key) are
  // worked out at the same time rather than one after another, so unlocking
  // costs one round of hashing, not three.
  async function derive(pw) {
    var base = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits', 'deriveKey']);
    var p = function (suffix) { return { name: 'PBKDF2', salt: enc.encode(SALT + suffix), iterations: ROUNDS, hash: 'SHA-256' }; };
    var r = await Promise.all([
      crypto.subtle.deriveBits(p('/verify'), base, 256),
      SYNC ? crypto.subtle.deriveBits(p('/sync'), base, 256) : null,
      crypto.subtle.deriveKey(p('/key'), base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
    ]);
    if (hex(r[0]) !== CHECK) return null;
    if (r[1]) tok = hex(r[1]);
    return r[2];
  }

  function store(name) { return 'ws:' + name; }
  function local(name) {
    try { var o = JSON.parse(localStorage.getItem(store(name))); return o && o.ct ? o : null; } catch (e) { return null; }
  }

  // ----- sync -----
  function remote(method, name, body, token) {
    token = token || tok;
    if (!SYNC || !token) return Promise.resolve(null);
    var ctl = window.AbortController ? new AbortController() : null;
    var timer = ctl && setTimeout(function () { ctl.abort(); }, 5000);
    return fetch(SYNC.replace(/\/$/, '') + '/' + name, {
      method: method, body: body, keepalive: method === 'PUT', signal: ctl && ctl.signal,
      headers: { 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json' }
    }).then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; })
      .finally(function () { clearTimeout(timer); });
  }
  var pending = null, pushTimer = 0;
  function push(name, blob) {
    if (!SYNC || !tok) return;
    pending = { name: name, blob: blob, tok: tok };
    clearTimeout(pushTimer); pushTimer = setTimeout(flush, 800);
  }
  function flush() {
    clearTimeout(pushTimer);
    if (!pending) return;
    var p = pending; pending = null;
    remote('PUT', p.name, JSON.stringify(p.blob), p.tok).then(function (r) { if (!r) markUnsynced(p.name); });
  }
  function markUnsynced(name) { try { localStorage.setItem('ws-dirty:' + name, '1'); } catch (e) {} }
  window.addEventListener('pagehide', flush);

  // Opening shows this device's copy at once; the server is asked in the
  // background and its copy replaces the page only if it is newer.
  var fresh = function () { return [{ date: '', items: [] }]; };
  async function decode(o) {
    if (!o) return fresh();
    try {
      var pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(o.iv) }, key, unb64(o.ct));
      var data = JSON.parse(dec.decode(pt));
      if (Array.isArray(data)) return [{ date: '', items: data }];   // older single-list format
      return data.pages && data.pages.length ? data.pages : fresh();
    } catch (e) { return fresh(); }
  }
  function load(name) { return decode(local(name)); }
  var edits = 0;
  async function syncIn(name) {
    var before = edits, mine = local(name), theirs = await remote('GET', name);
    if (current !== name || !key) return;
    var dirty = false; try { dirty = !!localStorage.getItem('ws-dirty:' + name); localStorage.removeItem('ws-dirty:' + name); } catch (e) {}
    if (theirs && theirs.ct && (!mine || (theirs.t || 0) > (mine.t || 0))) {
      if (edits !== before) return;                 // you already changed something here; keep it
      try { localStorage.setItem(store(name), JSON.stringify(theirs)); } catch (e) {}
      var got = await decode(theirs);
      if (current !== name || !key || edits !== before) return;
      var a = document.activeElement;
      if (a && a.classList && a.classList.contains('txt-edit')) return;
      pages = got; page = pages.length - 1; showPage();
    } else if (mine && (dirty || !theirs || (mine.t || 0) > (theirs.t || 0))) {
      push(name, mine);                             // this device has changes the server missed
    }
  }
  async function save() {
    var name = current; edits++;
    var iv = crypto.getRandomValues(new Uint8Array(12));
    var ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, enc.encode(JSON.stringify({ pages: pages })));
    var blob = { iv: b64(iv), ct: b64(ct), t: Date.now() };
    try { localStorage.setItem(store(name), JSON.stringify(blob)); } catch (e) {}
    push(name, blob);
  }

  // One line per item: checkbox, the sentence, and a small × at the right edge.
  // Double-click (or double-tap) a sentence to edit it; drag a line to move it.
  var lastTap = { it: null, at: 0 }, dragged = false;
  function render() {
    list.textContent = '';
    items.forEach(function (it, i) {
      var li = document.createElement('li');
      li.dataset.i = i;
      if (it.state === 'done') li.className = 'done';
      var cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = it.state === 'done';
      cb.setAttribute('aria-label', 'done: ' + it.text);
      cb.addEventListener('change', function () { it.state = cb.checked ? 'done' : 'open'; render(); save(); });
      var t = document.createElement('span'); t.className = 'txt'; t.textContent = it.text; t.title = it.text;
      t.addEventListener('click', function () {
        if (dragged) return;
        var now = Date.now();
        if (lastTap.it === it && now - lastTap.at < 400) { lastTap.it = null; edit(li, t, it); }
        else { lastTap.it = it; lastTap.at = now; }
      });
      var del = document.createElement('button'); del.type = 'button'; del.className = 'del'; del.textContent = '×';
      del.setAttribute('aria-label', 'delete: ' + it.text);
      del.addEventListener('click', function () { items.splice(i, 1); render(); save(); input.focus(); });
      li.appendChild(cb); li.appendChild(t); li.appendChild(del);
      list.appendChild(li);
    });
  }

  // ----- edit a line in place -----
  function edit(li, t, it) {
    var f = document.createElement('input');
    f.className = 'txt-edit'; f.value = it.text; f.setAttribute('aria-label', 'edit line');
    f.setAttribute('enterkeyhint', 'done');
    var done = false;
    function finish(keep) {
      if (done) return; done = true;
      var v = f.value.trim();
      if (keep && v && v !== it.text) { it.text = v; save(); }
      render();
    }
    f.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); finish(true); input.focus(); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); }
    });
    f.addEventListener('blur', function () { finish(true); });
    li.replaceChild(f, t); f.focus();
    var n = f.value.length; f.setSelectionRange(n, n);
  }

  // ----- drag to reorder -----
  // Mouse: press on a line and move. Touch: press and hold for a moment, then
  // move (so ordinary swipes still scroll the page). The line snaps from one
  // ruled line to the next as it moves.
  var drag = null;
  list.addEventListener('pointerdown', function (e) {
    var li = e.target.closest && e.target.closest('li');
    if (!li || e.button > 0 || e.target.closest('input, button')) return;
    dragged = false;
    drag = { li: li, id: e.pointerId, y0: e.clientY, on: false, touch: e.pointerType !== 'mouse', timer: 0 };
    if (drag.touch) drag.timer = setTimeout(function () { if (drag) start(); }, 350);
  });
  function start() {
    drag.on = true; dragged = true;
    drag.li.classList.add('dragging'); list.classList.add('sorting');
    try { list.setPointerCapture(drag.id); } catch (err) {}
  }
  list.addEventListener('pointermove', function (e) {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.on) {
      var moved = Math.abs(e.clientY - drag.y0);
      if (drag.touch) { if (moved > 8) { clearTimeout(drag.timer); drag = null; } return; }
      if (moved < 6) return;
      start();
    }
    e.preventDefault();
    var rows = list.children, li = drag.li;
    for (var k = 0; k < rows.length; k++) {
      var r = rows[k]; if (r === li) continue;
      var box = r.getBoundingClientRect(), mid = box.top + box.height / 2;
      var before = li.compareDocumentPosition(r) & Node.DOCUMENT_POSITION_PRECEDING;
      if (before && e.clientY < mid) { list.insertBefore(li, r); break; }
      if (!before && e.clientY > mid) { list.insertBefore(li, r.nextSibling); }
    }
    // keep the dragged line in view when the page is long
    var sheet = list.parentNode, sb = sheet.getBoundingClientRect();
    if (e.clientY < sb.top + 30) sheet.scrollTop -= 8; else if (e.clientY > sb.bottom - 30) sheet.scrollTop += 8;
  });
  // A held touch must not scroll the sheet while a line is being moved.
  list.addEventListener('touchmove', function (e) { if (drag && drag.on) e.preventDefault(); }, { passive: false });
  list.addEventListener('contextmenu', function (e) { if (drag) e.preventDefault(); });
  function drop() {
    if (!drag) return;
    clearTimeout(drag.timer);
    var was = drag.on; drag.li.classList.remove('dragging'); list.classList.remove('sorting'); drag = null;
    if (!was) return;
    var order = Array.prototype.map.call(list.children, function (r) { return items[+r.dataset.i]; });
    var changed = order.some(function (it, k) { return it !== items[k]; });
    items.length = 0; Array.prototype.push.apply(items, order);
    render(); if (changed) save();
    setTimeout(function () { dragged = false; }, 0);
  }
  list.addEventListener('pointerup', drop);
  list.addEventListener('pointercancel', drop);

  // ----- auto-lock -----
  // The notebook closes itself after 5 idle minutes, including time spent in
  // another tab or with the laptop asleep.
  var IDLE = 5 * 60 * 1000, lastActive = 0, idleTimer = 0;
  function touch() { lastActive = Date.now(); }
  ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(function (t) { ws.addEventListener(t, touch, { passive: true }); });
  function checkIdle() { if (key && Date.now() - lastActive > IDLE) hide(); }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) checkIdle(); });

  // ----- dated pages -----
  function blank(pg) { return !pg.date && !pg.items.length; }
  function showPage() {
    var pg = pages[page]; items = pg.items;
    if (pg.date) { dateText.textContent = pg.date; dateText.hidden = false; dateBox.hidden = true; }
    else { dateIn.value = today(); paintGhost(); dateBox.hidden = false; dateText.hidden = true; }   // a new page starts on today's date
    count.textContent = pages.length > 1 ? (page + 1) + ' / ' + pages.length : '';
    prev.disabled = page === 0;
    next.disabled = page === pages.length - 1 && blank(pg);   // nothing to flip to, and nothing to start a new page from
    render();
    if (contactsOn) showCompany();   // the contacts view owns the pager while it is open
  }
  function today() {
    var d = new Date(), two = function (n) { return ('0' + n).slice(-2); };
    return two(d.getMonth() + 1) + '/' + two(d.getDate()) + '/' + two(d.getFullYear() % 100);
  }

  // Flipping turns the page: the old one slides off to the side and fades,
  // the next one comes in from the other side.
  var sheetEl = list.parentNode, turning = false;
  function animateTurn(els, dir, swap) {
    if (!els[0].animate || matchMedia('(prefers-reduced-motion: reduce)').matches) { swap(); return; }
    turning = true;
    var out = els.map(function (el) {
      return el.animate([{ transform: 'none', opacity: 1 },
        { transform: 'translateX(' + (-dir * 40) + 'px) rotateY(' + (dir * 8) + 'deg)', opacity: 0 }],
        { duration: 160, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' });
    });
    out[out.length - 1].onfinish = function () {
      swap();
      els.forEach(function (el, k) {
        out[k].cancel();
        el.animate([{ transform: 'translateX(' + (dir * 40) + 'px) rotateY(' + (-dir * 8) + 'deg)', opacity: 0 },
          { transform: 'none', opacity: 1 }], { duration: 240, easing: 'cubic-bezier(0,0,.2,1)' });
      });
      turning = false;
    };
  }
  function turn(to) {
    if (contactsOn) { cturn(to); return; }
    if (turning || to === page || (to < page && prev.disabled) || (to > page && next.disabled)) return;
    animateTurn([dateForm, sheetEl], to > page ? 1 : -1, function () { go(to); });
  }
  function go(to) {
    // An untouched page is dropped when you flip away from it.
    if (blank(pages[page]) && pages.length > 1) { pages.splice(page, 1); if (to > page) to--; }
    if (to >= pages.length) pages.push({ date: '', items: [] });
    page = Math.max(0, Math.min(to, pages.length - 1));
    showPage(); save();
  }
  prev.addEventListener('click', function () { if (!contactsOn) turn(page - 1); });
  next.addEventListener('click', function () { if (!contactsOn) turn(page + 1); });

  // Keyboard: left/right arrows flip pages (unless you are typing in a line
  // that has text), Esc goes back to the homepage.
  ws.addEventListener('keydown', function (e) {
    if (book.hidden || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return;
    var a = document.activeElement;
    if (a && a.tagName === 'INPUT' && a.type !== 'checkbox' && a.value && a !== dateIn) return;
    if (a === dateIn && a.value && a.value !== today()) return;
    e.preventDefault();
    turn((contactsOn ? cpage : page) + (e.key === 'ArrowRight' ? 1 : -1));
  });
  prev.addEventListener('click', function () { if (contactsOn) cturn(cpage - 1); }, true);
  next.addEventListener('click', function () { if (contactsOn) cturn(cpage + 1); }, true);

  // ----- contacts (work notebook) -----
  // A live view of the "Outreach contacts" Google Sheet: one page per company,
  // rows of name / position / email. The sync server fetches the sheet only
  // for an unlocked session; it refreshes every 30 seconds while open.
  var contactsOn = false, cpage = 0, companies = [], cTimer = 0, lastRows = '';
  var cSwitch = $('wsSwitch'), cCompany = $('wsCompany'), cTable = $('wsTable');
  function buildCompanies(rows) {
    var head = (rows[0] || []).map(function (h) { return String(h).trim().toLowerCase(); });
    var col = function (n, d) { var i = head.indexOf(n); return i < 0 ? d : i; };
    var ci = col('company', 0), ni = col('name', 1), pi = col('position', 2), ei = col('email', 3);
    var by = {};
    rows.slice(1).forEach(function (r) {
      var c = String(r[ci] || '').trim(), n = String(r[ni] || '').trim();
      if (!c && !n) return;
      c = c || '—';
      (by[c] = by[c] || []).push({ name: n, pos: String(r[pi] || '').trim(), email: String(r[ei] || '').trim() });
    });
    return Object.keys(by).sort(function (a, b) { return a.localeCompare(b, undefined, { sensitivity: 'base' }); })
      .map(function (c) { return { name: c, people: by[c].sort(function (a, b) { return a.name.localeCompare(b.name); }) }; });
  }
  function showCompany() {
    cTable.textContent = '';
    var co = companies[cpage];
    cCompany.textContent = co ? co.name : (lastRows ? 'no contacts yet' : '');
    count.textContent = companies.length > 1 ? (cpage + 1) + ' / ' + companies.length : '';
    prev.disabled = cpage <= 0; next.disabled = cpage >= companies.length - 1;
    if (!co) return;
    co.people.forEach(function (p) {
      var row = document.createElement('div'); row.className = 'ws-row-c';
      var n = document.createElement('span'); n.className = 'c-name'; n.textContent = p.name; n.title = p.name;
      var r = document.createElement('span'); r.className = 'c-pos'; r.textContent = p.pos; r.title = p.pos;
      var e;
      if (p.email) { e = document.createElement('a'); e.href = 'mailto:' + p.email; e.textContent = p.email; }
      else e = document.createElement('span');
      e.className = 'c-mail'; e.title = p.email;
      row.appendChild(n); row.appendChild(r); row.appendChild(e);
      cTable.appendChild(row);
    });
  }
  function cturn(to) {
    if (turning || to === cpage || to < 0 || to >= companies.length) return;
    animateTurn([cCompany, sheetEl], to > cpage ? 1 : -1, function () { cpage = to; showCompany(); });
  }
  async function refreshContacts() {
    var r = await remote('GET', 'contacts');
    if (!contactsOn || !r || !r.rows) return;
    var key = JSON.stringify(r.rows);
    if (key === lastRows) return;
    var was = companies[cpage] && companies[cpage].name;
    lastRows = key; companies = buildCompanies(r.rows);
    var k = companies.findIndex(function (c) { return c.name === was; });
    cpage = k >= 0 ? k : Math.min(cpage, Math.max(0, companies.length - 1));
    showCompany();
  }
  function setContacts(on) {
    contactsOn = on;
    book.classList.toggle('contacts', on);
    cSwitch.textContent = on ? 'notes' : 'contacts';
    clearInterval(cTimer);
    if (on) {
      showCompany(); refreshContacts();
      cTimer = setInterval(refreshContacts, 30000);
    } else { showPage(); input.focus(); }
  }
  cSwitch.addEventListener('click', function () { if (!turning) setContacts(!contactsOn); });

  // Accepts 12/21/26, 12 21 26, 12-21-26 or 122126; stores MM/DD/YY.
  function parseDate(v) {
    var d = v.replace(/\D/g, '');
    if (d.length !== 6) return null;
    var m = +d.slice(0, 2), day = +d.slice(2, 4);
    if (m < 1 || m > 12 || day < 1 || day > 31) return null;
    return d.slice(0, 2) + '/' + d.slice(2, 4) + '/' + d.slice(4, 6);
  }
  // The mm/dd/yy guide stays put: slashes are fixed, digits fill the gaps,
  // and the faint remainder of the guide shows what is still to type.
  var MASK = 'mm/dd/yy';
  function paintGhost() {
    var v = dateIn.value;
    ghost.textContent = '';
    var hiddenPart = document.createElement('b'); hiddenPart.textContent = v;
    ghost.appendChild(hiddenPart);
    ghost.appendChild(document.createTextNode(MASK.slice(v.length)));
  }
  dateIn.addEventListener('focus', function () { dateIn.select(); });   // typing replaces the pre-filled date
  dateIn.addEventListener('input', function (e) {
    var d = dateIn.value.replace(/\D/g, '').slice(0, 6);
    var adding = !(e.inputType && e.inputType.indexOf('delete') === 0);
    var out = d.slice(0, 2);
    if (d.length > 2 || (adding && d.length === 2)) out += '/';
    out += d.slice(2, 4);
    if (d.length > 4 || (adding && d.length === 4)) out += '/';
    out += d.slice(4, 6);
    dateIn.value = out;
    paintGhost();
  });

  dateForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var v = parseDate(dateIn.value);
    if (!v) { dateIn.select(); return; }
    pages[page].date = v; showPage(); save(); input.focus();
  });
  dateText.addEventListener('click', function () {
    dateIn.value = pages[page].date; paintGhost(); dateText.hidden = true; dateBox.hidden = false; dateIn.focus(); dateIn.select();
  });
  dateIn.addEventListener('blur', function () {
    if (pages[page] && pages[page].date && !dateBox.hidden) showPage();   // leave an edit untouched: show the saved date again
  });

  // Link rails: shown only for the notebook they belong to, placed so each
  // row sits on one of the sheet's ruled lines, centred down the sheet.
  var rails = ws.querySelectorAll('.ws-rail'), sheet = list.parentNode;
  function placeRails() {
    var rows = Math.floor(sheet.clientHeight / 44);
    Array.prototype.forEach.call(rails, function (r) {
      if (r.hidden) return;
      var n = r.children.length;
      r.style.top = (sheet.offsetTop + Math.max(0, Math.round((rows - n) / 2)) * 44) + 'px';
    });
  }
  window.addEventListener('resize', placeRails);

  async function openBook(name) {
    current = name; title.textContent = NAMES[name];
    Array.prototype.forEach.call(rails, function (r) { r.hidden = r.dataset.for !== name; });
    cSwitch.hidden = !(name === 'ny' && SYNC); contactsOn = false; book.classList.remove('contacts'); cSwitch.textContent = 'contacts';
    pages = await load(name);
    page = pages.length - 1;
    lock.hidden = true; book.hidden = false; showPage(); placeRails(); input.focus();
    touch(); clearInterval(idleTimer); idleTimer = setInterval(checkIdle, 10000);
    syncIn(name);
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
    clearInterval(idleTimer); flush();
    clearInterval(cTimer); contactsOn = false; companies = []; lastRows = ''; cpage = 0; cTable.textContent = ''; book.classList.remove('contacts');
    key = null; tok = null; items = []; pages = []; page = 0; current = null; list.textContent = ''; input.value = '';
    book.hidden = true;
    ws.hidden = true; document.body.style.overflow = ''; pass.value = '';
    if (opener) opener.focus();
  }

  Array.prototype.forEach.call(document.querySelectorAll('.city'), function (b) {
    b.addEventListener('click', function () { show(b.dataset.ws, b); });
  });
  Array.prototype.forEach.call(ws.querySelectorAll('[data-close]'), function (b) { b.addEventListener('click', hide); });
  ws.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !e.defaultPrevented) hide(); });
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
    if (!pages[page].date) pages[page].date = parseDate(dateIn.value) || today();   // the first line fixes the page's date
    items.push({ text: v, state: 'open', at: Date.now() });
    input.value = ''; showPage(); save();
  });
})();
