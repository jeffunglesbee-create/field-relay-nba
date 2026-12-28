#!/usr/bin/env node
// Check for scripts/bsd-lineups-backfill-lib.mjs. Every expected value is derived by hand from the rule, never from running the code.
// mutate-backfill-bsd-lineups.mjs proves each one can fail (Rule 90). The lineup bodies are real BSD documents held in this repo:
//   outbox/fixture-bsd-epl-209696-2026-12-27.json     a confirmed sheet, event 209696, 11 + 11 starters
//   outbox/fixture-bsd-lineups-captures-2026-10-11.json  a confirmed sheet (5327) and a PREDICTED one (220230), 11 + 11 starters each
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as L from './bsd-lineups-backfill-lib.mjs';

const dir = process.env.FIXTURE_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'outbox');
const real = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
const CONFIRMED = real('fixture-bsd-epl-209696-2026-12-27.json').lineups;
const captures = real('fixture-bsd-lineups-captures-2026-10-11.json');
const PREDICTED = captures.predicted;
const clone = (o) => JSON.parse(JSON.stringify(o));

let n = 0, bad = 0;
const norm = (v) => JSON.parse(JSON.stringify(v === undefined ? null : v));
function eq(name, actual, expected) {
  n++;
  const a = JSON.stringify(norm(actual)), e = JSON.stringify(norm(expected));
  if (a !== e) { bad++; console.log(`FAIL ${name}\n  expected ${e}\n  actual   ${a}`); }
}
const is = (name, cond) => { n++; if (cond !== true) { bad++; console.log(`FAIL ${name}`); } };

// ---- the fixtures are what this check says they are (a changed fixture must not pass silently)
eq('fixture: the confirmed sheet is event 209696, confirmed, 11 + 11', [CONFIRMED.event_id, CONFIRMED.lineup_status, CONFIRMED.lineups.home.players.length, CONFIRMED.lineups.away.players.length], [209696, 'confirmed', 11, 11]);
eq('fixture: the predicted sheet is event 220230, predicted', [PREDICTED.event_id, PREDICTED.lineup_status], [220230, 'predicted']);

// ---- which key is a match
eq('idOfKey: a real incidents key', L.idOfKey('bsd/epl/209535/incidents.json'), { prefix: 'epl', id: '209535' });
eq('idOfKey: the World Cup prefix has a digit', L.idOfKey('bsd/wc26/8341/incidents.json'), { prefix: 'wc26', id: '8341' });
eq('idOfKey: stats.json is not a match key', L.idOfKey('bsd/epl/209535/stats.json'), null);
eq('idOfKey: the first-copy file is not a match key', L.idOfKey('bsd/epl/209535/incidents.first.json'), null);
eq('idOfKey: a suffix after .json is not a match key', L.idOfKey('bsd/epl/209535/incidents.json.bak'), null);
eq('idOfKey: a prefix before bsd/ is not a match key', L.idOfKey('x/bsd/epl/209535/incidents.json'), null);
eq('idOfKey: a non-numeric id is not a match key', L.idOfKey('bsd/epl/abc/incidents.json'), null);
eq('idOfKey: the dot is a dot', L.idOfKey('bsd/epl/209535/incidentsXjson'), null);
eq('idOfKey: a dot-dot prefix is not a match key', L.idOfKey('bsd/../209535/incidents.json'), null);
eq('idOfKey: not a string', [L.idOfKey(undefined), L.idOfKey(null), L.idOfKey(42)], [null, null, null]);
eq('lineupsKey: beside incidents.json', L.lineupsKey('epl', '209535'), 'bsd/epl/209535/lineups.json');

