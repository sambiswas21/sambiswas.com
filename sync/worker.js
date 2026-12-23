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
    const cost = u ? price(u) : 0, spent = (+(await env.NOTES.get(month)) || 0) + cost;
    if (cost) await env.NOTES.put(month, String(spent), { expirationTtl: 400 * 86400 });
    return { status: r.status, body, cost, spent };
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
  const mine = await foundRoles(env), first = {}; [...mine, ...(before.roles || [])].forEach(r => { first[r.id] = r.first; });
  const now = Date.now(), clean = s => String(s || '').slice(0, 300);
  const roles = o.roles.slice(0, 3000).filter(r => r && /^[0-9a-f]{16}$/.test(r.id) && /^https:\/\//.test(r.url)).map(r => ({
    id: r.id, co: clean(r.co), title: clean(r.title), fam: clean(r.fam), url: clean(r.url).slice(0, 600), src: clean(r.src),
    places: (Array.isArray(r.places) ? r.places : []).slice(0, 6).map(clean), posted: +r.posted || 0, first: first[r.id] || now,
  }));
  await env.NOTES.put('roles', JSON.stringify({ updated: now, roles }));
  if (Array.isArray(o.covered)) await env.NOTES.put('roles-covered', JSON.stringify(o.covered.slice(0, 5000).map(clean)));
  // Roles found with the search button were checked again by this run: the
  // ones it no longer lists have closed (or now come from a free source).
  const open = new Set(roles.map(r => r.id)), kept = mine.filter(r => open.has(r.id) || !(+o.started > r.first));
  if (kept.length !== mine.length) await env.NOTES.put('roles-found', JSON.stringify(kept));
  return roles.length;
}
async function foundRoles(env) { try { return JSON.parse(await env.NOTES.get('roles-found') || '[]'); } catch (e) { return []; } }

