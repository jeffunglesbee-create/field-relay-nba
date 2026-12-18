#!/usr/bin/env node
// The figure-window record (CC-CMD-2026-08-23-finality-dimension, ask A3 stage 2) does what it says and only that.
//
// WHAT IT IS. For each briefs row the game-brief queue consumer writes, one INSERT-only row in figure_window_records:
// the text judged, the leaders the prompt carried and a verdict per count figure (src/figure-window.js). It exists to
// answer, on live data and at the one moment both sides are in hand, whether a brief keeps the window ("this season"
// or "tonight") the prompt put on a leader's number. Stage 1 could only read the last brief a game kept.
//
// WHAT THIS CHECKS, by running the code and not by reading it (Rule 89):
//  1. THE PROMPT LINE DID NOT MOVE. scripts/fixtures/game-line-leaders-golden.json holds the lines the UNCHANGED
//     buildGameLine (8d3a7ba) wrote for 48 real scoreboard events (NBA and NHL, 2026-12-16..18, pre, in play and post).
//     The refactored function must reproduce every one byte for byte, the structured leaders must be what was rendered,
//     and `leaders.text` must be a substring of the line the model reads.
//  2. THE JUDGE. A table of constructed sentences against REAL leaders from those events, each with the verdict the
//     rule gives and the mislabel count; the ported pairing functions (windows, records, clauses, accents, averages).
//  3. THE SQL, on a real engine (node:sqlite) behind a D1-shaped adapter: the DDL, the INSERT, the read. A second write
//     for the same game ADDS a row and leaves the first byte for byte; the INSERT has as many binds as columns; the
//     read prints its denominator and its filters work.
//  4. INSERT-ONLY, by source: no UPDATE, DELETE, REPLACE or ON CONFLICT in the module's SQL, and no other file names the
//     table.
//  5. THE WIRING, by source of src/index.js: the enqueue site derives the line from buildGameLineParts and forwards
//     `leaders`; the consumer awaits the record inside its own try/catch, after the briefs INSERT, with the same id
//     expression, the text it just stored and `job.leaders`; the read route exists and returns the module's status.
//
// COVERAGE, printed with the result (Rule 91): 48 events and their states, the judge cases, the SQL rounds and the
// wiring sites. NOT covered, said here: the live queue (nothing here runs the cron or the consumer), any sport other
// than NBA and NHL, NBA in-play category labels (none were live at the 2026-12-18 read), and how many of stage 1's
// 33 mislabels the prompt line would have caught (the prompt was not stored).
//
// Flags (used by scripts/mutate-figure-window-record.mjs, which runs this against broken copies):
//   --src <dir>  directory holding game-line.js, figure-window.js and index.js (default src)   --fail-fast
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const argv = process.argv.slice(2);
const flag = n => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const FAIL_FAST = argv.includes('--fail-fast');
const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(flag('--src') || path.join(here, '..', 'src'));
const REAL_SRC = path.join(here, '..', 'src');
const GOLDEN = JSON.parse(readFileSync(path.join(here, 'fixtures', 'game-line-leaders-golden.json'), 'utf8'));

