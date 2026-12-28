#!/usr/bin/env node
// The control flow of scripts/backfill-bsd-lineups.mjs, driven end to end against fake servers on this machine (the relay's listing, BSD, the Cloudflare R2 PUT).
// scripts/check-backfill-bsd-lineups.mjs checks the pure rules; THIS checks what happens when they meet a failing world, because the adversarial review of 2026-12-28
// (workflow wf_a6fef775-08b, finding W7) found that nothing exercised the marker, the ledger writes, the stops or the exit codes. Each scenario names the finding it answers.
// scripts/mutate-backfill-bsd-lineups.mjs breaks lines of the runner and requires this to go red (Rule 90).
//
// The runner is started as a child process with RELAY_BASE, BSD_BASE and CF_BASE pointing at 127.0.0.1 (the only hosts it accepts besides the real ones), SPACING_MS=0 and
// an OUTBOX_DIR of its own. Expected values are derived by hand from the scenario, never from a run.
//
//   RUNNER=<path to a copy of the runner>   (default: the repo's), used by the mutation harness. FIXTURE_DIR as in the other check.
import fs from 'node:fs';
import os from 'node:os';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const RUNNER = process.env.RUNNER || path.join(here, 'backfill-bsd-lineups.mjs');
const fixtureDir = process.env.FIXTURE_DIR || path.join(here, '..', 'outbox');
const CONFIRMED = JSON.parse(fs.readFileSync(path.join(fixtureDir, 'fixture-bsd-epl-209696-2026-12-27.json'), 'utf8')).lineups;
const PREDICTED = JSON.parse(fs.readFileSync(path.join(fixtureDir, 'fixture-bsd-lineups-captures-2026-10-11.json'), 'utf8')).predicted;
const H = 3_600_000;
const clone = (o) => JSON.parse(JSON.stringify(o));

let n = 0, bad = 0, scenarios = 0;
const norm = (v) => JSON.parse(JSON.stringify(v === undefined ? null : v));
function eq(name, actual, expected) {
  n++;
  const a = JSON.stringify(norm(actual)), e = JSON.stringify(norm(expected));
  if (a !== e) { bad++; console.log(`FAIL ${name}\n  expected ${e}\n  actual   ${a}`); }
}
const is = (name, cond) => { n++; if (cond !== true) { bad++; console.log(`FAIL ${name}`); } };

/** A BSD lineups body for event `id`, from the real confirmed sheet; `mut` may change it. Text, with a trailing newline as BSD's JSON has none (so the bytes are the text). */
const sheet = (id, mut) => { const b = clone(CONFIRMED); b.event_id = Number(id); if (mut) mut(b); return JSON.stringify(b); };

/** matches: [{ prefix, id, ageH }] listed oldest-first by ageH descending; the fake serves them and keeps what is PUT. */
async function fake(cfg) {
  const st = { listCalls: 0, bsd: [], bsdAuth: [], puts: [], putBodies: {}, putCalls: 0 };
  const stored = new Map();                           // key -> { size, uploaded } for what the runner PUT
  const now = Date.now();
  const incidents = (cfg.matches || []).map((m) => ({ key: `bsd/${m.prefix || 'epl'}/${m.id}/incidents.json`, size: 3000, uploaded: new Date(now - m.ageH * H).toISOString() }));
  const held = (cfg.held || []).map((m) => ({ key: `bsd/${m.prefix || 'epl'}/${m.id}/lineups.json`, size: 5800, uploaded: new Date(now - 30 * H).toISOString() }));
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    const send = (code, body, headers = {}) => { res.writeHead(code, headers); res.end(body); };
    if (req.method === 'GET' && url.pathname === '/bsd/r2/list') {
      st.listCalls++;
      if (cfg.listFail && cfg.listFail(st.listCalls)) return send(500, 'boom');
      let keys = [...incidents, ...held, ...[...stored].map(([key, v]) => ({ key, ...v }))].sort((a, b) => (a.key < b.key ? -1 : 1));
      if (cfg.emptyListing) keys = [];
      if (cfg.listMutate) keys = cfg.listMutate(st.listCalls, keys);
      const size = cfg.pageSize || 1000;
      const cur = url.searchParams.get('cursor');
      const from = cur === null ? 0 : Number(cur);
      const page = keys.slice(from, from + size);
      const more = from + size < keys.length;
      return send(200, JSON.stringify({ keys: page, truncated: more, cursor: more ? String(from + size) : null }), { 'content-type': 'application/json' });
    }
    const g = /^\/api\/v2\/events\/([0-9]+)\/lineups\/$/.exec(url.pathname);
    if (req.method === 'GET' && g) {
      st.bsd.push(g[1]); st.bsdAuth.push(req.headers.authorization);
      const a = (cfg.answer ? cfg.answer(g[1], st.bsd.length) : null) || { status: 200, body: sheet(g[1]) };
      const go = () => send(a.status, a.body, { 'content-type': 'application/json', ...(a.headers || {}) });
      if (a.hang) return;                             // never answers
      return a.delay ? setTimeout(go, a.delay) : go();
    }
    const p = /^\/client\/v4\/accounts\/([^/]+)\/r2\/buckets\/field-relay-data\/objects\/(.+)$/.exec(url.pathname);
    if (req.method === 'PUT' && p) {
      const chunks = []; req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        const key = decodeURIComponent(p[2]); const body = Buffer.concat(chunks); st.putCalls++;
        st.puts.push({ key, auth: req.headers.authorization, type: req.headers['content-type'], acct: p[1] });
        const status = cfg.put ? cfg.put(key, st.putCalls) : 200;
        if (status === 200) { stored.set(key, { size: cfg.sizeLie ? body.length + 1 : body.length, uploaded: new Date().toISOString() }); st.putBodies[key] = body; }
        send(status, JSON.stringify({ success: status === 200 }), { 'content-type': 'application/json' });
      });
      return;
    }
    send(404, 'no route');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { st, stored, base, close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(r); }) };
}

