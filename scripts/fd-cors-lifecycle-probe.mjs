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
// FIRST RUN, 2026-12-04T04:24Z, run 47266337249, artifact outbox/fd-cors-lifecycle-probe-2026-12-04T0424Z-47266337249.json (kept, not overwritten). The runner's colo was SJC; the failing page loads were
// served from IAD. H1 was REFUTED as declared, and so was the vendor reading:
//   A2..A8, B2, D2 (every hit, four Origins)  x-field-proxy PRESENT (relay-fd / relay-fpl), x-cache-ttl present, acao=*, acam=GET, POST, OPTIONS, ct=application/json, cc=public, max-age=60, cache=HIT.
//   A9 (past the TTL) and every first request: the same relay-built headers, cache=- age=-.  A6 (identity encoding) printed ce=-, so the zstd the browser saw is the edge compressing.
//   C1..C3 (the vendor, no token): NO access-control-* header at all (server nginx, x-authenticated-client anonymous, x-requests-available 49, 49, 48, x-requestcounter-reset 86400).
// So on a fresh URL, asked by a client that reads the whole answer, the relay's hit path returns what relayFetch built. The failing page loads differ in three ways this run did not reproduce: the colo,
// the URL (competitions=PL,BL1 and today), and the client. The client is the lead: in jubilant-bassoon outbox/layer3-dom-probe-2026-12-04-47261068445-1.json the FIRST load's /fd/matches request is the
// one request with no outcome (sentAt 4337 ms, finished false, no failure, no answer), and the six later loads each read ONE entry as it aged (age 4, 9, 14, 19, 24, 41 s; corsError AllowOriginMismatch on all six; cf-ray IAD). A request still in flight when
// its page is torn down is a client that disconnects mid-miss. This probe never did that.
//
// SECOND RUN: groups F, G and H add the disconnect. Each asks a fresh URL, aborts the FIRST request, then reads two full hits 4 s and 6 s after it was sent.
//   F1, G1  cut 100 ms after the request was written, before the answer (a miss took 1843 ms at A1, 2806 ms at B1, 965 ms at D1 and 1137 ms at A9 in the first run)    H1  cut the moment the headers arrive.
// READINGS DECLARED BEFORE THE SECOND RUN (from the lead above; a mismatch is investigated, never re-declared to fit):
//   H7  an aborted miss leaves the VENDOR's entry in the cache and not the relay's:
//       F2, F3, G2, G3   x-field-proxy ABSENT  x-cache-ttl ABSENT  acao=http://localhost (the vendor's own answer to the relay's token, which the unauthenticated rows C1..C3 cannot show)  acam=GET
//                        ct=application/json;charset=UTF-8  cache=HIT  age>0     (both windows)
//   H7-null  the abort leaves no entry or the relay's: F2 is a plain miss, or F2 and F3 print x-field-proxy=relay-fd and acao=*.  That refutes the lead for this colo.
//   H1 (abort after the headers)  NO reading is declared: a 122-byte answer is probably whole in the first packet, so this may be indistinguishable from a full read. It is recorded to find out.
//   A..D again, in the same run, as a baseline: the first run's readings if the colo is SJC. A different colo that shows a vendor entry on a full read is a finding about the colo.
// A run in which an abort did not land where intended (the answer arrived inside the 100 ms) is VOID for that window and goes red (exit 2): the arm did not ask what it claims to ask.
//
// WHAT THIS DOES NOT SHOW (Rule 91). One runner, so one Cloudflare colo for the relay (the page loads were served from IAD; the runner's colo is in cf-ray, kept in the artifact). The vendor is asked
// WITHOUT a token, so its authenticated answer is not seen (the relay's hardcoded token is never used or printed). FPL is one other upstream of about twenty relayFetch sources. A cache lives
// per data centre, so a different colo may hold a different entry.
//
// THIS SCRIPT RECORDS AND DOES NOT CONCLUDE. Its only failures are of its own looking (Rule 91): a request that got no answer is NOT a look and is counted out, so a probe that did not look cannot
// read as one that did. The last line says how many of how many it checked. Every response header is recorded (no allow-list): the discriminators are headers a list would have chosen for me.
//
// COST (Rule 78). Through the relay, with the relay's own token: 6 upstream calls to football-data.org when every miss leaves an entry (A1, B1, F1, G1, H1, A9), at most 9 if the cut windows leave none
// (F2, G2, H2 then miss too; 8 of the 9 fall in the first 60 s), and 1 to FPL, over 70 s. Direct: 3 unauthenticated calls to football-data.org. The vendor's pricing page (read 2026-12-04) lists 10 calls/minute for
// its Free plan and more for paid ones; which plan the relay's token is on is not visible from here, and the relay's page traffic uses the same token.
//
//   node scripts/fd-cors-lifecycle-probe.mjs --self-test
//   [RELAY=https://...] node scripts/fd-cors-lifecycle-probe.mjs [--json-out outbox/fd-cors-lifecycle-probe-<stamp>.json]

