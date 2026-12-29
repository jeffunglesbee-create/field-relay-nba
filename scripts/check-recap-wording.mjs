#!/usr/bin/env node
// Two things a recap writer is told depend on the game it is writing about (owner, 2026-12-27).
//
// 1. A SERIES IS MENTIONED ONLY FOR AN NHL PLAYOFF GAME. The NHL result writer asked every game what it "means for the series or
//    standings", and both hockey voice exemplars are playoff games; 16 of its 53 regular-season recaps stored since 2026-12-21
//    said "series". The NHL's own game id says which games are playoff games.
// 2. A NUMBER FROM A GAME UNDER WAY IS NOT A SEASON NUMBER. "This season" is right before a game; once it has started a number
//    from this game takes "in this game" (NFL recaps said "73 rushing yards this season" of one game's yards). A prompt for a
//    game that has not started is unchanged.
//
// WHAT THIS RUNS. The pure functions, then the REAL worker (src/index.js): GET /v2/games?sport=nhl (the NHL result writer), POST
// /journalism/game-complete and the cron's journalism cycle (POST /journalism/run), against stubbed ESPN and NHL feeds.
//
// NOT covered (Rule 91): the live deploy, what the model then writes, the admin backfill route and the nightly game-brief
// backfill (they need archive rows), prompts the client builds itself, and briefs already stored.
//
// Flags (scripts/mutate-recap-wording.mjs runs this against broken copies): --src <dir>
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

const load = f => import(pathToFileURL(path.join(SRC, f)).href);
const q = await load('journalism-quality.js');
const record = await load('prompt-record.js');
const playoffById = typeof q.nhlPlayoffById === 'function' ? q.nhlPlayoffById : () => 'no function';

// ── 1. the pure functions ─────────────────────────────────────────────
const exemplars = t => (t.match(/— Exemplar ([A-Z])/g) || []).map(m => m.slice(-1)).join('');
const timeRule = t => t.split('\n').find(l => l.startsWith('- TIME-PERIOD ANCHORING')) || '';
/** What a prompt tells its writer about the window of a number. */
const windowTold = prompt => {
  const rule = timeRule(prompt || '');
  if (!rule) return 'no rule';
  const offered = (rule.match(/Acceptable qualifiers: (.*?)\. Bare numbers/) || [])[1] || '';
  return {
    offersThisSeason: offered.includes('"this season"'),
    offersThisGame: offered.includes('"in this game"') ? 'game' : offered.includes('"in this match"') ? 'match' : false,
    saysNever: /never "this season"/.test(rule),
  };
};
const BEFORE = { offersThisSeason: true, offersThisGame: false, saysNever: false };
const STARTED = { offersThisSeason: false, offersThisGame: 'game', saysNever: true };
const STARTED_SOCCER = { offersThisSeason: false, offersThisGame: 'match', saysNever: true };

eq('a playoff game id', playoffById('2026030111'), true);
eq('a playoff game id with its prefix', playoffById('nhl:2026030111'), true);
eq('a regular-season game id', playoffById('2026020585'), false);
eq('a pre-season game id', playoffById('2026010001'), false);
eq('an ESPN id is not an NHL id', playoffById('401873150'), null);
eq('no id at all', playoffById(undefined), null);
eq('an NHL regular-season writer gets no exemplar (both hockey ones are playoff games)', exemplars(q.voiceRegisterFor('NHL', { playoff: false })), '');
eq('and keeps the rest of the voice', /FIELD VOICE FRAMING/.test(q.voiceRegisterFor('NHL', { playoff: false })) && /ANTI-EXEMPLAR/.test(q.voiceRegisterFor('NHL', { playoff: false })), true);
eq('and no heading left over with nothing under it', /POST-MATCH EXEMPLARS/.test(q.voiceRegisterFor('NHL', { playoff: false })), false);
eq('an NHL playoff writer keeps both', q.voiceRegisterFor('NHL', { playoff: true }), q.voiceRegisterFor('NHL'));
eq('another sport is not touched by it', q.voiceRegisterFor('NBA', { playoff: false }), q.voiceRegisterFor('NBA'));

