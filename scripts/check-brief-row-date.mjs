#!/usr/bin/env node
// The date a game brief's briefs row carries is the GAME's Eastern day, not the UTC day the job was enqueued.
// CC-CMD-2026-08-23-finality-dimension (field-laboratory), A1 follow-on item 8. Owner ruling 2026-12-20: "Dating a day
// later is not intended."
//
// THE DEFECT. The game-brief queue consumer bound `briefs.date` as the UTC day of the job's `enqueuedAt`. A recap first
// written after 00:00Z is therefore dated the day after its game, and GET /context/date/<day> (which selects
// `briefs.date = ?`) does not serve it on its own game day. Measured 2026-12-20 on field-archive: the 70 NHL recaps written
// in the dead hours are dated the ET day plus one in 70 of 70 (against api-web.nhle.com); 5 of 394 recaps that join by
// ESPN id are dated a day late, all created after 00:00Z.
//
// THE FIX UNDER TEST. Three enqueue sites send `gameDay` (the archive's own Eastern day of the game, the same rule
// check-archive-date-keying.mjs holds: fieldDayOfInstant) and the consumer binds it to the briefs ROW. Two sites do not
// and are named here: game-complete (GameDO sends no start, only the UTC day of the final transition) and golf (a round,
// not a game). A job without `gameDay` keeps the UTC enqueue day, as every job did. The figure-window and prompt records
// keep the UTC enqueue day (the laboratory reads /quality/figure-window "for ONE UTC date"), so `date: briefDate,` stays.
//
// WHAT THIS CHECKS, by running the code and not by reading it (Rule 89):
//  1. THE MODULE (src/brief-date.js): a gameDay that is a real calendar day wins; an absent one gives the enqueue day; a
//     malformed one gives the enqueue day AND a warning that names it; nothing throws.
//  2. THE REAL DAYS. The 70 NHL rows (scripts/fixtures/brief-row-date-nhl-70.json: the start the NHL gives, the date the
//     row carries): the helper the sites call (fieldDayOfInstant, taken out of src/index.js and run) gives the NHL's own
//     gameDate for 70 of 70, every stored date is that day plus one, and the module turns every one of them into the
//     game's day. The same for the 5 late-dated recaps read from D1 that join by ESPN id, with a same-day control that
//     must not move. A UTC slice of the start (what the WC26 `matchDate` is) gives the wrong day for some of the 70, which
//     is why the sites do not use it.
//  3. THE WIRING, by source of src/index.js: five `game-brief` enqueue sites, `gameDay` at exactly three of them and at
//     the right expression, the consumer's briefs INSERT binds the module's answer, the two records still bind the UTC
//     enqueue day, and the upsert's DO UPDATE never rewrites `date` (so an existing row is not moved by a later job).
//
// COVERAGE, printed with the result (Rule 91): 70 NHL rows (the whole measured population), 6 D1 rows, 5 enqueue sites
// (3 carry gameDay, 2 by design do not). NOT covered, said here: the live queue (nothing here runs the cron or the
// consumer), that a real production job carries gameDay (needs a deploy and a game that ends after 00:00Z), the
// game-complete and golf sites, the 38 `nhl:` rows not measured, and every row already written (this changes none).
//
// Flags (used by scripts/mutate-brief-row-date.mjs, which runs this against broken copies):
//   --src <dir>  directory holding brief-date.js and index.js (default src)   --fail-fast
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const argv = process.argv.slice(2);
const flag = n => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const FAIL_FAST = argv.includes('--fail-fast');
const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(flag('--src') || path.join(here, '..', 'src'));
const NHL70 = JSON.parse(readFileSync(path.join(here, 'fixtures', 'brief-row-date-nhl-70.json'), 'utf8')).rows;

