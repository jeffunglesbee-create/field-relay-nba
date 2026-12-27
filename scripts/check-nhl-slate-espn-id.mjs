#!/usr/bin/env node
// The NHL slate (GET /v2/games?sport=nhl) carries ESPN's event id, from the archive twin of each game, and a game with no verified twin carries none.
// docs/CC-CMD-2026-11-22-nhl-feed-espn-event-id.md (the ask, and the 2026-12-27 addendum). The laboratory joins a live-score feed to its archive card by this id.
//
// WHY. The NHL slate is built from api-web.nhle.com and carried the NHL's own game id (`nhleGameId`, 10 digits) and no ESPN id, while every other sport's slate carries one and the archive
// holds one for the same NHL game (`NHL_<date>_e<ESPN id>`). A consumer that joins by id therefore could not join an NHL card. The fix attaches the id on the slate, by the one rule in
// src/gio-identity.js (resolveNhlTwins: same date, the slate's full name ending with the row's nickname for both clubs, the start minute agreeing). Four things are easy to get wrong:
//   - the id must be ESPN's, and an independent reading says so: every id the slate serves is compared with ESPN's OWN scoreboard, joined to the slate by the two clubs' full names (accents
//     folded: the NHL says "Montréal", ESPN "Montreal"). The check does not re-derive the id with the rule it is testing (Rule 100: that would verify a copy).
//   - a game with no verified twin has NO `espnEventId` key (not null, not ''), and the NHL's own game id is never served in its place: GameDO writes that id into the archive row's
//     `espn_event_id`, and two real dates carry such a row beside the ESPN twin.
//   - the change is additive: no other field of any game moves, no upstream is asked, and one archive read is made per request (none for a day with no game).
//   - an archive failure never breaks the slate: it is served without ids and says so (`espnIdLookup.status`).
//
// This runs the REAL worker (src/index.js default export) on GET /v2/games against a stubbed api-web.nhle.com and a stubbed ARCHIVE_DB. src/index.js imports @cloudflare/puppeteer, which this
// repository's CI does not install, so a resolve hook stubs that one package.
//
// Fixtures (all REAL, read 2026-12-27, committed in outbox/):
//   fixture-nhle-scoreboard-now-2026-12-27.json          the NHL's scoreboard/now body (6 dates kept whole)
//   fixture-nhl-archive-rows-2026-12-20-to-28.json       45 archive rows from D1 (2 are GameDO's), checked against D1 by aggregate
//   fixture-espn-nhl-scoreboard-extract-2026-12-20-to-28.json   ESPN's own NHL scoreboard for the same six dates, the independent reading
// A case marked SYNTHETIC or DERIVED says what was changed in a real row to make it; a case marked SIMULATED is a failing archive, which is not a live observation.
//
// Coverage, printed with the result (Rule 91). Not checked: a game in play except the one DERIVED row (no captured NHL game was in play); a playoff game (postseason_games is not read by the
// lookup, so a playoff game carries no id by design); the deployed Worker (a deployed read is outbox/nhl-slate-espn-id-live-probe-*.mjs); every consumer of the field.
//
//   node scripts/check-nhl-slate-espn-id.mjs            # self-test
//   node scripts/check-nhl-slate-espn-id.mjs --mutate   # Rule 90