// ---- the matches to ask. now = T. Ten incidents.json keys, hand-sorted into the four places.
const T = 1_000_000_000_000, H = 3_600_000;
const ago = (ms) => new Date(T - ms).toISOString();
const inc = (p, id, ms) => ({ key: `bsd/${p}/${id}/incidents.json`, size: 3000, uploaded: ago(ms) });
const listing = [
  inc('epl', 1, 10 * H),                                          // A  to ask
  inc('epl', 2, 2 * H), { key: 'bsd/epl/2/lineups.json', size: 5800, uploaded: ago(H) }, // B  has lineups.json
  inc('epl', 3, H / 2),                                           // C  too fresh (30 min)
  inc('epl', 4, H),                                               // D  exactly the settle time: asked
  inc('laliga', 5, 5 * H),                                        // E  refused before (ledger)
  inc('epl', 6, 20 * H),                                          // F  to ask, the oldest
  { key: 'bsd/epl/7/stats.json', size: 9000, uploaded: ago(30 * H) },            // not a match key
  { key: 'bsd/epl/8/incidents.first.json', size: 3000, uploaded: ago(30 * H) },  // not a match key
  { key: 'bsd/epl/9/incidents.json', size: 3000, uploaded: 'garbage' },          // I  no usable time: not shown settled
  { key: 'bsd/epl/10/lineups.json', size: 5800, uploaded: ago(30 * H) },         // a lineups key alone is not a match
  inc('epl', 11, 9 * H), { key: 'bsd/epl/11/lineups.json', size: 5800, uploaded: ago(H) }, // K  has lineups.json AND a ledger entry
  inc('epl', 12, 3 * H),                                          // L  ties with M; listed first, sorts second (key order)
  inc('epl', 100, 3 * H),                                         // M
];
// laliga/5 is given up (3 tries); epl/11 has a lineups.json as well; epl/1 has been refused twice and is asked again (a count, not a verdict)
const ledger = { 'laliga/5': { reason: 'not_confirmed:predicted', tries: 3 }, 'epl/11': { reason: 'http_404', tries: 3 }, 'epl/1': { reason: 'http_500', tries: 2 } };
const t = L.todoFrom(listing, { now: T, ledger });
eq('todoFrom: oldest first, ties by key (6 at 20h, 1 at 10h, 100 and 12 at 3h, 4 at 1h)', t.todo.map((x) => x.id), ['6', '1', '100', '12', '4']);
eq('todoFrom: the counts', t.counts, { incidents: 10, haveLineups: 2, refused: 1, tooFresh: 2, todo: 5 });
is('todoFrom: the counts partition the incidents.json keys', t.counts.haveLineups + t.counts.refused + t.counts.tooFresh + t.counts.todo === t.counts.incidents);
eq('todoFrom: a todo item names its key, prefix, id and time', t.todo[0], { key: 'bsd/epl/6/incidents.json', prefix: 'epl', id: '6', uploaded: T - 20 * H });
eq('todoFrom: lineups.json outranks the ledger (11 is not counted refused)', t.counts.refused, 1);
eq('todoFrom: two tries is not given up: epl/1 is still asked', t.todo.map((x) => x.id).includes('1'), true);
const strict = L.todoFrom(listing, { now: T, ledger, maxTries: 2 });
eq('todoFrom: maxTries 2 gives up epl/1 as well (given up = tries at or over the cap)', [strict.counts.refused, strict.todo.map((x) => x.id)], [2, ['6', '100', '12', '4']]);
const strictest = L.todoFrom(listing, { now: T, ledger, maxTries: 4 });
eq('todoFrom: maxTries 4 asks laliga/5 again (3 tries is under 4)', [strictest.counts.refused, strictest.todo.map((x) => x.id).includes('5')], [0, true]);
const noLedger = L.todoFrom(listing, { now: T });
eq('todoFrom: no ledger given, the refused match is asked', [noLedger.counts.refused, noLedger.counts.todo], [0, 6]);
const wide = L.todoFrom(listing, { now: T, ledger, settleMs: 5 * H });
eq('todoFrom: a longer settle time holds back what is under it (5h: 1 at 10h, 6 at 20h)', wide.todo.map((x) => x.id), ['6', '1']);
eq('todoFrom: an empty listing', L.todoFrom([], { now: T }), { todo: [], counts: { incidents: 0, haveLineups: 0, refused: 0, tooFresh: 0, todo: 0 } });
eq('todoFrom: the default settle time is one hour (SETTLE_MS)', L.SETTLE_MS, H);

