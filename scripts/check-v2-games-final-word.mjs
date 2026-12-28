#!/usr/bin/env node
// A finished game is 'final' on every V2 board, whichever source served it.
// docs/CC-CMD-2026-10-24-v2-final-word.md, option (a), the owner's choice of 2026-12-14 ("A, please").
//
// WHY. /v2/games used to say a game was over in two words: 'final' for NBA, NHL, soccer and AFLW, and 'post' for WNBA,
// AFL, college basketball, MLB, NFL, college football and the two secondaries. The page's mapV2ToESPN reads only 'final',
// so a game served as 'post' was held as live, and the Night Owl write that waits for a finished game never ran for it
// (measured 2026-10-24, and again on the real page 2026-12-14: outbox/cfb-final-word-page-test-2026-12-14.txt in
// field-laboratory). The relay owns the word (Rule 60), so the relay says 'final' and the page changes nowhere.
//
// This runs the REAL worker (src/index.js default export) on GET /v2/games against a stubbed ESPN and a stubbed
// statsapi.mlb.com, one board at a time, and asks each board's finished game for its state and its period label. The
// fixtures are synthetic: the field names are the ones the adapters read, the ids and teams are invented for this test and
// say nothing about any real game. src/index.js imports @cloudflare/puppeteer, which this repo's CI does not install, so a
// resolve hook stubs that one package.
//
// Coverage, printed with the result (Rule 91): the ESPN branch for nba, wnba, cbb, afl, nfl, cfb, mlb and epl (the soccer
// adapter, already 'final', as the control); the MLB secondary (ESPN refused, statsapi serves); the WNBA secondary (ESPN
// refused, the KV slate written by the producer's own adapter call) and the exported adapter called directly; and, for every
// ESPN board, that a finished game is handed to no writer and enqueues no brief (wc26 is the control for the writer counters; no control moves
// the brief counter on these boards, and the coverage line says so).
// Not checked here: nhl (api-web.nhle.com; scripts/check-v2-games-ambient-no-briefs.mjs reads its 'final'), aflw (aflapi;
// scripts/check-v2-games-aflw.mjs mutates its 'final' label), the other soccer leagues (the epl adapter), the other boards'
// breaks and postponements (scripts/check-v2-games-nba-board.mjs), and how the page reads the word (field-laboratory).
//
//   node scripts/check-v2-games-final-word.mjs            # self-test
//   node scripts/check-v2-games-final-word.mjs --mutate   # Rule 90

import { register } from 'node:module';
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

register('data:text/javascript,' + encodeURIComponent(
  "export async function resolve(s, c, next) { if (s === '@cloudflare/puppeteer') return { url: 'data:text/javascript,export default {}', shortCircuit: true }; return next(s, c); }"));

const HERE = path.dirname(fileURLToPath(import.meta.url));
const INDEX = path.resolve(HERE, '../src/index.js');
const INDEX_MODULE = process.env.INDEX_MODULE || INDEX;
// A past date, so it is never the runner's today: a branch that ignores ?date and asks for today is then seen (W0 asserts it).
const DATE = '2025-11-07';

