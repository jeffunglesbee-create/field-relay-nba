#!/usr/bin/env node
/**
 * The relay's cache-key marker is a RESERVED query parameter (docs/CC-CMD-2026-12-04-relayfetch-cache-key.md, Task 4). relayFetch refuses a vendor URL that already carries it, before it reads, fetches
 * or stores anything. This asks the DEPLOYED relay, and is the live half of scripts/check-relay-cache-key.mjs (which runs the helper over a model of the platform and cannot see a deployed one).
 *
 *   node scripts/check-relay-reserved-param-live.mjs [--base URL] [--attempts N] [--wait-s S] [--json-out PATH]
 *   node scripts/check-relay-reserved-param-live.mjs --self-test
 *
 * WHAT IT ASKS. GET /fd/matches?competitions=PL&dateFrom=..&dateTo=.. with the marker in each of the four spellings a client could send: last, first, its name percent-encoded, and the name alone.
 * WHAT IT REQUIRES of each answer: status 400, X-RELAY-Error fd-reserved-param, Access-Control-Allow-Origin *. A 400 without the relay's own header could be anyone's 400 (the vendor's, a proxy's), so the
 * header is part of the claim, and CORS is part of it because a refusal the browser cannot read is not one the page can act on.
 * WHAT A PASS DOES NOT SHOW (Rule 91). Not that the platform's cache is free of a forged entry, and not that any route other than /fd refuses: one route, four spellings, each asked once per attempt.
 * COST (Rule 78). None upstream: the refusal returns before any fetch, so football-data.org is not asked and no cache entry is read or written by these requests.
 * ATTEMPTS. The deploy step has just landed a new version, and the first request can reach a colo still serving the old one: scripts' STRUCTURAL 1 retries its health check for the same reason. The attempts
 * are all printed, the run stops at the first attempt in which all four are refused, and the verdict is the LAST attempt's: a retry cannot turn a fail into a pass, it only waits for the version.
 * EXIT. 0 all four refused; 1 every request was answered and at least one was not refused; 2 at least one request got no answer (that is not a look, Rule 91, so it is not read as one).
 *
 * --self-test runs the real run() against local stubs that fail one clause each (status, header, CORS, one spelling, no answer, a version that arrives late), and requires the exit code declared for each
 * before it ran. scripts/mutate-relay-reserved-param-live.mjs breaks this file ten ways and requires the self-test to go red on exactly the declared cases.
 */
import http from 'node:http';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

export const DEFAULT_BASE = 'https://field-relay-nba.jeffunglesbee.workers.dev';
export const MARK = '__field_relay_key';
const DAY = '2026-12-04';
const TIMEOUT_MS = 20000;
const UA = 'FIELD-relay-reserved-param-live/1 (deploy gate; four GETs that must be refused)';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function spellings(base) {
  const q = `competitions=PL&dateFrom=${DAY}&dateTo=${DAY}`;
  return [
    ['last',    `${base}/fd/matches?${q}&${MARK}=1`],
    ['first',   `${base}/fd/matches?${MARK}=1&${q}`],
    ['encoded', `${base}/fd/matches?${q}&%5F%5Ffield_relay_key=0`],
    ['bare',    `${base}/fd/matches?${q}&${MARK}`],
  ];
}

export function looked(row) {
  return typeof row.status === 'number';
}
export function refused(row) {
  return row.status === 400 && row.relayError === 'fd-reserved-param' && row.acao === '*';
}

