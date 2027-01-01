#!/usr/bin/env node
// scripts/check-nba-cdn-shots.mjs -- src/nba-cdn-shots.js: the compact shots shape built from cdn.nba.com's play-by-play.
// THE FIXTURE IS SYNTHETIC, on purpose: the key names and value forms are the CDN's (read on a runner, 2027-01-01, by
// scripts/probe-nba-cdn-cadence.mjs, which prints the keys and types of a field goal action), and every value below is made up.
// No NBA.com payload is committed. What this cannot show, a real file's behaviour, is the mirror's own job: each run of
// scripts/nba-cdn-mirror.mjs counts what it read and wrote, and the cadence probe compares positions with ESPN's for the same attempts.
// Every check prints how much it covered (Rule 91). `--mutate` breaks the module and requires each break to turn a check red (Rule 90);
// a mutation whose anchor is not unique, or that changed nothing, is reported as an error, never as "not caught".
// Usage: node scripts/check-nba-cdn-shots.mjs [--mutate]
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(HERE, '../src/nba-cdn-shots.js');
const NOW = Date.parse('2027-01-01T23:50:00Z');
const HOME = 1610600001, AWAY = 1610600002;
const fg = (n, o) => ({ actionNumber: n, clock: 'PT05M53.00S', timeActual: '2027-01-01T23:40:00.0Z', period: 1, teamId: HOME, teamTricode: 'HHH', actionType: '2pt', subType: 'Layup', descriptor: 'driving', personId: 900 + (n % 3), playerNameI: `P. ${n % 3}`, xLegacy: 0, yLegacy: 10, isFieldGoal: 1, shotResult: 'Made', ...o });
const ACTIONS = [
  { actionNumber: 2, clock: 'PT12M00.00S', timeActual: '2027-01-01T23:10:00.0Z', period: 1, actionType: 'period', subType: 'start', isFieldGoal: 0 },
  fg(7, { xLegacy: -248, yLegacy: 323, actionType: '3pt', subType: 'Jump Shot', descriptor: 'pullup', shotResult: 'Missed', teamId: AWAY }),
  { actionNumber: 9, clock: 'PT11M40.00S', period: 1, teamId: AWAY, actionType: 'freethrow', subType: '1 of 2', personId: 901, isFieldGoal: 0, shotResult: 'Made' },
  fg(12, { clock: 'PT00M45.30S', period: 2, xLegacy: 248, yLegacy: -35 }),
  fg(15, { clock: 'PT00M04.00S', period: 4, xLegacy: undefined, yLegacy: undefined, descriptor: undefined, subType: 'Jump Shot', shotResult: 'Missed' }),
  fg(18, { clock: 'PT03M30.00S', period: 3, teamId: 5, shotResult: undefined, actionType: 'shot', subType: undefined, descriptor: undefined, personId: undefined }),
  fg(21, { clock: 'garbled', period: 3 }),
  { actionNumber: 30, clock: 'PT02M10.00S', timeActual: '2027-01-01T23:49:30.0Z', period: 4, actionType: 'timeout', isFieldGoal: 0 },
];
const PBP = { game: { gameId: '0029900001', actions: ACTIONS } };
const GAME = { gameId: '0029900001', gameStatus: 2, gameStatusText: 'Q4 2:10  ', period: 4, gameClock: 'PT02M10.00S', gameTimeUTC: '2027-01-01T22:00:00Z', homeTeam: { teamId: HOME, teamTricode: 'HHH', teamName: 'Homers', score: 88 }, awayTeam: { teamId: AWAY, teamTricode: 'AAA', teamName: 'Awayers', score: 91 } };
const BOARD = { scoreboard: { gameDate: '2027-01-01', games: [GAME, { gameId: '0029900002', gameStatus: 1, gameStatusText: '8:00 pm ET', period: 0, gameClock: '', gameTimeUTC: '2027-01-02T01:00:00Z', homeTeam: { teamId: 3, teamTricode: 'CCC', score: 0 }, awayTeam: { teamId: 4, teamTricode: 'DDD', score: 0 } }, { gameId: '0029900003', gameStatus: 3, gameStatusText: 'Final', period: 4, gameClock: '', homeTeam: { teamId: 6, teamTricode: 'EEE', score: 101 }, awayTeam: { teamId: 7, teamTricode: 'FFF', score: 99 } }] } };