// One ESPN scoreboard event: scheduled, in progress or final, with the fields the basketball, football and MLB adapters read.
const ev = (id, name, state, home, away, extra = {}) => ({
  id, date: `${DATE}T23:00Z`, week: { number: 12 },
  competitions: [{ status: { period: extra.period ?? 0, displayClock: extra.clock ?? '0:00', type: { name, state, shortDetail: extra.detail ?? '' } },
    competitors: [
      { homeAway: 'home', score: String(extra.hs ?? 0), team: { id: `${id}1`, displayName: home, abbreviation: home.slice(0, 3).toUpperCase() } },
      { homeAway: 'away', score: String(extra.as ?? 0), team: { id: `${id}2`, displayName: away, abbreviation: away.slice(0, 3).toUpperCase() } },
    ] }],
});
// A board of three games: scheduled (id <p>1), in progress (<p>2), final (<p>3).
const board = (p) => [
  ev(`${p}1`, 'STATUS_SCHEDULED', 'pre', 'Alpha', 'Bravo'),
  ev(`${p}2`, 'STATUS_IN_PROGRESS', 'in', 'Charlie', 'Delta', { period: 2, clock: '4:12', hs: 51, as: 48, detail: 'Top 2nd - 1 Out' }),
  ev(`${p}3`, 'STATUS_FINAL', 'post', 'Echo', 'Foxtrot', { period: 4, hs: 112, as: 104, detail: 'Final' }),
];
// ESPN's soccer boards: the adapter that already said 'final'. The same two fixtures scripts/check-v2-games-nba-board.mjs uses.
const EPL_EVENTS = [{ id: '740001', date: `${DATE}T15:00Z`,
  competitions: [{ status: { type: { completed: true, state: 'post', name: 'STATUS_FULL_TIME' }, displayClock: "90'" },
    competitors: [
      { homeAway: 'home', score: '2', team: { displayName: 'Arsenal', abbreviation: 'ARS' } },
      { homeAway: 'away', score: '1', team: { displayName: 'Chelsea', abbreviation: 'CHE' } },
    ] }] }];
const WC_EVENTS = [{ id: '760001', date: `${DATE}T19:00Z`,
  competitions: [{ altGameNote: 'Group A', status: { type: { completed: true, state: 'post', name: 'STATUS_FULL_TIME' }, displayClock: "90'" },
    competitors: [
      { homeAway: 'home', score: '2', team: { displayName: 'Mexico', abbreviation: 'MEX' } },
      { homeAway: 'away', score: '0', team: { displayName: 'South Africa', abbreviation: 'RSA' } },
    ] }] }];

// sport key -> [the ESPN scoreboard path the worker asks, the events served, the ids of the scheduled, live and final game]
const boardOf = (p, prefix) => [p, board(prefix), [`${prefix}1`, `${prefix}2`, `${prefix}3`]];
const BOARDS = {
  nba:  boardOf('/basketball/nba/', '11'),
  wnba: boardOf('/basketball/wnba/', '21'),
  cbb:  boardOf('/basketball/mens-college-basketball/', '31'),
  afl:  boardOf('/australian-football/afl/', '41'),
  nfl:  boardOf('/football/nfl/', '51'),
  cfb:  boardOf('/football/college-football/', '61'),
  mlb:  boardOf('/baseball/mlb/', '71'),
};
// statsapi.mlb.com's schedule: the MLB secondary's source. The fields adaptMlbStatsApi reads.
const sGame = (pk, abs, extra = {}) => ({ gamePk: pk, gameDate: `${DATE}T23:05:00Z`, status: { abstractGameState: abs }, venue: { name: 'Fixture Park' },
  teams: { home: { team: { name: 'Alpha', abbreviation: 'ALP' }, score: extra.hs ?? 0 }, away: { team: { name: 'Bravo', abbreviation: 'BRA' }, score: extra.as ?? 0 } },
  linescore: extra.linescore ?? {}, broadcasts: [] });
const MLB_STATSAPI = { dates: [{ games: [
  sGame(900001, 'Preview'),
  sGame(900002, 'Live', { hs: 3, as: 2, linescore: { currentInning: 5, isTopInning: true, outs: 2, innings: [] } }),
  sGame(900003, 'Final', { hs: 4, as: 3, linescore: { currentInning: 9, innings: [] } }),
] }] };
// api-web's cousin for the WNBA secondary: the producer's input (scripts/wnba-slate-to-kv.mjs hands each of these to adaptWnbaCDN).
const wGame = (id, status, period) => ({ gameId: id, gameStatus: status, period, gameClock: status === 2 ? 'PT04M15.00S' : '', gameTimeUTC: `${DATE}T23:00:00Z`, arenaName: 'Fixture Arena',
  homeTeam: { teamCity: 'Alpha', teamName: 'Home', teamTricode: 'ALP', score: 80, periods: [] }, awayTeam: { teamCity: 'Bravo', teamName: 'Away', teamTricode: 'BRA', score: 75, periods: [] } });
