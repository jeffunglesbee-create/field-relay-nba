#!/usr/bin/env node
// event.json and player-stats.json for every stored match that has not both, written from a GitHub Actions runner into the relay's R2 bucket.
// Player plan step 3 (field-laboratory docs/GIO-PLAYER-INTELLIGENCE-PLAN-2026-12-31.md): "The fill stops on a refusal (401, 402, 403, 429) and keeps a log of
// what was asked, as the lineup fill does."
//
// The rules and the flow for one match are the Worker's own and are not repeated here: src/player-rows.js (which matches, what is accepted) and
// capturePlayerFiles in src/bsd-player-lane.js (event first, then the player rows, both stored as the bytes BSD sent), checked by scripts/check-player-rows.mjs.
// THIS file is the runner's way of doing the four things that function is handed: reading the store (the relay's listing), asking (150 ms apart), writing
// (Cloudflare's REST API) and keeping the tries (a ledger file in outbox/). It is driven against stand-in servers on this machine, and its lines are broken on
// purpose, by scripts/check-backfill-bsd-player-files.mjs.
//
//   PLAN ONLY   DRY_RUN=true  node scripts/backfill-bsd-player-files.mjs     reads the relay's two listings, says what a run would ask, asks BSD nothing, writes nothing to R2
//   A RUN       DRY_RUN=false BSD_API_TOKEN=... CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... MAX_CALLS=100 node scripts/backfill-bsd-player-files.mjs
//   DRY_RUN must be exactly 'true' or 'false': anything else, including unset, is an error.
//
// A RUN, step by step:
//   1. list every key under bsd/ and under bsd-players/ through the relay (GET /bsd/r2/list, every page). A match is a folder with incidents.json in one of the
//      eleven competitions; the ones to ask have not both player files, were last written an hour or more ago and are not given up. The listing carries no
//      full-time mark, so this runner does not wait for one: BSD's own event answer must say `finished`, or nothing is stored;
//   2. oldest first, 150 ms apart, two requests a match: GET /api/v2/events/<id>/ then GET /api/v2/events/<id>/player-stats/. A 401, 402, 403 or 429 ENDS the
//      run. A match is never started with fewer than two of MAX_CALLS left;
//   3. two accepted answers are PUT to R2 as bsd-players/<prefix>/<id>/event.json and player-stats.json, THE BYTES BSD SENT. Anything else writes nothing and is
//      one TRY on that match, kept in the ledger; a match is given up at 3 tries and waits six hours between them;
//   4. three asks in a row with no answer (a 5xx, a timeout) end the run, and REFUSED_STREAK refused matches in a row with none accepted between them end it too
//      (the route, the token or the format may have moved): neither run of failures is counted as a try;
//   5. list bsd-players/ again and require every key written to be there at the size sent: "verified N of N";
//   6. write outbox/bsd-player-files-backfill-latest.json (the numbers; no player's numbers) and -ledger.json (the tries). A killed run and every 25th request
//      write the numbers with partial:true.
//
// The Worker's hourly pass keeps its own tries (R2, ledgers/bsd-player-files.json) and is the only writer of the player tables: this runner stores files, the
// Worker turns them into rows once the finishing pass has marked the match. The objects carry no custom metadata (the REST PUT documents none).
//
// Exit 0: a clean run, or a plan. Exit 1: the run stopped for a reason (printed), a write did not verify, or an error.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { capturePlayerFiles } from '../src/bsd-player-lane.js';
import { matchesFrom, filesTodo, isFiled, COMPETITIONS, TRANSIENT_STREAK } from '../src/player-rows.js';
import { verifyWritten, tallyStatus, median, givenUpByReason, MAX_TRIES, REFUSED_STREAK } from './bsd-lineups-backfill-lib.mjs';