// ---- what is kept
const ok1 = L.acceptLineups(CONFIRMED, '209696');
eq('acceptLineups: the real confirmed sheet for its own event', ok1, { ok: true, starters: [11, 11] });
eq('acceptLineups: the event id may be asked as a string (the sheet carries a number)', L.acceptLineups(CONFIRMED, String(CONFIRMED.event_id)).ok, true);
eq('acceptLineups: the real confirmed sheet for another event', L.acceptLineups(CONFIRMED, '209697'), { ok: false, reason: 'event_mismatch' });
eq('acceptLineups: the real predicted sheet', L.acceptLineups(PREDICTED, '220230'), { ok: false, reason: 'not_confirmed:predicted' });
const noStatus = clone(CONFIRMED); delete noStatus.lineup_status;
eq('acceptLineups: no status', L.acceptLineups(noStatus, '209696'), { ok: false, reason: 'not_confirmed:status-absent' });
const emptyStatus = clone(CONFIRMED); emptyStatus.lineup_status = '';
eq('acceptLineups: an empty status', L.acceptLineups(emptyStatus, '209696'), { ok: false, reason: 'not_confirmed:status-absent' });
const nullStatus = clone(CONFIRMED); nullStatus.lineup_status = null;
eq('acceptLineups: a null status', L.acceptLineups(nullStatus, '209696'), { ok: false, reason: 'not_confirmed:status-absent' });
const odd = clone(CONFIRMED); odd.lineup_status = 'weird';
eq('acceptLineups: a word that is neither', L.acceptLineups(odd, '209696'), { ok: false, reason: 'not_confirmed:weird' });
const noAway = clone(CONFIRMED); noAway.lineups.away.players = [];
eq('acceptLineups: no away starters', L.acceptLineups(noAway, '209696'), { ok: false, reason: 'side_empty:away' });
const noHome = clone(CONFIRMED); noHome.lineups.home.players = [];
eq('acceptLineups: no home starters', L.acceptLineups(noHome, '209696'), { ok: false, reason: 'side_empty:home' });
const objHome = clone(CONFIRMED); objHome.lineups.home.players = {};
eq('acceptLineups: starters that are not a list', L.acceptLineups(objHome, '209696'), { ok: false, reason: 'side_empty:home' });
const nullLineups = clone(CONFIRMED); nullLineups.lineups = null;
eq('acceptLineups: lineups null', L.acceptLineups(nullLineups, '209696'), { ok: false, reason: 'side_empty:home' });
const noLineups = clone(CONFIRMED); delete noLineups.lineups;
eq('acceptLineups: lineups absent', L.acceptLineups(noLineups, '209696'), { ok: false, reason: 'side_empty:home' });
const oneBench = clone(CONFIRMED); oneBench.lineups.home.substitutes = [];
eq('acceptLineups: an empty bench is not a reason to refuse', L.acceptLineups(oneBench, '209696').ok, true);
const predMismatch = clone(PREDICTED);
eq('acceptLineups: the status is judged before the event id', L.acceptLineups(predMismatch, '1'), { ok: false, reason: 'not_confirmed:predicted' });
const mismatchEmpty = clone(CONFIRMED); mismatchEmpty.lineups.home.players = [];
eq('acceptLineups: the event id is judged before the starters', L.acceptLineups(mismatchEmpty, '1'), { ok: false, reason: 'event_mismatch' });
const twelve = clone(CONFIRMED); twelve.lineups.home.players.push({ id: 1, name: 'x' });
eq('acceptLineups: the starters are reported as found, not forced to 11', L.acceptLineups(twelve, '209696'), { ok: true, starters: [12, 11] });
const thinHome = clone(CONFIRMED); thinHome.lineups.home.players.pop();
eq('acceptLineups: 10 home starters is a partial sheet', L.acceptLineups(thinHome, '209696'), { ok: false, reason: 'thin:home:10' });
const thinAway = clone(CONFIRMED); thinAway.lineups.away.players.length = 1;
eq('acceptLineups: 1 away starter is a partial sheet', L.acceptLineups(thinAway, '209696'), { ok: false, reason: 'thin:away:1' });
const thinBoth = clone(CONFIRMED); thinBoth.lineups.home.players.pop(); thinBoth.lineups.away.players.pop();
eq('acceptLineups: both thin, the home side is named', L.acceptLineups(thinBoth, '209696'), { ok: false, reason: 'thin:home:10' });
const emptyAndThin = clone(CONFIRMED); emptyAndThin.lineups.home.players = []; emptyAndThin.lineups.away.players.pop();
eq('acceptLineups: an empty home side is judged before a thin away side', L.acceptLineups(emptyAndThin, '209696'), { ok: false, reason: 'side_empty:home' });
const nullPlayers = clone(CONFIRMED); nullPlayers.lineups.home.players = Array(11).fill(null);
eq('acceptLineups: 11 nulls are not 11 starters', L.acceptLineups(nullPlayers, '209696'), { ok: false, reason: 'side_malformed:home' });
const numPlayers = clone(CONFIRMED); numPlayers.lineups.away.players = Array(11).fill(7);
eq('acceptLineups: 11 numbers are not 11 starters', L.acceptLineups(numPlayers, '209696'), { ok: false, reason: 'side_malformed:away' });
const arrPlayers = clone(CONFIRMED); arrPlayers.lineups.home.players[3] = [1];
eq('acceptLineups: one list among the starters is malformed', L.acceptLineups(arrPlayers, '209696'), { ok: false, reason: 'side_malformed:home' });
const noId = clone(CONFIRMED); noId.lineups.home.players[0].id = null;
eq('acceptLineups: a starter with a null id is kept (the parser rules for it are task 6a)', L.acceptLineups(noId, '209696').ok, true);
eq('acceptLineups: undefined (the text did not parse)', L.acceptLineups(undefined, '1'), { ok: false, reason: 'not_json_object' });
eq('acceptLineups: null', L.acceptLineups(null, '1'), { ok: false, reason: 'not_json_object' });
eq('acceptLineups: a list', L.acceptLineups([], '1'), { ok: false, reason: 'not_json_object' });
eq('acceptLineups: a string', L.acceptLineups('confirmed', '1'), { ok: false, reason: 'not_json_object' });

