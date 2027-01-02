#!/usr/bin/env node
// Shots are read and defined in one place (src/shot-figures.js), and a writer is told about them only as that place says (owner, 2026-12-27).
//
// THE DEFINITION under test: each sport's own name; an own goal and a shootout kick are not shots; a ball cleared off the line is on
// target; a soccer or hockey count is stated only when it disagrees with the score; otherwise the writer is told to state none.
//
// THE DEFECT. No writer was given a shot figure, and recaps said "3 shots" -- the number in an example in the writers' own
// instructions. Soccer separates shots from shots on target, hockey's shots are shots on goal, basketball counts field goals and
// three-pointers, football has no shot figure.
//
// WHAT THIS RUNS. The REAL worker (src/index.js): the cron's journalism cycle (POST /journalism/run), GET /v2/games?sport=nhl,
// POST /journalism/game-complete and GET /soccer/xg, against stubbed ESPN and NHL feeds; the context assembler; src/shot-figures.js
// alone; and a census of every src/ file for reads of a provider's shot fields.
//
// NOT covered (Rule 91): the live deploy, real ESPN/NHL payloads, what the model then writes, the golf writers, pre-game briefs,
// and a shot count a model writes without having been given one.
//
// Flags (scripts/mutate-shot-figures.mjs runs this against broken copies): --src <dir>
import { register } from 'node:module';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

register('data:text/javascript,' + encodeURIComponent(
  "export async function resolve(s, c, next) { if (s === '@cloudflare/puppeteer') return { url: 'data:text/javascript,export default {}', shortCircuit: true }; return next(s, c); }"));

const argv = process.argv.slice(2);
const flag = n => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(flag('--src') || path.join(HERE, '..', 'src'));

let total = 0, failed = 0;
const out = process.stdout.write.bind(process.stdout);
const eq = (name, got, want) => {
  total++;
  if (JSON.stringify(got) !== JSON.stringify(want)) { failed++; out(`FAIL ${name}\n       got  ${JSON.stringify(got)}\n       want ${JSON.stringify(want)}\n`); }
};

function kvStore() {
  const m = new Map();
  return {
    m,
    get: async (k, type) => (m.has(k) ? (type === 'json' || type?.type === 'json' ? JSON.parse(m.get(k)) : m.get(k)) : null),
    getWithMetadata: async k => ({ value: m.has(k) ? m.get(k) : null, metadata: null }),
    put: async (k, v) => { m.set(k, v); },
    delete: async k => { m.delete(k); },
    list: async ({ prefix = '' } = {}) => ({ keys: [...m.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })), list_complete: true }),
  };
}

const RealDate = Date;
const RealFetch = globalThis.fetch;
const NOW = RealDate.parse('2026-11-07T20:00:00Z');   // 3pm Eastern, inside the cron's live hours
const DAY = '2026-11-07';

const list = o => Object.entries(o).map(([name, displayValue]) => ({ name, displayValue }));
const type = state => (state === 'post' ? { completed: true, state: 'post', name: 'STATUS_FINAL', description: 'Final' }
  : state === 'in' ? { completed: false, state: 'in', name: 'STATUS_IN_PROGRESS', description: 'In Progress' }
    : { completed: false, state: 'pre', name: 'STATUS_SCHEDULED', description: 'Scheduled' });
const event = (id, home, away, hs, as, state, homeStats, awayStats) => ({
  id, name: `${away} at ${home}`, date: `${DAY}T17:00Z`,
  competitions: [{ date: `${DAY}T17:00Z`, status: { type: type(state), period: 2 },
    competitors: [
      { homeAway: 'home', score: String(hs), team: { id: `h${id}`, displayName: home, shortDisplayName: home }, statistics: list(homeStats) },
      { homeAway: 'away', score: String(as), team: { id: `a${id}`, displayName: away, shortDisplayName: away }, statistics: list(awayStats) },
    ] }],
});
const summary = (home, away, homeStats, awayStats, state = 'post') => ({
  header: { competitions: [{ status: { type: type(state) } }] },
  boxscore: { teams: [
    { homeAway: 'away', team: { shortDisplayName: away }, statistics: list(awayStats) },
    { homeAway: 'home', team: { shortDisplayName: home }, statistics: list(homeStats) },
  ] },
});

