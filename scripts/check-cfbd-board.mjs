#!/usr/bin/env node
/**
 * GET /v2/games?sport=cfb: the vendor's values on each side (src/cfbd.js, 2026-12-04; item 4 of docs/CC-CMD-2026-12-03-cross-sport-relay-plan.md).
 *
 * THIS RUNS THE ROUTE: the real src/index.js default export over a pinned clock (2026-12-04) and a fetch stub that serves ESPN's scoreboard and CollegeFootballData.com (CFBD), with a Map KV as
 * KALI_CACHE. The ESPN events are SYNTHETIC stand-ins carrying the fields adaptESPNFootball reads (no real CFB scoreboard was captured in the repo: outbox/fixture-cfb-2026-09-12.json is the
 * archive's, not ESPN's); the ids and school names are stand-ins too, and nothing here asserts what any real team's id is. What is REAL is the join's SHAPE, measured on 2026-12-04 on a runner
 * (outbox/cfbd-source-probe-20261204T181458Z.json): /teams/fbs rows have an integer `id` and a string `school`; the rating rows have a string `team` and (Elo) an integer `elo`, (SP+) a fractional or whole
 * `rating` and an integer `ranking` that is null on the one `nationalAverages` row, (FPI) a fractional `fpi`; SP+ and FPI rows carry nested objects that are not forwarded. The key is a fake string.
 *
 * INDEX_MODULE points the worker elsewhere; scripts/mutate-cfbd-board.mjs uses it (and copies src/ with one file changed).
 */
import { register } from 'node:module';
import { pathToFileURL } from 'node:url';
import { resolve, dirname } from 'node:path';

register('data:text/javascript,' + encodeURIComponent(
  "export async function resolve(s, c, next) { if (s === '@cloudflare/puppeteer') return { url: 'data:text/javascript,export default {}', shortCircuit: true }; return next(s, c); }"));

const unhandled = [];
process.on('unhandledRejection', (e) => { unhandled.push(String(e && e.message ? e.message : e).slice(0, 80)); });
process.on('uncaughtException', (e) => { unhandled.push(String(e && e.message ? e.message : e).slice(0, 80)); });

const RealDate = Date;
let CLOCK = RealDate.parse('2026-12-04T15:00:00Z');
class PinnedDate extends RealDate {
  constructor(...a) { if (a.length) super(...a); else super(CLOCK); }
  static now() { return CLOCK; }
}
globalThis.Date = PinnedDate;

const INDEX = resolve(process.env.INDEX_MODULE || 'src/index.js');
const worker = (await import(pathToFileURL(INDEX).href)).default;
const cfbd = await import(pathToFileURL(resolve(dirname(INDEX), 'cfbd.js')).href);
const KEY = 'TEST-KEY-not-a-real-key-0123456789';
const SECRET_DETAIL = 'secret-vendor-detail-9f3';
const VENDOR = 'https://api.collegefootballdata.com';
const URLS = { teams: `${VENDOR}/teams/fbs?year=2026`, elo: `${VENDOR}/ratings/elo?year=2026`, sp: `${VENDOR}/ratings/sp?year=2026`, fpi: `${VENDOR}/ratings/fpi?year=2026` };

