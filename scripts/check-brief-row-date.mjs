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
// and is named here: golf (a round, not a game). The fourth, game-complete, was added on the owner's order of 2026-12-20
// ("Decision 1, option 2"): GameDO sends it no start, only the UTC day of the final transition, so the route asks the archive
// for the game's start by its ESPN id (src/brief-date.js archiveGameDay) and sends the Eastern day of it, or null when the
// archive has none (NHL: the archive row GameDO writes carries no start_time) or its rows disagree. A job without `gameDay`
// keeps the UTC enqueue day, as every job did. The figure-window, prompt and (from 2026-12-21) final-recap records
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
//  2b. THE ARCHIVE LOOKUP (archiveGameDay), run against an in-memory SQLite holding the real columns and rows read from D1 on
//      2026-12-20, with the SQL the route sends: one day, none, ambiguous, unreadable, both tables, the late game.
//  3. THE WIRING, by source of src/index.js: five `game-brief` enqueue sites, `gameDay` at exactly four of them and at
//     the right expression, the consumer's briefs INSERT binds the module's answer, the two records still bind the UTC
//     enqueue day, and the upsert's DO UPDATE never rewrites `date` (so an existing row is not moved by a later job).
//
// COVERAGE, printed with the result (Rule 91): 70 NHL rows (the whole measured population), 6 D1 rows, 5 enqueue sites
// (3 carry gameDay, 2 by design do not). NOT covered, said here: the live queue (nothing here runs the cron or the
// consumer), that a real production job carries gameDay (needs a deploy and a game that ends after 00:00Z), the
// golf site, the 38 `nhl:` rows not measured, that GameDO's archive write has landed when game-complete looks (they are fired
// together, unawaited; the NBA and WNBA schedule rows exist hours earlier, an NHL row does not), and every row already written.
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

