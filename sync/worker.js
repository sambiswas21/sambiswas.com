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
// and SHEET_KEY (the key written in that script).
const ORIGINS = ['https://sambiswas.com', 'https://www.sambiswas.com'];
const BOOKS = ['mumbai', 'la', 'ny'];

function cors(req) {
  const o = req.headers.get('Origin');
  return {
    'Access-Control-Allow-Origin': ORIGINS.includes(o) ? o : ORIGINS[0],
    'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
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
    if (!BOOKS.includes(name) && name !== 'contacts') return reply('{}', 404);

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
    if (req.method === 'GET') {
      const v = await env.NOTES.get('book:' + name);
      return v ? reply(v, 200) : reply('{}', 404);
    }
    if (req.method === 'PUT') {
      const body = await req.text();
      if (body.length > 1_000_000) return reply('{}', 413);
      let o; try { o = JSON.parse(body); } catch (e) { return reply('{}', 400); }
      if (typeof o.iv !== 'string' || typeof o.ct !== 'string' || typeof o.t !== 'number') return reply('{}', 400);
      await env.NOTES.put('book:' + name, JSON.stringify({ iv: o.iv, ct: o.ct, t: o.t }));
      return reply('{}', 200);
    }
    return reply('{}', 405);
  },
};
