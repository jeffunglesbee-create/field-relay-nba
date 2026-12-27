#!/usr/bin/env node
// The recap writers are given the shot figures of the match, under each sport's own name (owner, 2026-12-27).
//
// THE DEFECT. No writer was given a shot figure, and recaps said "3 shots" -- the number in an example in the writers' own
// instructions. Soccer separates shots from shots on target, hockey's shots are shots on goal, basketball counts field goals and
// three-pointers, football has no shot figure.
//
// WHAT THIS RUNS. The REAL worker (src/index.js): the cron's journalism cycle (POST /journalism/run), GET /v2/games?sport=nhl and
// POST /journalism/game-complete, against stubbed ESPN and NHL feeds; it reads the prompts they put on the queue. The last part
// runs src/shot-figures.js alone against figures that must not be stated.
//
// NOT covered (Rule 91): the live deploy, real ESPN/NHL payloads, what the model then writes, the World Cup and golf writers,
// live and pre-game briefs (the cron gives a figure only once a match is completed).
//
// Flags (scripts/mutate-shot-figures.mjs runs this against broken copies): --src <dir>
import { register } from 'node:module';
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

const feeds = { boards: {}, summaries: {}, nhl: [], landing: null, summaryReads: [] };
function stubFetch() {
  globalThis.fetch = async input => {
    const url = String(input?.url ?? input);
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
    complete: body => run('https://relay.test/journalism/game-complete', { method: 'POST', body: JSON.stringify(body) }),
  };
}

/** The figure lines of a prompt, each as the writer sees it: on a line of its own. */
const figures = prompt => (prompt === undefined ? 'no job' : prompt.split('\n').filter(l => /^(Shot figures|Shots on goal|Shooting) this match:/.test(l)));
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
      event('900001', 'Arsenal', 'Leeds', 2, 1, 'post', sc(19, 6), sc(9, 4)),
      event('900002', 'Fulham', 'Everton', 1, 0, 'in', sc(8, 3), sc(5, 1)),
      event('900003', 'Brentford', 'Wolves', 0, 0, 'post', sc(0, 0), sc(0, 0)),
    ],
    'basketball/nba': [event('900004', 'Wizards', 'Blazers', 123, 113, 'post', bb(45, 90, 15, 36), bb(42, 107, 10, 40))],
    'hockey/nhl': [
      event('900005', 'Panthers', 'Lightning', 4, 1, 'post', { saves: '15' }, { saves: '38' }),
      event('900006', 'Predators', 'Wings', 3, 1, 'post', { saves: '20' }, { saves: '30' }),
    ],
    'football/nfl': [event('900007', 'Colts', 'Bengals', 23, 41, 'post', sc(3, 1), sc(3, 1))],
  };
  feeds.summaries = { 900005: summary('Panthers', 'Lightning', { shotsTotal: '42' }, { shotsTotal: '16' }) };   // 900006: the summary fails
  feeds.summaryReads = [];
  const jobs = await world().cycle();
  eq('cron, soccer: shots and shots on target, home side first', figures(jobs['900001']), [SOCCER]);
  eq('cron, soccer: the game line itself is unchanged by it', /shot/i.test(gameData(jobs['900001'])), false);
  eq('cron, a match still in play gets no figure', figures(jobs['900002']), []);
  eq('cron, soccer with ESPN sending 0 and 0 (no shot data): no figure', figures(jobs['900003']), []);
  eq('cron, basketball: field goals and three-pointers, away side first', figures(jobs['900004']), [NBA]);
  eq('cron, hockey: shots on goal, read from the match summary', figures(jobs['900005']), [NHL]);
  eq('cron, hockey with a failed summary: the recap is still asked for, without a figure', figures(jobs['900006']), []);
  eq('cron, football: no figure, whatever the feed holds', figures(jobs['900007']), []);
  eq('cron: the summary is read only for hockey', feeds.summaryReads.filter(r => !r.startsWith('hockey:')), []);
  eq('cron: once for each finished hockey match', feeds.summaryReads.sort(), ['hockey:900005', 'hockey:900006']);
}

