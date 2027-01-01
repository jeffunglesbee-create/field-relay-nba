#!/usr/bin/env node
// A past season's four files for every match the provider calls finished, written from a GitHub Actions runner into the relay's R2 bucket.
// Player plan step 4 (field-laboratory docs/GIO-PLAYER-INTELLIGENCE-PLAN-2026-12-31.md): "Store last season the same way. ... Finality comes from the match
// status; the old match checked has no full-time mark. Write down which statuses count as finished before the fill starts. It stops and logs like step 3."
//
// The rules and the flow for one match are the Worker's own and are not repeated here: src/player-past.js (which events, what is accepted, the four asks, all
// four stored or nothing), checked by scripts/check-player-rows.mjs. THIS file is the runner's way of doing what those functions are handed: the season lists
// (the provider), the store's listing (the relay), asking (150 ms apart), writing (Cloudflare's REST API) and keeping the tries (a ledger file in outbox/). It
// is driven against stand-in servers on this machine, and its lines are broken on purpose, by scripts/check-backfill-bsd-past-season.mjs.
//
//   PLAN ONLY   DRY_RUN=true  BSD_API_TOKEN=... node scripts/backfill-bsd-past-season.mjs
//               asks the provider for the eleven season lists and about no match, writes nothing to R2, and writes outbox/bsd-past-season-backfill-plan.json:
//               every status the lists carry, counted by competition, and the one that counts as finished. That file is the record the plan asks for before
//               the fill starts.
//   A RUN       DRY_RUN=false BSD_API_TOKEN=... CLOUDFLARE_API_TOKEN=... CLOUDFLARE_ACCOUNT_ID=... MAX_CALLS=100 node scripts/backfill-bsd-past-season.mjs
//   DRY_RUN must be exactly 'true' or 'false': anything else, including unset, is an error.
//
// A RUN, step by step:
//   1. list every key under bsd/ and under bsd-players/past/ through the relay (GET /bsd/r2/list, every page): the matches the store holds, which are the
//      hourly passes' own and are not asked for here, and the past matches already stored whole (four files);
//   2. ask the provider for each competition's past season: GET /api/v2/events/?league_id=<L>&season_id=<S>&limit=100, then the path of each `next` link.
//      Every row must be an event of that league and that season, and the rows gathered must be as many as the provider's own `count`: a list that is not
//      whole ends the run before a single match is asked. These requests are counted apart from MAX_CALLS and are in the report;
//   3. the events the provider calls `finished` that are neither stored whole nor held by the store are asked, the oldest of each competition first and the
//      competitions in turn, 150 ms apart, four requests a match: the event, its player rows, its statistics, its match events. A 401, 402, 403 or 429 ENDS
//      the run. A match is never started with fewer than four of MAX_CALLS left;
//   4. four accepted answers are PUT to R2 under bsd-players/past/<competition>/<id>/, THE BYTES THE PROVIDER SENT. Anything else writes nothing and is one
//      TRY on that match, kept in the ledger; a match is given up at 3 tries and waits six hours between them;
//   5. three asks in a row with no answer (a 5xx, a timeout) end the run, and REFUSED_STREAK refused matches in a row with none accepted between them end it
//      too (the route, the token or the format may have moved): neither run of failures is counted as a try;
//   6. list bsd-players/past/ again and require every key written to be there at the size sent: "verified N of N";
//   7. PUT the fill's record to R2 (ledgers/bsd-past-season-fill.json) and look for it at the size sent: each competition's listed, finished, stored and left
//      counts as they stand after this run, and every finished match that is not stored and was asked, by id. GET /quality/player-rows serves it;
//   8. write outbox/bsd-past-season-backfill-latest.json (the numbers; no player's numbers) and -ledger.json (the tries). A killed run and every 25th
//      request about a match write the numbers with partial:true.
//
// The Worker's hourly pass is the only writer of the player tables: this runner stores files, the Worker turns them into rows (src/bsd-player-lane.js). The
// Worker never asks the provider about a past match. The objects carry no custom metadata (the REST PUT documents none).
//
// Exit 0: a clean run, or a plan. Exit 1: the run stopped for a reason (printed), a write did not verify, or an error.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COMPETITIONS, TRANSIENT_STREAK, matchesFrom } from '../src/player-rows.js';
import { PAST_SEASON, PAST_PREFIX, PAST_FILL_KEY, FINISHED, PAST_PARTS, pastMatchesFrom, pastTodo, fillRecord, capturePastFiles } from '../src/player-past.js';
import { verifyWritten, tallyStatus, median, givenUpByReason, classifyStatus, MAX_TRIES, REFUSED_STREAK } from './bsd-lineups-backfill-lib.mjs';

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
const SPACING_MS = TEST && process.env.SPACING_MS !== undefined ? Number(process.env.SPACING_MS) : 150;   // under 7 a second, the pace of the step 3 fill
const BSD_TIMEOUT_MS = TEST && process.env.BSD_TIMEOUT_MS ? Number(process.env.BSD_TIMEOUT_MS) : 10_000;
const RELAY_TIMEOUT_MS = 30_000;
const PUT_TIMEOUT_MS = 30_000;
const FLUSH_EVERY = 25;
const PER_MATCH = PAST_PARTS.length;                // four requests a match
const LIST_LIMIT = 100;                             // a page size the provider has answered for (scripts/bsd-player-numbers-probe.mjs); its largest is not known
const LIST_MAX_PAGES = 40;                          // a season's list is a few pages of 100: more than this is not one season's list
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUTBOX = TEST && process.env.OUTBOX_DIR ? path.resolve(process.env.OUTBOX_DIR) : path.join(root, 'outbox');
const out = (name) => path.join(OUTBOX, name);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (process.env.DRY_RUN !== 'true' && process.env.DRY_RUN !== 'false') throw new Error(`DRY_RUN must be 'true' (plan only) or 'false' (ask about matches and write), it is ${JSON.stringify(process.env.DRY_RUN)}`);
const dryRun = process.env.DRY_RUN === 'true';

