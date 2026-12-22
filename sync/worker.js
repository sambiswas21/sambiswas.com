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
// searches the web. The collector then opens every link it returns and keeps
// only those that lead to a live posting.
const SWEEP_SYSTEM = 'You find open internship postings on company career sites. Report only postings you actually found in your search results, with the direct link to that one posting on the company\'s official careers site or its applicant tracking system (never a job board like LinkedIn, Indeed, Handshake or Glassdoor, and never a search page). If you are not sure a posting is real and open, leave it out. Answer with JSON only.';
async function sweepRoles(env, body) {
  let o; try { o = JSON.parse(body); } catch (e) { return null; }
  const cos = (Array.isArray(o.companies) ? o.companies : []).slice(0, 12).map(c => String(c).slice(0, 60));
  if (!cos.length || !env.ANTHROPIC_API_KEY) return null;
  const ask = 'Find open Summer 2027 internships in the United States at: ' + cos.join(', ') + '.\n' +
    'Only these kinds of roles: business analyst, systems analyst, business intelligence, operations analyst, process analyst; product manager, associate product manager, product owner, product analyst, product operations; project coordinator, project manager, program manager, scrum master, implementation manager; operations, strategy, management consulting, business operations; implementation consultant, solutions consultant, customer success, client services; marketing analyst, growth, market research, go-to-market; data analyst, reporting analyst, revenue operations, financial analyst.\n' +
    'Undergraduate internships only (no MBA, master\'s or PhD roles). Search each company\'s careers site.\n' +
    'Reply with a JSON array and nothing else: [{"company": "...", "title": "exact posting title", "location": "City, ST", "url": "direct posting link", "term": "Summer 2027", "posted": "YYYY-MM-DD or empty"}]. Use [] if you found none.';
  let messages = [{ role: 'user', content: ask }], res = null;
  for (let turn = 0; turn < 4; turn++) {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2026-10-21', 'anthropic-beta': 'server-side-fallback-2026-07-01' },
      body: JSON.stringify({ model: 'claude-opus-5-5', max_tokens: 16000, system: SWEEP_SYSTEM, messages, tools: [{ type: 'web_search_20260318', name: 'web_search', max_uses: 15 }], output_config: { effort: 'medium' }, fallbacks: 'default' }),
    });
    res = await r.json().catch(() => null);
    if (!r.ok || !res) return null;
    if (res.stop_reason !== 'pause_turn') break;
    messages = [...messages, { role: 'assistant', content: res.content }];
  }
  if (!res || res.stop_reason === 'refusal') return { roles: [] };
  const text = (res.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
  const a = text.indexOf('['), z = text.lastIndexOf(']');
  let roles = []; try { roles = JSON.parse(text.slice(a, z + 1)); } catch (e) {}
  return { roles: (Array.isArray(roles) ? roles : []).filter(x => x && typeof x.url === 'string' && /^https:\/\//.test(x.url)).slice(0, 80) };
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
  async fetch(req, env) {
    const h = cors(req);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    const reply = (body, status) => new Response(body, { status, headers: { ...h, 'Content-Type': 'application/json' } });

    const name = new URL(req.url).pathname.replace(/^\/+/, '');
    if (!STORES.includes(name) && !['contacts', 'ask', 'roles', 'roles-sweep'].includes(name)) return reply('{}', 404);

    // The daily collector on GitHub (see fromGitHub above), not the browser.
    if ((name === 'roles' || name === 'roles-sweep') && req.method === 'POST') {
      if (!(await fromGitHub(req))) return reply('{}', 401);
      const body = await req.text();
      if (body.length > 3_000_000) return reply('{}', 413);
      if (name === 'roles') { const n = await saveRoles(env, body); return n === false ? reply('{}', 400) : reply(JSON.stringify({ saved: n }), 200); }
      const out = await sweepRoles(env, body);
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
    if (name === 'roles-sweep') return reply('{}', 405);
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
        model: 'claude-opus-5-5',
        max_tokens: 16000,
        system: b.system,
        messages: b.messages,
        tools: TOOLS,
        thinking: { type: 'adaptive', block_binding: { prefix_mismatch_behavior: 'drop_block' } },
        output_config: { effort: 'medium' },
        cache_control: { type: 'ephemeral' },
        fallbacks: 'default',
      };
      if (typeof b.container === 'string') payload.container = b.container;
      const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': env.ANTHROPIC_API_KEY,
          'anthropic-version': '2026-10-21',
          'anthropic-beta': 'server-side-fallback-2026-07-01,thinking-binding-controls-2026-08-01',
        },
        body: JSON.stringify(payload),
      });
      return new Response(await r.text(), { status: r.status, headers: { ...h, 'Content-Type': 'application/json' } });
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