import { register } from 'node:module';
import { readFileSync, mkdtempSync, cpSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import path from 'node:path';

register('data:text/javascript,' + encodeURIComponent(
  "export async function resolve(s, c, next) { if (s === '@cloudflare/puppeteer') return { url: 'data:text/javascript,export default {}', shortCircuit: true }; return next(s, c); }"));

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const INDEX_MODULE = process.env.INDEX_MODULE || path.join(ROOT, 'src/index.js');
const J = rel => JSON.parse(readFileSync(path.join(ROOT, rel), 'utf8'));
const NOW = J('outbox/fixture-nhle-scoreboard-now-2026-12-27.json').body;
const ROWS = J('outbox/fixture-nhl-archive-rows-2026-12-20-to-28.json').rows;
const ESPN = J('outbox/fixture-espn-nhl-scoreboard-extract-2026-12-20-to-28.json').events;

const DATES = ['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-26', '2026-12-27', '2026-12-28'];
const SCOREBOARD = 'https://api-web.nhle.com/v1/scoreboard/now';
// What adaptNhle served before this change: every key of a game, in order. A game gains `espnEventId` and loses nothing.
const OLD_KEYS = ['id', 'nhleGameId', 'sport', 'league', 'state', 'start', 'home', 'away', 'periodNum', 'periodLabel', 'clock', 'venue'];
const ENVELOPE_KEYS = ['sport', 'date', 'games', 'count', 'source', 'espnIdLookup', 'ts'];

// The independent reading: ESPN's own event for the two clubs, by exact full name once accents and case are folded. No nickname suffix and no archive row.
const fold = s => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const espnIdFor = (date, game) => {
  const hits = (ESPN[date.replace(/-/g, '')] ?? []).filter(e => fold(e.home) === fold(game.home?.name) && fold(e.away) === fold(game.away?.name));
  return hits.length === 1 ? hits[0].id : null;
};

// A scoreboard stub. `tweak` may change the body (DERIVED cases); every other URL is a 404 and is recorded.
function stubNhle(seen, tweak) {
  globalThis.fetch = async (input) => {
    const url = String(input?.url ?? input);
    seen.push(url);
    if (url === SCOREBOARD) return Response.json(tweak ? tweak(structuredClone(NOW)) : NOW);
    return new Response('{}', { status: 404 });
  };
}

// An ARCHIVE_DB stub that answers ONLY the one statement src/gio-identity.js loadNhlDateRows sends; any other statement throws, so a changed query cannot pass silently.
function stubArchive(rows, calls, mode = 'ok') {
  return {
    prepare(sql) {
      calls.push(sql);
      return {
        bind(...args) {
          return {
            async all() {
              if (mode === 'down') throw new Error('D1_ERROR: archive is down (SIMULATED)');
              if (!/FROM regular_season_games WHERE date = \? AND lower\(sport\) = 'nhl'/.test(sql)) throw new Error(`unexpected statement: ${sql}`);
              return { results: rows.filter(r => r.date === args[0] && String(r.sport).toLowerCase() === 'nhl') };
            },
          };
        },
      };
    },
  };
}

const CASES = ['N', 'E1', 'E2', 'E3', 'E4', 'E5', 'E6', 'E7', 'E8', 'E9', 'E10', 'E11', 'E12', 'E13', 'E14'];
const seenCases = new Set();
async function selfTest() {
  let failed = 0, assertions = 0;
  const eq = (name, got, want) => {
    assertions++; seenCases.add(name.split(' ')[0]);
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (!ok) failed++;
    console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `\n         got  ${JSON.stringify(got)}\n         want ${JSON.stringify(want)}`}`);
  };

  const worker = (await import(pathToFileURL(INDEX_MODULE).href)).default;
  // One GET of the NHL slate. `rows` null leaves ARCHIVE_DB unbound.
  const get = async (date, { rows = ROWS, mode = 'ok', tweak = null } = {}) => {
    const seen = [], calls = [];
    stubNhle(seen, tweak);
    const env = rows === null ? {} : { ARCHIVE_DB: stubArchive(rows, calls, mode) };
    const waits = [];
    const ctx = { waitUntil: p => waits.push(p), passThroughOnException() {} };
    const real = { log: console.log, warn: console.warn, error: console.error, info: console.info };
    for (const k of Object.keys(real)) console[k] = () => {};
    let r;
    try {
      r = await worker.fetch(new Request(`http://relay.test/v2/games?sport=nhl&date=${date}`), env, ctx);
      await Promise.allSettled(waits);
    } finally { Object.assign(console, real); }
    let body = null;
    try { body = await r.json(); } catch (_) { /* not JSON */ }
    // A response with no games list is a FAIL of its own, printed here, and is never read as an empty slate: the list below is only what the cases below index into after that FAIL.
    const hasList = Array.isArray(body?.games);
    eq(`GET ${date} answered 200 with a games list (answered ${r.status})`, [r.status, hasList], [200, true]);
    return { status: r.status, body, games: hasList ? body.games : [], lookup: body?.espnIdLookup, seen, reads: calls.length, cache: r.headers.get('Cache-Control'), cors: r.headers.get('Access-Control-Allow-Origin') };
  };
  const idsOf = r => r.games.map(g => g.espnEventId ?? null);
  const hasKey = g => Object.prototype.hasOwnProperty.call(g, 'espnEventId');

  // N: the fixtures are what was read.
  eq('N the fixtures are the six dates read: archive rows, the NHL board, ESPN\'s board',
    [ROWS.length, ROWS.filter(r => r.id.startsWith('nhl_')).length, NOW.gamesByDate.map(e => e.games.length), DATES.map(d => ESPN[d.replace(/-/g, '')].length)],
    [45, 2, [9, 5, 11, 11, 7, 7], [9, 5, 11, 11, 7, 7]]);

  // E1: a day whose games are all final and all have rows: every game carries ESPN's id, as a string, equal to ESPN's own board.
  const d26 = await get('2026-12-26');
  eq('E1 the 2026-12-26 slate answers 200 with 11 games, source nhle', [d26.status, d26.games.length, d26.body?.source], [200, 11, 'nhle']);
  eq('E1 every game carries a 9-digit string espnEventId', d26.games.map(g => typeof g.espnEventId === 'string' && /^\d{9}$/.test(g.espnEventId)), Array(11).fill(true));
  eq('E1 each id is the one ESPN\'s own scoreboard gives for the same two clubs (independent reading)', idsOf(d26), d26.games.map(g => espnIdFor('2026-12-26', g)));
  eq('E1 the slate says what it did', d26.lookup, { source: 'archive_twin', status: 'ok', matched: 11, of: 11, byStatus: { resolved: 11 } });

  // E2: every date that has archive rows, 43 games in all.
  let total = 0, agree = 0, withRows = 0;
  const perDate = [];
  for (const d of ['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-26', '2026-12-27']) {
    const r = await get(d);
    const want = r.games.map(g => espnIdFor(d, g));
    total += r.games.length; withRows += r.games.filter(hasKey).length;
    agree += r.games.filter((g, i) => g.espnEventId === want[i] && want[i] !== null).length;
    perDate.push([d, r.games.length, r.games.filter(hasKey).length]);
  }
  eq('E2 five dates with archive rows: every game has an id and every id is ESPN\'s own (games, with an id, equal to ESPN)', [total, withRows, agree], [43, 43, 43]);
  eq('E2 the per-date counts', perDate, [['2026-12-20', 9, 9], ['2026-12-21', 5, 5], ['2026-12-22', 11, 11], ['2026-12-26', 11, 11], ['2026-12-27', 7, 7]]);

  // E3: a day with games and no archive row yet (the cron writes the rows at 10:00): no key on any game, and the slate says why.
  const d28 = await get('2026-12-28');
  eq('E3 2026-12-28 has 7 games, 7 events on ESPN\'s board, and no archive row', [d28.games.length, (ESPN['20261228'] ?? []).length, ROWS.filter(r => r.date === '2026-12-28').length], [7, 7, 0]);
  eq('E3 no game carries an espnEventId key at all (absent, not null, not an empty string)', d28.games.map(hasKey), Array(7).fill(false));
  eq('E3 the slate says the read was made and matched nothing, and why', d28.lookup, { source: 'archive_twin', status: 'ok', matched: 0, of: 7, byStatus: { none: 7 } });

  // E4: GameDO's row (id nhl_..., espn_event_id = the NHL game id) sits beside the ESPN twin on two real dates; the id served is the twin's, never the NHL id.
  const d20 = await get('2026-12-20'), d21 = await get('2026-12-21');
  const bos = d20.games.find(g => g.nhleGameId === 2026020576), tor = d21.games.find(g => g.nhleGameId === 2026020585);
  eq('E4 real GameDO rows beside the ESPN twin: the served id is the 9-digit ESPN id, not the NHL game id',
    [bos?.espnEventId, tor?.espnEventId], ['401892970', '401892978']);
  eq('E4 and neither slate game of those dates serves its NHL game id as an ESPN id', [...d20.games, ...d21.games].filter(g => String(g.espnEventId) === String(g.nhleGameId)).length, 0);

  // E5 (SYNTHETIC): the same date without the ESPN twin of that game, so only GameDO's row is left: no id (the NHL id is not an ESPN id).
  const rowsNoTwin = ROWS.filter(r => r.id !== 'NHL_2026-12-20_e401892970');
  const d20b = await get('2026-12-20', { rows: rowsNoTwin });
  const bosB = d20b.games.find(g => g.nhleGameId === 2026020576);
  eq('E5 SYNTHETIC ESPN twin removed, GameDO row kept: the game has no espnEventId key', [bosB ? hasKey(bosB) : 'missing', d20b.games.filter(hasKey).length], [false, 8]);
  eq('E5 SYNTHETIC and the slate counts it as no twin', d20b.lookup?.byStatus, { resolved: 8, none: 1 });

  // E6 (SYNTHETIC): two ESPN-keyed rows fit one game: ambiguous, so no id and not the first.
  const dup = { ...ROWS.find(r => r.id === 'NHL_2026-12-20_e401892970'), id: 'NHL_2026-12-20_e401899999', espn_event_id: '401899999' };
  const d20c = await get('2026-12-20', { rows: [...ROWS, dup] });
  eq('E6 SYNTHETIC two rows fit one game: no id for it, the rest keep theirs, counted as ambiguous', [hasKey(d20c.games.find(g => g.nhleGameId === 2026020576)), d20c.games.filter(hasKey).length, d20c.lookup?.byStatus], [false, 8, { resolved: 8, ambiguous: 1 }]);

  // E7 (SYNTHETIC): the twin's start differs from the slate's by an hour: start_mismatch, no id.
  const moved = ROWS.map(r => r.id === 'NHL_2026-12-20_e401892970' ? { ...r, start_time: '2026-12-20T19:00Z' } : r);
  const d20d = await get('2026-12-20', { rows: moved });
  eq('E7 SYNTHETIC the twin starts an hour from the slate game: no id, counted as start_mismatch', [hasKey(d20d.games.find(g => g.nhleGameId === 2026020576)), d20d.lookup?.byStatus], [false, { resolved: 8, start_mismatch: 1 }]);

  // E8 (SIMULATED): the archive fails. The slate is served all the same, without ids, and says why.
  const down = await get('2026-12-26', { mode: 'down' });
  eq('E8 SIMULATED archive down: 200, 11 games, no id on any, and the slate says archive_unavailable', [down.status, down.games.length, down.games.filter(hasKey).length, down.lookup], [200, 11, 0, { source: 'archive_twin', status: 'archive_unavailable', matched: 0, of: 11 }]);

  // E9: no ARCHIVE_DB binding at all.
  const unbound = await get('2026-12-26', { rows: null });
  eq('E9 no ARCHIVE_DB: 200, 11 games, no id on any, the slate says no_archive_binding', [unbound.status, unbound.games.length, unbound.games.filter(hasKey).length, unbound.lookup], [200, 11, 0, { source: 'archive_twin', status: 'no_archive_binding', matched: 0, of: 11 }]);

  // E10: additive. Everything but the one key is what the unbound (pre-change) slate serves, game by game; the envelope gains one key.
  eq('E10 every game of the day keeps its 12 old keys, in order, and gains only espnEventId', d26.games.map(g => Object.keys(g).filter(k => k !== 'espnEventId')), d26.games.map(() => OLD_KEYS));
  eq('E10 and every old field equals what the same slate serves with no archive', d26.games.map(({ espnEventId, ...rest }) => rest), unbound.games);
  eq('E10 the envelope has the old keys and espnIdLookup', Object.keys(d26.body ?? {}), ENVELOPE_KEYS);

  // E11: one read per request, and none when the day has no game.
  const noDay = await get('2026-12-24');
  eq('E11 one archive read for a day with games (with rows, and without)', [d26.reads, d28.reads], [1, 1]);
  eq('E11 no read for a day with no game, and the slate says so', [noDay.games.length, noDay.reads, noDay.lookup], [0, 0, { source: 'archive_twin', status: 'no_games', matched: 0, of: 0 }]);

  // E12: no upstream is added: the only thing asked is the NHL scoreboard.
  eq('E12 a request asks the NHL scoreboard and nothing else (ESPN is not asked for the id)', d26.seen, [SCOREBOARD]);

  // E13: the response headers are as they were.
  eq('E13 cache and CORS headers are unchanged', [d26.cache, d26.cors], ['public, max-age=15', '*']);

  // E14 (DERIVED): a real 2026-12-26 game with its gameState changed to LIVE: a game in play carries its id too (the live-score join is for games in play).
  const live = await get('2026-12-26', { tweak: b => { b.gamesByDate.find(e => e.date === '2026-12-26').games[0].gameState = 'LIVE'; return b; } });
  const lg = live.games[0];
  eq('E14 DERIVED a game in play (state live) carries its id, equal to ESPN\'s own', [lg?.state, lg?.espnEventId, lg ? espnIdFor('2026-12-26', lg) : null], ['live', '401892994', '401892994']);

  const missing = CASES.filter(c => !seenCases.has(c));
  if (missing.length) { failed++; console.log(`  FAIL COVERAGE case ids never run: ${missing.join(' ')}`); }
  console.log(`coverage: ${assertions} assertions in ${seenCases.size} cases; ${DATES.length} dates, ${NOW.gamesByDate.reduce((a, e) => a + e.games.length, 0)} slate games (states OFF and FUT; no captured game was in play, E14 is DERIVED), ${total} games checked against ESPN's own board, ${ROWS.length} real archive rows (2 GameDO); SYNTHETIC E5-E7, SIMULATED E8; the deployed Worker is not read here`);
  console.log(failed ? `SELF-TEST FAILED: ${failed}` : 'self-test passed');
  return failed;
}