let total = 0, failed = 0;
const ok = (name, cond, detail = '') => {
  total++;
  if (!cond) { failed++; console.log(`FAIL ${name}${detail ? `\n       ${detail}` : ''}`); if (FAIL_FAST) process.exit(1); }
};
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}\n       want ${JSON.stringify(want)}`);

const indexText = readFileSync(path.join(SRC, 'index.js'), 'utf8');
const count = (text, needle) => text.split(needle).length - 1;
const plusOne = d => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };

// fieldDayOfInstant, taken out of src/index.js as check-archive-date-keying.mjs takes it: the function the sites call.
function writerHelper() {
  const START = 'function fieldDayOfInstant(value) {';
  const n = count(indexText, START);
  if (n !== 1) throw new Error(`anchor "${START}" occurs ${n} times in src/index.js; expected exactly 1`);
  const from = indexText.indexOf(START);
  const end = indexText.indexOf('\n}\n', from);
  if (end === -1) throw new Error('could not find the end of fieldDayOfInstant in src/index.js');
  // eslint-disable-next-line no-new-func
  return new Function(`${indexText.slice(from, end + 2)}\nreturn fieldDayOfInstant;`)();
}
const fieldDayOfInstant = writerHelper();

// ── 1. the module ───────────────────────────────────────────────────────────
let BD = null;
try { BD = await import(pathToFileURL(path.join(SRC, 'brief-date.js')).href); }
catch (e) { ok('src/brief-date.js exists and imports', false, e.message); }
ok('src/brief-date.js exports briefRowDate and isGameDay', typeof BD?.briefRowDate === 'function' && typeof BD?.isGameDay === 'function');

if (BD && typeof BD.briefRowDate === 'function' && typeof BD.isGameDay === 'function') {
  const warnings = [];
  const realWarn = console.warn;
  console.warn = (...a) => { warnings.push(a.join(' ')); };
  const run = (job, enq) => { warnings.length = 0; let out, threw = null; try { out = BD.briefRowDate(job, enq); } catch (e) { threw = e.message; } return { out, threw, warned: warnings.slice() }; };
  try {
    const ENQ = '2026-12-18';
    let r = run({ gameDay: '2026-12-17' }, ENQ);
    eq('a real gameDay is the row date', r.out, '2026-12-17'); ok('a real gameDay is silent', r.warned.length === 0);
    r = run({ gameDay: '2028-02-29' }, ENQ);
    eq('a leap day is a day', r.out, '2028-02-29');
    for (const [label, job] of [['no gameDay key', {}], ['gameDay undefined', { gameDay: undefined }], ['gameDay null', { gameDay: null }], ['no job at all', undefined], ['a null job', null]]) {
      r = run(job, ENQ);
      eq(`${label} keeps the enqueue day`, r.out, ENQ); ok(`${label} does not throw`, r.threw === null);
      ok(`${label} is not a warning (the sites that do not send it are named, not hidden)`, r.warned.length === 0);
    }
    for (const bad of ['2026-13-45', '2026-02-30', '2027-02-29', 'tomorrow', '2026-12-17T00:00:00Z', ' 2026-12-17', '2026-12-17 ', '2026-1-7', '', 20261217, {}, [], true]) {
      r = run({ gameDay: bad, eventId: 'g1' }, ENQ);
      eq(`a malformed gameDay ${JSON.stringify(bad)} keeps the enqueue day`, r.out, ENQ);
      ok(`a malformed gameDay ${JSON.stringify(bad)} does not throw`, r.threw === null);
      ok(`a malformed gameDay ${JSON.stringify(bad)} is warned about, once, by name`, r.warned.length === 1 && /BRIEF-DATE/.test(r.warned[0]) && /g1/.test(r.warned[0]), JSON.stringify(r.warned));
    }
    ok('isGameDay: 2026-12-17 yes, 2026-02-30 no, "" no, null no', BD.isGameDay('2026-12-17') && !BD.isGameDay('2026-02-30') && !BD.isGameDay('') && !BD.isGameDay(null));

    // ── 2. the real days ─────────────────────────────────────────────────────
    let fieldDayIsNhlGameDate = 0, storedIsDayPlusOne = 0, createdDayIsStored = 0, fixed = 0, sliceWrong = 0;
    for (const x of NHL70) {
      const day = fieldDayOfInstant(x.start);
      if (day === x.gameDate) fieldDayIsNhlGameDate++;
      if (x.storedBriefDate === plusOne(day)) storedIsDayPlusOne++;
      if (x.createdAt.slice(0, 10) === x.storedBriefDate) createdDayIsStored++;
      const r2 = run({ gameDay: day }, x.createdAt.slice(0, 10));
      if (r2.out === day && r2.out !== x.storedBriefDate) fixed++;
      if (String(x.start).slice(0, 10) !== day) sliceWrong++;
    }
    eq('the NHL fixture has 70 rows', NHL70.length, 70);
    eq('fieldDayOfInstant(start) is the NHL\'s own gameDate for 70 of 70', fieldDayIsNhlGameDate, 70);
    eq('the date the row carries is that day plus one for 70 of 70', storedIsDayPlusOne, 70);
    eq('the date the row carries is the UTC day it was created, 70 of 70 (the old binding)', createdDayIsStored, 70);
    eq('the module turns all 70 into the game\'s day, and none stays as stored', fixed, 70);
    ok(`a UTC slice of the start is the wrong day for some of the 70 (${sliceWrong}), which is why the sites do not use one`, sliceWrong > 0);

    // 5 recaps read from D1 that join by ESPN id and carry a day too late, and one that does not (a control).
    const D1 = [
      // [id, start (ESPN form, UTC), game row date, date the row carries, created_at]
      ['game_recap_nfl_401873105', '2026-12-06T21:25Z', '2026-12-06', '2026-12-07', '2026-12-07 00:31:19'],
      ['game_recap_nba_401937079', '2026-12-09T00:00Z', '2026-12-08', '2026-12-09', '2026-12-09 02:30:46'],
      ['game_recap_nhl_401892905', '2026-12-12T00:00Z', '2026-12-11', '2026-12-12', '2026-12-12 02:46:16'],
      ['game_recap_cfb_401874421', '2026-12-12T17:00Z', '2026-12-12', '2026-12-13', '2026-12-13 10:04:17'],
      ['game_recap_nhl_401892957', '2026-12-19T00:00Z', '2026-12-18', '2026-12-19', '2026-12-19 02:46:24'],
      ['game_recap_nba_401910098', '2026-12-13T20:00Z', '2026-12-13', '2026-12-13', '2026-12-13 22:33:58'],   // control: created before 00:00Z, already the game's day
    ];
    for (const [id, start, gameRowDate, carried, created] of D1) {
      const day = fieldDayOfInstant(start);
      eq(`${id}: fieldDayOfInstant(start) is the game row's date`, day, gameRowDate);
      eq(`${id}: the old binding (UTC day of created_at) is the date the row carried`, created.slice(0, 10), carried);
      eq(`${id}: with gameDay the row carries the game row's date`, run({ gameDay: day }, created.slice(0, 10)).out, gameRowDate);
    }
    eq('the control (created before 00:00Z) is not moved by the fix', run({ gameDay: fieldDayOfInstant(D1[5][1]) }, D1[5][4].slice(0, 10)).out, D1[5][3]);
  } finally {
    console.warn = realWarn;
  }
}