import http from 'node:http';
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
  const fdUrl = (day) => `${RELAY}/fd/matches?competitions=PL&dateFrom=${day}&dateTo=${day}`;
  const urlA = fdUrl(days.a);
  const urlB = fdUrl(days.b);
  const urlF = fdUrl(days.f);
  const urlG = fdUrl(days.g);
  const urlH = fdUrl(days.h);
  const urlD = `${RELAY}/fpl/fixtures?event=38`;
  const vendorMatches = `${VENDOR}/matches?competitions=PL&dateFrom=${days.a}&dateTo=${days.a}`;
  const vendorCompetition = `${VENDOR}/competitions/PL`;
  const step = (label, group, url, origin, ae, atMs, abort = null) => ({ label, group, url, origin, ae, atMs, abort });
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
    step('F1', 'F', urlF, PAGE_ORIGIN, BROWSER_AE, 20000, { kind: 'before-response', afterMs: 100 }),
    step('F2', 'F', urlF, PAGE_ORIGIN, BROWSER_AE, 24000),
    step('F3', 'F', urlF, PAGE_ORIGIN, BROWSER_AE, 26000),
    step('G1', 'G', urlG, PAGE_ORIGIN, BROWSER_AE, 35000, { kind: 'before-response', afterMs: 100 }),
    step('G2', 'G', urlG, PAGE_ORIGIN, BROWSER_AE, 39000),
    step('G3', 'G', urlG, PAGE_ORIGIN, BROWSER_AE, 41000),
    step('H1', 'H', urlH, PAGE_ORIGIN, BROWSER_AE, 45000, { kind: 'after-headers' }),
    step('H2', 'H', urlH, PAGE_ORIGIN, BROWSER_AE, 49000),
    step('H3', 'H', urlH, PAGE_ORIGIN, BROWSER_AE, 51000),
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

// A request aborted before its response is a deliberate non-answer and is excused; one aborted after the headers has an answer to read and is not.
export function answersExpected(steps) {
  return steps.filter((s) => !(s.abort && s.abort.kind === 'before-response')).length;
}

// The requests that were meant to be ANSWERED are the plan's, less those cut before any answer. Rows are matched to the plan by label, so a cut row that got an answer anyway (a void window) is not
// counted as a look it was never meant to be, and a row that never ran is a missing look, not a smaller denominator.
export function answerCoverage(rows, steps) {
  const meant = new Set(steps.filter((s) => !(s.abort && s.abort.kind === 'before-response')).map((s) => s.label));
  return coverage(rows.filter((r) => meant.has(r.label)), answersExpected(steps));
}