// [name, file, from, to, the cases that must be red]. Every anchor must occur exactly once in a COPY of src/, or the mutation is not run and the gate fails (Rule 90's corollary).
const MUTATIONS = [
  ['the slate never asks the archive', 'src/index.js', 'const _espnIdLookup = await lookupNhlEspnIds(env.ARCHIVE_DB, games, date);', 'const _espnIdLookup = { source: \'archive_twin\', status: \'ok\', matched: 0, of: games.length };', ['E1', 'E2']],
  ['the envelope drops espnIdLookup', 'src/index.js', "source: 'nhle', espnIdLookup: _espnIdLookup, ts: Date.now()", "source: 'nhle', ts: Date.now()", ['E1', 'E10']],
  ['only a final game gets an id', 'src/gio-identity.js', "if (twins.espn.status === 'resolved') {", "if (twins.espn.status === 'resolved' && g.state === 'final') {", ['E2', 'E14']],
  ['a game with no twin gets null', 'src/gio-identity.js', "    if (twins.espn.status === 'resolved') {\n      g.espnEventId = twins.espn.eventId;\n      matched++;\n    }", "    g.espnEventId = twins.espn.eventId;\n    if (twins.espn.status === 'resolved') matched++;", ['E3', 'E5', 'E6', 'E7']],
  ['the NHL game id is served when only GameDO\'s row exists', 'src/gio-identity.js', "if (twins.espn.status === 'resolved') {\n      g.espnEventId = twins.espn.eventId;", "if (twins.espn.status === 'resolved' || twins.nhle.status === 'resolved') {\n      g.espnEventId = twins.espn.eventId ?? twins.nhle.row.espn_event_id;", ['E5']],
  ['the id is a number', 'src/gio-identity.js', 'g.espnEventId = twins.espn.eventId;', 'g.espnEventId = Number(twins.espn.eventId);', ['E1']],
  ['the id replaces the game id', 'src/gio-identity.js', 'g.espnEventId = twins.espn.eventId;', "g.espnEventId = twins.espn.eventId; g.id = 'espn:' + twins.espn.eventId;", ['E10']],
  ['a failed archive read breaks the slate', 'src/gio-identity.js', "return out('archive_unavailable');", 'throw e;', ['E8']],
  ['a failed archive read says ok', 'src/gio-identity.js', "return out('archive_unavailable');", "return out('ok');", ['E8']],
  ['the archive is read for a day with no game', 'src/gio-identity.js', "if (of === 0) return out('no_games');", '', ['E11']],
  ['a missing binding is not named', 'src/gio-identity.js', "if (!db) return out('no_archive_binding');", '', ['E9']],
  ['the archive is read twice', 'src/gio-identity.js', 'rows = await loadNhlDateRows(db, date);', 'await loadNhlDateRows(db, date); rows = await loadNhlDateRows(db, date);', ['E11']],
  ['the date is not passed to the rule', 'src/gio-identity.js', 'const twins = resolveNhlTwins(g, date, rows);', "const twins = resolveNhlTwins(g, '', rows);", ['E1', 'E2']],
];