// ── 3. the wiring, by source of src/index.js ────────────────────────────────
function sendBlocks(text) {
  const out = []; const START = 'JOURNALISM_QUEUE.send({';
  let from = 0;
  for (;;) {
    const at = text.indexOf(START, from);
    if (at < 0) break;
    let depth = 0, i = at + START.length - 1;
    for (; i < text.length; i++) { const c = text[i]; if (c === '{') depth++; else if (c === '}') { depth--; if (depth === 0) break; } }
    out.push(text.slice(at, i + 1)); from = i;
  }
  return out;
}
const sites = {};
for (const b of sendBlocks(indexText)) {
  if (!/type:\s+'game-brief'/.test(b)) continue;
  const site = (/promptSite:\s+'([^']+)'/.exec(b) || [])[1] || '(none)';
  sites[site] = b;
}
eq('the game-brief enqueue sites are the five known ones', Object.keys(sites).sort(), ['cron-game', 'game-complete', 'golf-round', 'nhl-final', 'wc-result']);
for (const s of ['wc-result', 'nhl-final', 'cron-game']) ok(`site ${s} sends gameDay`, /\bgameDay:\s/.test(sites[s] || ''));
for (const s of ['game-complete', 'golf-round']) ok(`site ${s} does not send gameDay (named in the CC-CMD, not hidden)`, !/\bgameDay\b/.test(sites[s] || ''));
ok('wc-result sends the Eastern day of the game start', /\bgameDay:\s+_wcGameDay,/.test(sites['wc-result'] || '') && count(indexText, 'const _wcGameDay = fieldDayOfInstant(game.start);') === 1);
ok('nhl-final sends the Eastern day of the game start', /\bgameDay:\s+_nhlGameDay,/.test(sites['nhl-final'] || '') && count(indexText, 'const _nhlGameDay = fieldDayOfInstant(g.start);') === 1);
ok('cron-game sends the field day the loop filtered the scoreboard by', /\bgameDay:\s+dateKey,/.test(sites['cron-game'] || ''));
ok('the two start-derived sites say so when a start cannot be read', count(indexText, '[GAME-DAY]') >= 2);
eq('no other game-brief job sends gameDay as a UTC slice of the instant', count(indexText, 'gameDay: new Date('), 0);

