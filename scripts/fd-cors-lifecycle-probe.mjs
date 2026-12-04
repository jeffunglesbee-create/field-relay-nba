#!/usr/bin/env node
// What does the DEPLOYED relay put on a /fd/matches answer across one cache lifetime, and what does api.football-data.org put on its own? A dispatch of
// .github/workflows/fd-cors-lifecycle-probe.yml on a runner (the cloud sandbox reaches neither workers.dev nor the vendor, and the FIELD_Handoff relay probe tool does not list /fd/matches).
//
// WHY (Rule 77, Rule 100). jubilant-bassoon CC-CMD docs/CC-CMD-2026-12-04-layer3-adjacent-client-defects.md, Section 2: the page's GET /fd/matches fails with net::ERR_FAILED on most loads.
// What is in hand, and where it was read (2026-12-04):
//   1. jubilant-bassoon outbox/layer3-dom-probe-2026-12-04-47261068445-1.json (CDP capture on the deployed page): 6 of 7 loads got an answer for /fd/matches and ALL 6 were refused by the browser
//      with corsError AllowOriginMismatch, failedParameter http://localhost. The wire headers of those 6: access-control-allow-origin http://localhost, access-control-allow-methods GET,
//      content-type application/json;charset=UTF-8, content-encoding zstd, vary accept-encoding, cf-cache-status HIT, age 4..41. x-field-proxy and x-cache-ttl are ABSENT, and both are in that
//      capture's header allow-list. The 7th load (the first) has no outcome. The same request from a runner (outbox/layer3-requests-probe-2026-12-04-47261068445-1.json, rows relay-fd-matches-1..3):
//      access-control-allow-origin http://localhost, cf-cache-status HIT, x-field-source api.football-data.org.
//   2. src/cache-helpers.js relayFetch: on a MISS it builds its own Response (Access-Control-Allow-Origin *, Access-Control-Allow-Methods GET, POST, OPTIONS, Content-Type application/json,
//      X-FIELD-Proxy relay-<source>, X-Cache-TTL <ttl>); on a HIT it returns cache.match(...) UNCHANGED. Its upstream fetch also carries cf:{cacheTtl, cacheEverything:true}.
//   3. src/ and wrangler.toml are byte-identical between the newest successful deploy of deploy.yml (34efd03e, 2026-12-03T20:25Z) and HEAD (git diff --stat empty, 2026-12-04; deploy runs read
//      with gh api). So "the deployed worker differs from HEAD" is not the explanation.
//   4. Cloudflare's documentation says caches.default is "the same cache shared with fetch requests" (developers.cloudflare.com/workers/reference/how-the-cache-works, read 2026-12-04) and that
//      Cache API operations on *.workers.dev "will have no impact" (developers.cloudflare.com/r2/examples/cache-api). The relay is served on workers.dev. What follows from those two together
//      is a hypothesis, not a fact; this probe is the test.
//
// QUESTION. When the relay answers a /fd/matches request from cache, is the answer one that relayFetch built (and so carries its CORS headers), or the vendor's own cached answer (and so carries
// the VENDOR's)? And is the vendor's own Access-Control-Allow-Origin the http://localhost the browser rejected?
//
// READINGS DECLARED BEFORE THE FIRST RUN (from the mechanism above; read by a person from the artifact; a mismatch is investigated and never re-declared to fit, Rule 90).
//   H1  a hit returns an entry relayFetch did not build:
//       A1  (a miss, on a day nobody asked about)   x-field-proxy=relay-fd  x-cache-ttl=60  acao=*  acam=GET, POST, OPTIONS  ct=application/json
//       A2..A8  (hits, whatever Origin is sent)     x-field-proxy ABSENT  x-cache-ttl ABSENT  acao=http://localhost  acam=GET  ct=application/json;charset=UTF-8  cache=HIT
//       A6  (a hit asked with accept-encoding identity)   ce=- : the zstd the browser saw is the edge compressing, not the vendor's (if it prints zstd, the vendor's body is what is cached)
//       A9  (past the 60 s TTL)                     a miss again: x-field-proxy=relay-fd, acao=*
//       B2  (populated by https://example.org, read as the page)   acao=http://localhost: a static value. An echo of the populating Origin would print https://example.org
//       C1..C3 (the vendor, no token)               acao=http://localhost whatever Origin is sent: the value is the vendor's own
//       D1  (FPL, a miss)  x-field-proxy=relay-fpl   D2  (FPL, a hit)  x-field-proxy ABSENT: the same on a second upstream, so the fault is relayFetch's hit path and not football-data's
//   H2  the relay builds every answer and echoes the Origin: x-field-proxy PRESENT on A2..A8, acao following the Origin sent.
//   H3  a static localhost in the relay: A1 (the miss) already prints http://localhost.
//   Any other reading is a finding, not a failure.
//
// WHAT THIS DOES NOT SHOW (Rule 91). One runner, so one Cloudflare colo for the relay (the page loads were served from IAD; the runner's colo is in cf-ray, kept in the artifact). The vendor is asked
// WITHOUT a token, so its authenticated answer is not seen (the relay's hardcoded token is never used or printed). FPL is one other upstream of about twenty relayFetch sources. A cache lives
// per data centre, so a different colo may hold a different entry.
//
// THIS SCRIPT RECORDS AND DOES NOT CONCLUDE. Its only failures are of its own looking (Rule 91): a request that got no answer is NOT a look and is counted out, so a probe that did not look cannot
// read as one that did. The last line says how many of how many it checked. Every response header is recorded (no allow-list): the discriminators are headers a list would have chosen for me.
//
// COST (Rule 78). Through the relay: at most 3 upstream calls to football-data.org (A1, A9, B1; the relay caches the rest for 60 s) and 1 to FPL, spread over 70 s, with the relay's own token. Direct:
// 3 unauthenticated calls to football-data.org. The vendor's free tier is 10 calls per minute and the relay's page traffic is the usual user of the relay's share.
//
//   node scripts/fd-cors-lifecycle-probe.mjs --self-test
//   [RELAY=https://...] node scripts/fd-cors-lifecycle-probe.mjs [--json-out outbox/fd-cors-lifecycle-probe-<stamp>.json]