/** One run of the runner against a fake; resolves { code, out, err, file(name) } with the outbox dir kept so a second run can follow the first. */
function runner(f, outbox, env = {}, hook) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [RUNNER], {
      env: {
        PATH: process.env.PATH, HOME: process.env.HOME, DRY_RUN: 'false', MAX_CALLS: '900', BSD_API_TOKEN: 'bsd-test-token', CLOUDFLARE_API_TOKEN: 'cf-test-token', CLOUDFLARE_ACCOUNT_ID: 'acct1',
        RELAY_BASE: f.base, BSD_BASE: f.base, CF_BASE: f.base, SPACING_MS: '0', OUTBOX_DIR: outbox, ...env,
      },
    });
    let out = '', err = '';
    child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { err += d; });
    if (hook) hook(child);
    const timer = setTimeout(() => { child.kill('SIGKILL'); }, 20_000);   // a runner that hangs is a failure, and a mutant that hangs must not hold the harness
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      const file = (name) => { try { return JSON.parse(fs.readFileSync(path.join(outbox, name), 'utf8')); } catch { return null; } };
      resolve({ code, signal, out, err, file, latest: () => file('bsd-lineups-backfill-latest.json'), ledger: () => file('bsd-lineups-backfill-ledger.json'), complete: () => file('bsd-lineups-backfill-complete.json'), plan: () => file('bsd-lineups-backfill-plan.json') });
    });
  });
}
const tmpdir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bsd-lineups-run-'));
const ids = (from, count) => Array.from({ length: count }, (_, i) => String(from + i));
/** count matches with ids from..from+count-1; the lowest id is the oldest */
const mk = (from, count, prefix = 'epl') => ids(from, count).map((id, i) => ({ prefix, id, ageH: 100 - i }));
async function scenario(name, cfg, body) {
  scenarios++;
  const f = await fake(cfg);
  try { await body(f, tmpdir(), name); } finally { await f.close(); }
}

