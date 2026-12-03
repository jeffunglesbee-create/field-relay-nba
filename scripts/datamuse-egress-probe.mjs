#!/usr/bin/env node
// What does api.datamuse.com answer, for ONE query, to each caller we can reach, and what does the DEPLOYED relay's own route answer? A dispatch of
// .github/workflows/datamuse-egress-probe.yml on a runner (the cloud sandbox reaches neither workers.dev nor api.datamuse.com: both are refused at the agent proxy).
//
// WHY (Rule 77, Rule 100). jubilant-bassoon outbox/layer3-attribution-probe-2026-12-03.json saw GET /datamuse/words answer 502 on 60 of 60 requests across three page loads.
// The relay's 502 body, read on a runner (field-laboratory probe-url run 47230381009, 2026-12-03), is {"ok":false,"error":"datamuse HTTP 403"}: Datamuse answered the Worker 403.
// The SAME query to api.datamuse.com from that runner answered 200 with real data. So the 403 depends on the caller. Three candidates, each told apart by a row below:
//   the User-Agent      rows direct-ua-*: the query from a runner under each UA string the Worker sends, or could send. (Whether Workers sends "Cloudflare-Workers" by default is NOT
//                       established here; the row only asks whether that string is refused.)
//   the Worker's egress row relay-web-fetch: the deployed relay fetches the URL itself (GET /web-fetch, the shared-secret route) and returns the status and BODY it was answered with. The
//                       body names who answered: an origin's own error text, or a Cloudflare challenge page.
//   neither of the two  every direct row 200 and relay-web-fetch 403: it is not anything the request carries.
// Rows relay-route-* re-ask the route the page calls, for two words, so "word-specific" is not left to inference.
//
// THIS SCRIPT RECORDS AND DOES NOT CONCLUDE. Its only failures are of its own looking (Rule 91): a request that got no answer, or a relay-web-fetch row the relay refused (no secret, an
// SSRF refusal, a down DoH resolver), is NOT a look and is counted out, so a probe that did not look cannot read as one that did. The last line says how many of how many it checked.
// What the rows mean is read from the artifact by a person; a 403 is a finding, not a failure.
//
//   node scripts/datamuse-egress-probe.mjs --self-test
//   RELAY_SHARED_SECRET=... [RELAY=https://...] node scripts/datamuse-egress-probe.mjs [--json-out outbox/datamuse-egress-probe-YYYY-MM-DD.json]
//
// The secret goes in the X-FIELD-Relay header of the one relay-web-fetch request and is never printed, never in a URL, never in the artifact.

import https from 'node:https';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

export const RELAY = process.env.RELAY || 'https://field-relay-nba.jeffunglesbee.workers.dev';
export const QUERY = 'sp=about&md=f&max=1';
export const DATAMUSE = `https://api.datamuse.com/words?${QUERY}`;
// Copied from src/index.js: the User-Agent that GET /datamuse/words and GET /web-fetch send to the upstream today.
export const RELAY_UA = 'FIELD-relay/1.0 (field.dev; sports-context-app)';
const TIMEOUT_MS = 20000;
const BODY_CAP = 65536;

export const REQUESTS = [
  { label: 'direct-ua-curl', url: DATAMUSE, ua: 'curl/8.5.0' },
  { label: 'direct-ua-relay', url: DATAMUSE, ua: RELAY_UA },
  { label: 'direct-ua-none', url: DATAMUSE, ua: null },
  { label: 'direct-ua-cloudflare-workers', url: DATAMUSE, ua: 'Cloudflare-Workers' },
  { label: 'relay-web-fetch', url: `${RELAY}/web-fetch?url=${encodeURIComponent(DATAMUSE)}`, ua: null, secret: true, webFetch: true },
  { label: 'relay-route-about', url: `${RELAY}/datamuse/words?${QUERY}`, ua: null },
  { label: 'relay-route-tottenham', url: `${RELAY}/datamuse/words?sp=tottenham&md=f&max=1`, ua: null },
];

const KEEP = new Set(['server', 'cf-ray', 'cf-cache-status', 'cf-mitigated', 'via', 'retry-after', 'x-cache', 'x-powered-by',
  'content-type', 'content-length', 'access-control-allow-origin', 'date']);
// The rate-limit families are matched by prefix: vendors name them x-ratelimit-*, x-rate-limit-*, ratelimit-*.
const KEEP_PREFIX = /^(x-ratelimit|x-rate-limit|ratelimit)/;

// Header VALUES worth reading, plus the NAMES of any cookies set (a Cloudflare bot-management cookie is named __cf_bm; its value is not recorded).
export function pick(headers) {
  const out = {};
  for (const [k, v] of Object.entries(headers || {})) {
    const name = k.toLowerCase();
    if (KEEP.has(name) || KEEP_PREFIX.test(name)) out[name] = Array.isArray(v) ? v.join(', ') : String(v);
  }
  const sc = headers && headers['set-cookie'];
  if (sc) out.cookieNames = (Array.isArray(sc) ? sc : [sc]).map((c) => String(c).split('=')[0].trim());
  return out;
}

export const prefix = (s, n) => (String(s).length > n ? `${String(s).slice(0, n)}...[+${String(s).length - n}]` : String(s));

// A row is a LOOK when the request got an answer. A relay-web-fetch row also needs the relay to have fetched: its inner status is what Datamuse answered the Worker.
// A 401 (no secret), a 400 (SSRF or DoH refusal) and a 429 (its own rate limit) carry no inner status, so none of them is a look at Datamuse.
export function looked(row) {
  if (!row || typeof row.status !== 'number') return false;
  if (row.webFetch) return !!(row.inner && typeof row.inner.status === 'number');
  return true;
}

