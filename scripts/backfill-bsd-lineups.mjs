#!/usr/bin/env node
// lineups.json for every stored BSD match, written from a GitHub Actions runner into the relay's R2 bucket.
// docs/CC-CMD-2026-12-27-bsd-lineups-capture.md "Alternatives" B, chosen by the owner 2026-12-28 ("the runner first and the hourly finalize cron as an ongoing item").
// The pure rules (which matches, what is accepted, what is a try, what ends a run) are in scripts/bsd-lineups-backfill-lib.mjs, checked by
// scripts/check-backfill-bsd-lineups.mjs. THIS file's control flow is driven against fake servers by scripts/check-backfill-bsd-lineups-run.mjs, and its lines are
// broken on purpose by scripts/mutate-backfill-bsd-lineups.mjs (the review of 2026-12-28, finding W7, found that nothing tested it).
//
//   PLAN ONLY   DRY_RUN=true  node scripts/backfill-bsd-lineups.mjs        reads the relay's listing, prints what a run would ask, asks BSD nothing, writes nothing to R2
//   A RUN       DRY_RUN=false BSD_API_TOKEN=... CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... MAX_CALLS=900 node scripts/backfill-bsd-lineups.mjs
//   DRY_RUN must be exactly 'true' or 'false': anything else, including unset, is an error (the first version ran for real on any value but 'true').
//
// A RUN, step by step:
//   1. list every key under bsd/ through the relay (GET /bsd/r2/list, every page); the matches to ask are those with no lineups.json, settled for an hour, not given up;
//   2. for the first MAX_CALLS of them, oldest first, 150 ms apart: GET https://sports.bzzoiro.com/api/v2/events/<id>/lineups/ (the call src/bsd-finalize.js read() makes);
//      a 401, 402, 403 or 429 ENDS the run; any other answer is read;
//   3. a confirmed sheet about the asked event, 11 or more objects a side, is PUT to R2 as bsd/<prefix>/<id>/lineups.json, THE BYTES BSD SENT (Cloudflare REST API, as
//      scripts/build-nfl-player-stats.mjs does; the body is read as bytes and never decoded for the write); anything else writes nothing and is one TRY on that match;
//   4. a match is given up at MAX_TRIES tries (3); tries are written to the ledger only once BSD has shown it is answering (an accepted sheet after them), so an
//      outage or a moved route does not use them up: TRANSIENT_STREAK failures in a row are checked against a control (the newest match to ask) before they count, and
//      REFUSED_STREAK refusals in a row without one accepted sheet end the run and count nothing; a run that stops (429, a failed write, either streak) counts only what an
//      accepted sheet had already proved;
//   5. list again and require every key written to be there at the size sent: "verified N of N";
//   6. write outbox/bsd-lineups-backfill-latest.json (the numbers), -ledger.json (the tries) and, the first time no settled match is left to ask, -complete.json.
//      A killed run (SIGTERM, SIGINT) and every 25th ask write the files with partial:true, so a run that dies keeps what it learned.
//
// The object carries no custom metadata: the REST object PUT documents none (Cloudflare docs, fetched 2026-12-28) and the player-run reader reads only `uploaded`
// (src/gio-r2-depth.js, loadPlayerRunFromArchive). An object with no metadata is one this runner wrote; the cron lane's objects carry source:'finalize'.
//
// Exit 0: a clean run (or a plan). Exit 1: the run stopped for a reason (printed), a write did not verify, or an error.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  todoFrom, acceptLineups, classifyStatus, verifyWritten, rateHeaders, tallyStatus, tallyRate, median, lineupsKey, addTry, isComplete, givenUpByReason,
  MAX_TRIES, TRANSIENT_STREAK, REFUSED_STREAK,
} from './bsd-lineups-backfill-lib.mjs';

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
const BUCKET = 'field-relay-data';                  // wrangler.toml [[r2_buckets]] FIELD_DATA, the bucket the NFL runner writes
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