// 1. the happy path, the order, the bytes, the marker, the request shapes
await scenario('happy', { matches: [{ id: '103', ageH: 10 }, { id: '101', ageH: 50 }, { id: '102', ageH: 30 }, { id: '104', ageH: 5 }, { id: '105', ageH: 20 }] }, async (f, d) => {
  const r = await runner(f, d);
  eq('happy: exit 0', r.code, 0);
  eq('happy: BSD asked oldest first (101 at 50h, 102 at 30h, 105 at 20h, 103 at 10h, 104 at 5h)', f.st.bsd, ['101', '102', '105', '103', '104']);
  eq('happy: five PUTs, each to its own key', f.st.puts.map((p) => p.key), ['bsd/epl/101/lineups.json', 'bsd/epl/102/lineups.json', 'bsd/epl/105/lineups.json', 'bsd/epl/103/lineups.json', 'bsd/epl/104/lineups.json']);
  eq('happy: every object is the exact text BSD sent', ['101', '102', '103', '104', '105'].every((id) => f.st.putBodies[`bsd/epl/${id}/lineups.json`].equals(Buffer.from(sheet(id)))), true);
  eq('happy: BSD got the token as "Token <t>", the PUT got a Bearer token, JSON, the account', [f.st.bsdAuth[0], f.st.puts[0].auth, f.st.puts[0].type, f.st.puts[0].acct], ['Token bsd-test-token', 'Bearer cf-test-token', 'application/json', 'acct1']);
  const l = r.latest();
  eq('happy: the report: asked 5, written 5, nothing refused, verified 5 of 5, nothing left', [l.asked, l.written, l.refused, l.verified.checked, l.verified.missing, l.verified.sizeDiffers, l.remainingToAsk, l.stoppedBecause, l.partial], [5, 5, {}, 5, [], [], 0, null, false]);
  is('happy: the coverage line says verified 5 of 5', /verified 5 of 5 written keys present at the size sent/.test(l.coverageLine));
  eq('happy: the marker is written, with the counts', [r.complete() && r.complete().counts.haveLineups, r.complete() && r.complete().counts.todo], [5, 0]);
  eq('happy: the ledger is empty', r.ledger().tries, {});
  const first = r.complete().at;
  const r2 = await runner(f, d);
  eq('happy: a second run asks nothing and still exits 0 (the schedule keeps running)', [r2.code, f.st.bsd.length, r2.latest().asked], [0, 5, 0]);
  eq('happy: the marker keeps the date it was first written', r2.complete().at, first);
});

// 2. a 429 stops the run at once, and is not a try (B-lens scenario 1)
await scenario('429', { matches: mk(101, 6), answer: (id) => (id === '103' ? { status: 429, body: '{}', headers: { 'retry-after': '30' } } : null) }, async (f, d) => {
  const r = await runner(f, d);
  eq('429: exit 1', r.code, 1);
  eq('429: BSD asked three times and no more', f.st.bsd, ['101', '102', '103']);
  eq('429: two written', f.st.puts.length, 2);
  is('429: the reason names the status, the match and the retry-after', /BSD answered 429 for epl\/103 \(retry-after 30\)/.test(r.latest().stoppedBecause));
  eq('429: no ledger entry (a stop is not a try)', r.ledger().tries, {});
  eq('429: no marker', r.complete(), null);
  eq('429: the rate-limit header BSD sent is in the report, under the 429 that carried it', r.latest().rateLimitHeaders, { '429': { 'retry-after': { count: 1, first: '30', last: '30' } } });
  eq('429: every BSD answer is counted by status', r.latest().statusCounts, { '200': 2, '429': 1 });
  eq('429: the files are final, not partial', r.latest().partial, false);
});
for (const code of [401, 402, 403]) {
  await scenario(`stop${code}`, { matches: mk(101, 3), answer: (id) => (id === '102' ? { status: code, body: '{}' } : null) }, async (f, d) => {
    const r = await runner(f, d);
    eq(`${code}: stops after the second ask`, [r.code, f.st.bsd], [1, ['101', '102']]);
  });
}