const feeds = { boards: {}, summaries: {}, nhl: [], landing: null, xg: null, summaryReads: [] };
function stubFetch() {
  globalThis.fetch = async input => {
    const url = String(input?.url ?? input);
    if (url.includes('workers.dev/soccer/xg')) return feeds.xg ? Response.json(feeds.xg) : new Response('{}', { status: 502 });
    const board = /\/sports\/([a-z]+)\/([a-z0-9._]+)\/scoreboard/.exec(url);
    if (board && !url.includes('workers.dev')) return Response.json({ events: feeds.boards[`${board[1]}/${board[2]}`] || [] });
    const sum = /\/sports\/([a-z]+)\/([a-z0-9._]+)\/summary\?event=([0-9]+)/.exec(url);
    if (sum) {
      if (!url.includes('workers.dev')) feeds.summaryReads.push(`${sum[1]}:${sum[3]}`);   // the cycle's other stages go through the relay's own route
      const s = feeds.summaries[sum[3]];
      return s ? Response.json(s) : new Response('{}', { status: 502 });
    }
    if (url.includes('field-claude-proxy')) return Response.json({ content: [{ type: 'text', text: 'The home side took the points on Saturday, scoring twice and holding the visitors to a single goal across ninety minutes of play.' }] });
    if (url.includes('api-web.nhle.com/v1/scoreboard/now')) return Response.json({ gamesByDate: [{ date: DAY, games: feeds.nhl }] });
    if (url.includes('api-web.nhle.com/v1/gamecenter/') && url.includes('/landing')) return Response.json(feeds.landing);
    return new Response('{}', { status: 404 });
  };
}

async function inWorld(fn) {
  const log = console.log, err = console.error, warn = console.warn;
  try {
    globalThis.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };
    stubFetch();
    console.log = console.error = console.warn = (...a) => { if (process.env.DEBUG_STUB) out('   | ' + a.join(' ').slice(0, 170) + '\n'); };
    return await fn();
  } finally { console.log = log; console.error = err; console.warn = warn; globalThis.Date = RealDate; globalThis.fetch = RealFetch; }
}

const worker = (await import(pathToFileURL(path.join(SRC, 'index.js')).href)).default;

function world() {
  const sent = [];
  const env = {
    FIELD_JOURNALISM: kvStore(), RELAY_SHARED_SECRET: 'stub',
    JOURNALISM_QUEUE: { send: async b => { sent.push(JSON.parse(JSON.stringify(b))); }, sendBatch: async ms => { for (const m of ms) sent.push(m.body); } },
  };
  const waits = [];
  const ctx = { waitUntil: p => waits.push(p), passThroughOnException() {} };
  const run = (url, init) => inWorld(async () => {
    const r = await worker.fetch(new Request(url, init), env, ctx);
    await r.text();
    while (waits.length) await Promise.allSettled(waits.splice(0));
    return Object.fromEntries(sent.splice(0).filter(j => j.type === 'game-brief').map(j => [String(j.eventId), j.prompt]));
  });
  return {
    cycle: () => run('https://relay.test/journalism/run?force=true', { method: 'POST' }),
    nhlPull: () => run(`https://relay.test/v2/games?sport=nhl&date=${DAY}`),
    complete: body => run('https://relay.test/journalism/game-complete', { method: 'POST', headers: { 'X-FIELD-Relay': 'stub' }, body: JSON.stringify(body) }),
  };
}