// Each deliberate cut is checked against the PLAN. A cut that did not land where its step intended (the answer had already started) makes its window void, and the run goes red rather than read
// as an answer to a question it did not ask. A row that never ran counts as not landed.
export function abortCoverage(rows, steps) {
  const planned = steps.filter((s) => s.abort);
  const landed = planned.filter((s) => {
    const r = rows.find((x) => x.label === s.label);
    return !!r && !!r.abort && r.abort.honoured === true;
  }).length;
  return { line: `aborts: ${landed} of ${planned.length} deliberate aborts landed where intended`, exit: landed === planned.length ? 0 : 2 };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const transportFor = (url) => (String(url).startsWith('http://') ? http : https);

// One GET. A step that carries an abort is cut by THIS function, so the cut is the probe's own and is recorded:
//   before-response  starts a clock when the request has been WRITTEN, not when it was created (a new connection spends its first tens of ms in DNS, TCP and TLS, where the relay has not been
//                    asked anything yet), and destroys the socket afterMs later UNLESS the answer has started by then (its headers have arrived). That request is left to finish and its row
//                    says honoured:false: the window it opens is void, because the client did not leave while the relay was still building the answer.
//   after-headers    destroys the socket in the callback that receives the headers, before one body byte is read. The row keeps the status and every header, and bytes is 0.
// A cut is not an error: each cut resolves its row BEFORE it destroys the socket, so the 'error' that the destroy raises finds the promise already settled. A before-response cut has no
// status, so it is not a look; abortCoverage() says whether every cut landed where its step intended.
// `extra` is merged into the request options: the self-test passes a slow DNS lookup through it, the plan never does.
export function send(s, t0, extra = {}) {
  return new Promise((resolve) => {
    const headers = { 'user-agent': UA, accept: 'application/json, text/plain, */*', 'accept-encoding': s.ae };
    if (s.origin) headers.origin = s.origin;
    const sentAtMs = Date.now() - t0;
    const base = { label: s.label, group: s.group, url: s.url, sentOrigin: s.origin === null ? '(none)' : s.origin, sentAcceptEncoding: s.ae, plannedAtMs: s.atMs, sentAtMs };
    const kind = s.abort ? s.abort.kind : null;
    let responded = false;
    let wroteAt = null;
    const req = transportFor(s.url).request(new URL(s.url), { method: 'GET', headers, timeout: TIMEOUT_MS, ...extra }, (res) => {
      responded = true;
      const sum = summarizeHeaders(res.headers);
      if (kind === 'after-headers') {
        resolve({ ...base, elapsedMs: Date.now() - t0 - sentAtMs, status: res.statusCode, bytes: 0, headers: sum.headers, cookieNames: sum.cookieNames, abort: { kind, honoured: true, atMs: Date.now() - wroteAt } });
        res.destroy();
        return;
      }
      const chunks = [];
      let size = 0;
      res.on('data', (c) => { size += c.length; if (size <= BODY_CAP) chunks.push(c); });
      res.on('end', () => {
        const row = { ...base, elapsedMs: Date.now() - t0 - sentAtMs, status: res.statusCode, bytes: size, headers: sum.headers, cookieNames: sum.cookieNames };
        if (kind === 'before-response') row.abort = { kind, afterMs: s.abort.afterMs, honoured: false, atMs: null };
        // A body that arrived uncompressed is text a person can read (a vendor refusal says why); a compressed one is left alone.
        if (!res.headers['content-encoding']) row.bodyPrefix = prefix(Buffer.concat(chunks).toString('utf8'), 200);
        resolve(row);
      });
    });
    req.on('timeout', () => req.destroy(new Error(`timeout after ${TIMEOUT_MS} ms`)));
    req.on('error', (e) => resolve({ ...base, error: e.message }));
    const armCut = () => {
      if (kind !== 'before-response') return;
      setTimeout(() => {
        if (responded) return;
        resolve({ ...base, abort: { kind, afterMs: s.abort.afterMs, honoured: true, atMs: Date.now() - wroteAt } });
        req.destroy();
      }, s.abort.afterMs);
    };
    req.on('finish', () => { wroteAt = Date.now(); });
    req.on('finish', armCut);
    req.end();
  });
}

if (process.argv.includes('--self-test')) {
  let n = 0;
  let bad = 0;
  const check = (name, ok) => { n += 1; if (!ok) bad += 1; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); };

  const DAYS = { a: '2026-12-09', b: '2026-12-19', f: '2027-01-01', g: '2027-01-11', h: '2027-01-21' };
  const p = plan(DAYS);
  const by = Object.fromEntries(p.map((s) => [s.label, s]));
  const urlsOf = (g) => new Set(p.filter((s) => s.group === g).map((s) => s.url));
  const fdAt = (day) => `/fd/matches?competitions=PL&dateFrom=${day}&dateTo=${day}`;
  const wantLabels = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'A9', 'B1', 'B2', 'C1', 'C2', 'C3', 'D1', 'D2', 'F1', 'F2', 'F3', 'G1', 'G2', 'G3', 'H1', 'H2', 'H3'];
  const dayOf = { A: DAYS.a, B: DAYS.b, F: DAYS.f, G: DAYS.g, H: DAYS.h };
  const abortLabels = p.filter((s) => s.abort).map((s) => s.label).sort();
  check('plan: 25 labelled requests; A, B, F, G and H are each ONE fd/matches URL on a day of their own (one cache lifetime per window), C asks the vendor, D asks FPL; exactly F1 and G1 (cut within 250 ms, before the answer) and H1 (cut after the headers) carry an abort',
    JSON.stringify(p.map((s) => s.label).sort()) === JSON.stringify([...wantLabels].sort())
    && Object.entries(dayOf).every(([g, day]) => urlsOf(g).size === 1 && [...urlsOf(g)][0].endsWith(fdAt(day)))
    && new Set(Object.keys(dayOf).map((g) => [...urlsOf(g)][0])).size === 5
    && p.filter((s) => s.group === 'C').every((s) => s.url.startsWith(`${VENDOR}/`))
    && p.filter((s) => s.group === 'D').every((s) => s.url.endsWith('/fpl/fixtures?event=38'))
    && JSON.stringify(abortLabels) === JSON.stringify(['F1', 'G1', 'H1'])
    && ['F1', 'G1'].every((l) => by[l].abort.kind === 'before-response' && by[l].abort.afterMs > 0 && by[l].abort.afterMs <= 250)
    && by.H1.abort.kind === 'after-headers');

  const origins = {
    A1: PAGE_ORIGIN, A2: PAGE_ORIGIN, A3: 'http://localhost', A4: 'https://example.org', A5: null, A6: null, A7: PAGE_ORIGIN, A8: PAGE_ORIGIN, A9: PAGE_ORIGIN,
    B1: 'https://example.org', B2: PAGE_ORIGIN, C1: PAGE_ORIGIN, C2: null, C3: PAGE_ORIGIN, D1: PAGE_ORIGIN, D2: PAGE_ORIGIN,
  };
  for (const g of ['F', 'G', 'H']) for (const i of [1, 2, 3]) origins[`${g}${i}`] = PAGE_ORIGIN;
  const identity = p.filter((s) => s.ae === 'identity').map((s) => s.label);
  check('plan: the Origins are the page, http://localhost, https://example.org and none, as declared (every F, G and H request is the page: it is the page that is refused), and only A6 asks for identity encoding',
    Object.keys(origins).length === 25 && Object.keys(origins).every((k) => by[k].origin === origins[k]) && JSON.stringify(identity) === JSON.stringify(['A6']));

  const t = (l) => by[l].atMs;
  check('plan: strictly increasing in time; A2..A6 inside 10 s of A1; A8 still inside the 60 s TTL; A9 at least 5 s past it; in each of F, G and H the two reads follow the cut request by 4 s and 6 s, inside the TTL',
    p.every((s, i) => i === 0 || s.atMs > p[i - 1].atMs)
    && t('A6') - t('A1') < 10000 && t('A8') - t('A1') < FD_TTL_S * 1000 && t('A9') - t('A1') >= (FD_TTL_S + 5) * 1000
    && ['F', 'G', 'H'].every((g) => t(`${g}2`) - t(`${g}1`) === 4000 && t(`${g}3`) - t(`${g}1`) === 6000 && t(`${g}3`) - t(`${g}1`) < FD_TTL_S * 1000));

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

  // Rows as a clean run would leave them: a cut before the answer has no status, a cut after the headers has one.
  const cleanRow = (st) => (st.abort && st.abort.kind === 'before-response'
    ? { label: st.label, abort: { ...st.abort, honoured: true, atMs: st.abort.afterMs } }
    : { label: st.label, status: 200, ...(st.abort ? { abort: { kind: st.abort.kind, honoured: true, atMs: 3 } } : {}) });
  const clean = p.map(cleanRow);
  const swap = (rows, label, row) => rows.map((r) => (r.label === label ? row : r));
  const cA = answerCoverage(clean, p);
  const aA = abortCoverage(clean, p);
  const cB = answerCoverage(swap(clean, 'D2', { label: 'D2', error: 'timeout' }), p);
  const cC = answerCoverage(clean.slice(0, 12), p);
  const aC = abortCoverage(clean.slice(0, 12), p);
  const voided = swap(clean, 'F1', { label: 'F1', status: 200, abort: { kind: 'before-response', afterMs: 100, honoured: false, atMs: null } });
  const cD = answerCoverage(voided, p);
  const aD = abortCoverage(voided, p);
  const aE = abortCoverage(swap(clean, 'G1', { label: 'G1', abort: { kind: 'before-response' } }), p);
  check('coverage names its denominators: 23 answers expected (the 2 cut before the answer are not among them) and 3 deliberate aborts; a lost look, a run cut short at 12 rows, a void window and a cut with no verdict are each exit 2',
    answersExpected(p) === 23
    && cA.line === 'coverage: checked 23 of 23 requests' && cA.exit === 0 && aA.line === 'aborts: 3 of 3 deliberate aborts landed where intended' && aA.exit === 0
    && cB.line === 'coverage: checked 22 of 23 requests' && cB.exit === 2
    && cC.line === 'coverage: checked 12 of 23 requests' && cC.exit === 2 && aC.line === 'aborts: 0 of 3 deliberate aborts landed where intended' && aC.exit === 2
    && cD.line === 'coverage: checked 23 of 23 requests' && cD.exit === 0 && aD.line === 'aborts: 2 of 3 deliberate aborts landed where intended' && aD.exit === 2
    && aE.line === 'aborts: 2 of 3 deliberate aborts landed where intended' && aE.exit === 2);

  // send(), against local servers, watched from the SERVER's side: a cut the server never sees is not a cut. All five requests run at once to keep the self-test near 2 s.
  const serve = (handler) => new Promise((resolve) => {
    const srv = http.createServer(handler);
    srv.listen(0, '127.0.0.1', () => resolve({ port: srv.address().port }));
  });
  const within = (ms, promise) => Promise.race([promise, new Promise((resolve) => setTimeout(() => resolve({ threw: `no result within ${ms} ms` }), ms))]);
  const until = async (cond, ms) => { const end = Date.now() + ms; while (!cond() && Date.now() < end) await sleep(25); };
  const T = (abort, url) => ({ label: 'T', group: 'T', url, origin: null, ae: 'identity', atMs: 0, abort });
  const watch = () => ({ received: false, prematureClose: null });
  const answerLater = (seen, ms) => (req, res) => {
    seen.received = true;
    const timer = setTimeout(() => { res.writeHead(200, { 'content-type': 'application/json' }); res.end('{}'); }, ms);
    res.on('close', () => { seen.prematureClose = !res.writableFinished; clearTimeout(timer); });
  };
  const startThenStall = (seen, first, last, ms, more = {}) => (req, res) => {
    seen.received = true;
    res.writeHead(200, { 'content-type': 'application/json', ...more });
    res.write(first);
    const timer = setTimeout(() => res.end(last), ms);
    res.on('close', () => { seen.prematureClose = !res.writableFinished; clearTimeout(timer); });
  };
  const seenSlow = watch();
  const seenStarted = watch();
  const seenLate = watch();
  const seenCut = watch();
  const seenWhole = watch();
  const [slow, started, late, stalled, whole] = await Promise.all([
    serve(answerLater(seenSlow, 1500)),
    serve(startThenStall(seenStarted, '{"a":', '1}', 800)),
    serve(answerLater(seenLate, 1500)),
    serve(startThenStall(seenCut, '{"part":', '1}', 500, { 'x-field-proxy': 'relay-fd' })),
    serve(startThenStall(seenWhole, '{"part":', '1}', 500, { 'x-field-proxy': 'relay-fd' })),
  ]);
  const at = (srv, host = '127.0.0.1') => `http://${host}:${srv.port}/probe`;
  const slowLookup = (host, o, cb) => setTimeout(() => (o && o.all ? cb(null, [{ address: '127.0.0.1', family: 4 }]) : cb(null, '127.0.0.1', 4)), 600);
  const [r1, r2, r3, r4, r5] = await Promise.all([
    within(6000, send(T({ kind: 'before-response', afterMs: 400 }, at(slow)), Date.now())),
    within(6000, send(T({ kind: 'before-response', afterMs: 400 }, at(started)), Date.now())),
    within(6000, send(T({ kind: 'before-response', afterMs: 400 }, at(late, 'slow.test')), Date.now(), { lookup: slowLookup })),
    within(6000, send(T({ kind: 'after-headers' }, at(stalled)), Date.now())),
    within(6000, send(T(null, at(whole)), Date.now())),
  ]);
  await until(() => [seenSlow, seenStarted, seenLate, seenCut, seenWhole].every((w) => w.prematureClose !== null), 3000);

  check('send: a before-response abort cuts a request with no answer yet (the server saw it arrive and saw the client leave early; the row has no status and says it was cut near afterMs), starts its clock only once the request is written (a slow DNS lookup first), and leaves alone one whose answer has started (whole body read, honoured:false)',
    r1.status === undefined && r1.abort && r1.abort.kind === 'before-response' && r1.abort.honoured === true && r1.abort.atMs >= 350 && r1.abort.atMs < 1000
    && seenSlow.received === true && seenSlow.prematureClose === true && looked(r1) === false
    && r2.status === 200 && r2.bytes === 7 && r2.abort && r2.abort.honoured === false && r2.abort.atMs === null && seenStarted.prematureClose === false && looked(r2) === true
    && r3.status === undefined && r3.abort && r3.abort.honoured === true && r3.abort.atMs >= 350 && r3.abort.atMs < 1000 && seenLate.received === true && seenLate.prematureClose === true);

  check('send: an after-headers abort keeps the status and every header, reads no body byte, and the server saw the client leave before it finished; the same request with no abort reads the whole body and carries no abort field',
    r4.status === 200 && r4.headers['x-field-proxy'] === 'relay-fd' && r4.bytes === 0 && r4.abort && r4.abort.kind === 'after-headers' && r4.abort.honoured === true && looked(r4) === true
    && seenCut.prematureClose === true
    && r5.status === 200 && r5.headers['x-field-proxy'] === 'relay-fd' && r5.bytes === 10 && r5.abort === undefined && seenWhole.prematureClose === false);

  console.log(`self-test: ${n - bad} of ${n} passed`);
  process.exit(bad ? 1 : 0);
}