// The three hosts can be pointed at a test server on this machine and nowhere else; so can the outbox directory and the spacing. In the workflow none of these is set.
const testBase = (name, real) => {
  const v = process.env[name];
  if (v === undefined || v === '') return real;
  if (!/^http:\/\/127\.0\.0\.1:[0-9]+$/.test(v)) throw new Error(`${name} may only point at http://127.0.0.1:<port> (a test server), got "${v}"`);
  return v;
};
const RELAY = testBase('RELAY_BASE', 'https://field-relay-nba.jeffunglesbee.workers.dev');
const BSD = testBase('BSD_BASE', 'https://sports.bzzoiro.com');
const CF = testBase('CF_BASE', 'https://api.cloudflare.com');
const TEST = Boolean(process.env.RELAY_BASE || process.env.BSD_BASE || process.env.CF_BASE);
const BUCKET = 'field-relay-data';                  // wrangler.toml [[r2_buckets]] FIELD_DATA
const SPACING_MS = TEST && process.env.SPACING_MS !== undefined ? Number(process.env.SPACING_MS) : 150;   // under 7 a second against BSD's documented 10 a second per IP
const BSD_TIMEOUT_MS = TEST && process.env.BSD_TIMEOUT_MS ? Number(process.env.BSD_TIMEOUT_MS) : 10_000;
const RELAY_TIMEOUT_MS = 30_000;
const PUT_TIMEOUT_MS = 30_000;
const FLUSH_EVERY = 25;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUTBOX = TEST && process.env.OUTBOX_DIR ? path.resolve(process.env.OUTBOX_DIR) : path.join(root, 'outbox');
const out = (name) => path.join(OUTBOX, name);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (process.env.DRY_RUN !== 'true' && process.env.DRY_RUN !== 'false') throw new Error(`DRY_RUN must be 'true' (plan only) or 'false' (ask BSD and write), it is ${JSON.stringify(process.env.DRY_RUN)}`);
const dryRun = process.env.DRY_RUN === 'true';

const maxCalls = (() => {
  const v = process.env.MAX_CALLS === undefined || process.env.MAX_CALLS === '' ? 100 : Number(process.env.MAX_CALLS);
  if (!Number.isInteger(v) || v < 2 || v > 2000) throw new Error(`MAX_CALLS must be a whole number from 2 to 2000 (a match is two requests), got "${process.env.MAX_CALLS}"`);
  return v;
})();

async function listAll(prefix) {
  const keys = [];
  let cursor = null, pages = 0;
  do {
    const r = await fetch(`${RELAY}/bsd/r2/list?prefix=${encodeURIComponent(prefix)}&limit=1000${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`, { signal: AbortSignal.timeout(RELAY_TIMEOUT_MS) });
    if (!r.ok) throw new Error(`relay list ${prefix}: HTTP ${r.status}`);
    const d = await r.json();
    if (!Array.isArray(d.keys) || d.prefix !== prefix) throw new Error(`relay list ${prefix}: no keys array for that prefix`);
    keys.push(...d.keys);
    cursor = d.truncated ? d.cursor : null;
    if (++pages > 60) throw new Error(`relay list ${prefix}: more than 60 pages`);
  } while (cursor);
  return { keys, pages };
}

// A missing ledger is an empty one (the first run). A ledger that exists and does not read is an error: replacing it with an empty one would ask everything again.
const ledgerPath = out('bsd-player-files-backfill-ledger.json');
const ledger = (() => {
  if (!fs.existsSync(ledgerPath)) return {};
  let d;
  try { d = JSON.parse(fs.readFileSync(ledgerPath, 'utf8')); } catch (e) { throw new Error(`${ledgerPath} exists and is not JSON (${e.message}); not replacing it with an empty ledger`); }
  const t = d && d.tries;
  if (!t || typeof t !== 'object' || Array.isArray(t)) throw new Error(`${ledgerPath} has no "tries" object; not replacing it with an empty ledger`);
  for (const [k, e] of Object.entries(t)) if (!e || !Number.isInteger(e.tries) || typeof e.reason !== 'string') throw new Error(`${ledgerPath}: entry ${k} is not {reason, tries}`);
  return t;
})();
let ledgerOut = ledger;

const started = new Date();
const now = started.getTime();
const store = await listAll('bsd/');
const filesBefore = await listAll('bsd-players/');
const read = matchesFrom(store.keys, filesBefore.keys);
const plan = filesTodo(read.matches, { now, ledger, needFinal: false });
const byCompetition = Object.fromEntries(Object.keys(COMPETITIONS).map((slug) => [slug, { stored: 0, filed: 0, toAsk: 0 }]));
for (const m of read.matches.values()) { byCompetition[m.prefix].stored++; if (isFiled(m)) byCompetition[m.prefix].filed++; }
for (const m of plan.todo) byCompetition[m.prefix].toAsk++;
const most = Math.min(plan.todo.length, Math.floor(maxCalls / 2));
console.log(`LISTING  ${store.keys.length} keys under bsd/ in ${store.pages} page(s), ${filesBefore.keys.length} under bsd-players/ in ${filesBefore.pages}; ${plan.counts.matches} matches in ${Object.keys(COMPETITIONS).length} competitions (${read.outside} in others, left alone): both files ${plan.counts.filed}, given up ${plan.counts.givenUp}, too fresh ${plan.counts.tooFresh}, to ask ${plan.counts.todo}`);
console.log(`THIS RUN ${dryRun ? 'plan only: BSD is not asked and R2 is not written' : `makes at most ${maxCalls} requests`}; at most ${most} of ${plan.todo.length} matches, two requests each`);

