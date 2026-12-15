#!/usr/bin/env node
// check-gio-v1: the field.gio.v1 assembler and the GET /v2/gio request guard.
//   node scripts/check-gio-v1.mjs            the assembler fixture, then the request table (27 combinations)
//   node scripts/check-gio-v1.mjs --mutate   Rule 90: six weakened guards, each must turn exactly the declared rows red
// The request table was added 2026-12-15 (owner: "Fix"). Until then the only 400 case was ?sport=nba, which a guard that
// had lost its date, its event or its sport test still answered 400. GIO_MODULE points the check at another copy of
// src/gio-v1.js; --mutate uses it to run the table against a weakened copy.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = fileURLToPath(import.meta.url);
const GIO = fileURLToPath(new URL('../src/gio-v1.js', import.meta.url));
const IDENT = fileURLToPath(new URL('../src/gio-identity.js', import.meta.url));
const NHL_NATIVE = fileURLToPath(new URL('../src/gio-nhl.js', import.meta.url));

// [name, [[from, to], ...], the rows that must go red (a prefix of each failing row, the row id)]. The red sets are declared here,
// before any run, from the row ids T<n> below (n = 9*sport + 3*date + event + 1, each state 0 absent, 1 empty, 2 present).
// Every anchor must occur exactly once and every mutant must parse, or it is not run and the gate fails (Rule 90's corollary).
const GUARD = 'if (!sportParam || !date || !event) {';
const MUTATIONS = [
  ['M1 the date test is gone from the guard', [[GUARD, 'if (!sportParam || !event) {']], ['T21', 'T24']],
  ['M2 the event test is gone from the guard', [[GUARD, 'if (!sportParam || !date) {']], ['T25', 'T26']],
  ['M3 the sport test is gone from the guard', [[GUARD, 'if (!date || !event) {']], ['T09', 'T18']],
  ['M4 the sport is no longer lower-cased', [['const sport = sportParam.toLowerCase();', 'const sport = sportParam;']], ['T27']],
  ['M5 the date is read from the event param', [["const date = url.searchParams.get('date');", "const date = url.searchParams.get('event');"]], ['T21', 'T24', 'T27', 'R1', 'R1b', 'R2', 'R3', 'R4', 'R5', 'R6', 'R9', 'R10']],
  ['M6 an empty param passes the guard (only an absent one fails it)', [[GUARD, 'if (sportParam === null || date === null || event === null) {']],
    ['T14', 'T15', 'T17', 'T18', 'T23', 'T24', 'T26']],
  // The brief and its type (2026-12-15). The red sets are declared here, from the B rows above, before any run.
  ['M7 the brief type is not served', [['      brief,\n      briefType,\n', '      brief,\n      briefType: null,\n']], ['B1', 'B5', 'R3']],
  ['M8 a type is kept when the brief has no text', [['const briefType = brief ? (briefRow.brief_type || null) : null;', 'const briefType = briefRow?.brief_type || null;']], ['B4']],
  ['M9 the game row note is a brief again', [['const brief = briefRow?.brief_text || null;', 'const brief = briefRow?.brief_text || contextRow?.note || null;']], ['B3']],
  ['M10 a tie between briefs serves the LAST one, not the first', [["String(r?.created_at ?? '') > String(best.created_at ?? '')", "String(r?.created_at ?? '') >= String(best.created_at ?? '')"]], ['B5']],
  ['M11 findBriefs is asked for the slate id, not the ESPN event id', [['(await findBriefs(env, id))', '(await findBriefs(env, String(slateGame.id)))']], ['B5', 'R3', 'R6']],
  ['M12 a findBriefs failure still reads context ok', [['briefRow = newestBrief(found);\n    } catch {\n      contextOk = false;', 'briefRow = newestBrief(found);\n    } catch {\n      contextOk = true;']], ['B7']],
  // The summary gate (2026-12-15). Red sets declared here, from the G rows below, before any run.
  ['M13 the summary is asked for only where espnSport is set (the gate as it was)', [['if (!cfg?.espnLeague || cfg.espnSource) return null;', 'if (!cfg?.espnLeague || !cfg.espnSport || cfg.espnSource) return null;']], ['G1', 'G4']],
  ['M14 the soccer default is gone', [["return `${cfg.espnSport || 'soccer'}/${cfg.espnLeague}`;", 'return `${cfg.espnSport}/${cfg.espnLeague}`;']], ['G1', 'G4']],
  ['M15 tennis and golf (espnSource) are no longer left out', [['if (!cfg?.espnLeague || cfg.espnSource) return null;', 'if (!cfg?.espnLeague) return null;']], ['G1']],
  ['M16 the ESPN host is hardcoded again', [['${espnBase}/sports/${summaryPath}/summary', 'https://site.api.espn.com/apis/site/v2/sports/${summaryPath}/summary']], ['G4', 'R1', 'R13a']],
  ['M17 a league with no espnLeague gets a path', [['if (!cfg?.espnLeague || cfg.espnSource) return null;', 'if (!cfg || cfg.espnSource) return null;']], ['G1', 'G5', 'R1', 'R1b', 'R5', 'R9', 'R10']],
  // The injuries list (2026-12-15). Declared from the G rows below, before any run.
  ['M18 an absent injuries list is counted as 0 and 0 again', [['  if (!Array.isArray(summaryResp?.injuries)) return null;\n  const groups = summaryResp.injuries;', '  const groups = Array.isArray(summaryResp?.injuries) ? summaryResp.injuries : [];']], ['G7', 'G8', 'R4', 'R11', 'R12', 'A4', 'A5']],
  ['M19 an empty injuries list is read as not stated', [['  if (!Array.isArray(summaryResp?.injuries)) return null;', '  if (!summaryResp?.injuries?.length) return null;']], ['G9']],
  // The surface flag (2026-12-15). Declared from the G rows below, before any run.
  ['M20 a venue with no grass key reads outdoor again', [["typeof venueInfo?.grass === 'boolean' ? venueInfo.grass === false : null", 'venueInfo ? venueInfo.grass === false : null']], ['G10']],
  ['M21 the surface flag is read the wrong way round', [["venueInfo.grass === false : null", 'venueInfo.grass === true : null']], ['G11', 'G12', 'R1b']],
  // The draw price (2026-12-15). Declared from the G rows below, before any run.
  ['M22 the draw price is not read', [['const drawRaw = mlToProb(pickcenter.drawOdds?.moneyLine);', 'const drawRaw = null;']], ['G13']],
  ['M23 a drawMoneyLine key ESPN does not send is read as a fallback', [['mlToProb(pickcenter.drawOdds?.moneyLine);', 'mlToProb(pickcenter.drawOdds?.moneyLine ?? pickcenter.drawMoneyLine);']], ['G15']],
  ['M24 the draw price is read only for a short list of sports again', [['export function computeImpliedWinProb(pickcenter) {', 'export function computeImpliedWinProb(pickcenter, sport) {'], ['impliedWinProb: computeImpliedWinProb(pc),', 'impliedWinProb: computeImpliedWinProb(pc, g.sport),'],
    ['const drawRaw = mlToProb(pickcenter.drawOdds?.moneyLine);', "const drawRaw = ['epl', 'laliga'].includes(sport) ? mlToProb(pickcenter.drawOdds?.moneyLine) : null;"]], ['G13']],
  // Phase 2 (2026-12-15, the source-resilience handoff): the NHL identity lookup (src/gio-identity.js), the NHL-native adapter (src/gio-nhl.js) and the route and assembler that join
  // them (src/gio-v1.js). The 4th element names the module a mutation breaks. The red sets are declared here, from the rows above, before any run.
  ['M25 the start time of a twin is not compared', [['rowMinute !== null && slateMinute !== null && rowMinute !== slateMinute', 'false']], ['I5'], 'gio-identity'],
  ['M26 a slate game with no start time is read as disagreeing with its twin', [['rowMinute !== null && slateMinute !== null && rowMinute !== slateMinute', 'rowMinute !== null && rowMinute !== slateMinute']], ['I5'], 'gio-identity'],
  ['M27 two rows fitting the same pair of nicknames resolve to the first', [["  else if (byName.length > 1) espn = { status: 'ambiguous', eventId: null, row: null };\n", '']], ['I3', 'R6'], 'gio-identity'],
  ['M28 only the home team is matched', [['home.endsWith(fold(r.home)) && away.endsWith(fold(r.away))', 'home.endsWith(fold(r.home))']], ['I7'], 'gio-identity'],
  ['M29 only the away team is matched', [['home.endsWith(fold(r.home)) && away.endsWith(fold(r.away))', 'away.endsWith(fold(r.away))']], ['I7b'], 'gio-identity'],
  ['M30 the GameDO row is also a nickname candidate', [["String(r.espn_event_id ?? '') !== nhleId && ", '']], ['I1', 'I2'], 'gio-identity'],
  ['M31 the date of the row is not compared', [[' && r.date === date', '']], ['I9'], 'gio-identity'],
  ['M32 the sport of the row is not compared', [["/^nhl$/i.test(String(r?.sport ?? '')) && ", '']], ['I8'], 'gio-identity'],
  ['M33 a twin whose espn_event_id is not a number is used', [['!/^\\d+$/.test(eventId)', 'false']], ['I10'], 'gio-identity'],
  ['M34 names are not folded (accents kept)', [[".normalize('NFD').replace(/\\p{M}/gu, '')", '']], ['I11'], 'gio-identity'],
  ['M35 the Canadian broadcasts are served too', [['b?.countryCode === NHL_NATIVE_TERRITORY && ', '']], ['N2', 'R1b', 'R11'], 'gio-nhl'],
  ['M36 a goalie star is read as a skater', [["if (s?.position === 'G') {", 'if (false) {']], ['N3', 'N7a', 'A5'], 'gio-nhl'],
  ['M37 a skater star with no goals or assists key reads 0 G, 0 A', [['const goals = finite(s?.goals);', 'const goals = finite(s?.goals) ?? 0;'], ['const assists = finite(s?.assists);', 'const assists = finite(s?.assists) ?? 0;']], ['N7a'], 'gio-nhl'],
  ['M38 a period with no score reads 0', [['const away = by.map(p => finite(p?.away));', 'const away = by.map(p => finite(p?.away) ?? 0);'], ['const home = by.map(p => finite(p?.home));', 'const home = by.map(p => finite(p?.home) ?? 0);']], ['N7b'], 'gio-nhl'],
  ['M39 a series with no game played reads tied 0-0', [['away + home === 0 || ', '']], ['N7c'], 'gio-nhl'],
  ['M40 a JSON array is accepted as a document', [[' && !Array.isArray(body)', '']], ['N8c'], 'gio-nhl'],
  ['M41 a live game is cached 300 s upstream', [['const ttl = live ? 30 : 300;', 'const ttl = 300;']], ['N9'], 'gio-nhl'],
  ['M42 the relay\'s NHL headers are not sent', [['fetchFn(url, { headers, signal, cf:', 'fetchFn(url, { signal, cf:']], ['N9'], 'gio-nhl'],
  ['M43 a fetch failure is thrown, not read as unavailable', [['  } catch {\n    return null;\n  }', '  } catch (e) {\n    throw e;\n  }']], ['N8b', 'N8c'], 'gio-nhl'],
  ['M44 the NHL identity lookup is removed', [['if (!espnEventId && nhleId && env.ARCHIVE_DB) {', 'if (false) {']], ['R1', 'R1b', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7', 'R9', 'R10', 'R11']],
  ['M45 the NHL documents are asked for only when an ESPN id is known (ESPN required again)', [['const nativePromise = nhl?.base && nhleId', 'const nativePromise = nhl?.base && nhleId && espnEventId']], ['R6', 'R7', 'R8', 'R11', 'R12']],
  ['M46 an NHL game\'s briefs are asked under the ESPN id only', [['[...new Set([espnEventId, nhleId].filter(Boolean))]', '[espnEventId].filter(Boolean)']], ['R3', 'R6']],
  ['M47 not_applicable is collapsed into unavailable', [["g.state === 'pre' ? 'not_applicable'", "g.state === 'pre' ? 'unavailable'"]], ['R10', 'R11', 'A4']],
  ['M48 a missing value in the preferred source overwrites a present one in the next', [['for (const [source, value] of candidates) if (present(value)) return { value, source };', 'for (const [source, value] of candidates) return { value, source };']], ['R1b', 'R4', 'R7', 'R11', 'R12', 'A2', 'A4', 'A5', 'A1']],
  ['M49 the NHL-derived series wording is preferred over ESPN\'s', [["    ['espn_summary', Array.isArray(summaryResp?.seasonseries) ? summaryResp.seasonseries[0]?.summary : null],\n    ['nhl_native', nat?.seasonSeriesSummary],", "    ['nhl_native', nat?.seasonSeriesSummary],\n    ['espn_summary', Array.isArray(summaryResp?.seasonseries) ? summaryResp.seasonseries[0]?.summary : null],"]], ['R1b', 'A2']],
  ['M50 the bare NHL game id no longer finds the game', [[' || (g.nhleGameId != null && String(g.nhleGameId) === event)', '']], ['R2']],
  ['M51 an identity lookup failure still reads context ok', [["      espnVia = 'lookup_failed';\n      contextOk = false;", "      espnVia = 'lookup_failed';\n      contextOk = true;"]], ['R7']],
  ['M52 ESPN is asked for an NHL game whose ESPN id is not known', [['const summaryAttempted = Boolean(summaryPath && espnBase && espnEventId);', 'const summaryAttempted = Boolean(summaryPath && espnBase && (espnEventId || nhleId));']], ['R6', 'R7', 'R11']],
  ['M53 sources.nhl is served for every game', [["...(nat ? { nhl: nat.landingOk || nat.rightRailOk ? 'ok' : 'unavailable' } : {}),", "nhl: nat ? (nat.landingOk || nat.rightRailOk ? 'ok' : 'unavailable') : 'not_attempted',"]], ['R9', 'R13a']],
  ['M54 a game in play is cached 300 s', [["const ttl = slateGame.state === 'live' ? 30 : 300;", 'const ttl = 300;']], ['R1d']],
];

// A mutation names the module it breaks (the 4th element: 'gio-v1' by default, or 'gio-identity' / 'gio-nhl'). For another module the harness writes the weakened copy beside
// the source, writes a copy of gio-v1.js whose import of that module points at the weakened copy, and tells this check where both are (GIO_MODULE, GIO_IDENTITY_MODULE,
// GIO_NHL_MODULE), so a break in a module is seen through the route and not only through a direct import.
const TARGETS = { 'gio-v1': GIO, 'gio-identity': IDENT, 'gio-nhl': NHL_NATIVE };
function mutate() {
  const base = spawnSync(process.execPath, [HERE], { encoding: 'utf8' });
  if (base.status !== 0) { console.log('BASELINE RED: mutations not run.\n' + base.stdout + base.stderr); return 1; }
  const dir = path.dirname(GIO);
  let bad = 0;
  for (const [name, edits, red, which = 'gio-v1'] of MUTATIONS) {
    let text = readFileSync(TARGETS[which], 'utf8'), why = null;
    for (const [from, to] of edits) {
      const at = text.indexOf(from);
      if (at < 0 || text.indexOf(from, at + 1) >= 0) { why = at < 0 ? 'anchor missing' : 'anchor not unique'; break; }
      if (from === to) { why = 'the mutation changes nothing'; break; }
      text = text.slice(0, at) + to + text.slice(at + from.length);
    }
    if (why) { console.log(`  ANCHOR     ${name} (${why}): not run`); bad++; continue; }
    const mutantTarget = path.join(dir, `.mutant-${process.pid}-${which}.js`);
    const mutantGio = which === 'gio-v1' ? mutantTarget : path.join(dir, `.mutant-${process.pid}-gio-v1.js`);
    const env = { ...process.env, GIO_MODULE: mutantGio };
    writeFileSync(mutantTarget, text);
    try {
      if (which !== 'gio-v1') {
        const imp = `'./${which}.js'`;
        const gioText = readFileSync(GIO, 'utf8');
        if (gioText.split(imp).length !== 2) { console.log(`  ANCHOR     ${name} (the import ${imp} is not in gio-v1.js exactly once): not run`); bad++; continue; }
        writeFileSync(mutantGio, gioText.replace(imp, `'./.mutant-${process.pid}-${which}.js'`));
        env[which === 'gio-identity' ? 'GIO_IDENTITY_MODULE' : 'GIO_NHL_MODULE'] = mutantTarget;
      }
      const syntax = spawnSync(process.execPath, ['--check', mutantTarget], { encoding: 'utf8' });
      if (syntax.status !== 0) { console.log(`  NOT PARSED ${name}: not run\n${String(syntax.stderr).slice(0, 300)}`); bad++; continue; }
      const r = spawnSync(process.execPath, [HERE], { encoding: 'utf8', env });
      const fails = (r.stdout.match(/^  FAIL (.*)$/gm) || []).map(l => l.slice(7));
      const hit = (f, p) => f.startsWith(p + ' ');
      const missing = red.filter(p => !fails.some(f => hit(f, p)));
      const extra = fails.filter(f => !red.some(p => hit(f, p)));
      if (r.status !== 0 && /SELF-TEST FAILED/.test(r.stdout) && fails.length && missing.length === 0 && extra.length === 0) {
        console.log(`  CAUGHT     ${name}\n               by: ${[...new Set(fails.map(f => f.split(' ')[0]))].join(' ')}`);
      } else if (r.status !== 0 && fails.length) {
        console.log(`  WRONG RED SET ${name}\n               declared: ${red.join(' ')}\n               missing:  ${missing.join(' ')}\n               extra:    ${[...new Set(extra.map(f => f.split(' ')[0]))].join(' ')}`); bad++;
      } else if (r.status === 0) {
        console.log(`  NOT CAUGHT ${name}`); bad++;
      } else {
        console.log(`  HARNESS ERROR ${name} (exit ${r.status}, no failing row)\n${String(r.stderr).slice(0, 400)}`); bad++;
      }
    } finally {
      for (const f of new Set([mutantTarget, mutantGio])) { try { unlinkSync(f); } catch { /* the gio-v1 copy exists only for another module's mutation */ } }
    }
  }
  console.log(`\nmutations: ${MUTATIONS.length - bad} of ${MUTATIONS.length} caught (baseline green first; each anchor unique, applied and parsed)`);
  return bad ? 1 : 0;
}
if (process.argv.includes('--mutate')) process.exit(mutate());

const { assembleGioV1, handleV2GioRoute, espnSummaryPath } = await import(pathToFileURL(process.env.GIO_MODULE || GIO).href);
const { resolveNhlTwins } = await import(pathToFileURL(process.env.GIO_IDENTITY_MODULE || IDENT).href);
const { extractNhlNative, fetchNhlNative } = await import(pathToFileURL(process.env.GIO_NHL_MODULE || NHL_NATIVE).href);

const gio = assembleGioV1({
  slateGame: {
    id: 'espn:401910098',
    espnEventId: '401910098',
    sport: 'nba',
    league: 'NBA',
    state: 'final',
    start: '2026-12-13T20:00Z',
    away: { name: 'Boston Celtics', abbr: 'BOS', score: 115 },
    home: { name: 'Brooklyn Nets', abbr: 'BKN', score: 105 },
    linescores: { away: [23, 24, 44, 24], home: [29, 26, 22, 28] },
    venue: 'Barclays Center',
    streams: [{ label: 'DAZN (YES)', market: 'Home', type: 'Streaming' }],
  },
  contextRow: { id: 'NBA_2026-12-13_e401910098', away_team_id: '2', home_team_id: '17' },
  briefRow: { brief_type: 'game_brief', brief_text: 'Boston pulled away in the third quarter.' },
  summaryResp: {
    gameInfo: { venue: { fullName: 'Barclays Center', address: { city: 'Brooklyn', state: 'NY' }, grass: false } },
    pickcenter: [{ provider: { name: 'DraftKings' }, details: 'BOS -7.5', overUnder: 213.5, awayTeamOdds: { moneyLine: -316 }, homeTeamOdds: { moneyLine: 255 } }],
    leaders: [{ team: { abbreviation: 'BOS' }, leaders: [{ name: 'points', leaders: [{ athlete: { displayName: 'Jayson Tatum' }, displayValue: '32' }] }] }],
    injuries: [{ team: { id: '2' }, injuries: [{ id: '1' }] }],
  },
  assembledAt: '2026-12-14T18:36:00Z',
});

assert.equal(gio.schema, 'field.gio.v1');
assert.equal(gio.archiveId, 'NBA_2026-12-13_e401910098');
assert.equal(gio.context.brief, 'Boston pulled away in the third quarter.');
assert.equal(gio.provenance.sources.context, 'ok');
assert.equal(gio.provenance.sources.summary, 'ok');

const badRes = await handleV2GioRoute({
  url: new URL('https://example.com/v2/gio?sport=nba'),
  env: {},
  ctx: {},
  request: null,
  v2Leagues: {},
  handleV2Games: async () => new Response('{}', { status: 200 }),
  corsHeaders: {},
});
assert.equal(badRes.status, 400);

// The request table. sport, date and event are each absent (not in the query), empty (?x=) or present: 27 combinations. Twenty-six
// must answer 400 with the missing-params body and ask the slate for nothing; the one with all three present goes on to the slate,
// so it is run against three upstream answers (a game, no game, the slate down). The sport is sent upper-case to test the lower-casing.
const PRESENT = { sport: 'NBA', date: '2026-12-13', event: '401910098' };
const GAME = {
  id: 'espn:401910098', espnEventId: '401910098', sport: 'nba', league: 'NBA', state: 'final', start: '2026-12-13T20:00Z',
  away: { name: 'Boston Celtics', abbr: 'BOS', score: 115 }, home: { name: 'Brooklyn Nets', abbr: 'BKN', score: 105 },
  linescores: { away: [23, 24, 44, 24], home: [29, 26, 22, 28] }, venue: 'Barclays Center', streams: [],
};
const SLATE = {
  game: () => new Response(JSON.stringify({ games: [GAME] }), { status: 200 }),
  nogame: () => new Response(JSON.stringify({ games: [] }), { status: 200 }),
  down: () => new Response('{}', { status: 503 }),
};
async function ask(sport, date, event, slate) {
  const url = new URL('https://relay.example/v2/gio');
  for (const [k, v] of [['sport', sport], ['date', date], ['event', event]]) if (v !== null) url.searchParams.set(k, v);
  const asked = [];
  try {
    const res = await handleV2GioRoute({
      url, env: {}, ctx: {}, request: null, v2Leagues: {}, corsHeaders: { 'X-T': '1' },
      handleV2Games: async (u) => { asked.push(u.toString()); return SLATE[slate](); },
    });
    return { threw: null, res, body: await res.text(), asked };
  } catch (err) { return { threw: String(err).split('\n')[0], res: null, body: null, asked }; }
}
let failed = 0;
let rows = 0;
function row(name, fn) {
  rows++;
  try { fn(); console.log(`  ok   ${name}`); } catch (err) { failed++; console.log(`  FAIL ${name} :: ${String(err.message).split('\n')[0].slice(0, 140)}`); }
}
// B rows: the brief, and the type beside it (owner, 2026-12-15: "Besides the text"). The handler reads briefs through findBriefs, the function GET /context/game/{id} reads them with.
const BASE = { slateGame: GAME, summaryResp: null, assembledAt: '2026-12-15T00:00:00Z' };
row('B1 a stored brief is served with its brief_type beside the text', () => {
  const g = assembleGioV1({ ...BASE, contextRow: { id: 'X' }, briefRow: { brief_type: 'game_recap', brief_text: 'Recap text.' } });
  assert.equal(g.context.brief, 'Recap text.');
  assert.equal(g.context.briefType, 'game_recap');
});
row('B2 a brief with no brief_type is served with briefType null, not a guessed one', () => {
  const g = assembleGioV1({ ...BASE, contextRow: { id: 'X' }, briefRow: { brief_text: 'Text.' } });
  assert.equal(g.context.brief, 'Text.');
  assert.equal(g.context.briefType, null);
});
row('B3 the game row note is not a brief: with no stored brief, brief and briefType are null', () => {
  const g = assembleGioV1({ ...BASE, contextRow: { id: 'X', note: 'Frisco Football Classic' }, briefRow: null });
  assert.equal(g.context.brief, null);
  assert.equal(g.context.briefType, null);
});
row('B4 a brief with no text has no type either', () => {
  const g = assembleGioV1({ ...BASE, contextRow: { id: 'X' }, briefRow: { brief_type: 'game_brief', brief_text: '' } });
  assert.equal(g.context.brief, null);
  assert.equal(g.context.briefType, null);
});
const ROW = { id: 'NBA_2026-12-13_e401910098', sport: 'NBA', league: 'NBA', date: '2026-12-13', home: 'BKN', away: 'BOS', home_score: 105, away_score: 115, venue: null, note: null, start_time: null, away_team_id: '2', home_team_id: '17' };
const archive = () => ({ prepare: () => ({ bind: () => ({ first: async () => ROW }) }) });
async function askArchive(findBriefs) {
  const asked = [];
  const res = await handleV2GioRoute({
    url: new URL('https://relay.example/v2/gio?sport=nba&date=2026-12-13&event=401910098'), env: { ARCHIVE_DB: archive() }, ctx: {}, request: null, v2Leagues: {}, corsHeaders: {},
    handleV2Games: async () => SLATE.game(),
    findBriefs: async (env, id) => { asked.push(id); return findBriefs(); },
  });
  return { status: res.status, body: JSON.parse(await res.text()), asked };
}
const BRIEFS = { gameBriefs: [{ brief_type: 'game_brief', brief_text: 'Newest.' }, { brief_type: 'night_owl', brief_text: 'Older.' }], slateBrief: null, priorBrief: null };
{
  const r = await askArchive(async () => BRIEFS);
  row('B5 the handler serves the first brief findBriefs returns (newest first), with its type, asking findBriefs for the ESPN event id', () => {
    assert.equal(r.status, 200);
    assert.equal(r.body.context.brief, 'Newest.');
    assert.equal(r.body.context.briefType, 'game_brief');
    assert.deepEqual(r.asked, ['401910098']);
  });
  const none = await askArchive(async () => ({ gameBriefs: [], slateBrief: null, priorBrief: null }));
  row('B6 a game with no stored brief is served with brief and briefType null, its context still ok', () => {
    assert.equal(none.body.context.brief, null);
    assert.equal(none.body.context.briefType, null);
    assert.equal(none.body.provenance.sources.context, 'ok');
  });
  const broke = await askArchive(async () => { throw new Error('d1 down'); });
  row('B7 a findBriefs failure reads context unavailable, with no brief', () => {
    assert.equal(broke.status, 200);
    assert.equal(broke.body.provenance.sources.context, 'unavailable');
    assert.equal(broke.body.context.brief, null);
  });
}
// G rows: the summary leg. G1 reads the 31 REAL V2_LEAGUES entries out of src/index.js (the source, not a copy of it) and runs the gate over them.
const INDEX_SRC = readFileSync(fileURLToPath(new URL('../src/index.js', import.meta.url)), 'utf8');
const V2 = (() => {
  const a = INDEX_SRC.indexOf('const V2_LEAGUES = {');
  const b = INDEX_SRC.indexOf('\n};', a);
  const body = INDEX_SRC.slice(a + 'const V2_LEAGUES = '.length, b + 3).replace(/^\s*\/\/.*$/gm, '').replace(/,\s*\/\/[^\n]*$/gm, ',').replace(/([^:"'])\/\/[^\n]*$/gm, '$1');
  return new Function('return ' + body.trim().replace(/;$/, ''))();
})();
row('G1 the gate over the 31 real V2_LEAGUES entries: 26 have a summary path, nhl, pga, aflw, atp and wta have none, and all 19 soccer-pathed entries read soccer/<espnLeague>', () => {
  assert.equal(Object.keys(V2).length, 31);
  const none = Object.keys(V2).filter(k => espnSummaryPath(V2[k]) === null).sort();
  assert.deepEqual(none, ['aflw', 'atp', 'nhl', 'pga', 'wta']);
  const soccer = Object.keys(V2).filter(k => V2[k].sport === 'soccer' || k === 'wc26');
  assert.equal(soccer.length, 19);
  for (const k of soccer) assert.equal(espnSummaryPath(V2[k]), `soccer/${V2[k].espnLeague}`, k);
  for (const k of Object.keys(V2).filter(k => V2[k].espnSport)) assert.equal(espnSummaryPath(V2[k]), `${V2[k].espnSport}/${V2[k].espnLeague}`, k);
  assert.equal(Object.keys(V2).filter(k => V2[k].espnSport).length, 7);
});
row('G2 the rule is the one handleV2Games uses: its default is still `cfg.espnSport || \'soccer\'` beside cfg.espnLeague', () => {
  assert.equal(INDEX_SRC.split("const _espnSportPath = cfg.espnSport || 'soccer';").length - 1, 1);
});
row('G3 the /v2/gio route is wired with ESPN_API_BASE, the one constant that moves when ESPN\'s host flips', () => {
  assert.equal(INDEX_SRC.split('espnBase: ESPN_API_BASE').length - 1, 1);
  assert.equal(INDEX_SRC.split("const ESPN_API_BASE        = 'https://site.api.espn.com/apis/site/v2';").length - 1, 1);
});
const BASE_URL = 'https://espn.test/apis/site/v2';
const SOCCER_GAME = { id: 'espn:401879205', espnEventId: '401879205', sport: 'epl', league: 'EPL', state: 'final', start: '2026-12-13T15:00Z', away: { name: 'Away FC', abbr: 'AWY', score: 1 }, home: { name: 'Home FC', abbr: 'HOM', score: 0 }, venue: null, streams: [] };
const SOCCER_SUMMARY = {
  gameInfo: { venue: { fullName: 'The Ground', address: { city: 'Hull' } } },
  pickcenter: [{ provider: { name: 'DraftKings' }, overUnder: 2.5, awayTeamOdds: { moneyLine: -130, teamId: '1' }, homeTeamOdds: { moneyLine: 380, teamId: '2' }, drawOdds: { moneyLine: 265 } }],
  leaders: [{ team: { abbreviation: 'AWY' }, leaders: [{ name: 'goals', leaders: [{ athlete: { displayName: 'A Player' }, displayValue: '1' }] }] }],
};
async function askSummary(leagues, game, answer) {
  const urls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (u) => { urls.push(String(u)); return answer(); };
  try {
    const res = await handleV2GioRoute({
      url: new URL(`https://relay.example/v2/gio?sport=${game.sport}&date=2026-12-13&event=${game.espnEventId}`), env: {}, ctx: {}, request: null, v2Leagues: leagues, espnBase: BASE_URL, corsHeaders: {},
      handleV2Games: async () => new Response(JSON.stringify({ games: [game] }), { status: 200 }),
    });
    return { status: res.status, body: JSON.parse(await res.text()), urls };
  } finally { globalThis.fetch = realFetch; }
}
{
  const r = await askSummary({ epl: { sport: 'soccer', espnLeague: 'eng.1' } }, SOCCER_GAME, () => new Response(JSON.stringify(SOCCER_SUMMARY), { status: 200 }));
  row('G4 a soccer game (an entry with espnLeague and no espnSport) asks ESPN for soccer/<league> on the given base, and its venue, market and leaders are served', () => {
    assert.deepEqual(r.urls, [`${BASE_URL}/sports/soccer/eng.1/summary?event=401879205`]);
    assert.equal(r.body.provenance.sources.summary, 'ok');
    assert.equal(r.body.venue.name, 'The Ground');
    assert.equal(r.body.market.provider, 'DraftKings');
    assert.equal(r.body.leaders.length, 1);
  });
  const none = await askSummary({ nhl: { sport: 'nhl', nhleSource: true } }, { ...SOCCER_GAME, sport: 'nhl', league: 'NHL' }, () => new Response('{}', { status: 200 }));
  row('G5 a league with no ESPN path (nhl) asks ESPN for nothing and reads summary unavailable', () => {
    assert.deepEqual(none.urls, []);
    assert.equal(none.body.provenance.sources.summary, 'unavailable');
  });
  const refused = await askSummary({ epl: { sport: 'soccer', espnLeague: 'eng.1' } }, SOCCER_GAME, () => new Response('Access Denied', { status: 403 }));
  row('G6 ESPN refusing the summary reads summary unavailable and the game is still served', () => {
    assert.equal(refused.status, 200);
    assert.equal(refused.body.provenance.sources.summary, 'unavailable');
    assert.equal(refused.body.market, null);
    assert.equal(refused.body.competitors.home.name, 'Home FC');
  });
}
{
  const withInj = (injuries) => assembleGioV1({ slateGame: GAME, contextRow: { id: 'X', away_team_id: '2', home_team_id: '17' }, summaryResp: { gameInfo: {}, ...(injuries === undefined ? {} : { injuries }) }, assembledAt: '2026-12-15T00:00:00Z' });
  row('G7 a summary with no injuries list (soccer) serves injuriesCount null, not 0 and 0', () => assert.equal(withInj(undefined).context.injuriesCount, null));
  row('G8 no summary at all (unavailable) serves injuriesCount null', () => assert.equal(assembleGioV1({ ...BASE, contextRow: { id: 'X' } }).context.injuriesCount, null));
  row('G9 a present list is counted by team: an empty list is 0 and 0, and one entry for the away team is 1 and 0', () => {
    assert.deepEqual(withInj([]).context.injuriesCount, { away: 0, home: 0 });
    assert.deepEqual(withInj([{ team: { id: '2' }, injuries: [{ id: 'a' }] }]).context.injuriesCount, { away: 1, home: 0 });
    assert.deepEqual(gio.context.injuriesCount, { away: 1, home: 0 });
  });
}
{
  const venueOf = (venue) => assembleGioV1({ ...BASE, summaryResp: venue === undefined ? null : { gameInfo: { venue } } }).venue.indoor;
  row('G10 a venue with no grass key (soccer) and no summary at all serve indoor null, not false', () => {
    assert.equal(venueOf({ fullName: 'The Ground', address: { city: 'Hull' } }), null);
    assert.equal(venueOf(undefined), null);
  });
  row('G11 grass false serves indoor true (the surface flag as it was read before)', () => assert.equal(venueOf({ fullName: 'Arena', grass: false }), true));
  row('G12 grass true serves indoor false', () => assert.equal(venueOf({ fullName: 'Ground', grass: true }), false));
}
{
  const priced = (sport, pc) => assembleGioV1({ slateGame: { ...GAME, sport }, summaryResp: { pickcenter: [pc] }, assembledAt: '2026-12-15T00:00:00Z' }).market.impliedWinProb;
  // By hand, not from the function: -150 is 150/250 = 0.6, +350 is 100/450 = 0.2222, +330 is 100/430 = 0.2326; their sum is 1.0548, so 0.569, 0.211 and 0.220, which sum to 1.
  row('G13 a three-way market of a competition no sport list ever named (eflone) keeps its draw: away 0.569, home 0.211, draw 0.22', () => {
    assert.deepEqual(priced('eflone', { awayTeamOdds: { moneyLine: -150 }, homeTeamOdds: { moneyLine: 350 }, drawOdds: { moneyLine: 330 } }), { away: 0.569, home: 0.211, draw: 0.22 });
  });
  row('G14 a two-way market (no draw price) is a two-way probability: -316 and +255 give 0.729 and 0.271, draw null', () => {
    assert.deepEqual(priced('nba', { awayTeamOdds: { moneyLine: -316 }, homeTeamOdds: { moneyLine: 255 } }), { away: 0.729, home: 0.271, draw: null });
  });
  row('G15 only drawOdds.moneyLine is a draw price: a drawMoneyLine key (which ESPN did not send in 15 of 15 events) is not read', () => {
    assert.equal(priced('epl', { awayTeamOdds: { moneyLine: -130 }, homeTeamOdds: { moneyLine: 380 }, drawMoneyLine: 265 }).draw, null);
  });
}
// ---- Phase 2 rows (2026-12-15, the source-resilience handoff): the NHL identity lookup, the NHL-native adapter, field-group provenance. ----
// Every fixture is a REAL capture, named and read here: six NHL games from api-web (five finals, one not started; NO game in play was captured, so no row below claims the live
// shape), three ESPN hockey/nhl summaries, and the archive's NHL rows of two dates exactly as D1 returned them. What a row builds from them (a slate game, a database stand-in,
// a fetch stand-in) is labelled where it is built. Rows that force a failure (an upstream refusing, a malformed body, a timeout) are SIMULATED failures, not live ones.
const FX = (n) => JSON.parse(readFileSync(fileURLToPath(new URL(`../outbox/${n}`, import.meta.url)), 'utf8'));
const NATIVE_FX = FX('fixture-nhl-gio-native-20261215T181654Z.json');
const ESPN_FX = FX('fixture-espn-nhl-summary-20261215T181945Z.json');
const ARCH_FX = FX('fixture-archive-nhl-rows-2026-12-14-15.json');
const PAIRS = [
  { nhle: 2026020535, date: '2026-12-14', espn: '401892930' }, { nhle: 2026020534, date: '2026-12-14', espn: '401892929' }, { nhle: 2026020533, date: '2026-12-14', espn: '401892928' },
  { nhle: 2026020532, date: '2026-12-14', espn: '401892927' }, { nhle: 2026020531, date: '2026-12-14', espn: '401892926' }, { nhle: 2026020536, date: '2026-12-15', espn: '401892931' },
];
const nativeGame = (nhle) => NATIVE_FX.games.find(g => g.id === nhle);
// A slate game as adaptNhle builds one (src/index.js): the full team name, the NHL abbreviation, the NHL game id, no ESPN id, no streams, no linescores. The name is the landing's
// placeName + commonName, which is the scoreboard's full name ("Montréal Canadiens").
function slateOf(nhle, extra = {}) {
  const L = nativeGame(nhle).landing.body;
  const team = (t) => ({ name: `${t.placeName.default} ${t.commonName.default}`, abbr: t.abbrev, score: t.score ?? null });
  return { id: `nhl:${L.id}`, nhleGameId: L.id, sport: 'nhl', league: 'NHL', state: L.gameState === 'FUT' ? 'pre' : 'final', start: L.startTimeUTC, home: team(L.homeTeam), away: team(L.awayTeam), venue: L.venue.default, ...extra };
}
const rowsOf = (date) => ARCH_FX.rows.filter(r => r.date === date);
const espnBody = (id) => ESPN_FX.games.find(g => g.id === id)?.summary.body ?? null;
const natOf = (nhle, over = {}) => {
  const g = nativeGame(nhle);
  const L = over.landing === undefined ? g.landing.body : over.landing;
  const R = over.rightRail === undefined ? g.rightRail.body : over.rightRail;
  return extractNhlNative({ landing: L, rightRail: R, awayAbbr: g.landing.body.awayTeam.abbrev, homeAbbr: g.landing.body.homeTeam.abbrev });
};
row('P0 the fixtures are the captures this block says they are: 6 NHL games (5 final, 1 not started), 3 ESPN summaries, 17 archive rows over 2 dates', () => {
  assert.deepEqual(NATIVE_FX.games.map(g => g.id), [2026020535, 2026020534, 2026020533, 2026020532, 2026020531, 2026020536]);
  assert.deepEqual(NATIVE_FX.games.map(g => g.landing.body.gameState), ['OFF', 'OFF', 'OFF', 'OFF', 'OFF', 'FUT']);
  assert.deepEqual(ESPN_FX.games.map(g => g.id), ['401892930', '401892929', '401892931']);
  assert.equal(ARCH_FX.rows.length, 17);
  assert.deepEqual([...new Set(ARCH_FX.rows.map(r => r.date))], ['2026-12-14', '2026-12-15']);
});

// I rows: the identity rule, over the REAL rows.
row('I1 every captured NHL game resolves to exactly one ESPN twin whose event id is the one the archive holds: 6 of 6', () => {
  for (const p of PAIRS) {
    const t = resolveNhlTwins(slateOf(p.nhle), p.date, rowsOf(p.date));
    assert.equal(t.espn.status, 'resolved', String(p.nhle));
    assert.equal(t.espn.eventId, p.espn, String(p.nhle));
    assert.equal(t.contextRow.espn_event_id, p.espn);
  }
});
row('I2 the GameDO row (its espn_event_id is the NHL game id) is found by that id, and is not also read as the nickname twin', () => {
  const t = resolveNhlTwins(slateOf(2026020531), '2026-12-14', rowsOf('2026-12-14'));
  assert.equal(t.nhle.status, 'resolved');
  assert.equal(t.nhle.row.id, 'nhl_2026-12-14_e2026020531');
  assert.equal(t.espn.eventId, '401892926');
  assert.equal(t.contextRow.id, 'NHL_2026-12-14_e401892926', 'the ESPN twin is the context row when both exist');
  const only = resolveNhlTwins(slateOf(2026020531), '2026-12-14', rowsOf('2026-12-14').filter(r => r.id !== 'NHL_2026-12-14_e401892926'));
  assert.equal(only.espn.status, 'none');
  assert.equal(only.contextRow.id, 'nhl_2026-12-14_e2026020531', 'with no ESPN twin the GameDO row is the context row');
});
row('I3 two rows that fit the same pair of nicknames are ambiguous: no ESPN id, not the first', () => {
  const dup = { ...rowsOf('2026-12-14').find(r => r.id === 'NHL_2026-12-14_e401892930'), id: 'NHL_2026-12-14_e999999999', espn_event_id: '999999999' };
  const t = resolveNhlTwins(slateOf(2026020535), '2026-12-14', [...rowsOf('2026-12-14'), dup]);
  assert.equal(t.espn.status, 'ambiguous');
  assert.equal(t.espn.eventId, null);
});
row('I4 a date with no row for the game has no twin', () => {
  assert.equal(resolveNhlTwins(slateOf(2026020535), '2026-12-14', rowsOf('2026-12-15')).espn.status, 'none');
  assert.equal(resolveNhlTwins(slateOf(2026020535), '2026-12-14', []).espn.status, 'none');
});
row('I5 a twin whose start time is a different minute is refused (start_mismatch), not used', () => {
  const rows = rowsOf('2026-12-14').map(r => (r.id === 'NHL_2026-12-14_e401892930' ? { ...r, start_time: '2026-12-15T04:00Z' } : r));
  const t = resolveNhlTwins(slateOf(2026020535), '2026-12-14', rows);
  assert.equal(t.espn.status, 'start_mismatch');
  assert.equal(t.espn.eventId, null);
  assert.equal(resolveNhlTwins(slateOf(2026020535, { start: '2026-12-15T03:00:00Z' }), '2026-12-14', rowsOf('2026-12-14')).espn.status, 'resolved', 'the same minute written with seconds is the same start');
  assert.equal(resolveNhlTwins(slateOf(2026020535, { start: null }), '2026-12-14', rowsOf('2026-12-14')).espn.status, 'resolved', 'a slate with no start cannot disagree');
});
row('I6 a home/away-swapped game has no twin', () => {
  const g = slateOf(2026020535);
  assert.equal(resolveNhlTwins({ ...g, home: g.away, away: g.home }, '2026-12-14', rowsOf('2026-12-14')).espn.status, 'none');
});
row('I7 the same home team against a different visitor has no twin', () => {
  const g = slateOf(2026020535);
  assert.equal(resolveNhlTwins({ ...g, away: { ...g.away, name: 'Toronto Maple Leafs' } }, '2026-12-14', rowsOf('2026-12-14')).espn.status, 'none');
});
row('I7b the same visitor at a different home team has no twin', () => {
  const g = slateOf(2026020535);
  assert.equal(resolveNhlTwins({ ...g, home: { ...g.home, name: 'Toronto Maple Leafs' } }, '2026-12-14', rowsOf('2026-12-14')).espn.status, 'none');
});
row('I8 a row of another sport never twins an NHL game', () => {
  const rows = rowsOf('2026-12-14').map(r => (r.id === 'NHL_2026-12-14_e401892930' ? { ...r, sport: 'MLB' } : r));
  assert.equal(resolveNhlTwins(slateOf(2026020535), '2026-12-14', rows).espn.status, 'none');
});
row('I9 a row of another date never twins the game, whatever its teams', () => {
  const rows = [{ ...rowsOf('2026-12-14').find(r => r.id === 'NHL_2026-12-14_e401892930'), date: '2026-12-13' }];
  assert.equal(resolveNhlTwins(slateOf(2026020535), '2026-12-14', rows).espn.status, 'none');
});
row('I10 a twin whose espn_event_id is not an id (a non-numeric string) is no twin', () => {
  const rows = rowsOf('2026-12-14').map(r => (r.id === 'NHL_2026-12-14_e401892930' ? { ...r, espn_event_id: 'abc' } : r));
  assert.equal(resolveNhlTwins(slateOf(2026020535), '2026-12-14', rows).espn.status, 'none');
});
row('I11 names are folded before they are compared: an accented archive name (Montréal Canadiens, a SYNTHETIC row: the real rows carry nicknames) twins the unaccented slate name, and the other way round', () => {
  const g = slateOf(2026020533);
  const accented = rowsOf('2026-12-14').map(r => (r.id === 'NHL_2026-12-14_e401892928' ? { ...r, home: 'Montréal Canadiens' } : r));
  assert.equal(resolveNhlTwins({ ...g, home: { ...g.home, name: 'Montreal Canadiens' } }, '2026-12-14', accented).espn.eventId, '401892928');
  assert.equal(resolveNhlTwins(g, '2026-12-14', rowsOf('2026-12-14')).espn.eventId, '401892928', 'the real accented slate name (Montréal) against the real nickname row');
});

// N rows: the NHL-native adapter, over the real bodies.
row('N1 venue name and city come from the landing: the 6 captured games, one pair each', () => {
  const want = { 2026020535: ['SAP Center at San Jose', 'San Jose'], 2026020534: ['Ball Arena', 'Denver'], 2026020533: ['Centre Bell', 'Montreal'], 2026020532: ['Xfinity Mobile Arena', 'Philadelphia'], 2026020531: ['Canadian Tire Centre', 'Ottawa'], 2026020536: ['TD Garden', 'Boston'] };
  for (const [id, [name, city]] of Object.entries(want)) assert.deepEqual(natOf(Number(id)).venue, { name, city }, id);
});
row('N2 broadcasts are the US entries only, in the NHL\'s order, market spelled out, type null (not in the payload)', () => {
  assert.deepEqual(natOf(2026020531).streams, [{ label: 'NHLN', market: 'National', type: null }, { label: 'MSG-B', market: 'Away', type: null }]);
  assert.deepEqual(natOf(2026020536).streams.map(s => s.label), ['TNT', 'HBO MAX']);
  assert.deepEqual(natOf(2026020533).streams, [], 'a game whose list holds only Canadian networks has no US stream: [], not null');
  assert.equal(natOf(2026020535, { landing: { venue: { default: 'X' } } }).streams, null, 'a landing with no tvBroadcasts list says nothing: null');
});
row('N3 the three stars are the leaders of a final: a skater is goals and assists, a goalie is save percentage and goals-against average, each as the NHL sent it', () => {
  const l = natOf(2026020531).leaders;
  assert.deepEqual(l[0], { category: 'first star', player: 'R. Dahlin', teamAbbr: 'BUF', displayValue: '1 G, 1 A' });
  assert.equal(natOf(2026020533).leaders[1].displayValue, '0.952 SV%, 1.00 GAA');
  assert.equal(natOf(2026020533).leaders[1].category, 'second star');
  assert.equal(natOf(2026020532).leaders[0].displayValue, '0 G, 0 A', 'a skater star the NHL sent as 0 goals and 0 assists is 0 G, 0 A');
});
row('N4 a game that has not started has no stars and no period scores: null, not an empty list', () => {
  const n = natOf(2026020536);
  assert.equal(n.leaders, null);
  assert.equal(n.linescores, null);
  assert.equal(n.seasonSeriesSummary, 'Series tied 1-1');
});
row('N5 period scores are one number per period, overtime and shootout included, and they sum to the final score in 5 of 5 finals', () => {
  assert.deepEqual(natOf(2026020532).linescores, { away: [0, 1, 2, 0, 0], home: [1, 2, 0, 0, 1] });
  for (const id of [2026020535, 2026020534, 2026020533, 2026020532, 2026020531]) {
    const L = nativeGame(id).landing.body;
    const n = natOf(id).linescores;
    assert.equal(n.away.reduce((a, b) => a + b, 0), L.awayTeam.score, String(id));
    assert.equal(n.home.reduce((a, b) => a + b, 0), L.homeTeam.score, String(id));
  }
});
row('N6 the season series counts equal ESPN\'s own series text on the 3 games both documents were captured for', () => {
  for (const [nhle, espn] of [[2026020535, '401892930'], [2026020534, '401892929'], [2026020536, '401892931']]) {
    const mine = natOf(nhle).seasonSeriesSummary;
    const theirs = espnBody(espn).seasonseries[0].summary;
    assert.equal(mine.match(/(\d+-\d+)$/)?.[1], theirs.match(/(\d+-\d+)$/)?.[1], `${nhle}: ${mine} / ${theirs}`);
    assert.equal(mine.startsWith('Series tied'), theirs.startsWith('Series tied'), `${nhle}: ${mine} / ${theirs}`);
  }
  assert.equal(natOf(2026020535).seasonSeriesSummary, 'SJS leads series 2-0', 'the slate\'s abbreviation: NHLE says SJS where ESPN says SJ');
});
row('N7a a skater star with no goals or assists key has no displayValue (null), not 0 G, 0 A; a goalie with only a goals-against average has only that', () => {
  const L = JSON.parse(JSON.stringify(nativeGame(2026020531).landing.body));
  delete L.summary.threeStars[0].goals; delete L.summary.threeStars[0].assists;
  assert.equal(natOf(2026020531, { landing: L }).leaders[0].displayValue, null);
  const G = JSON.parse(JSON.stringify(nativeGame(2026020533).landing.body));
  delete G.summary.threeStars[1].savePctg;
  assert.equal(natOf(2026020533, { landing: G }).leaders[1].displayValue, '1.00 GAA');
  delete G.summary.threeStars[1].goalsAgainstAverage;
  assert.equal(natOf(2026020533, { landing: G }).leaders[1].displayValue, null);
});
row('N7b a period with no score for one side has null there, not 0', () => {
  const R = JSON.parse(JSON.stringify(nativeGame(2026020531).rightRail.body));
  delete R.linescore.byPeriod[1].home;
  assert.deepEqual(natOf(2026020531, { rightRail: R }).linescores.home, [2, null, 0, 0]);
  const empty = { linescore: { byPeriod: [{ away: undefined }, { home: 'x' }] } };
  assert.equal(extractNhlNative({ rightRail: empty }).linescores, null, 'a table with no number in it is null');
});
row('N7c a series with no game played says nothing, and no abbreviation means no wording', () => {
  const R = { seasonSeriesWins: { awayTeamWins: 0, homeTeamWins: 0 } };
  assert.equal(extractNhlNative({ rightRail: R, awayAbbr: 'A', homeAbbr: 'B' }).seasonSeriesSummary, null);
  assert.equal(extractNhlNative({ rightRail: { seasonSeriesWins: { awayTeamWins: 1, homeTeamWins: 0 } }, awayAbbr: null, homeAbbr: 'B' }).seasonSeriesSummary, null);
  assert.equal(extractNhlNative({ rightRail: { seasonSeriesWins: { awayTeamWins: 1, homeTeamWins: 3 } }, awayAbbr: 'A', homeAbbr: 'B' }).seasonSeriesSummary, 'B leads series 3-1');
});
const jsonRes = (body, status = 200) => new Response(JSON.stringify(body), { status });
{
  const call = (fetchFn) => fetchNhlNative({ base: 'https://nhl.test', headers: { 'X-NHL': '1' }, nhleGameId: 2026020531, awayAbbr: 'BUF', homeAbbr: 'OTT', fetchFn });
  const g = nativeGame(2026020531);
  const answer = (land, rail) => async (u) => (String(u).endsWith('/landing') ? land(u) : rail(u));
  const safe = (p) => p.catch(e => ({ threw: String(e) }));
  const half = await safe(call(answer(() => jsonRes({}, 500), () => jsonRes(g.rightRail.body))));
  row('N8a a 500 landing: landingOk false, no venue, the right-rail still gives period scores and the series', () => {
    assert.equal(half.threw, undefined, half.threw);
    assert.equal(half.landingOk, false); assert.equal(half.rightRailOk, true);
    assert.equal(half.venue, null); assert.equal(half.leaders, null);
    assert.deepEqual(half.linescores.away, [0, 2, 1, 1]);
    assert.equal(half.seasonSeriesSummary, 'Series tied 1-1');
  });
  const thrown = await safe(call(async () => { throw new DOMException('timed out', 'TimeoutError'); }));
  row('N8b a fetch that throws (a timeout) is null on both documents, with no throw and no number', () => {
    assert.equal(thrown.threw, undefined, thrown.threw);
    assert.equal(thrown.landingOk, false); assert.equal(thrown.rightRailOk, false);
    assert.deepEqual([thrown.venue, thrown.streams, thrown.leaders, thrown.linescores, thrown.seasonSeriesSummary], [null, null, null, null, null]);
  });
  const malformed = await safe(call(answer(() => new Response('<html>not json', { status: 200 }), () => new Response('[1,2]', { status: 200 }))));
  row('N8c a body that is not JSON, and one that is JSON but not an object, are both unavailable', () => {
    assert.equal(malformed.threw, undefined, malformed.threw);
    assert.equal(malformed.landingOk, false); assert.equal(malformed.rightRailOk, false);
    assert.equal(malformed.venue, null);
  });
  const seen = [];
  await call(async (u, init) => { seen.push([String(u), init]); return jsonRes({}); });
  await fetchNhlNative({ base: 'https://nhl.test', headers: { 'X-NHL': '1' }, nhleGameId: 2026020531, live: true, fetchFn: async (u, init) => { seen.push([String(u), init]); return jsonRes({}); } });
  row('N9 the two reads: landing and right-rail of the game, the relay\'s NHL headers, cacheEverything, 300 s (30 s for a live game); two calls per game', () => {
    assert.deepEqual(seen.map(x => x[0]), ['https://nhl.test/v1/gamecenter/2026020531/landing', 'https://nhl.test/v1/gamecenter/2026020531/right-rail', 'https://nhl.test/v1/gamecenter/2026020531/landing', 'https://nhl.test/v1/gamecenter/2026020531/right-rail']);
    for (const [, init] of seen) assert.deepEqual(init.headers, { 'X-NHL': '1' });
    assert.deepEqual(seen.slice(0, 2).map(x => x[1].cf), [{ cacheEverything: true, cacheTtl: 300 }, { cacheEverything: true, cacheTtl: 300 }]);
    assert.deepEqual(seen.slice(2).map(x => x[1].cf), [{ cacheEverything: true, cacheTtl: 30 }, { cacheEverything: true, cacheTtl: 30 }]);
  });
}

// R rows: the route. The database, the NHL and ESPN are stand-ins built from the fixtures above; every URL they are asked for is recorded.
const NHL_BASE_T = 'https://nhl.test';
const ESPN_BASE_T = 'https://espn.test/apis/site/v2';
function archiveDb({ rows = ARCH_FX.rows, fail = false } = {}) {
  const calls = [];
  return {
    calls,
    prepare: (sql) => ({ bind: (...a) => ({
      all: async () => { calls.push({ sql, a }); if (fail) throw new Error('d1 down'); return { results: rows.filter(r => r.date === a[0] && /^nhl$/i.test(r.sport)) }; },
      first: async () => { calls.push({ sql, a }); return null; },
    }) }),
  };
}
async function askNhl({ nhle = 2026020535, date = '2026-12-14', event = null, db = archiveDb(), withNhl = true, nhlFail = null, espnFail = null, state = null, briefs = null, noDb = false } = {}) {
  const game = slateOf(nhle, state ? { state } : {});
  const urls = [];
  const asked = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (u) => {
    const url = String(u);
    urls.push(url);
    if (url.startsWith(NHL_BASE_T)) {
      const m = url.match(/gamecenter\/(\d+)\/(landing|right-rail)$/);
      if (nhlFail === 'all') return new Response('boom', { status: 500 });
      const g = m && nativeGame(Number(m[1]));
      return g ? jsonRes(m[2] === 'landing' ? g.landing.body : g.rightRail.body) : new Response('{}', { status: 404 });
    }
    const m = url.match(/hockey\/nhl\/summary\?event=(\d+)$/);
    if (espnFail === 'refused') return new Response('Access Denied', { status: 403 });
    const b = m && espnBody(m[1]);
    return b ? jsonRes(b) : new Response('{}', { status: 404 });
  };
  try {
    const res = await handleV2GioRoute({
      url: new URL(`https://relay.example/v2/gio?sport=nhl&date=${date}&event=${event ?? game.id}`), env: noDb ? {} : { ARCHIVE_DB: db }, ctx: {}, request: null,
      v2Leagues: { nhl: { sport: 'nhl', nhleSource: true } }, espnBase: ESPN_BASE_T, nhl: withNhl ? { base: NHL_BASE_T, headers: { 'X-NHL': '1' } } : null, corsHeaders: {},
      handleV2Games: async () => new Response(JSON.stringify({ games: [game] }), { status: 200 }),
      findBriefs: async (env, id) => { asked.push(id); return briefs ? briefs(id) : { gameBriefs: [], slateBrief: null, priorBrief: null }; },
    });
    return { status: res.status, body: JSON.parse(await res.text()), urls, asked, db, cache: res.headers.get('Cache-Control') };
  } finally { globalThis.fetch = realFetch; }
}
const ESPN_URL_535 = `${ESPN_BASE_T}/sports/hockey/nhl/summary?event=401892930`;
{
  const r = await askNhl();
  row('R1 an NHL game asked for with no ESPN id: its ESPN twin is read from the archive ONCE (one date read), the id is 401892930, the summary is asked for under it and served, the NHL is asked for its two documents', () => {
    assert.equal(r.status, 200);
    assert.equal(r.db.calls.length, 1);
    assert.match(r.db.calls[0].sql, /FROM regular_season_games WHERE date = \? AND lower\(sport\) = 'nhl'/);
    assert.deepEqual(r.db.calls[0].a, ['2026-12-14']);
    assert.equal(r.body.id, 'nhl:2026020535');
    assert.equal(r.body.espnEventId, '401892930');
    assert.equal(r.body.archiveId, 'NHL_2026-12-14_e401892930');
    assert.deepEqual(r.body.identity, { espn: 'archive_twin', providerIds: { espn: '401892930', nhle: '2026020535' } });
    assert.deepEqual(r.urls.sort(), [ESPN_URL_535, `${NHL_BASE_T}/v1/gamecenter/2026020535/landing`, `${NHL_BASE_T}/v1/gamecenter/2026020535/right-rail`].sort());
    assert.deepEqual(r.body.provenance.sources, { slate: 'ok', context: 'ok', summary: 'ok', nhl: 'ok' });
  });
  row('R1b the object holds ESPN\'s market, leaders, injuries, surface and series AND the NHL\'s streams and period scores, each from the source its group names', () => {
    const b = r.body;
    assert.equal(b.market.provider, 'DraftKings');
    assert.equal(b.market.overUnder, 6.5);
    assert.equal(b.market.impliedWinProb.draw, null);
    assert.equal(b.leaders.length, 6);
    assert.deepEqual(b.leaders[0], { category: 'goals', player: 'Will Smith', teamAbbr: 'SJ', displayValue: '2' });
    assert.deepEqual(b.context.injuriesCount, { away: 5, home: 3 });
    assert.equal(b.context.seasonSeriesSummary, 'SJ leads series 2-0', 'ESPN\'s wording wins over the NHL-derived one');
    assert.deepEqual(b.venue, { name: 'SAP Center at San Jose', city: 'San Jose', state: 'CA', indoor: true });
    assert.deepEqual(b.broadcast.streams, [{ label: 'NBCSCA', market: 'Home', type: null }]);
    assert.deepEqual(b.competitors.home.linescores, [2, 1, 2]);
    const gr = b.provenance.groups;
    assert.deepEqual(gr.identity, { state: 'ok', source: 'archive_twin' });
    assert.deepEqual([gr.venue.source, gr.venue.citySource, gr.market.source, gr.leaders.source, gr.injuries.source, gr.series.source, gr.broadcast.source, gr.linescores.source],
      ['espn_summary', 'espn_summary', 'espn_summary', 'espn_summary', 'espn_summary', 'espn_summary', 'nhl_native', 'nhl_native']);
    assert.equal(gr.broadcast.territory, 'US');
  });
  row('R1c the response is cached for 300 s (a final), and the slate id is still the GIO\'s id', () => assert.equal(r.cache, 'public, max-age=300'));
  const live = await askNhl({ state: 'live' });
  row('R1d a game in play is cached 30 s (SIMULATED: a final\'s bodies with the slate state forced to live; no live NHL body was captured)', () => assert.equal(live.cache, 'public, max-age=30'));
  const byId = await askNhl({ event: '2026020535' });
  row('R2 the bare NHL game id finds the game, with the same object', () => {
    assert.equal(byId.status, 200);
    assert.equal(byId.body.id, 'nhl:2026020535');
    assert.equal(byId.body.espnEventId, '401892930');
  });
  const none = await askNhl({ event: 'nhl:9999999999' });
  row('R2b an NHL id not on the slate is 404, as before', () => assert.equal(none.status, 404));
  const briefs = await askNhl({ briefs: (id) => ({ gameBriefs: id === '401892930' ? [{ brief_type: 'game_recap', brief_text: 'Recap text (stand-in).', created_at: '2026-12-14 22:00:24' }] : [{ brief_type: 'night_owl', brief_text: 'Night owl text (stand-in).', created_at: '2026-12-15 03:17:48' }], slateBrief: null, priorBrief: null }) });
  row('R3 the briefs of an NHL game are asked under BOTH ids (the ESPN id, then the NHL id) and the newest of all is served with its type (timestamps and types are the real ones from D1 2026-12-15, the texts are stand-ins)', () => {
    assert.deepEqual(briefs.asked, ['401892930', '2026020535']);
    assert.equal(briefs.body.context.briefType, 'night_owl');
    assert.equal(briefs.body.context.brief, 'Night owl text (stand-in).');
    assert.equal(briefs.body.provenance.groups.brief.state, 'ok');
  });
}
{
  const refused = await askNhl({ espnFail: 'refused' });
  row('R4 ESPN refusing the summary (SIMULATED 403) leaves a native-fed object: sources.summary unavailable, market and injuries null with group state unavailable (asked, no answer), leaders and streams from the NHL', () => {
    assert.equal(refused.status, 200);
    assert.deepEqual(refused.body.provenance.sources, { slate: 'ok', context: 'ok', summary: 'unavailable', nhl: 'ok' });
    assert.equal(refused.body.market, null);
    assert.equal(refused.body.context.injuriesCount, null);
    assert.equal(refused.body.espnEventId, '401892930', 'the id is still known: the refusal is the summary\'s, not the identity\'s');
    const gr = refused.body.provenance.groups;
    assert.deepEqual([gr.market.state, gr.injuries.state, gr.leaders.state, gr.leaders.source, gr.broadcast.state], ['unavailable', 'unavailable', 'ok', 'nhl_native', 'ok']);
    assert.equal(refused.body.leaders[0].category, 'first star');
    assert.equal(refused.body.venue.city, 'San Jose');
    assert.equal(refused.body.context.seasonSeriesSummary, 'SJS leads series 2-0');
  });
  const nhlDown = await askNhl({ nhlFail: 'all' });
  row('R5 the NHL refusing both documents (SIMULATED 500) leaves the ESPN-fed object whole: sources.nhl unavailable, no streams, group broadcast unavailable, ESPN\'s fields intact', () => {
    assert.equal(nhlDown.status, 200);
    assert.equal(nhlDown.body.provenance.sources.nhl, 'unavailable');
    assert.deepEqual(nhlDown.body.broadcast.streams, []);
    assert.equal(nhlDown.body.provenance.groups.broadcast.state, 'unavailable');
    assert.equal(nhlDown.body.market.provider, 'DraftKings');
    assert.equal(nhlDown.body.competitors.home.linescores, null, 'no period scores from anywhere: null, not [] and not zeros');
    assert.equal(nhlDown.body.provenance.groups.linescores.state, 'unavailable');
  });
  const dup = { ...ARCH_FX.rows.find(r => r.id === 'NHL_2026-12-14_e401892930'), id: 'NHL_2026-12-14_e999999999', espn_event_id: '999999999' };
  const amb = await askNhl({ db: archiveDb({ rows: [...ARCH_FX.rows, dup] }), briefs: () => ({ gameBriefs: [], slateBrief: null, priorBrief: null }) });
  row('R6 an ambiguous twin: no ESPN id, ESPN is not asked, the NHL still is, the NHL-id briefs are still read, identity unavailable with the reason named', () => {
    assert.equal(amb.status, 200);
    assert.equal(amb.body.espnEventId, null);
    assert.equal(amb.body.identity.espn, 'ambiguous');
    assert.deepEqual(amb.body.provenance.groups.identity, { state: 'unavailable', source: null, reason: 'ambiguous' });
    assert.ok(!amb.urls.some(u => u.startsWith(ESPN_BASE_T)), 'ESPN was asked');
    assert.equal(amb.body.provenance.sources.nhl, 'ok');
    assert.deepEqual(amb.asked, ['2026020535']);
    assert.equal(amb.body.provenance.groups.market.state, 'not_attempted');
  });
  const lookup = await askNhl({ db: archiveDb({ fail: true }) });
  row('R7 the archive failing (SIMULATED) on the date read: 200, identity lookup_failed, context unavailable, ESPN not asked, the NHL still served', () => {
    assert.equal(lookup.status, 200);
    assert.equal(lookup.body.identity.espn, 'lookup_failed');
    assert.equal(lookup.body.provenance.sources.context, 'unavailable');
    assert.ok(!lookup.urls.some(u => u.startsWith(ESPN_BASE_T)));
    assert.equal(lookup.body.provenance.sources.nhl, 'ok');
    assert.equal(lookup.body.venue.city, 'San Jose');
  });
  const nodb = await askNhl({ noDb: true });
  row('R8 no archive binding: identity not_attempted (not unavailable), the NHL still served, nothing read from a database', () => {
    assert.equal(nodb.status, 200);
    assert.equal(nodb.body.identity.espn, 'not_attempted');
    assert.equal(nodb.body.provenance.groups.identity.state, 'not_attempted');
    assert.equal(nodb.body.provenance.sources.nhl, 'ok');
    assert.equal(nodb.body.provenance.groups.brief.state, 'not_attempted');
  });
  const nonhl = await askNhl({ withNhl: false });
  row('R9 with the NHL not wired in, no NHL document is asked for and sources has no nhl key; the ESPN-fed object is whole', () => {
    assert.ok(!nonhl.urls.some(u => u.startsWith(NHL_BASE_T)));
    assert.equal('nhl' in nonhl.body.provenance.sources, false);
    assert.equal(nonhl.body.market.provider, 'DraftKings');
  });
  const pre = await askNhl({ nhle: 2026020536, date: '2026-12-15' });
  row('R10 a game that has not started, with its ESPN twin: its period-score group is not_applicable (not unavailable), its stars come from ESPN\'s leaders, its injuries are counted by archive team id (FLA 2, BOS 4)', () => {
    assert.equal(pre.body.state, 'pre');
    assert.equal(pre.body.espnEventId, '401892931');
    assert.deepEqual(pre.body.provenance.groups.linescores, { state: 'not_applicable', source: null });
    assert.equal(pre.body.leaders[0].category, 'goals');
    assert.deepEqual(pre.body.context.injuriesCount, { away: 2, home: 4 });
    assert.deepEqual(pre.body.competitors.away.score, null, 'a game not started has no score: null, not 0');
  });
  const preOnly = await askNhl({ nhle: 2026020536, date: '2026-12-15', db: archiveDb({ rows: [] }) });
  row('R11 a game with no archive row at all (the archive reaches only the day): native-only, ESPN not asked, market and injuries not_attempted, leaders unavailable (the NHL has no stars before the end), series from the NHL', () => {
    assert.equal(preOnly.body.espnEventId, null);
    assert.equal(preOnly.body.identity.espn, 'none');
    assert.equal(preOnly.body.provenance.sources.context, 'not_archived');
    const gr = preOnly.body.provenance.groups;
    assert.deepEqual([gr.market.state, gr.injuries.state, gr.leaders.state, gr.series.state, gr.series.source, gr.linescores.state], ['not_attempted', 'not_attempted', 'unavailable', 'ok', 'nhl_native', 'not_applicable']);
    assert.equal(preOnly.body.context.injuriesCount, null);
    assert.equal(preOnly.body.market, null);
    assert.deepEqual(preOnly.body.broadcast.streams.map(s => s.label), ['TNT', 'HBO MAX']);
  });
  const finalOnly = await askNhl({ db: archiveDb({ rows: [] }) });
  row('R12 a FINAL with no ESPN id at all (native only): venue city, streams, period scores, three stars and series all come from the NHL, and every ESPN-only field is null', () => {
    const b = finalOnly.body;
    assert.equal(b.espnEventId, null);
    assert.deepEqual(b.venue, { name: 'SAP Center at San Jose', city: 'San Jose', state: null, indoor: null });
    assert.deepEqual(b.competitors.away.linescores, [1, 0, 1]);
    assert.equal(b.leaders.length, 3);
    assert.equal(b.market, null);
    assert.equal(b.context.injuriesCount, null);
    assert.equal(b.provenance.groups.leaders.source, 'nhl_native');
    assert.equal(b.provenance.groups.venue.source, 'slate');
    assert.equal(b.provenance.groups.venue.citySource, 'nhl_native');
  });
}
{
  const calls = [];
  const db = { prepare: (sql) => ({ bind: (...a) => ({ first: async () => { calls.push(sql); return ROW; }, all: async () => { calls.push(sql); return { results: [] }; } }) }) };
  const urls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (u) => { urls.push(String(u)); return new Response('{}', { status: 404 }); };
  let body;
  try {
    const res = await handleV2GioRoute({
      url: new URL('https://relay.example/v2/gio?sport=nba&date=2026-12-13&event=401910098'), env: { ARCHIVE_DB: db }, ctx: {}, request: null, v2Leagues: { nba: { sport: 'basketball', espnSport: 'basketball', espnLeague: 'nba' } },
      espnBase: ESPN_BASE_T, nhl: { base: NHL_BASE_T, headers: {} }, corsHeaders: {}, handleV2Games: async () => SLATE.game(), findBriefs: async () => ({ gameBriefs: [] }),
    });
    body = JSON.parse(await res.text());
  } finally { globalThis.fetch = realFetch; }
  row('R13a the NBA game: one archive read by ESPN id (not a date read), only the NBA summary asked for, identity slate, no nhl key', () => {
    assert.equal(calls.length, 1);
    assert.match(calls[0], /WHERE espn_event_id = \?/);
    assert.deepEqual(urls, [`${ESPN_BASE_T}/sports/basketball/nba/summary?event=401910098`]);
    assert.deepEqual(body.identity, { espn: 'slate', providerIds: { espn: '401910098', nhle: null } });
    assert.equal('nhl' in body.provenance.sources, false);
    assert.equal(body.espnEventId, '401910098');
  });
}

// A rows: the assembler.
row('A1 the NBA fixture (assembled before this change) has every group named: identity slate, venue/leaders/market/injuries from the summary, broadcast and linescores from the slate, series unavailable (asked, no seasonseries), brief from the archive', () => {
  const g = gio.provenance.groups;
  assert.deepEqual(g.identity, { state: 'ok', source: 'slate' });
  assert.deepEqual([g.venue.state, g.venue.source, g.leaders.source, g.market.source, g.injuries.source, g.broadcast.source, g.linescores.source, g.brief.source], ['ok', 'espn_summary', 'espn_summary', 'espn_summary', 'espn_summary', 'slate', 'slate', 'archive']);
  assert.deepEqual(g.series, { state: 'unavailable', source: null });
});
row('A2 a value present in ESPN\'s summary is never replaced by a different NHL value, and a value ESPN lacks is filled from the NHL (never left empty): venue city and series wording, leaders vs stars', () => {
  const slateGame = slateOf(2026020535);
  const full = espnBody('401892930');
  const noVenue = { ...full, gameInfo: {}, seasonseries: [], leaders: [] };
  const a = assembleGioV1({ slateGame, nativeNhl: natOf(2026020535), summaryResp: noVenue, identity: { espn: 'archive_twin', espnEventId: '401892930', nhleGameId: '2026020535' }, summaryAttempted: true });
  assert.equal(a.venue.city, 'San Jose', 'the city ESPN did not send is the NHL\'s');
  assert.equal(a.context.seasonSeriesSummary, 'SJS leads series 2-0');
  assert.equal(a.leaders[0].category, 'first star');
  assert.equal(a.provenance.groups.series.source, 'nhl_native');
  const b = assembleGioV1({ slateGame, nativeNhl: natOf(2026020535), summaryResp: full, identity: { espn: 'archive_twin', espnEventId: '401892930', nhleGameId: '2026020535' }, summaryAttempted: true });
  assert.equal(b.context.seasonSeriesSummary, 'SJ leads series 2-0');
  assert.equal(b.leaders[0].category, 'goals');
  assert.ok(!b.leaders.some(l => /star/.test(l.category)), 'stars and ESPN leaders are never mixed in one list');
});
row('A3 two sources naming the same venue differently is recorded, not hidden: the served name is ESPN\'s and both are in the group', () => {
  const full = espnBody('401892930');
  const a = assembleGioV1({ slateGame: slateOf(2026020535, { venue: null }), nativeNhl: natOf(2026020535), summaryResp: { ...full, gameInfo: { venue: { ...full.gameInfo.venue, fullName: 'Shark Tank' } } }, summaryAttempted: true });
  assert.equal(a.venue.name, 'Shark Tank');
  assert.deepEqual(a.provenance.groups.venue.conflict, { espn_summary: 'Shark Tank', nhl_native: 'SAP Center at San Jose' });
  const same = assembleGioV1({ slateGame: slateOf(2026020535), nativeNhl: natOf(2026020535), summaryResp: full, summaryAttempted: true });
  assert.equal('conflict' in same.provenance.groups.venue, false);
});
row('A4 a game that has not started and a source that is not asked read differently: linescores not_applicable, an unasked market not_attempted, an asked-and-empty one unavailable', () => {
  const g = assembleGioV1({ slateGame: slateOf(2026020536) });
  assert.deepEqual([g.provenance.groups.linescores.state, g.provenance.groups.market.state, g.provenance.groups.leaders.state, g.provenance.groups.brief.state], ['not_applicable', 'not_attempted', 'not_attempted', 'not_attempted']);
  const asked = assembleGioV1({ slateGame: slateOf(2026020536), summaryResp: {}, summaryAttempted: true, briefAttempted: true });
  assert.deepEqual([asked.provenance.groups.market.state, asked.provenance.groups.injuries.state, asked.provenance.groups.brief.state], ['unavailable', 'unavailable', 'unavailable']);
});
row('A5 nothing absent becomes a zero anywhere in a native-only final: every number in the object is one of the NHL\'s (score, period scores) or null', () => {
  const g = assembleGioV1({ slateGame: slateOf(2026020533), nativeNhl: natOf(2026020533) });
  const nums = [];
  JSON.stringify(g, (k, v) => { if (typeof v === 'number') nums.push([k, v]); return v; });
  const L = nativeGame(2026020533).landing.body;
  assert.deepEqual(nums.map(n => n[1]).sort(), [L.awayTeam.score, L.homeTeam.score, 1, 0, 0, 3, 1, 0].sort(), JSON.stringify(nums));
  assert.equal(g.context.injuriesCount, null);
  assert.equal(g.leaders[1].displayValue, '0.952 SV%, 1.00 GAA');
});
console.log(`  Phase 2 fixtures: ${NATIVE_FX.games.length} NHL games (5 final, 1 not started; no game in play), ${ESPN_FX.games.length} ESPN NHL summaries, ${ARCH_FX.rows.length} archive rows of 2 dates; identity rows I1-I11, adapter rows N1-N9, route rows R1-R13, assembler rows A1-A5`);

const values = (p) => [['absent', null], ['empty', ''], ['present', PRESENT[p]]];
let n = 0;
for (const [sn, sv] of values('sport')) for (const [dn, dv] of values('date')) for (const [en, ev] of values('event')) {
  n++;
  const id = `T${String(n).padStart(2, '0')}`;
  const label = `${id} sport=${sn} date=${dn} event=${en}`;
  if (!(sn === 'present' && dn === 'present' && en === 'present')) {
    const r = await ask(sv, dv, ev, 'game');
    row(`${label} answers 400, names the missing params and asks the slate for nothing`, () => {
      assert.equal(r.threw, null, `the handler threw: ${r.threw}`);
      assert.equal(r.res.status, 400, `status ${r.res.status}`);
      assert.deepEqual(JSON.parse(r.body), { ok: false, error: 'missing required params: sport, date, event' });
      assert.equal(r.res.headers.get('Content-Type'), 'application/json');
      assert.equal(r.res.headers.get('X-T'), '1');
      assert.deepEqual(r.asked, [], `asked the slate: ${r.asked.join(' ')}`);
    });
  } else {
    for (const [slate, want] of [['game', 200], ['nogame', 404], ['down', 502]]) {
      const r = await ask(sv, dv, ev, slate);
      row(`${label} upstream=${slate} answers ${want}`, () => {
        assert.equal(r.threw, null, `the handler threw: ${r.threw}`);
        assert.equal(r.res.status, want, `status ${r.res.status}`);
        assert.deepEqual(r.asked, ['https://relay.example/v2/games?sport=nba&date=2026-12-13']);
        if (want === 200) assert.equal(JSON.parse(r.body).schema, 'field.gio.v1');
        else assert.deepEqual(JSON.parse(r.body), { ok: false, error: slate === 'nogame' ? 'game not found on slate' : 'upstream v2/games 503', sport: 'nba', date: '2026-12-13', event: '401910098' });
      });
    }
  }
}

console.log(`\nchecked ${n} of 27 request combinations (sport, date and event each absent, empty or present; ${n - 1} must answer 400 and ask the slate for nothing) and, for the one that passes the guard, 3 upstream answers (a game, no game, the slate down): ${rows} rows. Not checked here: the route wiring in src/index.js (the handler is called directly), the ESPN summary and ARCHIVE_DB legs (v2Leagues and env are empty in the table; the assembler fixture above carries their shapes), and the live Worker`);
console.log(failed ? `SELF-TEST FAILED: ${failed}` : 'check-gio-v1 PASS');
process.exit(failed ? 1 : 0);
