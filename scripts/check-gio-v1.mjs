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

const { assembleGioV1, handleV2GioRoute } = await import(pathToFileURL(process.env.GIO_MODULE || GIO).href);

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