const report = {
  at: started.toISOString(), mode: dryRun ? 'plan' : 'run', partial: false, maxCalls,
  listing: { storeKeys: store.keys.length, storePages: store.pages, playerKeys: filesBefore.keys.length, playerPages: filesBefore.pages },
  counts: plan.counts, outside: read.outside, orphans: read.orphans, byCompetition,
  asked: 0, calls: 0, written: 0, filesWritten: 0, bytesWritten: 0, refused: 0, uncounted: 0, refusedByReason: {}, refusals: [], transient: 0, transientReasons: {}, waiting: 0,
  stoppedBecause: null, ended: null, capReached: false, bsdLatencyMs: { median: null, max: null }, putLatencyMs: { median: null, max: null }, statusCounts: {},
  verified: { checked: 0, missing: [], sizeDiffers: [], unverified: false }, remainingToAsk: plan.counts.todo, givenUp: givenUpByReason(ledger), coverageLine: '',
};
const latestPath = out(dryRun ? 'bsd-player-files-backfill-plan.json' : 'bsd-player-files-backfill-latest.json');
fs.mkdirSync(OUTBOX, { recursive: true });
const writeFiles = (partial) => {
  report.partial = partial;
  fs.writeFileSync(latestPath, JSON.stringify(report, null, 2) + '\n');
  if (!dryRun && !partial) {
    fs.writeFileSync(ledgerPath, JSON.stringify({
      about: 'tries per match: this runner asked BSD for the event and the player rows and did not get two answers it accepts; a match is given up at maxTries. The hourly pass in the Worker keeps its own tries.',
      maxTries: MAX_TRIES, tries: ledgerOut,
    }, null, 2) + '\n');
  }
};

