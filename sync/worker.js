// Sync server for the private notebooks on sambiswas.com (a Cloudflare Worker).
//
// It only ever sees ENCRYPTED notebooks: the browser encrypts with a key made
// from the password before anything is sent, so this server cannot read the
// notes. Requests carry a sync token (also made from the password, but a
// different value from the key). The server keeps only a SHA-256 of that
// token, saved the first time the site syncs, and refuses any other token.
//
// Needs one KV namespace bound as NOTES. For the contacts view it also needs
// two secrets: SHEET_URL (the sheet's Apps Script web app, ending in /exec)
// and SHEET_KEY (the key written in that script). For "ask Claude" it needs
// the secret ANTHROPIC_API_KEY; the browser sends the conversation, this
// server adds the key and fixed settings, and passes Claude's reply back.
const ORIGINS = ['https://sambiswas.com', 'https://www.sambiswas.com'];
const BOOKS = ['mumbai', 'la', 'ny'];
// encrypted stores: the notebooks, Claude's shared memory, one conversation per notebook
const STORES = [...BOOKS, 'me', ...BOOKS.map(b => 'chat-' + b)];
const ASKS_PER_DAY = 300;
const TOOLS = [
  { type: 'web_search_20260318', name: 'web_search', max_uses: 3 },
  {
    name: 'remember',
    description: 'Save a short memory note that you will see in future conversations. about="me" for things about Sam that matter in every notebook; about="here" for things specific to this notebook.',
    input_schema: { type: 'object', properties: { about: { type: 'string', enum: ['me', 'here'] }, note: { type: 'string', description: 'One short sentence.' } }, required: ['about', 'note'] },
  },
  {
    name: 'forget',
    description: 'Remove a memory note that is wrong or out of date. Give the note text as it appears in memory.',
    input_schema: { type: 'object', properties: { about: { type: 'string', enum: ['me', 'here'] }, note: { type: 'string' } }, required: ['about', 'note'] },
  },
  {
    name: 'add_lines',
    description: 'Add checklist lines to a dated page of this notebook. Use only when Sam asks to add, plan or schedule something.',
    input_schema: { type: 'object', properties: { lines: { type: 'array', items: { type: 'string' } }, date: { type: 'string', description: 'mm/dd/yy; defaults to today' } }, required: ['lines'] },
  },
];

// ----- Claude, within a monthly budget -----
// Every call to Claude goes through here. The cost of each answer is worked
// out from the usage the API reports and added to this month's total (KV
// "spend:YYYY-MM", in dollars, UTC months). Once the total reaches BUDGET, no
// more calls are made until next month. BUDGET sits below Sam's $5 a month
// because the call that crosses the line still finishes.
const MODEL = 'claude-haiku-5-5';
const BUDGET = 4.5;
function price(u) {
  const read = u.cache_read_input_tokens || 0, write = u.cache_creation_input_tokens || 0, fresh = u.input_tokens || 0;
  const long = read + write + fresh > 100000 ? 5 : 1;    // prompts over 100K tokens cost five times as much
  const tokens = (fresh * 0.1 + write * 0.125 + read * 0.01 + (u.output_tokens || 0) * 0.5) * long / 1e6;
  return tokens + ((u.server_tool_use || {}).web_search_requests || 0) * 0.01;
}
// Returns { status, body } with the API's JSON as text, or null if it could
// not be reached. waitUntil: the cost is counted even if the browser leaves.
function claude(env, ctx, payload, beta) {
  const run = (async () => {
    const month = 'spend:' + new Date().toISOString().slice(0, 7);
    if ((+(await env.NOTES.get(month)) || 0) >= BUDGET) return { status: 429, body: '{"error":"this month\'s Claude budget is used up; it starts again on the 1st"}' };
    const headers = { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2026-10-21' };
    if (beta) headers['anthropic-beta'] = beta;
    const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers, body: JSON.stringify({ model: MODEL, ...payload }) }).catch(() => null);
    if (!r) return null;
    const body = await r.text();
    let u = null; try { u = JSON.parse(body).usage; } catch (e) {}
    if (u) await env.NOTES.put(month, String((+(await env.NOTES.get(month)) || 0) + price(u)), { expirationTtl: 400 * 86400 });
    return { status: r.status, body };
  })();
  ctx.waitUntil(run.catch(() => {}));
  return run;
}