// ---- the constants the run and the cron lane agree on
eq('constants: MAX_TRIES, TRANSIENT_STREAK, REFUSED_STREAK, MIN_STARTERS', [L.MAX_TRIES, L.TRANSIENT_STREAK, L.REFUSED_STREAK, L.MIN_STARTERS], [3, 5, 50, 11]);

// ---- a try
eq('addTry: the first try on a match', L.addTry(undefined, 'http_404', 'T1'), { reason: 'http_404', tries: 1, first: 'T1', last: 'T1' });
eq('addTry: the second keeps the first date and takes the new reason', L.addTry({ reason: 'http_404', tries: 1, first: 'T1', last: 'T1' }, 'thin:home:10', 'T2'), { reason: 'thin:home:10', tries: 2, first: 'T1', last: 'T2' });
eq('addTry: an entry whose count is not a number starts again at one', L.addTry({ reason: 'x', tries: 'many' }, 'y', 'T3'), { reason: 'y', tries: 1, first: 'T3', last: 'T3' });
eq('addTry: does not change its argument', (() => { const p = { reason: 'a', tries: 1, first: 'T1', last: 'T1' }; L.addTry(p, 'b', 'T2'); return p; })(), { reason: 'a', tries: 1, first: 'T1', last: 'T1' });

// ---- the ones given up
eq('givenUpByReason: only entries at or over the cap, counted by their last reason', L.givenUpByReason({ 'a/1': { reason: 'http_404', tries: 3 }, 'a/2': { reason: 'http_404', tries: 4 }, 'a/3': { reason: 'http_500', tries: 2 }, 'a/4': { reason: 'thin:home:10', tries: 3 } }), { http_404: 2, 'thin:home:10': 1 });
eq('givenUpByReason: a lower cap gives up more', L.givenUpByReason({ 'a/3': { reason: 'http_500', tries: 2 } }, 2), { http_500: 1 });
eq('givenUpByReason: an empty ledger', L.givenUpByReason({}), {});