// ── the stub ───────────────────────────────────────────────────────────────────────────────────────
let seen = [];
let espnEvents = [];
let bodies = {};                  // vendor URL -> the rows it answers
let vendor = { status: 200, delayMs: 0, reject: false, per: {} };   // per[url] = { status } answers ONE URL differently
const logged = [];
const say = console.log.bind(console);
for (const m of ['log', 'info', 'debug', 'warn', 'error', 'trace']) console[m] = (...a) => { logged.push(a.map(x => typeof x === 'string' ? x : x instanceof Error ? String(x.stack || x) : (() => { try { return JSON.stringify(x); } catch (_) { return String(x); } })()).join(' ')); };
globalThis.fetch = async (input, init = {}) => {
  const url = String(typeof input === 'string' ? input : input.url);
  seen.push({ url, init });
  if (/^https:\/\/site\.api\.espn\.com\/apis\/site\/v2\/sports\/football\/(college-football|nfl)\/scoreboard\?dates=\d{8}$/.test(url)) return Response.json({ events: espnEvents });
  if (/^https:\/\/site\.api\.espn\.com\/apis\/site\/v2\/sports\/basketball\/mens-college-basketball\/scoreboard\?dates=\d{8}/.test(url)) return Response.json({ events: [] });
  if (url === 'https://sports.bzzoiro.com/api/v2/events/live/') return Response.json({ events: [] });
  if (url.startsWith(VENDOR + '/')) {
    if (vendor.delayMs) await new Promise(r => setTimeout(r, vendor.delayMs));
    if (vendor.reject) throw new TypeError(`network down ${SECRET_DETAIL}`);
    const status = vendor.per[url] && 'status' in vendor.per[url] ? vendor.per[url].status : vendor.status;
    if (status !== 200) return new Response(`vendor said no ${SECRET_DETAIL}`, { status });
    return new Response(JSON.stringify(bodies[url] ?? []), { status: 200, headers: { 'Content-Type': 'application/json', 'X-CallLimit-Remaining': '74990' } });
  }
  throw new Error('check: an unexpected fetch to ' + url);
};
globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };
const makeKv = ({ failGet = false } = {}) => {
  const m = new Map(), meta = new Map();
  const read = async k => { if (failGet) throw new Error(`KV GET failed ${SECRET_DETAIL}`); return m.has(k) ? m.get(k) : null; };
  return { m, meta, get: read, getWithMetadata: async k => ({ value: await read(k), metadata: meta.has(k) ? meta.get(k) : null }),
           put: async (k, v, o) => { await new Promise(r => setTimeout(r, 3)); m.set(k, v); if (o && o.metadata) meta.set(k, o.metadata); } };
};
const makeLimiter = () => ({ limit: async () => ({ success: true }) });
const ctx = () => { const waits = []; return { waitUntil: p => waits.push(p), passThroughOnException() {}, flush: () => Promise.allSettled(waits) }; };
const withKey = (kv, extra = {}) => ({ CBBD_API_KEY: KEY, KALI_CACHE: kv, CBBD_RATE: makeLimiter(), BSD_API_TOKEN: 'bsd-test-token', ...extra });

async function call(path, env) {
  seen = [];
  const c = ctx();
  let r, ms = null;
  try {
    const t0 = performance.now();
    r = await worker.fetch(new Request(`http://relay.test${path}`, { method: 'GET' }), env, c);
    ms = performance.now() - t0;
    await c.flush();
  } catch (e) { return { status: `THREW ${e && e.message}`, body: null, games: [], vendor: [], ms }; }
  const text = await r.text();
  let body = null; try { body = JSON.parse(text); } catch (_) { /* not JSON */ }
  return { status: r.status, text, body, games: body?.games ?? [], vendor: seen.filter(s => s.url.startsWith(VENDOR + '/')), urls: seen.map(s => s.url), ms, headers: Object.fromEntries([...r.headers.entries()]) };
}

let total = 0, passed = 0, finished = false;
process.on('exit', () => { if (finished) return; say(`FAIL  the check ended before its last assertion (${total} ran): a promise never settled`); say(`${passed} of ${total + 1} passed.`); process.exitCode = 1; });
const eq = (label, got, want) => { total++; const g = JSON.stringify(got), w = JSON.stringify(want); if (g === w) { passed++; return; } say(`FAIL  ${label}\n        got  ${g}\n        want ${w}`); };