/** The figure lines of a prompt, each as the writer sees it: on a line of its own. */
const STATED = /^(Shot figures this match:|Shots on goal this match:|Shooting this match:|State no shot count )/;
const figures = prompt => (prompt === undefined ? 'no job' : prompt.split('\n').filter(l => STATED.test(l)));
const NONE = ['State no shot count for this match.'];
const IN_PLAY = ' The match is still in play: these are the figures at 3:00 PM ET, so say they are so far.';
const gameData = prompt => (prompt || '').split('\n').find(l => l.startsWith('Game data:')) || '';

const SOCCER = 'Shot figures this match: Arsenal 19 shots, 6 on target; Leeds 9 shots, 4 on target. Shots and shots on target are different figures: state each only under the name it has here.';
const NBA = 'Shooting this match: Blazers 42 of 107 field goals, 10 of 40 three-pointers; Wizards 45 of 90 field goals, 15 of 36 three-pointers. Call these field goals and three-pointers, not shots.';
const NHL = 'Shots on goal this match: Lightning 16; Panthers 42. These are shots on goal: call them that.';

// ── 1. the cron's per-game loop ─────────────────────────────────────────────
{
  const bb = (fgm, fga, tpm, tpa) => ({ fieldGoalsMade: String(fgm), fieldGoalsAttempted: String(fga), threePointFieldGoalsMade: String(tpm), threePointFieldGoalsAttempted: String(tpa) });
  const sc = (s, t) => ({ totalShots: String(s), shotsOnTarget: String(t) });
  feeds.boards = {
    'soccer/eng.1': [
      event('900001', 'Arsenal', 'Leeds', 1, 2, 'post', sc(19, 6), sc(9, 4)),     // the side with twice the shots lost
      event('900002', 'Fulham', 'Everton', 0, 1, 'in', sc(14, 4), sc(5, 1)),      // and is behind, in play
      event('900003', 'Brentford', 'Wolves', 0, 0, 'post', sc(0, 0), sc(0, 0)),   // ESPN's "no data"
      event('900008', 'Chelsea', 'Burnley', 3, 0, 'post', sc(22, 9), sc(6, 2)),   // the shots agree with the score
      event('900012', 'Luton', 'Stoke', 0, 0, 'pre', sc(12, 3), sc(3, 1)),
    ],
    'basketball/nba': [event('900004', 'Wizards', 'Blazers', 123, 113, 'post', bb(45, 90, 15, 36), bb(42, 107, 10, 40))],
    'hockey/nhl': [
      event('900005', 'Panthers', 'Lightning', 1, 4, 'post', { saves: '15' }, { saves: '38' }),
      event('900006', 'Predators', 'Wings', 3, 1, 'post', { saves: '20' }, { saves: '30' }),
      event('900011', 'Jets', 'Blues', 1, 2, 'in', { saves: '7' }, { saves: '24' }),
    ],
    'football/nfl': [event('900007', 'Colts', 'Bengals', 23, 41, 'post', sc(30, 1), sc(3, 1))],
  };
  feeds.summaries = {   // 900006: the summary fails
    900005: summary('Panthers', 'Lightning', { shotsTotal: '42' }, { shotsTotal: '16' }),
    900011: summary('Jets', 'Blues', { shotsTotal: '25' }, { shotsTotal: '9' }, 'in'),
  };
  feeds.summaries[900005].header.competitions[0].competitors = [{ homeAway: 'home', score: '1' }, { homeAway: 'away', score: '4' }];
  feeds.summaries[900011].header.competitions[0].competitors = [{ homeAway: 'home', score: '1' }, { homeAway: 'away', score: '2' }];
  feeds.summaryReads = [];
  const jobs = await world().cycle();
  eq('cron, soccer: the side with twice the shots lost, so they are stated, home side first', figures(jobs['900001']), [SOCCER]);
  eq('cron, soccer: the game line itself is unchanged by it', /shot/i.test(gameData(jobs['900001'])), false);
  eq('cron, a match in play is judged on the score now and says when it was read', figures(jobs['900002']),
    ['Shot figures this match: Fulham 14 shots, 4 on target; Everton 5 shots, 1 on target. Shots and shots on target are different figures: state each only under the name it has here.' + IN_PLAY]);
  eq('cron, soccer with ESPN sending 0 and 0 (no shot data): the writer is told to state no count', figures(jobs['900003']), NONE);
  eq('cron, shots that agree with the score are not given', figures(jobs['900008']), NONE);
  eq('cron, a match not started gets no line at all', figures(jobs['900012']), []);
  eq('cron, basketball: field goals and three-pointers, away side first', figures(jobs['900004']), [NBA]);
  eq('cron, hockey: shots on goal, read from the match summary', figures(jobs['900005']), [NHL]);
  eq('cron, hockey with a failed summary: the recap is still asked for, and no count', figures(jobs['900006']), NONE);
  eq('cron, hockey in play', figures(jobs['900011']), ['Shots on goal this match: Blues 9; Jets 25. These are shots on goal: call them that.' + IN_PLAY]);
  eq('cron, football: no line, whatever the feed holds', figures(jobs['900007']), []);
  eq('cron: the summary is read only for hockey', feeds.summaryReads.filter(r => !r.startsWith('hockey:')), []);
  eq('cron: once for each hockey match finished or in play', feeds.summaryReads.sort(), ['hockey:900005', 'hockey:900006', 'hockey:900011']);
}