// 3. refusals are tries, not verdicts (B1, W2, W4, P2, P3)
await scenario('refusals-are-tries', { matches: mk(101, 10), answer: () => ({ status: 404, body: '{}' }) }, async (f, d) => {
  const r1 = await runner(f, d);
  eq('tries: run 1 asks all ten, writes none, exits 0 (ten refusals are under the streak limit)', [r1.code, f.st.bsd.length, f.st.puts.length], [0, 10, 0]);
  eq('tries: every match has one try, reason http_404', Object.values(r1.ledger().tries).map((e) => [e.tries, e.reason]).filter((x) => x[0] === 1 && x[1] === 'http_404').length, 10);
  eq('tries: not complete after one run (they are asked again)', [r1.complete(), r1.latest().remainingToAsk], [null, 10]);
  const r2 = await runner(f, d);
  eq('tries: run 2 asks the ten again', f.st.bsd.length, 20);
  eq('tries: not complete after two', r2.complete(), null);
  const r3 = await runner(f, d);
  eq('tries: run 3 asks the ten a third time', f.st.bsd.length, 30);
  eq('tries: after three the ten are given up', r3.latest().givenUp, { http_404: 10 });
  eq('tries: given up everywhere and kept nowhere is NOT complete (a broken route is not a drained backlog)', r3.complete(), null);
  const r4 = await runner(f, d);
  eq('tries: run 4 asks nothing', [f.st.bsd.length, r4.code], [30, 0]);
  eq('tries: the ledger kept the count and the first and last date', Object.values(r4.ledger().tries).every((e) => e.tries === 3 && e.first && e.last), true);
});
await scenario('recovers', { matches: mk(101, 4), answer: (id, nth) => (nth <= 4 ? { status: 404, body: '{}' } : null) }, async (f, d) => {
  const r1 = await runner(f, d);
  eq('recovers: run 1 refused all four (tries 1)', [f.st.puts.length, r1.ledger().tries['epl/101'].tries], [0, 1]);
  const r2 = await runner(f, d);
  eq('recovers: BSD answers on the next run, so the same matches ARE asked and kept', [f.st.puts.length, r2.latest().written], [4, 4]);
  eq('recovers: the ledger no longer holds a match that has its lineups.json', r2.ledger().tries, {});
  is('recovers: complete once nothing is left and something is kept', r2.complete() !== null);
});
await scenario('predicted-then-confirmed', { matches: mk(101, 3), answer: (id, nth) => (nth <= 3 ? { status: 200, body: JSON.stringify({ ...PREDICTED, event_id: Number(id) }) } : null) }, async (f, d) => {
  const r1 = await runner(f, d);
  eq('predicted: a predicted sheet is refused, with its reason, and not written', [f.st.puts.length, r1.latest().refused], [0, { 'not_confirmed:predicted': 3 }]);
  const r2 = await runner(f, d);
  eq('predicted: BSD confirms on the next run and all three are kept', [f.st.puts.length, r2.latest().written], [3, 3]);
});
await scenario('refusal-reasons', {
  matches: [{ id: '101', ageH: 90 }, { id: '102', ageH: 80 }, { id: '103', ageH: 70 }, { id: '104', ageH: 60 }, { id: '105', ageH: 50 }, { id: '106', ageH: 40 }, { id: '107', ageH: 30 }],
  answer: (id) => ({
    101: { status: 200, body: '<html>maintenance</html>' }, 102: { status: 200, body: sheet('9999') }, 103: { status: 200, body: sheet('103', (b) => { b.lineups.away.players.length = 10; }) },
    104: { status: 200, body: sheet('104', (b) => { b.lineups.home.players = []; }) }, 105: { status: 200, body: '{"detail":"nope"}' }, 106: { status: 408, body: '' }, 107: null,
  }[id]),
}, async (f, d) => {
  const r = await runner(f, d);
  eq('reasons: each bad answer is named and not written; the good one is', [r.latest().refused, f.st.puts.map((p) => p.key)], [{ not_json_object: 1, event_mismatch: 1, 'thin:away:10': 1, 'side_empty:home': 1, 'not_confirmed:status-absent': 1, http_408: 1 }, ['bsd/epl/107/lineups.json']]);
});

await scenario('starters', { matches: mk(101, 3), answer: (id) => ({
  101: { status: 200, body: sheet('101', (b) => { b.lineups.home.players.push({ id: 1, name: 'x' }); }) },
  102: { status: 200, body: sheet('102', (b) => { b.lineups.away.players.push({ id: 2, name: 'y' }); }) },
}[id]) }, async (f, d) => {
  const r = await runner(f, d);
  eq('starters: a sheet with 12 home starters and one with 12 away starters are both kept and both counted as not 11 + 11', [f.st.puts.length, r.latest().startersNot22], [3, 2]);
});

