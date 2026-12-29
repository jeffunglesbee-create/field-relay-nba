#!/usr/bin/env node
// A finished hockey card is served its own final recap (GET /context/date/<date>, src/nhl-final-recap.js).
//
// WHY. An NHL game has two numbers. The card (archive row) carries ESPN's; the recap the NHL slate writes is filed under the NHL's (`nhl:2026020604`), often on the day after the game. The page joins a
// brief to a card by ESPN's number, so the card kept the game_live text written during the game: 337 of 690 finished hockey cards on the served days 2026-09-19 to 12-28. The route now finds the recap
// under the NHL's number, using the NHL's own record of the date to say which number each card is. The one thing that must not happen is another game's recap on a card: the same two clubs meet again
// within days, so this check holds the real cases of that beside the ordinary ones.
//
// This runs the REAL worker (src/index.js default export) on GET /context/date against a stubbed ARCHIVE_DB and a stubbed api-web.nhle.com. src/index.js imports @cloudflare/puppeteer, which this
// repository's CI does not install, so a resolve hook stubs that one package.
//
// Fixture (REAL, read 2026-12-29 with GET only, committed): outbox/fixture-nhl-final-recap-2026-12-29.json. NHL rows of /context/date for 8 days and the NHL's score boards for 4 of them, cut to the
// columns the rule and the card rule read; brief_text cut to 140 characters. The expected NHL number of each card below was read from the NHL's landing page of that number and ESPN's summary of the
// card's own id (not from the score board the code reads). A case marked SYNTHETIC says what was changed in a real row; a case marked SIMULATED is a failing read, not a live observation.
//
// Coverage, printed with the result (Rule 91). Not checked: the deployed Worker; a playoff game as captured (S5 moves a real regular-season row); every consumer of the served briefs.
//
//   node scripts/check-nhl-final-recap.mjs            # self-test
//   node scripts/check-nhl-final-recap.mjs --mutate   # Rule 90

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
const FIX = JSON.parse(readFileSync(path.join(ROOT, 'outbox/fixture-nhl-final-recap-2026-12-29.json'), 'utf8'));
const BOARD_URL = /^https:\/\/api-web\.nhle\.com\/v1\/score\/(\d{4}-\d{2}-\d{2})$/;

// card (ESPN id) -> NHL number of the same game, for every card of the fixture's card dates that has no recap under its own number. Independent readings (header).
const NUMBER = {
  '2026-09-26': { 401878104: '2026010060', 401879414: '2026010063' },
  '2026-10-13': {
    401892488: '2026020090', 401892489: '2026020091', 401892490: '2026020092', 401892491: '2026020093', 401892492: '2026020094', 401892493: '2026020095', 401892494: '2026020096', 401892495: '2026020097',
    401892496: '2026020098', 401892497: '2026020099', 401892498: '2026020100', 401892499: '2026020101', 401892500: '2026020102', 401892501: '2026020103', 401892502: '2026020104', 401892503: '2026020105',
  },
  '2026-12-19': { 401892964: '2026020570', 401892966: '2026020572', 401892967: '2026020573', 401892968: '2026020574', 401892969: '2026020575' },
  '2026-12-26': { 401892997: '2026020604', 401893001: '2026020608', 401892998: '2026020605', 401893002: '2026020609', 401893003: '2026020610', 401893004: '2026020611' },
};
const slateRecap = n => `game_recap_nhl_nhl:${n}`;
const ownRecap = e => `game_recap_nhl_${e}`;

// The page's card rule, ported from field-tonight src/Desk.fs briefKeyMatches and briefsByGame (read 2026-12-29 at 661b295): on a finished game the first game_recap that joins, else the first brief that joins.
const joins = (g, b) => { const raw = String(b.game_id); return raw === g.id || (g.espn_event_id != null && String(g.espn_event_id) === raw.replace(/^espn:/, '')); };
const shown = (g, briefs) => {
  const m = briefs.filter(b => String(b.brief_text ?? '').trim() !== '' && joins(g, b));
  return (g.finalized_at != null ? m.find(b => b.brief_type === 'game_recap') : null) ?? m[0] ?? null;
};
// The day's briefs in the route's own order (ORDER BY brief_type, date DESC).
const stored = d => structuredClone(FIX.days[d].briefs).sort((a, b) => a.brief_type.localeCompare(b.brief_type) || b.date.localeCompare(a.date));