// ---- when the backlog is drained (what the marker needs)
const clean = { stoppedBecause: null, fatal: false, verified: { missing: [], sizeDiffers: [] }, left: { incidents: 1784, haveLineups: 1700, todo: 0 } };
eq('isComplete: clean, verified, a listing, nothing left to ask', L.isComplete(clean), true);
eq('isComplete: a run that stopped is not complete', L.isComplete({ ...clean, stoppedBecause: 'BSD answered 429' }), false);
eq('isComplete: a run that ended in an error is not complete', L.isComplete({ ...clean, fatal: true }), false);
eq('isComplete: a written key that is missing is not complete', L.isComplete({ ...clean, verified: { missing: ['k'], sizeDiffers: [] } }), false);
eq('isComplete: a written key at another size is not complete', L.isComplete({ ...clean, verified: { missing: [], sizeDiffers: ['k'] } }), false);
eq('isComplete: an empty listing is not complete (the relay answered 200 with no keys)', L.isComplete({ ...clean, left: { incidents: 0, haveLineups: 0, todo: 0 } }), false);
eq('isComplete: a match still to ask is not complete', L.isComplete({ ...clean, left: { incidents: 1784, haveLineups: 1699, todo: 1 } }), false);
eq('isComplete: every match given up and none kept is a broken route, not a drained backlog', L.isComplete({ ...clean, left: { incidents: 1784, haveLineups: 0, todo: 0 } }), false);

// ---- what a status means
eq('classifyStatus: 200 is read', L.classifyStatus(200), 'ok');
eq('classifyStatus: 204 is not a sheet', L.classifyStatus(204), 'transient');
eq('classifyStatus: 401 stops the run', L.classifyStatus(401), 'stop');
eq('classifyStatus: 402 stops the run', L.classifyStatus(402), 'stop');
eq('classifyStatus: 403 stops the run', L.classifyStatus(403), 'stop');
eq('classifyStatus: 429 stops the run', L.classifyStatus(429), 'stop');
eq('classifyStatus: 404 will not change', L.classifyStatus(404), 'terminal');
eq('classifyStatus: 400 will not change', L.classifyStatus(400), 'terminal');
eq('classifyStatus: 499 will not change', L.classifyStatus(499), 'terminal');
eq('classifyStatus: 500 may pass', L.classifyStatus(500), 'transient');
eq('classifyStatus: 502, 503 and 504 may pass', [L.classifyStatus(502), L.classifyStatus(503), L.classifyStatus(504)], ['transient', 'transient', 'transient']);

// ---- what was written is there
const written = [{ key: 'bsd/epl/1/lineups.json', bytes: 5800 }, { key: 'bsd/epl/2/lineups.json', bytes: 6100 }];
const after = [{ key: 'bsd/epl/1/lineups.json', size: 5800 }, { key: 'bsd/epl/2/lineups.json', size: 6100 }, { key: 'bsd/epl/3/lineups.json', size: 1 }];
eq('verifyWritten: all there at the size sent (an extra key is not a problem)', L.verifyWritten(written, after), { checked: 2, missing: [], sizeDiffers: [] });
eq('verifyWritten: one missing', L.verifyWritten(written, after.slice(0, 1)), { checked: 2, missing: ['bsd/epl/2/lineups.json'], sizeDiffers: [] });
eq('verifyWritten: one at another size', L.verifyWritten(written, [after[0], { key: 'bsd/epl/2/lineups.json', size: 6101 }]), { checked: 2, missing: [], sizeDiffers: ['bsd/epl/2/lineups.json'] });
eq('verifyWritten: both kinds at once', L.verifyWritten(written, [{ key: 'bsd/epl/1/lineups.json', size: 5799 }]), { checked: 2, missing: ['bsd/epl/2/lineups.json'], sizeDiffers: ['bsd/epl/1/lineups.json'] });
eq('verifyWritten: nothing written, nothing checked', L.verifyWritten([], after), { checked: 0, missing: [], sizeDiffers: [] });