// 4. transient failures: isolated, a persistent few at the head, and an outage (B2, W1)
await scenario('head-of-line', { matches: mk(101, 20), answer: (id) => (Number(id) <= 105 ? { status: 500, body: 'err' } : null) }, async (f, d) => {
  const r1 = await runner(f, d);
  eq('head: run 1 exits 0', r1.code, 0);
  is('head: after five failures the NEWEST match is asked as the control', f.st.bsd[5] === '120' && /120/.test(r1.latest().controlAsked));
  eq('head: the other fourteen matches are asked and kept (the control makes fifteen)', f.st.puts.length, 15);
  eq('head: the five that failed have one try each, reason http_500', Object.entries(r1.ledger().tries).map(([k, e]) => `${k}:${e.tries}:${e.reason}`).sort(), ['epl/101:1:http_500', 'epl/102:1:http_500', 'epl/103:1:http_500', 'epl/104:1:http_500', 'epl/105:1:http_500']);
  eq('head: the control is not asked twice', f.st.bsd.filter((x) => x === '120').length, 1);
  const r2 = await runner(f, d);
  eq('head: run 2 exits 0 (the held match is the control, since nothing else is left)', [r2.code, r2.latest().controlAsked !== null], [0, true]);
  is('head: run 2 control is a held one', /\(held\)/.test(r2.latest().controlAsked));
  eq('head: run 2 tries are two', Object.values(r2.ledger().tries).map((e) => e.tries), [2, 2, 2, 2, 2]);
  const r3 = await runner(f, d);
  eq('head: run 3 gives them up, and the backlog is complete with them named', [r3.code, r3.latest().givenUp, r3.complete() && r3.complete().givenUp], [0, { http_500: 5 }, { http_500: 5 }]);
});
await scenario('outage', { matches: mk(101, 20), answer: () => ({ status: 503, body: 'down' }) }, async (f, d) => {
  const r = await runner(f, d);
  eq('outage: exit 1', r.code, 1);
  eq('outage: five failures, then ONE control (the newest), then stop', f.st.bsd, ['101', '102', '103', '104', '105', '120']);
  is('outage: the reason says BSD is down and that they count nothing', /BSD is down; they count nothing/.test(r.latest().stoppedBecause));
  eq('outage: nothing was counted against the matches', r.ledger().tries, {});
});
await scenario('isolated-transient', { matches: mk(101, 6), answer: (id) => (id === '103' ? { status: 502, body: '' } : null) }, async (f, d) => {
  const r = await runner(f, d);
  eq('isolated: one failure among good answers is one try on that match, exit 0, five written', [r.code, f.st.puts.length, Object.keys(r.ledger().tries), r.ledger().tries['epl/103'].tries], [0, 5, ['epl/103'], 1]);
  eq('isolated: no control needed', r.latest().controlAsked, null);
});
// the 2026-12-28 run (52383926860) saw one retry-after: 60 among 900 answers and the merged report could not say which answer carried it
await scenario('rate-attribution', {
  matches: mk(101, 6),
  answer: (id) => ({ 103: { status: 502, body: '', headers: { 'retry-after': '60' } }, 105: { status: 200, body: sheet('105'), headers: { 'X-RateLimit-Remaining': '5' } }, 106: { status: 200, body: sheet('106'), headers: { 'x-ratelimit-remaining': '4' } } })[id] || null,
}, async (f, d) => {
  const r = await runner(f, d);
  const l = r.latest();
  eq('rate: the retry-after is under the 502 that carried it and under no other status', l.rateLimitHeaders['502'], { 'retry-after': { count: 1, first: '60', last: '60' } });
  eq('rate: the 200s carry no retry-after, and their own header is under 200 with first and last', l.rateLimitHeaders['200'], { 'x-ratelimit-remaining': { count: 2, first: '5', last: '4' } });
  eq('rate: no other status appears', Object.keys(l.rateLimitHeaders).sort(), ['200', '502']);
  eq('rate: every answer is counted by status, the denominator', l.statusCounts, { '200': 5, '502': 1 });
  eq('rate: three of six answers carried a header', l.rateLimitAnswers, 3);
  is('rate: the coverage line states the denominator', /3 of 6 BSD answers carried a rate-limit-class header/.test(l.coverageLine));
  is('rate: the console says it too', /BSD answers by status \{"200":5,"502":1\}; rate-limit headers by status/.test(r.out));
});
await scenario('rate-none', { matches: mk(101, 4) }, async (f, d) => {
  const r = await runner(f, d);
  eq('rate-none: no header seen is an empty record, not an invented one', [r.latest().rateLimitHeaders, r.latest().rateLimitAnswers, r.latest().statusCounts], [{}, 0, { '200': 4 }]);
  is('rate-none: the coverage line says 0 of 4', /0 of 4 BSD answers carried a rate-limit-class header/.test(r.latest().coverageLine));
});
await scenario('timeout', { matches: mk(101, 2), answer: (id) => (id === '101' ? { hang: true } : null) }, async (f, d) => {
  const r = await runner(f, d, { BSD_TIMEOUT_MS: '300' });
  is('timeout: a hung answer is a transient failure named timeout (the test shortens the runner\'s 10 s wait to 0.3 s)', r.latest().transientReasons.timeout === 1);
  eq('timeout: the other match is kept', f.st.puts.length, 1);
  is('timeout: a call that got no answer is asked and is not an answer in the denominator (1 of 2 asks answered)', /of 1 BSD answers carried a rate-limit-class header/.test(r.latest().coverageLine) && r.latest().asked === 2);
});

await scenario('refusals-then-sheet-then-429', { matches: mk(101, 6), answer: (id) => ({ 101: { status: 404, body: '{}' }, 102: { status: 404, body: '{}' }, 104: { status: 429, body: '{}' } }[id] || null) }, async (f, d) => {
  const r = await runner(f, d);
  eq('proved: two refusals, one sheet, then a 429: exit 1, and the two refusals ARE tries (BSD answered with a sheet after them)', [r.code, Object.entries(r.ledger().tries).map(([k, e]) => `${k}:${e.tries}`).sort()], [1, ['epl/101:1', 'epl/102:1']]);
});
await scenario('refusals-then-429', { matches: mk(101, 6), answer: (id) => ({ 101: { status: 404, body: '{}' }, 102: { status: 404, body: '{}' }, 103: { status: 429, body: '{}' } }[id] || null) }, async (f, d) => {
  const r = await runner(f, d);
  eq('unproved: two refusals then a 429 with no sheet between: exit 1 and they count nothing (the 429 may be why)', [r.code, r.ledger().tries], [1, {}]);
});