import https from 'node:https';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

export const RELAY = process.env.RELAY || 'https://field-relay-nba.jeffunglesbee.workers.dev';
// The origin of the page whose loads failed (liveUrl of the artifact in 1 above).
export const PAGE_ORIGIN = 'https://jubilant-bassoon.jeffunglesbee.workers.dev';
export const VENDOR = 'https://api.football-data.org/v4';
// fdCacheTtl('/matches...') in src/index.js. scripts/mutate-fd-cors-lifecycle-probe.mjs aborts if the source says otherwise.
export const FD_TTL_S = 60;
const BROWSER_AE = 'gzip, deflate, br, zstd';
const UA = 'FIELD-fd-cors-lifecycle-probe/1 (GitHub Actions runner; one look at response headers)';
const TIMEOUT_MS = 20000;
const BODY_CAP = 65536;
const VALUE_CAP = 200;

// One step per request, in time order. atMs is from the start of the run. A is the cache lifetime of one URL; B is a second URL populated by a different Origin; C asks the vendor directly;
// D is the same miss-then-hit on a second upstream (FPL). Two days no one asks about make A and B misses on their first request.
export function plan(days) {
  const urlA = `${RELAY}/fd/matches?competitions=PL&dateFrom=${days.a}&dateTo=${days.a}`;
  const urlB = `${RELAY}/fd/matches?competitions=PL&dateFrom=${days.b}&dateTo=${days.b}`;
  const urlD = `${RELAY}/fpl/fixtures?event=38`;
  const vendorMatches = `${VENDOR}/matches?competitions=PL&dateFrom=${days.a}&dateTo=${days.a}`;
  const vendorCompetition = `${VENDOR}/competitions/PL`;
  const step = (label, group, url, origin, ae, atMs) => ({ label, group, url, origin, ae, atMs });
  const steps = [
    step('A1', 'A', urlA, PAGE_ORIGIN, BROWSER_AE, 0),
    step('A2', 'A', urlA, PAGE_ORIGIN, BROWSER_AE, 1000),
    step('A3', 'A', urlA, 'http://localhost', BROWSER_AE, 2000),
    step('A4', 'A', urlA, 'https://example.org', BROWSER_AE, 3000),
    step('A5', 'A', urlA, null, BROWSER_AE, 4000),
    step('A6', 'A', urlA, null, 'identity', 5000),
    step('B1', 'B', urlB, 'https://example.org', BROWSER_AE, 8000),
    step('B2', 'B', urlB, PAGE_ORIGIN, BROWSER_AE, 9000),
    step('D1', 'D', urlD, PAGE_ORIGIN, BROWSER_AE, 12000),
    step('D2', 'D', urlD, PAGE_ORIGIN, BROWSER_AE, 13000),
    step('C1', 'C', vendorMatches, PAGE_ORIGIN, BROWSER_AE, 16000),
    step('C2', 'C', vendorMatches, null, BROWSER_AE, 17000),
    step('C3', 'C', vendorCompetition, PAGE_ORIGIN, BROWSER_AE, 18000),
    step('A7', 'A', urlA, PAGE_ORIGIN, BROWSER_AE, 30000),
    step('A8', 'A', urlA, PAGE_ORIGIN, BROWSER_AE, 55000),
    step('A9', 'A', urlA, PAGE_ORIGIN, BROWSER_AE, 70000),
  ];
  return steps.sort((x, y) => x.atMs - y.atMs);
}