const WNBA_CDN_GAMES = [wGame('1022600001', 1, 0), wGame('1022600002', 2, 3), wGame('1022600003', 3, 4)];

// mode 'ok' serves every board; 'primary-down' answers every ESPN scoreboard 503, which sends mlb and wnba to their secondary.
function stubUpstreams(seen, mode) {
  globalThis.fetch = async (input) => {
    const url = String(input?.url ?? input);
    seen.push(url);
    if (url.includes('/scoreboard?dates=')) {
      if (mode === 'primary-down') return new Response('unavailable', { status: 503 });
      for (const [, [p, events]] of Object.entries(BOARDS)) if (url.includes(p)) return Response.json({ events });
      if (url.includes('/soccer/eng.1/')) return Response.json({ events: EPL_EVENTS });
      if (url.includes('/soccer/fifa.world/')) return Response.json({ events: WC_EVENTS });
    }
    if (url.includes('statsapi.mlb.com') && url.includes('/schedule')) return Response.json(MLB_STATSAPI);
    return new Response('{}', { status: 404 });
  };
}

async function selfTest() {
  let failed = 0;
  const eq = (name, got, want) => {
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (!ok) failed++;
    console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `\n         got  ${JSON.stringify(got)}\n         want ${JSON.stringify(want)}`}`);
  };

  const seen = [];
  stubUpstreams(seen, 'ok');
  const mod = await import(pathToFileURL(INDEX_MODULE).href);
  const worker = mod.default;
  const get = async (sport, mode, kvSlate = null) => {
    seen.length = 0;
    stubUpstreams(seen, mode);
    const waits = [];
    const briefs = [];
    let wcInserts = 0;
    const stmt = { run: async () => ({}), first: async () => null, all: async () => ({ results: [] }) };
    const env = {
      WC2026_DB: { prepare: (sql) => {
        if (/INSERT[\s\S]*wc_results/.test(sql)) wcInserts++;
        return { ...stmt, bind: () => stmt };
      }, batch: async (list) => { const out = []; for (const s of list) out.push(await s.run()); return out; } },
      JOURNALISM_QUEUE: { send: async (m) => { briefs.push(m?.type ?? 'message'); } },
      FIELD_JOURNALISM: { get: async (k) => (kvSlate && k === `wnba:slate:${DATE}` ? kvSlate : null), put: async () => {}, list: async () => ({ keys: [] }) },
    };
    const ctx = { waitUntil: p => waits.push(p), passThroughOnException() {} };
    const r = await worker.fetch(new Request(`http://relay.test/v2/games?sport=${sport}&date=${DATE}`), env, ctx);
    // The route waits on its writers with allSettled, which never rejects: a throw inside writeWCResult shows only in what it resolves to.
    const writerErrors = (await Promise.allSettled(waits)).flatMap(s => (Array.isArray(s.value) ? s.value : [s])).filter(v => v.status === 'rejected').map(v => String(v.reason?.message || v.reason));
    let body = null;
    try { body = await r.json(); } catch (_) { /* not JSON */ }
    return { status: r.status, body, urls: [...seen], waits: waits.length, wcInserts, briefs: briefs.length, writerErrors };
  };
  // What a board says for its scheduled, its live and its finished game, by the ESPN event id.
  const words = (res, ids) => {
    const g = (id) => (res.body?.games ?? []).find(x => x.espnEventId === id) ?? null;
    return [[g(ids[2])?.state, g(ids[2])?.periodLabel], g(ids[1])?.state, g(ids[0])?.state];
  };

  eq("W0 the fixture date is not the runner's today", DATE === new Date().toISOString().slice(0, 10), false);

  // W1-W7: the ESPN branch, one board per sport. The finished game says 'final' and labels itself 'F'; a live game is live and a
  // scheduled game is pre, so a board that said 'final' for everything would fail here and not pass as a finished game.
  const noWriter = {};
  for (const [i, [sport, [, , ids]]] of Object.entries(BOARDS).entries()) {
    const res = await get(sport, 'ok');
    eq(`W${Number(i) + 1} ${sport}: the finished game is 'final' and 'F', the live game is live, the scheduled game is pre`,
      [res.status, res.body?.count, ...words(res, ids)], [200, 3, ['final', 'F'], 'live', 'pre']);
    noWriter[sport] = [res.waits, res.wcInserts, res.briefs];
  }

  // W8: the soccer adapter already said 'final' (its label for a final is its own, and is not this check's concern); it is the control
  // that this check can read the word at all.
  const epl = await get('epl', 'ok');
  eq("W8 epl (the soccer adapter): the finished game is 'final'", (epl.body?.games ?? []).map(x => x.state), ['final']);

  // S1: the MLB secondary. ESPN refuses (503), statsapi serves, and its finished game says 'final' too.
  const mlbS = await get('mlb', 'primary-down');
  const sg = (pk) => (mlbS.body?.games ?? []).find(x => x.mlbGamePk === pk) ?? null;
  eq("S1 mlb secondary (ESPN refused, statsapi serving): the finished game is 'final' and 'F', the live game is live, the scheduled game is pre",
    [mlbS.status, mlbS.body?.source, [sg(900003)?.state, sg(900003)?.periodLabel], sg(900002)?.state, sg(900001)?.state],
    [200, 'mlbam-statsapi', ['final', 'F'], 'live', 'pre']);

  // S2: the WNBA secondary, as the route serves it. The producer (scripts/wnba-slate-to-kv.mjs) adapts each CDN game with
  // adaptWnbaCDN and stores the result; the route reads the slate back. The slate here is built the producer's way, with the
  // module's own exported adapter, so a mutated adapter is what lands in KV.
  const slate = JSON.stringify({ date: DATE, fetchedAt: new Date().toISOString(), games: WNBA_CDN_GAMES.map(mod.adaptWnbaCDN) });
  const wnbaS = await get('wnba', 'primary-down', slate);
  const wg = (id) => (wnbaS.body?.games ?? []).find(x => x.wnbaGameId === id) ?? null;
  eq("S2 wnba secondary (ESPN refused, the KV slate serving): the finished game is 'final' and 'F', the live game is live, the scheduled game is pre",
    [wnbaS.status, wnbaS.body?.source, [wg('1022600003')?.state, wg('1022600003')?.periodLabel], wg('1022600002')?.state, wg('1022600001')?.state],
    [200, 'wnba-kv', ['final', 'F'], 'live', 'pre']);

  // S3: the exported adapter, called directly: the word the producer writes into KV, with no route in between.
  const direct = WNBA_CDN_GAMES.map(mod.adaptWnbaCDN);
  eq("S3 adaptWnbaCDN called directly: a finished game is 'final' and 'F', a game in play is live in its quarter, a scheduled game is pre",
    [[direct[2].state, direct[2].periodLabel], [direct[1].state, direct[1].periodLabel], direct[0].state], [['final', 'F'], ['live', 'Q3'], 'pre']);

  // G1: a finished game on any of these boards reaches no writer and enqueues no brief. 'final' is the word the World Cup writer
  // and the NHL brief pipeline filter on; both are gated by league, and this holds the gates under the new word. wc26 is the
  // control: its finished game does reach the writer, so a zero elsewhere is a measured zero.
  eq('G1 a finished game on nba, wnba, cbb, afl, nfl, cfb or mlb is handed to no writer and enqueues no brief: [waitUntil calls, wc_results inserts, briefs]',
    noWriter, Object.fromEntries(Object.keys(BOARDS).map(s => [s, [0, 0, 0]])));
  const wc = await get('wc26', 'ok');
  eq('G1 control: a World Cup group final is handed to the writer, which writes its result and finishes', [wc.waits, wc.wcInserts > 0, wc.writerErrors], [1, true, []]);

  console.log(`\nchecked 8 ESPN boards (nba, wnba, cbb, afl, nfl, cfb, mlb, epl) and 2 secondaries (mlb statsapi, wnba KV) on the real worker, the exported WNBA adapter directly, and the no-writer, no-brief guard on 7 boards with wc26 as the control for the writer counters (the brief counter has no control that moves it on these boards: the one JOURNALISM_QUEUE send in /v2/games sits in the NHL branch, which check-v2-games-ambient-no-briefs.mjs holds). Not checked here: nhl (check-v2-games-ambient-no-briefs.mjs reads its 'final'), aflw (check-v2-games-aflw.mjs), the other soccer leagues (the epl adapter), breaks and postponements (check-v2-games-nba-board.mjs), and the page's reading of the word (field-laboratory)`);
  console.log(failed ? `SELF-TEST FAILED: ${failed}` : 'self-test passed');
  return failed;
}

