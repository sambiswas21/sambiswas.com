// Daily internship collector for the "apply" view in the New York notebook.
// Runs on GitHub Actions (.github/workflows/roles.yml), once a day.
//
// 1. Reads Simplify's open Summer 2027 list, and from every link in it learns
//    which job boards (Greenhouse, Lever, Ashby, SmartRecruiters, Workday)
//    companies use for internships.
// 2. Asks each of those boards directly for its open internships, and asks a
//    few big companies' own career sites too.
// 3. Optionally asks the notes server to have Claude search for big names it
//    could not reach directly.
// 4. Keeps Summer 2027, US, in Sam's role families (match.mjs), removes
//    duplicates, opens every apply link to make sure it still works, and sends
//    the list to the notes server, which keeps it for the site.
//
// Nothing secret lives here: the notes server trusts this job through GitHub's
// own signed identity token (OIDC), so no password or key is stored anywhere.
import { family, summer2027, usPlaces } from './match.mjs';
import { writeFileSync } from 'node:fs';

const SIMPLIFY = 'https://raw.githubusercontent.com/SimplifyJobs/Summer2027-Internships/dev/.github/scripts/listings.json';
const SERVER = process.env.NOTES_SERVER || 'https://notes.4swvcfr6h8.workers.dev';
const OUT = process.env.ROLES_OUT || '';            // also write the list to a file (for checking a run)
const SWEEP = process.env.ROLES_SWEEP !== '0';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36';

// Companies worth checking by name even when Simplify has not linked them.
// The site's own big-name list (editable there) decides what sorts first.
export const BIG = ['Google', 'Microsoft', 'Apple', 'Amazon', 'Meta', 'Uber', 'Netflix', 'Salesforce', 'Adobe', 'NVIDIA', 'Stripe', 'Airbnb', 'LinkedIn', 'Oracle', 'IBM', 'Intel', 'Cisco', 'Tesla', 'Disney', 'Spotify', 'Snap', 'Pinterest', 'DoorDash', 'Lyft', 'Coinbase', 'Robinhood', 'Databricks', 'Snowflake', 'OpenAI', 'Anthropic', 'Visa', 'Mastercard', 'American Express', 'Capital One', 'PayPal', 'Intuit', 'Bloomberg', 'Goldman Sachs', 'JPMorgan Chase', 'Morgan Stanley', 'Bank of America', 'Citi', 'BlackRock', 'McKinsey', 'BCG', 'Bain', 'Deloitte', 'PwC', 'EY', 'KPMG', 'Accenture', 'Walmart', 'Target', 'Nike', 'PepsiCo', 'Coca-Cola', 'Procter & Gamble', 'T-Mobile', 'Verizon', 'ServiceNow', 'Workday', 'Palantir', 'Shopify', 'Atlassian', 'Dell', 'Qualcomm', 'AMD', 'TikTok', 'Samsung'];

const log = (...a) => console.log(...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function get(url, opt = {}, tries = 2) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { ...opt, headers: { 'user-agent': UA, accept: 'application/json, text/html;q=0.9', ...(opt.headers || {}) }, signal: AbortSignal.timeout(opt.timeout || 20000), redirect: 'follow' });
      if (r.status === 429 || r.status >= 500) { await sleep(1500 * (i + 1)); continue; }
      return r;
    } catch (e) { if (i === tries - 1) return null; await sleep(1000); }
  }
  return null;
}
async function json(url, opt) { const r = await get(url, opt); if (!r || !r.ok) return null; try { return await r.json(); } catch (e) { return null; } }

async function pool(items, n, fn) {
  let i = 0; const out = [];
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; try { out[k] = await fn(items[k]); } catch (e) { out[k] = null; } } }));
  return out;
}
const ms = v => { const t = typeof v === 'number' ? (v < 1e12 ? v * 1000 : v) : Date.parse(v); return Number.isFinite(t) ? t : 0; };

// ----- the candidate list -----
const found = [];
const stats = {};
function offer(src, co, title, places, url, posted, sourceSays2027) {
  stats[src] = stats[src] || { seen: 0, kept: 0 };
  stats[src].seen++;
  if (!co || !title || !url) return;
  const fam = family(title); if (!fam) return;
  if (!summer2027(title, posted, sourceSays2027)) return;
  const us = usPlaces(places); if (!us.length) return;
  stats[src].kept++;
  found.push({ co: co.trim(), title: title.replace(/\s+/g, ' ').trim(), fam, places: us.slice(0, 6), url, posted: posted || 0, src });
}