export const prefix = (s, n) => (String(s).length > n ? `${String(s).slice(0, n)}...[+${String(s).length - n}]` : String(s));

// EVERY header, names lowercased and sorted, values cut at VALUE_CAP. The names of any cookies are kept and their values are not.
export function summarizeHeaders(raw) {
  const names = Object.keys(raw).map((k) => k.toLowerCase());
  const byName = {};
  for (const k of Object.keys(raw)) byName[k.toLowerCase()] = raw[k];
  const headers = {};
  let cookieNames = [];
  for (const name of [...new Set(names)].sort()) {
    const v = byName[name];
    if (name === 'set-cookie') {
      cookieNames = (Array.isArray(v) ? v : [v]).map((c) => String(c).split('=')[0].trim());
    } else {
      headers[name] = prefix(Array.isArray(v) ? v.join(', ') : v, VALUE_CAP);
    }
  }
  return { headers, cookieNames };
}

// The discriminators, in one line, a dash for a header that is not there.
export function signature(row) {
  const h = row.headers;
  const v = (k) => (h[k] === undefined ? '-' : h[k]);
  return `fp=${v('x-field-proxy')} ttl=${v('x-cache-ttl')} acao=${v('access-control-allow-origin')} acam=${v('access-control-allow-methods')} ct=${v('content-type')} ce=${v('content-encoding')} vary=${v('vary')} cc=${v('cache-control')} cache=${v('cf-cache-status')} age=${v('age')}`;
}

// A row is a LOOK when the request got an answer, whatever the status: a 403 from the vendor is the answer being read.
export function looked(row) {
  return !!row && typeof row.status === 'number';
}

export function coverage(rows, total) {
  const n = rows.filter(looked).length;
  return { line: `coverage: checked ${n} of ${total} requests`, exit: n === total ? 0 : 2 };
}

