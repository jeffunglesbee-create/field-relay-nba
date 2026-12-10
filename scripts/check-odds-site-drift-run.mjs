#!/usr/bin/env node
// The whole run of scripts/watch-odds-site-drift.mjs, not its pure functions: the real file, spawned, against a local stub of /budget/odds, in a temp
// directory so nothing in the repo changes (the watch reads and writes outbox/odds-site-drift-series.json and writes outbox/odds-site-drift-<ts>.log
// relative to its working directory). The sandbox cannot reach the relay, so this is how the wiring is run.
//
// WHAT IT PINS (the self-test cannot see any of it): the exit code and the words a run ends on, for the verify condition of
// docs/CC-CMD-2026-10-23-odds-guard-accounting-edges.md item 2 ("net it", the owner's go of 2026-12-10). A gap that grew by no more than the degrade-open
// credits the route witnessed in the same interval reads a NAMED `explained-by-degrade-open` and exits 0; a gap larger than the witness still reads
// `gap-grows-while-spending` and exits 1; a witness that is absent, unreadable or going backwards nets nothing (an unknown never loosens a verdict); a
// refund that shrinks the day total is netted the same way, and one the witness does not cover is still `clamp-witnessed`; and the sample the run stores
// is the next run's baseline. Case 1 is the real pair of 2026-12-07 (outbox/odds-site-drift-series.json, the 04:49Z and 17:40Z samples), figures verbatim.
//
// THE STUB SPEAKS THE FIELDS THE WATCH READS, and no others. Their names and shapes were read from both ends on 2026-12-10, not remembered: the consumer is
// `sampleFrom` in the watch (date, used, by_site, by_site_sum, unreadable_sites, degraded_open, source, ceiling_reached_at, reconcile, all under `daily`) and
// the producer is `peekDailyOdds` in src/budget-helpers.js (degraded_open is `{ events, credits, last }`, plus `reasons` and `by_hour` once an event is recorded, which the committed
// 2026-12-07 sample shows; the zero case is `{ events: 0, credits: 0, last: null }`, and `null` means the counter cannot be read). Fields the
// watch does not read are left out rather than guessed, and the stub carries only `events`, `credits` and `last`, the three the line and the netting read.
//
// Usage: node scripts/check-odds-site-drift-run.mjs [path-to-watch]   (the mutation harness runs it on the file it has mutated, in place)
import http from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WATCH = path.resolve(process.argv[2] || path.join(HERE, 'watch-odds-site-drift.mjs'));

const DAY = '2026-12-07';
const DG = (events, credits, last = null) => ({ events, credits, last });
// A stored sample, as the watch writes it. `degraded_open` is left out when `dg` is undefined: a sample from a build that predates the field.
const S = (at, used, sitesSum, dg) => ({
  at: `${DAY}T${at}:00.000Z`, date: DAY, used, by_site: { fetchSportOddsLive: sitesSum }, by_site_sum: sitesSum, unreadable_sites: null,
  ...(dg === undefined ? {} : { degraded_open: dg }), source: 'd1', ceiling_reached_at: null, reconcile: [],
});
const LAST = '2026-12-07T06:16:40.791Z';

