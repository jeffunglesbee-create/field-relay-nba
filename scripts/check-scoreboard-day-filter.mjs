#!/usr/bin/env node
// A scoreboard answer is not trusted to have filtered by day (docs/CC-CMD-2026-12-13-cfb-bowl-slate-archived-under-one-date.md, Task 1).
//
// ESPN's college-football scoreboard returned the same 50 post-season events for every `dates=` value asked (probe run 49167969861, 2026-12-13, 8 of 8 arms), and the
// journalism cycle stamped its own day on all of them: 50 rows dated 2026-12-13 whose kickoffs run to 2027-01-26. The fix is `eventsOnFieldDay`, which keeps the events whose
// kickoff, on the archive's own Eastern calendar day (`fieldDayOfInstant`, the helper of CC-CMD-2026-10-16-cfl-archive-date-keying), is the day being walked, and which says so
// when it drops any. Three walkers iterate a scoreboard answer inside the journalism cycle (the slate walk, the yesterday sweep and the per-game brief enqueue); each must iterate
// the filtered list. The helper is RUN here against the real distribution of that answer; the walkers are read as text (they are inside a 1,500-line function that needs the
// whole Worker), and a loop over LEAGUES that does not call the helper fails by count.
//
//   node scripts/check-scoreboard-day-filter.mjs [--source src/index.js] [--fail-fast]
// mutate-scoreboard-day-filter.mjs aims --source at broken copies and requires this check to go red.
import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const FAIL_FAST = argv.includes('--fail-fast');
const flag = (name, dflt) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : dflt; };
const SOURCE = path.resolve(flag('--source', 'src/index.js'));
const src = fs.readFileSync(SOURCE, 'utf8');
// The yesterday sweep is src/archive-finalize.js since 2026-12-21 (docs/CC-CMD-2026-12-21-finalize-single-source.md); `--module` lets the mutator hand this a broken copy of it.
const MODULE = path.resolve(flag('--module', 'src/archive-finalize.js'));
const mod = fs.readFileSync(MODULE, 'utf8');

let n = 0, bad = 0;
const stable = (v) => JSON.stringify(v);
const eq = (label, got, want) => {
  n++;
  if (stable(got) !== stable(want)) { bad++; console.log(`FAIL  ${label}\n        got  ${stable(got)}\n        want ${stable(want)}`); if (FAIL_FAST) { console.log(`${bad} of ${n} FAILED`); process.exit(1); } }
};

// ---- cut the real helpers out of the worker; a missing marker is a failed assertion, not a crash, so the walker assertions below still run
function grab(startMarker, endMarker) {
  const i = src.indexOf(startMarker);
  if (i < 0) return { error: `marker not found in ${SOURCE}: ${startMarker}` };
  if (src.indexOf(startMarker, i + 1) >= 0) return { error: `marker found twice in ${SOURCE}: ${startMarker}` };
  const j = src.indexOf(endMarker, i);
  if (j < 0) return { error: `end marker not found after: ${startMarker}` };
  return { text: src.slice(i, j + endMarker.length) };
}
const dayFn = grab('function fieldDayOfInstant(value) {', '\n}\n');
const filterFn = grab('function eventsOnFieldDay(', '\n}\n');
eq('fieldDayOfInstant is in the source exactly once', dayFn.error || 'present', 'present');
eq('eventsOnFieldDay is in the source exactly once', filterFn.error || 'present', 'present');