if (process.argv.includes('--self-test')) {
  let n = 0;
  let bad = 0;
  const check = (name, ok) => { n += 1; if (!ok) bad += 1; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); };

  const p = plan({ a: '2026-12-09', b: '2026-12-19' });
  const by = Object.fromEntries(p.map((s) => [s.label, s]));
  const aUrls = new Set(p.filter((s) => s.group === 'A').map((s) => s.url));
  const bUrls = new Set(p.filter((s) => s.group === 'B').map((s) => s.url));
  const wantLabels = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9', 'B1', 'B2', 'C1', 'C2', 'C3', 'D1', 'D2'];
  check('plan: 16 labelled requests; A is one URL (the cache lifetime of one day), B is a different URL on a different day, C asks the vendor, D asks FPL',
    JSON.stringify(p.map((s) => s.label).sort()) === JSON.stringify([...wantLabels].sort())
    && aUrls.size === 1 && bUrls.size === 1 && [...aUrls][0] !== [...bUrls][0]
    && [...aUrls][0].endsWith('/fd/matches?competitions=PL&dateFrom=2026-12-09&dateTo=2026-12-09')
    && [...bUrls][0].endsWith('/fd/matches?competitions=PL&dateFrom=2026-12-19&dateTo=2026-12-19')
    && p.filter((s) => s.group === 'C').every((s) => s.url.startsWith(`${VENDOR}/`))
    && p.filter((s) => s.group === 'D').every((s) => s.url.endsWith('/fpl/fixtures?event=38')));

  const origins = {
    A1: PAGE_ORIGIN, A2: PAGE_ORIGIN, A3: 'http://localhost', A4: 'https://example.org', A5: null, A6: null, A7: PAGE_ORIGIN, A8: PAGE_ORIGIN, A9: PAGE_ORIGIN,
    B1: 'https://example.org', B2: PAGE_ORIGIN, C1: PAGE_ORIGIN, C2: null, C3: PAGE_ORIGIN, D1: PAGE_ORIGIN, D2: PAGE_ORIGIN,
  };
  const identity = p.filter((s) => s.ae === 'identity').map((s) => s.label);
  check('plan: the Origins are the page, http://localhost, https://example.org and none, as declared, and only A6 asks for identity encoding',
    Object.keys(origins).every((k) => by[k].origin === origins[k]) && JSON.stringify(identity) === JSON.stringify(['A6']));

  const t = (l) => by[l].atMs;
  check('plan: strictly increasing in time; A2..A6 inside 10 s of A1; A8 still inside the 60 s TTL; A9 at least 5 s past it',
    p.every((s, i) => i === 0 || s.atMs > p[i - 1].atMs)
    && t('A6') - t('A1') < 10000 && t('A8') - t('A1') < FD_TTL_S * 1000 && t('A9') - t('A1') >= (FD_TTL_S + 5) * 1000);

  const s = summarizeHeaders({ 'X-Field-Proxy': 'relay-fd', etag: 'W/"1"', 'set-cookie': ['__cf_bm=SECRETVALUE; path=/', 'a=b'], vary: 'x'.repeat(300), 'Access-Control-Allow-Origin': 'http://localhost' });
  const names = Object.keys(s.headers);
  check('summarizeHeaders keeps EVERY header (names lowercased, sorted), cuts a long value and says how much, names cookies without their values',
    s.headers['x-field-proxy'] === 'relay-fd' && s.headers.etag === 'W/"1"' && s.headers['access-control-allow-origin'] === 'http://localhost'
    && JSON.stringify(names) === JSON.stringify([...names].sort())
    && s.headers.vary.length === VALUE_CAP + '...[+100]'.length && s.headers.vary.endsWith('...[+100]')
    && JSON.stringify(s.cookieNames) === JSON.stringify(['__cf_bm', 'a']) && !JSON.stringify(s).includes('SECRETVALUE') && s.headers['set-cookie'] === undefined);

  const miss = { headers: { 'x-field-proxy': 'relay-fd', 'x-cache-ttl': '60', 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'content-type': 'application/json' } };
  const hit = { headers: { 'access-control-allow-origin': 'http://localhost', 'access-control-allow-methods': 'GET', 'content-type': 'application/json;charset=UTF-8', 'content-encoding': 'zstd', vary: 'accept-encoding', age: '9', 'cf-cache-status': 'HIT' } };
  check('signature prints the ten discriminators in a fixed order, with a dash for a header that is not there',
    signature(miss) === 'fp=relay-fd ttl=60 acao=* acam=GET, POST, OPTIONS ct=application/json ce=- vary=- cc=- cache=- age=-'
    && signature(hit) === 'fp=- ttl=- acao=http://localhost acam=GET ct=application/json;charset=UTF-8 ce=zstd vary=accept-encoding cc=- cache=HIT age=9');

  check('looked: any status counts, a 403 included; a request that got no answer does not',
    looked({ status: 200 }) === true && looked({ status: 403 }) === true && looked({ status: 502 }) === true
    && looked({ error: 'timeout after 20000 ms' }) === false && looked(null) === false);

  const ok = (label) => ({ label, status: 200 });
  const sixteen = wantLabels.map(ok);
  const c1 = coverage([...sixteen.slice(0, 15), { label: 'D2', error: 'timeout' }], 16);
  const c2 = coverage(sixteen.slice(0, 12), 16);
  const c3 = coverage(sixteen, 16);
  check('coverage names its denominator: 15 of 16 and a run cut short at 12 of 16 are exit 2, 16 of 16 is exit 0',
    c1.line === 'coverage: checked 15 of 16 requests' && c1.exit === 2
    && c2.line === 'coverage: checked 12 of 16 requests' && c2.exit === 2
    && c3.line === 'coverage: checked 16 of 16 requests' && c3.exit === 0);

  console.log(`self-test: ${n - bad} of ${n} passed`);
  process.exit(bad ? 1 : 0);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function send(s, t0) {
  return new Promise((resolve) => {
    const headers = { 'user-agent': UA, accept: 'application/json, text/plain, */*', 'accept-encoding': s.ae };
    if (s.origin) headers.origin = s.origin;
    const sentAtMs = Date.now() - t0;
    const req = https.request(new URL(s.url), { method: 'GET', headers, timeout: TIMEOUT_MS }, (res) => {
      const chunks = [];
      let size = 0;
      res.on('data', (c) => { size += c.length; if (size <= BODY_CAP) chunks.push(c); });
      res.on('end', () => {
        const sum = summarizeHeaders(res.headers);
        const row = {
          label: s.label, group: s.group, url: s.url, sentOrigin: s.origin === null ? '(none)' : s.origin, sentAcceptEncoding: s.ae,
          plannedAtMs: s.atMs, sentAtMs, elapsedMs: Date.now() - t0 - sentAtMs, status: res.statusCode, bytes: size, headers: sum.headers, cookieNames: sum.cookieNames,
        };
        // A body that arrived uncompressed is text a person can read (a vendor refusal says why); a compressed one is left alone.
        if (!res.headers['content-encoding']) row.bodyPrefix = prefix(Buffer.concat(chunks).toString('utf8'), 200);
        resolve(row);
      });
    });
    req.on('timeout', () => req.destroy(new Error(`timeout after ${TIMEOUT_MS} ms`)));
    req.on('error', (e) => resolve({ label: s.label, group: s.group, url: s.url, plannedAtMs: s.atMs, sentAtMs, error: e.message }));
    req.end();
  });
}

