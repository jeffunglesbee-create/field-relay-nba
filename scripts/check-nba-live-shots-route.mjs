#!/usr/bin/env node
// scripts/check-nba-live-shots-route.mjs -- GET /nba/live/shots answered by the REAL worker (src/index.js default export), ESPN stubbed.
// What it holds that scripts/check-nba-live-shots.mjs (the pure shape) cannot: the route is reached before the /nba/* CDN passthrough at the
// end of the fetch handler (which would answer 403), it asks ESPN for exactly one URL, its two parameters are checked, an upstream refusal is
// passed on with its status, and the route is in probe_relay_route's allow-list. The allow-list check READS the source (the tool needs an
// OAuth token this script does not have); the tool itself is the proof, after a deploy.
// src/index.js imports @cloudflare/puppeteer, which CI does not install, so a resolve hook stubs that one package (as check-v2-games-nba-board does).
// Usage: node scripts/check-nba-live-shots-route.mjs [--mutate]
import { register } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

register('data:text/javascript,' + encodeURIComponent(
  "export async function resolve(s, c, next) { if (s === '@cloudflare/puppeteer') return { url: 'data:text/javascript,export default {}', shortCircuit: true }; return next(s, c); }"));

const HERE = path.dirname(fileURLToPath(import.meta.url));
const INDEX = path.resolve(HERE, '../src/index.js');
const LIVE = fs.readFileSync(path.join(HERE, 'fixtures/nba-live-shots-401910224-live-pruned.json'), 'utf8');
const WANT_URL = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=401910224';

async function checks(indexPath, source) {
  const rows = [];
  const check = (name, ok, covered) => rows.push({ name, ok: !!ok, covered });
  const seen = [];
  let mode = 'ok';
  const realFetch = globalThis.fetch, realCaches = globalThis.caches;
  globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };
  globalThis.fetch = async (input) => { const u = String(input?.url ?? input); seen.push(u); if (mode === '503') return new Response('down', { status: 503 }); return u === WANT_URL ? new Response(LIVE, { headers: { 'Content-Type': 'application/json' } }) : new Response('{}', { status: 404 }); };
  try {
    const worker = (await import(pathToFileURL(indexPath).href + '?t=' + Math.random())).default;
    const call = async (q, method = 'GET') => { seen.length = 0; const waits = []; const r = await worker.fetch(new Request('http://relay.test/nba/live/shots' + q, { method }), {}, { waitUntil: p => waits.push(p), passThroughOnException() {} }); await Promise.allSettled(waits); const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { json = null; } return { status: r.status, h: r.headers, text, json, asked: seen.slice() }; };

    const ok = await call('?event=401910224');
    check('the route answers 200 with the shots, not the 403 of the /nba/* passthrough below it', ok.status === 200 && ok.json?.event === '401910224' && ok.json.shots.length === 131 && ok.json.shotsInFeed === 131 && ok.json.state === 'in' && ok.h.get('X-RELAY-Error') === null, `1 request, ${ok.json?.shots?.length} shots`);
    check('it asks ESPN for one URL, the NBA summary of that event', ok.asked.length === 1 && ok.asked[0] === WANT_URL, `${ok.asked.length} upstream request(s)`);
    check('headers: JSON, the 25 s cache of the summary it borrows, its own proxy name, open CORS', ok.h.get('Content-Type') === 'application/json' && ok.h.get('Cache-Control') === 'public, max-age=25' && ok.h.get('X-FIELD-Proxy') === 'relay-nba-live-shots' && ok.h.get('Access-Control-Allow-Origin') === '*', '4 headers');
    check('the reply is under the 12,000 bytes probe_relay_route keeps', ok.text.length < 12000, `${ok.text.length} bytes`);

    const from = await call('?event=401910224&from=100');
    check('`from` reaches the shape', from.status === 200 && from.json.from === 100 && from.json.shots.length === 31 && from.json.shots[0][0] === ok.json.shots[100][0], 'from=100 of 131');

    const bad = [];
    for (const q of ['', '?event=', '?event=abc', '?event=401910224x', '?event=-1', '?event=401910224&from=abc', '?event=401910224&from=-1', '?event=401910224&from=1.5', '?event=401910224&from=12345', '?event=401910224&from=']) bad.push([q, await call(q)]);
    check('a missing or non-numeric event, or a from that is not 0 to 9999, answers 400 as JSON and asks ESPN nothing', bad.every(([, r]) => r.status === 400 && typeof r.json?.error === 'string' && r.asked.length === 0), `${bad.filter(([, r]) => r.status === 400 && r.asked.length === 0).length} of ${bad.length} bad requests`);

    const post = await call('?event=401910224', 'POST');
    check("a POST is answered 405 by the worker's method guard, with no shots, and asks ESPN nothing", post.status === 405 && post.json?.shots === undefined && post.asked.length === 0, `1 POST, answered ${post.status}`);

    mode = '503'; const down = await call('?event=401910224'); mode = 'ok';
    check("an upstream refusal is passed on with its status and the relay's error header, not turned into an empty chart", down.status === 503 && down.h.get('X-RELAY-Error') === 'espn-summary-503' && down.json === null, `1 request, answered ${down.status}`);

    const set = /const ALLOWED_EXACT = new Set\(\[([\s\S]*?)\]\);/.exec(source);
    const entries = set ? [...set[1].matchAll(/^\s*'([^']+)',/gm)].map(m => m[1]) : [];
    check("probe_relay_route's exact allow-list names the route (read from the source, once)", entries.filter(e => e === '/nba/live/shots').length === 1 && entries.includes('/nfl/live/plays'), `${entries.length} entries read`);
  } finally { globalThis.fetch = realFetch; globalThis.caches = realCaches; }
  return rows;
}