async function checks(modPath) {
  const m = await import(pathToFileURL(modPath).href + '?t=' + Math.random());
  const { LIVE_SHOTS_MAX_BYTES, LIVE_SHOTS_FIELDS } = await import(pathToFileURL(path.join(HERE, '../src/nba-live-shots.js')).href);
  const rows = [];
  const check = (name, ok, covered) => rows.push({ name, ok: !!ok, covered });
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const o = m.cdnShotsFrom(PBP, GAME, NOW);
  const F = Object.fromEntries(o.fields.map((f, i) => [f, i]));
  const col = f => o.shots.map(r => r[F[f]]);

  check('a row is a field goal attempt and nothing else', same(col('seq'), [7, 12, 15, 18, 21]) && o.shotsInFeed === 5, '5 field goals among 8 actions; the free throw, the period start and the timeout are left out');
  check('the columns are those of GET /nba/live/shots', same(o.fields, LIVE_SHOTS_FIELDS) && o.shots.every(r => r.length === LIVE_SHOTS_FIELDS.length), `${o.shots.length} rows, ${LIVE_SHOTS_FIELDS.length} columns`);
  check('the position is feet from the basket at x 25, y 0', same(col('x'), [0.2, 49.8, null, 25, 25]) && same(col('y'), [32.3, -3.5, null, 1, 1]), '5 rows: both sidelines, behind the basket, and one with no position, which stays null');
  check('the side is the shooting team, and an unknown team is null', same(col('home'), [0, 1, 1, null, 1]), '5 rows: away, home, and a team id that is neither');
  check('made, missed and unknown are three values', same(col('made'), [0, 1, 0, null, 1]), '5 rows');
  check('points come from the action type', same(col('points'), [3, 2, 2, null, 2]), '5 rows: 3pt, 2pt and a type that is neither');
  check('the clock reads as minutes and seconds, tenths under a minute, null when unreadable', same(col('clock'), ['5:53', '45.3', '4.0', '3:30', null]) && m.clockDisplay('PT12M00.00S') === '12:00', '6 clocks');
  check('each shot type is listed once, descriptor first, and a shot with neither has none', same(o.types, ['pullup Jump Shot', 'driving Layup', 'Jump Shot']) && same(col('type'), [0, 1, 2, null, 1]), '5 rows, 3 types');
  check('each shooter is listed once with the CDN name, and a shot with no person has none', same(o.players, [{ id: '901', name: 'P. 1' }, { id: '900', name: 'P. 0' }]) && same(col('shooter'), [0, 1, 1, null, 1]), '5 rows, 2 players');
  check('latest is the newest action of any kind, with the CDN own time', same(o.latest, { period: 4, clock: '2:10', wallclock: '2027-01-01T23:49:30.0Z' }), 'the timeout after the last shot');
  check('the board: state, detail, period, clock, both teams', o.state === 'in' && o.detail === 'Q4 2:10' && o.period === 4 && o.clock === '2:10' && same(o.home, { id: String(HOME), abbr: 'HHH', name: 'Homers', score: 88 }) && same(o.away, { id: String(AWAY), abbr: 'AAA', name: 'Awayers', score: 91 }) && m.cdnShotsFrom(PBP, { ...GAME, homeTeam: { teamId: HOME } }, NOW).home.name === null, '1 game, and 1 with no team name');
  const stateOf = st => m.cdnShotsFrom(PBP, { ...GAME, gameStatus: st }, NOW).state;
  check('the state is pre, in or post from the CDN status, and null for a status it does not name', same([1, 2, 3, 9].map(stateOf), ['pre', 'in', 'post', null]), '4 statuses');
  check('the object names its source, its attribution, its game and when it was read', o.source === 'cdn.nba.com' && o.attribution === 'NBA.com' && o.game === '0029900001' && o.mirroredAt === '2027-01-01T23:50:00.000Z', '4 fields');
  check('a play-by-play with no action list, or a game with no id, gives nothing to store', m.cdnShotsFrom({ game: {} }, GAME, NOW) === null && m.cdnShotsFrom(null, GAME, NOW) === null && m.cdnShotsFrom(PBP, {}, NOW) === null, '3 unreadable inputs');
  check('the R2 names', m.cdnShotsKey('0029900001') === 'nba/live/shots/0029900001.json' && m.CDN_GAME_ID.test('0029900001') && !m.CDN_GAME_ID.test('29900001') && !m.CDN_GAME_ID.test('0029900001/x'), '1 key, 3 ids');
  check('a game line is the stored object without its shots', same(m.cdnGameLine(o), { game: '0029900001', state: 'in', detail: 'Q4 2:10', period: 4, clock: '2:10', away: o.away, home: o.home, mirroredAt: o.mirroredAt, shotsInFeed: 5 }) && m.cdnGameLine({}).shotsInFeed === null, '1 stored object, 1 empty one');
  // The pass plan. Present under the prefix: the game in play, a game that has ended, a game not started, one from an earlier day, and a key outside the prefix.
  const G = BOARD.scoreboard.games, K = id => `nba/live/shots/${id}.json`;
  const plan = m.cdnPassPlan(G, [K('0029900001'), K('0029900003'), K('0029900002'), K('0029800777'), 'nba/other/0029900001.json']);
  check('a pass mirrors the games in play and no other', same(plan.mirror.map(g => g.gameId), ['0029900001']), '3 scoreboard games: in play, not started, final');
  check('a pass removes every key under the prefix that is not a game in play, and touches nothing outside it', same(plan.remove, [K('0029900003'), K('0029900002'), K('0029800777')]), '5 present keys: 1 kept, 3 removed, 1 outside the prefix left alone');
  check('a game whose id is not ten digits is not mirrored', m.cdnPassPlan([{ gameId: '../x', gameStatus: 2 }], []).mirror.length === 0, '1 malformed id');
  const soon = Date.parse('2027-01-02T01:00:00Z');
  check('a run goes on while a game is in play or one is due before it ends, and stops otherwise', m.cdnKeepWatching(G, 0) === true && m.cdnKeepWatching([G[1], G[2]], soon) === true && m.cdnKeepWatching([G[1], G[2]], soon - 1) === false && m.cdnKeepWatching([G[2]], soon) === false && m.cdnKeepWatching([], soon) === false, '5 slates');

  const p0 = m.cdnShotsPage(o, 0, NOW + 5000), p3 = m.cdnShotsPage(o, 3, NOW), p9 = m.cdnShotsPage(o, 9, NOW);
  check('a page keeps the stored object and adds when it was served', p0.servedAt === '2027-01-01T23:50:05.000Z' && p0.mirroredAt === o.mirroredAt && same(p0.shots, o.shots) && p0.from === 0 && p0.more === false && same(p0.types, o.types), '1 page of 5 rows');
  check('from skips rows, and past the end is an empty page', same(p3.shots, o.shots.slice(3)) && p3.from === 3 && p3.shotsInFeed === 5 && p9.shots.length === 0 && p9.from === 5 && p9.more === false, '2 pages');
  // A game long enough to need more than one page: 600 made-up rows. Every row must come back once, in order, and every page fit the budget.
  const big = m.cdnShotsFrom({ game: { actions: Array.from({ length: 600 }, (_, i) => fg(i + 1, { xLegacy: (i % 50) * 10 - 245, yLegacy: i % 300, personId: 1000 + (i % 24) })) } }, GAME, NOW);
  const got = []; let from = 0, pages = 0, overBudget = 0, page;
  do { page = m.cdnShotsPage(big, from, NOW); pages++; if (JSON.stringify(page).length > LIVE_SHOTS_MAX_BYTES) overBudget++; got.push(...page.shots); from += page.shots.length; } while (page.more && pages < 50);
  check('a long game comes back whole over several pages, each under the byte budget', pages > 1 && overBudget === 0 && same(got, big.shots) && page.more === false, `600 rows over ${pages} pages, budget ${LIVE_SHOTS_MAX_BYTES} bytes`);
  return rows;
}