// ── 2. the NHL finals path ──────────────────────────────────────────────────
{
  const side = (abbrev, name, score) => ({ abbrev, name: { default: name }, score });
  const game = (id, hs, as) => ({ id, gameState: 'FINAL', startTimeUTC: `${DAY}T17:00:00Z`, homeTeam: side('BOS', 'Boston Bruins', hs), awayTeam: side('NYR', 'New York Rangers', as) });
  const stars = { summary: { threeStars: [{ name: { default: 'A. Skater' }, teamAbbrev: 'BOS', goals: 2, assists: 1 }] } };
  const sog = { ...stars, homeTeam: { sog: 42 }, awayTeam: { sog: 16 } };
  const run = async (hs, as, landing) => { feeds.boards = {}; feeds.nhl = [game(2026020999, hs, as)]; feeds.landing = landing; return Object.values(await world().nhlPull())[0]; };
  const job = await run(2, 4, sog);
  eq('nhl final: the side with the shots lost, so shots on goal are stated, away side first', figures(job),
    ['Shots on goal this match: New York Rangers 16; Boston Bruins 42. These are shots on goal: call them that.']);
  eq('nhl final: the three stars are still there', /THREE STARS:\nA\. Skater \(BOS\): 2G 1A/.test(job || ''), true);
  eq('nhl final: the side with the shots won: no count', figures(await run(4, 2, sog)), NONE);
  eq('nhl final with no sog in the feed: no count', figures(await run(2, 4, stars)), NONE);
}

// ── 3. the game-complete writer ─────────────────────────────────────────────
{
  feeds.boards = {};
  feeds.summaries = { 900010: summary('Wizards', 'Blazers',
    { 'fieldGoalsMade-fieldGoalsAttempted': '45-90', 'threePointFieldGoalsMade-threePointFieldGoalsAttempted': '15-36' },
    { 'fieldGoalsMade-fieldGoalsAttempted': '42-107', 'threePointFieldGoalsMade-threePointFieldGoalsAttempted': '10-40' }) };
  const body = { sport: 'nba', gameId: '900010', home: 'Washington Wizards', away: 'Portland Trail Blazers', homeScore: 123, awayScore: 113 };
  eq('game-complete: the figures of the match summary', figures((await world().complete(body))['900010']), [NBA]);
  feeds.summaries[900010].header.competitions[0].status.type = type('pre');
  eq('game-complete: a match that has not started gets no line', figures((await world().complete(body))['900010']), []);
}