async function listAll() {
  const keys = [];
  let cursor = null, pages = 0;
  do {
    const r = await fetch(`${RELAY}/bsd/r2/list?prefix=bsd/&limit=1000${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`, { signal: AbortSignal.timeout(RELAY_TIMEOUT_MS) });
    if (!r.ok) throw new Error(`relay list: HTTP ${r.status}`);
    const d = await r.json();
    if (!Array.isArray(d.keys)) throw new Error('relay list: no keys array');
    keys.push(...d.keys);
    cursor = d.truncated ? d.cursor : null;
    if (++pages > 60) throw new Error('relay list: more than 60 pages');
  } while (cursor);
  return { keys, pages };
}

const maxCalls = (() => {
  const v = process.env.MAX_CALLS === undefined || process.env.MAX_CALLS === '' ? 900 : Number(process.env.MAX_CALLS);
  if (!Number.isInteger(v) || v < 1 || v > 2000) throw new Error(`MAX_CALLS must be a whole number from 1 to 2000, got "${process.env.MAX_CALLS}"`);
  return v;
})();

// A missing ledger is an empty one (the first run). A ledger that exists and does not read is an error: replacing it with an empty one would ask everything again.
const ledgerPath = out('bsd-lineups-backfill-ledger.json');
const ledger = (() => {
  if (!fs.existsSync(ledgerPath)) return {};
  let d;
  try { d = JSON.parse(fs.readFileSync(ledgerPath, 'utf8')); } catch (e) { throw new Error(`${ledgerPath} exists and is not JSON (${e.message}); not replacing it with an empty ledger`); }
  const t = d && d.tries;
  if (!t || typeof t !== 'object' || Array.isArray(t)) throw new Error(`${ledgerPath} has no "tries" object; not replacing it with an empty ledger`);
  for (const [k, e] of Object.entries(t)) if (!e || !Number.isInteger(e.tries) || typeof e.reason !== 'string') throw new Error(`${ledgerPath}: entry ${k} is not {reason, tries}`);
  return t;
})();

const started = new Date();
const before = await listAll();
const plan = todoFrom(before.keys, { now: Date.now(), ledger });
const prefixes = {};
for (const t of plan.todo) prefixes[t.prefix] = (prefixes[t.prefix] || 0) + 1;
const oldest = plan.todo[0], newest = plan.todo[plan.todo.length - 1];
console.log(`LISTING  ${before.keys.length} keys in ${before.pages} page(s); incidents.json ${plan.counts.incidents}: have lineups.json ${plan.counts.haveLineups}, given up ${plan.counts.refused}, too fresh ${plan.counts.tooFresh}, to ask ${plan.counts.todo}`);
console.log(`TO ASK   by prefix ${JSON.stringify(prefixes)}; incidents.json last written ${oldest ? new Date(oldest.uploaded).toISOString() : '-'} (first) to ${newest ? new Date(newest.uploaded).toISOString() : '-'} (last)`);
console.log(`THIS RUN ${dryRun ? 'plan only: BSD is not asked and R2 is not written' : `asks at most ${maxCalls} (and one control if BSD fails ${TRANSIENT_STREAK} times in a row)`}; ${Math.min(maxCalls, plan.todo.length)} of ${plan.todo.length} to ask`);

const report = {
  at: started.toISOString(), mode: dryRun ? 'plan' : 'run', partial: false, maxCalls, listing: { keys: before.keys.length, pages: before.pages }, counts: plan.counts,
  asked: 0, written: 0, bytesWritten: 0, refused: {}, transient: 0, transientReasons: {}, controlAsked: null, stoppedBecause: null, capReached: false,
  bsdLatencyMs: { median: null, max: null }, putLatencyMs: { median: null, max: null }, statusCounts: {}, rateLimitHeaders: {}, rateLimitAnswers: 0, startersNot22: 0,
  verified: { checked: 0, missing: [], sizeDiffers: [], unverified: false }, remainingToAsk: plan.counts.todo, givenUp: givenUpByReason(ledger), coverageLine: '',
};
const latestPath = out(dryRun ? 'bsd-lineups-backfill-plan.json' : 'bsd-lineups-backfill-latest.json');
fs.mkdirSync(OUTBOX, { recursive: true });
const writeFiles = (partial) => {
  report.partial = partial;
  fs.writeFileSync(latestPath, JSON.stringify(report, null, 2) + '\n');
  if (!dryRun) fs.writeFileSync(ledgerPath, JSON.stringify({ about: 'tries per match: BSD was asked for the lineup and did not give an accepted sheet; a match is given up at MAX_TRIES (scripts/bsd-lineups-backfill-lib.mjs)', maxTries: MAX_TRIES, tries: ledger }, null, 2) + '\n');
};