export function coverage(rows, total) {
  const n = rows.filter(looked).length;
  return { line: `coverage: checked ${n} of ${total} requests`, exit: n === total ? 0 : 2 };
}

if (process.argv.includes('--self-test')) {
  let n = 0;
  let bad = 0;
  const check = (name, ok) => { n += 1; if (!ok) bad += 1; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); };

  const p = pick({ server: 'cloudflare', 'cf-ray': 'abc-DFW', 'x-ratelimit-remaining': '3', 'x-rate-limit-limit': '5', etag: 'W/"1"', 'set-cookie': ['__cf_bm=SECRETVALUE; path=/', 'a=b'] });
  check('pick keeps the identifying headers and the rate-limit families, names cookies without their values, drops the rest',
    p.server === 'cloudflare' && p['cf-ray'] === 'abc-DFW' && p['x-ratelimit-remaining'] === '3' && p['x-rate-limit-limit'] === '5'
    && p.etag === undefined && JSON.stringify(p.cookieNames) === JSON.stringify(['__cf_bm', 'a']) && !JSON.stringify(p).includes('SECRETVALUE'));

  check('prefix truncates long text, says how much it cut, and leaves short text alone',
    prefix('abcdefghij', 4) === 'abcd...[+6]' && prefix('abc', 4) === 'abc');

  check('looked: any row that got a status counts, whatever the status',
    looked({ status: 200 }) === true && looked({ status: 403 }) === true && looked({ status: 502 }) === true);

  check('looked: a request that got no answer does not count',
    looked({ error: 'timeout after 20000 ms' }) === false && looked(null) === false);

  check('looked: a relay-web-fetch row counts only when the relay fetched (an inner status is present)',
    looked({ status: 200, webFetch: true, inner: { ok: false, status: 403 } }) === true
    && looked({ status: 401, webFetch: true, inner: { ok: false } }) === false
    && looked({ status: 200, webFetch: true, inner: null }) === false);

  const ok = (label) => ({ label, status: 200 });
  const seven = [ok('a'), ok('b'), ok('c'), ok('d'), ok('e'), ok('f'), { label: 'g', error: 'timeout' }];
  const c1 = coverage(seven, 7);
  const c2 = coverage(seven.slice(0, 5), 7);
  const c3 = coverage([ok('a'), ok('b'), ok('c'), ok('d'), ok('e'), ok('f'), ok('g')], 7);
  check('coverage names its denominator: 6 of 7 and a run cut short at 5 of 7 are exit 2, 7 of 7 is exit 0',
    c1.line === 'coverage: checked 6 of 7 requests' && c1.exit === 2
    && c2.line === 'coverage: checked 5 of 7 requests' && c2.exit === 2
    && c3.line === 'coverage: checked 7 of 7 requests' && c3.exit === 0);

  console.log(`self-test: ${n - bad} of ${n} passed`);
  process.exit(bad ? 1 : 0);
}

function request(r) {
  return new Promise((resolve) => {
    const headers = {};
    if (r.ua) headers['user-agent'] = r.ua;
    if (r.secret) {
      if (!process.env.RELAY_SHARED_SECRET) return resolve({ label: r.label, url: r.url, error: 'RELAY_SHARED_SECRET is not set' });
      headers['x-field-relay'] = process.env.RELAY_SHARED_SECRET;
    }
    const req = https.request(new URL(r.url), { method: 'GET', headers, timeout: TIMEOUT_MS }, (res) => {
      const chunks = [];
      let size = 0;
      res.on('data', (c) => { size += c.length; if (size <= BODY_CAP) chunks.push(c); });
      res.on('end', () => {
        const row = {
          label: r.label, url: r.url, sentUserAgent: r.ua || '(none)', secretSent: !!r.secret, webFetch: !!r.webFetch,
          status: res.statusCode, headers: pick(res.headers), headerNames: Object.keys(res.headers).sort(),
          body: prefix(Buffer.concat(chunks).toString('utf8'), 600),
        };
        if (r.webFetch) {
          try {
            const j = JSON.parse(Buffer.concat(chunks).toString('utf8'));
            row.inner = { ok: j.ok, status: j.status, contentType: j.contentType, bytes: j.bytes, truncated: j.truncated, text: prefix(j.text ?? '', 600), error: j.error };
          } catch { row.inner = null; }
        }
        resolve(row);
      });
    });
    req.on('timeout', () => req.destroy(new Error(`timeout after ${TIMEOUT_MS} ms`)));
    req.on('error', (e) => resolve({ label: r.label, url: r.url, error: e.message }));
    req.end();
  });
}

async function main() {
  const rows = [];
  for (const r of REQUESTS) rows.push(await request(r));
  for (const row of rows) {
    const inner = row.inner ? `inner=${row.inner.status}` : '';
    const body = row.inner ? row.inner.text : row.body;
    console.log(`${row.label.padEnd(30)} ${String(row.status ?? 'NO ANSWER').padEnd(9)} ${inner.padEnd(10)} ${(row.headers && row.headers.server) || ''}  ${String(row.error || body || '').replace(/\s+/g, ' ').slice(0, 110)}`);
  }
  const cov = coverage(rows, REQUESTS.length);
  const at = process.argv.indexOf('--json-out');
  if (at > -1 && process.argv[at + 1]) {
    fs.writeFileSync(process.argv[at + 1], `${JSON.stringify({
      probe: 'datamuse-egress', query: QUERY, relay: RELAY, run: process.env.GITHUB_RUN_ID || null, node: process.version, rows, coverage: cov.line, complete: cov.exit === 0,
      generatedBy: 'scripts/datamuse-egress-probe.mjs',
    }, null, 2)}\n`);
  }
  console.log(`\n${cov.line} (an observation, not a verdict: what the rows mean is read from the artifact)`);
  process.exit(cov.exit);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();