// ── 4. a soccer writer's context: one statement, whichever sources carry the figures ─────────
const mod = await import(pathToFileURL(path.join(SRC, 'shot-figures.js')).href).catch(e => ({ missing: e.code || e.message }));
{
  const { assembleContext } = await import(pathToFileURL(path.join(SRC, 'context-assembler.js')).href);
  const route = final => ({ _hasMatchStats: true, _final: final,
    home: { name: 'Arsenal', score: '1', totalShots: 19, shotsOnTarget: 6, possessionPct: 60 },
    away: { name: 'Leeds United', score: '2', totalShots: 9, shotsOnTarget: 4, possessionPct: 40 } });
  const game = { sport: 'soccer', sourceId: '900020', eventId: '900020', espnLeague: 'eng.1', home: 'Arsenal', away: 'Leeds United' };
  const context = () => inWorld(async () => String(await assembleContext({}, game)));
  const sum = summary('Arsenal', 'Leeds', { totalShots: '19', shotsOnTarget: '6' }, { totalShots: '9', shotsOnTarget: '4' });
  sum.header.competitions[0].competitors = [{ homeAway: 'home', score: '1' }, { homeAway: 'away', score: '2' }];

  feeds.summaries = { 900020: sum }; feeds.xg = route(true);
  eq('assembled context, both sources answering: one statement', figures(await context()), [SOCCER]);
  feeds.summaries = {};
  const only = await context();
  eq('assembled context, the xG route alone: it carries the statement', figures(only),
    ['Shot figures this match: Arsenal 19 shots, 6 on target; Leeds United 9 shots, 4 on target. Shots and shots on target are different figures: state each only under the name it has here.']);
  eq('and there is no second, differently worded shot line', /^Shots:/m.test(only), false);
  feeds.xg = route(false);
  eq('assembled context, the route says the match is not over: the line says so', figures(await context())[0]?.endsWith(IN_PLAY), true);
  feeds.xg = null;
}

// ── 5. GET /soccer/xg carries the score and whether the match is over ───────
{
  feeds.summaries = { 900030: { header: { competitions: [{ status: { type: type('post') }, competitors: [
    { homeAway: 'home', id: '1', score: '2', team: { displayName: 'Arsenal' } }, { homeAway: 'away', id: '2', score: '1', team: { displayName: 'Leeds United' } }] }] } } };
  const d = await inWorld(async () => (await worker.fetch(new Request('https://relay.test/soccer/xg?league=eng.1&event=900030'), { FIELD_JOURNALISM: kvStore() }, { waitUntil() {}, passThroughOnException() {} })).json());
  eq('route: each side has its score, and the match is marked over', [d.home?.score, d.away?.score, d._final], ['2', '1', true]);
}