let total = 0, failed = 0;
const ok = (name, cond, detail = '') => {
  total++;
  if (!cond) { failed++; console.log(`FAIL ${name}${detail ? `\n       ${detail}` : ''}`); if (FAIL_FAST) process.exit(1); }
};
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}\n       want ${JSON.stringify(want)}`);

const GL = await import(pathToFileURL(path.join(SRC, 'game-line.js')).href);
const FW = await import(pathToFileURL(path.join(SRC, 'figure-window.js')).href);
const indexText = readFileSync(path.join(SRC, 'index.js'), 'utf8');
const fwText = readFileSync(path.join(SRC, 'figure-window.js'), 'utf8');

// ── 1. the prompt line did not move ────────────────────────────────────────────────────────────────────────
const states = {}; const bySport = {};
GOLDEN.events.forEach((x, i) => {
  const league = x.league.toUpperCase();
  const st = x.event.competitions[0].status.type.state;
  states[st] = (states[st] ?? 0) + 1; bySport[league] = (bySport[league] ?? 0) + 1;
  const got = GL.buildGameLine(x.event, league);
  ok(`golden line ${i} (${league} ${st}) is byte-identical to what 8d3a7ba wrote`, got === GOLDEN.lines[i], `got  ${got}\n       want ${GOLDEN.lines[i]}`);
  const p = GL.buildGameLineParts(x.event, league);
  ok(`parts ${i}: line is buildGameLine`, p.line === got);
  ok(`parts ${i}: leaders.text is inside the line the model reads`, p.leaders !== null && p.line.includes(p.leaders.text));
  ok(`parts ${i}: leaders.text is what the groups render to`, p.leaders.text === `${p.leaders.window} leaders: ${GL.renderLeaderGroups(p.leaders.groups).join(' · ')}`);
  ok(`parts ${i}: window is Season exactly when the game has not started`, p.leaders.window === (st === 'pre' ? 'Season' : 'Game'));
});
eq('golden coverage: 48 events', GOLDEN.events.length, 48);
eq('golden coverage: NBA and NHL both present', Object.keys(bySport).sort(), ['NBA', 'NHL']);
ok('golden coverage: pre and post both present (in play is NHL only)', states.pre > 0 && states.post > 0 && states.in > 0, JSON.stringify(states));

// hand-made events: the cases the capture cannot show
const mk = (leaders, over = {}) => ({
  id: '1', competitions: [{
    status: { type: { state: 'post', description: 'Final' } },
    competitors: [
      { homeAway: 'home', score: '3', team: { abbreviation: 'NYR', shortDisplayName: 'Rangers' }, leaders: leaders.home },
      { homeAway: 'away', score: '2', team: { abbreviation: 'PHI', shortDisplayName: 'Flyers' }, leaders: leaders.away },
    ], ...over,
  }],
});
const lg = (cat, name, value) => ({ shortDisplayName: cat, leaders: [{ displayValue: value, athlete: { displayName: name } }] });
const none = mk({ home: [], away: [] });
eq('no leaders: leaders is null', GL.buildGameLineParts(none, 'NHL').leaders, null);
ok('no leaders: the line has no leaders segment', !/leaders:/.test(GL.buildGameLine(none, 'NHL')));
eq('no competition: buildGameLine is null, not an empty string', GL.buildGameLine({}, 'NHL'), null);
eq('no competition: buildGameLineParts is null', GL.buildGameLineParts({}, 'NHL'), null);
const odd = mk({ home: [lg('Goals', 'Adam Fox', '1'), { shortDisplayName: 'Assists', leaders: [{ displayValue: '', athlete: { displayName: 'No Value' } }] }, { shortDisplayName: 'Points', leaders: [{ displayValue: '3', athlete: {} }] }], away: [lg('Goals', 'Travis Konecny', '2')] });
const oddParts = GL.buildGameLineParts(odd, 'NHL').leaders;
eq('a leader with no value or no name is not rendered', oddParts.groups.map(g => g.items.map(i => i.player)), [['Travis Konecny'], ['Adam Fox']]);
eq('the group label is the abbreviation, not the display name', oddParts.groups.map(g => g.abbr), ['PHI', 'NYR']);
eq('only the first three categories of a team are read', GL.buildGameLineParts(mk({ home: [lg('Goals', 'A One', '1'), lg('Assists', 'B Two', '1'), lg('Points', 'C Three', '1'), lg('Shots', 'D Four', '9')], away: [] }), 'NHL').leaders.groups[0].items.map(i => i.player), ['A One', 'B Two', 'C Three']);
eq('the item is "Name value Category", trimmed', GL.renderLeaderItem({ player: 'Adam Fox', value: '1', cat: 'Goals' }), 'Adam Fox 1 Goals');
eq('an item with no category has no trailing space', GL.renderLeaderItem({ player: 'Adam Fox', value: '1', cat: '' }), 'Adam Fox 1');

// ── 2. the judge ──────────────────────────────────────────────────────────────────────────────────────────
const pickEvent = (league, state, needle) => GOLDEN.events.find(x => x.league === league && x.event.competitions[0].status.type.state === state && GL.buildGameLine(x.event, league.toUpperCase()).includes(needle));
const leadersOf = (league, state, needle) => GL.buildGameLineParts(pickEvent(league, state, needle).event, league.toUpperCase()).leaders;
const NHL_POST = leadersOf('nhl', 'post', 'Mason McTavish 2 Goals');   // Game: STL McTavish 2 Goals, Suter 2 Assists, McTavish 2 Points; BOS Kuraly 1 Goals ...
const NHL_PRE = leadersOf('nhl', 'pre', 'Alexis Lafreniere 14 Goals'); // Season: NYR Lafreniere 14 Goals, Fox 33 Assists, Fox 36 Points; NSH Stamkos 18 Goals ...
const NBA_POST = leadersOf('nba', 'post', 'Deni Avdija 22 Pts');       // Game: POR Avdija 22 Pts, Avdija 10 Reb, Morant 13 Ast
const NBA_PRE = leadersOf('nba', 'pre', 'Brandon Miller 19.7 PPG');    // Season: averages only (PPG, RPG, APG)
eq('real leaders: NHL post is a Game line', NHL_POST.window, 'Game');
eq('real leaders: NHL pre is a Season line', NHL_PRE.window, 'Season');
const accent = { window: 'Game', groups: [{ abbr: 'DEN', items: [{ player: 'Nikola Jokić', value: '30', cat: 'Pts' }] }] };
const twins = { window: 'Game', groups: [{ abbr: 'A', items: [{ player: 'John Smith', value: '2', cat: 'Goals' }] }, { abbr: 'B', items: [{ player: 'Mike Smith', value: '2', cat: 'Goals' }] }] };
const K = (...v) => v; // verdict lists, for the table
const CASES = [
  // [name, text, sport, leaders, expected verdicts in order, expected n_mislabel]
  ['game leader named with a season window (the stage 1 shape)', 'Mason McTavish scored 2 goals this season as St. Louis won.', 'NHL', NHL_POST, K('GAME-LEADER-WITH-SEASON-WINDOW'), 1],
  ['"on the year" is a season window', 'Mason McTavish has 2 goals on the year.', 'NHL', NHL_POST, K('GAME-LEADER-WITH-SEASON-WINDOW'), 1],
  ['"this year" is a season window', 'Mason McTavish has 2 goals this year.', 'NHL', NHL_POST, K('GAME-LEADER-WITH-SEASON-WINDOW'), 1],
  ['game leader with a game window is not a mislabel', 'McTavish had 2 goals tonight and Pius Suter 2 assists tonight.', 'NHL', NHL_POST, K('GAME-LEADER-GAME-WINDOW', 'GAME-LEADER-GAME-WINDOW'), 0],
  ['a period phrase is a game window', 'McTavish scored 2 goals in the second period.', 'NHL', NHL_POST, K('GAME-LEADER-GAME-WINDOW'), 0],
  ['a game leader with no window word', 'Sean Kuraly scored 1 goal.', 'NHL', NHL_POST, K('LEADER-NO-WINDOW'), 0],
  ['a value that is not the leader value', 'McTavish has 14 goals this season.', 'NHL', NHL_POST, K('VALUE-DIFFERS'), 0],
  ['a near value is not the leader value (3 against 2)', 'McTavish scored 3 goals tonight.', 'NHL', NHL_POST, K('VALUE-DIFFERS'), 0],
  ['a figure with no leader named before it', 'The Blues got 2 goals from the top line.', 'NHL', NHL_POST, K('NO-LEADER-NAMED'), 0],
  ['a leader named AFTER the figure does not own it', 'Two goals tonight, 2 goals for McTavish.', 'NHL', NHL_POST, K('NO-LEADER-NAMED'), 0],
  ['a leader named for a category the line does not carry', 'Sean Kuraly had 4 assists tonight.', 'NHL', NHL_POST, K('LEADER-OTHER-CATEGORY'), 0],
  ['NHL "Points" is a point figure', 'McTavish had 2 points this season.', 'NHL', NHL_POST, K('GAME-LEADER-WITH-SEASON-WINDOW'), 1],
  ['season leader with a season window', 'Alexis Lafreniere has 14 goals this season.', 'NHL', NHL_PRE, K('SEASON-LEADER-SEASON-WINDOW'), 0],
  ['season leader with a game window (the reverse mislabel)', 'Alexis Lafreniere scored 14 goals tonight.', 'NHL', NHL_PRE, K('SEASON-LEADER-WITH-GAME-WINDOW'), 1],
  ['two figures of one leader in one clause', 'Adam Fox, with 33 assists and 36 points on the year, leads the Rangers.', 'NHL', NHL_PRE, K('SEASON-LEADER-SEASON-WINDOW', 'SEASON-LEADER-SEASON-WINDOW'), 0],
  ['NBA after the game: both figures take the following window', 'Deni Avdija posted 22 points and 10 rebounds this season.', 'NBA', NBA_POST, K('GAME-LEADER-WITH-SEASON-WINDOW', 'GAME-LEADER-WITH-SEASON-WINDOW'), 2],
  ['NBA after the game, tonight', 'Deni Avdija posted 22 points and 10 rebounds tonight, and Ja Morant 13 assists.', 'NBA', NBA_POST, K('GAME-LEADER-GAME-WINDOW', 'GAME-LEADER-GAME-WINDOW', 'LEADER-NO-WINDOW'), 0],
  ['NBA pre-game leaders are averages: a count figure is not judged against them', 'Brandon Miller has 19 points this season.', 'NBA', NBA_PRE, K('LEADER-OTHER-CATEGORY'), 0],
  ['an average is never a count figure', 'Deni Avdija averages 22 points per game this season.', 'NBA', NBA_POST, K('AVERAGE'), 0],
  ['a decimal is not a count figure', 'Brandon Miller averages 19.7 points this season.', 'NBA', NBA_PRE, K(), 0],
  ['a window that dates a record does not date the figure beside it', 'Mason McTavish scored 2 goals for the 24-7-4 record this season.', 'NHL', NHL_POST, K('LEADER-NO-WINDOW'), 0],
  ['the figure takes the window of its own clause, not a later clause', 'Mason McTavish scored 2 goals, and the Blues have won 5 times this season.', 'NHL', NHL_POST, K('LEADER-NO-WINDOW'), 0],
  ['an accent does not matter', 'Jokic had 30 points this season.', 'NBA', accent, K('GAME-LEADER-WITH-SEASON-WINDOW'), 1],
  ['two leaders with one surname are ambiguous, not guessed', 'Smith scored 2 goals tonight.', 'NHL', twins, K('AMBIGUOUS-PLAYER'), 0],
  ['no leaders line on an NBA or NHL job: windows are recorded, nothing is compared', 'Deni Avdija posted 22 points this season and 10 rebounds tonight.', 'NBA', null, K('NO-COMPARATOR', 'NO-COMPARATOR'), 0],
];
for (const [name, text, sport, leaders, want, mis] of CASES) {
  const j = FW.judgeBrief({ text, sport, leaders });
  eq(`judge: ${name} (verdicts)`, j.figures.map(f => f.verdict), want);
  eq(`judge: ${name} (mislabels)`, j.n_mislabel, mis);
  eq(`judge: ${name} (n_figures matches)`, j.n_figures, want.length);
}
const nc = FW.judgeBrief({ text: 'Deni Avdija posted 22 points this season and 10 rebounds tonight.', sport: 'NBA', leaders: null });
eq('no comparator: the windows are still recorded', nc.figures.map(f => f.window), ['THIS_SEASON', 'GAME']);
eq('no comparator: coverage', [nc.coverage, nc.leaders_window, nc.items_total, nc.items_counted], ['no-comparator', null, 0, 0]);
const cmp = FW.judgeBrief({ text: 'x', sport: 'NHL', leaders: NHL_POST });
eq('compared: coverage and the items counted of the real line', [cmp.coverage, cmp.leaders_window, cmp.items_total, cmp.items_counted], ['compared', 'Game', 6, 6]);
const pre = FW.judgeBrief({ text: 'x', sport: 'NBA', leaders: NBA_PRE });
eq('NBA pre-game: six items in the line, none counted (all averages)', [pre.items_total, pre.items_counted], [6, 0]);
const soccer = FW.judgeBrief({ text: 'Foo scored 2 goals this season.', sport: 'EPL', leaders: null });
eq('another sport is not judged and has no figures', [soccer.coverage, soccer.figures, soccer.n_figures], ['sport-not-judged', [], 0]);
const soccerWithLeaders = FW.judgeBrief({ text: 'Foo scored 2 goals this season.', sport: 'MLB', leaders: NHL_POST });
eq('another sport is not judged even if a line was carried', soccerWithLeaders.coverage, 'sport-not-judged');
let threw = null; try { FW.judgeBrief({ text: 'x', sport: 'NHL', leaders: { window: 'Sometime', groups: [] } }); } catch (e) { threw = e.message; }
ok('a leaders line that names neither window is a defect, not a guess', threw !== null && /Season' or 'Game/.test(threw), String(threw));
ok('every verdict the judge returns is a listed verdict', CASES.every(c => FW.judgeBrief({ text: c[1], sport: c[2], leaders: c[3] }).figures.every(f => FW.VERDICTS.includes(f.verdict))));
eq('the two mislabel verdicts', [...FW.MISLABEL_VERDICTS].sort(), ['GAME-LEADER-WITH-SEASON-WINDOW', 'SEASON-LEADER-WITH-GAME-WINDOW']);
eq('judged sports', FW.JUDGED_SPORTS, ['NBA', 'NHL']);
eq('the units that count, and no average label among them', Object.keys(FW.UNIT_OF_CAT).sort(), ['assists', 'ast', 'goals', 'points', 'pts', 'reb']);

// ── 3. the SQL, on a real engine ────────────────────────────────────────────────────────────────────────────
const d1 = () => {
  const db = new DatabaseSync(':memory:');
  const wrap = (sql, args = []) => ({
    run: async () => { const r = db.prepare(sql).run(...args); return { success: true, meta: { changes: Number(r.changes) } }; },
    all: async () => ({ results: db.prepare(sql).all(...args).map(r => ({ ...r })) }),
    first: async () => { const r = db.prepare(sql).get(...args); return r ? { ...r } : null; },
  });
  return { db, prepare: sql => ({ ...wrap(sql), bind: (...args) => wrap(sql, args) }) };
};
const env = { ARCHIVE_DB: d1() };
const rec = (over = {}) => ({ briefId: 'game_live_nhl_1', date: '2026-12-18', gameId: '1', sport: 'NHL', briefType: 'game_live', jobId: 'job-1', cycleId: 'c1', text: 'Mason McTavish scored 2 goals this season.', leaders: NHL_POST, ...over });
const j1 = await FW.writeFigureWindowRecord(env, rec());
eq('write returns the judged record', [j1.coverage, j1.n_mislabel], ['compared', 1]);
const row1 = env.ARCHIVE_DB.db.prepare('SELECT * FROM figure_window_records WHERE id = 1').get();
eq('row 1: identity columns land in the columns they name', [row1.date, row1.brief_id, row1.game_id, row1.sport, row1.brief_type, row1.job_id, row1.cycle_id], ['2026-12-18', 'game_live_nhl_1', '1', 'NHL', 'game_live', 'job-1', 'c1']);
eq('row 1: rules version, coverage, window, counts', [row1.rules_version, row1.coverage, row1.leaders_window, row1.items_total, row1.items_counted, row1.n_figures, row1.n_mislabel], [FW.FIGURE_WINDOW_RULES_VERSION, 'compared', 'Game', 6, 6, 1, 1]);
eq('row 1: the text judged is kept', row1.brief_text, 'Mason McTavish scored 2 goals this season.');
eq('row 1: the leaders it was judged against are kept', JSON.parse(row1.leaders_json), JSON.parse(JSON.stringify(NHL_POST)));
eq('row 1: the verdict is kept', JSON.parse(row1.figures_json)[0].verdict, 'GAME-LEADER-WITH-SEASON-WINDOW');
ok('row 1: recorded_at is set by the table', /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(row1.recorded_at), String(row1.recorded_at));
const before = JSON.stringify(row1);
await FW.writeFigureWindowRecord(env, rec({ text: 'Mason McTavish scored 2 goals tonight.', jobId: 'job-2' }));   // the SAME game, a later cycle
await FW.writeFigureWindowRecord(env, rec({ briefId: 'game_live_nba_9', gameId: '9', sport: 'NBA', jobId: 'job-3', text: 'Deni Avdija posted 22 points tonight.', leaders: null }));
await FW.writeFigureWindowRecord(env, rec({ briefId: 'game_recap_epl_7', gameId: '7', sport: 'EPL', briefType: 'game_recap', jobId: 'job-4', text: 'A 2-1 win.', leaders: null }));
await FW.writeFigureWindowRecord(env, rec({ date: '2026-12-19', briefId: 'game_recap_nhl_5', gameId: '5', jobId: 'job-5', briefType: 'game_recap', text: 'Alexis Lafreniere scored 14 goals tonight.', leaders: NHL_PRE }));
eq('a later write for the same game ADDS a row', env.ARCHIVE_DB.db.prepare("SELECT COUNT(*) AS n FROM figure_window_records WHERE brief_id = 'game_live_nhl_1'").get().n, 2);
eq('and leaves the first row byte for byte', JSON.stringify(env.ARCHIVE_DB.db.prepare('SELECT * FROM figure_window_records WHERE id = 1').get()), before);
eq('five writes, five rows, ids 1 to 5 in write order', env.ARCHIVE_DB.db.prepare('SELECT id FROM figure_window_records ORDER BY id').all().map(r => r.id), [1, 2, 3, 4, 5]);
eq('no leaders: the column is NULL, not the text "null"', env.ARCHIVE_DB.db.prepare('SELECT leaders_json, leaders_window FROM figure_window_records WHERE id = 3').get(), { leaders_json: null, leaders_window: null });
eq('another sport: a row with no figures', env.ARCHIVE_DB.db.prepare('SELECT coverage, n_figures, figures_json FROM figure_window_records WHERE id = 4').get(), { coverage: 'sport-not-judged', n_figures: 0, figures_json: '[]' });
const insertCols = /\(([^)]*)\)\s*VALUES\s*\(([^)]*)\)/.exec(FW.FIGURE_WINDOW_INSERT);
ok('the INSERT has as many placeholders as columns', insertCols && insertCols[1].split(',').length === insertCols[2].split(',').length && insertCols[2].split(',').length === 17, insertCols ? `${insertCols[1].split(',').length} columns, ${insertCols[2].split(',').length} placeholders` : 'no match');
eq('the table has every column the INSERT names plus id and recorded_at', env.ARCHIVE_DB.db.prepare('PRAGMA table_info(figure_window_records)').all().map(c => c.name).length, 19);
await FW.ensureFigureWindowTable(env); await FW.ensureFigureWindowTable(env);
ok('ensure is idempotent', true);
const env2 = { ARCHIVE_DB: d1() };
await FW.ensureFigureWindowTable(env2);
eq('a second D1 binding gets its own table', env2.ARCHIVE_DB.db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'figure_window_records'").get().n, 1);
eq('and its indexes', env2.ARCHIVE_DB.db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'index' AND name LIKE 'idx_figure_window_records_%'").get().n, 2);
eq('write with no ARCHIVE_DB does nothing', await FW.writeFigureWindowRecord({}, rec()), null);

// the read
const all = (await FW.readFigureWindowRecords(env, {})).body;
eq('read: the denominator is every row', all.coverage, { rows: 5, compared: 3, no_comparator: 1, sport_not_judged: 1, figures: 4, mislabels: 2 });
ok('read: says what it covers', /game-brief queue consumer/.test(all.covers) && /sport-not-judged/.test(all.covers));
eq('read: rows in write order, with the parsed figures and leaders', [all.results.map(r => r.id), all.results[0].figures[0].verdict, all.results[0].leaders.window, all.results[2].leaders], [[1, 2, 3, 4, 5], 'GAME-LEADER-WITH-SEASON-WINDOW', 'Game', null]);
eq('read: the date filter moves the denominator', (await FW.readFigureWindowRecords(env, { date: '2026-12-19' })).body.coverage, { rows: 1, compared: 1, no_comparator: 0, sport_not_judged: 0, figures: 1, mislabels: 1 });
eq('read: the sport filter', (await FW.readFigureWindowRecords(env, { sport: 'NBA' })).body.results.map(r => r.id), [3]);
eq('read: the coverage filter', (await FW.readFigureWindowRecords(env, { coverage: 'sport-not-judged' })).body.results.map(r => r.id), [4]);
eq('read: the coverage filter, no-comparator', (await FW.readFigureWindowRecords(env, { coverage: 'no-comparator' })).body.results.map(r => r.id), [3]);
eq('read: the coverage filter, compared', (await FW.readFigureWindowRecords(env, { coverage: 'compared' })).body.results.map(r => r.id), [1, 2, 5]);
const fresh = (await FW.readFigureWindowRecords({ ARCHIVE_DB: d1() }, {}));
eq('read: a database that was never written answers rows 0, not an error', [fresh.status, fresh.body.coverage.rows, fresh.body.results], [200, 0, []]);
const page = (await FW.readFigureWindowRecords(env, { limit: 2, offset: 0 })).body;
eq('read: a page of 2 says there is more, and the total is the whole', [page.count, page.total, page.hasMore, page.results.map(r => r.id)], [2, 5, true, [1, 2]]);
const last = (await FW.readFigureWindowRecords(env, { limit: 2, offset: 4 })).body;
eq('read: the last page says there is no more', [last.count, last.hasMore, last.results.map(r => r.id)], [1, false, [5]]);
eq('read: a limit above 200 is 200', (await FW.readFigureWindowRecords(env, { limit: 9999 })).body.count, 5);
eq('read: a bad date is a 400', (await FW.readFigureWindowRecords(env, { date: '12/18/2026' })).status, 400);
eq('read: a bad coverage is a 400', (await FW.readFigureWindowRecords(env, { coverage: 'everything' })).status, 400);
eq('read: an empty day has a denominator of zero, not an error', (await FW.readFigureWindowRecords(env, { date: '2026-01-01' })).body.coverage.rows, 0);
const before2 = JSON.stringify(env.ARCHIVE_DB.db.prepare('SELECT * FROM figure_window_records ORDER BY id').all());
await FW.readFigureWindowRecords(env, {});
eq('a read changes no row', JSON.stringify(env.ARCHIVE_DB.db.prepare('SELECT * FROM figure_window_records ORDER BY id').all()), before2);

// ── 4. insert-only, by source ─────────────────────────────────────────────────────────────────────────────
const code = fwText.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '');
for (const bad of ['ON CONFLICT', 'OR REPLACE', 'OR IGNORE', 'UPDATE ', 'DELETE ', 'DROP ', 'REPLACE INTO', 'TRUNCATE']) {
  ok(`the module's SQL has no ${bad}`, !code.includes(bad), bad);
}
ok('the module writes with exactly one statement: the INSERT', (code.match(/INSERT INTO/g) || []).length === 1, String((code.match(/INSERT INTO/g) || []).length));
const otherFiles = readdirSync(REAL_SRC).filter(f => f.endsWith('.js') && !['figure-window.js', 'index.js', 'game-line.js'].includes(f));
const namesTable = otherFiles.filter(f => readFileSync(path.join(REAL_SRC, f), 'latin1').includes('figure_window_records'));
eq('no other src file names the table', namesTable, []);
ok('index.js does not name the table (the module owns the SQL)', !indexText.includes('figure_window_records'));