// [name, [[from, to], ...], the assertions that must fail (a prefix of each failing name)]. Every anchor must occur exactly once,
// or the mutation is not run and the gate fails (Rule 90's corollary); the red set is declared here, before any run.
const BASKETBALL_FINAL = "stt === 'STATUS_FINAL'                              ? 'final'";
const FOOTBALL_FINAL   = "stt === 'STATUS_FINAL'                                           ? 'final'";
const labelBack = (from) => [from, from.replace("state === 'final' ? 'F'", "state === 'post' ? 'F'")];
const MLB_FINAL        = "stt === 'STATUS_FINAL'       ? 'final'";
const MLBAM_FINAL      = "abs === 'Final' ? 'final'";
const WNBACDN_FINAL    = "status === 3 ? 'final'";
const MUTATIONS = [
  ["the basketball adapter says 'post' for a final again (nba, wnba, cbb and afl share it)", [[BASKETBALL_FINAL, BASKETBALL_FINAL.replace("'final'", "'post'")]],
    ['W1 nba', 'W2 wnba', 'W3 cbb', 'W4 afl']],
  ["the nba case returns: only nba says 'final', every other basketball board says 'post'", [[BASKETBALL_FINAL, BASKETBALL_FINAL.replace("'final'", "(sportKey === 'nba' ? 'final' : 'post')")]],
    ['W2 wnba', 'W3 cbb', 'W4 afl']],
  ["the football adapter says 'post' for a final again (nfl and cfb)", [[FOOTBALL_FINAL, FOOTBALL_FINAL.replace("'final'", "'post'")]],
    ['W5 nfl', 'W6 cfb']],
  ["the ESPN MLB adapter says 'post' for a final again", [[MLB_FINAL, MLB_FINAL.replace("'final'", "'post'")]],
    ['W7 mlb']],
  ["the MLB secondary says 'post' for a final again", [[MLBAM_FINAL, MLBAM_FINAL.replace("'final'", "'post'")]],
    ['S1 mlb secondary']],
  ["the WNBA secondary adapter says 'post' for a final again", [[WNBACDN_FINAL, WNBACDN_FINAL.replace("'final'", "'post'")]],
    ['S2 wnba secondary', 'S3 adaptWnbaCDN']],
  // The 'F' label is tested on the state word in each adapter; a label test that still names the retired word leaves a final unlabelled.
  // The second line of each anchor is what makes it unique (the five adapters share the first).
  ["the basketball label test names the retired word only", [labelBack("const periodLabel = state === 'final' ? 'F'\n                      : state === 'live'\n                            ?")],
    ['W1 nba', 'W2 wnba', 'W3 cbb', 'W4 afl']],
  ["the football label test names the retired word only", [labelBack("const periodLabel = state === 'final' ? 'F'\n                      : state === 'live' ? `Q${periodNum}`")],
    ['W5 nfl', 'W6 cfb']],
  ["the ESPN MLB label test names the retired word only", [labelBack("const periodLabel = state === 'final' ? 'F'\n                      : state === 'live' ? `${halfLabel}${inningNum}`")],
    ['W7 mlb']],
  ["the MLB secondary label test names the retired word only", [labelBack("const periodLabel = state === 'final' ? 'F'\n                      : state === 'live' ? `${isTop ? 'T' : 'B'}${inningNum}`")],
    ['S1 mlb secondary']],
  ["the WNBA secondary label test names the retired word only", [labelBack("const periodLabel = state === 'final' ? 'F'\n        : state === 'live'\n            ?")],
    ['S2 wnba secondary', 'S3 adaptWnbaCDN']],
  // G1 can go red: the World Cup writer filters on 'final' and is held back by its league gate. Without the gate every board's final reaches the writer. The second line of the
  // anchor is what makes it unique (the standings enrichment above it carries the same condition).
  ["the World Cup writer's league gate is gone: a final on any board reaches it", [["if (env.WC2026_DB && cfg.espnLeague === 'fifa.world') {\n            const finals = games.filter(g => g.state === 'final');",
      "if (env.WC2026_DB) {\n            const finals = games.filter(g => g.state === 'final');"]],
    ['G1 a finished game']],
];