const CASES = ['N', 'B1', 'E1', 'E2', 'E3', 'E4', 'E5', 'E6', 'S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'F1', 'F2', 'F3', 'A1', 'C1'];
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

  // One GET of a day. `rows`/`post`/`briefs`/`nextBriefs`/`board` replace the fixture's for this request; `boardMode` and `nextMode` fail a read.
  const get = async (id, date, { rows, post = [], briefs, nextBriefs, board, boardMode = 'ok', nextMode = 'ok' } = {}) => {
    const reads = { next: [], board: [], init: null };
    const db = {
      prepare(sql) {
        return {
          bind(...args) {
            return {
              async all() {
                const day = FIX.days[date] ?? { rows: [], briefs: [] };
                if (/FROM regular_season_games WHERE date = \?$/.test(sql)) return { results: rows ?? structuredClone(day.rows) };
                if (/FROM postseason_games WHERE date = \?$/.test(sql)) return { results: post };
                if (/FROM briefs WHERE date = \? OR/.test(sql)) return { results: briefs ?? (FIX.days[date] ? stored(date) : []) };
                if (/FROM postseason_series/.test(sql) || /brief_type = 'standings_snapshot' AND date <= \?/.test(sql)) return { results: [] };
                if (/FROM briefs WHERE brief_type = 'game_recap' AND date = \? AND lower\(sport\) = 'nhl'/.test(sql)) {
                  reads.next.push(args[0]);
                  if (nextMode === 'down') throw new Error('D1_ERROR: the next day is not read (SIMULATED)');
                  return { results: nextBriefs ?? (FIX.days[args[0]]?.briefs ?? []).filter(b => b.brief_type === 'game_recap') };
                }
                throw new Error(`unexpected statement: ${sql}`);
              },
            };
          },
        };
      },
    };
    globalThis.fetch = async (input, init) => {
      const url = String(input?.url ?? input);
      const m = url.match(BOARD_URL);
      reads.board.push(url); reads.init = init;
      if (!m) return new Response('{}', { status: 404 });
      if (boardMode === 'throw') throw new Error('network down (SIMULATED)');
      if (boardMode === '500') return new Response('no', { status: 500 });
      return Response.json(board ?? FIX.boards[m[1]] ?? { games: [] });
    };
    const real = { log: console.log, warn: console.warn, error: console.error, info: console.info };
    for (const k of Object.keys(real)) console[k] = () => {};
    let r, body = null;
    try {
      r = await worker.fetch(new Request(`http://relay.test/context/date/${date}`), { ARCHIVE_DB: db }, { waitUntil() {}, passThroughOnException() {} });
      body = await r.json();
    } catch (e) { r = { status: `the worker threw: ${e.message}` }; } finally { Object.assign(console, real); }
    const hasList = Array.isArray(body?.briefs) && Array.isArray(body?.games?.regular);
    eq(`${id} GET ${date} answered 200 with games and briefs`, [r.status, hasList], [200, true]);
    const served = hasList ? body.briefs : [];
    const games = hasList ? [...body.games.regular, ...body.games.postseason] : [];
    return { body, served, games, reads,
      // ESPN id -> the id of the brief the card shows
      cards: Object.fromEntries(games.map(g => [g.espn_event_id, shown(g, served)?.id ?? null])),
      errors: (body?._errors ?? []).map(e => e.source),
      rekeyed: served.filter(b => 'stored_game_id' in b).map(b => [b.id, b.game_id, b.stored_game_id]).sort() };
  };
  const only = (cards, ids) => Object.fromEntries(Object.keys(ids).map(k => [k, cards[k]]));
  const wantSlate = d => Object.fromEntries(Object.entries(NUMBER[d]).map(([e, n]) => [e, slateRecap(n)]));
  const wantRekeyed = d => Object.entries(NUMBER[d]).map(([e, n]) => [slateRecap(n), e, `nhl:${n}`]).sort();
  const row = (d, espn) => FIX.days[d].rows.find(g => g.espn_event_id === espn);

  eq('N the fixture is what was read: NHL rows and NHL briefs of 8 days, score boards of the 4 card dates',
    [Object.values(FIX.days).map(d => d.rows.length), Object.keys(FIX.boards).map(d => FIX.boards[d].games.length)], [[14, 0, 16, 2, 9, 9, 11, 7], [14, 16, 9, 11]]);

  // B1: the premise, on the stored rows alone: the card of Toronto at Montreal, 3-2 final, shows the text written with the game still on.
  const mtl = row('2026-12-26', '401892997');
  eq('B1 stored as filed, the Toronto at Montreal card (3-2 final) shows its in-game text', [mtl.home, mtl.away, mtl.home_score, mtl.away_score, shown(mtl, stored('2026-12-26'))?.id], ['Canadiens', 'Maple Leafs', 3, 2, 'game_live_nhl_401892997']);

  // E1: served, that card shows its own final recap, joinable by ESPN's number, with the number it is filed under kept.
  const d26 = await get('E1', '2026-12-26');
  const got = d26.served.find(b => b.id === slateRecap('2026020604'));
  eq('E1 served, the card shows the recap filed under the NHL number', d26.cards['401892997'], slateRecap('2026020604'));
  eq('E1 the served row joins by ESPN\'s number and keeps the number it is filed under', [got?.game_id, got?.stored_game_id, got?.date], ['401892997', 'nhl:2026020604', '2026-12-26']);

  // E2: every card of that day; the five that had their recap keep it, and its NHL-number twin is left alone.
  eq('E2 the six cards without their recap get the one of their own NHL number', only(d26.cards, NUMBER['2026-12-26']), wantSlate('2026-12-26'));
  eq('E2 the five cards that had their recap keep it', ['401892994', '401892995', '401892996', '401892999', '401893000'].map(e => d26.cards[e]), ['401892994', '401892995', '401892996', '401892999', '401893000'].map(ownRecap));
  eq('E2 only those six rows are re-numbered', d26.rekeyed, wantRekeyed('2026-12-26'));

  // E3: recaps filed the day after, and two games whose listed start differs between the two sources.
  const d13 = await get('E3', '2026-10-13');
  const startOf = (d, n) => FIX.boards[d].games.find(g => String(g.id) === n)?.startTimeUTC.slice(0, 16);
  eq('E3 the real case: two of these cards list another start than the NHL does', [['401892498', '2026020100'], ['401892503', '2026020105']].map(([e, n]) => row('2026-10-13', e).start_time.slice(0, 16) !== startOf('2026-10-13', n)), [true, true]);
  eq('E3 each of the 16 cards shows the recap of its own NHL number, filed the day after', only(d13.cards, NUMBER['2026-10-13']), wantSlate('2026-10-13'));
  eq('E3 the 16 are served re-numbered, with their own date', [d13.rekeyed, d13.served.filter(b => 'stored_game_id' in b && b.date === '2026-10-14').length], [wantRekeyed('2026-10-13'), 16]);

  // E4: the same two clubs the next day, and that meeting's recap among the next day's rows.
  const meet = d => FIX.days[d].rows.filter(g => [g.home, g.away].sort().join() === 'Jets,Stars').map(g => [g.espn_event_id, g.away_score, g.home_score]);
  eq('E4 the real case: Stars at Jets on 12-19 and again on 12-20, and the later recap is in the next day\'s rows',
    [meet('2026-12-19'), meet('2026-12-20'), FIX.days['2026-12-20'].briefs.some(b => b.id === slateRecap('2026020580'))], [[['401892968', 2, 4]], [['401892973', 5, 3]], true]);
  const d19 = await get('E4', '2026-12-19');
  eq('E4 the 12-19 card shows the 12-19 recap', d19.cards['401892968'], slateRecap('2026020574'));
  eq('E4 the next meeting\'s recap is not served on 12-19 under this card\'s number', d19.served.filter(b => b.game_id === '401892968' && b.id !== slateRecap('2026020574') && b.brief_type === 'game_recap').length, 0);
  eq('E4 and every other card of 12-19 without its recap gets its own', only(d19.cards, NUMBER['2026-12-19']), wantSlate('2026-12-19'));

  // E5: a recap filed under ESPN's own number, a day late, and two preseason games under the NHL's.
  const d26s = await get('E5', '2026-09-26');
  eq('E5 the card shows the recap filed under its own number the day after', d26s.cards['401881724'], ownRecap('401881724'));
  eq('E5 that row is served as stored (no re-numbering)', d26s.served.filter(b => b.id === ownRecap('401881724')).map(b => [b.game_id, b.date, 'stored_game_id' in b]), [['401881724', '2026-09-27', false]]);
  eq('E5 the two preseason games filed under the NHL number', only(d26s.cards, NUMBER['2026-09-26']), wantSlate('2026-09-26'));

  // E6: the next day asked for itself: yesterday's recap takes nothing there, and its own meeting's card keeps its own.
  const d20 = await get('E6', '2026-12-20');
  eq('E6 on 12-20 the card of the second meeting shows its own recap', d20.cards['401892973'], ownRecap('401892973'));
  eq('E6 and yesterday\'s recap is not in that day\'s briefs', d20.served.filter(b => b.id === slateRecap('2026020574')).length, 0);

  // S1-S3: what must attach nothing. Each leaves the card as stored (its in-game text) and the other cards filled.
  const live26 = 'game_live_nhl_401892997';
  const board = (change) => { const b = structuredClone(FIX.boards['2026-12-26']); change(b.games.find(g => g.id === 2026020604)); return b; };
  const s1 = await get('S1', '2026-12-26', { board: board(g => { g.homeTeam.score = 4; }) });
  eq('S1 SYNTHETIC the NHL\'s score differs from the card\'s: the card is left as stored, the rest are filled', [s1.cards['401892997'], s1.rekeyed.length], [live26, 5]);
  const s2 = await get('S2', '2026-12-26', { board: board(g => { g.gameState = 'LIVE'; }) });
  eq('S2 SYNTHETIC the NHL\'s record says the game is on: nothing attached to it', [s2.cards['401892997'], s2.rekeyed.length], [live26, 5]);
  const open = structuredClone(FIX.days['2026-12-26'].rows).map(g => g.espn_event_id === '401892997' ? { ...g, finalized_at: null } : g);
  const s3 = await get('S3', '2026-12-26', { rows: open });
  eq('S3 SYNTHETIC the card is not finalized: nothing attached to it', [s3.served.filter(b => b.game_id === '401892997' && b.brief_type === 'game_recap').length, s3.rekeyed.length], [0, 5]);

  // S4: GameDO's completion write files under the bare number. SYNTHETIC: the slate's row renamed to it, then both.
  const bare = { ...FIX.days['2026-12-26'].briefs.find(b => b.id === slateRecap('2026020604')), id: 'game_recap_nhl_2026020604', game_id: '2026020604' };
  const s4 = await get('S4', '2026-12-26', { briefs: stored('2026-12-26').filter(b => b.id !== slateRecap('2026020604')).concat(bare) });
  eq('S4 SYNTHETIC only the bare-number row: the card shows it', [s4.cards['401892997'], s4.served.find(b => b.id === bare.id)?.game_id], [bare.id, '401892997']);
  const s4b = await get('S4', '2026-12-26', { briefs: [bare, ...stored('2026-12-26')] });
  eq('S4 SYNTHETIC both rows: one is taken, the slate\'s, and the other is left alone', [s4b.cards['401892997'], s4b.served.find(b => b.id === bare.id)?.game_id], [slateRecap('2026020604'), '2026020604']);

  // S7: an empty text is not a recap (the page skips it). SYNTHETIC: the slate's row emptied beside the bare one; then an empty row under the card's own number.
  const emptied = stored('2026-12-26').map(b => b.id === slateRecap('2026020604') ? { ...b, brief_text: '  ' } : b);
  const s7 = await get('S7', '2026-12-26', { briefs: emptied.concat(bare) });
  eq('S7 SYNTHETIC the slate\'s row has no text: the bare one is taken', s7.cards['401892997'], bare.id);
  const hollow = { ...bare, id: ownRecap('401892997'), game_id: '401892997', brief_text: '' };
  const s7b = await get('S7', '2026-12-26', { briefs: [hollow, ...stored('2026-12-26')] });
  eq('S7 SYNTHETIC an empty row under the card\'s own number is not its recap: the card still gets one', s7b.cards['401892997'], slateRecap('2026020604'));

  // S5: a playoff card is a card too. SYNTHETIC: the row served from postseason_games.
  const s5 = await get('S5', '2026-12-26', { rows: FIX.days['2026-12-26'].rows.filter(g => g.espn_event_id !== '401892997'), post: [structuredClone(mtl)] });
  eq('S5 SYNTHETIC the card among the postseason rows gets its recap', s5.cards['401892997'], slateRecap('2026020604'));

  // S6: GameDO's row alone (no ESPN twin) holds the NHL number as its id. SYNTHETIC: the card re-written as that row.
  const gamedo = { ...mtl, id: 'nhl_2026-12-26_e2026020604', home: 'Montréal Canadiens', away: 'Toronto Maple Leafs', espn_event_id: '2026020604' };
  const s6 = await get('S6', '2026-12-26', { rows: FIX.days['2026-12-26'].rows.map(g => g.espn_event_id === '401892997' ? gamedo : g) });
  eq('S6 SYNTHETIC only GameDO\'s row for the game: it shows the recap filed under its number with `nhl:`', s6.cards['2026020604'], slateRecap('2026020604'));

  // F1, F2: a failed read never costs the day its answer, and is named.
  const asStored = d => stored(d).map(b => b.id);
  for (const mode of ['500', 'throw']) {
    const f = await get('F1', '2026-12-26', { boardMode: mode });
    eq(`F1 SIMULATED the score board fails (${mode}): the briefs are as stored and _errors names it`, [f.served.map(b => b.id), f.rekeyed.length, f.errors], [asStored('2026-12-26'), 0, ['nhl_recaps']]);
  }
  const f3 = await get('F3', '2026-12-26', { board: { gameWeek: [] } });
  eq('F3 SIMULATED the board answers without a games list: the briefs are as stored and _errors names it', [f3.served.map(b => b.id), f3.errors], [asStored('2026-12-26'), ['nhl_recaps']]);
  const f1b = await get('F1', '2026-09-26', { boardMode: '500' });
  eq('F1 SIMULATED with the board down, a recap under the card\'s own number is still served', [f1b.cards['401881724'], f1b.errors], [ownRecap('401881724'), ['nhl_recaps']]);
  const f2 = await get('F2', '2026-12-26', { nextMode: 'down' });
  eq('F2 SIMULATED the next day\'s read fails: the same-day recaps are still served and _errors names it', [only(f2.cards, NUMBER['2026-12-26']), f2.errors], [wantSlate('2026-12-26'), ['nhl_recaps']]);

  // A1: nothing else moves.
  eq('A1 no error on a good read', [d26.errors, d13.errors, d19.errors, d26s.errors], [[], [], [], []]);
  for (const [d, r] of [['2026-12-26', d26], ['2026-10-13', d13], ['2026-09-26', d26s]]) {
    const before = stored(d);
    const same = r.served.slice(0, before.length).map((b, i) => { const { game_id, stored_game_id, ...rest } = b; const { game_id: was, ...old } = before[i]; return JSON.stringify(rest) === JSON.stringify(old) && (stored_game_id === undefined ? game_id === was : stored_game_id === was); });
    const appended = r.served.slice(before.length);
    eq(`A1 ${d}: every stored brief is served in place, changed only in game_id (with stored_game_id); only game_recap rows are appended`, [same.every(Boolean), appended.every(b => b.brief_type === 'game_recap' && b.date !== d)], [true, true]);
    eq(`A1 ${d}: the game rows are served as stored`, r.games, FIX.days[d].rows);
  }

  // C1: cost. One next-day read and one board read when a card needs them, cached; neither when none does.
  eq('C1 one read of the next day and one of that date\'s score board', [d26.reads.next, d26.reads.board], [['2026-12-27'], ['https://api-web.nhle.com/v1/score/2026-12-26']]);
  eq('C1 the board read is cached and timed (Rule 78)', [d26.reads.init?.cf?.cacheEverything, d26.reads.init?.cf?.cacheTtl, d26.reads.init?.signal instanceof AbortSignal], [true, 300, true]);
  const filled = FIX.days['2026-12-26'].rows.filter(g => !(g.espn_event_id in NUMBER['2026-12-26']));
  const c1 = await get('C1', '2026-12-26', { rows: structuredClone(filled) });
  eq('C1 SYNTHETIC every card has its recap: no next-day read, no board read', [c1.reads.next, c1.reads.board, c1.rekeyed.length], [[], [], 0]);
  const c2 = await get('C1', '2026-12-26', { rows: [] });
  eq('C1 SYNTHETIC no hockey game: no next-day read, no board read', [c2.reads.next, c2.reads.board], [[], []]);

  const missing = CASES.filter(c => !seenCases.has(c));
  if (missing.length) { failed++; console.log(`  FAIL COVERAGE case ids never run: ${missing.join(' ')}`); }
  console.log(`coverage: ${assertions} assertions in ${seenCases.size} cases; ${Object.values(NUMBER).reduce((a, m) => a + Object.keys(m).length, 0)} real cards with a recap under the NHL number on ${Object.keys(NUMBER).length} dates, 1 filed late under ESPN's; SYNTHETIC S1-S7 and part of C1, SIMULATED F1 F2 F3; the deployed Worker is not read here`);
  console.log(failed ? `SELF-TEST FAILED: ${failed}` : 'self-test passed');
  return failed;
}