// ---- headers and the median
eq('rateHeaders: the ones that could say what is left, lower-cased', L.rateHeaders(new Map([['RateLimit', '"day";r=7000;t=3600'], ['Retry-After', '30'], ['X-RateLimit-Remaining', '5'], ['Content-Type', 'application/json']])), { ratelimit: '"day";r=7000;t=3600', 'retry-after': '30', 'x-ratelimit-remaining': '5' });
eq('rateHeaders: the hyphenated spelling, which "ratelimit" alone would miss', L.rateHeaders(new Map([['X-Rate-Limit-Remaining', '5']])), { 'x-rate-limit-remaining': '5' });
eq('rateHeaders: none', L.rateHeaders(new Map([['content-type', 'application/json'], ['cf-ray', 'x']])), {});
// ---- the tallies: which answer carried a header (the report once merged names and could not say; run 52383926860, 2026-12-28)
{
  const none = {};
  const retry = new Map([['Retry-After', '60'], ['Content-Type', 'application/json']]);
  const one = L.tallyRate(none, 502, retry);
  eq('tallyRate: a header lands under the status that carried it, with a count and its first and last value', one, { '502': { 'retry-after': { count: 1, first: '60', last: '60' } } });
  is('tallyRate: an answer with no such header returns the tally itself', L.tallyRate(one, 200, new Map([['content-type', 'application/json'], ['cf-ray', 'x']])) === one);
  is('tallyRate: an answer with one returns a different object', L.tallyRate(one, 200, retry) !== one);
  eq('tallyRate: the input is not changed', one, { '502': { 'retry-after': { count: 1, first: '60', last: '60' } } });
  const two = L.tallyRate(one, 502, new Map([['retry-after', '30']]));
  eq('tallyRate: the tally a later one was built from is still as it was', one, { '502': { 'retry-after': { count: 1, first: '60', last: '60' } } });
  eq('tallyRate: the same header on the same status again counts, keeps the first value and takes the last', two, { '502': { 'retry-after': { count: 2, first: '60', last: '30' } } });
  const three = L.tallyRate(two, 200, new Map([['X-RateLimit-Remaining', '5'], ['X-RateLimit-Limit', '7500']]));
  eq('tallyRate: another status is its own key, and two headers on one answer are both kept, lower-cased', three, { '502': { 'retry-after': { count: 2, first: '60', last: '30' } }, '200': { 'x-ratelimit-remaining': { count: 1, first: '5', last: '5' }, 'x-ratelimit-limit': { count: 1, first: '7500', last: '7500' } } });
  eq('tallyRate: a header seen on a 502 is not credited to a 200', Object.keys(three['200']).includes('retry-after'), false);
  eq('tallyRate: a status given as a string is the same key as the number', L.tallyRate(L.tallyRate(none, '429', retry), 429, retry), { '429': { 'retry-after': { count: 2, first: '60', last: '60' } } });
  eq('tallyRate: a long value is cut at 120 characters', L.tallyRate(none, 200, new Map([['retry-after', 'x'.repeat(500)]]))['200']['retry-after'].last.length, 120);
  eq('tallyRate: the hyphenated spelling is read here too', L.tallyRate(none, 200, new Map([['X-Rate-Limit-Remaining', '5']])), { '200': { 'x-rate-limit-remaining': { count: 1, first: '5', last: '5' } } });
  eq('tallyStatus: the first answer of a status is 1', L.tallyStatus({}, 200), { '200': 1 });
  eq('tallyStatus: it counts up and keeps the others', L.tallyStatus({ '200': 3, '502': 1 }, 200), { '200': 4, '502': 1 });
  eq('tallyStatus: a number and a string are one key', L.tallyStatus(L.tallyStatus({}, '502'), 502), { '502': 2 });
  const c0 = { '200': 3 }; L.tallyStatus(c0, 200);
  eq('tallyStatus: the input is not changed', c0, { '200': 3 });
  eq('tallyStatus: a count that is not a whole number starts again at 1', L.tallyStatus({ '200': 'x' }, 200), { '200': 1 });
}
is('median: of nothing is null', L.median([]) === null);
eq('median: of three, unsorted', L.median([3, 1, 2]), 2);
eq('median: of four takes the upper middle', L.median([1, 2, 3, 4]), 3);
eq('median: numerically, not as text', L.median([10, 9, 100]), 10);
eq('median: does not reorder its argument', (() => { const a = [3, 1, 2]; L.median(a); return a; })(), [3, 1, 2]);

console.log(bad === 0 ? `ok ${n} assertions` : `${bad} of ${n} assertions FAILED`);
process.exit(bad === 0 ? 0 : 1);