const maxCalls = (() => {
  const v = process.env.MAX_CALLS === undefined || process.env.MAX_CALLS === '' ? 100 : Number(process.env.MAX_CALLS);
  if (!Number.isInteger(v) || v < 4 || v > 20000) throw new Error(`MAX_CALLS must be a whole number from 4 to 20000 (a match is four requests), got "${process.env.MAX_CALLS}"`);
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
const ledgerPath = out('bsd-past-season-backfill-ledger.json');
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
const report = {
  at: started.toISOString(), mode: dryRun ? 'plan' : 'run', partial: false, maxCalls, finished: FINISHED, seasons: { ...PAST_SEASON },
  listing: null, lists: { calls: 0, events: 0, pages: {} }, counts: null, byCompetition: null, inStore: [], notStored: [], partialFolders: 0, shadowedFolders: 0,
  asked: 0, calls: 0, written: 0, filesWritten: 0, bytesWritten: 0, refused: 0, uncounted: 0, refusedByReason: {}, refusals: [], transient: 0, transientReasons: {},
  stoppedBecause: null, ended: null, capReached: false, bsdLatencyMs: { median: null, max: null }, putLatencyMs: { median: null, max: null }, statusCounts: {}, facts: {},
  verified: { checked: 0, missing: [], sizeDiffers: [], unverified: false }, record: null, remainingToAsk: null, givenUp: givenUpByReason(ledger), coverageLine: '',
};
const latestPath = out(dryRun ? 'bsd-past-season-backfill-plan.json' : 'bsd-past-season-backfill-latest.json');
fs.mkdirSync(OUTBOX, { recursive: true });
const writeFiles = (partial) => {
  report.partial = partial;
  fs.writeFileSync(latestPath, JSON.stringify(report, null, 2) + '\n');
  if (!dryRun && !partial) {
    fs.writeFileSync(ledgerPath, JSON.stringify({
      about: 'tries per past match: this runner asked the provider for its four files and did not get four answers it accepts; a match is given up at maxTries.',
      maxTries: MAX_TRIES, tries: ledgerOut,
    }, null, 2) + '\n');
  }
};
const stopHandler = (sig) => () => {
  report.stoppedBecause = report.stoppedBecause || `killed by ${sig}`;
  try { writeFiles(true); } catch { /* the exit code says it */ }
  process.exit(1);
};
process.on('SIGTERM', stopHandler('SIGTERM')); process.on('SIGINT', stopHandler('SIGINT'));

const bsdMs = [], putMs = [], written = [];
let requests = 0;
/** One request to the provider, 150 ms after the one before it, whatever it asks. The body is kept as bytes. A request that throws is "no answer". */
async function askProvider(pathAndQuery) {
  if (requests++ > 0) await sleep(SPACING_MS);
  const t0 = performance.now();
  let r, buf;
  try {
    r = await fetch(`${BSD}${pathAndQuery}`, {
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
}

/** A stop that is the provider's or the list's own word, not a fault of this program: its text is the reason as it stands. */
const stop = (message, ended) => Object.assign(new Error(message), { ended });

/**
 * One competition's past season, every page: the events as { prefix, id, status, date }. The `next` link is followed by its path; the request still goes to
 * the provider's base. A list that is not whole, or that holds a row of another league or season, is an error: the plan is counted from these rows.
 */
async function seasonList(prefix) {
  const league = COMPETITIONS[prefix], season = PAST_SEASON[prefix];
  const rows = new Map();
  let next = `/api/v2/events/?league_id=${league}&season_id=${season}&limit=${LIST_LIMIT}`;
  let count = null, pages = 0, silent = 0;
  while (next !== null) {
    if (pages >= LIST_MAX_PAGES) throw new Error(`season list ${prefix}: more than ${LIST_MAX_PAGES} pages`);
    report.lists.calls++;
    let r = null;
    try { r = await askProvider(next); } catch { r = null; }
    const kind = r ? classifyStatus(r.status) : 'transient';
    if (kind === 'stop') throw stop(`BSD answered ${r.status} to the season list of ${prefix}: the run ended there and asked nothing more`, 'provider-stop');
    if (kind === 'transient') {
      if (++silent >= TRANSIENT_STREAK) throw stop(`the season list of ${prefix} got no answer ${TRANSIENT_STREAK} times in a row (a 5xx, a timeout, a network error): BSD is not answering`, 'transient-streak');
      continue;
    }
    silent = 0;
    if (kind !== 'ok') throw new Error(`season list ${prefix}: HTTP ${r.status}`);
    let d;
    try { d = JSON.parse(r.buf.toString('utf8')); } catch { d = null; }
    if (!d || !Array.isArray(d.results) || !Number.isInteger(d.count)) throw new Error(`season list ${prefix}: the answer is not {count, results}`);
    if (count !== null && d.count !== count) throw new Error(`season list ${prefix}: the provider's count changed between pages (${count}, then ${d.count})`);
    count = d.count;
    for (const e of d.results) {
      if (!Number.isInteger(e?.id) || Number(e.league_id) !== league || Number(e.season_id) !== season) {
        throw new Error(`season list ${prefix}: a row is not an event of league ${league}, season ${season} (id ${JSON.stringify(e?.id)}, league ${JSON.stringify(e?.league_id)}, season ${JSON.stringify(e?.season_id)})`);
      }
      rows.set(e.id, { prefix, id: e.id, status: e.status, date: e.event_date });
    }
    pages++;
    const link = typeof d.next === 'string' && d.next ? d.next.replace(/^https?:\/\/[^/]+/, '') : null;
    if (link !== null && !link.startsWith('/api/v2/events/?')) throw new Error(`season list ${prefix}: the next link is not an events list`);
    next = link;
  }
  if (rows.size !== count) throw new Error(`season list ${prefix}: ${rows.size} events gathered, the provider counts ${count}`);
  report.lists.pages[prefix] = pages;
  return [...rows.values()];
}

/** One object into the bucket, the bytes handed over. */
async function putObject(key, buf) {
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
}

const io = {
  /** One request about a match. Every 25th writes the numbers so far. */
  fetch: async (id, what) => {
    report.calls++;
    if (report.calls % FLUSH_EVERY === 0) writeFiles(true);
    return askProvider(`/api/v2/events/${id}/${what === 'event' ? '' : `${what}/`}`);
  },
  /** One of a match's four files. A write that fails ends the run: the match is taken up whole by the next one. */
  put: async (key, buf) => {
    await putObject(key, buf);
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

let plan = null, most = 0;
async function main() {
  for (const k of dryRun ? ['BSD_API_TOKEN'] : ['BSD_API_TOKEN', 'CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID']) if (!process.env[k]) throw new Error(`${k} is not set`);

  const store = await listAll('bsd/');
  const pastBefore = await listAll(PAST_PREFIX);
  const storeMatches = matchesFrom(store.keys, []).matches;
  const inStore = new Set(storeMatches.keys());
  const before = pastMatchesFrom(pastBefore.keys, storeMatches);
  report.listing = { storeKeys: store.keys.length, storePages: store.pages, pastKeys: pastBefore.keys.length, pastPages: pastBefore.pages };
  report.partialFolders = before.partial.length; report.shadowedFolders = before.shadowed;

  const events = [];
  for (const prefix of Object.keys(COMPETITIONS)) events.push(...await seasonList(prefix));
  report.lists.events = events.length;

  plan = pastTodo(events, before.matches, { now, ledger, inStore });
  most = Math.min(plan.todo.length, Math.floor(maxCalls / PER_MATCH));
  Object.assign(report, { counts: plan.counts, byCompetition: plan.byCompetition, inStore: plan.inStore, notStored: plan.notStored, remainingToAsk: plan.counts.todo });
  const c = plan.counts;
  console.log(`LISTS    ${c.listed} events in ${Object.keys(COMPETITIONS).length} season lists (${report.lists.calls} requests); ${c.finished} are "${FINISHED}": stored whole ${c.stored}, held by the store ${c.inStore}, given up ${c.givenUp}, waiting ${c.waiting}, to ask ${c.todo}`);
  console.log(`STATUSES ${JSON.stringify(Object.fromEntries(Object.entries(plan.byCompetition).map(([slug, v]) => [slug, v.byStatus])))}`);
  console.log(`THIS RUN ${dryRun ? 'plan only: no match is asked about and R2 is not written' : `makes at most ${maxCalls} requests about matches`}; at most ${most} of ${plan.todo.length} matches, four requests each`);
  if (dryRun) return;

  const done = await capturePastFiles({ todo: plan.todo, io, now, maxCalls, refusedStreak: REFUSED_STREAK });
  Object.assign(report, { asked: done.asked, calls: done.calls, written: done.written, refused: done.refused, uncounted: done.uncounted, transient: done.transient, ended: done.ended, refusals: done.refusals, facts: done.facts });
  for (const r of done.refusals) report.refusedByReason[r.reason] = (report.refusedByReason[r.reason] || 0) + 1;
  if (done.error) report.stoppedBecause = `error: ${done.error}`;
  else if (done.ended === 'provider-stop') report.stoppedBecause = `BSD answered ${done.stopped}: the run ended there and asked nothing more`;
  else if (done.ended && WHY[done.ended]) report.stoppedBecause = WHY[done.ended];
  report.capReached = done.ended === 'call-cap';
  report.givenUp = givenUpByReason(ledgerOut);

  // verification: a second listing, every key written must be there at the size sent
  let after;
  try { after = await listAll(PAST_PREFIX); } catch (e) {
    report.verified = { checked: written.length, missing: [], sizeDiffers: [], unverified: true };
    report.stoppedBecause = report.stoppedBecause || `verification listing failed: ${e.message}; ${written.length} written key(s) are NOT verified, and the fill's record was not written`;
    return;
  }
  report.verified = { ...verifyWritten(written, after.keys), unverified: false };
  const left = pastTodo(events, pastMatchesFrom(after.keys, storeMatches).matches, { now: Date.now(), ledger: ledgerOut, inStore });
  report.remainingToAsk = left.counts.todo;
  report.counts = { ...plan.counts, after: left.counts };
  report.notStored = left.notStored;

  // the fill's record, as the store stands after this run: what GET /quality/player-rows serves as `fill`
  const record = Buffer.from(JSON.stringify(fillRecord(left, new Date().toISOString())));
  report.record = { key: PAST_FILL_KEY, bytes: record.length, verified: false };
  await putObject(PAST_FILL_KEY, record);
  const seen = await listAll(PAST_FILL_KEY);
  report.record.verified = seen.keys.some((k) => k.key === PAST_FILL_KEY && k.size === record.length);
  if (!report.record.verified) report.stoppedBecause = report.stoppedBecause || `the fill's record was sent and is not in the listing at the size sent (${PAST_FILL_KEY})`;
}

let fatal = null;
try { await main(); } catch (e) {
  fatal = e;
  if (e.ended) report.ended = e.ended;
  report.stoppedBecause = report.stoppedBecause || (e.ended ? e.message : `error: ${e.message}`);
}
report.bsdLatencyMs = { median: Math.round(median(bsdMs) ?? 0) || null, max: bsdMs.length ? Math.round(Math.max(...bsdMs)) : null };
report.putLatencyMs = { median: Math.round(median(putMs) ?? 0) || null, max: putMs.length ? Math.round(Math.max(...putMs)) : null };

const v = report.verified;
const c = report.counts;
report.coverageLine = !plan
  ? `NO PLAN: ${report.stoppedBecause}`
  : dryRun
    ? `PLAN: ${c.listed} events in the eleven season lists (${report.lists.calls} requests); ${c.finished} finished; ${c.stored} stored whole, ${c.inStore} held by the store, ${c.givenUp} given up, ${c.waiting} waiting; ${c.todo} to ask (at most ${most} this run, ${most * PER_MATCH} requests); no match was asked about and R2 was not written`
    : `RUN: ${report.lists.calls} requests for the season lists, ${report.calls} for ${report.asked} of ${plan.todo.length} matches to ask (cap ${maxCalls}); stored ${report.written} matches (${report.filesWritten} files); refused ${report.refused}${report.uncounted ? ` (${report.uncounted} not counted as tries)` : ''}; no answer ${report.transient}; ${v.unverified ? `NOT VERIFIED (the second listing failed) for ${v.checked} written key(s)` : `verified ${v.checked - v.missing.length - v.sizeDiffers.length} of ${v.checked} written keys`}; record ${report.record && report.record.verified ? 'stored' : 'NOT stored'}; ${report.remainingToAsk} left to ask${report.stoppedBecause ? `; STOPPED: ${report.stoppedBecause}` : ''}`;
console.log(report.coverageLine);
if (!dryRun && plan) {
  console.log(`BSD latency ms: median ${report.bsdLatencyMs.median}, max ${report.bsdLatencyMs.max}; R2 PUT ms: median ${report.putLatencyMs.median}, max ${report.putLatencyMs.max}; BSD answers by status ${JSON.stringify(report.statusCounts)}`);
  console.log(`REFUSED  ${JSON.stringify(report.refusedByReason)}; NO ANSWER ${JSON.stringify(report.transientReasons)}; GIVEN UP ${JSON.stringify(report.givenUp)}`);
  console.log(`FACTS    ${JSON.stringify(report.facts)}`);
}

writeFiles(false);

const bad = v.missing.length || v.sizeDiffers.length;
if (report.stoppedBecause) { console.error(`STOPPED: ${report.stoppedBecause}`); process.exit(1); }
if (bad) { console.error(`VERIFY FAILED: missing ${JSON.stringify(v.missing.slice(0, 5))}, size differs ${JSON.stringify(v.sizeDiffers.slice(0, 5))}`); process.exit(1); }
if (fatal) { console.error(fatal.message); process.exit(1); }
