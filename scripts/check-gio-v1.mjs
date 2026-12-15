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

// [name, [[from, to], ...], the rows that must go red (a prefix of each failing row, the row id)]. The red sets are declared here,
// before any run, from the row ids T<n> below (n = 9*sport + 3*date + event + 1, each state 0 absent, 1 empty, 2 present).
// Every anchor must occur exactly once and every mutant must parse, or it is not run and the gate fails (Rule 90's corollary).
const GUARD = 'if (!sportParam || !date || !event) {';
const MUTATIONS = [
  ['M1 the date test is gone from the guard', [[GUARD, 'if (!sportParam || !event) {']], ['T21', 'T24']],
  ['M2 the event test is gone from the guard', [[GUARD, 'if (!sportParam || !date) {']], ['T25', 'T26']],
  ['M3 the sport test is gone from the guard', [[GUARD, 'if (!date || !event) {']], ['T09', 'T18']],
  ['M4 the sport is no longer lower-cased', [['const sport = sportParam.toLowerCase();', 'const sport = sportParam;']], ['T27']],
  ['M5 the date is read from the event param', [["const date = url.searchParams.get('date');", "const date = url.searchParams.get('event');"]], ['T21', 'T24', 'T27']],
  ['M6 an empty param passes the guard (only an absent one fails it)', [[GUARD, 'if (sportParam === null || date === null || event === null) {']],
    ['T14', 'T15', 'T17', 'T18', 'T23', 'T24', 'T26']],
  // The brief and its type (2026-12-15). The red sets are declared here, from the B rows above, before any run.
  ['M7 the brief type is not served', [['      brief,\n      briefType,\n', '      brief,\n      briefType: null,\n']], ['B1', 'B5']],
  ['M8 a type is kept when the brief has no text', [['const briefType = brief ? (briefRow.brief_type || null) : null;', 'const briefType = briefRow?.brief_type || null;']], ['B4']],
  ['M9 the game row note is a brief again', [['const brief = briefRow?.brief_text || null;', 'const brief = briefRow?.brief_text || contextRow?.note || null;']], ['B3']],
  ['M10 the LAST brief findBriefs returns is served, not the first', [['briefRow = found?.gameBriefs?.[0] ?? null;', 'briefRow = found?.gameBriefs?.[found.gameBriefs.length - 1] ?? null;']], ['B5']],
  ['M11 findBriefs is asked for the slate id, not the ESPN event id', [['await findBriefs(env, String(slateGame.espnEventId))', 'await findBriefs(env, String(slateGame.id))']], ['B5']],
  ['M12 a findBriefs failure still reads context ok', [['      contextOk = false;', '      contextOk = true;']], ['B7']],
  // The summary gate (2026-12-15). Red sets declared here, from the G rows below, before any run.
  ['M13 the summary is asked for only where espnSport is set (the gate as it was)', [['if (!cfg?.espnLeague || cfg.espnSource) return null;', 'if (!cfg?.espnLeague || !cfg.espnSport || cfg.espnSource) return null;']], ['G1', 'G4']],
  ['M14 the soccer default is gone', [["return `${cfg.espnSport || 'soccer'}/${cfg.espnLeague}`;", 'return `${cfg.espnSport}/${cfg.espnLeague}`;']], ['G1', 'G4']],
  ['M15 tennis and golf (espnSource) are no longer left out', [['if (!cfg?.espnLeague || cfg.espnSource) return null;', 'if (!cfg?.espnLeague) return null;']], ['G1']],
  ['M16 the ESPN host is hardcoded again', [['${espnBase}/sports/${summaryPath}/summary', 'https://site.api.espn.com/apis/site/v2/sports/${summaryPath}/summary']], ['G4']],
  ['M17 a league with no espnLeague gets a path', [['if (!cfg?.espnLeague || cfg.espnSource) return null;', 'if (!cfg || cfg.espnSource) return null;']], ['G1', 'G5']],
  // The injuries list (2026-12-15). Declared from the G rows below, before any run.
  ['M18 an absent injuries list is counted as 0 and 0 again', [['  if (!Array.isArray(summaryResp?.injuries)) return null;\n  const groups = summaryResp.injuries;', '  const groups = Array.isArray(summaryResp?.injuries) ? summaryResp.injuries : [];']], ['G7', 'G8']],
  ['M19 an empty injuries list is read as not stated', [['  if (!Array.isArray(summaryResp?.injuries)) return null;', '  if (!summaryResp?.injuries?.length) return null;']], ['G9']],
  // The surface flag (2026-12-15). Declared from the G rows below, before any run.
  ['M20 a venue with no grass key reads outdoor again', [["typeof venueInfo?.grass === 'boolean' ? venueInfo.grass === false : null", 'venueInfo ? venueInfo.grass === false : null']], ['G10']],
  ['M21 the surface flag is read the wrong way round', [["venueInfo.grass === false : null", 'venueInfo.grass === true : null']], ['G11', 'G12']],
  // The draw price (2026-12-15). Declared from the G rows below, before any run.
  ['M22 the draw price is not read', [['const drawRaw = mlToProb(pickcenter.drawOdds?.moneyLine);', 'const drawRaw = null;']], ['G13']],
  ['M23 a drawMoneyLine key ESPN does not send is read as a fallback', [['mlToProb(pickcenter.drawOdds?.moneyLine);', 'mlToProb(pickcenter.drawOdds?.moneyLine ?? pickcenter.drawMoneyLine);']], ['G15']],
  ['M24 the draw price is read only for a short list of sports again', [['export function computeImpliedWinProb(pickcenter) {', 'export function computeImpliedWinProb(pickcenter, sport) {'], ['impliedWinProb: computeImpliedWinProb(pc),', 'impliedWinProb: computeImpliedWinProb(pc, g.sport),'],
    ['const drawRaw = mlToProb(pickcenter.drawOdds?.moneyLine);', "const drawRaw = ['epl', 'laliga'].includes(sport) ? mlToProb(pickcenter.drawOdds?.moneyLine) : null;"]], ['G13']],
];