function mutate() {
  const base = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { encoding: 'utf8' });
  if (base.status !== 0) { console.log('BASELINE RED: mutations not run.\n' + base.stdout + base.stderr); return 1; }
  let bad = 0;
  for (const [name, file, from, to, must] of MUTATIONS) {
    const dir = mkdtempSync(path.join(tmpdir(), 'nhl-slate-id-'));
    try {
      cpSync(path.join(ROOT, 'src'), path.join(dir, 'src'), { recursive: true });
      writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
      try { symlinkSync(path.join(ROOT, 'node_modules'), path.join(dir, 'node_modules')); } catch { /* no node_modules: the loader stub covers the one package */ }
      const target = path.join(dir, file);
      const text = readFileSync(target, 'latin1');
      const count = text.split(from).length - 1;
      if (count !== 1) { console.log(`  ANCHOR     ${name} (found ${count} times): not run`); bad++; continue; }
      const out = text.replace(from, () => to);
      if (out === text) { console.log(`  ANCHOR     ${name} (applied nothing): not run`); bad++; continue; }
      writeFileSync(target, out, 'latin1');
      const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { encoding: 'utf8', timeout: 120000, env: { ...process.env, INDEX_MODULE: path.join(dir, 'src/index.js') } });
      const fails = [...new Set((r.stdout.match(/^  FAIL (\S+)/gm) || []).map(l => l.slice(7)))];
      const missed = must.filter(c => !fails.includes(c));
      if (r.status !== 0 && /SELF-TEST FAILED/.test(r.stdout) && fails.length && !missed.length) {
        console.log(`  CAUGHT     ${name}\n               by: ${fails.join(' ')}   (must include ${must.join(' ')})`);
      } else if (r.status === 0) {
        console.log(`  NOT CAUGHT ${name}`); bad++;
      } else if (fails.length) {
        console.log(`  WRONG REASON ${name}: red in ${fails.join(' ')}, but ${missed.join(' ')} stayed green`); bad++;
      } else {
        console.log(`  HARNESS ERROR ${name} (exit ${r.status}, no failing assertion)\n${(r.stderr || r.stdout || '').slice(0, 500)}`); bad++;
      }
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
  console.log(`\nmutations: ${MUTATIONS.length - bad} of ${MUTATIONS.length} caught (baseline green first; each anchor unique and applied; each red set includes the case it was written for)`);
  return bad ? 1 : 0;
}

if (process.argv.includes('--mutate')) process.exit(mutate());
else process.exit(await selfTest() ? 1 : 0);