// ── 2. the NHL finals path ──────────────────────────────────────────────────
{
  const side = (abbrev, name, score) => ({ abbrev, name: { default: name }, score });
  const game = id => ({ id, gameState: 'FINAL', startTimeUTC: `${DAY}T17:00:00Z`, homeTeam: side('BOS', 'Boston Bruins', 4), awayTeam: side('NYR', 'New York Rangers', 2) });
  const stars = { summary: { threeStars: [{ name: { default: 'A. Skater' }, teamAbbrev: 'BOS', goals: 2, assists: 1 }] } };
  feeds.boards = {};
  feeds.nhl = [game(2026020999)];
  feeds.landing = { ...stars, homeTeam: { sog: 42 }, awayTeam: { sog: 16 } };
  const job = Object.values(await world().nhlPull())[0];
  eq('nhl final: shots on goal from the landing feed, away side first', figures(job),
    ['Shots on goal this match: New York Rangers 16; Boston Bruins 42. These are shots on goal: call them that.']);
  eq('nhl final: the three stars are still there', /THREE STARS:\nA\. Skater \(BOS\): 2G 1A/.test(job || ''), true);
  feeds.landing = stars;
  eq('nhl final with no sog in the feed: no figure', figures(Object.values(await world().nhlPull())[0]), []);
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
  eq('game-complete: a match that has not started gets no figure', figures((await world().complete(body))['900010']), []);
}

// ── 4. the module: what must not be stated ──────────────────────────────────
{
  const mod = await import(pathToFileURL(path.join(SRC, 'shot-figures.js')).href).catch(e => ({ missing: e.code || e.message }));
  const line = mod.shotFiguresLine || (() => `no module (${mod.missing})`);
  const two = (family, h, a) => line(family, { home: { name: 'H', stats: list(h) }, away: { name: 'A', stats: list(a) } });
  eq('module: one side without a figure gives no line', two('soccer', { totalShots: '9' }, {}), '');
  eq('module: shots on target of 0 and 0 are not stated, and the line says so', two('soccer', { totalShots: '9', shotsOnTarget: '0' }, { totalShots: '1', shotsOnTarget: '0' }),
    'Shot figures this match: H 9 shots; A 1 shot. Shots on target are not given: state none.');
  eq('module: shots on target missing on one side', two('soccer', { totalShots: '9', shotsOnTarget: '2' }, { totalShots: '4' }),
    'Shot figures this match: H 9 shots; A 4 shots. Shots on target are not given: state none.');
  eq('module: a value that is not a count is no figure', two('soccer', { totalShots: '-' }, { totalShots: '4' }), '');
  eq('module: basketball without three-pointers states field goals only', two('basketball', { fieldGoalsMade: '30', fieldGoalsAttempted: '70' }, { fieldGoalsMade: '31', fieldGoalsAttempted: '71' }),
    'Shooting this match: A 31 of 71 field goals; H 30 of 70 field goals. Call these field goals, not shots.');
  eq('module: more made than attempted is refused', two('basketball', { fieldGoalsMade: '71', fieldGoalsAttempted: '70' }, { fieldGoalsMade: '31', fieldGoalsAttempted: '71' }), '');
  eq('module: hockey with 0 and 0 gives no line', two('hockey', { shotsTotal: '0' }, { shotsTotal: '0' }), '');
  eq('module: football and baseball have no line', [two('football', { totalShots: '3' }, { totalShots: '3' }), two('baseball', { totalShots: '3' }, { totalShots: '3' })], ['', '']);
  eq('module: a side with no name gives no line', line('soccer', { home: { name: '', stats: list({ totalShots: '9' }) }, away: { name: 'A', stats: list({ totalShots: '4' }) } }), '');
}

console.log(failed ? `SHOT-FIGURES FAILED: ${failed} of ${total}` : `SHOT-FIGURES OK: ${total} of ${total}. Covers the three recap writers through the real worker with stubbed feeds; not the live deploy, and not what the model writes.`);
process.exit(failed ? 1 : 0);