// ── 6. the module: the definition ───────────────────────────────────────────
{
  const none = () => `no module (${mod.missing})`;
  const line = mod.shotFiguresLine || none, counted = mod.countShotmap || (() => ({ home: {}, away: {} }));
  const past = mod.pastMatchShots || none, disagrees = mod.disagreesWithScore || none;
  const two = (family, h, a, hs = 0, as = 1) => line(family, { home: { name: 'H', score: hs, stats: list(h) }, away: { name: 'A', score: as, stats: list(a) } });

  const sm = (home, type, extra = {}) => ({ home, type, xg: 0.5, ...extra });
  const map = [sm(true, 'goal', { gtype: 'regular' }), sm(true, 'save'), sm(true, 'blocked-off-line'), sm(true, 'block'), sm(true, 'miss'), sm(true, 'post'),
    sm(true, 'goal', { gtype: 'own' }), sm(true, 'goal', { gtype: 'penalty', sit: 'shootout' }), sm(false, 'save', { sit: 'shootout' }), sm(false, 'goal', { gtype: 'penalty' }), { type: 'save' }];
  const c = counted(map);
  eq('shot list: own goals and shootout kicks are not shots', [c.home.shots, c.away.shots], [6, 1]);
  eq('shot list: a goal, a save or a ball cleared off the line is on target', [c.home.onTarget, c.away.onTarget], [3, 1]);
  eq('shot list: a shot with no side is counted for neither, and reported', c.unsided, 1);
  eq('shot list: expected goals are summed over the shots that count', [c.home.xg, c.away.xg], [3, 0.5]);
  eq('no list is no shots', [counted(null).home.shots, counted(undefined).away.shots], [0, 0]);

  const s = (shots, score) => ({ shots, score });
  eq('disagrees: twice the shots and behind', disagrees('soccer', s(10, 0), s(5, 1)), true);
  eq('disagrees: whichever side it is', disagrees('soccer', s(5, 1), s(10, 0)), true);
  eq('disagrees: level on the score', disagrees('soccer', s(10, 1), s(5, 1)), true);
  eq('agrees: the side with the shots is ahead', disagrees('soccer', s(10, 2), s(5, 1)), false);
  eq('agrees: under twice as many', disagrees('soccer', s(11, 0), s(6, 1)), false);
  eq('too few to mention, soccer', disagrees('soccer', s(9, 0), s(3, 1)), false);
  eq('too few to mention, hockey', disagrees('hockey', s(19, 0), s(5, 1)), false);
  eq('enough, hockey', disagrees('hockey', s(20, 0), s(10, 1)), true);
  eq('no score, no claim', disagrees('soccer', s(20, null), s(5, 1)), false);
  eq('no shot figure, no claim', disagrees('soccer', s(20, 0), s(null, 1)), false);
  eq('basketball has no such count', disagrees('basketball', s(90, 0), s(30, 1)), false);

  const stated = 'Shots and shots on target are different figures: state each only under the name it has here.';
  eq('module: one side without a figure', two('soccer', { totalShots: '19' }, {}), NONE[0]);
  eq('module: shots on target of 0 and 0 are not stated, and the line says so', two('soccer', { totalShots: '19', shotsOnTarget: '0' }, { totalShots: '1', shotsOnTarget: '0' }),
    'Shot figures this match: H 19 shots; A 1 shot. Shots on target are not given: state none.');
  eq('module: shots on target missing on one side', two('soccer', { totalShots: '19', shotsOnTarget: '2' }, { totalShots: '4' }),
    'Shot figures this match: H 19 shots; A 4 shots. Shots on target are not given: state none.');
  eq('module: a value that is not a count is no figure', two('soccer', { totalShots: '-' }, { totalShots: '24' }), NONE[0]);
  eq('module: no score, no figures', line('soccer', { home: { name: 'H', stats: list({ totalShots: '19' }) }, away: { name: 'A', stats: list({ totalShots: '4' }) } }), NONE[0]);
  eq('module: hockey with 0 and 0', two('hockey', { shotsTotal: '0' }, { shotsTotal: '0' }), NONE[0]);
  eq('module: both figures present and disagreeing are stated', two('soccer', { totalShots: '19', shotsOnTarget: '2' }, { totalShots: '4', shotsOnTarget: '1' }),
    `Shot figures this match: H 19 shots, 2 on target; A 4 shots, 1 on target. ${stated}`);
  eq('module: basketball without three-pointers states field goals only', two('basketball', { fieldGoalsMade: '30', fieldGoalsAttempted: '70' }, { fieldGoalsMade: '31', fieldGoalsAttempted: '71' }),
    'Shooting this match: A 31 of 71 field goals; H 30 of 70 field goals. Call these field goals, not shots.');
  eq('module: more made than attempted is refused', two('basketball', { fieldGoalsMade: '71', fieldGoalsAttempted: '70' }, { fieldGoalsMade: '31', fieldGoalsAttempted: '71' }), '');
  eq('module: football and baseball have no line', [two('football', { totalShots: '30' }, { totalShots: '3' }), two('baseball', { totalShots: '30' }, { totalShots: '3' })], ['', '']);
  eq('module: a side with no name gives no line', line('soccer', { home: { name: '', stats: list({ totalShots: '19' }) }, away: { name: 'A', stats: list({ totalShots: '4' }) } }), '');

  const before = (mod.summarySides || (() => ({})))(summary('H', 'A', { totalShots: '20' }, { totalShots: '4' }, 'pre'));
  eq('module: a summary before the start gives no sides', [before.home, before.away], [null, null]);

  const prior = (h, a) => [...Array.from({ length: h }, (_, i) => sm(true, i < 3 ? 'save' : 'miss')), ...Array.from({ length: a }, (_, i) => sm(false, i < 1 ? 'goal' : 'miss'))];
  eq('earlier match: counts that disagreed with its score, home-away', past(prior(12, 2), 0, 1), 'shots 12-2, on target 3-1');
  eq('earlier match: counts that agreed with it are left out', past(prior(12, 2), 2, 1), '');
  eq('earlier match: no score, no counts', past(prior(12, 2), null, 1), '');
}