for (const sport of ['NBA', 'NHL', 'NFL', 'MLB', 'EPL', 'golf', null]) {
  eq(`${sport}: a game not started is told what it always was`, q.proseStyleFor(sport, { started: false }), q.proseStyleFor(sport));
}
eq('before a game: "this season" is offered', windowTold(q.proseStyleFor('NFL')), BEFORE);
eq('once started: "in this game" in its place', windowTold(q.proseStyleFor('NFL', { started: true })), STARTED);
eq('once started, soccer says match', windowTold(q.proseStyleFor('EPL', { started: true })), STARTED_SOCCER);
eq('the rest of the style block is the same', q.proseStyleFor('NFL', { started: true }).split('\n').filter(l => !l.startsWith('- TIME-PERIOD')),
  q.proseStyleFor('NFL').split('\n').filter(l => !l.startsWith('- TIME-PERIOD')));
const offersSeries = t => /Acceptable qualifiers: [^.]*?"this series"/.test(timeRule(t || ''));
eq('NHL regular season, started: "this series" is not offered', offersSeries(q.proseStyleFor('NHL', { started: true, playoff: false })), false);
eq('NHL playoff, started: "this series" is offered', offersSeries(q.proseStyleFor('NHL', { started: true, playoff: true })), true);
eq('baseball plays series in the regular season, so it keeps the phrase', offersSeries(q.proseStyleFor('MLB', { started: true, playoff: false })), true);
const variants = q.styleRuleVariants();
eq('the NHL regular-season started lines are known to the leak check too', q.proseStyleFor('NHL', { started: true, playoff: false }).split('\n').filter(l => !variants.includes(l)), []);
for (const sport of ['NBA', 'NFL', 'MLB', 'EPL', null]) {
  eq(`${sport}: every started line is known to the prompt-example leak check`, q.proseStyleFor(sport, { started: true }).split('\n').filter(l => !variants.includes(l)), []);
}
const blocks = record.staticCandidates().map(c => c.text);
eq('the prompt record stores the started style block once', blocks.includes(q.proseStyleFor('NFL', { started: true })), true);
eq('and the NHL regular-season style block', blocks.includes(q.proseStyleFor('NHL', { started: true, playoff: false })), true);
eq('and the NHL regular-season voice block', blocks.includes(q.voiceRegisterFor('NHL', { playoff: false })), true);

// ── 2. the real writers ───────────────────────────────────────────────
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

const type = state => (state === 'post' ? { completed: true, state: 'post', name: 'STATUS_FINAL', description: 'Final' }
  : state === 'in' ? { completed: false, state: 'in', name: 'STATUS_IN_PROGRESS', description: 'In Progress' }
    : { completed: false, state: 'pre', name: 'STATUS_SCHEDULED', description: 'Scheduled' });
const event = (id, home, away, hs, as, state) => ({
  id, name: `${away} at ${home}`, date: `${DAY}T17:00Z`,
  competitions: [{ date: `${DAY}T17:00Z`, status: { type: type(state), period: 2 },
    competitors: [
      { homeAway: 'home', score: String(hs), team: { id: `h${id}`, displayName: home, shortDisplayName: home } },
      { homeAway: 'away', score: String(as), team: { id: `a${id}`, displayName: away, shortDisplayName: away } },
    ] }],
});