const bsdMs = [], putMs = [], written = [];
const done = new Set();                              // ids already asked this run (the control is taken from the tail of the list)
const pending = [];                                  // answers since the last accepted sheet that are not yet tries: { id, reason, kind }
let transientStreak = 0;
const iso = () => new Date().toISOString();
const commitPending = () => {
  for (const p of pending) ledger[p.id] = addTry(ledger[p.id], p.reason, iso());
  pending.length = 0;
};

/** One ask of BSD, and what it means: { kind: 'ok'|'stop'|'refused'|'transient', reason, buf?, starters? }. Every byte of the body is kept as bytes. */
async function ask(m) {
  const t0 = performance.now();
  let r, buf;
  try {
    r = await fetch(`${BSD}/api/v2/events/${m.id}/lineups/`, {
      headers: { Authorization: `Token ${process.env.BSD_API_TOKEN}`, 'User-Agent': 'FIELD/1.0', Accept: 'application/json' },
      signal: AbortSignal.timeout(BSD_TIMEOUT_MS),
    });
    buf = Buffer.from(await r.arrayBuffer());
  } catch (e) {
    report.asked++; report.transient++;
    const reason = e.name === 'TimeoutError' ? 'timeout' : `network:${e.message}`;
    report.transientReasons[reason] = (report.transientReasons[reason] || 0) + 1;
    return { kind: 'transient', reason };
  }
  bsdMs.push(performance.now() - t0); report.asked++;
  const rl = rateHeaders(r.headers);
  report.statusCounts = tallyStatus(report.statusCounts, r.status);
  const tallied = tallyRate(report.rateLimitHeaders, r.status, r.headers);
  if (tallied !== report.rateLimitHeaders) report.rateLimitAnswers++;
  report.rateLimitHeaders = tallied;
  const kind = classifyStatus(r.status);
  if (kind === 'stop') return { kind: 'stop', reason: `BSD answered ${r.status} for ${m.prefix}/${m.id}${rl['retry-after'] ? ` (retry-after ${rl['retry-after']})` : ''}` };
  if (kind === 'transient') {
    report.transient++;
    const reason = `http_${r.status}`;
    report.transientReasons[reason] = (report.transientReasons[reason] || 0) + 1;
    return { kind: 'transient', reason };
  }
  if (kind === 'terminal') return { kind: 'refused', reason: `http_${r.status}` };
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return { kind: 'refused', reason: 'not_utf8' }; }
  let body; try { body = JSON.parse(text); } catch { body = undefined; }
  const acc = acceptLineups(body, m.id);
  if (!acc.ok) return { kind: 'refused', reason: acc.reason };
  return { kind: 'ok', buf, starters: acc.starters };
}

