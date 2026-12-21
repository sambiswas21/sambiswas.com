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

    const url = new URL(req.url), name = url.pathname.replace(/^\/+/, '');

    // A visit to the public site (sent by pulse.js as the page closes). No
    // password: anyone's browser can send one. Kept: time, rough place (from
    // Cloudflare), device kind, new or returning, sections seen, seconds,
    // and the referring site. No IP address, nothing that names a person.
    if (name === 'hit') {
      if (req.method !== 'POST') return reply('{}', 405);
      const raw = await req.text();
      if (raw.length > 2000) return reply('{}', 413);
      let b = {}; try { b = JSON.parse(raw); } catch (e) {}
      const cf = req.cf || {}, clip = (v, n) => String(v || '').slice(0, n);
      const hit = {
        t: Date.now(),
        c: clip(cf.city, 60), r: clip(cf.region, 60), k: clip(cf.country, 2),
        d: b.d === 'm' ? 'm' : 'd', n: b.n ? 1 : 0,
        s: Array.isArray(b.s) ? b.s.filter(x => ['top', 'about', 'contact', 'notebook', 'touch'].includes(x)).slice(0, 5) : [],
        sec: Math.max(0, Math.min(36000, Math.round(+b.sec || 0))),
        ref: clip(b.ref, 80).replace(/[^a-z0-9.\-]/gi, ''),
      };
      const key = 'hits:' + new Date().toISOString().slice(0, 10);
      let list = []; try { list = JSON.parse(await env.NOTES.get(key)) || []; } catch (e) {}
      if (list.length < 3000) { list.push(hit); await env.NOTES.put(key, JSON.stringify(list), { expirationTtl: 60 * 60 * 24 * 120 }); }
      return reply('{}', 200);
    }

    if (!STORES.includes(name) && name !== 'contacts' && name !== 'ask' && name !== 'pulse') return reply('{}', 404);

    const tok = (req.headers.get('Authorization') || '').replace(/^Bearer /, '');
    if (!/^[0-9a-f]{64}$/.test(tok)) return reply('{}', 401);
    const want = await env.NOTES.get('auth');
    const got = await sha(tok);
    if (!want) await env.NOTES.put('auth', got);          // first sync claims the server
    else if (want !== got) return reply('{}', 401);

    if (name === 'contacts') {
      if (req.method !== 'GET' || !env.SHEET_URL || !env.SHEET_KEY) return reply('{}', 404);
      const r = await fetch(env.SHEET_URL + '?key=' + encodeURIComponent(env.SHEET_KEY), { redirect: 'follow' });
      let j = null; try { j = await r.json(); } catch (e) {}
      if (!j || !Array.isArray(j.rows)) return reply('{}', 502);
      return reply(JSON.stringify({ rows: j.rows }), 200);
    }
    // Sam's private view of the visits: the last N days (default 30, max 120).
    if (name === 'pulse') {
      if (req.method !== 'GET') return reply('{}', 405);
      const days = Math.max(1, Math.min(120, +url.searchParams.get('days') || 30)), keys = [];
      for (let i = 0; i < days; i++) keys.push('hits:' + new Date(Date.now() - i * 864e5).toISOString().slice(0, 10));
      const lists = await Promise.all(keys.map(k => env.NOTES.get(k)));
      const hits = [];
      lists.forEach(v => { if (v) { try { hits.push(...JSON.parse(v)); } catch (e) {} } });
      return reply(JSON.stringify({ hits }), 200);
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
