#!/usr/bin/env node
// scripts/check-nba-cdn-mirror.mjs -- scripts/nba-cdn-mirror.mjs driven whole against a MADE-UP CDN and a MADE-UP R2, on a made-up clock.
// What it holds: only games in play are stored, everything else under the prefix is removed and nothing outside it is touched
// (ADR-007's limit); a write is read back; every named failure ends the run as failed instead of passing quietly; a dry run writes nothing.
// What it CANNOT hold: that Cloudflare's REST API and cdn.nba.com answer in the shapes made up here. The made-up R2 answers the way
// scripts/build-nfl-player-stats.mjs is answered for PUT and GET; its list answer ({success, result:[{key}]}) is this script's reading of
// Cloudflare's documentation, and the mirror fails by name on any other shape. The real run on a runner is that proof, and its log says so.
// `--mutate` breaks the mirror and requires each break to turn a check red (Rule 90); an anchor that is not unique is an error.
// Usage: node scripts/check-nba-cdn-mirror.mjs [--mutate]
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(HERE, 'nba-cdn-mirror.mjs');
const T0 = Date.parse('2027-01-02T00:00:00Z');
const PREFIX = 'nba/live/shots/', K = id => `${PREFIX}${id}.json`;
const A = '0029900001', B = '0029900002', C = '0029900003', OLD = '0029800777', OUTSIDE = 'nba/other/keep.json';
const game = (id, status, start = '2027-01-01T23:00:00Z') => ({ gameId: id, gameStatus: status, gameStatusText: 'x', period: 2, gameClock: 'PT05M00.00S', gameTimeUTC: start, homeTeam: { teamId: 1, teamTricode: 'HHH', score: 50 }, awayTeam: { teamId: 2, teamTricode: 'AAA', score: 48 } });
const plays = n => JSON.stringify({ game: { actions: Array.from({ length: n }, (_, i) => ({ actionNumber: i + 1, clock: 'PT05M00.00S', period: 1, teamId: 1, actionType: '2pt', subType: 'Layup', personId: 9, playerNameI: 'P. Q', xLegacy: 10, yLegacy: 20, isFieldGoal: 1, shotResult: 'Made' })) } });

// One made-up world. `board(pass)` and `play(gameId, pass)` say what the CDN answers on a pass; `r2` switches the made-up R2's faults.
function world({ board, play = () => ({ status: 200 }), keys = [], r2 = {}, env = {} }) {
  let t = T0, pass = 0;
  const store = new Map(keys.map(k => [k, '{"old":true}'])), calls = [], lines = [];
  // `r2.left(n)` gives the made-up account's remaining requests at its n-th R2 answer (and 30 s to the reset); absent: no Ratelimit header.
  let r2Answers = 0, readBacks = 0;
  const json = (o, status = 200, cf = false) => { const h = { 'Content-Type': 'application/json' }; if (cf && r2.left) { const r = r2.left(r2Answers++, t); if (r !== null) h.Ratelimit = `"default";r=${r};t=30`; } return new Response(JSON.stringify(o), { status, headers: h }); };
  const fetch = async (url, init = {}) => {
    t += 40;
    const u = String(url), method = init.method || 'GET', h = init.headers || {};
    if (u.startsWith('https://cdn.nba.com/static/json/liveData/')) {
      calls.push(`CDN ${u.slice(41)}`);
      // The measured gate: no nba.com Referer and Origin, no answer.
      if (h.Referer !== 'https://www.nba.com/' || h.Origin !== 'https://www.nba.com') return new Response('denied', { status: 403 });
      if (u.endsWith('scoreboard/todaysScoreboard_00.json')) {
        const b = board(pass++);
        if (b.throw) throw new TypeError('fetch failed');
        return b.status === 200 ? json({ scoreboard: { gameDate: '2027-01-01', games: b.games } }) : new Response(b.body ?? 'no', { status: b.status });
      }
      const id = /playbyplay_(\d+)\.json$/.exec(u)?.[1];
      const p = play(id, pass - 1);
      return p.status === 200 ? new Response(p.body ?? plays(3 + pass), { status: 200 }) : new Response('no', { status: p.status });
    }
    const base = 'https://api.cloudflare.com/client/v4/accounts/ACCT/r2/buckets/field-relay-data/objects';
    if (!u.startsWith(base)) throw new Error(`the mirror asked for a URL this world does not know: ${u}`);
    calls.push(`R2 ${method} ${u.slice(base.length)}`);
    if (h.Authorization !== 'Bearer TOKEN') return json({ success: false }, 401);
    if (r2.status429) return json({ success: false }, 429);
    if (u.slice(base.length).startsWith('?')) {
      if (r2.listShape === 'objects') return json({ success: true, result: { objects: [] } });
      const q = new URL(u).searchParams.get('prefix');
      return json({ success: true, result: [...store.keys()].filter(k => k.startsWith(q)).map(key => ({ key, size: 1 })), result_info: { is_truncated: !!r2.truncated } }, 200, true);
    }
    const key = u.slice(base.length + 1);
    if (method === 'PUT') { if (r2.putStatus) return json({ success: false, errors: [{ message: 'made-up failure' }] }, r2.putStatus); if (r2.putSaysNo) return json({ success: false }); store.set(key, r2.corrupt ? String(init.body).slice(1) : String(init.body)); return json({ success: true, result: { key } }, 200, true); }
    if (method === 'DELETE') { if (r2.delStatus) return json({ success: false }, r2.delStatus); store.delete(key); return json({ success: true }, 200, true); }
    if (!store.has(key)) return json({ success: false }, 404);
    const got = json({}, 200, true); // only for its headers: the body of a GET is the object itself
    // `r2.rival(n, body)`: what ANOTHER writer left in the key before this run's n-th read-back (null: nothing, the run's own bytes are there).
    const rival = r2.rival ? r2.rival(readBacks++, store.get(key)) : null;
    return new Response(rival === null ? store.get(key) : rival, { status: 200, headers: got.headers });
  };
  return { store, calls, lines, deps: { fetch, sleep: async ms => { t += ms; }, now: () => t, log: m => lines.push(m), env: { CLOUDFLARE_API_TOKEN: 'TOKEN', CLOUDFLARE_ACCOUNT_ID: 'ACCT', PASS_S: '10', DURATION_S: '60', ...env } } };
}