// ---- 1. the helper, run
const warnings = [];
let on = null;
if (!dayFn.error && !filterFn.error) {
  on = new Function('console', `${dayFn.text}\n${filterFn.text}\nreturn eventsOnFieldDay;`)({ warn: (m) => warnings.push(m), log() {}, error() {} });
}
const ev = (id, date) => ({ id: String(id), date, competitions: [{ date }] });
const ids = (list) => list.map((e) => e.id);
if (on) {
  // the real distribution of ESPN's no-query answer for every date asked, copied from outbox/cfb-scoreboard-day-probe-2026-12-13T21-44Z.json (run 49167969861, 2026-12-13T21:44Z); 17:00Z is noon or
  // 1pm Eastern, so each event is on the Eastern day it is filed under
  const REAL = { '2026-12-12': 1, '2026-12-15': 2, '2026-12-16': 1, '2026-12-18': 3, '2026-12-19': 5, '2026-12-21': 2, '2026-12-22': 3, '2026-12-23': 4, '2026-12-24': 2, '2026-12-26': 5, '2026-12-28': 2, '2026-12-29': 3, '2026-12-30': 3, '2026-12-31': 4, '2027-01-01': 3, '2027-01-02': 4, '2027-01-14': 1, '2027-01-15': 1, '2027-01-25': 1 };
  const answer = Object.entries(REAL).flatMap(([day, k]) => Array.from({ length: k }, (_, i) => ev(`${day}#${i}`, `${day}T17:00Z`)));
  eq('the fixture is the 50 events ESPN returned', answer.length, 50);
  const kept = (day) => on(answer, day, 'CFB').length;
  eq('asked for 2026-12-13, 12-14 or a past Saturday (11-21), the 50-event answer yields NO event (none is on that day)', [kept('2026-12-13'), kept('2026-12-14'), kept('2026-11-21')], [0, 0, 0]);
  eq('asked for 2026-12-12 it yields the one game played that day, and for 12-19 the five bowl games on that day', [kept('2026-12-12'), kept('2026-12-19')], [1, 5]);
  eq('every one of the 50 events belongs to exactly one day: the per-day kept counts over all 19 days sum to 50', Object.keys(REAL).reduce((s, d) => s + kept(d), 0), 50);
  eq('the events kept for a day are that day\'s own, in their order', ids(on(answer, '2026-12-26', 'CFB')), Array.from({ length: 5 }, (_, i) => `2026-12-26#${i}`));

  // Eastern, not UTC: a 22:00 Eastern kickoff has the next UTC day
  eq('2026-12-14T03:00Z is 22:00 on 12-13 in Eastern: kept for 12-13, not for 12-14', [ids(on([ev(1, '2026-12-14T03:00Z')], '2026-12-13', 'X')), ids(on([ev(1, '2026-12-14T03:00Z')], '2026-12-14', 'X'))], [['1'], []]);
  eq('2026-12-13T03:00Z is 22:00 on 12-12 in Eastern: not kept for 12-13, kept for 12-12', [ids(on([ev(1, '2026-12-13T03:00Z')], '2026-12-13', 'X')), ids(on([ev(1, '2026-12-13T03:00Z')], '2026-12-12', 'X'))], [[], ['1']]);
  eq('daylight time is honoured: 2026-07-01T03:30Z is 23:30 on 06-30 in Eastern', ids(on([ev(1, '2026-07-01T03:30Z')], '2026-06-30', 'X')), ['1']);

  // a start that cannot be read cannot be checked (the guard skips such rows too): the event is kept, never guessed
  eq('an event with no start, an empty start or a garbage start is kept', ids(on([{ id: 'a' }, { id: 'b', date: '' }, { id: 'c', date: 'garbage' }], '2026-12-13', 'X')), ['a', 'b', 'c']);
  eq('the competition start is the one that is checked (it is the one the row stores), and the event start is used only when there is none',
    [ids(on([{ id: 'p', date: '2026-12-20T17:00Z', competitions: [{ date: '2026-12-13T17:00Z' }] }], '2026-12-13', 'X')), ids(on([{ id: 'q', date: '2026-12-13T17:00Z', competitions: [{}] }], '2026-12-13', 'X')), ids(on([{ id: 'r', date: '2026-12-20T17:00Z', competitions: [{}] }], '2026-12-13', 'X'))],
    [['p'], ['q'], []]);
  eq('an answer with no events array is an empty list, not a throw', [on(undefined, '2026-12-13', 'X'), on(null, '2026-12-13', 'X'), on({}, '2026-12-13', 'X')], [[], [], []]);

  // a skip is loud, once per answer, and a clean answer is quiet
  warnings.length = 0;
  on([ev(1, '2026-12-13T17:00Z'), ev(2, '2026-12-15T17:00Z'), ev(3, '2026-12-16T17:00Z')], '2026-12-13', 'CFB');
  eq('dropping 2 of 3 events logs exactly one line naming the league, the count, the total and the day', warnings.map((w) => [/CFB/.test(w), /\b2 of 3\b/.test(w), /2026-12-13/.test(w)]), [[true, true, true]]);
  warnings.length = 0;
  on([ev(1, '2026-12-13T17:00Z')], '2026-12-13', 'CFB');
  on([], '2026-12-13', 'CFB');
  eq('a clean answer and an empty answer log nothing', warnings, []);
}

// ---- 2. the walkers, read as text: every loop over LEAGUES that walks a scoreboard answer goes through the helper
const loops = (src.match(/for \(const \{ ?sport, ?league, ?label, ?individual ?\} of LEAGUES\)/g) || []).length;
const calls = (src.match(/eventsOnFieldDay\(/g) || []).length - (filterFn.text ? 1 : 0);   // minus the definition
eq('two loops walk a scoreboard answer inside the journalism cycle (the yesterday sweep is the third walker, in src/archive-finalize.js), and each calls eventsOnFieldDay: loops and call sites are equal (a third walker without the filter breaks this)', [loops, calls], [2, 2]);
eq('the slate walk iterates the answer for the day being walked', (src.match(/const events = eventsOnFieldDay\(d\?\.events, dateKey, label\);/g) || []).length, 1);
eq('the yesterday sweep iterates the filtered answer', (mod.match(/for \(const ev of deps\.eventsOnFieldDay\(events, day, label\)\)/g) || []).length, 1);
eq("the sweep filters on yesterday's key, the key it stamps on the row: one `day`, from yesterdayKeyOf, handed to the filter and to the body", [(mod.match(/const day = yesterdayKeyOf\(now\);/g) || []).length, (mod.match(/finalsOf\(d && d\.events, sport, label, day, deps\)/g) || []).length, (mod.match(/date: day,/g) || []).length], [1, 1, 1]);
eq('the sweep does not walk the three walkers of src/index.js again: no loop over deps.leagues reads a raw events array', (mod.match(/for \(const ev of events\)/g) || []).length, 0);
eq('the per-game brief enqueue iterates the answer for the day being walked', (src.match(/for \(const ev of eventsOnFieldDay\(d\?\.events, dateKey, label\)\)/g) || []).length, 1);
eq('no walker still iterates a raw scoreboard events array', [(src.match(/const events = d\?\.events \|\| \[\];/g) || []).length, (src.match(/for \(const ev of \(yd\?\.events \|\| \[\]\)\)/g) || []).length, (src.match(/for \(const ev of \(d\?\.events \|\| \[\]\)\)/g) || []).length], [0, 0, 0]);

console.log(`\ncoverage: the real eventsOnFieldDay and fieldDayOfInstant run over the real 50-event distribution (19 Eastern days) and 10 edge cases; the two journalism-cycle walkers are read as text (2 loops, 2 call sites) and the yesterday sweep in src/archive-finalize.js; /v2/games, the integrity route and the debug probe are not walkers of this fix`);
console.log(bad === 0 ? `ok ${n} assertions` : `${bad} of ${n} FAILED`);
process.exit(bad === 0 ? 0 : 1);