// ----- the "search" button -----
// For big companies whose career sites the daily run cannot read, Claude
// searches the web, only when Sam clicks "search". Each click takes the next
// few companies from Sam's big-name list, with one web search each (about ten
// cents a click). Every link is opened and only live postings are kept, in KV
// "roles-found"; the daily run checks them again each morning.
const PER_CLICK = 5;
const SEARCH_SYSTEM = 'You find open internship postings on company career sites. Report only postings you actually found in your search results, with the direct link to that one posting on the company\'s official careers site or its applicant tracking system (never a job board like LinkedIn, Indeed, Handshake or Glassdoor, and never a search page). If you are not sure a posting is real and open, leave it out. Answer with JSON only.';
async function searchRoles(env, ctx, body) {
  let o; try { o = JSON.parse(body); } catch (e) { return { status: 400, error: 'bad request' }; }
  const names = [...new Set((Array.isArray(o.companies) ? o.companies : []).map(c => String(c).trim().slice(0, 60)).filter(Boolean))].slice(0, 200);
  let covered = []; try { covered = JSON.parse(await env.NOTES.get('roles-covered') || '[]'); } catch (e) {}
  covered = new Set(covered.map(c => String(c).toLowerCase()));
  const left = names.filter(c => !covered.has(c.toLowerCase()));
  if (!left.length) return { status: 400, error: 'the daily list already covers every company on your list' };
  const from = (+(await env.NOTES.get('search-next')) || 0) % left.length;
  const cos = left.slice(from).concat(left.slice(0, from)).slice(0, PER_CLICK);
  const ask = 'Today is ' + new Date().toISOString().slice(0, 10) + '. Find open Summer 2027 internships in the United States at: ' + cos.join(', ') + '.\n' +
    'You have ' + PER_CLICK + ' web searches in total, so use one per company.\n' +
    'Only these kinds of roles: business analyst, systems analyst, business intelligence, operations analyst, process analyst; product manager, associate product manager, product owner, product analyst, product operations; project coordinator, project manager, program manager, scrum master, implementation manager; operations, strategy, management consulting, business operations; implementation consultant, solutions consultant, customer success, client services; marketing analyst, growth, market research, go-to-market; data analyst, reporting analyst, revenue operations, financial analyst.\n' +
    'Undergraduate internships only (no MBA, master\'s or PhD roles).\n' +
    'Reply with a JSON array and nothing else: [{"company": "...", "title": "exact posting title", "location": "City, ST", "url": "direct posting link", "term": "Summer 2027", "posted": "YYYY-MM-DD or empty"}]. Use [] if you found none.';
  let messages = [{ role: 'user', content: ask }], res = null, cost = 0, spent = 0, used = 0;
  for (let turn = 0; turn < 2; turn++) {
    const r = await claude(env, ctx, {
      max_tokens: 8000, system: SEARCH_SYSTEM, messages, output_config: { effort: 'medium' },
      thinking: { type: 'adaptive', block_binding: { prefix_mismatch_behavior: 'drop_block' } },
      tools: [{ type: 'web_search_20260318', name: 'web_search', max_uses: Math.max(1, PER_CLICK - used) }],
    }, 'thinking-binding-controls-2026-08-01');
    if (!r) return { status: 502, error: 'could not reach Claude' };
    try { res = JSON.parse(r.body); } catch (e) { return { status: 502, error: 'no answer from Claude' }; }
    if (r.status !== 200) return { status: r.status, error: (res.error && res.error.message) || res.error || 'no answer from Claude' };
    cost += r.cost; spent = r.spent; used += ((res.usage || {}).server_tool_use || {}).web_search_requests || 0;
    if (res.stop_reason !== 'pause_turn') break;
    messages = [...messages, { role: 'assistant', content: res.content }];
  }
  await env.NOTES.put('search-next', String((from + cos.length) % left.length));
  const text = res.stop_reason === 'refusal' ? '' : (res.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
  let got = []; try { got = JSON.parse(text.slice(text.indexOf('['), text.lastIndexOf(']') + 1)); } catch (e) {}
  const now = Date.now(), clean = x => String(x || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  let had = {}; try { had = JSON.parse(await env.NOTES.get('roles') || '{}'); } catch (e) {}
  const same = x => (x.co + '|' + x.title).toLowerCase().replace(/[^a-z0-9|]/g, '');
  const mine = await foundRoles(env), known = [...mine, ...(had.roles || [])], ids = new Set(known.map(x => x.id)), keys = new Set(known.map(same)), picks = [];
  for (const j of Array.isArray(got) ? got : []) {
    if (!j || !/^https:\/\//.test(j.url) || !j.company || !j.title) continue;
    const posted = Date.parse(j.posted) || 0, title = clean(j.title), fam = family(title), places = usPlaces([clean(j.location)]);
    if (!fam || !places.length || !summer2027(title, posted, /2027/.test(j.term || ''))) continue;
    const url = String(j.url).slice(0, 600), id = (await sha(url.replace(/[?#].*$/, '').replace(/\/apply\/?$/, ''))).slice(0, 16);
    const x = { id, co: clean(j.company), title, fam, url, src: 'claude', places, posted: Math.min(posted, now), first: now };
    if (ids.has(id) || keys.has(same(x))) continue;
    ids.add(id); keys.add(same(x)); picks.push(x);
  }
  const live = await Promise.all(picks.slice(0, 12).map(x => isOpen(x).catch(() => false)));
  const roles = picks.filter((x, i) => live[i]);
  if (roles.length) await env.NOTES.put('roles-found', JSON.stringify([...roles, ...mine].slice(0, 300)));
  return { status: 200, companies: cos, roles, cost, spent, budget: BUDGET };
}
// Opens a posting's page (the same test as alive() in tools/roles/collect.mjs).
const DEAD = /no longer (available|accepting|open|active)|position (has been )?(filled|closed)|job (posting )?(is )?(closed|expired|not found)|this job (has|is) (expired|closed)|page (you|you're) looking for|404 not found|posting (has )?(closed|expired)/i;
async function isOpen(x) {
  const opt = { headers: { 'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36', accept: 'application/json, text/html;q=0.9' }, signal: AbortSignal.timeout(15000) };
  const m = /^https:\/\/(([a-z0-9-]+)\.wd\d+\.myworkdayjobs\.com)\/(?:[a-z]{2}-[A-Z]{2}\/)?([^/]+)(\/job\/.+?)(?:[?#].*)?$/.exec(x.url);
  if (m) {   // a Workday page is drawn by script, so ask Workday's own data
    const r = await fetch(`https://${m[1]}/wday/cxs/${m[2]}/${m[3]}${m[4]}`, opt);
    const d = r.ok ? await r.json().catch(() => null) : null;
    return !!(d && d.jobPostingInfo && d.jobPostingInfo.canApply !== false);
  }
  const r = await fetch(x.url, opt);
  if (!r.ok || !r.body) return false;
  if (/[?&](error|gh_err)=|\/(search|jobs)\/?(\?|$)/i.test(r.url) && r.url !== x.url) return false;   // sent back to a job search page
  // The first 100 KB is enough, and keeps the work small.
  const rd = r.body.getReader(), dec = new TextDecoder(); let page = '';
  while (page.length < 100000) { const c = await rd.read(); if (c.done) break; page += dec.decode(c.value, { stream: true }); }
  rd.cancel().catch(() => {});
  if (DEAD.test(page)) return false;
  const words = x.title.toLowerCase().split(/[^a-z]+/).filter(w => w.length > 4 && !/intern|summer/.test(w)), low = page.toLowerCase();
  return !words.length || words.filter(w => low.includes(w)).length >= Math.min(2, words.length);
}

// ----- which postings count (a copy of tools/roles/match.mjs; change both) -----
// Sam's role families (2026-12-22). A title must match one of these after the
// word "intern" is set aside.
const FAMILIES = [
  ['business analysis', /business (analy|systems)|systems analy|business intelligence|\bbi (analyst|intern)|operations analy|process (analy|improvement|excellence)/i],
  ['product', /^\W*((ai|digital|technical|associate) )?product( (&|and) \w+)?\W*(-.*)?$|product (manag|owner|analy|operations|ops\b|strategy|lead|planning|specialist|solutions|innovation)|offering manag|associate product manager|\bapm\b|\bpm intern|product management/i],
  ['project & program', /project (coordinat|manag|management|analy)|program(me)? (manag|coordinat|analy)|\bpmo\b|scrum|implementation manag|delivery manag|technical program/i],
  ['operations & strategy', /operations manag|strateg|management consult|business operations|biz ?ops|corporate development|chief of staff|\bconsult(ing|ant)\b|transformation/i],
  ['client & implementation', /implementation (consult|specialist|analy)|solutions? consult|customer success|client (services|success|solutions)/i],
  ['marketing & growth', /marketing analy|growth|market research|market intelligence|go[- ]to[- ]market|\bgtm\b|product marketing|marketing strateg/i],
  ['data & finance', /data analy|reporting analy|revenue operations|\brev ?ops\b|sales operations|financial analy|finance analy|\bfp&a\b|business analytics|analytics intern|insights analy/i],
];

// Titles that look close but are not this kind of job, or not for an undergrad.
const NOT = /internship program|early (careers?|talent) program|\bsr\.?\s|\bsenior\b|career growth|talent (management|acquisition)|recruit|drug|analytical development|substance|biolog|chemistry|software|developer|\bengineer(ing)?\b|scientist|(?<!market )research(er)?\b(?! analyst)|hardware|mechanical|electrical|civil|chemical|structural|geospatial|environmental|nurs(e|ing)|clinical|pharm|laborator|\baudit|\btax\b|legal|paralegal|warehouse|driver|technician|teacher|graphic|ux\b|ui\b|designer|\bmba\b|ph\.?d|doctoral|master'?s|\bgraduate\b|\bgrad\b|\bjd\b|law clerk|medical|veterinar|construction|manufacturing engineer|machinist|welder/i;

const INTERN = /\bintern(ship)?s?\b|summer (analyst|associate|internship|intern)/i;

function family(title) {
  if (!INTERN.test(title) || NOT.test(title)) return null;
  const t = title.replace(/\b(summer|internship|intern|2027)\b/gi, ' ');
  for (const [name, re] of FAMILIES) if (re.test(t)) return name;
  return null;
}

// Summer 2027: a title that names another year or another season is out. A
// title with no year counts when it was posted after July 2026, when summer
// 2027 hiring opens; without a date it is kept only if the source says 2027.
const SUMMER_OPENS = Date.UTC(2026, 6, 1);
function summer2027(title, posted, sourceSays) {
  if (/\b2026\b|\b2028\b/.test(title) && !/\b2027\b/.test(title)) return false;
  if (/\b(fall|autumn|spring|winter)\b/i.test(title) && !/summer/i.test(title)) return false;
  if (/\bco-?op\b/i.test(title) && !/summer/i.test(title)) return false;
  if (/\b2027\b/.test(title) || sourceSays) return true;
  return !!posted && posted >= SUMMER_OPENS;
}

// United States. A posting counts if any of its places is in the US; places
// abroad are dropped from what is shown.
const STATES = 'Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming|District of Columbia';
const ABBR = 'AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC';
const US = new RegExp(`\\b(${STATES})\\b|United States|\\bUSA\\b|\\bU\\.S\\.?A?\\b|Bay Area|Silicon Valley|Remote in USA`, 'i');
const US_CODE = new RegExp(`(^|,|-|\\s)\\s*(${ABBR}|US|NYC|SF)\\b`);   // capitals only: "NY", not "ny"
const ABROAD = /canada|toronto|vancouver|montr[eé]al|ottawa|calgary|ontario|british columbia|quebec|\bU\.?K\.?\b|united kingdom|england|london|scotland|ireland|dublin|india|bangalore|bengaluru|hyderabad|mumbai|pune|chennai|delhi|gurgaon|noida|germany|berlin|munich|france|paris|spain|madrid|barcelona|italy|milan|netherlands|amsterdam|poland|warsaw|krak[oó]w|israel|tel aviv|singapore|japan|tokyo|china|shanghai|beijing|hong kong|taiwan|korea|seoul|australia|sydney|melbourne|mexico|brazil|s[aã]o paulo|argentina|colombia|costa rica|philippines|manila|switzerland|zurich|sweden|stockholm|denmark|norway|finland|portugal|lisbon|romania|czech|prague|hungary|budapest|uae|dubai|south africa|nigeria|kenya|egypt|vietnam|indonesia|malaysia|thailand|new zealand|belgium|austria|vienna|luxembourg|chile|peru|emea|apac|latam/i;
function usPlaces(places) {
  return places.map(p => String(p || '').trim()).filter(p => p && !ABROAD.test(p) && (US.test(p) || US_CODE.test(p) || /^remote$/i.test(p)));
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
    if (!STORES.includes(name) && !['contacts', 'ask', 'roles', 'roles-found', 'search', 'news'].includes(name)) return reply('{}', 404);

    // The daily collector on GitHub (see fromGitHub above), not the browser.
    if ((name === 'roles' || name === 'roles-found') && req.method === 'POST') {
      if (!(await fromGitHub(req))) return reply('{}', 401);
      const body = await req.text();
      if (body.length > 3_000_000) return reply('{}', 413);
      if (name === 'roles') { const n = await saveRoles(env, body); return n === false ? reply('{}', 400) : reply(JSON.stringify({ saved: n }), 200); }
      return reply(JSON.stringify({ roles: await foundRoles(env) }), 200);
    }

    const tok = (req.headers.get('Authorization') || '').replace(/^Bearer /, '');
    if (!/^[0-9a-f]{64}$/.test(tok)) return reply('{}', 401);
    const want = await env.NOTES.get('auth');
    const got = await sha(tok);
    if (!want) await env.NOTES.put('auth', got);          // first sync claims the server
    else if (want !== got) return reply('{}', 401);

    if (name === 'roles') {
      if (req.method !== 'GET') return reply('{}', 405);
      let d = null; try { d = JSON.parse(await env.NOTES.get('roles')); } catch (e) {}
      d = d || { updated: 0, roles: [] };
      const ids = new Set(d.roles.map(r => r.id));
      d.roles = [...(await foundRoles(env)).filter(r => !ids.has(r.id)), ...d.roles];
      return reply(JSON.stringify(d), 200);
    }
    if (name === 'roles-found') return reply('{}', 405);
    if (name === 'search') {
      if (req.method !== 'POST') return reply('{}', 405);
      if (!env.ANTHROPIC_API_KEY) return reply('{"error":"search is not set up yet (no ANTHROPIC_API_KEY)"}', 503);
      const { status, ...out } = await searchRoles(env, ctx, await req.text());
      return reply(JSON.stringify(out), status);
    }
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