// ── fixtures: SYNTHETIC ESPN events, and vendor rows with the measured keys and kinds ─────────────────────
const side = (homeAway, id, name, abbr, score, rank) => ({ homeAway, score: String(score), team: id === null ? { displayName: name, abbreviation: abbr } : { id: String(id), displayName: name, abbreviation: abbr }, curatedRank: { current: rank } });
const event = (id, date, a, b, statusName, state) => ({ id, date, week: { number: 14 }, competitions: [{ competitors: [a, b], status: { period: 2, displayClock: '7:00', type: { name: statusName, state } }, venue: { fullName: 'Stand-in Stadium' }, broadcasts: [] }] });
const EVENTS = [
  event('9001', '2026-12-05T17:00Z', side('home', 101, 'Alpha State Rams', 'ALP', 31, 5), side('away', 102, 'Beta Tech Owls', 'BET', 24, 99), 'STATUS_FINAL', 'post'),
  event('9002', '2026-12-05T20:00Z', side('home', 103, 'Gamma Tigers', 'GAM', 0, 99), side('away', 999, 'Some FCS Team', 'FCS', 0, 99), 'STATUS_SCHEDULED', 'pre'),
  event('9003', '2026-12-05T23:00Z', side('home', 104, 'Delta Bears', 'DEL', 10, 12), side('away', null, 'No Id University', 'NOI', 7, 99), 'STATUS_IN_PROGRESS', 'in'),
];
const TEAMS = [{ id: 101, school: 'Alpha State', conference: 'X' }, { id: 102, school: 'Beta Tech', conference: 'X' }, { id: 103, school: 'Gamma', conference: 'Y' }, { id: 104, school: 'Delta', conference: 'Y' }];
const ELO = [{ year: 2026, team: 'Alpha State', conference: 'X', elo: 2100 }, { year: 2026, team: 'Beta Tech', conference: 'X', elo: 1500 }, { year: 2026, team: 'Gamma', conference: 'Y', elo: 1721 }, { year: 2026, team: 'Delta', conference: 'Y', elo: 1650 }];
const SP = [
  { year: 2026, team: 'Alpha State', conference: 'X', rating: 30.5, ranking: 2, offense: { rating: 40, ranking: 1 }, defense: { rating: 20, ranking: 9 }, specialTeams: { rating: 1 } },
  { year: 2026, team: 'Beta Tech', conference: 'X', rating: -2, ranking: 80, offense: { rating: 1 }, defense: { rating: 2 }, specialTeams: { rating: 0 } },
  { year: 2026, team: 'Gamma', conference: 'Y', rating: 12.25, ranking: 44, offense: {}, defense: {}, specialTeams: {} },
  { year: 2026, team: 'Delta', conference: 'Y', rating: 0.5, ranking: 70, offense: {}, defense: {}, specialTeams: {} },
  { year: 2026, team: 'nationalAverages', conference: null, rating: 7.5, ranking: null, offense: {}, defense: {}, specialTeams: {} },
];
const FPI = [{ year: 2026, team: 'Alpha State', conference: 'X', fpi: 24.125, resumeRanks: { fpi: 3 }, efficiencies: { overall: 1 } }, { year: 2026, team: 'Beta Tech', conference: 'X', fpi: -3.5, resumeRanks: {}, efficiencies: {} }, { year: 2026, team: 'Gamma', conference: 'Y', fpi: 6.75, resumeRanks: {}, efficiencies: {} }, { year: 2026, team: 'Delta', conference: 'Y', fpi: 1.25, resumeRanks: {}, efficiencies: {} }];
const setVendor = (teams = TEAMS, elo = ELO, sp = SP, fpi = FPI) => { bodies = { [URLS.teams]: teams, [URLS.elo]: elo, [URLS.sp]: sp, [URLS.fpi]: fpi }; vendor = { status: 200, delayMs: 0, reject: false, per: {} }; };
const WANT = {
  '9001': { home: { elo: 2100, spRating: 30.5, spRank: 2, fpi: 24.125 }, away: { elo: 1500, spRating: -2, spRank: 80, fpi: -3.5 } },
  '9002': { home: { elo: 1721, spRating: 12.25, spRank: 44, fpi: 6.75 }, away: null },
  '9003': { home: { elo: 1650, spRating: 0.5, spRank: 70, fpi: 1.25 }, away: null },
};
const board = async (env, { sport = 'cfb', date = '2026-12-05', events = EVENTS } = {}) => { espnEvents = events; return call(`/v2/games?sport=${sport}&date=${date}`, env); };
const sidesOf = (r) => r.games.flatMap(g => [g.home, g.away]);
const byId = (r) => Object.fromEntries(r.games.map(g => [g.espnEventId, { home: g.home.cfbd, away: g.away.cfbd }]));