const MUTANTS = [
  ['the route is gone, so the /nba/* passthrough answers', "if (pathname === '/nba/live/shots' && request.method === 'GET') {", "if (pathname === '/nba/live/shots-off' && request.method === 'GET') {"],
  // No mutant drops the route's own `request.method === 'GET'`: measured 2026-12-31, that mutant changes nothing a request can see, because the
  // worker's method guard answers a POST to this path 405 before any route is tried. The clause is kept as /nfl/live/plays writes it.
  ['the WNBA summary is asked', '`${ESPN_SUMMARY_BASE}/sports/basketball/nba/summary?event=${event}`', '`${ESPN_SUMMARY_BASE}/sports/basketball/wnba/summary?event=${event}`'],
  ['`from` never reaches the shape', 'event, fromRaw === null ? 0 : Number(fromRaw), Date.now()', 'event, 0, Date.now()'],
  ['`from` is not checked', "if (fromRaw !== null && !/^[0-9]{1,4}$/.test(fromRaw))", 'if (false)'],
  ['an upstream refusal becomes an empty chart', "if (!summaryRes.ok) return summaryRes;\n            const body = liveShotsFrom(await summaryRes.json(),", "const body = liveShotsFrom(summaryRes.ok ? await summaryRes.json() : {},"],
  ['the proxy name is the summary route\'s', "'X-FIELD-Proxy': 'relay-nba-live-shots'", "'X-FIELD-Proxy': 'relay-espn-summary'"],
  ['the reply is not cached', "'X-FIELD-Proxy': 'relay-nba-live-shots'", "'Cache-Control': 'no-store', 'X-FIELD-Proxy': 'relay-nba-live-shots'"],
  ['the allow-list entry is gone', "                        '/nba/live/shots',\n", ''],
  ['the event is not checked', "url.searchParams.get('event');\n            if (!event || !/^[0-9]+$/.test(event))\n                return new Response(JSON.stringify({ error: 'event must be a numeric ESPN game id' }),\n                    { status: 400, headers: { 'Content-Type': 'application/json', ...CORS } });\n            const fromRaw", "url.searchParams.get('event');\n            const fromRaw"],
];

const report = rows => { for (const r of rows) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}  [${r.covered}]`); const f = rows.filter(r => !r.ok).length; console.log(`${rows.length - f} of ${rows.length} checks passed`); return f; };
const base = fs.readFileSync(INDEX, 'utf8');

if (!process.argv.includes('--mutate')) { process.exit(report(await checks(INDEX, base)) ? 1 : 0); }

const clean = await checks(INDEX, base);
if (clean.some(r => !r.ok)) { report(clean); console.error('the unmutated worker must pass first'); process.exit(2); }
let notCaught = 0;
for (const [name, from, to] of MUTANTS) {
  const n = base.split(from).length - 1;
  if (n !== 1) { console.error(`ERROR mutant "${name}": anchor found ${n} times, not once. Nothing was mutated.`); process.exit(2); }
  const mutated = base.replace(from, () => to);
  if (mutated === base) { console.error(`ERROR mutant "${name}" changed nothing`); process.exit(2); }
  // Beside src/index.js, so its relative imports resolve; removed in `finally`, because a stray file here is read by the source ratchets.
  const tmp = path.join(path.dirname(INDEX), `.mutant-nba-live-shots-route-${process.pid}-${Math.random().toString(36).slice(2)}.js`);
  let rows = [], failed, threw = null;
  try { fs.writeFileSync(tmp, mutated); rows = await checks(tmp, mutated); failed = rows.filter(r => !r.ok); }
  catch (e) { threw = e.message; failed = [{ name: 'a check threw' }]; }
  finally { fs.rmSync(tmp, { force: true }); }
  console.log(`${failed.length ? 'CAUGHT    ' : 'NOT CAUGHT'}  ${name}  (${threw ? 'a check threw: ' + threw.slice(0, 70) : failed.length + ' of ' + rows.length + ' checks red: ' + failed.map(f => rows.indexOf(f) + 1).join(',')})`);
  if (!failed.length) notCaught++;
}
console.log(`${MUTANTS.length - notCaught} of ${MUTANTS.length} mutants caught; every anchor unique and applied`);
process.exit(notCaught ? 1 : 0);