const bsdMs = [], putMs = [], written = [];
let requests = 0;
const io = {
  /** One request to BSD, 150 ms after the one before it. The body is kept as bytes. A request that throws is the core's "no answer". */
  fetch: async (id, what) => {
    if (requests > 0) await sleep(SPACING_MS);
    report.calls = ++requests;
    if (requests % FLUSH_EVERY === 0) writeFiles(true);
    const t0 = performance.now();
    let r, buf;
    try {
      r = await fetch(`${BSD}/api/v2/events/${id}/${what === 'event' ? '' : `${what}/`}`, {
        headers: { Authorization: `Token ${process.env.BSD_API_TOKEN}`, 'User-Agent': 'FIELD/1.0', Accept: 'application/json' },
        signal: AbortSignal.timeout(BSD_TIMEOUT_MS),
      });
      buf = Buffer.from(await r.arrayBuffer());
    } catch (e) {
      const reason = e.name === 'TimeoutError' ? 'timeout' : 'network';
      report.transientReasons[reason] = (report.transientReasons[reason] || 0) + 1;
      throw e;
    }
    bsdMs.push(performance.now() - t0);
    report.statusCounts = tallyStatus(report.statusCounts, r.status);
    if (r.status >= 500) report.transientReasons[`http_${r.status}`] = (report.transientReasons[`http_${r.status}`] || 0) + 1;
    return { status: r.status, buf };
  },
  /** One object into the bucket, the bytes handed over. A write that fails ends the run: the match is taken up whole by the next one. */
  put: async (key, buf) => {
    const p0 = performance.now();
    let res, text;
    try {
      res = await fetch(`${CF}/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/r2/buckets/${BUCKET}/objects/${key}`, {
        method: 'PUT', headers: { Authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}`, 'Content-Type': 'application/json' }, body: buf, signal: AbortSignal.timeout(PUT_TIMEOUT_MS),
      });
      text = await res.text();
    } catch (e) { throw new Error(`R2 PUT ${key}: ${e.name === 'TimeoutError' ? 'timeout' : e.message}`); }
    putMs.push(performance.now() - p0);
    if (!res.ok) throw new Error(`R2 PUT ${key}: HTTP ${res.status}: ${text.slice(0, 300)}`);
    written.push({ key, bytes: buf.length });
    report.filesWritten++; report.bytesWritten += buf.length;
  },
  readLedger: async () => ledger,
  writeLedger: async (next) => { ledgerOut = next; },
};

const WHY = {
  'transient-streak': `${TRANSIENT_STREAK} requests in a row got no answer (a 5xx, a timeout, a network error): BSD is not answering; none of them is counted as a try`,
  'refused-streak': `${REFUSED_STREAK} matches in a row were refused with none accepted between them (the route, the token or the format may have moved); none of them is counted as a try`,
};

async function run() {
  for (const k of ['BSD_API_TOKEN', 'CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID']) if (!process.env[k]) throw new Error(`${k} is not set`);
  const stopHandler = (sig) => () => {
    report.stoppedBecause = report.stoppedBecause || `killed by ${sig}`;
    try { writeFiles(true); } catch { /* the exit code says it */ }
    process.exit(1);
  };
  process.on('SIGTERM', stopHandler('SIGTERM')); process.on('SIGINT', stopHandler('SIGINT'));

  const done = await capturePlayerFiles({ matches: read.matches, io, now, perRun: Infinity, maxCalls, needFinal: false, refusedStreak: REFUSED_STREAK });
  Object.assign(report, { asked: done.asked, calls: done.calls, written: done.written, refused: done.refused, uncounted: done.uncounted, transient: done.transient, waiting: done.waiting, ended: done.ended, refusals: done.refusals });
  for (const r of done.refusals) report.refusedByReason[r.reason] = (report.refusedByReason[r.reason] || 0) + 1;
  if (done.error) report.stoppedBecause = `error: ${done.error}`;
  else if (done.ended === 'provider-stop') report.stoppedBecause = `BSD answered ${done.stopped}: the run ended there and asked nothing more`;
  else if (done.ended && WHY[done.ended]) report.stoppedBecause = WHY[done.ended];
  report.capReached = done.ended === 'call-cap';
  report.bsdLatencyMs = { median: Math.round(median(bsdMs) ?? 0) || null, max: bsdMs.length ? Math.round(Math.max(...bsdMs)) : null };
  report.putLatencyMs = { median: Math.round(median(putMs) ?? 0) || null, max: putMs.length ? Math.round(Math.max(...putMs)) : null };
  report.givenUp = givenUpByReason(ledgerOut);

  // verification: a second listing, every key written must be there at the size sent
  let after;
  try { after = await listAll('bsd-players/'); } catch (e) {
    report.verified = { checked: written.length, missing: [], sizeDiffers: [], unverified: true };
    report.stoppedBecause = report.stoppedBecause || `verification listing failed: ${e.message}; ${written.length} written key(s) are NOT verified`;
    return;
  }
  report.verified = { ...verifyWritten(written, after.keys), unverified: false };
  const left = filesTodo(matchesFrom(store.keys, after.keys).matches, { now: Date.now(), ledger: ledgerOut, needFinal: false });
  report.remainingToAsk = left.counts.todo;
  report.counts = { ...plan.counts, after: left.counts };
}

let fatal = null;
if (!dryRun) { try { await run(); } catch (e) { fatal = e; report.stoppedBecause = report.stoppedBecause || `error: ${e.message}`; } }

const v = report.verified;
report.coverageLine = dryRun
  ? `PLAN: ${plan.counts.matches} matches read from ${store.pages + filesBefore.pages} listing page(s); ${plan.counts.filed} have both files; ${plan.counts.todo} to ask (at most ${most} this run, ${most * 2} requests); BSD was asked 0 times`
  : `RUN: ${report.calls} requests for ${report.asked} of ${plan.todo.length} matches to ask (cap ${maxCalls} requests); stored ${report.written} matches (${report.filesWritten} files); refused ${report.refused}${report.uncounted ? ` (${report.uncounted} not counted as tries)` : ''}; no answer ${report.transient}; ${v.unverified ? `NOT VERIFIED (the second listing failed) for ${v.checked} written key(s)` : `verified ${v.checked - v.missing.length - v.sizeDiffers.length} of ${v.checked} written keys`}; ${report.remainingToAsk} left to ask${report.stoppedBecause ? `; STOPPED: ${report.stoppedBecause}` : ''}`;
console.log(report.coverageLine);
if (!dryRun) {
  console.log(`BSD latency ms: median ${report.bsdLatencyMs.median}, max ${report.bsdLatencyMs.max}; R2 PUT ms: median ${report.putLatencyMs.median}, max ${report.putLatencyMs.max}; BSD answers by status ${JSON.stringify(report.statusCounts)}`);
  console.log(`REFUSED  ${JSON.stringify(report.refusedByReason)}; NO ANSWER ${JSON.stringify(report.transientReasons)}; GIVEN UP ${JSON.stringify(report.givenUp)}`);
}

writeFiles(false);

const bad = v.missing.length || v.sizeDiffers.length;
if (report.stoppedBecause) { console.error(`STOPPED: ${report.stoppedBecause}`); process.exit(1); }
if (bad) { console.error(`VERIFY FAILED: missing ${JSON.stringify(v.missing.slice(0, 5))}, size differs ${JSON.stringify(v.sizeDiffers.slice(0, 5))}`); process.exit(1); }
if (fatal) { console.error(fatal.message); process.exit(1); }
