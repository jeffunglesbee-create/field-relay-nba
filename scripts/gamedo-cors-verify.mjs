#!/usr/bin/env node
// docs/CC-CMD-2026-12-08-gamedo-http-routes-carry-no-cors.md, Task 3: read the DEPLOYED relay from a runner (the cloud sandbox
// cannot reach *.workers.dev) and print, for each of the three GameDO HTTP routes, the status line and whether the answer carries
// Access-Control-Allow-Origin.
//
//   node scripts/gamedo-cors-verify.mjs <label>            label is `baseline` (before the fix deploys) or `after` (once it has)
//   node scripts/gamedo-cors-verify.mjs --self-test        runs the whole script against a stub relay, once answering with the header and once without
//
// The probe body is `{}`. GameDO answers each route 400 BEFORE it touches storage (`Missing period`, `Missing subscription`,
// `Missing endpoint`; read in src/game-do.js), so the read writes nothing and fans nothing out. The sport and game id are `probe` and `0`.
// The request carries an Origin header, as the page's does, so the answer is read the way a browser reads it.
//
// Exit codes (Rule 77: a run that did not read must not be green):
//   label `baseline`: 0 only if every route answered AND none carries the header (the defect is present and measured);
//   label `after`:    0 only if every route answered AND every one carries `access-control-allow-origin: *`.
//   Anything else (a route that did not answer, a status that is not 400, a wrong label) is 1.
// Coverage (Rule 91) is the last printed line: routes read of 3.

import http from 'node:http';

const ROUTES = ['/signal/crunch/probe/0', '/pin/game/probe/0', '/unpin/game/probe/0'];
const ORIGIN = 'https://jubilant-bassoon.jeffunglesbee.workers.dev';
const DEFAULT_BASE = 'https://field-relay-nba.jeffunglesbee.workers.dev';

async function readRoute(base, route) {
  const t0 = Date.now();
  let res;
  try {
    res = await fetch(base + route, { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json' }, body: '{}', redirect: 'manual', signal: AbortSignal.timeout(20000) });
  } catch (e) {
    return { route, answered: false, error: `${e.name}: ${e.message}`, ms: Date.now() - t0 };
  }
  const text = await res.text();
  const acao = res.headers.get('access-control-allow-origin');
  return {
    route, answered: true, status: res.status, ms: Date.now() - t0,
    acao: acao === null ? null : acao,
    cacheStatus: res.headers.get('cf-cache-status'), source: res.headers.get('x-field-source'),
    body: text.slice(0, 200),
  };
}

// Pure: the verdict over the rows and the label.
export function judge(label, rows) {
  const problems = [];
  if (label !== 'baseline' && label !== 'after') problems.push(`label must be baseline or after, got ${JSON.stringify(label)}`);
  for (const r of rows) {
    if (!r.answered) { problems.push(`${r.route}: no answer (${r.error})`); continue; }
    if (r.status !== 400) problems.push(`${r.route}: status ${r.status}, the GameDO answers a body of {} with 400 before it touches storage`);
    if (label === 'baseline' && r.acao !== null) problems.push(`${r.route}: baseline expected NO access-control-allow-origin, got ${JSON.stringify(r.acao)}`);
    if (label === 'after' && r.acao !== '*') problems.push(`${r.route}: after expected access-control-allow-origin: *, got ${JSON.stringify(r.acao)}`);
  }
  return problems;
}

async function run(base, label) {
  const rows = [];
  for (const route of ROUTES) rows.push(await readRoute(base, route));
  console.log(`gamedo-cors-verify ${label}  base=${base}  origin=${ORIGIN}  at=${new Date().toISOString()}`);
  for (const r of rows) {
    console.log(r.answered
      ? `${r.route}  status=${r.status}  access-control-allow-origin=${r.acao === null ? '(absent)' : r.acao}  x-field-source=${r.source === null ? '(absent)' : r.source}  ${r.ms}ms  body=${JSON.stringify(r.body)}`
      : `${r.route}  NO ANSWER  ${r.error}  ${r.ms}ms`);
  }
  const problems = judge(label, rows);
  const answered = rows.filter((r) => r.answered).length;
  const withAcao = rows.filter((r) => r.answered && r.acao === '*').length;
  for (const p of problems) console.log(`PROBLEM ${p}`);
  console.log(`coverage: ${answered} of ${ROUTES.length} routes answered; ${withAcao} of ${answered} carry access-control-allow-origin: *; label ${label}; ${problems.length ? 'RED' : 'GREEN'}`);
  return problems.length ? 1 : 0;
}

// --- self-test: the whole script against a stub relay -------------------------------------------------------------------------------------
async function withStub(opts, fn) {
  const srv = http.createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      const h = { 'Content-Type': 'text/plain' };
      if (opts.acao !== undefined) h['Access-Control-Allow-Origin'] = opts.acao;
      res.writeHead(opts.status, h); res.end('Missing period');
    });
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  try { return await fn(`http://127.0.0.1:${srv.address().port}`); } finally { srv.close(); }
}

async function selfTest() {
  const log = console.log; const out = [];
  const quiet = async (f) => { console.log = (...a) => out.push(a.join(' ')); try { return await f(); } finally { console.log = log; } };
  const cases = [
    ['baseline vs a relay with no header: green', { status: 400 }, 'baseline', 0],
    ['baseline vs a relay WITH the header: red (the defect is not there to measure)', { status: 400, acao: '*' }, 'baseline', 1],
    ['after vs a relay WITH the header: green', { status: 400, acao: '*' }, 'after', 0],
    ['after vs a relay with NO header: red', { status: 400 }, 'after', 1],
    ['after vs a relay that names another origin: red', { status: 400, acao: 'https://other.example' }, 'after', 1],
    ['a status other than 400 is red (the GameDO answers {} with 400, before storage)', { status: 200, acao: '*' }, 'after', 1],
    ['a wrong label is red', { status: 400, acao: '*' }, 'afterwards', 1],
  ];
  let bad = 0;
  for (const [what, opts, label, want] of cases) {
    const got = await withStub(opts, (base) => quiet(() => run(base, label)));
    const ok = got === want; if (!ok) bad++;
    log(`${ok ? 'PASS' : 'FAIL'}  ${what}  (exit ${got}, wanted ${want})`);
  }
  // A relay that does not answer at all is red for either label.
  const dead = await quiet(() => run('http://127.0.0.1:1', 'after'));
  log(`${dead === 1 ? 'PASS' : 'FAIL'}  an unreachable relay is red  (exit ${dead}, wanted 1)`); if (dead !== 1) bad++;
  log(`self-test: ${cases.length + 1} cases, ${bad} failed`);
  return bad ? 1 : 0;
}

const arg = process.argv[2];
if (arg === '--self-test') process.exit(await selfTest());
else if (arg === undefined) { console.error('usage: gamedo-cors-verify.mjs <baseline|after> | --self-test'); process.exit(2); }
else process.exit(await run(process.env.RELAY_BASE ? process.env.RELAY_BASE : DEFAULT_BASE, arg));