// ── 2b. the archive lookup, run against SQLite ─────────────────────────────
// The tables carry the columns the lookup reads (espn_event_id, start_time); the rows are the shapes read from field-archive on
// 2026-12-20. makeD1 is the repo's own in-memory adapter (check-cbb-archive-sql.mjs): prepare(sql).bind(...).all().
if (BD && typeof BD.archiveGameDay === 'function') {
  const { DatabaseSync } = await import('node:sqlite');
  const makeDb = (regular, post) => {
    const db = new DatabaseSync(':memory:');
    for (const t of ['regular_season_games', 'postseason_games']) db.exec(`CREATE TABLE ${t} (id TEXT PRIMARY KEY, sport TEXT, date TEXT, espn_event_id TEXT, start_time TEXT)`);
    let n = 0;
    for (const [t, rows] of [['regular_season_games', regular], ['postseason_games', post]]) for (const [eid, start, date] of rows) db.prepare(`INSERT INTO ${t} (id, sport, date, espn_event_id, start_time) VALUES (?, 'X', ?, ?, ?)`).run(`${t}-${++n}`, date ?? '2026-12-20', eid, start);
    const stmt = (sql, params = []) => ({ bind: (...a) => stmt(sql, a), all: async () => ({ results: db.prepare(sql).all(...params).map(r => ({ ...r })) }) });
    return { prepare: sql => stmt(sql) };
  };
  const ask = async (regular, post, id) => { try { return await BD.archiveGameDay(makeDb(regular, post), id, fieldDayOfInstant); } catch (e) { return { threw: e.message }; } };
  const ONE = d => ({ day: d, reason: 'one' }), NONE = { day: null, reason: 'none' };
  // NBA 401910149 (WSH at BKN): the schedule row carries the start; the row GameDO writes at the final carries none. Same ESPN id.
  eq('an NBA game: the schedule row gives the day, the null-start row is not read', await ask([['401910149', '2026-12-20T20:00Z'], ['401910149', null]], [], '401910149'), ONE('2026-12-20'));
  // NBA 401937079: start 2026-12-09T00:00Z is the 8th in Eastern. A UTC slice says the 9th, which is the day the row carried.
  eq('a game that starts after 00:00Z is the Eastern day before the UTC one', await ask([['401937079', '2026-12-09T00:00Z']], [], '401937079'), ONE('2026-12-08'));
  eq('an NHL game: the archive row has no start_time, so there is no day (the job sends none)', await ask([['2026020576', null]], [], '2026020576'), NONE);
  eq('an id the archive does not hold gives no day', await ask([['401910149', '2026-12-20T20:00Z']], [], '999'), NONE);
  eq('an empty archive gives no day', await ask([], [], '401910149'), NONE);
  eq('WNBA and wnba duplicate rows on one day are one day', await ask([['401857068', '2026-08-02T19:00Z'], ['401857068', '2026-08-02T19:00Z']], [], '401857068'), ONE('2026-08-02'));
  eq('a game held only in postseason_games is found (both tables are read)', await ask([], [['401857186', '2026-12-18T01:30Z']], '401857186'), ONE('2026-12-17'));
  eq('a game in both tables on one day is one day', await ask([['401857187', '2026-12-18T20:00Z']], [['401857187', '2026-12-18T20:00Z']], '401857187'), ONE('2026-12-18'));
  // La Liga 401882849 holds two start times (2026-10-10T12:00Z and 2026-12-09T19:00Z): a reused id. Never pick one.
  eq('an id whose rows are on two Eastern days gives no day', await ask([['401882849', '2026-10-10T12:00Z'], ['401882849', '2026-12-09T19:00Z']], [], '401882849'), { day: null, reason: 'ambiguous' });
  eq('two days across the two tables give no day', await ask([['401882850', '2026-10-10T12:00Z']], [['401882850', '2026-10-11T12:00Z']], '401882850'), { day: null, reason: 'ambiguous' });
  eq('a start that cannot be read gives no day, and says so', await ask([['401882851', 'not a time']], [], '401882851'), { day: null, reason: 'unreadable' });
  eq('one readable start and one unreadable give no day', await ask([['401882852', '2026-12-20T20:00Z'], ['401882852', 'not a time']], [], '401882852'), { day: null, reason: 'unreadable' });
  eq('a number is the same id as its digits', await ask([['401910149', '2026-12-20T20:00Z']], [], 401910149), ONE('2026-12-20'));
  eq('a neighbouring id is not matched (no LIKE)', await ask([['4019101490', '2026-12-20T20:00Z'], ['40191014', '2026-12-20T20:00Z']], [], '401910149'), NONE);
  const thrower = { prepare: () => ({ bind: () => ({ all: async () => { throw new Error('D1_ERROR: x'); } }) }) };
  let threw = null; try { await BD.archiveGameDay(thrower, '1', fieldDayOfInstant); } catch (e) { threw = e.message; }
  ok('a failing read throws to the caller (the route catches it; the helper does not guess)', threw === 'D1_ERROR: x', String(threw));
} else {
  ok('src/brief-date.js exports archiveGameDay', false);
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
for (const s of ['wc-result', 'nhl-final', 'cron-game', 'game-complete']) ok(`site ${s} sends gameDay`, /\bgameDay:\s/.test(sites[s] || ''));
for (const s of ['golf-round']) ok(`site ${s} does not send gameDay (named in the CC-CMD, not hidden)`, !/\bgameDay\b/.test(sites[s] || ''));
ok('game-complete sends the archive\'s answer, not the UTC day of the final', /\bgameDay:\s+_gcGameDay,/.test(sites['game-complete'] || '') && !/\bgameDay:\s+(?:body|date)/.test(sites['game-complete'] || ''));
ok('game-complete asks the archive with fieldDayOfInstant, once', count(indexText, 'archiveGameDay(env.ARCHIVE_DB, gameId, fieldDayOfInstant)') === 1);
{
  const at = indexText.indexOf('archiveGameDay(env.ARCHIVE_DB, gameId, fieldDayOfInstant)');
  const around = at < 0 ? '' : indexText.slice(Math.max(0, at - 260), at + 760);
  ok('the lookup runs only with an archive bound, inside a try that logs and carries on (Rule 5)', /if \(env\.ARCHIVE_DB\) \{\s+try \{[\s\S]*archiveGameDay[\s\S]*\} catch \(e\) \{\s+console\.error\('\[GAME-DAY\] game-complete archive lookup failed \(non-fatal\):', e\.message\);/.test(around), around.slice(0, 200));
  ok('a start that disagrees or cannot be read is warned about by name; none is not', /_gc\.reason === 'ambiguous' \|\| _gc\.reason === 'unreadable'/.test(around) && /\[GAME-DAY\] game-complete \$\{gameId\}/.test(around));
  ok("the lookup's day is what the job sends (it is not discarded)", count(indexText, '_gcGameDay = _gc.day;') === 1);
  ok('the lookup sits before the enqueue it feeds', at > 0 && at < indexText.indexOf("promptSite:  'game-complete'"));
}
ok('wc-result sends the Eastern day of the game start', /\bgameDay:\s+_wcGameDay,/.test(sites['wc-result'] || '') && count(indexText, 'const _wcGameDay = fieldDayOfInstant(game.start);') === 1);
ok('nhl-final sends the Eastern day of the game start', /\bgameDay:\s+_nhlGameDay,/.test(sites['nhl-final'] || '') && count(indexText, 'const _nhlGameDay = fieldDayOfInstant(g.start);') === 1);
ok('cron-game sends the field day the loop filtered the scoreboard by', /\bgameDay:\s+dateKey,/.test(sites['cron-game'] || ''));
ok('the two start-derived sites say so when a start cannot be read', count(indexText, '[GAME-DAY] WC26') + count(indexText, '[GAME-DAY] NHL final') === 2);
eq('no other game-brief job sends gameDay as a UTC slice of the instant', count(indexText, 'gameDay: new Date('), 0);

ok("src/index.js imports briefRowDate and archiveGameDay from './brief-date.js'", count(indexText, "import { briefRowDate, archiveGameDay } from './brief-date.js';") === 1);
const BD_LINE = "const briefDate = new Date(job.enqueuedAt || Date.now()).toISOString().slice(0, 10);";
ok('the consumer still names the UTC enqueue day once', count(indexText, BD_LINE) === 1);
ok('the consumer asks the module for the briefs row date, from the job and the enqueue day', count(indexText, 'const _briefRowDay = briefRowDate(job, briefDate);') === 1);
ok("the briefs INSERT binds the module's answer in the date position", /`\$\{_jobBriefType\}_\$\{String\(job\.sport \|\| ''\)\.toLowerCase\(\)\}_\$\{job\.eventId\}`,\s+_briefRowDay,\s+_jobBriefType,/.test(indexText));
eq('the figure-window, prompt and final-recap records keep the UTC enqueue day', count(indexText, 'date: briefDate,'), 3);
eq('no record is bound to the briefs row date', count(indexText, 'date: _briefRowDay'), 0);
{
  const from = indexText.indexOf('const _briefRowDay = briefRowDate(job, briefDate);');
  const prep = from < 0 ? '' : indexText.slice(from, indexText.indexOf('.bind(', from));
  const upsert = /DO UPDATE SET([\s\S]*?)`/.exec(prep)?.[1] || '';
  ok('the upsert found its DO UPDATE clause', upsert.length > 20, prep.slice(0, 120));
  ok('the upsert never rewrites date, so a later job does not move an existing row', upsert.length > 20 && !/\bdate\s*=/.test(upsert), upsert);
}

// ── 4. the preview (pre_game) writers, which do not go through the queue ─────
// Both insert the row themselves, from the scoreboard event, and both dated it with a UTC slice of the start, so a 7pm
// Eastern tip was stored under the next day. Measured 2026-12-23 on field-archive: the 15 NBA previews written that day
// for that day's games were all dated 2026-12-24.
const PREVIEW_CASES = [
  ['7pm ET, winter', '2026-12-24T00:00Z', '2026-12-23'],
  ['10:30pm ET, winter', '2026-12-24T03:30Z', '2026-12-23'],
  ['1pm ET', '2026-12-23T18:00Z', '2026-12-23'],
  ['11:30pm ET, summer time', '2027-07-02T03:30Z', '2027-07-01'],
  ['time not set (midnight ET)', '2026-12-27T05:00Z', '2026-12-27'],
];
for (const [writer, expression] of [['urgent', /const _pgDateStr = (.+);\n/g], ['batched', /broadcast, gameLine, dateStr: (.+) \}\);\n/g]]) {
  const found = [...indexText.matchAll(expression)];
  eq(`the ${writer} preview writer's date expression is found once`, found.length, 1);
  const dayOf = ev => { try { return new Function('ev', 'fieldDayOfInstant', `return (${found[0][1]});`)(ev, fieldDayOfInstant); } catch (e) { return `threw ${e.message}`; } };
  for (const [label, start, want] of PREVIEW_CASES) eq(`${writer} preview, ${label}: ${start} is ${want}`, dayOf({ date: start }), want);
  ok(`${writer} preview: an event with no date still gets a day`, /^\d{4}-\d{2}-\d{2}$/.test(String(dayOf({}))));
}
eq('src/index.js inserts pre_game rows in those two places only', count(indexText, "VALUES (?, ?, 'pre_game',"), 2);
ok('the urgent insert binds its day in the date position', /`pre_game_\$\{_pgArchRow\.id\}`,\s+_pgDateStr,/.test(indexText.replace(/^\s*\/\/.*\n/gm, '')));
ok('the batched insert binds its day in the date position', indexText.includes('.bind(`pre_game_${g.rowId}`, g.dateStr,'));

console.log(failed ? `${failed} of ${total} assertions FAILED` : `ok ${total} assertions`);
console.log(`coverage: ${NHL70.length} NHL rows (the measured population of 70; 38 further nhl: rows are not measured), 6 D1 rows (5 late-dated, 1 same-day control), ${Object.keys(sites).length} game-brief enqueue sites (4 send gameDay, 1 by design does not: golf-round), 15 archive-lookup cases run against SQLite (a late NBA game, an NHL row with no start, a reused id, both tables, an unreadable start)`);
console.log('not covered: the live queue and consumer (nothing here runs them); that a production job carries gameDay (needs a deploy and a game final after 00:00Z); that the archive row exists when game-complete looks (GameDO fires the archive write and this route unawaited, at once); the golf site; rows already written');
process.exit(failed ? 1 : 0);