// ── 7. nothing else in src/ reads a provider's shot figures ─────────────────
{
  // A read is a property (.x), a name in quotes ('x') or a destructured name ({ x } = ...). A model's own parameter names are not reads.
  const F = '(?:totalShots|shotsOnTarget|shotsTotal|shots_on_target|total_shots|shots_on_goal|shotsOnGoal|sog|shotmap)';
  const READ = new RegExp(`(?:\\.|['"\`])${F}\\b|\\{[^{}]*\\b${F}\\b[^{}]*\\}\\s*=`, 'g');
  // file -> [matches outside comments, why they are not a second definition]
  const KNOWN = {
    'index.js': [6, 'the expected goals of one named goal, the FBref season table passed through under the provider\'s names, and three lines of the BSD route\'s field documentation'],
    'context-assembler.js': [1, 'the World Cup shot list, handed to countShotmap and pastMatchShots'],
    'bsd-finalize.js': [2, 'how long a stored shot list is, to judge whether the copy is fresh'],
    'ambient-do.js': [5, 'the live shot list forwarded to the client as BSD sends it'],
    'gio-r2-depth.js': [3, 'the process finding: the shot list is present, it is read through countsAsShot, and the provenance label names the field'],
    'player-measures.js': [2, 'the player-measure definition, scripts/player-measures.mjs byte for byte: it tests that the shot list is present and keeps the entries countsAsShot keeps. The shot rules are handed to it; it writes none'],
    'player-intel.js': [1, 'the stored full-time shot list of one match, taken out of the stored file and handed whole to the laboratory\'s built analyses together with countsAsShot and isOnTarget. Nothing is counted in that file'],
    'player-intel.bundle.js': [1, 'the laboratory\'s built analyses, a byte copy: the provenance label of a shot fact names the field it rests on. The shot lines are kept and marked by countsAsShot and isOnTarget, which the route hands in; the built file writes no shot rule'],
  };
  const found = {};
  for (const name of fs.readdirSync(SRC).filter(n => n.endsWith('.js') && n !== 'shot-figures.js').sort()) {
    const code = fs.readFileSync(path.join(SRC, name), 'utf8').split('\n').filter(l => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
    const n = (code.match(READ) || []).length;
    if (n) found[name] = n;
  }
  eq('census: provider shot fields are read only where listed (a new read belongs in src/shot-figures.js)', found,
    Object.fromEntries(Object.entries(KNOWN).map(([k, v]) => [k, v[0]]).sort()));
}

console.log(failed ? `SHOT-FIGURES FAILED: ${failed} of ${total}` : `SHOT-FIGURES OK: ${total} of ${total}. The writers, the route and the context assembler with stubbed feeds, the module, and a census of src/; not the live deploy, and not what the model writes.`);
process.exit(failed ? 1 : 0);