const feeds = { boards: {}, nhl: [] };
function stubFetch() {
  globalThis.fetch = async input => {
    const url = String(input?.url ?? input);
    const board = /\/sports\/([a-z]+)\/([a-z0-9._-]+)\/scoreboard/.exec(url);
    if (board && !url.includes('workers.dev')) return Response.json({ events: feeds.boards[`${board[1]}/${board[2]}`] || [] });
    if (url.includes('field-claude-proxy')) return Response.json({ content: [{ type: 'text', text: 'The home side took the points on Saturday, scoring twice and holding the visitors to a single goal all afternoon.' }] });
    if (url.includes('api-web.nhle.com/v1/scoreboard/now')) return Response.json({ gamesByDate: [{ date: DAY, games: feeds.nhl }] });
    if (url.includes('/landing')) return Response.json({ summary: { threeStars: [{ name: { default: 'A. Skater' }, teamAbbrev: 'BOS', position: 'C', goals: 2, assists: 1 }] } });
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

const worker = (await load('index.js')).default;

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

const ASK = 'Include: three-star performers, key moment or turning point, what this means for the ';
const asked = prompt => ((prompt || '').split('\n').find(l => l.startsWith(ASK)) || 'no ask').slice(ASK.length);
const nhlGame = id => ({ id, gameState: 'OFF', startTimeUTC: `${DAY}T17:00:00Z`, periodDescriptor: { number: 3, periodType: 'REG' }, venue: { default: 'Rink' },
  homeTeam: { name: { default: 'Panthers' }, abbrev: 'FLA', score: 1 }, awayTeam: { name: { default: 'Bruins' }, abbrev: 'BOS', score: 4 } });

// the NHL result writer
{
  const written = async id => { feeds.boards = {}; feeds.nhl = [nhlGame(id)]; return Object.values(await world().nhlPull())[0]; };
  const regular = await written(2026020999);
  eq('NHL result, regular season: asks about the standings alone', asked(regular), 'standings.');
  eq('NHL result, regular season: no playoff exemplar', exemplars(regular || 'no job — Exemplar ?'), '');
  const playoff = await written(2026030111);
  eq('NHL result, playoff: asks about the series too', asked(playoff), 'series or standings.');
  eq('NHL result, playoff: both playoff exemplars', exemplars(playoff || ''), 'CG');
}

// the writer a finished game calls
{
  const written = async (sport, gameId) => { feeds.boards = {}; feeds.nhl = []; return (await world().complete({ sport, gameId, home: 'Panthers', away: 'Bruins', homeScore: 1, awayScore: 4 }))[gameId]; };
  const regular = await written('NHL', '2026020585');
  eq('game complete, NHL regular season: no playoff exemplar', exemplars(regular || 'no job — Exemplar ?'), '');
  eq('game complete, NHL regular season: the game is over, so "in this game"', windowTold(regular), STARTED);
  eq('game complete, NHL regular season: "this series" is not offered', offersSeries(regular), false);
  const playoff = await written('NHL', '2026030111');
  eq('game complete, NHL playoff: both exemplars', exemplars(playoff || ''), 'CG');
  eq('game complete, NHL playoff: "this series" is offered', offersSeries(playoff), true);
  eq('game complete, NFL: "in this game"', windowTold(await written('NFL', '401873150')), STARTED);
}

// the cron's per-game loop
{
  feeds.nhl = [];
  feeds.boards = { 'football/nfl': [
    event('900101', 'Dolphins', 'Chargers', 20, 22, 'post'),
    event('900102', 'Colts', 'Bengals', 10, 14, 'in'),
    event('900103', 'Jets', 'Patriots', 0, 0, 'pre'),
  ] };
  feeds.boards['hockey/nhl'] = [event('900201', 'Panthers', 'Bruins', 1, 4, 'post')];
  const jobs = await world().cycle();
  eq('cron, a finished regular-season NHL game: "in this game", and no "this series"', [windowTold(jobs['900201']), offersSeries(jobs['900201'])], [STARTED, false]);
  eq('cron, a finished game', windowTold(jobs['900101']), STARTED);
  eq('cron, a game in play', windowTold(jobs['900102']), STARTED);
  eq('cron, a game not started: "this season" as before', windowTold(jobs['900103']), BEFORE);
}

out(`${failed ? 'FAILED' : 'PASSED'}: ${total - failed}/${total}\n`);
out(`coverage: the NHL result writer, the game-complete writer and the cron per-game writer; NOT the two backfill writers, the live deploy, or what a model writes\n`);
process.exit(failed ? 1 : 0);