function mutate() {
  const base = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { encoding: 'utf8' });
  if (base.status !== 0) { console.log('BASELINE RED: mutations not run.\n' + base.stdout + base.stderr); return 1; }
  let bad = 0;
  for (const [name, edits, red] of MUTATIONS) {
    let text = readFileSync(INDEX, 'latin1'), why = null;
    for (const [from, to] of edits) {
      const at = text.indexOf(from);
      if (at < 0 || text.indexOf(from, at + 1) >= 0) { why = at < 0 ? 'missing' : 'not unique'; break; }
      if (from === to) { why = 'the mutation changes nothing'; break; }
      text = text.slice(0, at) + to + text.slice(at + from.length);
    }
    if (why) { console.log(`  ANCHOR     ${name} (${why}): not run`); bad++; continue; }
    const mutant = path.join(path.dirname(INDEX), `.mutant-${process.pid}-final-word-index.js`);
    writeFileSync(mutant, text, 'latin1');
    try {
      const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { encoding: 'utf8', env: { ...process.env, INDEX_MODULE: mutant } });
      const fails = (r.stdout.match(/^  FAIL (.*)$/gm) || []).map(l => l.slice(7));
      const missing = red.filter(p => !fails.some(f => f.startsWith(p)));
      const extra = fails.filter(f => !red.some(p => f.startsWith(p)));
      if (r.status !== 0 && /SELF-TEST FAILED/.test(r.stdout) && fails.length && missing.length === 0 && extra.length === 0) {
        console.log(`  CAUGHT     ${name}\n               by: ${fails.map(f => f.slice(0, 40)).join(' | ')}`);
      } else if (r.status !== 0 && fails.length) {
        console.log(`  WRONG RED SET ${name}\n               declared: ${red.join(' | ')}\n               missing:  ${missing.join(' | ')}\n               extra:    ${extra.map(f => f.slice(0, 40)).join(' | ')}`); bad++;
      } else if (r.status === 0) {
        console.log(`  NOT CAUGHT ${name}`); bad++;
      } else {
        console.log(`  HARNESS ERROR ${name} (exit ${r.status}, no failing assertion)\n${(r.stderr || '').slice(0, 400)}`); bad++;
      }
    } finally { unlinkSync(mutant); }
  }
  console.log(`\nmutations: ${MUTATIONS.length - bad} of ${MUTATIONS.length} caught`);
  return bad ? 1 : 0;
}

if (process.argv.includes('--mutate')) process.exit(mutate());
else process.exit(await selfTest() ? 1 : 0);