function report(rows) {
  for (const r of rows) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}  [${r.covered}]`);
  const bad = rows.filter(r => !r.ok).length;
  console.log(`${rows.length - bad} of ${rows.length} checks passed (synthetic fixture: 8 actions, 3 scoreboard games, 5 present keys, 600 generated rows)`);
  return bad;
}

const MUTANTS = [
  ['a free throw counts as a field goal', 'actions.filter(a => a?.isFieldGoal === 1)', 'actions.filter(a => a?.shotResult)'],
  ['x is mirrored', 'round1(25 + a.xLegacy / 10)', 'round1(25 - a.xLegacy / 10)'],
  ['y is not scaled', 'round1(a.yLegacy / 10)', 'round1(a.yLegacy)'],
  ['a missing position becomes the basket', "num(a.xLegacy) === null ? null : ", "num(a.xLegacy) === null ? 25 : "],
  ['home and away are swapped', 'a.teamId === homeId ? 1 : a.teamId === awayId ? 0 : null', 'a.teamId === homeId ? 0 : a.teamId === awayId ? 1 : null'],
  ['an unknown team is called away', 'a.teamId === awayId ? 0 : null,', 'a.teamId === awayId ? 0 : 0,'],
  ['an unknown result is called a miss', "a.shotResult === 'Missed' ? 0 : null", "a.shotResult === 'Missed' ? 0 : 0"],
  ['a made shot is a miss', "a.shotResult === 'Made' ? 1 :", "a.shotResult === 'Made' ? 0 :"],
  ['a three is worth two', "a.actionType === '3pt' ? 3 :", "a.actionType === '3pt' ? 2 :"],
  ['seconds are not padded', "String(Math.floor(sec)).padStart(2, '0')", 'String(Math.floor(sec))'],
  ['tenths are dropped under a minute', 'sec.toFixed(1)', 'String(Math.floor(sec))'],
  ['an unreadable clock becomes zero', 'if (!m) return null;', "if (!m) return '0:00';"],
  ['the type forgets the descriptor', '[a.descriptor, a.subType]', '[a.subType]'],
  ['the shooter is the long name', 'name: a.playerNameI ?? null', 'name: a.playerName ?? null'],
  ['latest is the newest shot, not the newest action', 'const newest = actions.length ? actions[actions.length - 1] : null;', 'const fgsOnly = actions.filter(a => a?.isFieldGoal === 1); const newest = fgsOnly.length ? fgsOnly[fgsOnly.length - 1] : null;'],
  ['the team name is the tricode', 'name: t.teamName ?? null,', 'name: t.teamTricode ?? null,'],
  ['a final is called in play', "const STATE = { 1: 'pre', 2: 'in', 3: 'post' };", "const STATE = { 1: 'pre', 2: 'in', 3: 'in' };"],
  ['the detail keeps its padding', "g.gameStatusText.trim()", 'g.gameStatusText'],
  ['an unread play-by-play is stored as an empty game', 'if (!Array.isArray(actions) || !game?.gameId) return null;', 'if (!game?.gameId) return null; const none = actions ?? [];'],
  ['the read time is the wall clock', 'mirroredAt: new Date(mirroredAtMs).toISOString(),\n        latest', 'mirroredAt: new Date().toISOString(),\n        latest'],
  ['a game line carries the shots', 'mirroredAt: stored?.mirroredAt ?? null, shotsInFeed:', 'mirroredAt: stored?.mirroredAt ?? null, shots: stored?.shots, shotsInFeed:'],
  ['a game line counts nothing', 'shotsInFeed: Array.isArray(stored?.shots) ? stored.shots.length : null,\n});', 'shotsInFeed: null,\n});'],
  ['a finished game is mirrored too', 'games.filter(g => g?.gameStatus === 2 && CDN_GAME_ID', 'games.filter(g => g?.gameStatus >= 2 && CDN_GAME_ID'],
  ['a malformed game id is mirrored', 'g?.gameStatus === 2 && CDN_GAME_ID.test(String(g.gameId)));', 'g?.gameStatus === 2);'],
  ['nothing is ever removed', 'presentKeys.filter(k => k.startsWith(CDN_SHOTS_PREFIX) && !keep.has(k)) };', 'presentKeys.filter(k => false) };'],
  ['the game in play is removed too', 'k.startsWith(CDN_SHOTS_PREFIX) && !keep.has(k)) };', 'k.startsWith(CDN_SHOTS_PREFIX)) };'],
  ['a key outside the prefix is removed', 'presentKeys.filter(k => k.startsWith(CDN_SHOTS_PREFIX) && !keep.has(k))', 'presentKeys.filter(k => !keep.has(k))'],
  ['a run never stops', "return games.some(g => g?.gameStatus === 2 || (g?.gameStatus === 1 && Date.parse(g.gameTimeUTC) <= endMs));", "return games.some(g => g?.gameStatus === 2 || g?.gameStatus === 1);"],
  ['a run stops while a game is in play', "games.some(g => g?.gameStatus === 2 || (g?.gameStatus === 1", "games.some(g => (g?.gameStatus === 1"],
  ['a run ignores a game about to start', "|| (g?.gameStatus === 1 && Date.parse(g.gameTimeUTC) <= endMs));", ");"],
  ['the key loses its prefix', 'export const cdnShotsKey = gameId => `${CDN_SHOTS_PREFIX}${gameId}.json`;', 'export const cdnShotsKey = gameId => `${gameId}.json`;'],
  ['a game id may carry a path', 'export const CDN_GAME_ID = /^[0-9]{10}$/;', 'export const CDN_GAME_ID = /^[0-9]{10}/;'],
  ['a page ignores from', 'const start = Math.min(from, rows.length);', 'const start = Math.min(0, rows.length);'],
  ['a page is never cut', 'JSON.stringify(out).length <= LIVE_SHOTS_MAX_BYTES) break;', 'JSON.stringify(out).length <= LIVE_SHOTS_MAX_BYTES * 100) break;'],
  ['a cut page says there is no more', 'more: start + n < rows.length,', 'more: false,'],
  ['a page stamps the stored time as served', 'servedAt: new Date(nowMs).toISOString(), shotsInFeed', 'servedAt: stored.mirroredAt, shotsInFeed'],
];

if (!process.argv.includes('--mutate')) process.exit(report(await checks(SRC)) ? 1 : 0);

const base = fs.readFileSync(SRC, 'utf8');
const clean = await checks(SRC);
if (clean.some(r => !r.ok)) { report(clean); console.error('the unmutated module must pass first'); process.exit(2); }
let notCaught = 0;
for (const [name, from, to] of MUTANTS) {
  const n = base.split(from).length - 1;
  if (n !== 1) { console.error(`ERROR mutant "${name}": anchor found ${n} times, not once. Nothing was mutated.`); process.exit(2); }
  const mutated = base.replace(from, () => to);
  if (mutated === base) { console.error(`ERROR mutant "${name}" changed nothing`); process.exit(2); }
  // Beside the module, so its relative import of ./nba-live-shots.js still resolves.
  const tmp = path.join(HERE, `../src/.nba-cdn-shots-mutant-${process.pid}-${Math.random().toString(36).slice(2)}.mjs`);
  fs.writeFileSync(tmp, mutated);
  let rows, failed, threw = null;
  try { rows = await checks(tmp); failed = rows.filter(r => !r.ok); } catch (e) { threw = e.message; rows = []; failed = [{ name: 'a check threw' }]; }
  finally { fs.unlinkSync(tmp); }
  console.log(`${failed.length ? 'CAUGHT    ' : 'NOT CAUGHT'}  ${name}  (${threw ? 'a check threw: ' + threw.slice(0, 70) : failed.length + ' of ' + rows.length + ' checks red: ' + failed.map(f => rows.indexOf(f) + 1).join(',')})`);
  if (!failed.length) notCaught++;
}
console.log(`${MUTANTS.length - notCaught} of ${MUTANTS.length} mutants caught; every anchor unique and applied`);
process.exit(notCaught ? 1 : 0);