// ----- Simplify, and the boards it points to -----
const boards = { gh: new Map(), lever: new Map(), ashby: new Map(), sr: new Map(), wd: new Map() };
function learnBoard(u, co) {
  let m;
  if ((m = /greenhouse\.io\/(?:embed\/job_app\?for=|v1\/boards\/)?([A-Za-z0-9_-]+)/.exec(u)) && !/^(embed|jobs)$/.test(m[1])) boards.gh.set(m[1].toLowerCase(), co);
  else if ((m = /jobs\.lever\.co\/([^/?#]+)/.exec(u))) boards.lever.set(m[1], co);
  else if ((m = /jobs\.ashbyhq\.com\/([^/?#]+)/.exec(u))) boards.ashby.set(decodeURIComponent(m[1]), co);
  else if ((m = /jobs\.smartrecruiters\.com\/([^/?#]+)/.exec(u))) boards.sr.set(m[1], co);
  else if ((m = /https?:\/\/(([a-z0-9-]+)\.(wd\d+)\.myworkdayjobs\.com)\/(?:[a-z]{2}-[A-Z]{2}\/)?([^/?#]+)/.exec(u)) && m[4] !== 'job') boards.wd.set(m[1] + '|' + m[4], co);
}
async function simplify() {
  const d = await json(SIMPLIFY, { timeout: 60000 });
  if (!Array.isArray(d)) { log('simplify: could not read the list'); return; }
  for (const x of d) {
    if (x.url) learnBoard(x.url, x.company_name);
    if (!x.active || x.is_visible === false) continue;
    const terms = x.terms || [];
    if (!terms.includes('Summer 2027')) continue;
    const deg = x.degrees || [];
    if (deg.length && !deg.some(g => /bachelor/i.test(g))) continue;   // MBA / master's / PhD only
    offer('simplify', x.company_name, x.title, x.locations || [], x.url, ms(x.date_posted), true);
  }
  log('simplify:', d.length, 'listings; boards', Object.fromEntries(Object.entries(boards).map(([k, v]) => [k, v.size])));
}

async function greenhouse([tok, co]) {
  const d = await json(`https://boards-api.greenhouse.io/v1/boards/${tok}/jobs`);
  for (const j of (d && d.jobs) || []) offer('greenhouse', co, j.title, [j.location && j.location.name], j.absolute_url, ms(j.first_published || j.updated_at), false);
}
async function lever([tok, co]) {
  const d = await json(`https://api.lever.co/v0/postings/${tok}?mode=json`);
  for (const j of Array.isArray(d) ? d : []) {
    const c = j.categories || {}, places = (c.allLocations || [c.location]).filter(Boolean);
    if (j.country === 'US' && !usPlaces(places).length) places.push((c.location || 'United States') + ', US');
    offer('lever', co, j.text, places, j.hostedUrl, ms(j.createdAt), false);
  }
}
async function ashby([tok, co]) {
  const d = await json(`https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(tok)}`);
  for (const j of (d && d.jobs) || []) {
    if (j.isListed === false) continue;
    const places = [j.location, ...(j.secondaryLocations || []).map(s => s.location)];
    const ctry = j.address && j.address.postalAddress && j.address.postalAddress.addressCountry;
    if (/united states|^us$|usa/i.test(ctry || '') && !usPlaces(places).length) places.push('United States');
    offer('ashby', co, j.title, places, j.jobUrl, ms(j.publishedAt), false);
  }
}
async function smartrecruiters([tok, co]) {
  const d = await json(`https://api.smartrecruiters.com/v1/companies/${tok}/postings?q=intern&limit=100`);
  for (const j of (d && d.content) || []) {
    const l = j.location || {};
    const place = l.country === 'us' ? [l.city, l.region, 'US'].filter(Boolean).join(', ') : [l.city, l.country].filter(Boolean).join(', ');
    offer('smartrecruiters', (j.company && j.company.name) || co, j.name, [place, l.remote && l.country === 'us' ? 'Remote in USA' : ''], `https://jobs.smartrecruiters.com/${tok}/${j.id}`, ms(j.releasedDate), false);
  }
}
// Workday lists show a short title and "Posted 3 Days Ago"; for titles that
// match, the posting itself gives the date, every location and the apply link.
async function workday([key, co]) {
  const [host, site] = key.split('|'), tenant = host.split('.')[0];
  const api = `https://${host}/wday/cxs/${tenant}/${site}`;
  for (let off = 0; off < 100; off += 20) {
    const d = await json(api + '/jobs', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ appliedFacets: {}, limit: 20, offset: off, searchText: 'intern' }) });
    const list = (d && d.jobPostings) || [];
    for (const j of list) {
      if (!j.title || !family(j.title)) { offer('workday', co, j.title || '', [], '', 0, false); continue; }
      const p = await json(api + j.externalPath);
      const info = p && p.jobPostingInfo;
      if (!info || info.canApply === false) continue;
      const places = [info.location, ...(info.additionalLocations || [])];
      if (info.country && /united states/i.test(info.country.descriptor || '') && !usPlaces(places).length) places.push((info.location || '') + ', United States');
      offer('workday', co, info.title || j.title, places, info.externalUrl || `https://${host}/${site}${j.externalPath}`, ms(info.startDate), false);
    }
    if (list.length < 20 || off + 20 >= ((d && d.total) || 0)) break;
  }
}

// ----- big companies with their own career sites -----
async function amazon() {
  for (let off = 0; off < 400; off += 100) {
    const d = await json(`https://www.amazon.jobs/en/search.json?base_query=intern&loc_query=United%20States&country=USA&result_limit=100&offset=${off}&sort=recent`);
    const jobs = (d && d.jobs) || [];
    for (const j of jobs) offer('amazon', 'Amazon', j.title, [j.normalized_location || j.location], 'https://www.amazon.jobs' + j.job_path, ms(j.posted_date), false);
    if (jobs.length < 100) break;
  }
}
async function uber() {
  for (let page = 0; page < 4; page++) {
    const d = await json('https://www.uber.com/api/loadSearchJobsResults?localeCode=en', { method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': 'x' }, body: JSON.stringify({ params: { query: 'intern', location: [{ country: 'USA' }] }, limit: 50, page }) });
    const res = (d && d.data && d.data.results) || [];
    if (!d) log('uber: no answer');
    for (const j of res) {
      const places = (j.allLocations || [j.location]).filter(Boolean).map(l => [l.city, l.region, l.countryName].filter(Boolean).join(', '));
      offer('uber', 'Uber', j.title, places, `https://www.uber.com/global/en/careers/list/${j.id}/`, ms(j.creationDate), false);
    }
    if (res.length < 50) break;
  }
}
async function microsoft() {
  for (let start = 0; start < 200; start += 20) {
    const d = await json(`https://apply.careers.microsoft.com/api/pcsx/search?domain=microsoft.com&query=intern&location=United%20States&start=${start}&sort_by=timestamp`);
    const pos = (d && d.data && d.data.positions) || [];
    for (const j of pos) offer('microsoft', 'Microsoft', j.name, j.locations || [], j.positionUrl ? new URL(j.positionUrl, 'https://apply.careers.microsoft.com').href : `https://apply.careers.microsoft.com/careers/job/${j.id}`, ms(j.postedTs), false);
    if (pos.length < 20) break;
  }
}

// ----- Claude's search for big names reached no other way -----
async function oidc() {
  const u = process.env.ACTIONS_ID_TOKEN_REQUEST_URL, t = process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
  if (!u || !t) return null;
  const d = await json(u + '&audience=sambiswas-notes', { headers: { authorization: 'Bearer ' + t } });
  return d && d.value;
}
const SWEEP_SYSTEM = 'You find open internship postings on company career sites. Work through every company you are given: run at least one web search for each before you answer, and look again with different words if the first results are not postings. Report every posting your search results show that fits, with the direct link to that one posting on the company\'s official careers site or its applicant tracking system (never a job board like LinkedIn, Indeed, Handshake or Glassdoor, and never a search page). Never invent a posting or a link. Every link is opened and checked afterwards, so include a posting that looks right even if you cannot confirm it is still open. End with the JSON array and nothing after it.';
// Asks in two halves of five companies: short questions get thorough answers.
async function sweep(id, covered) {
  const left = BIG.filter(b => !covered.has(b.toLowerCase()));
  if (!left.length) return;
  const day = Math.floor(Date.now() / 864e5), per = 10;
  const pick = left.slice((day * per) % left.length).concat(left).slice(0, per);   // a different ten each day
  for (const cos of [pick.slice(0, 5), pick.slice(5)]) {
    if (!cos.length) continue;
    log('sweep: asking about', cos.join(', '));
    const ask = `Today is ${new Date().toISOString().slice(0, 10)}. Find open Summer 2027 internships in the United States at each of these companies: ${cos.join(', ')}.\n` +
      'Only these kinds of roles: business analyst, systems analyst, business intelligence, operations analyst, process analyst; product manager, associate product manager, product owner, product analyst, product operations; project coordinator, project manager, program manager, scrum master, implementation manager; operations, strategy, management consulting, business operations; implementation consultant, solutions consultant, customer success, client services; marketing analyst, growth, market research, go-to-market; data analyst, reporting analyst, revenue operations, financial analyst.\n' +
      'Undergraduate internships only (no MBA, master\'s or PhD roles).\n' +
      `You have ${cos.length} web searches: one per company, such as "<company> careers summer 2027 internship product manager analyst".\n` +
      'Finish with a JSON array: [{"company": "...", "title": "exact posting title", "location": "City, ST", "url": "direct posting link", "term": "Summer 2027", "posted": "YYYY-MM-DD or empty"}]. Use [] if you found none.';
    const r = await get(SERVER + '/roles-search', { method: 'POST', timeout: 600000, headers: { authorization: 'Bearer ' + id, 'content-type': 'application/json' }, body: JSON.stringify({ system: SWEEP_SYSTEM, ask, searches: cos.length, effort: 'high', direct: true }) }, 1);
    if (!r || !r.ok) { log('sweep: server said', r && r.status); return; }
    const d = await r.json().catch(() => null) || {}, text = d.text || '';
    let got = []; try { got = JSON.parse((/\[\s*(?:\{[\s\S]*\}\s*)?\](?=[\s`]*$)/.exec(text) || ['[]'])[0]); } catch (e) { log('sweep: could not read the answer'); }
    log(`sweep: ${got.length} found, ${d.searches} searches, $${(d.cost || 0).toFixed(3)}, ${d.stop}`);
    if (process.env.ROLES_ONLY_SEARCH) got.forEach(j => log('  found', j && j.company, '|', j && j.title, '|', j && j.location, '|', j && j.url));
    if (!got.length) log('sweep: answer:', text.slice(-600));
    for (const j of got) if (j && typeof j.url === 'string' && /^https:\/\//.test(j.url)) offer('claude', String(j.company || ''), String(j.title || ''), [j.location], j.url, ms(j.posted), /2027/.test(j.term || ''));
  }
}

// ----- one list, links checked -----
const DEAD = /no longer (available|accepting|open|active)|position (has been )?(filled|closed)|job (posting )?(is )?(closed|expired|not found)|this job (has|is) (expired|closed)|page (you|you're) looking for|404 not found|posting (has )?(closed|expired)/i;
const TRUSTED = new Set(['greenhouse', 'lever', 'ashby', 'smartrecruiters', 'workday']);   // the board itself just listed it as open
// A Workday page is drawn by script, so ask Workday's own data for the posting.
function workdayApi(u) {
  const m = /^https:\/\/(([a-z0-9-]+)\.wd\d+\.myworkdayjobs\.com)\/(?:[a-z]{2}-[A-Z]{2}\/)?([^/]+)(\/job\/.+?)(?:[?#].*)?$/.exec(u);
  return m && `https://${m[1]}/wday/cxs/${m[2]}/${m[3]}${m[4]}`;
}
async function alive(x) {
  const wd = workdayApi(x.url);
  if (wd) {
    const r = await get(wd, { timeout: 20000 });
    if (!r) return TRUSTED.has(x.src);
    if (!r.ok) return false;
    const d = await r.json().catch(() => null);
    return !!(d && d.jobPostingInfo && d.jobPostingInfo.canApply !== false);
  }
  if (x.src === 'microsoft') return true;          // its own site just listed it, and every page there contains the words "position closed"
  const r = await get(x.url, { headers: { accept: 'text/html' }, timeout: 20000 });
  // Sites that turn robots away (403, 429, no answer) say nothing about the
  // job: keep it only if a board or Simplify's own daily check lists it open.
  const vouched = TRUSTED.has(x.src) || x.src === 'simplify';
  if (!r) return vouched;
  if (r.status === 404 || r.status === 410) return false;
  if (!r.ok) return vouched && (r.status === 403 || r.status === 429 || r.status === 401);
  const final = r.url || x.url;
  if (/[?&](error|gh_err)=|\/(search|jobs)\/?(\?|$)/i.test(final) && final !== x.url && !TRUSTED.has(x.src)) return false;   // sent back to a job search page
  const body = (await r.text().catch(() => '')).slice(0, 400000);
  if (/^https:\/\/apply\.careers\.microsoft\.com\//.test(final)) return /<title[^>]*>\s*[^|<\s]/i.test(body);   // a closed job there has no name in its title
  if (DEAD.test(body)) return false;
  if (x.src === 'claude') {                        // found by search: the page must be about this job
    const words = x.title.toLowerCase().split(/[^a-z]+/).filter(w => w.length > 4 && !/intern|summer/.test(w));
    const low = body.toLowerCase();
    if (words.length && words.filter(w => low.includes(w)).length < Math.min(2, words.length)) return false;
  }
  return true;
}
function key(x) { return x.co.toLowerCase().replace(/[^a-z0-9]/g, '') + '|' + x.title.toLowerCase().replace(/[^a-z0-9]/g, ''); }
async function hash(s) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return Buffer.from(b).toString('hex').slice(0, 16); }

async function main() {
  const t0 = Date.now();
  if (process.env.ROLES_ONLY_SEARCH) {             // a quick try of the search alone
    const id = await oidc(); if (!id) return log('no GitHub identity token');
    await sweep(id, new Set());
    const ok = await pool(found, 8, alive);
    found.forEach((x, i) => log(ok[i] ? 'kept   ' : 'dropped', x.co, '|', x.title, '|', x.places.join('; '), '|', x.url));
    return log('by source', stats);
  }
  await simplify();
  await Promise.all([
    pool([...boards.gh], 12, greenhouse),
    pool([...boards.lever], 8, lever),
    pool([...boards.ashby], 8, ashby),
    pool([...boards.sr], 6, smartrecruiters),
    pool([...boards.wd], 12, workday),
    amazon().catch(e => log('amazon:', e.message)),
    uber().catch(e => log('uber:', e.message)),
    microsoft().catch(e => log('microsoft:', e.message)),
  ]);
  log('boards done in', Math.round((Date.now() - t0) / 1000) + 's');
  const id = await oidc();
  if (SWEEP && id) {
    const direct = ['amazon', 'uber', 'microsoft'].filter(s => stats[s] && stats[s].seen);   // own sites that answered
    const covered = new Set([...Object.values(boards).flatMap(m => [...m.values()]), ...direct].map(c => String(c).toLowerCase()));
    await sweep(id, covered).catch(e => log('sweep:', e.message));
  }

  // The same job often appears twice (Simplify and its own board): keep the
  // copy straight from the board, and the earliest posting date.
  const best = new Map();
  for (const x of found) {
    const k = key(x), y = best.get(k);
    if (!y) { best.set(k, x); continue; }
    const prefer = TRUSTED.has(x.src) && !TRUSTED.has(y.src) ? x : y;
    const first = Math.min(x.posted || Infinity, y.posted || Infinity);
    prefer.posted = Number.isFinite(first) ? first : 0;
    prefer.places = [...new Set([...y.places, ...x.places])].slice(0, 6);
    best.set(k, prefer);
  }
  let list = [...best.values()];
  log('candidates:', found.length, 'unique:', list.length);
  const ok = await pool(list, 16, alive);
  const dropped = list.filter((x, i) => !ok[i]);
  dropped.sort((a, b) => (b.src === 'claude') - (a.src === 'claude'));
  list = list.filter((x, i) => ok[i]);
  log('links working:', list.length, 'dropped:', dropped.length);
  dropped.slice(0, 15).forEach(x => log('  dropped', x.src, x.co, '|', x.title, '|', x.url));
  for (const x of list) x.id = await hash(x.url.replace(/[?#].*$/, '').replace(/\/apply\/?$/, ''));
  list.sort((a, b) => (b.posted || 0) - (a.posted || 0));

  const by = {}; list.forEach(x => { by[x.fam] = (by[x.fam] || 0) + 1; });
  const day = Date.now() - 864e5, fresh = list.filter(x => x.posted > day).length;
  log('by family', by, '| posted in the last day:', fresh);
  log('by source', stats);
  list.slice(0, 40).forEach(x => log(' ', new Date(x.posted || 0).toISOString().slice(0, 10), x.src.padEnd(15), x.co, '|', x.title, '|', x.places.join('; ')));

  const out = { updated: Date.now(), roles: list.map(({ id, co, title, fam, places, url, posted, src }) => ({ id, co, title, fam, places, url, posted, src })) };
  if (OUT) writeFileSync(OUT, JSON.stringify(out));
  if (id) {
    const r = await get(SERVER + '/roles', { method: 'POST', timeout: 60000, headers: { authorization: 'Bearer ' + id, 'content-type': 'application/json' }, body: JSON.stringify(out) }, 3);
    log('sent to notes server:', r ? r.status : 'no answer');
    if (!r || !r.ok) process.exitCode = 1;
  } else log('no GitHub identity token: not sent (local run)');
}
main().catch(e => { console.error(e); process.exit(1); });