function mutate() {
  const base = spawnSync(process.execPath, [HERE], { encoding: 'utf8' });
  if (base.status !== 0) { console.log('BASELINE RED: mutations not run.\n' + base.stdout + base.stderr); return 1; }
  const source = readFileSync(GIO, 'utf8');
  let bad = 0;
  for (const [name, edits, red] of MUTATIONS) {
    let text = source, why = null;
    for (const [from, to] of edits) {
      const at = text.indexOf(from);
      if (at < 0 || text.indexOf(from, at + 1) >= 0) { why = at < 0 ? 'anchor missing' : 'anchor not unique'; break; }
      if (from === to) { why = 'the mutation changes nothing'; break; }
      text = text.slice(0, at) + to + text.slice(at + from.length);
    }
    if (why) { console.log(`  ANCHOR     ${name} (${why}): not run`); bad++; continue; }
    const mutant = path.join(path.dirname(GIO), `.mutant-${process.pid}-gio-v1.js`);
    writeFileSync(mutant, text);
    try {
      const syntax = spawnSync(process.execPath, ['--check', mutant], { encoding: 'utf8' });
      if (syntax.status !== 0) { console.log(`  NOT PARSED ${name}: not run\n${String(syntax.stderr).slice(0, 300)}`); bad++; continue; }
      const r = spawnSync(process.execPath, [HERE], { encoding: 'utf8', env: { ...process.env, GIO_MODULE: mutant } });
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
    } finally { unlinkSync(mutant); }
  }
  console.log(`\nmutations: ${MUTATIONS.length - bad} of ${MUTATIONS.length} caught (baseline green first; each anchor unique, applied and parsed)`);
  return bad ? 1 : 0;
}
if (process.argv.includes('--mutate')) process.exit(mutate());

const { assembleGioV1, handleV2GioRoute, espnSummaryPath } = await import(pathToFileURL(process.env.GIO_MODULE || GIO).href);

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