// 5. the streak of refusals, and what it does not count (B1)
await scenario('breaker', { matches: mk(101, 60), answer: () => ({ status: 404, body: '{}' }) }, async (f, d) => {
  const r = await runner(f, d);
  eq('breaker: exit 1 after fifty refusals in a row', [r.code, f.st.bsd.length], [1, 50]);
  is('breaker: the reason says they count nothing', /50 refusals in a row without one accepted sheet.*count nothing/.test(r.latest().stoppedBecause));
  eq('breaker: no try was recorded', r.ledger().tries, {});
});
await scenario('breaker-not-reached', { matches: mk(101, 52), answer: (id) => (Number(id) <= 149 ? { status: 404, body: '{}' } : null) }, async (f, d) => {
  const r = await runner(f, d);
  eq('breaker: 49 refusals then accepted sheets: exit 0, three written (ids 150 to 152)', [r.code, f.st.puts.length], [0, 3]);
  eq('breaker: the 49 refusals became tries once BSD answered with a sheet', Object.keys(r.ledger().tries).length, 49);
});

// 6. bytes (B8)
await scenario('bytes', { matches: mk(101, 3), answer: (id) => ({
  101: { status: 200, body: Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(sheet('101', (b) => { b.lineups.home.team_name = 'Ørsted \u00e9'; }) + '\r\n', 'utf8')]) },
  102: { status: 200, body: Buffer.concat([Buffer.from(sheet('102').slice(0, -1), 'utf8'), Buffer.from([0xfc]), Buffer.from('}', 'utf8')]) },
  103: { status: 200, body: Buffer.from(sheet('103').replace('"G"', '"\\u0047"') + '\n', 'utf8') },
}[id]) }, async (f, d) => {
  const r = await runner(f, d);
  eq('bytes: a sheet with a BOM, non-ASCII text and CRLF is stored byte for byte', f.st.putBodies['bsd/epl/101/lineups.json'].equals(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(sheet('101', (b) => { b.lineups.home.team_name = 'Ørsted \u00e9'; }) + '\r\n', 'utf8')])), true);
  eq('bytes: a body that is not UTF-8 is refused, named not_utf8, not written', [f.st.putBodies['bsd/epl/102/lineups.json'], r.latest().refused.not_utf8], [undefined, 1]);
  eq('bytes: an escaped character stays escaped, and the trailing newline stays', f.st.putBodies['bsd/epl/103/lineups.json'].equals(Buffer.from(sheet('103').replace('"G"', '"\\u0047"') + '\n', 'utf8')), true);
  eq('bytes: the size checked is the byte length of what was sent (verified 2 of 2, none differs)', [r.latest().verified.checked, r.latest().verified.sizeDiffers, r.latest().bytesWritten === f.st.putBodies['bsd/epl/101/lineups.json'].length + f.st.putBodies['bsd/epl/103/lineups.json'].length], [2, [], true]);
});