async function checks(modPath) {
  const { runMirror } = await import(pathToFileURL(modPath).href + '?t=' + Math.random());
  const rows = [];
  const check = (name, ok, covered) => rows.push({ name, ok: !!ok, covered });
  const run = async w => { try { await runMirror(w.deps); return null; } catch (e) { return e.message; } };
  const count = (w, re) => w.calls.filter(c => re.test(c)).length;
  const inPlay = () => ({ status: 200, games: [game(A, 2), game(B, 1, '2027-01-02T03:00:00Z'), game(C, 3)] });

  // 1. A game in play, with an ended game, a not-started game, an earlier day's game and a key outside the prefix already stored.
  let w = world({ board: inPlay, keys: [K(C), K(B), K(OLD), OUTSIDE] });
  let err = await run(w);
  const stored = w.store.has(K(A)) ? JSON.parse(w.store.get(K(A))) : {};
  check('a game in play is stored as the compact shape, and the run says what it did', err === null && stored.source === 'cdn.nba.com' && stored.game === A && stored.state === 'in' && Array.isArray(stored.shots) && stored.shots.length >= 4 && !('actions' in stored) && w.lines.some(l => /R2: 6 writes, 1 read back and equal/.test(l)), '1 run of 6 passes, 1 game in play');
  check('every other key under the prefix is removed, and a key outside it is not touched', err === null && [...w.store.keys()].sort().join() === [K(A), OUTSIDE].sort().join() && w.store.get(OUTSIDE) === '{"old":true}' && count(w, /^R2 DELETE/) === 3, '5 keys: 1 written, 3 removed, 1 outside the prefix');
  check('the object is overwritten in place, one write per pass, and read back after the first', count(w, new RegExp(`^R2 PUT /${K(A)}$`)) === 6 && count(w, new RegExp(`^R2 GET /${K(A)}$`)) === 1 && count(w, /^R2 PUT/) === 6, '6 passes');
  check('the CDN is asked for the scoreboard and for the play-by-play of the game in play only', count(w, /^CDN scoreboard\/todaysScoreboard_00\.json$/) === 6 && count(w, new RegExp(`^CDN playbyplay/playbyplay_${A}\\.json$`)) === 6 && count(w, /^CDN /) === 12, '12 CDN reads over 6 passes');
  check('the object carries the time it was read on the run clock', stored.mirroredAt && Math.abs(Date.parse(stored.mirroredAt) - (T0 + 50000)) < 2000, '1 object, the last of 6 writes');

  // 2. The game ends during the run.
  w = world({ board: p => ({ status: 200, games: [game(A, p < 2 ? 2 : 3)] }) });
  err = await run(w);
  check('a game that ends is removed on the pass that sees it ended, and the run stops', err === null && w.store.size === 0 && count(w, /^R2 PUT/) === 2 && count(w, /^R2 DELETE/) === 1 && count(w, /^CDN scoreboard/) === 3 && w.lines.some(l => /stopped because no game is in play/.test(l)), '3 passes: in play twice, then final');

  // 3. Nothing in play now, one game due inside the run: the run waits for it.
  w = world({ board: p => ({ status: 200, games: [game(A, p < 3 ? 1 : 2, '2027-01-02T00:00:30Z')] }) });
  err = await run(w);
  check('a run waits for a game due before it ends, then mirrors it', err === null && w.store.has(K(A)) && count(w, /^R2 PUT/) === 3, '6 passes: 3 before the tip, 3 after');
  w = world({ board: () => ({ status: 200, games: [game(A, 1, '2027-01-02T03:00:00Z'), game(C, 3)] }), keys: [K(C)] });
  err = await run(w);
  check('a run with nothing in play and nothing due removes what is left and stops after one pass', err === null && w.store.size === 0 && count(w, /^CDN /) === 1 && count(w, /^R2 PUT/) === 0, '1 pass');

  // 4. Failures, each named.
  w = world({ board: inPlay, r2: { putStatus: 500 } }); err = await run(w);
  check('an R2 write that is refused fails the run', /R2 PUT .*HTTP 500/.test(err ?? ''), '1 run');
  w = world({ board: inPlay, r2: { putSaysNo: true } }); err = await run(w);
  check('an R2 write answered 200 without success fails the run', /R2 PUT/.test(err ?? ''), '1 run');
  w = world({ board: inPlay, r2: { corrupt: true } }); err = await run(w);
  check('a read-back that differs from what was written fails the run', /R2 read-back/.test(err ?? ''), '1 run');
  // Two runs overlap at each tick and write the same key. The other run's object: the same game, another `mirroredAt`.
  const otherRuns = body => JSON.stringify({ ...JSON.parse(body), mirroredAt: '2026-12-31T23:59:59.000Z' });
  w = world({ board: inPlay, r2: { rival: (n, body) => (n < 2 ? otherRuns(body) : null) } }); err = await run(w);
  check("a read-back that holds another run's object for the same game is tried again at the next write, and the run goes on", err === null && count(w, /^R2 GET \/nba/) === 3 && count(w, /^R2 PUT/) === 6 && w.lines.some(l => /1 read back and equal .*; 2 read-back\(s\) held another run's object/.test(l)), '6 passes: read-backs 1 and 2 held the other run, the 3rd was equal, none after');
  w = world({ board: inPlay, r2: { rival: (n, body) => otherRuns(body) } }); err = await run(w);
  check("a key that holds another run's object on six read-backs in a row fails the run", /R2 read-back .*held another run's object on each of 6 read-backs/.test(err ?? '') && count(w, /^R2 PUT/) === 6, '1 run');
  w = world({ board: inPlay, r2: { rival: (n, body) => JSON.stringify({ ...JSON.parse(body), shotsInFeed: 999 }) } }); err = await run(w);
  check('a read-back with the same mirroredAt and other bytes is a bad write', /R2 read-back/.test(err ?? '') && !/another run/.test(err ?? '') && count(w, /^R2 PUT/) === 1, '1 run');
  w = world({ board: inPlay, r2: { rival: (n, body) => JSON.stringify({ ...JSON.parse(otherRuns(body)), game: C }) } }); err = await run(w);
  check("a read-back that holds another game's object is a bad write", /R2 read-back/.test(err ?? '') && !/another run/.test(err ?? '') && count(w, /^R2 PUT/) === 1, '1 run');
  w = world({ board: inPlay, r2: { rival: (n, body) => JSON.stringify({ ...JSON.parse(otherRuns(body)), source: 'elsewhere' }) } }); err = await run(w);
  check("a read-back that is not this mirror's object is a bad write", /R2 read-back/.test(err ?? '') && !/another run/.test(err ?? '') && count(w, /^R2 PUT/) === 1, '1 run');
  w = world({ board: inPlay, keys: [K(C)], r2: { delStatus: 404 } }); err = await run(w);
  check('a removal answered 404 is an object already gone, not a failure, and is not asked again', err === null && count(w, /^R2 DELETE/) === 1 && count(w, /^R2 PUT/) === 6 && w.lines.some(l => /0 removed, 1 already gone/.test(l)), '6 passes');
  w = world({ board: inPlay, keys: [K(C)], r2: { delStatus: 500 } }); err = await run(w);
  check('a removal that is refused fails the run', /R2 DELETE .*HTTP 500/.test(err ?? ''), '1 run');
  w = world({ board: inPlay, r2: { status429: true } }); err = await run(w);
  check('a 429 from Cloudflare stops the run at the first request and is named as the rate limit', /over its API rate limit/.test(err ?? '') && count(w, /^R2 /) === 1, '1 run');
  w = world({ board: inPlay, r2: { listShape: 'objects' } }); err = await run(w);
  check('a list answer in another shape fails the run before anything is read or written', /R2 list/.test(err ?? '') && count(w, /^CDN /) === 0 && count(w, /^R2 PUT/) === 0, '1 run');
  w = world({ board: inPlay, r2: { truncated: true } }); err = await run(w);
  check('a list answer that is only one page of several fails the run', /R2 list: more than one page/.test(err ?? ''), '1 run');
  w = world({ board: () => ({ status: 403 }), keys: [K(A)], env: { DURATION_S: '200' } }); err = await run(w);
  check('a scoreboard refused six passes in a row fails the run and removes nothing', /scoreboard could not be read on 6 passes/.test(err ?? '') && w.store.has(K(A)) && count(w, /^CDN /) === 6, '6 passes');
  w = world({ board: () => ({ throw: true }), env: { DURATION_S: '30' } }); err = await run(w);
  check('a run that never reads the scoreboard fails, however short', /scoreboard was not read once in 3 passes/.test(err ?? ''), '3 passes');
  w = world({ board: p => (p % 2 ? { status: 503 } : inPlay()), env: { DURATION_S: '200' } }); err = await run(w);
  check('a scoreboard that misses every other pass does not fail the run', err === null && count(w, /^R2 PUT/) === 10, '20 passes, 10 read');
  w = world({ board: inPlay, play: () => ({ status: 403 }), keys: [K(A)], env: { DURATION_S: '200' } }); err = await run(w);
  check('play-by-play refused six passes in a row fails the run, and the stored object is not overwritten', /no play-by-play read answered 200 on 6 passes/.test(err ?? '') && w.store.get(K(A)) === '{"old":true}' && count(w, /^R2 PUT/) === 0, '6 passes');
  w = world({ board: inPlay, play: () => ({ status: 200, body: '{"game":{}}' }) }); err = await run(w);
  check('a play-by-play that answers 200 in another shape is not stored and fails the run', /could not be read as the shape/.test(err ?? '') && count(w, /^R2 PUT/) === 0, '1 run');
  w = world({ board: () => ({ status: 200, body: '{}' , games: undefined }) , env: { DURATION_S: '30' } }); err = await run(w);
  check('a scoreboard that answers 200 with no game list fails the run', err !== null, '1 run');
  // The pace keeps a real run under the budget, so the budget is reached here only by a slate no night has: 400 games, each read back once.
  const slate = n => () => ({ status: 200, games: Array.from({ length: n }, (_, i) => game(String(29900100 + i).padStart(10, '0'), 2)) });
  w = world({ board: slate(400), env: { DURATION_S: '930' } }); err = await run(w);
  check('the run stops at its R2 request budget', /R2 request budget of 1000/.test(err ?? '') && count(w, /^R2 /) === 1000, '400 made-up games in play');
  // The pace: a pass is PASS_S, or one second per game mirrored when that is longer.
  w = world({ board: slate(12) }); err = await run(w);
  check('twelve games in play make a pass 12 s, not 10', err === null && count(w, /^CDN scoreboard/) === 5 && w.lines.some(l => /longest pass 12 s/.test(l)), '60 s: 5 passes, not 6');
  w = world({ board: slate(2) }); err = await run(w);
  check('two games in play leave a pass at 10 s', err === null && count(w, /^CDN scoreboard/) === 6 && w.lines.some(l => /longest pass 10 s/.test(l)), '60 s: 6 passes');
  const spent = [];
  for (let n = 1; n <= 15; n++) { w = world({ board: slate(n), env: { DURATION_S: '905' } }); err = await run(w); spent.push(err === null ? count(w, /^R2 /) : Infinity); }
  check('a whole run of any slate from 1 to 15 games ends inside the budget', spent.every(x => x <= 1000) && Math.max(...spent) > 900, `15 runs of 905 s; most requests in one: ${Math.max(...spent)}`);
  w = world({ board: inPlay, env: { CLOUDFLARE_API_TOKEN: '' } }); err = await run(w);
  check('a run with no credential fails before it reads anything', /CLOUDFLARE_API_TOKEN is not set/.test(err ?? '') && w.calls.length === 0, '1 run');
  w = world({ board: inPlay, env: { PASS_S: '1' } }); err = await run(w);
  check('a pass shorter than five seconds is refused', /PASS_S/.test(err ?? '') && w.calls.length === 0, '1 run');

  // 4b. The account's shared allowance, as Cloudflare reports it on each answer.
  const { ratelimitLeft } = await import(pathToFileURL(modPath).href + '?r=' + Math.random());
  check('the Ratelimit header is read as the smallest remaining count and its seconds', JSON.stringify(ratelimitLeft('"default";r=50;t=30')) === '{"r":50,"t":30}' && JSON.stringify(ratelimitLeft('"burst";r=90;t=5, "default";r=40;t=120')) === '{"r":40,"t":120}' && ratelimitLeft(null) === null && ratelimitLeft('nonsense') === null, '4 header texts');
  w = world({ board: inPlay, r2: { left: () => 1000 } }); err = await run(w);
  check('with plenty left the run writes every pass and reports the lowest count it saw', err === null && count(w, /^R2 PUT/) === 6 && w.lines.some(l => /Ratelimit header: read on 9 of 9 answers; lowest remaining 1000 \(with 30 s to its reset\); the last header said .*r=1000;t=30.*policy header nothing; held back 0 time/.test(l)), '6 passes');
  // The third R2 answer (the second pass's write) says 120 are left for 30 s: passes 3, 4 and 5 make no R2 request, and pass 6 writes again.
  w = world({ board: inPlay, keys: [K(C)], r2: { left: n => (n === 3 ? 120 : 1000) } }); err = await run(w);
  const heldCalls = w.calls.join('\n');
  check('when fewer than 300 are left the run makes no R2 request until the reset, then goes on', err === null && count(w, /^R2 PUT/) === 3 && count(w, /^CDN playbyplay/) === 3 && count(w, /^CDN scoreboard/) === 6 && w.store.has(K(A)) && w.lines.some(l => /120 requests are left for 30 s/.test(l)) && w.lines.some(l => /lowest remaining 120 .*held back 1 time\(s\), 3 pass\(es\)/.test(l)), '6 passes: 2 written, 3 held back, 1 written');
  // A second game ends on the third pass, which is held back: its object is removed on the first pass after the hold, not during it.
  w = world({ board: p => ({ status: 200, games: [game(A, 2), game(C, p < 2 ? 2 : 3)] }), r2: { left: n => (n === 6 ? 120 : 1000) } }); err = await run(w);
  const delAt = w.calls.findIndex(c => /^R2 DELETE/.test(c));
  check('a removal waits out the hold too', err === null && count(w, /^R2 DELETE/) === 1 && w.calls.slice(0, delAt).filter(c => /^CDN scoreboard/.test(c)).length === 6 && !w.store.has(K(C)) && w.store.has(K(A)), '6 passes: a game ends on the 3rd, held back 3rd to 5th, removed on the 6th');
  w = world({ board: inPlay, r2: { left: () => 300 } }); err = await run(w);
  check('exactly 300 left is not held back', err === null && count(w, /^R2 PUT/) === 6, '6 passes');
  w = world({ board: inPlay }); err = await run(w);
  check('with no Ratelimit header the run goes on and says it saw none', err === null && count(w, /^R2 PUT/) === 6 && w.lines.some(l => /Ratelimit header: read on 0 of 9 answers; lowest remaining not seen/.test(l)), '6 passes');

  // 5. A dry run.
  w = world({ board: inPlay, keys: [K(C), OUTSIDE], env: { DRY_RUN: '1' } }); err = await run(w);
  check('a dry run reads and lists, and writes and removes nothing', err === null && count(w, /^R2 (PUT|DELETE)/) === 0 && w.store.has(K(C)) && !w.store.has(K(A)) && count(w, /^CDN /) === 12 && w.lines.some(l => l.includes(`would remove ${K(C)}`)), '1 run of 6 passes');
  return rows;
}

function report(rows) {
  for (const r of rows) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}  [${r.covered}]`);
  const bad = rows.filter(r => !r.ok).length;
  console.log(`${rows.length - bad} of ${rows.length} checks passed (made-up CDN, made-up R2, made-up clock; the real answers are the runner's to show)`);
  return bad;
}

const MUTANTS = [
  ['the CDN is asked without the nba.com Referer', "Referer: 'https://www.nba.com/', ", ''],
  ['the CDN is asked without the nba.com Origin', ", Origin: 'https://www.nba.com' }", ' }'],
  ['nothing is removed', 'for (const key of remove) {', 'for (const key of []) {'],
  ['a refused removal passes', 'if (!del.ok) throw new Error', 'if (false) throw new Error'],
  ['a refused write passes', 'if (!ok) throw new Error(`R2 PUT', 'if (false) throw new Error(`R2 PUT'],
  ['a write is trusted on its status alone', 'ok = put.ok && JSON.parse(putText).success === true;', 'ok = put.ok;'],
  ['no write is read back', 'if (!verified.has(key)) {', 'if (false) {'],
  ['a read-back is not compared', 'if (back.status === 200 && sha(backText) === sha(body)) verified.add(key);', 'if (back.status === 200) verified.add(key);'],
  ['every write is read back', 'verified.add(key);', ''],
  ['a 429 is treated like any answer', "if (res.status === 429) throw new Error", "if (false) throw new Error"],
  ['the remaining count is never acted on', 'if (left.r < R2_LEAVE && now() + left.t * 1000 > holdUntil) {', 'if (false) {'],
  ['the hold ignores the seconds to the reset', 'holdUntil = now() + left.t * 1000; quota.holds++;', 'holdUntil = now(); quota.holds++;'],
  ['the line is one too high', 'if (left.r < R2_LEAVE && now()', 'if (left.r <= R2_LEAVE && now()'],
  ['a held pass still writes', 'const mirror = held ? [] : plan.mirror, remove', 'const mirror = plan.mirror, remove'],
  ['a held pass still removes', 'remove = held ? [] : plan.remove;', 'remove = plan.remove;'],
  ['the largest remaining count is the one read', 'if (best === null || r < best.r) best = { r, t };', 'if (best === null || r > best.r) best = { r, t };'],
  ['the lowest count seen is the last one', 'if (quota.lowest === null || left.r < quota.lowest) { quota.lowest = left.r; quota.lowestT = left.t; }', 'quota.lowest = left.r; quota.lowestT = left.t;'],
  ['the pace ignores how many games are mirrored', 'const passMs = Math.max(PASS_S, mirroredThisPass * GAME_S) * 1000;', 'const passMs = PASS_S * 1000;'],
  ['the pace takes the shorter of the two', 'const passMs = Math.max(PASS_S, mirroredThisPass * GAME_S) * 1000;', 'const passMs = Math.min(PASS_S, mirroredThisPass * GAME_S) * 1000;'],
  ['the games mirrored in a pass are never counted', 'mirroredThisPass = mirror.length;', 'mirroredThisPass = 0;'],
  ['the summary drops the header text', "quota.lastText = res.headers.get('Ratelimit'); quota.policyText", "quota.lastText = null; quota.policyText"],
  ["another game's object passes for another run's", ' && other.game === obj.game', ''],
  ["any object passes for this mirror's", ' && other.source === obj.source', ''],
  ['the same mirroredAt passes for another run', ' && other.mirroredAt !== obj.mirroredAt', ''],
  ['the read-back is tried without end', '!anotherRuns || tries >= READBACK_TRIES', '!anotherRuns'],
  ["another run's object counts as this run's read-back", 'otherWriter++;\n', 'otherWriter++; verified.add(key);\n'],
  ['a removal answered 404 fails the run', 'if (del.status === 404) {', 'if (false) {'],
  ['the tries are never counted', 'readbackTries.set(key, tries);', ''],
  ['the request budget is not kept', 'if (++r2Requests > R2_BUDGET) throw', 'if (++r2Requests > R2_BUDGET * 100) throw'],
  ['a list in another shape is read as empty', "if (!res.ok || j.success !== true || !Array.isArray(j.result) || j.result.some(o => typeof o?.key !== 'string'))", 'if (!Array.isArray(j.result)) return []; if (false)'],
  ['a truncated list is accepted', 'if (j.result_info?.is_truncated) throw', 'if (false) throw'],
  ['a dry run writes', "        if (DRY) continue;\n", ''],
  ['a dry run removes', "if (DRY) { log(`DRY RUN: would remove ${key}`); present.delete(key); continue; }", ''],
  ['an unread scoreboard never fails the run', 'if (++boardMissesInARow >= REFUSALS_STOP) throw', 'if (++boardMissesInARow >= REFUSALS_STOP * 1000) throw'],
  ['scoreboard misses are never forgiven', 'boardMissesInARow = 0; boardsRead++;', 'boardsRead++;'],
  ['a run that read no scoreboard passes', 'if (!boardsRead) throw', 'if (false) throw'],
  ['unread play-by-play never fails the run', 'if (playMissesInARow >= REFUSALS_STOP) throw', 'if (false) throw'],
  ['an unreadable 200 passes', 'if (unreadable.scoreboard || unreadable.playByPlay) throw', 'if (false) throw'],
  ['an unreadable play-by-play is stored anyway', "if (!obj) { if (r.status === 200) unreadable.playByPlay++; continue; }", "if (!obj) { if (r.status === 200) unreadable.playByPlay++; await r2(`${objectsUrl}/${key}`, { method: 'PUT', body: '{}' }); continue; }"],
  ['the raw play-by-play is stored', 'const body = JSON.stringify(obj);', 'const body = JSON.stringify({ ...obj, actions: r.json.game.actions });'],
  ['the run never stops early', 'if (!cdnKeepWatching(games, end)) {', 'if (false) {'],
  ['the run stops as soon as nothing is in play', 'if (!cdnKeepWatching(games, end)) {', 'if (!mirror.length) {'],
  ['a missing credential is not noticed', "if (!DRY) for (const k of ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID']) if (!env[k]) throw", "if (false) for (const k of ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID']) if (!env[k]) throw"],
  ['any pass length is accepted', 'if (!(PASS_S >= 5 && PASS_S <= 60) ||', 'if ('],
  ['the read time is a constant', 'cdnShotsFrom(r.json, g, now())', 'cdnShotsFrom(r.json, g, 0)'],
  ['every game on the scoreboard is read', 'const reads = await Promise.all(mirror.map(g =>', 'const reads = await Promise.all(games.map(g =>'],
];

if (!process.argv.includes('--mutate')) process.exit(report(await checks(SRC)) ? 1 : 0);

const base = fs.readFileSync(SRC, 'utf8');
const clean = await checks(SRC);
if (clean.some(r => !r.ok)) { report(clean); console.error('the unmutated mirror must pass first'); process.exit(2); }
let notCaught = 0;
for (const [name, from, to] of MUTANTS) {
  const n = base.split(from).length - 1;
  if (n !== 1) { console.error(`ERROR mutant "${name}": anchor found ${n} times, not once. Nothing was mutated.`); process.exit(2); }
  const mutated = base.replace(from, () => to);
  if (mutated === base) { console.error(`ERROR mutant "${name}" changed nothing`); process.exit(2); }
  const tmp = path.join(HERE, `.nba-cdn-mirror-mutant-${process.pid}-${Math.random().toString(36).slice(2)}.mjs`); // beside the mirror, so its import of ../src resolves
  fs.writeFileSync(tmp, mutated);
  let rows, failed, threw = null;
  try { rows = await checks(tmp); failed = rows.filter(r => !r.ok); } catch (e) { threw = e.message; rows = []; failed = [{ name: 'a check threw' }]; }
  finally { fs.unlinkSync(tmp); }
  console.log(`${failed.length ? 'CAUGHT    ' : 'NOT CAUGHT'}  ${name}  (${threw ? 'a check threw: ' + threw.slice(0, 70) : failed.length + ' of ' + rows.length + ' checks red: ' + failed.map(f => rows.indexOf(f) + 1).join(',')})`);
  if (!failed.length) notCaught++;
}
console.log(`${MUTANTS.length - notCaught} of ${MUTANTS.length} mutants caught; every anchor unique and applied`);
process.exit(notCaught ? 1 : 0);