// prev: the samples already on file for the day. cur: what the stub serves now. exit: the run's exit code. has / not: regexes over everything printed.
const CASES = [
  { name: 'the real 2026-12-07 pair: used 66 -> 78, sites 66 -> 84, witness 0 -> 6 credits: the gap grew by 6 and the route witnessed 6, so it is NAMED and exits 0',
    prev: [S('04:49', 66, 66, DG(0, 0))], cur: { used: 78, sites: 84, dg: DG(1, 6, LAST) }, exit: 0,
    has: [/^  verdict: explained-by-degrade-open  over 1 interval\(s\) of 2 same-day sample\(s\)$/m, /^OK: explained-by-degrade-open/m,
          /^  degrade-open   : 1 event\(s\), 6 credit\(s\) charged to nothing, last 2026-12-07T06:16:40\.791Z$/m,
          /degrade-open \+6 witnessed: covers 6 of the 6 gap growth/, /a drift of that size would hide here/,
          /^  this run's green: the counters DID part by 6 credit\(s\); the witnessed degrade-open credits cover all of it/m],
    not: [/^FAIL/m, /gap-grows-while-spending/, /clamp-witnessed/] },
  { name: 'a gap LARGER than the witness (+10 against 6) is still gap-grows-while-spending and exits 1, with the covered and uncovered parts named',
    prev: [S('04:49', 66, 66, DG(0, 0))], cur: { used: 78, sites: 88, dg: DG(1, 6, LAST) }, exit: 1,
    has: [/^  verdict: gap-grows-while-spending  over 1 interval\(s\)/m, /degrade-open \+6 witnessed: covers 6 of the 10 gap growth/,
          /Netted before judging: 6 credit\(s\) covered by witnessed degrade-open; 4 credit\(s\) of growth are unexplained/, /^FAIL:/m],
    not: [/^OK:/m, /explained-by-degrade-open/] },
  { name: 'the same +6 gap with NO witness (events 0, credits 0) is the old red: nothing is netted',
    prev: [S('04:49', 66, 66, DG(0, 0))], cur: { used: 78, sites: 84, dg: DG(0, 0) }, exit: 1,
    has: [/^  verdict: gap-grows-while-spending  over 1 interval\(s\)/m, /^  degrade-open   : none witnessed today$/m, /^FAIL:/m],
    not: [/^OK:/m, /explained-by-degrade-open/, /witnessed: covers/, /NETTED/, /Netted before judging/] },
  { name: 'an UNKNOWN witness at the earlier end (a sample from a build that predates the field) nets nothing: unknown is not zero and never forgives',
    prev: [S('04:49', 66, 66, undefined)], cur: { used: 78, sites: 84, dg: DG(1, 6, LAST) }, exit: 1,
    has: [/^  verdict: gap-grows-while-spending  over 1 interval\(s\)/m, /^FAIL:/m], not: [/^OK:/m, /explained-by-degrade-open/, /witnessed: covers/] },
  { name: 'a witness that went BACKWARDS (6 -> 3) is not a measurement: nothing is netted',
    prev: [S('04:49', 66, 66, DG(1, 6, LAST))], cur: { used: 78, sites: 84, dg: DG(1, 3, LAST) }, exit: 1,
    has: [/^  verdict: gap-grows-while-spending  over 1 interval\(s\)/m, /^FAIL:/m], not: [/^OK:/m, /explained-by-degrade-open/, /witnessed: covers/] },
  { name: 'the 2026-12-09 shape: 26 credits witnessed and the gap did NOT grow: nothing to net, the verdict is the quiet one, exit 0',
    prev: [S('02:57', 12, 12, DG(0, 0))], cur: { used: 18, sites: 18, dg: DG(5, 26, '2026-12-09T08:26:30.427Z') }, exit: 0,
    has: [/^  verdict: inconclusive  over 1 interval\(s\)/m, /degrade-open \+26 witnessed \(the gap did not grow, so nothing to cover\)/, /^OK: inconclusive/m],
    not: [/explained-by-degrade-open/, /^FAIL/m] },
  { name: 'a witness LARGER than the gap growth (+3 against 26) covers it all: named, exit 0, and only the 3 are called explained',
    prev: [S('02:57', 12, 12, DG(0, 0))], cur: { used: 18, sites: 21, dg: DG(5, 26, LAST) }, exit: 0,
    has: [/^  verdict: explained-by-degrade-open  over 1 interval\(s\)/m, /degrade-open \+26 witnessed: covers 3 of the 3 gap growth/, /^OK: explained-by-degrade-open/m],
    not: [/^FAIL/m] },
  { name: 'two intervals, one explained and one not: the unexplained one decides, the run fails and the table names both',
    prev: [S('04:49', 66, 66, DG(0, 0)), S('11:00', 70, 76, DG(1, 6, LAST))], cur: { used: 80, sites: 96, dg: DG(1, 6, LAST) }, exit: 1,
    has: [/^  verdict: gap-grows-while-spending  over 2 interval\(s\) of 3 same-day sample\(s\)$/m, /covers 6 of the 6 gap growth/, /^FAIL: 1 interval\(s\)/m],
    not: [/^OK:/m] },
  { name: 'a REFUND (used 100 -> 94) with the gap +6 and 6 witnessed is the degrade-open edge, not the clamp: named, exit 0',
    prev: [S('04:49', 100, 100, DG(0, 0))], cur: { used: 94, sites: 100, dg: DG(1, 6, LAST) }, exit: 0,
    has: [/^  verdict: explained-by-degrade-open  over 1 interval\(s\)/m, /^OK: explained-by-degrade-open/m], not: [/clamp-witnessed/, /^FAIL/m] },
  { name: 'the same refund with NO witness is still the clamp, caught in the act, exit 1',
    prev: [S('04:49', 100, 100, DG(0, 0))], cur: { used: 94, sites: 100, dg: DG(0, 0) }, exit: 1,
    has: [/^  verdict: clamp-witnessed  over 1 interval\(s\)/m, /^FAIL: 1 interval\(s\) show the daily total taking a refund/m], not: [/^OK:/m, /explained-by-degrade-open/] },
  { name: 'a refund the witness only PARTLY covers (gap +10, witness 6) is still the clamp, with 4 left unexplained',
    prev: [S('04:49', 100, 100, DG(0, 0))], cur: { used: 94, sites: 104, dg: DG(1, 6, LAST) }, exit: 1,
    has: [/^  verdict: clamp-witnessed  over 1 interval\(s\)/m, /covers 6 of the 10 gap growth/,
          /Netted before judging: 6 credit\(s\) covered by witnessed degrade-open; 4 credit\(s\) of growth are unexplained/, /^FAIL: 1 interval\(s\) show the daily total taking a refund/m],
    not: [/^OK:/m] },
  { name: 'a day with no growth anywhere stays inconclusive and green: the netting adds no new way to be red',
    prev: [S('04:49', 66, 66, DG(0, 0))], cur: { used: 78, sites: 78, dg: DG(0, 0) }, exit: 0,
    has: [/^  verdict: inconclusive  over 1 interval\(s\)/m, /^OK: inconclusive/m], not: [/explained-by-degrade-open/, /^FAIL/m, /NETTED/, /this run's green/] },
];

// ── one run of the real watch against a stub ────────────────────────────────────────────────────────────────────────────────────────────────────
function body(cur) {
  return {
    daily: { date: DAY, used: cur.used, source: 'd1', ceiling_reached_at: null, by_site: { fetchSportOddsLive: cur.sites }, by_site_sum: cur.sites,
             unreadable_sites: null, degraded_open: cur.dg, reconcile: [] },
  };
}

async function runCase(c) {
  const dir = mkdtempSync(path.join(tmpdir(), 'site-drift-run-'));
  mkdirSync(path.join(dir, 'outbox'));
  writeFileSync(path.join(dir, 'outbox', 'odds-site-drift-series.json'), JSON.stringify(c.prev, null, 2) + '\n');
  const server = http.createServer((req, res) => {
    if (req.method === 'GET' && req.url.split('?')[0] === '/budget/odds') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body(c.cur)));
    } else { res.writeHead(404); res.end('{}'); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const out = await new Promise((resolve) => {
    const child = spawn(process.execPath, [WATCH], { cwd: dir, env: { ...process.env, RELAY_BASE: `http://127.0.0.1:${port}` } });
    let text = '';
    child.stdout.on('data', (d) => { text += d; });
    child.stderr.on('data', (d) => { text += d; });
    const timer = setTimeout(() => child.kill('SIGKILL'), 20000);
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, text }); });
  });
  await new Promise((r) => server.close(r));
  let series = null, logs = [];
  try { series = JSON.parse(readFileSync(path.join(dir, 'outbox', 'odds-site-drift-series.json'), 'utf8')); } catch (_) { /* reported below */ }
  try { logs = readdirSync(path.join(dir, 'outbox')).filter((f) => /^odds-site-drift-\d{4}-\d{2}-\d{2}T\d{4}\.log$/.test(f)); } catch (_) { /* reported below */ }
  rmSync(dir, { recursive: true, force: true });
  return { ...out, series, logs };
}