// 7. a write that fails, a listing that disagrees, a listing that fails
await scenario('put-fails', { matches: mk(101, 5), put: (key, nth) => (nth === 2 ? 500 : 200) }, async (f, d) => {
  const r = await runner(f, d);
  eq('put: exit 1 on the second PUT, and no more asked', [r.code, f.st.bsd], [1, ['101', '102']]);
  is('put: the reason names the key and the status', /R2 PUT bsd\/epl\/102\/lineups\.json: HTTP 500/.test(r.latest().stoppedBecause));
  eq('put: the first one is verified (1 of 1) and there is no marker', [r.latest().verified.checked, r.latest().written, r.complete()], [1, 1, null]);
  eq('put: the failed write is not a try on the match', r.ledger().tries, {});
});
await scenario('verify-missing', { matches: mk(101, 4), listMutate: (call, keys) => (call >= 2 ? keys.filter((k) => k.key !== 'bsd/epl/102/lineups.json') : keys) }, async (f, d) => {
  const r = await runner(f, d);
  eq('verify: a written key missing from the second listing is named, exit 1, no marker', [r.code, r.latest().verified.missing, r.complete()], [1, ['bsd/epl/102/lineups.json'], null]);
});
await scenario('verify-size', { matches: mk(101, 3), sizeLie: true }, async (f, d) => {
  const r = await runner(f, d);
  eq('verify: a key at another size is named, exit 1, no marker', [r.code, r.latest().verified.sizeDiffers.length, r.complete()], [1, 3, null]);
});
await scenario('verify-list-fails', { matches: mk(101, 3), listFail: (call) => call >= 2 }, async (f, d) => {
  const r = await runner(f, d);
  eq('verify-list: exit 1, written 3, nothing claimed verified', [r.code, r.latest().written, r.latest().verified.unverified], [1, 3, true]);
  is('verify-list: the coverage line says NOT VERIFIED and does not say "verified 0 of 0"', /NOT VERIFIED/.test(r.latest().coverageLine) && !/verified 0 of 0/.test(r.latest().coverageLine));
  eq('verify-list: no marker', r.complete(), null);
});
await scenario('empty-listing', { matches: [], emptyListing: true }, async (f, d) => {
  const r = await runner(f, d);
  eq('empty listing: exit 0, nothing asked, and NO marker (nothing was listed)', [r.code, f.st.bsd.length, r.complete()], [0, 0, null]);
});
await scenario('first-listing-fails', { matches: mk(101, 2), listFail: () => true }, async (f, d) => {
  const r = await runner(f, d);
  is('first listing fails: nonzero exit and nothing asked or written', r.code !== 0 && f.st.bsd.length === 0 && f.st.puts.length === 0);
});

// 8. the caps, the settle hour, the paging, the plan
await scenario('cap', { matches: mk(101, 10) }, async (f, d) => {
  const r = await runner(f, d, { MAX_CALLS: '4' });
  eq('cap: MAX_CALLS 4 asks exactly four (the oldest four), exit 0, capReached, six left, no marker', [r.code, f.st.bsd, r.latest().capReached, r.latest().remainingToAsk, r.complete()], [0, ['101', '102', '103', '104'], true, 6, null]);
});
for (const bad1 of ['abc', '0', '2001', '1.5', '-3']) {
  await scenario(`cap-bad-${bad1}`, { matches: mk(101, 2) }, async (f, d) => {
    const r = await runner(f, d, { MAX_CALLS: bad1 });
    is(`cap: MAX_CALLS=${bad1} is refused before anything is asked`, r.code !== 0 && f.st.bsd.length === 0 && /MAX_CALLS must be a whole number/.test(r.err));
  });
}
await scenario('settle', { matches: [{ id: '101', ageH: 30 }, { id: '102', ageH: 0.5 }, { id: '103', ageH: 0.9 }, { id: '104', ageH: 2 }] }, async (f, d) => {
  const r = await runner(f, d);
  eq('settle: matches written under an hour ago are not asked; the marker is still written, counting them as too fresh', [f.st.bsd, r.complete() && r.complete().counts.tooFresh, r.code], [['101', '104'], 2, 0]);
});
await scenario('paging', { matches: mk(101, 30), pageSize: 7 }, async (f, d) => {
  const r = await runner(f, d);
  eq('paging: a listing over several pages is read whole (30 asked, 30 written)', [f.st.bsd.length, f.st.puts.length, r.latest().listing.pages], [30, 30, 5]);
});
await scenario('plan', { matches: mk(101, 5), held: [{ id: '101' }] }, async (f, d) => {
  const r = await runner(f, d, { DRY_RUN: 'true' });
  eq('plan: exit 0, BSD asked 0 times, nothing PUT, the held one counted', [r.code, f.st.bsd.length, f.st.puts.length, r.plan().counts.haveLineups, r.plan().counts.todo], [0, 0, 0, 1, 4]);
  eq('plan: it writes the plan file only: no latest, no ledger, no marker', [r.latest(), r.ledger(), r.complete(), r.plan().mode], [null, null, null, 'plan']);
});
for (const v of [undefined, '', 'yes', 'TRUE', '1']) {
  await scenario(`dryrun-${v}`, { matches: mk(101, 2) }, async (f, d) => {
    const env = { DRY_RUN: v === undefined ? undefined : v };
    if (v === undefined) { const r = await new Promise((resolve) => { const c = spawn(process.execPath, [RUNNER], { env: { PATH: process.env.PATH, HOME: process.env.HOME, RELAY_BASE: f.base, BSD_BASE: f.base, CF_BASE: f.base, OUTBOX_DIR: d, BSD_API_TOKEN: 'a', CLOUDFLARE_API_TOKEN: 'b', CLOUDFLARE_ACCOUNT_ID: 'c' } }); let e = ''; c.stderr.on('data', (x) => { e += x; }); c.on('close', (code) => resolve({ code, err: e })); }); is('DRY_RUN unset: refused before anything is asked', r.code !== 0 && f.st.bsd.length === 0 && /DRY_RUN must be/.test(r.err)); return; }
    const r = await runner(f, d, env);
    is(`DRY_RUN=${JSON.stringify(v)}: refused before anything is asked or written`, r.code !== 0 && f.st.bsd.length === 0 && f.st.puts.length === 0 && /DRY_RUN must be/.test(r.err));
  });
}