// ── 5. the wiring, by source ─────────────────────────────────────────────────────────────────────────────
const once = (name, needle) => { const n = indexText.split(needle).length - 1; ok(`${name} (occurs ${n} times, want 1)`, n === 1, needle.slice(0, 90)); return indexText.indexOf(needle); };
ok('index.js imports buildGameLineParts from game-line.js', /import \{[^}]*\bbuildGameLineParts\b[^}]*\} from '\.\/game-line\.js'/.test(indexText));
ok('index.js imports the writer and the reader from figure-window.js', /import \{[^}]*\bwriteFigureWindowRecord\b[^}]*\breadFigureWindowRecords\b[^}]*\} from '\.\/figure-window\.js'/.test(indexText));
const aParts = once('the enqueue site takes the line and the leaders from one call', 'const _gameParts = buildGameLineParts(ev, label);');
once('the line IS the parts line', 'const _baseGameLine = _gameParts?.line ?? null;');
once('the game-brief prompt shows that line', '`Game data: ${gameLine}`,\n              _cronDebriefBlock,');
const aSend = once('the job forwards the leaders it rendered', 'leaders:    _gameParts.leaders,');
const sendOpen = indexText.lastIndexOf('JOURNALISM_QUEUE.send({', aSend);
const sendBody = indexText.slice(sendOpen, aSend);
ok("the leaders field sits in the game-brief job (no earlier send's end between them)", sendOpen > aParts && /type:\s+'game-brief'/.test(sendBody) && !/\n\s*\}\);/.test(sendBody), sendBody.slice(0, 120));
ok('the job still carries the prompt and the final flag', /prompt:\s+gamePrompt,/.test(indexText.slice(aSend, aSend + 400)) && /isFinal:\s+!!comp\.status\?\.type\?\.completed/.test(sendBody));
const aRec = once('the consumer awaits the record', 'await writeFigureWindowRecord(env, {');
const recEnd = indexText.indexOf('\n                  });', aRec);
const recBody = indexText.slice(aRec, recEnd);
const insertAt = indexText.lastIndexOf('INSERT INTO briefs', aRec);
const insertRun = indexText.indexOf(').run();', insertAt);
ok('the record is written after the consumer\'s briefs INSERT has run', insertAt > 0 && insertRun > insertAt && insertRun < aRec, `${insertAt} ${insertRun} ${aRec}`);
ok('and nothing but whitespace-and-comments separates the two', !/await |\.run\(\)|INSERT|UPDATE/.test(indexText.slice(insertRun + 8, aRec).replace(/\/\/.*$/gm, '')), indexText.slice(insertRun, aRec).slice(0, 80));
ok('the consumer\'s briefs INSERT is the one before it (the archive write that logs "archive write failed")', indexText.indexOf('[JOURNALISM-QUEUE] archive write failed:', aRec) > aRec);
const tryAt = indexText.lastIndexOf('try {', aRec);
ok('the record is inside its own try', tryAt > insertRun && !/\}\s*catch/.test(indexText.slice(tryAt, aRec)), indexText.slice(tryAt, aRec).slice(0, 80));
const afterRec = indexText.slice(recEnd + '\n                  });'.length);
ok('and its own catch logs the failure', /^\s*\} catch \(e\) \{\s*console\.error\("\[JOURNALISM-QUEUE\] figure-window record failed:", e\.message\);/.test(afterRec), afterRec.slice(0, 200));
const catchBody = indexText.slice(recEnd, indexText.indexOf('[JOURNALISM-QUEUE] archive write failed:', aRec));
ok('the catch does not throw', !/\bthrow\b/.test(catchBody.slice(0, catchBody.indexOf('journalism:last-figure-window-error') + 400)), catchBody.slice(0, 120));
ok('and writes its own telemetry key, not the briefs one', /journalism:last-figure-window-error/.test(catchBody));
ok('the record is given the text just stored', /text:\s+finalText,/.test(recBody), recBody);
ok('the record is given the job\'s leaders', /leaders:\s+job\.leaders \?\? null,/.test(recBody), recBody);
const ID = '`${_jobBriefType}_${String(job.sport || \'\').toLowerCase()}_${job.eventId}`';
const idRecord = recBody.includes(`briefId: ${ID},`);
const idInsert = indexText.slice(insertAt, aRec).includes(ID);
ok('the record names the same briefs row as the INSERT just written (the same id expression in both)', idRecord && idInsert, `record ${idRecord} insert ${idInsert}`);
ok('the record carries the date, the game, the sport, the type, the job and the cycle', ['date: briefDate,', 'gameId: String(job.eventId),', 'sport: canonicalizeBriefSport(job.sport) || null,', 'briefType: _jobBriefType,', 'jobId: job.jobId || null,', 'cycleId: job.cycleId || null,'].every(s => recBody.includes(s)), recBody);
const aRoute = once('the read route is GET /quality/figure-window', "if (pathname === '/quality/figure-window' && request.method === 'GET') {");
const routeBody = indexText.slice(aRoute, indexText.indexOf('// GET /quality/report', aRoute));
ok('the route reads through the module and returns its status', /await readFigureWindowRecords\(env, \{/.test(routeBody) && /status: fw\.status/.test(routeBody) && /JSON\.stringify\(fw\.body\)/.test(routeBody), routeBody);
ok('the route is read-only', !/\.run\(\)|INSERT|UPDATE|DELETE/.test(routeBody));
ok('a failed D1 read answers HTTP 503 query_failed (Rule 99), never an empty success', /catch \(e\) \{[\s\S]*fw = \{ status: 503, body: \{ ok: false, error: 'query_failed', detail: `figure-window: \$\{e\.message\}` \} \};/.test(routeBody), routeBody);
ok('and the read is inside the try', routeBody.indexOf('try {') > 0 && routeBody.indexOf('try {') < routeBody.indexOf('await readFigureWindowRecords(env, {') && routeBody.indexOf('await readFigureWindowRecords(env, {') < routeBody.indexOf('} catch (e) {'), routeBody);
ok('the route passes every filter the module takes', ['date:', 'sport:', 'coverage:', 'limit:', 'offset:'].every(k => routeBody.includes(k)), routeBody);

if (failed) { console.log(`\n${failed} of ${total} assertions FAILED`); process.exit(1); }
console.log(`ok ${total} assertions`);
console.log(`coverage: ${GOLDEN.events.length} real scoreboard events (${Object.entries(bySport).map(([k, v]) => `${k} ${v}`).join(', ')}; states ${Object.entries(states).map(([k, v]) => `${k} ${v}`).join(', ')}), ${CASES.length} judge cases, 2 SQL databases, ${otherFiles.length} other src files scanned for the table name, 3 wiring sites (enqueue, consumer, route).`);
console.log('NOT covered: the live queue and consumer (nothing here runs the cron), any sport but NBA and NHL, NBA in-play category labels (none live at the 2026-12-18 read), how many stage 1 mislabels the prompt line would have caught (the prompt was not stored).');