async function main() {
  const last = Number(process.env.GITHUB_RUN_ID) % 10;
  const k = Number.isFinite(last) ? last : 0;
  const days = { a: `2026-12-${String(9 + k).padStart(2, '0')}`, b: `2026-12-${String(19 + k).padStart(2, '0')}` };
  const steps = plan(days);
  const t0 = Date.now();
  const rows = [];
  for (const s of steps) {
    const wait = t0 + s.atMs - Date.now();
    if (wait > 0) await sleep(wait);
    rows.push(await send(s, t0));
  }
  for (const row of rows) {
    if (row.error) {
      console.log(`${row.label.padEnd(3)} NO ANSWER  ${row.error}`);
    } else {
      const origin = `origin=${row.sentOrigin}`;
      console.log(`${row.label.padEnd(3)} ${String(row.status).padEnd(4)} t=${String(row.sentAtMs).padStart(5)}ms ${origin}`);
      console.log(`      ${signature(row)}`);
    }
  }
  const cov = coverage(rows, steps.length);
  const at = process.argv.indexOf('--json-out');
  if (at > -1 && process.argv[at + 1]) {
    fs.writeFileSync(process.argv[at + 1], `${JSON.stringify({
      probe: 'fd-cors-lifecycle', relay: RELAY, pageOrigin: PAGE_ORIGIN, run: process.env.GITHUB_RUN_ID === undefined ? null : process.env.GITHUB_RUN_ID, node: process.version, days, ttlSeconds: FD_TTL_S,
      rows, coverage: cov.line, complete: cov.exit === 0, generatedBy: 'scripts/fd-cors-lifecycle-probe.mjs',
    }, null, 2)}\n`);
  }
  console.log(`\n${cov.line} (an observation, not a verdict: what the rows mean is read from the artifact against the readings declared in this file's header)`);
  process.exit(cov.exit);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();