// ═════════════════════════ the board's values ═══════════════════════════════════════════════════════
setVendor();
const kv1 = makeKv(), env1 = withKey(kv1);
const r1 = await board(env1);
eq('B1 a cfb board is a 200 with all three games, and reads the vendor exactly four URLs (the team table and three ratings, current season 2026), each with the Bearer key', [r1.status, r1.games.length, r1.vendor.map(s => s.url).sort(), r1.vendor.every(s => s.init.headers.Authorization === `Bearer ${KEY}`)], [200, 3, Object.values(URLS).sort(), true]);
eq('B2 ... each joined side carries exactly the four values, forwarded as sent: ESPN id -> /teams/fbs id -> school -> rating rows by team name', byId(r1), WANT);
eq('B3 ... the envelope names the season, source and credit, and counts: six sides, four joined (an FCS side and a side with no ESPN id are not)', r1.body.cfbd, { ok: true, season: 2026, at: '2026-12-04T15:00:00.000Z', source: 'api.collegefootballdata.com', credit: 'Data provided by CollegeFootballData.com.', sides: 6, joined: 4 });
eq('B4 a side that did not join has `cfbd: null` (the key is there, the value is null); a side that did has an object', sidesOf(r1).map(s => s.cfbd === null ? 'null' : typeof s.cfbd), ['object', 'object', 'object', 'null', 'object', 'null']);
eq('B5 only the four fields are copied: no nested SP+ or FPI object, no conference, no team name, no year', [...new Set(sidesOf(r1).filter(s => s.cfbd).map(s => Object.keys(s.cfbd).sort().join()))], ['elo,fpi,spRank,spRating']);
eq('B6 the `nationalAverages` row (no team, rank null) reaches no side', JSON.stringify(r1.body).includes('7.5'), false);
eq('B7 each side carries ESPN\'s team id as a string, as sent, null when ESPN sent none; the other side fields are unchanged', sidesOf(r1).map(s => s.teamId), ['101', '102', '103', '999', '104', null]);
eq('B7b ... and a game still has the football adapter\'s own fields (name, abbr, score, curatedRank on a side; sport cfb, league NCAAF)', [Object.keys(r1.games[0].home).sort().join(), r1.games.map(g => [g.sport, g.league].join())], ['abbr,cfbd,curatedRank,name,score,teamId', ['cfb,NCAAF', 'cfb,NCAAF', 'cfb,NCAAF']]);
eq('B8 the board holds the map in KV: one key for the season, a map of the four teams', (() => { try { return Object.keys(JSON.parse(kv1.m.get('cfbd-board:v1:2026'))).sort(); } catch (_) { return 'no map'; } })(), ['101', '102', '103', '104']);

const r2 = await board(env1);
eq('B9 the next request is served from that map: the same values and no vendor read at all', [byId(r2), r2.vendor.length], [WANT, 0]);
kv1.m.delete('cfbd-board:v1:2026');
const r3 = await board(env1);
eq('B10 with the map gone, it is rebuilt from the four CACHED vendor reads: the same values and still no vendor call (the answers are in KV for 24 h and 6 h)', [byId(r3), r3.vendor.length], [WANT, 0]);
kv1.m.set('cfbd-board:v1:2026', 'not json');
const r3b = await board(env1);
eq('B10b a stored map that does not parse is no memory: rebuilt, the same values', byId(r3b), WANT);

// the season rule
{
  setVendor();
  const old = await board(withKey(makeKv()), { date: '2025-12-06' });
  eq('B11 a board for last season reads nothing from the vendor: the envelope says so and no side carries a cfbd key', [old.status, old.body.cfbd, old.vendor.length, sidesOf(old).some(s => 'cfbd' in s)], [200, { ok: false, why: 'not-the-current-season', season: 2025 }, 0, false]);
  const jan = await board(withKey(makeKv()), { date: '2027-01-09' });
  eq('B12 January belongs to the season that began the year before (the CFP and bowls): a 2027-01-09 board is season 2026, read now', [jan.body.cfbd.ok, jan.body.cfbd.season, jan.vendor.length], [true, 2026, 4]);
  espnEvents = []; const none = await call('/v2/games?sport=cfb&date=2026-12-05', withKey(makeKv()));
  eq('B13 a board with no games reads nothing from the vendor and its envelope has no cfbd key at all', [none.status, none.body.count, 'cfbd' in none.body, none.vendor.length], [200, 0, false, 0]);
}