// [name, file, from, to, the cases that must be red]. Every anchor must occur exactly once in a COPY of src/, or the mutation is not run and the gate fails (Rule 90's corollary).
const M = 'src/nhl-final-recap.js';
const MUTATIONS = [
  ['the route drops what the join found', 'src/index.js', 'payload.briefs = recaps.briefs;', '', ['E1', 'E2', 'E3']],
  ['the next day is not read', M, 'filter(b => b.date === date), ...late]', 'filter(b => b.date === date)]', ['E3', 'E5']],
  ['the start minute is asked for again', M, 'start: null,', 'start: g.startTimeUTC,', ['E3']],
  ['the score is not compared', M, ' || Number(card.home_score) !== g.homeTeam?.score || Number(card.away_score) !== g.awayTeam?.score', '', ['S1']],
  ['a game still on counts', M, " || (g.gameState !== 'FINAL' && g.gameState !== 'OFF')", '', ['S2']],
  ['a card not finalized is filled', M, 'isNhl(r) && r.finalized_at != null && ', 'isNhl(r) && ', ['S3']],
  ['any NHL-numbered recap is taken', M, 'take(card, numbered.find(b => b.game_id === `nhl:${number}`) ?? numbered.find(b => b.game_id === number));', 'take(card, numbered[0]);', ['E2', 'E3', 'E4']],
  ['a card that has its recap is looked up again', M, ".filter(card => !briefs.some(b => b.brief_type === 'game_recap' && hasText(b) && joins(card, b)))", '', ['C1']],
  ['an empty recap counts', M, "const hasText = b => typeof b?.brief_text === 'string' && b.brief_text.trim() !== '';", 'const hasText = () => true;', ['S7']],
  ['the served row is not re-numbered', M, 'game_id: String(card.espn_event_id ?? card.id), ', '', ['E1', 'E3']],
  ['the filed number is not kept', M, ', stored_game_id: b.game_id };', ' };', ['E1']],
  ['the board of the next day is read', M, 'await readScoreBoard(date), date, rows', 'await readScoreBoard(dayAfter(date)), date, rows', ['E1']],
  ['the bare number is not taken', M, ' ?? numbered.find(b => b.game_id === number));', ');', ['S4']],
  ['the bare number is taken first', M, 'numbered.find(b => b.game_id === `nhl:${number}`) ?? numbered.find(b => b.game_id === number)', 'numbered.find(b => b.game_id === number) ?? numbered.find(b => b.game_id === `nhl:${number}`)', ['S4']],
  ['the card\'s own number is not looked for', M, 'for (const card of open) take(card, pool.find(b => joins(card, b)));', '', ['E5']],
  ['postseason cards are left out', 'src/index.js', 'rows: [...payload.games.regular, ...payload.games.postseason],', 'rows: payload.games.regular,', ['S5']],
  ['GameDO\'s row alone is not a card', M, "twins.espn.status === 'none' ? twins.nhle.row : null", 'null', ['S6']],
  ['a failed score board breaks the day', M, 'catch (e) { errors.push(`NHL score board', 'catch (e) { throw e; errors.push(`NHL score board', ['F1']],
  ['a failed next-day read breaks the day', M, 'catch (e) { errors.push(`next day', 'catch (e) { throw e; errors.push(`next day', ['F2']],
  ['a board with no games list passes in silence', M, "if (!Array.isArray(board?.games)) throw new Error('the score board holds no games list');\n  for (const g of board.games) {", 'for (const g of board?.games || []) {', ['F3']],
  ['a failed read is not named', 'src/index.js', 'if (recaps.error) payload._errors', 'if (false) payload._errors', ['F1', 'F2']],
  ['the board read is not cached', 'src/index.js', 'cacheTtl: NHL_CACHE_TTL_SCHEDULE, cacheEverything: true, cacheKey: url } });\n    if (!r.ok) throw new Error(`HTTP', 'cacheTtl: 0, cacheEverything: false, cacheKey: url } });\n    if (!r.ok) throw new Error(`HTTP', ['C1']],
  ['the next day is read for every day', M, 'if (open.length === 0) return { briefs, attached: 0, error: null };', '', ['C1']],
];

function mutate() {
  const base = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { encoding: 'utf8' });
  if (base.status !== 0) { console.log('BASELINE RED: mutations not run.\n' + base.stdout + base.stderr); return 1; }
  let bad = 0;
  for (const [name, file, from, to, must] of MUTATIONS) {
    const dir = mkdtempSync(path.join(tmpdir(), 'nhl-recap-'));
    try {
      cpSync(path.join(ROOT, 'src'), path.join(dir, 'src'), { recursive: true });
      writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
      try { symlinkSync(path.join(ROOT, 'node_modules'), path.join(dir, 'node_modules')); } catch { /* no node_modules: the loader stub covers the one package */ }
      const target = path.join(dir, file);
      const text = readFileSync(target, 'utf8');
      const count = text.split(from).length - 1;
      if (count !== 1) { console.log(`  ANCHOR     ${name} (found ${count} times): not run`); bad++; continue; }
      const out = text.replace(from, () => to);
      if (out === text) { console.log(`  ANCHOR     ${name} (applied nothing): not run`); bad++; continue; }
      writeFileSync(target, out, 'utf8');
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