async function put(m, buf) {
  const key = lineupsKey(m.prefix, m.id);
  const p0 = performance.now();
  let res, text;
  try {
    res = await fetch(`${CF}/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/r2/buckets/${BUCKET}/objects/${key}`, {
      method: 'PUT', headers: { Authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}`, 'Content-Type': 'application/json' }, body: buf, signal: AbortSignal.timeout(PUT_TIMEOUT_MS),
    });
    text = await res.text();
  } catch (e) { return `R2 PUT ${key}: ${e.name === 'TimeoutError' ? 'timeout' : e.message}`; }
  putMs.push(performance.now() - p0);
  if (!res.ok) return `R2 PUT ${key}: HTTP ${res.status}: ${text.slice(0, 300)}`;
  written.push({ key, bytes: buf.length });
  report.written++; report.bytesWritten += buf.length;
  return null;
}

/** Apply one answer: a stop or a failed write ends the run (returns true); an accepted sheet is written and makes the pending answers tries. */
async function apply(m, a) {
  const id = `${m.prefix}/${m.id}`;
  if (a.kind === 'stop') { report.stoppedBecause = a.reason; return true; }
  if (a.kind === 'transient') {
    console.log(`  ${id}: ${a.reason} (transient ${transientStreak + 1} in a row)`);
    pending.push({ id, reason: a.reason, kind: 'transient' }); transientStreak++;
    return false;
  }
  transientStreak = 0;
  if (a.kind === 'refused') {
    report.refused[a.reason] = (report.refused[a.reason] || 0) + 1;
    console.log(`  ${id}: not written, ${a.reason}`);
    pending.push({ id, reason: a.reason, kind: 'refused' });
    return false;
  }
  if (a.starters[0] !== 11 || a.starters[1] !== 11) report.startersNot22++;
  const err = await put(m, a.buf);
  if (err) { report.stoppedBecause = err; return true; }
  delete ledger[id];                                  // it has its lineups.json now
  commitPending();                                    // BSD answered with a sheet, so the answers before it were about those matches, not about BSD
  return false;
}

async function run() {
  for (const k of ['BSD_API_TOKEN', 'CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID']) if (!process.env[k]) throw new Error(`${k} is not set`);
  const stopHandler = (sig) => () => {
    report.stoppedBecause = report.stoppedBecause || `killed by ${sig}`;
    try { writeFiles(true); } catch { /* the exit code says it */ }
    process.exit(1);
  };
  process.on('SIGTERM', stopHandler('SIGTERM')); process.on('SIGINT', stopHandler('SIGINT'));

  const heldLineups = before.keys.map((o) => /^bsd\/([a-z0-9]+)\/([0-9]+)\/lineups\.json$/.exec(o.key)).find(Boolean) || null;
  const slice = plan.todo.slice(0, maxCalls);
  for (let i = 0; i < slice.length; i++) {
    const m = slice[i];
    if (done.has(m.id)) continue;
    done.add(m.id);
    if (await apply(m, await ask(m))) break;
    if (report.asked % FLUSH_EVERY === 0) writeFiles(true);
    if (transientStreak >= TRANSIENT_STREAK) {
      // Five failures in a row are one bad stretch of BSD or five bad matches. A control tells them apart: the newest match still to ask, or failing that a match this
      // store already holds a lineups.json for. If BSD answers about the control, the five were five matches (a try each); if it fails too, BSD is down and they count nothing.
      let control = [...plan.todo].reverse().find((t) => !done.has(t.id)), held = false;
      if (!control && heldLineups) { control = { prefix: heldLineups[1], id: heldLineups[2] }; held = true; }
      if (!control) transientStreak = 0;                  // nothing to ask and nothing held to compare with: the run ends here and the failures are what is known
      else {
        if (!held) done.add(control.id);
        report.controlAsked = `${control.prefix}/${control.id}${held ? ' (held)' : ''}`;
        const c = await ask(control);
        if (c.kind === 'transient' || c.kind === 'stop') {
          report.stoppedBecause = c.kind === 'stop' ? c.reason : `${TRANSIENT_STREAK} transient failures in a row and the control ${report.controlAsked} failed too (${c.reason}): BSD is down; they count nothing`;
          break;
        }
        transientStreak = 0;                              // BSD answered about the control: the five were five matches, and they become tries with the next accepted sheet or at the end
        if (!held && await apply(control, c)) break;
      }
    }
    if (pending.filter((p) => p.kind === 'refused').length >= REFUSED_STREAK) {
      report.stoppedBecause = `${REFUSED_STREAK} refusals in a row without one accepted sheet (the route, the token or the format may have moved); they count nothing`;
      break;
    }
    await sleep(SPACING_MS);
  }
  if (!report.stoppedBecause) commitPending();        // the run ended on its own: what BSD answered is a try. A run that stopped counts nothing it had not already proved.
  report.capReached = !report.stoppedBecause && slice.length >= maxCalls && plan.todo.length > maxCalls;
  report.bsdLatencyMs = { median: Math.round(median(bsdMs) ?? 0) || null, max: bsdMs.length ? Math.round(Math.max(...bsdMs)) : null };
  report.putLatencyMs = { median: Math.round(median(putMs) ?? 0) || null, max: putMs.length ? Math.round(Math.max(...putMs)) : null };
  report.givenUp = givenUpByReason(ledger);

  // verification: a second listing, every key written must be there at the size sent
  let after;
  try { after = await listAll(); } catch (e) {
    report.verified = { checked: written.length, missing: [], sizeDiffers: [], unverified: true };
    report.stoppedBecause = report.stoppedBecause || `verification listing failed: ${e.message}; ${written.length} written key(s) are NOT verified`;
    return null;
  }
  report.verified = { ...verifyWritten(written, after.keys), unverified: false };
  const left = todoFrom(after.keys, { now: Date.now(), ledger });
  report.remainingToAsk = left.counts.todo;
  report.counts = { ...plan.counts, after: left.counts };
  return left;
}

let left = null, fatal = null;
if (!dryRun) { try { left = await run(); } catch (e) { fatal = e; report.stoppedBecause = report.stoppedBecause || `error: ${e.message}`; } }

const v = report.verified;
const refusedN = Object.values(report.refused).reduce((a, b) => a + b, 0);
const answered = Object.values(report.statusCounts).reduce((a, b) => a + b, 0);
report.coverageLine = dryRun
  ? `PLAN: ${plan.counts.incidents} incidents.json keys read from ${before.pages} listing page(s); ${plan.counts.todo} to ask; BSD was asked 0 times`
  : `RUN: asked ${report.asked} of ${plan.todo.length} to ask (cap ${maxCalls}); wrote ${report.written}; refused ${refusedN}; transient ${report.transient}; ${v.unverified ? `NOT VERIFIED (the second listing failed) for ${v.checked} written key(s)` : `verified ${v.checked - v.missing.length - v.sizeDiffers.length} of ${v.checked} written keys present at the size sent`}; ${report.remainingToAsk} still to ask; given up ${Object.values(report.givenUp).reduce((a, b) => a + b, 0)}; ${report.rateLimitAnswers} of ${answered} BSD answers carried a rate-limit-class header`;
console.log(report.coverageLine);
if (!dryRun) {
  console.log(`BSD latency ms: median ${report.bsdLatencyMs.median}, max ${report.bsdLatencyMs.max}; R2 PUT ms: median ${report.putLatencyMs.median}, max ${report.putLatencyMs.max}; BSD answers by status ${JSON.stringify(report.statusCounts)}; rate-limit headers by status ${JSON.stringify(report.rateLimitHeaders)}; sheets without 11+11 starters: ${report.startersNot22}`);
  console.log(`REFUSED  ${JSON.stringify(report.refused)}; TRANSIENT ${JSON.stringify(report.transientReasons)}; GIVEN UP ${JSON.stringify(report.givenUp)}`);
}

writeFiles(false);
if (!dryRun && left && isComplete({ stoppedBecause: report.stoppedBecause, fatal: Boolean(fatal), verified: v, left: { incidents: left.counts.incidents, haveLineups: left.counts.haveLineups, todo: left.counts.todo } })) {
  const marker = out('bsd-lineups-backfill-complete.json');
  if (!fs.existsSync(marker)) {
    fs.writeFileSync(marker, JSON.stringify({ at: iso(), counts: left.counts, givenUp: report.givenUp, note: 'no SETTLED match was left to ask when this was written; matches inside their settle hour (counts.tooFresh) were not counted, and the schedule keeps running, so a run takes them when they settle' }, null, 2) + '\n');
  }
  console.log('COMPLETE: no settled match is left to ask');
}

const bad = v.missing.length || v.sizeDiffers.length;
if (report.stoppedBecause) { console.error(`STOPPED: ${report.stoppedBecause}`); process.exit(1); }
if (bad) { console.error(`VERIFY FAILED: missing ${JSON.stringify(v.missing.slice(0, 5))}, size differs ${JSON.stringify(v.sizeDiffers.slice(0, 5))}`); process.exit(1); }
if (fatal) { console.error(fatal.message); process.exit(1); }