// the board is still the board
{
  const noKv = await board({ CBBD_API_KEY: KEY, CBBD_RATE: makeLimiter(), BSD_API_TOKEN: 'bsd-test-token' });
  eq('F1 no KV binding: the board is a 200 with all games, the envelope names it (cache-missing), no side has a cfbd key, the vendor is not asked', [noKv.status, noKv.games.length, noKv.body.cfbd, sidesOf(noKv).some(s => 'cfbd' in s), noKv.vendor.length], [200, 3, { ok: false, why: 'cache-missing', season: 2026 }, false, 0]);
  setVendor(); vendor.status = 500;
  const down = await board(withKey(makeKv()));
  eq('F2 a vendor that answers 500: still a 200 with every game; the envelope says which read failed (teams-500) and no side has a cfbd key', [down.status, down.games.length, down.body.cfbd, sidesOf(down).some(s => 'cfbd' in s)], [200, 3, { ok: false, why: 'teams-500', season: 2026 }, false]);
  setVendor(); vendor.per[URLS.sp] = { status: 403 };
  const sp403 = await board(withKey(makeKv()));
  eq('F3 one rating read refused (SP+ 403): the whole board has no values, and says which: sp-403', [sp403.status, sp403.body.cfbd, sidesOf(sp403).some(s => 'cfbd' in s)], [200, { ok: false, why: 'sp-403', season: 2026 }, false]);
  setVendor(); vendor.reject = true;
  const net = await board(withKey(makeKv()));
  eq('F4 a vendor that does not answer: teams-network, the board is whole', [net.status, net.body.cfbd.why, net.games.length], [200, 'teams-network', 3]);
  setVendor();
  const noKey = await board(withKey(makeKv(), { CBBD_API_KEY: '' }));
  eq('F5 no key: teams-key-missing, no vendor call, the board is whole', [noKey.status, noKey.body.cfbd.why, noKey.vendor.length, noKey.games.length], [200, 'teams-key-missing', 0, 3]);
  const noLim = await board({ CBBD_API_KEY: KEY, KALI_CACHE: makeKv(), BSD_API_TOKEN: 'bsd-test-token' });
  eq('F6 no rate limiter: it fails closed, teams-limiter-missing, the vendor is not asked', [noLim.body.cfbd.why, noLim.vendor.length], ['teams-limiter-missing', 0]);
  const kvDown = await board(withKey(makeKv({ failGet: true })));
  eq('F7 a KV that cannot be read is not a miss: cache-unreadable, and the vendor is not asked', [kvDown.status, kvDown.body.cfbd.why, kvDown.vendor.length], [200, 'cache-unreadable', 0]);
  setVendor(); bodies[URLS.teams] = {};
  const notArr = await board(withKey(makeKv()));
  eq('F8 a vendor body that is not an array: teams-not-an-array', notArr.body.cfbd.why, 'teams-not-an-array');
  setVendor([{ id: 1, school: 'Nobody' }]);
  const emptyJoin = await board(withKey(makeKv()));
  eq('F9 a team table whose teams hold no ids the board has still builds (a map of one team); every side is null and the envelope counts zero joined', [emptyJoin.body.cfbd.ok, emptyJoin.body.cfbd.joined, sidesOf(emptyJoin).every(s => s.cfbd === null)], [true, 0, true]);
  setVendor([]);
  const emptyT = await board(withKey(makeKv()));
  eq('F10 an empty team table is no map: no-teams-for-season', emptyT.body.cfbd, { ok: false, why: 'no-teams-for-season', season: 2026 });
}