// 9. what must not be trusted from the environment, the ledger, a missing secret
await scenario('hosts', { matches: mk(101, 1) }, async (f, d) => {
  const r = await runner(f, d, { BSD_BASE: 'https://evil.example' });
  is('hosts: BSD_BASE may only point at 127.0.0.1', r.code !== 0 && /BSD_BASE may only point at http:\/\/127\.0\.0\.1/.test(r.err) && f.st.bsd.length === 0);
  const r2 = await runner(f, d, { CF_BASE: 'http://127.0.0.1:80@evil.example' });
  is('hosts: a value that only STARTS like a loopback address (user info, then another host) is refused too', r2.code !== 0 && /CF_BASE may only point at/.test(r2.err) && f.st.puts.length === 0);
});
await scenario('corrupt-ledger', { matches: mk(101, 3) }, async (f, d) => {
  const lp = path.join(d, 'bsd-lineups-backfill-ledger.json');
  fs.writeFileSync(lp, '{ this is not json');
  const r = await runner(f, d);
  eq('ledger: a ledger that does not parse stops the run, nothing is asked, and the file is left as it was', [r.code !== 0, f.st.bsd.length, fs.readFileSync(lp, 'utf8')], [true, 0, '{ this is not json']);
  is('ledger: the error says it is not replacing it', /not replacing it with an empty ledger/.test(r.err));
  fs.writeFileSync(lp, JSON.stringify({ tries: { 'epl/101': { reason: 'x' } } }));
  const r2 = await runner(f, d);
  is('ledger: an entry with no count is refused too', r2.code !== 0 && f.st.bsd.length === 0);
});
await scenario('secret-missing', { matches: mk(101, 2) }, async (f, d) => {
  const r = await runner(f, d, { BSD_API_TOKEN: '' });
  is('secret: no BSD token stops the run before it asks', r.code !== 0 && f.st.bsd.length === 0 && /BSD_API_TOKEN is not set/.test(r.err + (r.latest() ? r.latest().stoppedBecause : '')));
});

// 10. a run that is killed keeps what it learned (B7, W6)
await scenario('killed', { matches: mk(101, 30), answer: () => ({ status: 200, body: sheet('1'), delay: 120 }) }, async (f, d) => {
  const r = await runner(f, d, {}, (child) => { const t = setInterval(() => { if (f.st.bsd.length >= 3) { clearInterval(t); child.kill('SIGTERM'); } }, 20); });
  eq('killed: exit 1', r.code, 1);
  eq('killed: the report exists, is partial, and says why', [r.latest() && r.latest().partial, r.latest() && r.latest().stoppedBecause], [true, 'killed by SIGTERM']);
  eq('killed: the ledger exists, and there is no marker', [r.ledger() !== null, r.complete()], [true, null]);
});
await scenario('flush-sigkill', { matches: mk(101, 60), answer: () => ({ status: 200, body: sheet('1'), delay: 15 }) }, async (f, d) => {
  const r = await runner(f, d, {}, (child) => { const t = setInterval(() => { if (f.st.bsd.length >= 27) { clearInterval(t); child.kill('SIGKILL'); } }, 10); });
  eq('flush: a run killed with SIGKILL (no handler can run) still left the report from its 25th ask, partial, and the ledger', [r.signal, r.latest() && r.latest().partial, r.latest() && r.latest().asked >= 25, r.ledger() !== null], ['SIGKILL', true, true, true]);
});
await scenario('flush', { matches: mk(101, 30), answer: (id) => ({ status: 404, body: '{}' }) }, async (f, d) => {
  const r = await runner(f, d);
  eq('flush: a run of thirty refusals ends cleanly (exit 0) and the final report is not partial', [r.code, r.latest().partial], [0, false]);
});

console.log(bad === 0 ? `ok ${n} assertions in ${scenarios} scenarios (the runner: ${path.basename(RUNNER)})` : `${bad} of ${n} assertions FAILED in ${scenarios} scenarios`);
process.exit(bad === 0 ? 0 : 1);
