#!/usr/bin/env node
// Which leagues the BSD club-league endgame capture reaches, and what it costs per match (CC-CMD-2026-08-08-efl-carabao-cup-coverage.md, "Addendum 2026-11-26: capture the
// Carabao Cup"; CC-CMD-2026-08-02-gate-bsd-club-league-capture.md for the cadence). The REAL functions are cut out of src/index.js (V2_LEAGUES, the league-id map, captureWithRetry,
// _bsdCaptureStatsWithAvgPositions, runBSDClubLeagueEndgameCapture, and the World Cup runBSDEndgameCapture) and run against a stub: a scripted /events/live/ answer, a scripted
// by-date answer, a recording R2 and a recording fetch. Nothing is reimplemented here, so a change to the function is a change to what this reads.
//
// The stub answers BSD's /momentum/ and /average-positions/ with 404 and the 53-byte body BSD sends (measured 2026-12-11, docs/CC-CMD-2026-12-11-bsd-momentum-capture-dead-request.md:
// 9 of 9 finished events for each, 4 live events for /momentum/ and 3 for /average-positions/). The cost is therefore two requests per captured match per tick, and no request is
// made to either dead endpoint, whatever the stub would answer. writeWCResult (post-final) is not run here: the source text is read for it instead (the last assertion).
//
//   node scripts/check-bsd-club-capture-leagues.mjs [--source src/index.js] [--fail-fast]
// mutate-bsd-club-capture-leagues.mjs aims --source at broken copies and requires this check to go red.
import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2);
const FAIL_FAST = argv.includes('--fail-fast');
const flag = (name, dflt) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : dflt; };
const SOURCE = path.resolve(flag('--source', 'src/index.js'));
const src = fs.readFileSync(SOURCE, 'utf8');

let n = 0, bad = 0;
const stable = (v) => JSON.stringify(v);
const eq = (label, got, want) => {
  n++;
  if (stable(got) !== stable(want)) { bad++; console.log(`FAIL  ${label}\n        got  ${stable(got)}\n        want ${stable(want)}`); if (FAIL_FAST) { console.log(`${bad} of ${n} FAILED`); process.exit(1); } }
};

// ---- cut the real code out of the worker
function grab(startMarker, endMarker) {
  const i = src.indexOf(startMarker);
  if (i < 0) { console.log(`FAIL  marker not found in ${SOURCE}: ${startMarker}`); process.exit(1); }
  if (src.indexOf(startMarker, i + 1) >= 0) { console.log(`FAIL  marker found twice in ${SOURCE}: ${startMarker}`); process.exit(1); }
  const j = src.indexOf(endMarker, i);
  if (j < 0) { console.log(`FAIL  end marker not found after: ${startMarker}`); process.exit(1); }
  return src.slice(i, j + endMarker.length);
}
const code = [
  grab('const V2_LEAGUES = {', '\n};'),
  grab('async function captureWithRetry(', '\n}\n'),
  grab('async function _bsdCaptureStatsWithAvgPositions(', '\n}\n'),
  grab('const BSD_LEAGUE_ID_TO_SLUG = (() => {', '\n})();'),
  grab('async function runBSDEndgameCapture(env) {', '\n}\n'),
  grab('async function runBSDClubLeagueEndgameCapture(env) {', '\n}\n'),
].join('\n');
// getFieldDateKey is imported by src/index.js from ./field-date.js; the WC function reads it for the by-date window, so it is handed in as a fixed day
const build = new Function('fetch', 'console', 'getFieldDateKey', `${code}\nreturn { V2_LEAGUES, BSD_LEAGUE_ID_TO_SLUG, run: runBSDClubLeagueEndgameCapture, runWC: runBSDEndgameCapture };`);
const dayKey = () => '2026-12-11';
const quiet = { log() {}, error() {}, warn() {} };

// ---- the registry: which BSD league ids are captured, and under which R2 directory name
const probe = build(() => { throw new Error('not called'); }, quiet, dayKey);
const MAP = { 1: 'epl', 3: 'laliga', 4: 'seriea', 5: 'bundesliga', 6: 'ligue1', 7: 'ucl', 8: 'europa', 12: 'eflchamp', 18: 'mls', 40: 'eflcup', 83: 'conference' };
eq('the league-id map: every captured BSD league and its R2 directory (the first-listed slug wins a shared id)', probe.BSD_LEAGUE_ID_TO_SLUG, MAP);
eq('Conference League is BSD league 83 and Europa League is 8, each shared with its own qualifying slug and with no other (BSD tells the two apart; probed 2026-12-05)',
  Object.fromEntries(['ucl', 'uclqual', 'europa', 'europaqual', 'conference', 'conferencequal'].map((s) => [s, probe.V2_LEAGUES[s].bsdLeagueId])),
  { ucl: 7, uclqual: 7, europa: 8, europaqual: 8, conference: 83, conferencequal: 83 });