// the join refuses what it cannot tell apart, and forwards what it is given
{
  setVendor([...TEAMS, { id: 101, school: 'Alpha Duplicate' }]);
  const dupId = await board(withKey(makeKv()));
  eq('J1 a team id two rows hold is refused, not resolved: that side reads null and the others are unchanged', [byId(dupId)['9001'], byId(dupId)['9002']], [{ home: null, away: WANT['9001'].away }, WANT['9002']]);
  setVendor([...TEAMS, { id: 105, school: 'Gamma' }]);
  const dupSchool = await board(withKey(makeKv()));
  eq('J2 a school name two team rows hold has no ratings (a rating row cannot be told apart between them): the side joins with four nulls', byId(dupSchool)['9002'].home, { elo: null, spRating: null, spRank: null, fpi: null });
  setVendor(TEAMS, [...ELO, { year: 2026, team: 'Delta', conference: 'Y', elo: 1 }]);
  const dupElo = await board(withKey(makeKv()));
  eq('J3 a team name two Elo rows hold: elo is null for that team and its SP+ and FPI values stand', byId(dupElo)['9003'].home, { elo: null, spRating: 0.5, spRank: 70, fpi: 1.25 });
  setVendor(TEAMS, [{ year: 2026, team: 'Alpha State', elo: '2100' }, { year: 2026, team: 'Beta Tech', elo: null }, { year: 2026, team: 'Gamma', elo: 1e999 }, { year: 2026, team: 'Delta' }], SP.map(r => ({ ...r, ranking: r.team === 'Gamma' ? '44' : r.ranking })), FPI.map(r => ({ ...r, fpi: r.team === 'Delta' ? 'x' : r.fpi })));
  const kinds = await board(withKey(makeKv()));
  eq('J4 a value that is not a finite number is null, never coerced: "2100" and null and 1e999 and a missing elo, a ranking of "44", an fpi of "x"', [byId(kinds)['9001'].home.elo, byId(kinds)['9001'].away.elo, byId(kinds)['9002'].home.elo, byId(kinds)['9003'].home.elo, byId(kinds)['9002'].home.spRank, byId(kinds)['9003'].home.fpi], [null, null, null, null, null, null]);
  eq('J4b ... and the values beside them are untouched (SP+ rating of Gamma, FPI of Alpha State)', [byId(kinds)['9002'].home.spRating, byId(kinds)['9001'].home.fpi], [12.25, 24.125]);
  setVendor(TEAMS, ELO, SP.map(r => r.team === 'Alpha State' ? { ...r, rating: 17 } : r));
  const whole = await board(withKey(makeKv()));
  eq('J5 a whole number is a number: an SP+ rating of 17 is forwarded as 17', byId(whole)['9001'].home.spRating, 17);
  const protoGames = [{ home: { teamId: 'constructor' }, away: { teamId: '__proto__' } }, { home: { teamId: 'toString' }, away: { teamId: 'hasOwnProperty' } }];
  const att = cfbd.cfbdAttach(protoGames, JSON.parse('{"101":{"elo":1,"spRating":2,"spRank":3,"fpi":4}}'));
  eq('J6 a team id that is a name every object has (constructor, __proto__, toString, hasOwnProperty) is NOT a team, on a map read back from KV: null for each', [att, protoGames.flatMap(g => [g.home.cfbd, g.away.cfbd])], [{ sides: 4, joined: 0 }, [null, null, null, null]]);
  const g = [{ home: { teamId: '101' }, away: {} }];
  const m = cfbd.cfbdBoardMap([{ id: 101, school: 'A' }], [{ team: 'A', elo: 5 }], [], []);
  cfbd.cfbdAttach(g, m.map); g[0].home.cfbd.elo = 99;
  eq('J7 a joined side gets a COPY: changing it does not change the map', m.map['101'].elo, 5);
  eq('J8 sides that are not objects are skipped, and an empty side without a team id is null', [cfbd.cfbdAttach([{ home: 'x', away: {} }], m.map)], [{ sides: 1, joined: 0 }]);
}

// the wait bound: a board never waits on the vendor beyond CBBD_BOARD_WAIT_MS
{
  setVendor(); vendor.delayMs = 500;
  const kv = makeKv(), env = withKey(kv, { CBBD_BOARD_WAIT_MS: '50' });
  const first = await board(env);
  eq('W1 a vendor slower than the bound: still a 200 with all games, within the bound, the envelope says building, and no side carries a cfbd key', [first.status, first.games.length, first.body.cfbd, first.ms < 300, sidesOf(first).some(s => 'cfbd' in s)], [200, 3, { ok: false, why: 'building', season: 2026 }, true, false]);
  eq('W2 ... the build was NOT abandoned: it finished in the background and kept the map', (() => { try { return Object.keys(JSON.parse(kv.m.get('cfbd-board:v1:2026'))).length; } catch (_) { return 'no map'; } })(), 4);
  const second = await board(env);
  eq('W3 the next request is served from the kept map: ok, same values, no vendor read, no waiting', [second.body.cfbd.ok, byId(second), second.vendor.length, second.ms < 300], [true, WANT, 0, true]);
  vendor.delayMs = 300;
  const noCtx = await cfbd.cfbdBoard([{ home: { teamId: '101' }, away: {} }], '2026-12-05', withKey(makeKv(), { CBBD_BOARD_WAIT_MS: '50' }), new Date(CLOCK));
  eq('W4 no ctx (nothing to keep the build alive): the same answer, building, and the side was given no cfbd key', noCtx, { ok: false, why: 'building', season: 2026 });
  await new Promise(r => setTimeout(r, 450));
}