ok("src/index.js imports briefRowDate from './brief-date.js'", count(indexText, "import { briefRowDate } from './brief-date.js';") === 1);
const BD_LINE = "const briefDate = new Date(job.enqueuedAt || Date.now()).toISOString().slice(0, 10);";
ok('the consumer still names the UTC enqueue day once', count(indexText, BD_LINE) === 1);
ok('the consumer asks the module for the briefs row date, from the job and the enqueue day', count(indexText, 'const _briefRowDay = briefRowDate(job, briefDate);') === 1);
ok("the briefs INSERT binds the module's answer in the date position", /`\$\{_jobBriefType\}_\$\{String\(job\.sport \|\| ''\)\.toLowerCase\(\)\}_\$\{job\.eventId\}`,\s+_briefRowDay,\s+_jobBriefType,/.test(indexText));
eq('the figure-window and prompt records keep the UTC enqueue day', count(indexText, 'date: briefDate,'), 2);
eq('no record is bound to the briefs row date', count(indexText, 'date: _briefRowDay'), 0);
{
  const from = indexText.indexOf('const _briefRowDay = briefRowDate(job, briefDate);');
  const prep = from < 0 ? '' : indexText.slice(from, indexText.indexOf('.bind(', from));
  const upsert = /DO UPDATE SET([\s\S]*?)`/.exec(prep)?.[1] || '';
  ok('the upsert found its DO UPDATE clause', upsert.length > 20, prep.slice(0, 120));
  ok('the upsert never rewrites date, so a later job does not move an existing row', upsert.length > 20 && !/\bdate\s*=/.test(upsert), upsert);
}

console.log(failed ? `${failed} of ${total} assertions FAILED` : `ok ${total} assertions`);
console.log(`coverage: ${NHL70.length} NHL rows (the measured population of 70; 38 further nhl: rows are not measured), 6 D1 rows (5 late-dated, 1 same-day control), ${Object.keys(sites).length} game-brief enqueue sites (3 send gameDay, 2 by design do not: game-complete, golf-round)`);
console.log('not covered: the live queue and consumer (nothing here runs them); that a production job carries gameDay (needs a deploy and a game final after 00:00Z); rows already written');
process.exit(failed ? 1 : 0);
