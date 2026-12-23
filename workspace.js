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
  // A notebook holds its pages plus "extra": per-notebook settings such as the
  // work notebook's outreach statuses and email template.
  async function decode(o) {
    if (!o) return { pages: fresh(), extra: {} };
    try {
      var pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(o.iv) }, key, unb64(o.ct));
      var data = JSON.parse(dec.decode(pt));
      if (Array.isArray(data)) return { pages: [{ date: '', items: data }], extra: {} };   // older single-list format
      return { pages: data.pages && data.pages.length ? data.pages : fresh(), extra: data.extra || {} };
    } catch (e) { return { pages: fresh(), extra: {} }; }
  }
  var extra = {};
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
      pages = got.pages; extra = got.extra; page = pages.length - 1; showPage(); noteLoad(name);
    } else if (mine && (dirty || !theirs || (mine.t || 0) > (theirs.t || 0))) {
      push(name, mine);                             // this device has changes the server missed
    }
  }
  async function save() {
    var name = current; edits++;
    var iv = crypto.getRandomValues(new Uint8Array(12));
    var ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, enc.encode(JSON.stringify({ pages: pages, extra: extra })));
    var blob = { iv: b64(iv), ct: b64(ct), t: Date.now() };
    try { localStorage.setItem(store(name), JSON.stringify(blob)); } catch (e) {}
    push(name, blob);
    if (current === name) noteLoad(name);
  }
  // For the small knot at the bottom of the homepage (knot2.js): only two
  // counts per notebook, kept on this device: open lines, and lines carried
  // over three or more times. Never the lines themselves.
  function noteLoad(name) {
    if (!name || !pages) return;
    var open = 0, moves = {}, live = {};
    pages.forEach(function (pg) {
      pg.items.forEach(function (it) {
        if (it.moved) { if (it.cid) moves[it.cid] = (moves[it.cid] || 0) + 1; return; }
        if (it.state !== 'done') { open++; if (it.cid) live[it.cid] = 1; }
      });
    });
    var stale = Object.keys(live).filter(function (c) { return moves[c] >= 3; }).length;
    try { localStorage.setItem('ws-load:' + name, JSON.stringify({ open: open, stale: stale })); } catch (e) {}
    try { window.dispatchEvent(new Event('ws-load')); } catch (e) {}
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
      cb.addEventListener('change', function () { var st = cb.checked ? 'done' : 'open'; copies(it).forEach(function (c) { c.state = st; }); render(); save(); });
      var t = document.createElement('span'); t.className = 'txt'; t.textContent = it.text; t.title = it.text;
      t.addEventListener('click', function () {
        if (dragged) return;
        var now = Date.now();
        if (lastTap.it === it && now - lastTap.at < 400) { lastTap.it = null; edit(li, t, it); }
        else { lastTap.it = it; lastTap.at = now; }
      });
      var del = document.createElement('button'); del.type = 'button'; del.className = 'del'; del.textContent = '×';
      del.setAttribute('aria-label', 'delete: ' + it.text);
      del.addEventListener('click', function () { removeAll(it); render(); save(); input.focus(); });
      li.appendChild(cb); li.appendChild(t);
      if (it.moved) {
        li.classList.add('moved');
        var mv = document.createElement('span'); mv.className = 'mv'; mv.textContent = '→ ' + it.moved.slice(0, 5);
        mv.title = 'carried over to ' + it.moved; li.appendChild(mv);
      }
      li.appendChild(del);
      list.appendChild(li);
    });
  }

  // ----- carry over -----
  // Unticked lines on earlier dated pages of the main notebook (not days made
  // from the calendar) can be moved onto today's page in one click. The old
  // line stays, dimmed, with where it went; all copies share an id, so ticking,
  // editing or deleting any one of them does the same to every copy.
  var carryBtn = $('wsCarry');
  function rid() { return hex(crypto.getRandomValues(new Uint8Array(6))); }
  function sortable(d) { return d.slice(6) + d.slice(0, 2) + d.slice(3, 5); }
  function copies(it) {
    if (!it.cid) return [it];
    var out = []; pages.forEach(function (pg) { pg.items.forEach(function (x) { if (x.cid === it.cid) out.push(x); }); });
    return out;
  }
  function removeAll(it) {
    pages.forEach(function (pg) {
      for (var k = pg.items.length - 1; k >= 0; k--) if (pg.items[k] === it || (it.cid && pg.items[k].cid === it.cid)) pg.items.splice(k, 1);
    });
  }
  function carryList() {
    var t = sortable(today()), out = [];
    pages.forEach(function (pg) {
      if (pg.cal || !pg.date || sortable(pg.date) >= t) return;
      pg.items.forEach(function (it) { if (it.state !== 'done' && !it.moved) out.push(it); });
    });
    return out;
  }
  // today's page of the main notebook, made if needed (the empty page at the end is reused)
  function mainPage(d) {
    var i = pages.findIndex(function (pg) { return pg.date === d && !pg.cal; });
    if (i >= 0) return i;
    var last = pages[pages.length - 1];
    if (last && !last.date && !last.items.length) { last.date = d; delete last.auto; return pages.length - 1; }
    pages.push({ date: d, items: [] }); return pages.length - 1;
  }
  function carryOver() {
    var list = carryList(); if (!list.length) return;
    var t = today(), i = mainPage(t), tp = pages[i];
    list.forEach(function (it) {
      it.cid = it.cid || rid(); it.moved = t;
      if (!tp.items.some(function (x) { return x.cid === it.cid; })) tp.items.push({ text: it.text, state: 'open', at: Date.now(), cid: it.cid });
    });
    save();
    if (i === page) showPage(); else animateTurn([dateForm, sheetEl], i > page ? 1 : -1, function () { page = i; showPage(); });
  }
  function paintCarry() {
    var n = (calOn || contactsOn || askOn || spendOn || applyOn) ? 0 : carryList().length;
    carryBtn.hidden = !n; carryBtn.textContent = 'carry over ' + n;
  }
  carryBtn.addEventListener('click', carryOver);

  // ----- edit a line in place -----
  function edit(li, t, it) {
    var f = document.createElement('input');
    f.className = 'txt-edit'; f.value = it.text; f.setAttribute('aria-label', 'edit line');
    f.setAttribute('enterkeyhint', 'done');
    var done = false;
    function finish(keep) {
      if (done) return; done = true;
      var v = f.value.trim();
      if (keep && v && v !== it.text) { copies(it).forEach(function (c) { c.text = v; }); save(); }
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
  // A page with nothing on it (or a day opened from the calendar and left empty) is blank.
  function blank(pg) { return (!pg.date || pg.auto) && !pg.items.length; }
  function showPage() {
    var pg = pages[page]; items = pg.items;
    if (pg.date) { dateText.textContent = pg.date; dateText.hidden = false; dateBox.hidden = true; }
    else { dateIn.value = today(); paintGhost(); dateBox.hidden = false; dateText.hidden = true; }   // a new page starts on today's date
    count.textContent = pages.length > 1 ? (page + 1) + ' / ' + pages.length : '';
    prev.disabled = page === 0;
    next.disabled = page === pages.length - 1 && blank(pg);   // nothing to flip to, and nothing to start a new page from
    render(); paintCarry();
    if (contactsOn) showCompany();   // the contacts view owns the pager while it is open
    if (calOn) drawCal();
    if (spendOn) drawSpend();
    showClasses(calOn ? null : pg.date);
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
    if (calOn) { calTurn(to > page ? 1 : -1); return; }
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
  prev.addEventListener('click', function () { if (!contactsOn && !calOn && !askOn && !spendOn && !applyOn) turn(page - 1); });
  next.addEventListener('click', function () { if (!contactsOn && !calOn && !askOn && !spendOn && !applyOn) turn(page + 1); });

  // Keyboard: left/right arrows flip pages (unless you are typing in a line
  // that has text), Esc goes back to the homepage.
  ws.addEventListener('keydown', function (e) {
    if (book.hidden || askOn || applyOn || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return;
    var a = document.activeElement;
    if (spendOn) { if (!spMenu.hidden || (a && a.tagName === 'INPUT' && a.value)) return; e.preventDefault(); spFlip(e.key === 'ArrowRight' ? 1 : -1); return; }
    if (a && a.tagName === 'INPUT' && a.type !== 'checkbox' && a.value && a !== dateIn) return;
    if (a === dateIn && a.value && a.value !== today()) return;
    e.preventDefault();
    if (calOn) { calTurn(e.key === 'ArrowRight' ? 1 : -1); return; }
    turn((contactsOn ? cpage : page) + (e.key === 'ArrowRight' ? 1 : -1));
  });
  prev.addEventListener('click', function () { if (contactsOn) cturn(cpage - 1); else if (calOn) calTurn(-1); }, true);
  next.addEventListener('click', function () { if (contactsOn) cturn(cpage + 1); else if (calOn) calTurn(1); }, true);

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
    // Companies keep the sheet's order (one tab per company), people keep row order.
    return Object.keys(by).map(function (c) { return { name: c, people: by[c] }; });
  }
  // Outreach status per person, kept (encrypted) in the work notebook.
  var STATES = ['', 'emailed', 'replied', 'meeting'];
  var DEFAULT_TPL = {
    subject: 'Hello from Sam Biswas',
    body: 'Hi {first},\n\nI\'m Sam, a CS + Business student at USC. I came across your work as {position} at {company} and would love to learn more about what you do.\n\nWould you be open to a quick 15-minute chat in the coming weeks?\n\nBest,\nSam'
  };
  function pkey(co, p) { return (p.email || (co + '|' + p.name)).toLowerCase(); }
  function status(co, p) { return ((extra.outreach || {})[pkey(co, p)]) || ''; }
  function setStatus(co, p, st) {
    extra.outreach = extra.outreach || {};
    if (st) extra.outreach[pkey(co, p)] = st; else delete extra.outreach[pkey(co, p)];
    save();
  }
  function tpl() { return extra.template || DEFAULT_TPL; }
  function fill(t, co, p) {
    var first = (p.name || '').split(/\s+/)[0] || 'there';
    return t.replace(/\{first\}/g, first).replace(/\{name\}/g, p.name || '').replace(/\{company\}/g, co).replace(/\{position\}/g, p.pos || 'your role');
  }
  function draftUrl(co, p) {
    var t = tpl();
    return 'https://mail.google.com/mail/?authuser=sambiswa@usc.edu&view=cm&fs=1&to=' + encodeURIComponent(p.email) +
      '&su=' + encodeURIComponent(fill(t.subject, co, p)) + '&body=' + encodeURIComponent(fill(t.body, co, p));
  }
  function showCompany() {
    if (tplOn) return;
    cTable.textContent = '';
    var co = companies[cpage];
    cCompany.textContent = '';
    count.textContent = companies.length > 1 ? (cpage + 1) + ' / ' + companies.length : '';
    prev.disabled = cpage <= 0; next.disabled = cpage >= companies.length - 1;
    if (!co) { cCompany.textContent = lastRows ? 'no contacts yet' : ''; return; }
    var reached = co.people.filter(function (p) { return status(co.name, p); }).length;
    cCompany.appendChild(document.createTextNode(co.name));
    var tally = document.createElement('span'); tally.className = 'c-tally'; tally.textContent = reached + ' / ' + co.people.length + ' reached';
    cCompany.appendChild(tally);
    co.people.forEach(function (p) {
      var row = document.createElement('div'); row.className = 'ws-row-c';
      var n = document.createElement('span'); n.className = 'c-name'; n.textContent = p.name; n.title = p.name;
      var r = document.createElement('span'); r.className = 'c-pos'; r.textContent = p.pos; r.title = p.pos;
      var e;
      if (p.email) {
        e = document.createElement('a'); e.href = draftUrl(co.name, p); e.target = '_blank'; e.rel = 'noopener noreferrer';
        e.textContent = p.email; e.title = 'draft an email to ' + p.name;
        e.addEventListener('click', function () { if (!status(co.name, p)) { setStatus(co.name, p, 'emailed'); setTimeout(showCompany, 0); } });
      } else e = document.createElement('span');
      e.className = 'c-mail';
      var st = status(co.name, p);
      var b = document.createElement('button'); b.type = 'button'; b.className = 'c-st' + (st ? ' s-' + st : '');
      b.textContent = st || 'to reach'; b.title = 'click to change status';
      b.addEventListener('click', function () {
        setStatus(co.name, p, STATES[(STATES.indexOf(status(co.name, p)) + 1) % STATES.length]); showCompany();
      });
      row.appendChild(n); row.appendChild(r); row.appendChild(e); row.appendChild(b);
      cTable.appendChild(row);
    });
  }

  // Template editor: subject + message, with {first} {name} {company} {position}.
  var tplOn = false, tplBtn = $('wsTpl'), tplBox = $('wsTplBox'), tplSub = $('wsTplSub'), tplBody = $('wsTplBody'), tplTimer = 0;
  function setTpl(on) {
    tplOn = on;
    book.classList.toggle('tpl', on);
    tplBtn.textContent = on ? 'contacts' : 'template';
    if (on) {
      var t = tpl(); tplSub.value = t.subject; tplBody.value = t.body;
      cCompany.textContent = 'email template'; count.textContent = ''; prev.disabled = next.disabled = true;
      tplBody.focus();
    } else showCompany();
  }
  function tplChanged() {
    clearTimeout(tplTimer);
    tplTimer = setTimeout(function () { extra.template = { subject: tplSub.value, body: tplBody.value }; save(); }, 400);
  }
  tplSub.addEventListener('input', tplChanged); tplBody.addEventListener('input', tplChanged);
  tplBtn.addEventListener('click', function () { if (!turning) setTpl(!tplOn); });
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
    if (on && applyOn) setApply(false);
    contactsOn = on;
    book.classList.toggle('contacts', on);
    tplBtn.hidden = !on; if (tplOn) { tplOn = false; book.classList.remove('tpl'); tplBtn.textContent = 'template'; }
    cSwitch.textContent = on ? 'notes' : 'contacts';
    clearInterval(cTimer);
    if (on) {
      showCompany(); refreshContacts();
      cTimer = setInterval(refreshContacts, 30000);
    } else { showPage(); input.focus(); }
  }
  cSwitch.addEventListener('click', function () {
    if (turning) return;
    fromCal = false;
    if (askOn) setAsk(false);
    if (current === 'mumbai' || current === 'la') setCalendar(!calOn); else setContacts(!contactsOn);
  });

  // ----- apply (work notebook) -----
  // Summer 2027 internships in Sam's role families, collected every morning by
  // a GitHub job (tools/roles/collect.mjs) and kept on the sync server. Big
  // names sort first; "new" is what appeared in the latest run (topped up from
  // earlier in the week to at least 20). Saved / applied / hidden marks and
  // the big-name list live, encrypted, in the work notebook.
  var BIG_NAMES = ['Google', 'Microsoft', 'Apple', 'Amazon', 'Meta', 'Uber', 'Netflix', 'Salesforce', 'Adobe', 'NVIDIA', 'Stripe', 'Airbnb', 'LinkedIn', 'Oracle', 'IBM', 'Intel', 'Cisco', 'Tesla', 'Disney', 'Spotify', 'Snap', 'Pinterest', 'DoorDash', 'Lyft', 'Coinbase', 'Robinhood', 'Databricks', 'Snowflake', 'OpenAI', 'Anthropic', 'Visa', 'Mastercard', 'American Express', 'Capital One', 'PayPal', 'Intuit', 'Bloomberg', 'Goldman Sachs', 'JPMorgan', 'Morgan Stanley', 'Bank of America', 'Citi', 'BlackRock', 'McKinsey', 'BCG', 'Bain', 'Deloitte', 'PwC', 'EY', 'KPMG', 'Accenture', 'Walmart', 'Target', 'Nike', 'PepsiCo', 'Coca-Cola', 'Procter & Gamble', 'T-Mobile', 'Verizon', 'ServiceNow', 'Workday', 'Palantir', 'Shopify', 'Atlassian', 'Dell', 'Qualcomm', 'AMD', 'TikTok', 'Samsung'];
  var MIN_NEW = 20, DAY = 864e5;
  var applyOn = false, rlTab = 'new', rlData = null, rlEditing = false, rlSearching = false, rlNote = '';
  var applyBtn = $('wsApply'), rlBox = $('wsRoles'), rlEditBtn = $('rlEdit');
  function bigList() { return extra.bigNames || BIG_NAMES; }
  function squash(s) { return String(s).toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, ' ').trim(); }
  function isBig(co) {
    var c = ' ' + squash(co) + ' ';
    return bigList().some(function (b) { b = squash(b); return b && c.indexOf(' ' + b + ' ') >= 0; });
  }
  function marks() { return extra.roleMarks || (extra.roleMarks = {}); }
  function mark(r) { var m = (extra.roleMarks || {})[r.id]; return m ? m.m : ''; }
  function setMark(r, m) {
    var all = marks();
    // Saved and applied roles keep their details, so they stay listed after
    // the posting closes and drops out of the daily list.
    if (m) all[r.id] = { m: m, co: r.co, title: r.title, url: r.url, places: r.places, posted: r.posted, fam: r.fam, at: Date.now() };
    else delete all[r.id];
    save();
  }
  // (a role the search button found is new when it is found, however old the posting)
  function isNew(r, upd) { return upd - (r.first || 0) < 26 * 3600e3 && (!r.posted || r.src === 'claude' || upd - r.posted < 4 * DAY); }
  function byRank(a, b) {
    var x = isBig(a.co), y = isBig(b.co);
    if (x !== y) return x ? -1 : 1;
    return (b.posted || b.first || 0) - (a.posted || a.first || 0);
  }
  function ago(t) {
    if (!t) return '';
    var h = Math.max(0, Math.floor((Date.now() - t) / 3600e3));
    return h < 24 ? h + 'h' : Math.floor(h / 24) + 'd';
  }
  function rlRows() {
    var d = rlData || { updated: 0, roles: [] }, upd = d.updated || Date.now();
    var live = d.roles.filter(function (r) { return mark(r) !== 'hidden'; });
    var kept = function (m) {
      var ids = {}; d.roles.forEach(function (r) { ids[r.id] = r; });
      return Object.keys(marks()).filter(function (id) { return marks()[id].m === m; }).map(function (id) {
        var s = marks()[id]; return ids[id] || { id: id, co: s.co, title: s.title, url: s.url, places: s.places || [], posted: s.posted, fam: s.fam, gone: true };
      });
    };
    if (rlTab === 'saved') return { rows: kept('saved').sort(byRank) };
    if (rlTab === 'applied') return { rows: kept('applied').sort(function (a, b) { return (marks()[b.id].at || 0) - (marks()[a.id].at || 0); }) };
    if (rlTab === 'week') return { rows: live.filter(function (r) { return upd - (r.posted || r.first || 0) < 7 * DAY; }).sort(byRank) };
    if (rlTab === 'all') return { rows: live.slice().sort(byRank) };
    var fresh = live.filter(function (r) { return isNew(r, upd); }).sort(byRank);
    var more = fresh.length >= MIN_NEW ? [] : live.filter(function (r) { return !isNew(r, upd); })
      .sort(function (a, b) { return (b.posted || b.first || 0) - (a.posted || a.first || 0); }).slice(0, MIN_NEW - fresh.length).sort(byRank);
    return { rows: fresh, more: more };
  }
  function rlCounts() {
    var keep = rlTab; var n = {};
    ['new', 'week', 'all', 'saved', 'applied'].forEach(function (t) { rlTab = t; var r = rlRows(); n[t] = r.rows.length; });
    rlTab = keep; return n;
  }
  function rlRow(r, upd) {
    var row = mk('div', 'rl-row'), big = isBig(r.co), m = mark(r);
    if (big) row.classList.add('big');
    if (m) row.classList.add(m);
    row.appendChild(mk('span', 'rl-big', big ? '✦' : ''));
    var co = mk('span', 'rl-co', r.co); co.title = r.co; row.appendChild(co);
    var ti = mk('span', 'rl-ti', r.title); ti.title = r.title + (r.fam ? ' · ' + r.fam : ''); row.appendChild(ti);
    var lo = mk('span', 'rl-lo', (r.places || []).join('; ')); lo.title = lo.textContent; row.appendChild(lo);
    var ag = mk('span', 'rl-ag');
    if (r.gone) ag.textContent = 'closed';
    else {
      if (isNew(r, upd)) ag.appendChild(mk('b', null, 'new'));
      ag.appendChild(document.createTextNode(ago(r.posted || r.first)));
    }
    row.appendChild(ag);
    var mb = mk('button', 'rl-mk' + (m ? ' ' + m : ''), m || 'save'); mb.type = 'button';
    mb.title = 'save · applied · clear';
    mb.addEventListener('click', function () { setMark(r, { '': 'saved', saved: 'applied', applied: '' }[m] || ''); drawRoles(); });
    row.appendChild(mb);
    var x = mk('button', 'rl-x', m === 'hidden' ? '' : '×'); x.type = 'button'; x.title = 'hide this role'; x.setAttribute('aria-label', 'hide ' + r.co + ' ' + r.title);
    x.addEventListener('click', function () { setMark(r, rlTab === 'saved' || rlTab === 'applied' ? '' : 'hidden'); drawRoles(); });
    row.appendChild(x);
    var go = mk('a', 'rl-go', 'apply →'); go.href = r.url; go.target = '_blank'; go.rel = 'noopener noreferrer'; go.title = r.url;
    row.appendChild(go);
    return row;
  }
  function drawRoles() {
    if (!applyOn) return;
    rlBox.textContent = '';
    rlBox.classList.toggle('editing', rlEditing);
    var tabs = mk('div', 'rl-tabs'), n = rlCounts();
    [['new', 'new'], ['week', 'this week'], ['all', 'all'], ['saved', 'saved'], ['applied', 'applied']].forEach(function (t) {
      var b = mk('button', 'rl-tab' + (rlTab === t[0] && !rlEditing ? ' on' : ''), t[1] + ' · ' + n[t[0]]); b.type = 'button';
      b.addEventListener('click', function () { rlEditing = false; rlTab = t[0]; drawRoles(); });
      tabs.appendChild(b);
    });
    var upd = rlData && rlData.updated;
    var when = mk('span', 'rl-when', rlEditing ? 'one company per line' : !rlData ? 'loading…' : upd ? 'checked ' + whenText(upd) + ' · usa · summer 2027' : 'first check runs tomorrow morning');
    tabs.appendChild(when);
    if (SYNC && !rlEditing) {
      var sb = mk('button', 'rl-tab rl-search' + (rlSearching ? ' busy' : ''), rlSearching ? 'searching…' : 'search'); sb.type = 'button'; sb.disabled = rlSearching;
      sb.title = 'look for new roles at the next 5 big names on your list (about 10 cents)';
      sb.addEventListener('click', searchRoles);
      tabs.appendChild(sb);
    }
    rlBox.appendChild(tabs);
    if (rlNote && !rlEditing) rlBox.appendChild(mk('div', 'rl-note', rlNote));
    var ta = mk('textarea', 'rl-names'); ta.value = bigList().join('\n'); ta.setAttribute('aria-label', 'big-name companies, one per line'); ta.spellcheck = false;
    ta.addEventListener('input', function () {
      clearTimeout(ta._t);
      ta._t = setTimeout(function () { extra.bigNames = ta.value.split('\n').map(function (s) { return s.trim(); }).filter(Boolean); save(); }, 400);
    });
    rlBox.appendChild(ta);
    var list = mk('div', 'rl-list'), head = mk('div', 'rl-head');
    ['', 'company', 'role', 'where', 'posted', '', '', ''].forEach(function (t, i) { head.appendChild(mk('span', i === 3 ? 'h-lo' : i === 4 ? 'h-ag' : null, t)); });
    list.appendChild(head);
    var got = rlRows(), stamp = upd || Date.now();
    got.rows.forEach(function (r) { list.appendChild(rlRow(r, stamp)); });
    if (got.more && got.more.length) {
      list.appendChild(mk('div', 'rl-sep', got.rows.length ? 'earlier this week' : 'nothing new since the last check · earlier this week'));
      got.more.forEach(function (r) { list.appendChild(rlRow(r, stamp)); });
    }
    if (!got.rows.length && !(got.more && got.more.length)) list.appendChild(mk('div', 'rl-empty', rlData ? { saved: 'nothing saved yet', applied: 'nothing marked applied yet' }[rlTab] || 'no roles yet' : ''));
    rlBox.appendChild(list);
    // Redrawing removes the button that had focus; keep focus inside the
    // notebook so Esc and "back" still work.
    if (rlEditing) ta.focus();
    else if (!ws.contains(document.activeElement) || document.activeElement === document.body) rlBox.focus({ preventScroll: true });
  }
  function whenText(t) {
    var d = new Date(t), now = new Date();
    var time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).toLowerCase().replace(' ', '');
    if (d.toDateString() === now.toDateString()) return 'today ' + time;
    var y = new Date(now); y.setDate(now.getDate() - 1);
    if (d.toDateString() === y.toDateString()) return 'yesterday ' + time;
    return dstr(d).slice(0, 5) + ' ' + time;
  }
  async function loadRoles() {
    var r = await remote('GET', 'roles');
    if (!applyOn) return;
    rlData = r && Array.isArray(r.roles) ? r : { updated: 0, roles: [] };
    drawRoles();
  }
  // The search button: Claude looks through the next few big names' career
  // sites (the ones the free daily run cannot read). It costs money, so it
  // runs only on a click, and the note says what it cost.
  async function searchRoles() {
    if (rlSearching || !key) return;
    rlSearching = true; rlNote = ''; drawRoles();
    var ctl = window.AbortController ? new AbortController() : null, timer = ctl && setTimeout(function () { ctl.abort(); }, 240000);
    var r = await fetch(SYNC.replace(/\/$/, '') + '/search', {
      method: 'POST', body: JSON.stringify({ companies: bigList() }), signal: ctl && ctl.signal,
      headers: { 'Authorization': 'Bearer ' + tok, 'Content-Type': 'application/json' }
    }).then(function (x) { return x.json().then(function (j) { return x.ok ? j : { error: j.error || 'search did not work (' + x.status + ')' }; }); })
      .catch(function () { return { error: 'could not reach the server' }; });
    clearTimeout(timer); rlSearching = false;
    if (!key) return;
    if (r.error || !r.roles) rlNote = r.error || 'search did not work';
    else {
      var had = {}; if (!rlData) rlData = { updated: 0, roles: [] };
      rlData.roles.forEach(function (x) { had[x.id] = 1; });
      rlData.roles = r.roles.filter(function (x) { return !had[x.id]; }).concat(rlData.roles);
      if (r.roles.length) rlTab = 'new';
      rlNote = (r.roles.length ? r.roles.length + ' added' : 'nothing new') + ' from ' + r.companies.join(', ') +
        ' · ' + Math.max(1, Math.round(r.cost * 100)) + '¢ · ' + money(Math.round(r.spent * 100)) + ' of ' + money(Math.round(r.budget * 100)) + ' this month';
    }
    drawRoles();
  }
  function setApply(on) {
    if (on) { if (contactsOn) setContacts(false); if (askOn) setAsk(false); }
    applyOn = on; rlEditing = false; if (!rlSearching) rlNote = '';
    book.classList.toggle('apply', on);
    applyBtn.textContent = on ? 'notes' : 'apply';
    paintCarry();
    if (on) { rlTab = 'new'; drawRoles(); loadRoles(); }
    else { rlBox.textContent = ''; showPage(); input.focus(); }
  }
  applyBtn.addEventListener('click', function () { if (!turning) setApply(!applyOn); });
  rlEditBtn.addEventListener('click', function () { if (applyOn) { rlEditing = !rlEditing; rlEditBtn.textContent = rlEditing ? 'done' : 'edit list'; drawRoles(); } });

  // ----- calendar (personal notebook) -----
  // A month grid. Each day is a notebook page dated that day: days with lines
  // show a row of small marks (filled = done). Clicking a day opens its page,
  // creating it if needed; an opened day left empty is dropped again.
  var fromCal = false, calOn = false, calY = 0, calM = 0, calGrid = $('wsCal');
  var MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  function dkey(y, m, d) { var two = function (n) { return ('0' + n).slice(-2); }; return two(m + 1) + '/' + two(d) + '/' + two(y % 100); }
  function dropBlank() {
    if (pages.length > 1 && blank(pages[page])) { pages.splice(page, 1); page = Math.min(page, pages.length - 1); save(); }
  }
  function drawCal() {
    cCompany.textContent = MONTHS[calM] + ', ' + calY;
    count.textContent = ''; prev.disabled = false; next.disabled = false;
    calGrid.textContent = '';
    'smtwtfs'.split('').forEach(function (w) {
      var h = document.createElement('span'); h.className = 'cal-wd'; h.textContent = w; calGrid.appendChild(h);
    });
    var first = new Date(calY, calM, 1).getDay(), days = new Date(calY, calM + 1, 0).getDate();
    var now = new Date(), todayKey = dkey(now.getFullYear(), now.getMonth(), now.getDate());
    var byDate = {};
    pages.forEach(function (pg) { if (pg.date) byDate[pg.date] = (byDate[pg.date] || []).concat(pg.items); });
    for (var i = 0; i < first; i++) { var e = document.createElement('span'); e.className = 'cal-pad'; calGrid.appendChild(e); }
    for (var d = 1; d <= days; d++) (function (d) {
      var k = dkey(calY, calM, d), its = byDate[k] || [];
      var b = document.createElement('button'); b.type = 'button'; b.className = 'cal-day' + (k === todayKey ? ' today' : '');
      b.setAttribute('aria-label', MONTHS[calM] + ' ' + d + (its.length ? ', ' + its.length + ' items' : ''));
      var n = document.createElement('span'); n.className = 'num'; n.textContent = d; b.appendChild(n);
      if (its.length) {
        var dots = document.createElement('span'); dots.className = 'marks';
        its.slice(0, 6).forEach(function (it) { var m = document.createElement('i'); if (it.state === 'done') m.className = 'on'; dots.appendChild(m); });
        if (its.length > 6) { var more = document.createElement('em'); more.textContent = '+' + (its.length - 6); dots.appendChild(more); }
        b.appendChild(dots);
      }
      b.addEventListener('click', function () { openDay(k); });
      b.addEventListener('mouseenter', function () { showClasses(k); });
      b.addEventListener('focus', function () { showClasses(k); });
      calGrid.appendChild(b);
    })(d);
    for (var j = (first + days) % 7; j && j < 7; j++) { var t2 = document.createElement('span'); t2.className = 'cal-pad'; calGrid.appendChild(t2); }
  }
  function openDay(k) {
    var i = pages.findIndex(function (pg) { return pg.date === k; });
    if (i < 0) { pages.push({ date: k, items: [], auto: true, cal: true }); i = pages.length - 1; }
    page = i; fromCal = true; setCalendar(false);
  }
  function calTurn(dir) {
    if (turning) return;
    animateTurn([cCompany, sheetEl], dir, function () {
      calM += dir; if (calM < 0) { calM = 11; calY--; } else if (calM > 11) { calM = 0; calY++; }
      drawCal();
    });
  }
  function setCalendar(on) {
    if (on && spendOn) spendOff();
    calOn = on;
    book.classList.toggle('cal', on);
    cSwitch.textContent = on ? 'notes' : 'calendar';
    if (on) {
      dropBlank();
      var p = pages[page], m = p && p.date && /^(\d\d)\/\d\d\/(\d\d)$/.exec(p.date), t = new Date();
      calY = m ? 2000 + +m[2] : t.getFullYear(); calM = m ? +m[1] - 1 : t.getMonth();
      drawCal(); sheetEl.scrollTop = 0; showClasses(null);
    } else { showPage(); input.focus(); }
  }

  // ----- spending (personal notebook) -----
  // The "$" view: one line per spend (what, amount; the date starts on today)
  // with a category guessed from the words. A click on the category corrects
  // it, and the correction is remembered for next time. "review" totals a
  // week (Monday to Sunday) or a month by category. Everything lives in the
  // personal notebook's encrypted extra.spend, amounts in cents.
  var CATS = [['food', 'food & drinks out'], ['groceries', 'groceries'], ['transport', 'transport'], ['shopping', 'shopping'],
    ['out', 'going out'], ['subs', 'subscriptions'], ['gifts', 'gifts'], ['other', 'other']];
  var CAT = {}; CATS.forEach(function (c) { CAT[c[0]] = c[1]; });
  var WORDS = {
    food: 'coffee,sb,starbucks,cafe,café,latte,matcha,boba,chai,tea,lunch,dinner,breakfast,brunch,restaurant,pizza,burger,burgers,sushi,ramen,taco,tacos,chipotle,sweetgreen,cava,bagel,donut,smoothie,juice,dessert,ice cream,doordash,uber eats,ubereats,grubhub,postmates,swiggy,zomato,food,snack,snacks,meal,in-n-out,mcdonalds,blue bottle,philz,dunkin',
    groceries: 'grocery,groceries,trader joe,trader joes,trader joe\'s,tj,tjs,whole foods,ralphs,vons,safeway,sprouts,costco,aldi,instacart,blinkit,zepto,bigbasket,supermarket,produce',
    transport: 'uber,lyft,taxi,cab,metro,bus,train,gas,fuel,petrol,parking,flight,flights,airline,airfare,lime,bird,scooter,toll,ola,rapido,amtrak,waymo,caltrain,subway,mta',
    shopping: 'amazon,target,walmart,clothes,shoes,nike,adidas,zara,uniqlo,h&m,mall,apple store,best buy,ikea,shirt,jacket,jeans,hoodie,myntra,flipkart,book,books,headphones,charger',
    out: 'ticket,tickets,concert,movie,movies,cinema,club,bar,drinks,party,game,show,lakers,dodgers,bowling,event,festival,museum,karaoke',
    subs: 'spotify,netflix,hulu,disney+,disney plus,youtube premium,icloud,chatgpt,claude,notion,prime,subscription,membership,gym,hbo,apple music,apple tv',
    gifts: 'gift,gifts,present,birthday,flowers,bouquet'
  };
  var KW = [];
  Object.keys(WORDS).forEach(function (c) { WORDS[c].split(',').forEach(function (w) { KW.push([w, c]); }); });
  KW.sort(function (a, b) { return b[0].length - a[0].length; });   // "uber eats" before "uber"
  function norm(s) { return String(s).toLowerCase().replace(/[^a-z0-9&+'\-é ]+/g, ' ').replace(/\s+/g, ' ').trim(); }
  function guess(w) {
    var s = norm(w), learnt = extra.spendLearn || {};
    if (!s) return 'other';
    if (learnt[s]) return learnt[s];
    for (var k = 0; k < KW.length; k++) if ((' ' + s + ' ').indexOf(' ' + KW[k][0] + ' ') >= 0) return KW[k][1];
    return learnt['^' + s.split(' ')[0]] || 'other';
  }
  function learn(w, c) {
    var s = norm(w); if (!s) return;
    var l = extra.spendLearn = extra.spendLearn || {};
    l[s] = c; l['^' + s.split(' ')[0]] = c;
    var ks = Object.keys(l); if (ks.length > 600) ks.slice(0, ks.length - 600).forEach(function (k) { delete l[k]; });
  }
  function mk(tag, cls, txt) { var n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; }
  function dstr(d) { return dkey(d.getFullYear(), d.getMonth(), d.getDate()); }
  function toDate(s) { return new Date(2000 + +s.slice(6, 8), +s.slice(0, 2) - 1, +s.slice(3, 5)); }
  function addDays(d, n) { var x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() + n); return x; }
  function monday(d) { return addDays(d, -((d.getDay() + 6) % 7)); }
  function curStart(kind) { var t = new Date(); return kind === 'week' ? monday(t) : new Date(t.getFullYear(), t.getMonth(), 1); }
  function shift(kind, start, dir) { return kind === 'week' ? addDays(start, 7 * dir) : new Date(start.getFullYear(), start.getMonth() + dir, 1); }
  function period(kind, start) { return { kind: kind, start: start, end: shift(kind, start, 1) }; }
  function inRange(e, p) { var t = toDate(e.d); return t >= p.start && t < p.end; }
  function rangeText(p) { return p.kind === 'week' ? dstr(p.start).slice(0, 5) + ' – ' + dstr(addDays(p.end, -1)).slice(0, 5) : MONTHS[p.start.getMonth()] + ' ' + p.start.getFullYear(); }
  function money(c) { return '$' + (c / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function cents(v) {
    var m = /^\$?\s*(\d{0,7})(?:[.,](\d{0,2}))?$/.exec(String(v).trim());
    if (!m || (!m[1] && !m[2])) return null;
    var c = (+m[1] || 0) * 100 + (m[2] ? +(m[2] + '0').slice(0, 2) : 0);
    return c > 0 ? c : null;
  }
  function total(es) { return es.reduce(function (s, e) { return s + e.a; }, 0); }
  function sumBy(es) { var o = {}; es.forEach(function (e) { o[e.c] = (o[e.c] || 0) + e.a; }); return o; }
  function newest(es) { return es.slice().sort(function (a, b) { var x = sortable(a.d), y = sortable(b.d); return x === y ? b.at - a.at : (y > x ? 1 : -1); }); }
  function spends() { return extra.spend || (extra.spend = []); }
  // mm/dd (this year, or last year if that would be in the future) or mm/dd/yy
  function spDate(v) {
    var d = v.replace(/\D/g, ''); if (d.length !== 4 && d.length !== 6) return null;
    var m = +d.slice(0, 2), day = +d.slice(2, 4), now = new Date();
    var dt = new Date(d.length === 6 ? 2000 + +d.slice(4, 6) : now.getFullYear(), m - 1, day);
    if (m < 1 || m > 12 || dt.getMonth() !== m - 1) return null;
    if (d.length === 4 && dt > addDays(now, 1)) dt.setFullYear(dt.getFullYear() - 1);
    return dstr(dt);
  }

  var spendOn = false, spReview = false, spKind = 'week', spStart = null, spOpen = {}, spPicked = null, menuFor = null;
  var spendBtn = $('wsSpend'), spEntry = $('spEntry'), spD = $('spD'), spW = $('spW'), spC = $('spC'), spA = $('spA'),
      spRows = $('spRows'), spRevEl = $('spReview'), spMenu = $('spMenu'), spTot = $('spTot'), spRv = $('spRv');

  function setSpend(on) {
    if (on) { if (calOn) setCalendar(false); if (askOn) setAsk(false); }
    spendOn = on; spReview = false; spKind = 'week'; spStart = curStart('week'); spOpen = {};
    book.classList.toggle('spend', on); book.classList.remove('spreview');
    spendBtn.textContent = on ? 'notes' : '$';
    closeMenu();
    if (on) { resetEntry(); drawSpend(); sheetEl.scrollTop = 0; spW.focus(); } else { showPage(); input.focus(); }
    paintCarry();
  }
  spendBtn.addEventListener('click', function () { if (!turning) setSpend(!spendOn); });

  function navBtn(txt, dir, label, off) {
    var b = mk('button', 'sp-nav', txt); b.type = 'button'; b.setAttribute('aria-label', label); b.disabled = !!off;
    b.addEventListener('click', function () { spFlip(dir); });
    return b;
  }
  function drawSpend() {
    if (!spendOn) return;
    closeMenu();
    var p = period(spKind, spStart), es = spends().filter(function (e) { return inRange(e, p); });
    var cur = +spStart === +curStart(spKind), unit = spKind;
    var l = mk('span', 'sp-hl'), r = mk('span', 'sp-hr');
    cCompany.textContent = '';
    if (!spReview) {
      l.textContent = 'spending · ' + (cur ? 'this week' : 'week of ' + dstr(p.start).slice(0, 5));
      r.appendChild(navBtn('<', -1, 'previous week')); r.appendChild(mk('span', null, rangeText(p))); r.appendChild(navBtn('>', 1, 'next week', cur));
      spRows.textContent = '';
      newest(es).forEach(function (e) { spRows.appendChild(spRow(e, false)); });
      spTot.textContent = (cur ? 'this week ' : 'that week ') + money(total(es));
      spRv.textContent = 'review';
    } else {
      l.appendChild(document.createTextNode('review · '));
      l.appendChild(navBtn('<', -1, 'previous ' + unit)); l.appendChild(mk('span', null, rangeText(p))); l.appendChild(navBtn('>', 1, 'next ' + unit, cur));
      ['week', 'month'].forEach(function (k) {
        var t = mk('button', 'sp-tab' + (k === spKind ? ' on' : ''), k); t.type = 'button';
        t.addEventListener('click', function () { if (k !== spKind) { toKind(k); spOpen = {}; drawSpend(); } });
        r.appendChild(t);
      });
      drawReview(p, es);
      spTot.textContent = ''; spRv.textContent = 'spends';
    }
    cCompany.appendChild(l); cCompany.appendChild(r);
    book.classList.toggle('spreview', spReview);
  }
  // keep roughly the same stretch of time when switching week <-> month
  function toKind(k) {
    var anchor = spKind === 'week' ? spStart : (+spStart === +curStart('month') ? new Date() : spStart);
    spKind = k; spStart = k === 'week' ? monday(anchor) : new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  }
  function drawReview(p, es) {
    spRevEl.textContent = '';
    var tot = total(es), before = total(spends().filter(function (e) { return inRange(e, period(spKind, shift(spKind, p.start, -1))); }));
    var head = mk('div', 'sp-total'), diff = tot - before;
    head.appendChild(mk('span', 'big', money(tot)));
    head.appendChild(mk('span', 'vs', (diff < 0 ? '−' : '+') + money(Math.abs(diff)) + ' vs last ' + spKind));
    spRevEl.appendChild(head);
    // a bordered table: category | share | % | amount; the rows share the page's height
    var table = mk('div', 'sp-table'), th = mk('div', 'sp-th');
    ['category', 'share', '%', 'amount'].forEach(function (t) { th.appendChild(mk('span', null, t)); });
    table.appendChild(th);
    var by = sumBy(es);
    CATS.map(function (c) { return c[0]; }).filter(function (k) { return k !== 'other' || by.other; })
      .sort(function (a, b) { return (by[b] || 0) - (by[a] || 0); })
      .forEach(function (k) {
        var v = by[k] || 0, row = mk('button', 'sp-cat' + (v ? '' : ' zero') + (spOpen[k] && v ? ' open' : ''));
        row.type = 'button'; row.setAttribute('aria-expanded', spOpen[k] && v ? 'true' : 'false');
        var cell = mk('span', 'sp-share'), bar = mk('span', 'sp-bar'), fill = mk('i');
        fill.style.width = (tot ? v / tot * 100 : 0) + '%'; bar.appendChild(fill); cell.appendChild(bar);
        row.appendChild(mk('span', 'n', CAT[k])); row.appendChild(cell);
        row.appendChild(mk('span', 'pct', v ? (Math.round(v / tot * 100) || '<1') + '%' : '–'));
        row.appendChild(mk('span', 'sp-a', v ? money(v) : '$0'));
        if (v) row.addEventListener('click', function () { spOpen[k] = !spOpen[k]; drawSpend(); }); else row.disabled = true;
        table.appendChild(row);
        if (spOpen[k] && v) newest(es.filter(function (e) { return e.c === k; })).forEach(function (e) {
          var r = mk('div', 'sp-sub'), what = mk('span', 'w'), amt = mk('span', 'sp-a'), x = mk('button', 'del', '×');
          what.appendChild(mk('span', 'sp-d', e.d.slice(0, 5))); what.appendChild(mk('span', 'sp-w', e.w));
          x.type = 'button'; x.setAttribute('aria-label', 'delete: ' + e.w);
          x.addEventListener('click', function () { var L = spends(), i = L.indexOf(e); if (i >= 0) L.splice(i, 1); save(); drawSpend(); });
          amt.appendChild(document.createTextNode(money(e.a))); amt.appendChild(x);
          [what, mk('span'), mk('span'), amt].forEach(function (n) { r.appendChild(n); });
          table.appendChild(r);
        });
      });
    spRevEl.appendChild(table);
  }
  // one spend: date, what, category, amount, ×. Double-click (or double-tap)
  // the words or the amount to change them; click the category to pick another.
  function twice(n, fn) {
    var at = 0;
    n.addEventListener('click', function () { var t = Date.now(); if (t - at < 400) { at = 0; fn(); } else at = t; });
  }
  function spRow(e, inner) {
    var row = mk('div', 'sp-row' + (inner ? ' inner' : ''));
    var w = mk('span', 'sp-w', e.w), c = mk('button', 'sp-c', CAT[e.c] || 'other'), a = mk('span', 'sp-a', money(e.a)), x = mk('button', 'del', '×');
    w.title = e.w; c.type = 'button'; x.type = 'button'; x.setAttribute('aria-label', 'delete: ' + e.w);
    c.addEventListener('click', function () { openMenu(c, e.c, function (k) { e.c = k; learn(e.w, k); save(); drawSpend(); }); });
    x.addEventListener('click', function () { var L = spends(), i = L.indexOf(e); if (i >= 0) L.splice(i, 1); save(); drawSpend(); });
    twice(w, function () { spEdit(w, e, 'w'); }); twice(a, function () { spEdit(a, e, 'a'); });
    [mk('span', 'sp-d', e.d.slice(0, 5)), w, c, a, x].forEach(function (n) { row.appendChild(n); });
    return row;
  }
  function spEdit(n, e, f) {
    var inp = mk('input', 'sp-edit ' + (f === 'a' ? 'sp-a' : 'sp-w')), done = false;
    inp.value = f === 'a' ? (e.a / 100).toFixed(2) : e.w; if (f === 'a') inp.inputMode = 'decimal';
    function finish(keep) {
      if (done) return; done = true;
      var v = inp.value.trim();
      if (keep && f === 'w' && v && v !== e.w) { e.w = v.slice(0, 120); save(); }
      if (keep && f === 'a') { var c = cents(v); if (c && c !== e.a) { e.a = c; save(); } }
      drawSpend();
    }
    inp.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); finish(true); spW.focus(); }
      else if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); finish(false); }
    });
    inp.addEventListener('blur', function () { finish(true); });
    n.parentNode.replaceChild(inp, n); inp.focus(); inp.select();
  }

  // the entry line
  function paintTag() {
    var k = spPicked || guess(spW.value), none = !spPicked && !spW.value.trim();
    spC.textContent = none ? 'category' : CAT[k]; spC.dataset.k = k; spC.classList.toggle('blank', none);
  }
  function resetEntry() { spW.value = ''; spA.value = ''; spPicked = null; spD.value = dstr(new Date()).slice(0, 5); paintTag(); }
  spW.addEventListener('input', paintTag);
  spC.addEventListener('click', function () { openMenu(spC, spC.dataset.k, function (k) { spPicked = k; paintTag(); (spA.value ? spW : spA).focus(); }); });
  spD.addEventListener('focus', function () { spD.select(); });
  spD.addEventListener('input', function (e) {
    var d = spD.value.replace(/\D/g, '').slice(0, 6), adding = !(e.inputType && e.inputType.indexOf('delete') === 0), o = d.slice(0, 2);
    if (d.length > 2 || (adding && d.length === 2)) o += '/';
    o += d.slice(2, 4);
    if (d.length > 4) o += '/' + d.slice(4);
    spD.value = o;
  });
  spD.addEventListener('blur', function () { if (!spDate(spD.value)) spD.value = dstr(new Date()).slice(0, 5); });
  spA.addEventListener('input', function () { var v = spA.value.replace(/[^\d.,]/g, ''); if (v !== spA.value) spA.value = v; });
  function spSave() {
    var w = spW.value.trim(), c = cents(spA.value), d = spDate(spD.value) || dstr(new Date());
    if (!w) { spW.focus(); return; }
    if (!c) { spA.focus(); spA.select(); return; }
    if (spPicked) learn(w, spPicked);
    spends().push({ id: rid(), d: d, w: w.slice(0, 120), c: spPicked || guess(w), a: c, at: Date.now() });
    save();
    resetEntry(); drawSpend(); spW.focus();
  }
  spEntry.addEventListener('submit', function (e) { e.preventDefault(); });
  spEntry.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' || e.isComposing) return;
    e.preventDefault();
    if (e.target === spD) spW.focus();
    else if (e.target === spW) { if (spA.value) spSave(); else spA.focus(); }
    else if (e.target === spA) spSave();
  });

  // category picker
  function openMenu(anchor, cur, pick) {
    closeMenu(); spMenu.textContent = '';
    CATS.forEach(function (c) {
      var b = mk('button', c[0] === cur ? 'on' : '', c[1]); b.type = 'button'; b.setAttribute('role', 'menuitem');
      b.addEventListener('click', function () { closeMenu(); pick(c[0]); });
      spMenu.appendChild(b);
    });
    spMenu.hidden = false;
    var r = anchor.getBoundingClientRect(), h = spMenu.offsetHeight, top = r.bottom + 4;
    if (top + h > innerHeight - 8) top = Math.max(8, r.top - h - 4);
    spMenu.style.top = top + 'px'; spMenu.style.left = Math.max(8, Math.min(r.left, innerWidth - spMenu.offsetWidth - 8)) + 'px';
    menuFor = anchor;
    (spMenu.querySelector('.on') || spMenu.firstChild).focus();
  }
  function closeMenu() { spMenu.hidden = true; menuFor = null; }
  // leave the $ view quietly (another view is opening in its place)
  function spendOff() { spendOn = false; spReview = false; book.classList.remove('spend'); book.classList.remove('spreview'); spendBtn.textContent = '$'; closeMenu(); }
  spMenu.addEventListener('keydown', function (e) {
    var bs = Array.prototype.slice.call(spMenu.children), i = bs.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); bs[(i + (e.key === 'ArrowDown' ? 1 : bs.length - 1)) % bs.length].focus(); }
  });
  document.addEventListener('pointerdown', function (e) { if (!spMenu.hidden && !spMenu.contains(e.target) && e.target !== menuFor) closeMenu(); }, true);
  sheetEl.addEventListener('scroll', function () { if (!spMenu.hidden) closeMenu(); });
  // Esc: closes the picker, then clears a half-typed line, then goes up a level
  ws.addEventListener('keydown', function (e) {
    if (!spendOn || e.key !== 'Escape') return;
    if (!spMenu.hidden) { e.preventDefault(); var a = menuFor; closeMenu(); if (a) a.focus(); return; }
    if (spEntry.contains(document.activeElement) && (spW.value || spA.value)) { e.preventDefault(); resetEntry(); spW.focus(); }
  });
  function spFlip(dir) {
    if (turning) return;
    var ns = shift(spKind, spStart, dir); if (ns > curStart(spKind)) return;
    animateTurn([cCompany, sheetEl], dir, function () { spStart = ns; spOpen = {}; drawSpend(); });
  }
  spRv.addEventListener('click', function () {
    spReview = !spReview; spOpen = {};
    if (!spReview) toKind('week');
    drawSpend(); sheetEl.scrollTop = 0;
    if (!spReview) spW.focus();
  });
  // for Claude: totals by category, and (for this notebook) the recent entries
  function spendLines(sp, full, out) {
    if (!sp || !sp.length) return;
    var now = new Date();
    function line(label, p) {
      var es = sp.filter(function (e) { return inRange(e, p); }), by = sumBy(es);
      var parts = Object.keys(by).sort(function (a, b) { return by[b] - by[a]; }).map(function (k) { return CAT[k] + ' ' + money(by[k]); });
      out.push('  ' + label + ' (' + rangeText(p) + '): ' + money(total(es)) + (parts.length ? ' = ' + parts.join(', ') : ''));
    }
    out.push('', 'spending log (US dollars; weeks run Monday to Sunday):');
    line('this week', period('week', curStart('week')));
    if (full) line('last week', period('week', shift('week', curStart('week'), -1)));
    line('this month', period('month', curStart('month')));
    if (full) {
      line('last month', period('month', shift('month', curStart('month'), -1)));
      var since = addDays(now, -90), es = newest(sp.filter(function (e) { return toDate(e.d) >= since; })).slice(0, 300);
      if (es.length) out.push('  entries, last 90 days (date | what | category | amount):');
      es.forEach(function (e) { out.push('    ' + e.d + ' | ' + e.w + ' | ' + CAT[e.c] + ' | ' + money(e.a)); });
    }
  }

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

  // ----- class schedule (school notebook) -----
  // Imported once from the USC .ics export and kept inside the encrypted
  // school notebook. The left column lists the classes on the page's day
  // (or, in the calendar, the day under the pointer; today by default).
  var classesEl = $('wsClasses'), icsIn = $('wsIcs');
  var WD = ['su', 'mo', 'tu', 'we', 'th', 'fr', 'sa'];
  function parseIcs(text) {
    var out = [];
    text.replace(/\r?\n[ \t]/g, '').split(/BEGIN:VEVENT/).slice(1).forEach(function (ev) {
      var get = function (k) { var m = new RegExp('^' + k + '(?:;[^:]*)?:(.*)$', 'm').exec(ev); return m ? m[1].trim() : ''; };
      var st = get('DTSTART'), en = get('DTEND'), rr = get('RRULE'), sum = get('SUMMARY');
      var ms = /(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)/.exec(st), me = /T(\d\d)(\d\d)/.exec(en);
      if (!ms || !sum) return;
      var days = (/BYDAY=([A-Z,]+)/.exec(rr) || [])[1];
      var until = (/UNTIL=(\d{8})/.exec(rr) || [])[1];
      var from = ms[1] + ms[2] + ms[3];
      var dlist = days ? days.split(',').map(function (d) { return WD.indexOf(d.toLowerCase()); }) : [new Date(+ms[1], +ms[2] - 1, +ms[3]).getDay()];
      var code = sum.split(':')[0].trim(), title = sum.indexOf(':') > 0 ? sum.slice(sum.indexOf(':') + 1).trim() : '';
      var loc = get('LOCATION').replace(/\\,/g, ',').replace(/^([A-Za-z]+)(\d.*)$/, '$1 $2');
      dlist.forEach(function (d) {
        out.push({ code: code, title: title, day: d, start: ms[4] + ':' + ms[5], end: me ? me[1] + ':' + me[2] : '', loc: loc, from: from, until: until || (rr ? '99991231' : from) });
      });
    });
    return out.sort(function (a, b) { return a.start < b.start ? -1 : 1; });
  }
  function ampm(t) {
    var h = +t.slice(0, 2), m = t.slice(3);
    return ((h + 11) % 12 + 1) + (m === '00' ? '' : ':' + m) + (h < 12 ? ' am' : ' pm');
  }
  function showClasses(k) {
    if (current !== 'la') { classesEl.hidden = true; return; }
    var t = new Date(), m = k && /^(\d\d)\/(\d\d)\/(\d\d)$/.exec(k);
    var d = m ? new Date(2000 + +m[3], +m[1] - 1, +m[2]) : t;
    var ymd = '' + d.getFullYear() + ('0' + (d.getMonth() + 1)).slice(-2) + ('0' + d.getDate()).slice(-2);
    var list = (extra.schedule || []).filter(function (c) { return c.day === d.getDay() && c.from <= ymd && ymd <= c.until; });
    classesEl.textContent = '';
    var head = document.createElement('div'); head.className = 'cls-head';
    head.textContent = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][d.getDay()] + ' ' + ('0' + (d.getMonth() + 1)).slice(-2) + '/' + ('0' + d.getDate()).slice(-2);
    classesEl.appendChild(head);
    if (!extra.schedule) {
      var imp = document.createElement('button'); imp.type = 'button'; imp.className = 'cls-row cls-none cls-imp'; imp.textContent = 'no schedule yet';
      imp.title = 'import your class schedule (.ics)';
      imp.addEventListener('click', function () { icsIn.click(); });
      classesEl.appendChild(imp);
    } else if (!list.length) {
      var none = document.createElement('div'); none.className = 'cls-row cls-none'; none.textContent = 'no classes';
      classesEl.appendChild(none);
    }
    list.forEach(function (c) {
      var r = document.createElement('div'); r.className = 'cls-row'; r.title = c.code + (c.title ? ': ' + c.title : '');
      var n = document.createElement('span'); n.className = 'cls-name'; n.textContent = c.code;
      var x = document.createElement('span'); x.className = 'cls-meta'; x.textContent = ampm(c.start) + (c.loc ? ' · ' + c.loc : '');
      r.appendChild(n); r.appendChild(x); classesEl.appendChild(r);
    });
    if (extra.schedule) {
      var re = document.createElement('button'); re.type = 'button'; re.className = 'cls-new'; re.textContent = 'new schedule';
      re.title = 'replace with another .ics';
      re.addEventListener('click', function () { icsIn.click(); });
      classesEl.appendChild(re);
    }
    classesEl.hidden = false;
    placeRails();
  }
  icsIn.addEventListener('change', function () {
    var f = icsIn.files && icsIn.files[0]; if (!f) return;
    f.text().then(function (txt) {
      var sched = parseIcs(txt); icsIn.value = '';
      if (!sched.length || current !== 'la') return;
      extra.schedule = sched; save(); showClasses(calOn ? null : (pages[page] && pages[page].date));
    });
  });

  // Link rails: shown only for the notebook they belong to, placed so each
  // row sits on one of the sheet's ruled lines, centred down the sheet.
  var rails = ws.querySelectorAll('.ws-rail'), sheet = list.parentNode;
  function placeRails() {
    var rows = Math.floor(sheet.clientHeight / 44), top = 0;
    // the day's classes (school) take the first rows; links sit below them if needed
    var cls = classesEl.hidden ? 0 : classesEl.querySelectorAll('.cls-head, .cls-row').length;
    classesEl.style.top = sheet.offsetTop + 'px';
    Array.prototype.forEach.call(rails, function (r) {
      if (r.hidden) return;
      top = Math.max(top, Math.max(cls ? cls + 1 : 0, Math.round((rows - r.children.length) / 2)));
    });
    Array.prototype.forEach.call(rails, function (r) { r.style.top = (sheet.offsetTop + top * 44) + 'px'; });
  }
  window.addEventListener('resize', placeRails);

  // ----- news (work notebook) -----
  // The left column of New York: a one-line brief Claude writes each morning,
  // then the latest New York Times headlines (top stories / business /
  // technology). Each opens the article on nytimes.com in a new tab; hovering
  // shows the paper's own one-line summary. Fetched through the sync server.
  var newsEl = $('wsNews'), newsSec = 'top', newsTimer = 0, newsGot = {};
  var NEWS_TABS = [['top', 'top stories'], ['business', 'business'], ['technology', 'technology']];
  function drawNews() {
    if (current !== 'ny') { newsEl.hidden = true; return; }
    var d = newsGot[newsSec];
    newsEl.textContent = '';
    var head = mk('div', 'nw-head');
    var now = new Date();
    head.appendChild(mk('span', null, "today's news · " + ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][now.getDay()] + ' ' + dstr(now).slice(0, 5)));
    head.appendChild(mk('span', null, 'nyt'));
    newsEl.appendChild(head);
    var b = newsGot.brief;
    if (b) newsEl.appendChild(mk('p', 'nw-brief', b));
    var list = mk('div', 'nw-list');
    if (!d) list.appendChild(mk('div', 'nw-none', 'loading…'));
    else if (!d.length) list.appendChild(mk('div', 'nw-none', 'no headlines right now'));
    else d.forEach(function (it) {
      var a = mk('a', 'nw-it'); a.href = it.url; a.target = '_blank'; a.rel = 'noopener noreferrer';
      if (it.sum) a.title = it.sum;
      var sec = mk('span', 'nw-sec', it.sec || 'news');
      if (it.at) {
        var mins = Math.max(0, Math.round((Date.now() - it.at) / 60e3));
        sec.appendChild(mk('span', null, mins < 60 ? (mins < 2 ? 'just now' : mins + 'm') : ago(it.at)));
      }
      a.appendChild(sec); a.appendChild(mk('span', 'nw-t', it.title));
      list.appendChild(a);
    });
    newsEl.appendChild(list);
    var tabs = mk('div', 'nw-tabs');
    NEWS_TABS.forEach(function (t) {
      var x = mk('button', 'nw-tab' + (newsSec === t[0] ? ' on' : ''), t[1]); x.type = 'button';
      x.addEventListener('click', function () { newsSec = t[0]; drawNews(); loadNews(); });
      tabs.appendChild(x);
    });
    newsEl.appendChild(tabs);
    // the column runs from the top ruled line to the bottom of the page
    newsEl.style.top = sheet.offsetTop + 'px';
    newsEl.style.height = sheet.clientHeight + 'px';
    newsEl.hidden = false;
  }
  async function loadNews() {
    var s = newsSec, r = await remote('GET', 'news?s=' + s);
    if (current !== 'ny' || !key) return;
    newsGot[s] = r && Array.isArray(r.items) ? r.items : (newsGot[s] || []);
    if (r && r.brief) newsGot.brief = r.brief;
    drawNews();
  }
  function newsOn(name) {
    clearInterval(newsTimer); newsGot = {}; newsSec = 'top';
    if (name !== 'ny' || !SYNC) { newsEl.hidden = true; newsEl.textContent = ''; return; }
    drawNews(); loadNews();
    newsTimer = setInterval(loadNews, 15 * 60e3);
  }
  window.addEventListener('resize', function () { if (!newsEl.hidden) { newsEl.style.top = sheet.offsetTop + 'px'; newsEl.style.height = sheet.clientHeight + 'px'; } });

  // ----- ask Claude -----
  // A conversation per notebook, talking to Claude through the sync server
  // (which holds the API key). Claude sees this notebook (its pages, plus the
  // contacts in work and the class schedule in school) and two sets of
  // memory notes it keeps itself: ones about Sam, shared by all three
  // notebooks, and ones for this notebook alone. Conversations and memory are
  // encrypted like the notes before they are stored or synced.
  var askOn = false, asking = false, chat = null, me = null, chatName = null;
  var askBtn = $('wsAsk'), newChat = $('wsNewChat'), chatEl = $('wsChat'), askForm = $('wsAskForm'), askIn = $('wsAskIn');
  var ROLE = {
    mumbai: 'This is the PERSONAL notebook (Mumbai): personal life, goals, habits, health, people, the day-to-day. Its pages include days opened from a month calendar. It also keeps Sam\'s spending log (the $ view): each spend with its date, what it was, a category and the amount in dollars. Sam is happy for you to use it: totals, trends, where the money goes, and patterns worth pointing out.',
    la: 'This is the SCHOOL notebook (Los Angeles): USC coursework, classes, deadlines, exams, clubs. The class schedule from the USC calendar comes with the notebook.',
    ny: 'This is the WORK notebook (New York): internships, recruiting, investing, startup and outreach work. It comes with Sam\'s outreach contacts (one list per company, each person with a status) and the email template Sam uses for outreach.'
  };
  function sysPrompt(name) {
    return [
      'You are Claude, built into the private workspace on Sam Biswas\'s website. Sam is 21, studies CS + Business at USC, is an angel investor, and splits life between Mumbai, Los Angeles and New York. The workspace has three password-locked notebooks, one per city, and you are talking to Sam inside one of them.',
      ROLE[name],
      'Sam\'s three notebooks are one life: you see this notebook in full and the other two briefly (their latest pages, memory notes and the end of their conversations with Claude). Focus on this notebook, but connect across all three whenever it helps: a busy school week affects personal plans, work outreach competes with exams, and so on. Memory notes saved with about="me" are shared by all three.',
      'Each turn, Sam\'s message may start with a <notebook> block: the current state of this notebook (dated checklist pages, [x] = done, [ ] = open, "carried to" = moved to a later page) and your memory notes. It is sent again only when something changed, so the latest one is current. Each message is stamped with Sam\'s local date and time.',
      'Talk with Sam the way a sharp, warm colleague who knows them well would. Use what is in the notebook and your memory: notice patterns (things that keep getting carried over, what usually gets done, busy days, recurring people), connect dots, and be direct. When something is ambiguous, make the most likely reading and say so briefly.',
      'Memory: you keep notes across conversations with the remember and forget tools. Save durable things worth knowing next time: facts about Sam, preferences, goals, people and relationships, decisions, and patterns you notice. Use about="me" for things about Sam that matter in every notebook, and about="here" for things specific to this notebook. Keep each note to one short sentence, don\'t save what the notebook already records, and update rather than duplicate (forget the old note, then remember the new one). Do this quietly; mention it only if Sam asks.',
      'add_lines puts checklist lines on a dated page of this notebook. Use it only when Sam asks you to add, plan or schedule something, then say what you added.',
      'Use web search when the answer depends on current information.',
      'Email drafts: give the draft text, then a Gmail link Sam can click, in this exact form with each value URL-encoded: [open in gmail](https://mail.google.com/mail/?authuser=sambiswa@usc.edu&view=cm&fs=1&to=EMAIL&su=SUBJECT&body=BODY). For outreach, follow Sam\'s template unless asked otherwise.',
      'Formatting: replies show on a ruled notebook page, so write short plain paragraphs. Use "- " bullets and **bold** sparingly, and markdown links. No headings, tables or code blocks. Keep answers brief unless Sam asks for depth.'
    ].join('\n\n');
  }
  function stamp() {
    return new Date().toLocaleString('en-US', { weekday: 'short', month: '2-digit', day: '2-digit', year: '2-digit', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
  }

  // encrypted side stores: "me" (shared memory) and "chat-<city>"
  async function sealObj(o) {
    var iv = crypto.getRandomValues(new Uint8Array(12));
    var ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, enc.encode(JSON.stringify(o)));
    return { iv: b64(iv), ct: b64(ct), t: Date.now() };
  }
  async function openObj(b) {
    try { return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(b.iv) }, key, unb64(b.ct)))); } catch (e) { return null; }
  }
  function putBlob(name, blob) {
    if (!SYNC || !tok) return;
    fetch(SYNC.replace(/\/$/, '') + '/' + name, { method: 'PUT', body: JSON.stringify(blob), headers: { 'Authorization': 'Bearer ' + tok, 'Content-Type': 'application/json' } }).catch(function () {});
  }
  async function loadSlot(name, dflt) {
    var mine = local(name), theirs = await remote('GET', name), use = mine;
    if (theirs && theirs.ct && (!mine || (theirs.t || 0) > (mine.t || 0))) { use = theirs; try { localStorage.setItem(store(name), JSON.stringify(theirs)); } catch (e) {} }
    else if (mine && (!theirs || !theirs.ct || (mine.t || 0) > (theirs.t || 0))) putBlob(name, mine);
    return (use && await openObj(use)) || dflt;
  }
  async function saveSlot(name, obj) {
    if (!key) return;
    var blob = await sealObj(obj);
    try { localStorage.setItem(store(name), JSON.stringify(blob)); } catch (e) {}
    putBlob(name, blob);
  }

  // the newest copy of another notebook (this device's or the server's)
  async function otherBook(name) {
    var mine = local(name), theirs = await remote('GET', name), use = mine;
    if (theirs && theirs.ct && (!mine || (theirs.t || 0) > (mine.t || 0))) use = theirs;
    return use ? decode(use) : { pages: [], extra: {} };
  }
  function pageLines(pg, out) {
    out.push('page ' + (pg.date || 'undated') + (pg.cal ? ' (calendar day)' : '') + ':');
    pg.items.forEach(function (it) { out.push('  [' + (it.state === 'done' ? 'x' : ' ') + '] ' + it.text + (it.moved ? ' (carried to ' + it.moved + ')' : '')); });
  }
  // the other two notebooks, briefly: their latest pages, their memory notes,
  // and the end of their conversations with Claude
  async function others(name) {
    var out = [];
    for (var o of ['mumbai', 'la', 'ny']) {
      if (o === name) continue;
      var bk = await otherBook(o), ch = local('chat-' + o), cr = await remote('GET', 'chat-' + o);
      if (cr && cr.ct && (!ch || (cr.t || 0) > (ch.t || 0))) ch = cr;
      var conv = ch ? await openObj(ch) : null;
      out.push('', '=== ' + NAMES[o] + ' notebook (' + o + ') ===');
      var used = bk.pages.filter(function (pg) { return pg.items.length; }).slice(-20);
      if (!used.length) out.push('(no lines yet)');
      used.forEach(function (pg) { pageLines(pg, out); });
      var mem = (bk.extra && bk.extra.memory) || [];
      if (o === 'mumbai') spendLines(bk.extra && bk.extra.spend, false, out);
      if (mem.length) { out.push('its memory notes:'); mem.forEach(function (n) { out.push('  - ' + n.t); }); }
      var log = conv && conv.log ? conv.log.filter(function (m) { return !m.e; }).slice(-6) : [];
      if (log.length) {
        out.push('end of its latest conversation with Claude:');
        log.forEach(function (m) { out.push('  ' + (m.r === 'me' ? 'Sam: ' : 'Claude: ') + m.t.replace(/\s+/g, ' ').slice(0, 400)); });
      }
    }
    return out;
  }

  // what Claude is shown about this notebook
  async function snapshot(name) {
    var out = [], st = extra.outreach || {};
    out.push('=== ' + NAMES[name] + ' notebook (' + name + ', the one open now) ===');
    pages.forEach(function (pg) { if (pg.items.length) pageLines(pg, out); });
    if (out.length === 1) out.push('(no lines yet)');
    if (name === 'ny') {
      var r = await remote('GET', 'contacts');
      if (r && r.rows) {
        out.push('', 'outreach contacts (company | name | position | email | status):');
        r.rows.forEach(function (x) {
          var k = x[3] ? String(x[3]).toLowerCase() : x[0] + '|' + x[1];
          out.push('  ' + x.join(' | ') + ' | ' + (st[k] || 'to reach'));
        });
      }
      var tp = extra.template || DEFAULT_TPL;
      out.push('', 'email template:', '  subject: ' + tp.subject, '  body: ' + tp.body.replace(/\n/g, '\n        '));
    }
    if (name === 'la' && extra.schedule) {
      var WN = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
      out.push('', 'class schedule:');
      extra.schedule.forEach(function (c) { out.push('  ' + c.code + (c.title ? ' (' + c.title + ')' : '') + ', ' + WN[c.day] + ' ' + ampm(c.start) + (c.end ? '-' + ampm(c.end) : '') + (c.loc ? ', ' + c.loc : '') + ', ' + c.from + ' to ' + c.until); });
    }
    if (name === 'mumbai') spendLines(extra.spend, true, out);
    out.push('', 'memory about Sam (all notebooks):');
    (me.notes.length ? me.notes : [{ t: '(none yet)' }]).forEach(function (n) { out.push('  - ' + n.t); });
    out.push('memory for this notebook:');
    var here = extra.memory || [];
    (here.length ? here : [{ t: '(none yet)' }]).forEach(function (n) { out.push('  - ' + n.t); });
    out = out.concat(await others(name));
    return out.join('\n');
  }

  // tools Claude can use in the browser (web search runs on Anthropic's side)
  function runTool(b) {
    var a = b.input || {}, list = a.about === 'me' ? me.notes : (extra.memory = extra.memory || []);
    if (b.name === 'remember') {
      var t = String(a.note || '').trim(); if (!t) return 'empty note';
      if (list.some(function (n) { return n.t.toLowerCase() === t.toLowerCase(); })) return 'already saved';
      list.push({ t: t.slice(0, 300), at: today() }); if (list.length > 200) list.shift();
      if (a.about === 'me') saveSlot('me', me); else save();
      return 'saved';
    }
    if (b.name === 'forget') {
      var want = String(a.note || '').trim().toLowerCase();
      var i = list.findIndex(function (n) { return n.t.toLowerCase() === want; });
      if (i < 0) i = list.findIndex(function (n) { return want && n.t.toLowerCase().indexOf(want) >= 0; });
      if (i < 0) return 'no such note';
      list.splice(i, 1);
      if (a.about === 'me') saveSlot('me', me); else save();
      return 'removed';
    }
    if (b.name === 'add_lines') {
      var d = (a.date && parseDate(String(a.date))) || today(), lines = (a.lines || []).map(function (x) { return String(x).trim().slice(0, 300); }).filter(Boolean);
      if (!lines.length) return 'nothing to add';
      var pg = pages[mainPage(d)];
      lines.forEach(function (x) { pg.items.push({ text: x, state: 'open', at: Date.now() }); });
      save();
      return 'added ' + lines.length + ' line(s) to ' + d;
    }
    return 'unknown tool';
  }

  function callClaude(body) {
    var ctl = window.AbortController ? new AbortController() : null;
    var timer = ctl && setTimeout(function () { ctl.abort(); }, 180000);
    return fetch(SYNC.replace(/\/$/, '') + '/ask', {
      method: 'POST', body: JSON.stringify(body), signal: ctl && ctl.signal,
      headers: { 'Authorization': 'Bearer ' + tok, 'Content-Type': 'application/json' }
    }).then(function (r) { return r.json().then(function (j) { return r.ok ? j : { error: (j && j.error && (j.error.message || j.error)) || ('error ' + r.status) }; }); })
      .catch(function () { return { error: 'could not reach the server' }; })
      .finally(function () { clearTimeout(timer); });
  }

  async function ask(text) {
    var name = current, start = chat.msgs.length, container = null, said = [];
    var snap = await snapshot(name), h = hex(await crypto.subtle.digest('SHA-256', enc.encode(snap)));
    var content = [];
    if (h !== chat.snap) content.push({ type: 'text', text: '<notebook>\n' + snap + '\n</notebook>' });
    content.push({ type: 'text', text: '[' + stamp() + '] ' + text });
    chat.msgs.push({ role: 'user', content: content });
    var err = null;
    for (var n = 0; n < 12; n++) {
      var res = await callClaude({ system: sysPrompt(name), messages: chat.msgs, container: container || undefined });
      if (current !== name || !key) return;
      if (!res || res.error || !res.content) { err = (res && res.error) || 'no answer'; break; }
      chat.msgs.push({ role: 'assistant', content: res.content });
      if (res.container && res.container.id) container = res.container.id;
      res.content.forEach(function (b) { if (b.type === 'text' && b.text.trim()) said.push(b.text.trim()); });
      if (res.stop_reason === 'pause_turn') continue;
      if (res.stop_reason === 'refusal') { said.push('(Claude declined to answer that one.)'); break; }
      if (res.stop_reason === 'tool_use') {
        var results = res.content.filter(function (b) { return b.type === 'tool_use'; })
          .map(function (b) { return { type: 'tool_result', tool_use_id: b.id, content: runTool(b) }; });
        chat.msgs.push({ role: 'user', content: results });
        continue;
      }
      break;
    }
    if (err || !said.length) {
      chat.msgs.length = start;          // undo the whole turn; history stays as it was
      chat.log.push({ r: 'c', t: '(' + (err || 'no answer') + ')', e: 1 });
    } else {
      chat.snap = h;
      chat.log.push({ r: 'c', t: said.join('\n\n') });
    }
    // a long conversation starts over; memory notes carry what matters
    if (chat.msgs.length > 80 || JSON.stringify(chat.msgs).length > 700000) { chat.msgs = []; chat.snap = ''; }
    if (chat.log.length > 60) chat.log = chat.log.slice(-60);
    saveSlot('chat-' + name, chat);
  }

  // light markdown onto ruled lines: paragraphs, "- " bullets, **bold**, `code`, links
  function inline(el, s) {
    var re = /\*\*([^*]+)\*\*|`([^`]+)`|\[([^\]]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\)|(https?:\/\/[^\s)<]+)/g, at = 0, m;
    while ((m = re.exec(s))) {
      if (m.index > at) el.appendChild(document.createTextNode(s.slice(at, m.index)));
      var n;
      if (m[1]) { n = document.createElement('strong'); n.textContent = m[1]; }
      else if (m[2]) { n = document.createElement('code'); n.textContent = m[2]; }
      else { n = document.createElement('a'); n.href = m[4] || m[5]; n.textContent = m[3] || m[5]; n.target = '_blank'; n.rel = 'noopener noreferrer'; }
      el.appendChild(n); at = re.lastIndex;
    }
    if (at < s.length) el.appendChild(document.createTextNode(s.slice(at)));
  }
  function drawChat() {
    chatEl.textContent = '';
    (chat ? chat.log : []).forEach(function (m) {
      var box = document.createElement('div'); box.className = m.r === 'me' ? 'm-me' : 'm-c' + (m.e ? ' m-err' : '');
      if (m.r === 'me') { box.textContent = m.t; }
      else m.t.split('\n').forEach(function (ln) {
        var p = document.createElement('p'), b = /^\s*(?:[-*•]|\d+\.)\s+/.exec(ln);
        ln = ln.replace(/^#+\s*/, '');
        if (b) { p.className = 'li'; ln = ln.slice(b[0].length); }
        if (!ln.trim()) p.className = 'gap'; else inline(p, ln);
        box.appendChild(p);
      });
      chatEl.appendChild(box);
    });
    if (asking) { var w = document.createElement('p'); w.className = 'm-wait'; w.textContent = 'thinking'; chatEl.appendChild(w); }
    chatEl.scrollTop = chatEl.scrollHeight;
  }
  async function setAsk(on) {
    if (on && !SYNC) return;
    if (on) { if (calOn) setCalendar(false); if (contactsOn) setContacts(false); if (spendOn) spendOff(); if (applyOn) setApply(false); }
    askOn = on; book.classList.toggle('ask', on);
    askBtn.textContent = on ? 'notes' : 'ask'; newChat.hidden = !on;
    paintCarry();
    if (!on) { showPage(); input.focus(); return; }
    drawChat(); askIn.focus();
    if (chatName !== current) {
      var name = current; chatName = name; chat = null; drawChat();
      var got = await Promise.all([me ? me : loadSlot('me', { notes: [] }), loadSlot('chat-' + name, { msgs: [], log: [], snap: '' })]);
      if (current !== name || !key) return;
      me = got[0]; me.notes = me.notes || []; chat = got[1]; chat.msgs = chat.msgs || []; chat.log = chat.log || [];
      if (askOn) drawChat();
    }
  }
  askBtn.addEventListener('click', function () { if (!turning) setAsk(!askOn); });
  // The question box grows with what is typed or dictated (Wispr Flow and the
  // Mac's own dictation type straight into it). Enter sends, Shift+Enter is a
  // new line, and the box keeps focus after sending so you can talk again.
  function grow() { askIn.style.height = 'auto'; askIn.style.height = Math.min(askIn.scrollHeight, 180) + 'px'; }
  askIn.addEventListener('input', grow);
  askIn.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); askForm.requestSubmit ? askForm.requestSubmit() : askForm.dispatchEvent(new Event('submit', { cancelable: true })); }
  });
  // Mic: the browser's own speech recognition fills the box; you read it and
  // press Enter. Hidden where the browser has none.
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition, mic = $('wsMic'), rec = null;
  mic.hidden = !SR;
  function stopMic() { if (rec) { try { rec.stop(); } catch (e) {} } }
  mic.addEventListener('click', function () {
    if (rec) { stopMic(); return; }
    var base = askIn.value.replace(/\s+$/, ''), done = '';
    rec = new SR(); rec.continuous = true; rec.interimResults = true; rec.lang = navigator.language || 'en-US';
    rec.onresult = function (ev) {
      var interim = '';
      for (var k = ev.resultIndex; k < ev.results.length; k++) {
        if (ev.results[k].isFinal) done += ev.results[k][0].transcript; else interim += ev.results[k][0].transcript;
      }
      askIn.value = (base ? base + ' ' : '') + (done + interim).trim(); grow();
    };
    rec.onend = rec.onerror = function () { rec = null; mic.classList.remove('on'); askIn.focus(); };
    try { rec.start(); mic.classList.add('on'); } catch (e) { rec = null; }
  });
  newChat.addEventListener('click', function () {
    if (!chat || asking) return;
    chat.msgs = []; chat.log = []; chat.snap = ''; saveSlot('chat-' + current, chat); drawChat(); askIn.focus();
  });
  askForm.addEventListener('submit', async function (e) {
    e.preventDefault();
    var v = askIn.value.trim(); if (!v || asking || !chat) return;
    stopMic(); askIn.value = ''; grow(); asking = true;
    chat.log.push({ r: 'me', t: v }); drawChat();
    try { await ask(v); } finally { asking = false; }
    if (askOn && chat) { drawChat(); askIn.focus(); }
  });

  // ----- Touch ID (passkey + PRF) -----
  // After one password unlock, the password can be sealed on this device with
  // a key that only the Mac's passkey can produce (WebAuthn PRF). Later, a
  // city click asks for Touch ID, the passkey unseals the password, and the
  // usual derivation runs. Nothing biometric reaches the site; the password
  // stays the fallback.
  // iPhones and iPads unlock with Face ID; Macs with Touch ID.
  var BIO = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ? 'face id' : 'touch id';
  ['wsTouch', 'wsTouchGo'].forEach(function (id) { var el = $(id); if (el.id === 'wsTouch') el.textContent = 'use ' + BIO; el.setAttribute('aria-label', 'unlock with ' + BIO); el.title = BIO; });
  $('wsTouch').removeAttribute('aria-label');
  var TKEY = 'ws:touch', touchBtn = $('wsTouch'), heldPw = null;
  var PRF_SALT = enc.encode('sambiswas.com/workspaces/touch/v1');
  function touchRec() { try { var o = JSON.parse(localStorage.getItem(TKEY)); return o && o.id && o.ct ? o : null; } catch (e) { return null; } }
  function rnd(n) { return crypto.getRandomValues(new Uint8Array(n)); }
  function prfOut(cred) {
    var x = cred && cred.getClientExtensionResults && cred.getClientExtensionResults();
    return x && x.prf && x.prf.results && x.prf.results.first;
  }
  function prfKey(bytes) { return crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']); }
  function touchGet(id) {
    return navigator.credentials.get({ publicKey: {
      challenge: rnd(32), userVerification: 'required', timeout: 60000,
      allowCredentials: [{ type: 'public-key', id: unb64(id) }],
      extensions: { prf: { eval: { first: PRF_SALT } } }
    } });
  }
  function touchReady() {
    if (!window.PublicKeyCredential || !PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable) return Promise.resolve(false);
    return PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(function () { return false; });
  }
  async function touchEnrol() {
    var pw = heldPw; if (!pw) return;
    touchBtn.disabled = true;
    try {
      var cred = await navigator.credentials.create({ publicKey: {
        rp: { name: 'sambiswas.com' },
        user: { id: rnd(16), name: 'sam', displayName: 'sam biswas' },
        challenge: rnd(32), timeout: 60000,
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'preferred', userVerification: 'required' },
        extensions: { prf: { eval: { first: PRF_SALT } } }
      } });
      var id = b64(cred.rawId), out = prfOut(cred);
      if (!out) {
        var x = cred.getClientExtensionResults();
        if (!(x.prf && x.prf.enabled)) throw new Error('no prf');
        out = prfOut(await touchGet(id));   // some browsers only give the secret on a sign-in
        if (!out) throw new Error('no prf');
      }
      var iv = rnd(12), ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, await prfKey(out), enc.encode(pw));
      localStorage.setItem(TKEY, JSON.stringify({ id: id, iv: b64(iv), ct: b64(ct) }));
      touchBtn.textContent = BIO + ' on';
      setTimeout(function () { touchBtn.hidden = true; touchBtn.textContent = 'use ' + BIO; }, 1600);
    } catch (e) {
      touchBtn.textContent = 'not available here';
      setTimeout(function () { touchBtn.textContent = 'use ' + BIO; }, 1800);
    }
    touchBtn.disabled = false;
  }
  // Called straight from the city click, so the browser counts it as the
  // person's own action. Any failure just leaves the password field.
  function touchUnlock(name) {
    var rec = touchRec(); if (!rec || !window.PublicKeyCredential) return;
    busy = true;
    touchGet(rec.id).then(async function (cred) {
      var out = prfOut(cred); if (!out) throw 0;
      var pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(rec.iv) }, await prfKey(out), unb64(rec.ct));
      var k = await derive(dec.decode(pt));
      if (!k) { localStorage.removeItem(TKEY); throw 0; }   // password changed: forget the old seal
      busy = false;
      if (current !== name || !book.hidden) return;
      key = k; openBook(name);
    }).catch(function () { busy = false; if (current === name) pass.focus(); });
  }
  touchBtn.addEventListener('click', touchEnrol);
  // Touch ID only when asked: the fingerprint mark on the lock screen, or
  // Enter on an empty password field.
  var touchGo = $('wsTouchGo');
  touchGo.addEventListener('click', function () { touchUnlock(current); });

  async function openBook(name) {
    current = name; title.textContent = NAMES[name];
    Array.prototype.forEach.call(rails, function (r) { r.hidden = r.dataset.for !== name; });
    cSwitch.hidden = !((name === 'ny' && SYNC) || name === 'mumbai' || name === 'la'); contactsOn = false; calOn = false; tplOn = false; tplBtn.hidden = true; book.classList.remove('tpl'); classesEl.hidden = true;
    spendBtn.hidden = name !== 'mumbai'; spendOff();
    askBtn.hidden = !SYNC; askOn = false; book.classList.remove('ask'); newChat.hidden = true;
    applyBtn.hidden = !(name === 'ny' && SYNC); applyOn = false; rlEditing = false; book.classList.remove('apply'); applyBtn.textContent = 'apply'; rlEditBtn.textContent = 'edit list'; rlBox.textContent = '';
    book.classList.remove('contacts'); book.classList.remove('cal'); cSwitch.textContent = name === 'ny' ? 'contacts' : 'calendar';
    var got = await load(name); pages = got.pages; extra = got.extra;
    page = pages.length - 1; noteLoad(name);
    if (window.siteDoor) window.siteDoor.enter(placeRails);
    lock.hidden = true; book.hidden = false; showPage(); placeRails(); newsOn(name); input.focus();
    touch(); clearInterval(idleTimer); idleTimer = setInterval(checkIdle, 10000);
    syncIn(name);
  }

  function show(name, btn) {
    if (window.siteDoor) window.siteDoor.finish();
    opener = btn; current = name;
    ws.hidden = false; document.body.style.overflow = 'hidden';
    pass.value = '';
    book.hidden = true; lock.hidden = false; touchBtn.hidden = true;
    touchGo.hidden = !touchRec();
    if (window.siteDoor) window.siteDoor.open(name);   // the knot becomes the city's skyline (door.js)
    pass.focus({ preventScroll: true });
  }
  function hide() {
    // Closing locks everything again: the key and the notes are dropped from
    // memory, so every city click asks for the password afresh.
    var was = current, inside = !book.hidden;
    clearInterval(idleTimer); flush();
    clearInterval(cTimer); contactsOn = false; companies = []; lastRows = ''; cpage = 0; cTable.textContent = ''; book.classList.remove('contacts');
    calOn = false; calGrid.textContent = ''; book.classList.remove('cal'); classesEl.hidden = true;
    tplOn = false; tplBtn.hidden = true; book.classList.remove('tpl'); tplBtn.textContent = 'template';
    applyOn = false; rlEditing = false; rlData = null; rlBox.textContent = ''; book.classList.remove('apply'); applyBtn.textContent = 'apply'; rlEditBtn.textContent = 'edit list';
    spendOff(); spRows.textContent = ''; spRevEl.textContent = ''; spW.value = ''; spA.value = '';
    newsOn(null);
    heldPw = null; touchBtn.hidden = true; busy = false; fromCal = false;
    askOn = false; asking = false; chat = null; me = null; chatName = null; chatEl.textContent = ''; book.classList.remove('ask'); askBtn.textContent = 'ask'; newChat.hidden = true; carryBtn.hidden = true;
    key = null; tok = null; items = []; pages = []; extra = {}; page = 0; current = null; list.textContent = ''; input.value = '';
    document.body.style.overflow = ''; pass.value = '';
    // From an open notebook the now empty page flies back out (door.js); it is
    // only a picture by then, and nothing in it can be used.
    function gone() { ws.inert = false; book.hidden = true; ws.hidden = true; }
    ws.inert = true;
    if (!(inside && window.siteDoor && window.siteDoor.leave(was, gone))) { if (window.siteDoor) window.siteDoor.close(); gone(); }
    if (opener) opener.focus({ preventScroll: true });
  }

  // Opened from the home screen: go straight to the three cities.
  if ((window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone) {
    var ab = document.getElementById('about'); if (ab && !location.hash) setTimeout(function () { ab.scrollIntoView(); }, 0);
  }
  Array.prototype.forEach.call(document.querySelectorAll('.city'), function (b) {
    b.addEventListener('click', function () { show(b.dataset.ws, b); });
  });
  // "back" (and Esc) goes up one level inside a notebook before it closes it:
  // the chat returns to the notes, a day opened from the calendar returns to
  // the calendar, and only then does it go back to the homepage.
  function up() {
    if (!book.hidden && !turning) {
      if (askOn) { setAsk(false); return; }
      if (applyOn) { if (rlEditing) { rlEditing = false; rlEditBtn.textContent = 'edit list'; drawRoles(); } else setApply(false); return; }
      if (spendOn) { if (spReview) { spReview = false; spOpen = {}; toKind('week'); drawSpend(); spW.focus(); } else setSpend(false); return; }
      if (fromCal && !calOn && !contactsOn) { fromCal = false; setCalendar(true); return; }
    }
    hide();
  }
  Array.prototype.forEach.call(ws.querySelectorAll('[data-close]'), function (b) { b.addEventListener('click', up); });
  ws.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !e.defaultPrevented) up(); });
  ws.addEventListener('pointerdown', function (e) { if (e.target === ws || e.target === lock) hide(); });

  // Enter submits. Nothing is ever shown on the lock screen except the field:
  // an empty or wrong password just clears quietly.
  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    if (!pass.value && touchRec() && !busy) { touchUnlock(current); return; }
    if (busy || !pass.value || !window.crypto || !crypto.subtle) return;
    busy = true;
    var pw = pass.value, k = await derive(pw);
    busy = false; pass.value = '';
    if (!k) { pass.focus(); return; }
    key = k;
    openBook(current);
    if (!touchRec()) touchReady().then(function (ok) { if (ok && key) { heldPw = pw; touchBtn.hidden = false; } });
  });

  add.addEventListener('submit', function (e) {
    e.preventDefault();
    var v = input.value.trim(); if (!v) return;
    if (!pages[page].date) pages[page].date = parseDate(dateIn.value) || today();   // the first line fixes the page's date
    delete pages[page].auto;
    items.push({ text: v, state: 'open', at: Date.now() });
    input.value = ''; showPage(); save();
  });
})();