// the season is the board's, not a constant: a board in September 2027 reads year=2027
{
  const save = CLOCK; CLOCK = RealDate.parse('2027-09-15T15:00:00Z');
  const U27 = Object.fromEntries(Object.entries(URLS).map(([k, u]) => [k, u.replace('year=2026', 'year=2027')]));
  bodies = { [U27.teams]: TEAMS, [U27.elo]: ELO, [U27.sp]: SP, [U27.fpi]: FPI }; vendor = { status: 200, delayMs: 0, reject: false, per: {} };
  const next = await board(withKey(makeKv()), { date: '2027-09-18' });
  eq('S1 a board of 2027-09-18 is season 2027: the four vendor reads carry year=2027, and the envelope says 2027', [next.vendor.map(s => s.url).sort(), next.body.cfbd.season, next.body.cfbd.ok], [Object.values(U27).sort(), 2027, true]);
  CLOCK = save;
}

// what must not change
{
  setVendor();
  const cbb = await board(withKey(makeKv()), { sport: 'cbb', date: '2026-12-05', events: [] });
  eq('N1 a cbb request carries no cfbd key and never reads CFBD', [cbb.status, 'cfbd' in (cbb.body || {}), cbb.vendor.length], [200, false, 0]);
  const nflEv = [event('8001', '2026-12-06T18:00Z', side('home', 3, 'Home Team', 'HOM', 1, 99), side('away', 4, 'Away Team', 'AWY', 2, 99), 'STATUS_FINAL', 'post')];
  const nfl = await board(withKey(makeKv()), { sport: 'nfl', date: '2026-12-06', events: nflEv });
  eq('N2 an nfl board carries no cfbd key, no teamId on its sides, and never reads CFBD', [nfl.status, nfl.games.length, 'cfbd' in nfl.body, sidesOf(nfl).some(s => 'teamId' in s || 'cfbd' in s), nfl.vendor.length], [200, 1, false, false, 0]);
  const route = await call('/cfbd/teams/fbs?year=2026', withKey(makeKv(), { FIELD_MCP_SECRET: 'x' }));
  eq('N3 there is no /cfbd route: no vendor read for one (the Terms bar a raw feed or proxy)', route.vendor.length, 0);
}

// the pure functions
eq('P1 cfbdSeasonOf: the year the season starts', ['2026-12-04', '2027-01-09', '2026-07-01', '2026-06-30', '2026-08-29', '2027-06-30', '2027-07-01'].map(cfbd.cfbdSeasonOf), [2026, 2026, 2026, 2025, 2026, 2026, 2027]);
eq('P1b ... and null for text that is not a day', ['x', '', '2026-13-01', '2026-00-10', '2026-1-1', undefined, null].map(cfbd.cfbdSeasonOf), [null, null, null, null, null, null, null]);
eq('P2 cfbdWorstCaseMonthlyCalls: the team table once a day (31) and each rating every six hours (124), over two seasons, independently 2 x 31 + 3 x 2 x 124 = 806', [cfbd.cfbdWorstCaseMonthlyCalls().total, cfbd.cfbdWorstCaseMonthlyCalls().per], [806, { teams: 62, elo: 248, sp: 248, fpi: 248 }]);
eq('P3 the reads name four vendor paths and their TTLs', Object.entries(cfbd.CFBD_READS).map(([k, v]) => [k, v.path, v.ttl]), [['teams', '/teams/fbs', 86400], ['elo', '/ratings/elo', 21600], ['sp', '/ratings/sp', 21600], ['fpi', '/ratings/fpi', 21600]]);
eq('P4 oldestStamp: the earliest of three stamps as ISO, null when any is missing or unreadable (unknown is never now)', [cfbd.oldestStamp(['2026-12-04T10:00:00.000Z', '2026-12-04T08:00:00.000Z', '2026-12-04T09:00:00.000Z']), cfbd.oldestStamp(['2026-12-04T10:00:00Z', null, '2026-12-04T08:00:00Z']), cfbd.oldestStamp(['x', '2026-12-04T08:00:00Z']), cfbd.oldestStamp([])], ['2026-12-04T08:00:00.000Z', null, null, null]);
eq('P5 the credit line is the vendor\'s recommended one, exactly', cfbd.CFBD_CREDIT, 'Data provided by CollegeFootballData.com.');
eq('P6 rows that are not objects, or hold a null or empty id, are skipped; a team with an id and no school is a team with four nulls (no rating can be found for it)', cfbd.cfbdBoardMap([null, 'x', { id: null, school: 'A' }, { id: '', school: 'B' }, { id: 7 }], [null, 3, { team: '' }], [], []), { map: { 7: { elo: null, spRating: null, spRank: null, fpi: null } }, teams: 1, ambiguous: 0 });