async function main() {
  const last = Number(process.env.GITHUB_RUN_ID) % 10;
  const k = Number.isFinite(last) ? last : 0;
  const pad = (v) => String(v).padStart(2, '0');
  // Five days nobody has asked the relay about: a day is one URL and a URL is one cache lifetime. A and B stay in December as in the first run (its two days answered 122 and 121 bytes);
  // F, G and H are in January, so the vendor may well have fixtures to send and the cut windows are not asked about empty days.
  const days = { a: `2026-12-${pad(9 + k)}`, b: `2026-12-${pad(19 + k)}`, f: `2027-01-${pad(1 + k)}`, g: `2027-01-${pad(11 + k)}`, h: `2027-01-${pad(21 + k)}` };
  const steps = plan(days);
  const t0 = Date.now();
  const rows = [];
  for (const st of steps) {
    const wait = t0 + st.atMs - Date.now();
    if (wait > 0) await sleep(wait);
    rows.push(await send(st, t0));
  }
  for (const row of rows) {
    if (row.error) {
      console.log(`${row.label.padEnd(3)} NO ANSWER  ${row.error}`);
    } else if (row.abort && row.status === undefined) {
      console.log(`${row.label.padEnd(3)} CUT   t=${String(row.sentAtMs).padStart(5)}ms origin=${row.sentOrigin}`);
      console.log(`      the client left ${row.abort.atMs} ms after the request was written (planned ${row.abort.afterMs} ms), before any answer: honoured=${row.abort.honoured}`);
    } else {
      console.log(`${row.label.padEnd(3)} ${String(row.status).padEnd(4)} t=${String(row.sentAtMs).padStart(5)}ms origin=${row.sentOrigin}`);
      console.log(`      ${signature(row)}`);
      if (row.abort) console.log(`      abort ${row.abort.kind}: honoured=${row.abort.honoured}${row.abort.honoured ? '' : ' (the answer had started, so it was read to the end and this window is VOID)'}`);
    }
  }
  const cov = answerCoverage(rows, steps);
  const ab = abortCoverage(rows, steps);
  const out = process.argv.indexOf('--json-out');
  if (out > -1 && process.argv[out + 1]) {
    fs.writeFileSync(process.argv[out + 1], `${JSON.stringify({
      probe: 'fd-cors-lifecycle', relay: RELAY, pageOrigin: PAGE_ORIGIN, run: process.env.GITHUB_RUN_ID === undefined ? null : process.env.GITHUB_RUN_ID, node: process.version, days, ttlSeconds: FD_TTL_S,
      rows, coverage: cov.line, aborts: ab.line, complete: cov.exit === 0 && ab.exit === 0, generatedBy: 'scripts/fd-cors-lifecycle-probe.mjs',
    }, null, 2)}\n`);
  }
  console.log(`\n${cov.line}`);
  console.log(ab.line);
  console.log("(an observation, not a verdict: what the rows mean is read from the artifact against the readings declared in this file's header)");
  process.exit(cov.exit || ab.exit);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();