async function ask(label, url) {
  const t0 = Date.now();
  try {
    const r = await fetch(url, { redirect: 'manual', headers: { 'user-agent': UA, accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    const body = await r.text();
    return { label, url, status: r.status, relayError: r.headers.get('x-relay-error'), acao: r.headers.get('access-control-allow-origin'), cfRay: r.headers.get('cf-ray'), bytes: body.length, ms: Date.now() - t0 };
  } catch (err) {
    return { label, url, error: String((err && err.message) || err), ms: Date.now() - t0 };
  }
}

export async function run({ base, attempts = 1, waitS = 0, out = console.log }) {
  let last = null;
  for (let a = 1; a <= attempts; a++) {
    const rows = [];
    for (const [label, url] of spellings(base)) rows.push(await ask(label, url));
    const n = rows.filter(looked).length;
    const ok = rows.filter(refused).length;
    out(`attempt ${a} of ${attempts}: ${rows.map((r) => `${r.label}=${looked(r) ? `${r.status}/${r.relayError || '-'}/acao=${r.acao || '-'}` : `NO ANSWER (${r.error})`}`).join('  ')}`);
    last = { rows, n, ok, attempt: a };
    if (n === rows.length && ok === rows.length) break;
    if (a < attempts && waitS > 0) await sleep(waitS * 1000);
  }
  const total = last.rows.length;
  const line = `coverage: checked ${last.n} of ${total} requests, ${last.ok} of ${total} refused (attempt ${last.attempt} of ${attempts})`;
  out(line);
  const exit = last.n !== total ? 2 : last.ok === total ? 0 : 1;
  return { exit, rows: last.rows, attempt: last.attempt, line };
}

// ---- self-test: local stubs, one clause failed each ------------------------------------------------------------------------------------------------------------------------------------------------------------
const SHAPES = {
  last: (u) => u.endsWith(`&${MARK}=1`),
  first: (u) => u.includes(`?${MARK}=1&`),
  encoded: (u) => u.includes('%5F%5Ffield_relay_key'),
  bare: (u) => u.endsWith(`&${MARK}`),
};
function stubFor(mode, counter) {
  const refuse = (res, over = {}) => {
    const h = { 'x-relay-error': 'fd-reserved-param', 'access-control-allow-origin': '*', ...over.headers };
    for (const k of Object.keys(h)) if (h[k] === null) delete h[k];
    res.writeHead(over.status || 400, h);
    res.end('refused');
  };
  const pass = (res) => { res.writeHead(200, { 'x-field-proxy': 'relay-fd', 'access-control-allow-origin': '*' }); res.end('{}'); };
  return http.createServer((req, res) => {
    const u = req.url;
    const marked = new URL(u, 'http://stub').searchParams.has(MARK);
    counter.n++;
    if (mode === 'none') return pass(res);
    // A version that arrives late: every request of the FIRST attempt (one per spelling asked) reaches the old version and is answered as before; the later ones reach the new one.
    if (mode === 'flaky') return counter.n <= spellings('http://stub').length ? pass(res) : (marked ? refuse(res) : pass(res));
    if (!marked) return pass(res);
    if (mode === 'good') return refuse(res);
    if (mode === 'wrong-status') return refuse(res, { status: 403 });
    if (mode === 'wrong-header') return refuse(res, { headers: { 'x-relay-error': 'fd-400' } });
    if (mode === 'no-cors') return refuse(res, { headers: { 'access-control-allow-origin': null } });
    if (mode === 'partial') return SHAPES.last(u) ? refuse(res) : pass(res);
    if (mode === 'silent') return SHAPES.encoded(u) ? req.socket.destroy() : refuse(res);
    if (mode.startsWith('skip-')) return SHAPES[mode.slice(5)](u) ? pass(res) : refuse(res);
    throw new Error(`unknown stub mode ${mode}`);
  });
}

async function selfTest() {
  // Declared before the first run, from what each stub does to the clauses above.
  const CASES = [
    ['good',                    'good',         1, 0, 1],
    ['none',                    'none',         1, 1, 1],
    ['wrong-status',            'wrong-status', 1, 1, 1],
    ['wrong-header',            'wrong-header', 1, 1, 1],
    ['no-cors',                 'no-cors',      1, 1, 1],
    ['partial',                 'partial',      1, 1, 1],
    ['silent',                  'silent',       1, 2, 1],
    ['skip-last',               'skip-last',    1, 1, 1],
    ['skip-first',              'skip-first',   1, 1, 1],
    ['skip-encoded',            'skip-encoded', 1, 1, 1],
    ['skip-bare',               'skip-bare',    1, 1, 1],
    ['flaky-2',                 'flaky',        2, 0, 2],
    ['none-2',                  'none',         2, 1, 2],
    ['good-stops-at-first-pass', 'good',        3, 0, 1],
  ];
  let mismatches = 0;
  for (const [id, mode, attempts, wantExit, wantAttempt] of CASES) {
    const counter = { n: 0 };
    const server = stubFor(mode, counter);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    const lines = [];
    const r = await run({ base, attempts, waitS: 0, out: (l) => lines.push(l) });
    server.close();
    const ok = r.exit === wantExit && r.attempt === wantAttempt;
    if (!ok) mismatches++;
    console.log(`${ok ? 'MATCH   ' : 'MISMATCH'} ${id}: declared exit ${wantExit} on attempt ${wantAttempt}, got exit ${r.exit} on attempt ${r.attempt}`);
  }
  console.log(`self-test: ${CASES.length - mismatches} of ${CASES.length} cases matched their declared exit code`);
  return mismatches ? 1 : 0;
}

// ---- CLI ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const val = (name, dflt) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : dflt; };
  if (args.includes('--self-test')) {
    process.exit(await selfTest());
  }
  const base = val('--base', process.env.RELAY || DEFAULT_BASE);
  const r = await run({ base, attempts: Number(val('--attempts', '1')), waitS: Number(val('--wait-s', '0')) });
  const jsonOut = val('--json-out', null);
  if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify({ probe: 'relay-reserved-param-live', base, attempt: r.attempt, coverage: r.line, exit: r.exit, rows: r.rows }, null, 2) + '\n');
  process.exit(r.exit);
}