{ const v = cfbd.cfbdBoardMap([{ id: 1, school: 'A' }], [{ team: 'A', elo: Infinity }], [{ team: 'A', rating: NaN, ranking: -Infinity }], [{ team: 'A', fpi: 'x' }]).map['1'];
  eq('P7 a value that is not a finite number is null in the MAP, compared with === (JSON would turn Infinity and NaN into null and hide it): Elo Infinity, SP+ rating NaN, SP+ ranking -Infinity, FPI "x"', [v.elo === null, v.spRating === null, v.spRank === null, v.fpi === null], [true, true, true, true]); }
eq('P9 names are compared EXACTLY (after trimming): a rating row for "texas" does not find the school "Texas"', cfbd.cfbdBoardMap([{ id: 1, school: 'Texas' }], [{ team: 'texas', elo: 5 }], [], []).map['1'].elo, null);
eq('P10 a side with no ESPN id joins nothing, even a map that holds a team under the text "null"', [cfbd.cfbdAttach([{ home: { teamId: null }, away: { teamId: undefined } }], { null: { elo: 1, spRating: 2, spRank: 3, fpi: 4 }, undefined: { elo: 1, spRating: 2, spRank: 3, fpi: 4 } })], [{ sides: 2, joined: 0 }]);
{ const thrower = { get KALI_CACHE() { throw new Error(`boom ${SECRET_DETAIL}`); } };
  eq('P11 a board that throws inside is named and does not throw: why error, and the games are left without a cfbd key', [await cfbd.cfbdBoard([{ home: { teamId: '101' }, away: {} }], '2026-12-05', thrower, new Date(CLOCK))], [{ ok: false, why: 'error', season: 2026 }]); }
eq('P8 names are compared trimmed on both sides (the join the probe measured): a school of " A " finds the rating row for "A", and a rating row of "B " finds the school "B"', cfbd.cfbdBoardMap([{ id: 1, school: ' A ' }, { id: 2, school: 'B' }], [{ team: 'A', elo: 5 }, { team: 'B ', elo: 6 }], [], []).map, { 1: { elo: 5, spRating: null, spRank: null, fpi: null }, 2: { elo: 6, spRating: null, spRank: null, fpi: null } });
await new Promise(r => setTimeout(r, 50));
eq('L1 the key is in no line the code under test logged, and none carries what a vendor or a thrown error said', logged.some(l => l.includes(KEY) || l.includes(SECRET_DETAIL)), false);
eq('L2 ... and in no response body of the failing requests above (the envelope says which read failed, never what the vendor said)', [r1, r2].some(r => (r.text || '').includes(KEY)), false);
eq('U1 the code under test raised no unhandled rejection and no uncaught exception in the whole run', unhandled, []);
say(`COVERAGE: ${total} assertions through the real worker over a pinned clock (2026-12-04), a fetch stub and a Map KV: GET /v2/games?sport=cfb over THREE SYNTHETIC ESPN events (six sides: four joinable, one FCS, one with no ESPN id) and SYNTHETIC vendor rows with the`
  + ` measured keys and kinds (outbox/cfbd-source-probe-20261204T181458Z.json); the join and every refusal (a duplicated id or school or rating name, non-numbers, the nationalAverages row, prototype-looking ids); the season rule; the failures (no KV, no key, no limiter,`
  + ` a vendor refusal or silence or a non-array body, an empty table); the wait bound and its background build; cbb, nfl and a /cfbd path for what must not change. NOT covered here: the real ESPN CFB board (a runner's: scripts/cfb-live-verify.mjs),`
  + ` the real vendor, the real KV and limiter bindings, and concurrent cold requests (cbbdServe's documented limit).`);
finished = true;
say(`${passed} of ${total} passed.`);
globalThis.Date = RealDate;
process.exit(passed === total ? 0 : 1);