eq('the Carabao Cup is slug eflcup, ESPN eng.league_cup, BSD league 40', [probe.V2_LEAGUES.eflcup.espnLeague, probe.V2_LEAGUES.eflcup.bsdLeagueId, probe.BSD_LEAGUE_ID_TO_SLUG[40]], ['eng.league_cup', 40, 'eflcup']);
eq('no other slug carries league 40, and the Trophy still has no BSD league', [Object.entries(probe.V2_LEAGUES).filter(([, c]) => c.bsdLeagueId === 40).map(([k]) => k), probe.V2_LEAGUES.efltrophy.bsdLeagueId], [['eflcup'], null]);
eq('the cups and lower leagues that have no BSD league id stay uncaptured (FA Cup, League One, League Two, EFL Trophy)', ['facup', 'eflone', 'efltwo', 'efltrophy'].map((s) => probe.V2_LEAGUES[s].bsdLeagueId), [null, null, null, null]);

// ---- the function, run for real against a scripted feed
const NOW = Date.now();
const iso = (minAgo) => new Date(NOW - minAgo * 60000).toISOString();
const ev = (id, league, status, minute, kickMinAgo = 100) => ({ id, league_id: league, status, current_minute: minute, home_team: `H${id}`, away_team: `A${id}`, event_date: iso(kickMinAgo) });
const DEAD = new Set(['momentum', 'average-positions']);   // the two endpoints BSD answers 404 (measured 2026-12-11)
const bytes = (text) => { const b = new TextEncoder().encode(text); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
async function drive(events, { liveStatus = 200, wc = false } = {}) {
  const calls = [], puts = [];
  const fetchStub = async (url) => {
    calls.push(String(url));
    if (String(url).endsWith('/api/v2/events/live/')) return { ok: liveStatus === 200, status: liveStatus, json: async () => ({ count: events.length, events }) };   // a non-200 still carries the events: only the guard keeps them out
    if (String(url).includes('/api/v2/events/?date_from=')) return { ok: true, status: 200, json: async () => ({ results: events }) };   // the World Cup's by-date read
    const endpoint = /\/events\/\d+\/([a-z-]+)\/$/.exec(String(url))?.[1];
    if (DEAD.has(endpoint)) return { ok: false, status: 404, arrayBuffer: async () => bytes('{"error": true, "status": 404, "detail": "Not found"}') };
    return { ok: true, status: 200, arrayBuffer: async () => bytes(JSON.stringify({ url: String(url), average_positions: {} })) };
  };
  const env = { BSD_API_TOKEN: 'test-token', FIELD_DATA: { put: async (key, _buf, opts) => { puts.push({ key, type: opts?.customMetadata?.type, league: opts?.customMetadata?.league_id }); } } };
  const { run, runWC } = build(fetchStub, quiet, dayKey);
  await (wc ? runWC : run)(env);
  return { calls, puts, keys: puts.map((p) => p.key).sort() };
}
const bsdCalls = (r, id) => r.calls.filter((c) => c.includes(`/events/${id}/`));

const live = await drive([
  ev(9001, 40, '2nd_half', 85),                  // a Carabao Cup match at 85': captured
  ev(9002, 40, 'finished', 90),                  // finished: never captured
  ev(9003, 999, '2nd_half', 85),                 // a league nobody asked for: never captured, never a garbage key
  ev(9004, 40, '1st_half', 30),                  // too early: not yet
  ev(9005, 40, 'notstarted', 0, 100),            // BSD has not updated the status, kickoff was 100 minutes ago: the fallback window
  ev(9006, 40, 'notstarted', 0, 10),             // not started and not in the window
  ev(9007, 18, '2nd_half', 88),                  // MLS: unchanged, under its own directory
  ev(9008, 40, 'notstarted', 0, 200),            // not started 200 minutes after kickoff: the fallback window is over
]);
eq('the live feed is read once, for every league at once', live.calls.filter((c) => c.endsWith('/api/v2/events/live/')).length, 1);
eq('R2 keys: eflcup for the two Carabao Cup matches in the window, mls for the MLS one, nothing for finished, untracked, early or not-yet-started',
  live.keys, ['bsd/eflcup/9001/incidents.json', 'bsd/eflcup/9001/stats.json', 'bsd/eflcup/9005/incidents.json', 'bsd/eflcup/9005/stats.json', 'bsd/mls/9007/incidents.json', 'bsd/mls/9007/stats.json']);
eq('COST, Rule 78: exactly two BSD requests per captured match per tick (incidents, stats), none for a match not captured', [bsdCalls(live, 9001).length, bsdCalls(live, 9005).length, [9002, 9003, 9004, 9006, 9008].reduce((t, id) => t + bsdCalls(live, id).length, 0)], [2, 2, 0]);
eq('the two requests are the two endpoints', bsdCalls(live, 9001).map((c) => c.split('/events/9001/')[1]).sort(), ['incidents/', 'stats/']);
eq('each object carries its league id and kind in its metadata', live.puts.filter((p) => p.key.startsWith('bsd/eflcup/9001/')).map((p) => [p.type, p.league]).sort(), [['incidents', '40'], ['stats', '40']]);
const uefa = await drive([ev(9201, 83, '2nd_half', 85), ev(9202, 8, '2nd_half', 85), ev(9203, 7, '2nd_half', 85)]);
eq('a Conference League match in the window is captured under conference, a Europa League one under europa, a Champions League one under ucl',
  uefa.keys, ['bsd/conference/9201/incidents.json', 'bsd/conference/9201/stats.json', 'bsd/europa/9202/incidents.json', 'bsd/europa/9202/stats.json', 'bsd/ucl/9203/incidents.json', 'bsd/ucl/9203/stats.json']);
eq('one tick in a night with four Carabao Cup matches in the window costs 8 BSD requests plus the one live read', (await drive([40, 40, 40, 40].map((l, i) => ev(9100 + i, l, '2nd_half', 95)))).calls.length, 9);
eq('a live feed that does not answer 200 captures nothing and spends nothing more', await drive([ev(9001, 40, '2nd_half', 85)], { liveStatus: 503 }).then((r) => [r.puts.length, r.calls.length]), [0, 1]);
eq('no token, no R2: the function returns before any request', await (async () => { const calls = []; const { run } = build(async (u) => { calls.push(u); return { ok: false }; }, quiet); await run({}); return calls.length; })(), 0);

// ---- the World Cup endgame capture (league 27, by-date read): the same two requests, under bsd/wc26/
const wc = await drive([ev(8801, 27, '2nd_half', 85), ev(8802, 27, 'finished', 90), ev(8803, 27, '1st_half', 30), ev(8804, 27, 'notstarted', 0, 100)], { wc: true });
eq('World Cup: a match in the window is captured under wc26 (stats and incidents), a finished or early one is not', wc.keys, ['bsd/wc26/8801/incidents.json', 'bsd/wc26/8801/stats.json', 'bsd/wc26/8804/incidents.json', 'bsd/wc26/8804/stats.json']);
eq('World Cup COST: exactly two BSD requests per captured match per tick, the one by-date read besides', [bsdCalls(wc, 8801).map((c) => c.split('/events/8801/')[1]).sort(), wc.calls.length], [['incidents/', 'stats/'], 5]);
// ---- the dead endpoints are never asked, in any scenario above (the stub would answer them 404, so the keys alone could not show it)
const everyCall = [live, uefa, wc].flatMap((r) => r.calls);
eq('no request is made to /momentum/ or /average-positions/ in any scenario', everyCall.filter((c) => /\/events\/\d+\/(momentum|average-positions)\/$/.test(c)), []);
// ---- writeWCResult's post-final capture is not run here (it needs D1 and a game row); its request list is read from the source text
eq("the source names no 'momentum' capture type anywhere (the three capture sites: the World Cup cron, the club cron, the post-final backstop)", (src.match(/'momentum'/g) || []).length, 0);
const postFinal = [...src.matchAll(/const captures = \[([^\]]*)\]\.map\(/g)].map((m) => m[1].replace(/\s/g, ''));
eq("the post-final backstop (writeWCResult) asks for stats and incidents only: exactly one such list in the source, and it is that one", postFinal, ["'stats','incidents'"]);

console.log(`\ncoverage: the real capture functions run over 8 scripted club live events, 3 UEFA live events, 4 World Cup events and 2 more scenarios; the post-final backstop is read as text, not run; ${probe.BSD_LEAGUE_ID_TO_SLUG ? Object.keys(probe.BSD_LEAGUE_ID_TO_SLUG).length : 0} league ids mapped`);
console.log(bad === 0 ? `ok ${n} assertions` : `${bad} of ${n} FAILED`);
process.exit(bad === 0 ? 0 : 1);