// ----- "apply": the daily internship list for the New York notebook -----
// A GitHub Actions job in the site's repo (.github/workflows/roles.yml)
// collects the list each morning and sends it here. It proves who it is with
// GitHub's signed identity token (OIDC), so no extra secret is needed: only
// that workflow, on the main branch of that repo, is let in.
const REPO = 'sambiswas21/sambiswas.com';
const AUDIENCE = 'sambiswas-notes';
function b64url(s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); return Uint8Array.from(atob(s + '='.repeat((4 - s.length % 4) % 4)), c => c.charCodeAt(0)); }
async function fromGitHub(req) {
  const t = (req.headers.get('Authorization') || '').replace(/^Bearer /, '').split('.');
  if (t.length !== 3) return false;
  let head, claims;
  try { head = JSON.parse(new TextDecoder().decode(b64url(t[0]))); claims = JSON.parse(new TextDecoder().decode(b64url(t[1]))); } catch (e) { return false; }
  if (head.alg !== 'RS256') return false;
  const keys = await fetch('https://token.actions.githubusercontent.com/.well-known/jwks', { cf: { cacheTtl: 3600 } }).then(r => r.json()).catch(() => null);
  const jwk = keys && (keys.keys || []).find(k => k.kid === head.kid);
  if (!jwk) return false;
  const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64url(t[2]), new TextEncoder().encode(t[0] + '.' + t[1]));
  const now = Date.now() / 1000;
  return ok && claims.iss === 'https://token.actions.githubusercontent.com' && claims.aud === AUDIENCE &&
    claims.repository === REPO && claims.ref === 'refs/heads/main' &&
    String(claims.workflow_ref || '').startsWith(REPO + '/.github/workflows/roles.yml@') &&
    claims.exp > now && (claims.nbf || 0) <= now + 60;
}
// Keeps when each role was first seen, so the site can mark what is new today.
async function saveRoles(env, body) {
  let o; try { o = JSON.parse(body); } catch (e) { return false; }
  if (!o || !Array.isArray(o.roles)) return false;
  let before = {}; try { before = JSON.parse(await env.NOTES.get('roles') || '{}'); } catch (e) {}
  const first = {}; (before.roles || []).forEach(r => { first[r.id] = r.first; });
  const now = Date.now(), clean = s => String(s || '').slice(0, 300);
  const roles = o.roles.slice(0, 3000).filter(r => r && /^[0-9a-f]{16}$/.test(r.id) && /^https:\/\//.test(r.url)).map(r => ({
    id: r.id, co: clean(r.co), title: clean(r.title), fam: clean(r.fam), url: clean(r.url).slice(0, 600), src: clean(r.src),
    places: (Array.isArray(r.places) ? r.places : []).slice(0, 6).map(clean), posted: +r.posted || 0, first: first[r.id] || now,
  }));
  await env.NOTES.put('roles', JSON.stringify({ updated: now, roles }));
  return roles.length;
}
// For big companies whose career sites the collector cannot read, Claude
// searches the web once a day: ten companies, at most ten searches. It stops
// at SWEEP_SHARE of the month's budget so "ask" always has some left. The collector
// then opens every link it returns and keeps
// only those that lead to a live posting.
const SWEEPS = 10, SWEEP_SHARE = 3.75;
const SWEEP_SYSTEM = 'You find open internship postings on company career sites. Report only postings you actually found in your search results, with the direct link to that one posting on the company\'s official careers site or its applicant tracking system (never a job board like LinkedIn, Indeed, Handshake or Glassdoor, and never a search page). If you are not sure a posting is real and open, leave it out. Answer with JSON only.';
async function sweepRoles(env, ctx, body) {
  let o; try { o = JSON.parse(body); } catch (e) { return null; }
  const cos = (Array.isArray(o.companies) ? o.companies : []).slice(0, 12).map(c => String(c).slice(0, 60));
  if (!cos.length || !env.ANTHROPIC_API_KEY) return null;
  const ask = 'Today is ' + new Date().toISOString().slice(0, 10) + '. Find open Summer 2027 internships in the United States at: ' + cos.join(', ') + '.\n' +
    'Only these kinds of roles: business analyst, systems analyst, business intelligence, operations analyst, process analyst; product manager, associate product manager, product owner, product analyst, product operations; project coordinator, project manager, program manager, scrum master, implementation manager; operations, strategy, management consulting, business operations; implementation consultant, solutions consultant, customer success, client services; marketing analyst, growth, market research, go-to-market; data analyst, reporting analyst, revenue operations, financial analyst.\n' +
    'Undergraduate internships only (no MBA, master\'s or PhD roles). You have ' + SWEEPS + ' web searches in total, so use one per company, aimed at its careers site.\n' +
    'Reply with a JSON array and nothing else: [{"company": "...", "title": "exact posting title", "location": "City, ST", "url": "direct posting link", "term": "Summer 2027", "posted": "YYYY-MM-DD or empty"}]. Use [] if you found none.';
  let messages = [{ role: 'user', content: ask }], res = null, used = 0;
  if ((+(await env.NOTES.get('spend:' + new Date().toISOString().slice(0, 7))) || 0) >= SWEEP_SHARE) return { roles: [], note: 'monthly share used up' };
  for (let turn = 0; turn < 3; turn++) {
    const r = await claude(env, ctx, {
      max_tokens: 16000, system: SWEEP_SYSTEM, messages, output_config: { effort: 'medium' },
      thinking: { type: 'adaptive', block_binding: { prefix_mismatch_behavior: 'drop_block' } },
      tools: [{ type: 'web_search_20260318', name: 'web_search', max_uses: Math.max(1, SWEEPS - used) }],
    }, 'thinking-binding-controls-2026-08-01');
    if (!r || r.status !== 200) return null;
    try { res = JSON.parse(r.body); } catch (e) { return null; }
    used += ((res.usage || {}).server_tool_use || {}).web_search_requests || 0;
    if (res.stop_reason !== 'pause_turn') break;
    messages = [...messages, { role: 'assistant', content: res.content }];
  }
  if (!res || res.stop_reason === 'refusal') return { roles: [] };
  const text = (res.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
  const a = text.indexOf('['), z = text.lastIndexOf(']');
  let roles = []; try { roles = JSON.parse(text.slice(a, z + 1)); } catch (e) {}
  return { roles: (Array.isArray(roles) ? roles : []).filter(x => x && typeof x.url === 'string' && /^https:\/\//.test(x.url)).slice(0, 80) };
}

// ----- news: the left column of the New York notebook -----
// Headlines from The New York Times' public RSS feeds, kept for 15 minutes,
// plus a one-line brief Claude writes in its own words from the top stories
// (at most every 6 hours). Each headline links to the article on nytimes.com.
const NEWS = { top: 'HomePage', business: 'Business', technology: 'Technology' };
function unxml(s) {
  return String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, '')
    .replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n)).replace(/&#x([0-9a-f]+);/gi, (m, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
}
function xtag(x, t) { const m = new RegExp('<' + t + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + t + '>').exec(x); return m ? unxml(m[1]) : ''; }
async function headlines(env, s) {
  const key = 'news:' + s;
  let had = null; try { had = JSON.parse(await env.NOTES.get(key) || 'null'); } catch (e) {}
  if (had && Date.now() - had.t < 15 * 60e3) return had;
  const r = await fetch(`https://rss.nytimes.com/services/xml/rss/nyt/${NEWS[s]}.xml`, { headers: { 'user-agent': 'Mozilla/5.0 (personal news reader)' } }).catch(() => null);
  if (!r || !r.ok) return had;
  const xml = await r.text();
  const items = xml.split(/<item[\s>]/).slice(1).map(x => {
    const url = xtag(x, 'link');
    const sec = (/nytimes\.com\/(?:\d{4}\/\d{2}\/\d{2}\/)?(?:[a-z]{2}\/)?([a-z-]+)\//.exec(url) || [])[1] || '';
    return { title: xtag(x, 'title').slice(0, 300), url, sum: xtag(x, 'description').slice(0, 400), at: Date.parse(xtag(x, 'pubDate')) || 0, sec: sec.replace(/-/g, ' ') };
  }).filter(i => i.title && /^https:\/\/(www\.)?nytimes\.com\//.test(i.url)).slice(0, 14);
  if (!items.length) return had;
  const out = { t: Date.now(), items };
  await env.NOTES.put(key, JSON.stringify(out));
  return out;
}
async function brief(env, ctx, items) {
  let had = null; try { had = JSON.parse(await env.NOTES.get('news:brief') || 'null'); } catch (e) {}
  if ((had && Date.now() - had.t < 6 * 3600e3) || !env.ANTHROPIC_API_KEY || !items.length) return had;
  const list = items.slice(0, 12).map(i => '- ' + i.title + (i.sum ? ': ' + i.sum : '')).join('\n');
  const r = await claude(env, ctx, {
    max_tokens: 1000, output_config: { effort: 'low' },
    system: 'You write a one-line morning news brief for a busy student. In your own words (never copy a headline), give the 3 most important things happening, separated by semicolons. At most 30 words. Plain text, no quotes, no lead-in.',
    messages: [{ role: 'user', content: 'Today\'s top stories:\n' + list }],
  });
  let d = null; try { d = r && r.status === 200 ? JSON.parse(r.body) : null; } catch (e) {}
  const text = d && d.stop_reason !== 'refusal' ? (d.content || []).filter(b => b.type === 'text').map(b => b.text).join('').trim() : '';
  if (!text) return had;
  const out = { t: Date.now(), text: text.slice(0, 300) };
  await env.NOTES.put('news:brief', JSON.stringify(out));
  return out;
}

function cors(req) {
  const o = req.headers.get('Origin');
  return {
    'Access-Control-Allow-Origin': ORIGINS.includes(o) ? o : ORIGINS[0],
    'Access-Control-Allow-Methods': 'GET, PUT, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  };
}
async function sha(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export default {
  async fetch(req, env, ctx) {
    const h = cors(req);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    const reply = (body, status) => new Response(body, { status, headers: { ...h, 'Content-Type': 'application/json' } });

    const name = new URL(req.url).pathname.replace(/^\/+/, '');
    if (!STORES.includes(name) && !['contacts', 'ask', 'roles', 'roles-search', 'news'].includes(name)) return reply('{}', 404);

    // The daily collector on GitHub (see fromGitHub above), not the browser.
    if ((name === 'roles' || name === 'roles-search') && req.method === 'POST') {
      if (!(await fromGitHub(req))) return reply('{}', 401);
      const body = await req.text();
      if (body.length > 3_000_000) return reply('{}', 413);
      if (name === 'roles') { const n = await saveRoles(env, body); return n === false ? reply('{}', 400) : reply(JSON.stringify({ saved: n }), 200); }
      const out = await sweepRoles(env, ctx, body);
      return out ? reply(JSON.stringify(out), 200) : reply('{"roles":[]}', 502);
    }

    const tok = (req.headers.get('Authorization') || '').replace(/^Bearer /, '');
    if (!/^[0-9a-f]{64}$/.test(tok)) return reply('{}', 401);
    const want = await env.NOTES.get('auth');
    const got = await sha(tok);
    if (!want) await env.NOTES.put('auth', got);          // first sync claims the server
    else if (want !== got) return reply('{}', 401);

    if (name === 'roles') {
      if (req.method !== 'GET') return reply('{}', 405);
      return reply((await env.NOTES.get('roles')) || '{"updated":0,"roles":[]}', 200);
    }
    if (name === 'roles-search') return reply('{}', 405);
    if (name === 'news') {
      if (req.method !== 'GET') return reply('{}', 405);
      const s = new URL(req.url).searchParams.get('s') || 'top';
      if (!NEWS[s]) return reply('{}', 400);
      const got = await headlines(env, s);
      if (!got) return reply('{"items":[]}', 502);
      const top = s === 'top' ? got : await headlines(env, 'top');
      const b = await brief(env, ctx, (top && top.items) || []);
      return reply(JSON.stringify({ items: got.items, t: got.t, brief: b ? b.text : '' }), 200);
    }
    if (name === 'contacts') {
      if (req.method !== 'GET' || !env.SHEET_URL || !env.SHEET_KEY) return reply('{}', 404);
      const r = await fetch(env.SHEET_URL + '?key=' + encodeURIComponent(env.SHEET_KEY), { redirect: 'follow' });
      let j = null; try { j = await r.json(); } catch (e) {}
      if (!j || !Array.isArray(j.rows)) return reply('{}', 502);
      return reply(JSON.stringify({ rows: j.rows }), 200);
    }
    if (name === 'ask') {
      if (req.method !== 'POST') return reply('{}', 405);
      if (!env.ANTHROPIC_API_KEY) return reply('{"error":"ask is not set up yet (no ANTHROPIC_API_KEY)"}', 503);
      const day = 'asks:' + new Date().toISOString().slice(0, 10);
      const used = +(await env.NOTES.get(day)) || 0;
      if (used >= ASKS_PER_DAY) return reply('{"error":"daily limit reached"}', 429);
      await env.NOTES.put(day, String(used + 1), { expirationTtl: 172800 });
      const raw = await req.text();
      if (raw.length > 4_000_000) return reply('{"error":"conversation too long"}', 413);
      let b; try { b = JSON.parse(raw); } catch (e) { return reply('{"error":"bad request"}', 400); }
      if (typeof b.system !== 'string' || !Array.isArray(b.messages) || !b.messages.length) return reply('{"error":"bad request"}', 400);
      const payload = {
        max_tokens: 16000,
        system: b.system,
        messages: b.messages,
        tools: TOOLS,
        thinking: { type: 'adaptive', block_binding: { prefix_mismatch_behavior: 'drop_block' } },
        output_config: { effort: 'medium' },
        cache_control: { type: 'ephemeral' },
      };
      if (typeof b.container === 'string') payload.container = b.container;
      const r = await claude(env, ctx, payload, 'thinking-binding-controls-2026-08-01');
      return r ? reply(r.body, r.status) : reply('{"error":"could not reach Claude"}', 502);
    }
    if (req.method === 'GET') {
      const v = await env.NOTES.get('book:' + name);
      return v ? reply(v, 200) : reply('{}', 404);
    }
    if (req.method === 'PUT') {
      const body = await req.text();
      if (body.length > (name.startsWith('chat-') ? 4_000_000 : 1_000_000)) return reply('{}', 413);
      let o; try { o = JSON.parse(body); } catch (e) { return reply('{}', 400); }
      if (typeof o.iv !== 'string' || typeof o.ct !== 'string' || typeof o.t !== 'number') return reply('{}', 400);
      await env.NOTES.put('book:' + name, JSON.stringify({ iv: o.iv, ct: o.ct, t: o.t }));
      return reply('{}', 200);
    }
    return reply('{}', 405);
  },
};