let bad = 0;
const fail = (name, why) => { bad++; console.log(`  FAIL  ${name}\n          ${why}`); };
for (const c of CASES) {
  const r = await runCase(c);
  const problems = [];
  if (r.code !== c.exit) problems.push(`exit ${r.code}, wanted ${c.exit}`);
  for (const re of c.has || []) if (!re.test(r.text)) problems.push(`missing ${re}`);
  for (const re of c.not || []) if (re.test(r.text)) problems.push(`must not print ${re}`);
  // The run stores its reading whether or not it was red: the series is the next run's baseline.
  if (!r.series || r.series.length !== c.prev.length + 1) problems.push(`the series holds ${r.series ? r.series.length : 'nothing'}, wanted ${c.prev.length + 1}`);
  else {
    const stored = r.series[r.series.length - 1];
    if (stored.used !== c.cur.used || stored.by_site_sum !== c.cur.sites) problems.push('the stored reading is not what the route served');
    if (JSON.stringify(stored.degraded_open) !== JSON.stringify(c.cur.dg)) problems.push(`the stored degraded_open is ${JSON.stringify(stored.degraded_open)}, not what the route served`);
  }
  if (r.logs.length !== 1) problems.push(`${r.logs.length} log file(s) written, wanted 1`);
  if (problems.length) fail(c.name, problems.join('; ') + `\n          --- what it printed ---\n${r.text.split('\n').map((l) => '          | ' + l).join('\n')}`);
  else console.log(`  PASS  ${c.name}`);
}

console.log(`\nran ${CASES.length} case(s) of the whole watch against a stub relay that speaks the fields the watch reads (the sandbox cannot reach the real one): ${bad ? bad + ' FAILED' : 'all passed'}`);
console.log(`COVERAGE: the exit code, the printed verdict and witness lines, and the stored sample, for the cases above. NOT run here: the real /budget/odds, the committed series,`);
console.log(`the workflow, or a real degrade-open event (the first live one is the 2026-12-07 pair of case 1, pinned by its figures).`);
process.exit(bad ? 1 : 0);
