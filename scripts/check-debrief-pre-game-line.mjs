#!/usr/bin/env node
// The recap prompt's `Pre-game:` line carries the game's own pre_game brief, never the newest brief of another type.
// docs/CC-CMD-2026-12-17-debrief-pre-game-line-takes-newest-brief-of-any-type.md (found while repairing the 20 pre_game
// rows of docs/CC-CMD-2026-12-17-sweep-overwrites-pre-game-row.md).
//
// THE DEFECT. Two sites build the recap's DEBRIEF CONTEXT (the cron debrief block in handleJournalismCycle and the
// /journalism/game-complete route) and print ` Pre-game: ${text}`. The text was findBriefs(...).gameBriefs[0]: the newest
// of up to five briefs of ANY type that match `game_id = ? OR id LIKE ?`. For a game that already had a live or recap row
// that was the previous live or recap text; for a game with a night_owl row from a later day it was that. And LIMIT 5 can
// cut the pre_game row itself (read 2026-12-17: 5 of 617 December games match six rows; 401879222 lost it).
//
// WHAT THIS CHECKS, by running the statement and not by reading it (Rule 89): findPreGameBrief's lookup is taken out of
// the source as written and executed on a real SQL engine (node:sqlite) against the briefs DDL taken from the same file,
// on fixtures that include the shapes that failed. A CONTROL runs findBriefs' own lookup over the same fixtures and must
// return the wrong row for them; a fixture the old code passes would prove nothing (Rule 90).
//
// WHAT IT DOES NOT CHECK, said here and in the printed coverage (Rule 91): it does not run the two call sites or the two
// prompt builders. That the two sites call findPreGameBrief with the right id, and that the line is printed only when the
// text is non-empty, are read as text, and a text check is only that.
//
// `node scripts/check-debrief-pre-game-line.mjs`              check src/index.js
// `node scripts/check-debrief-pre-game-line.mjs --source F`    check another file
// `node scripts/check-debrief-pre-game-line.mjs --self-test`   the real source must pass and every mutant must be caught (Rule 90)
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const stripComments = (s) => s.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');

function functionBody(raw, header) {
  const start = raw.indexOf(header);
  if (start < 0 || raw.indexOf(header, start + 1) >= 0) return null;
  const end = raw.indexOf('\n}\n', start);
  return raw.slice(start, end + 2);
}

export function runChecks(raw) {
  const bad = [];
  const ok = (label, cond, detail = '') => { if (!cond) bad.push(label + (detail ? `\n    ${detail}` : '')); };
  const cov = { assertions: 0, games: 0, controls: 0, text: 0, log: [] };
  const eq = (label, got, want) => { cov.assertions++; if (got !== want) bad.push(`${label}\n    got : ${JSON.stringify(got)}\n    want: ${JSON.stringify(want)}`); };
  const txt = (label, cond, detail) => { cov.text++; ok(label, cond, detail); };

  const preBody = functionBody(raw, 'async function findPreGameBrief(env, id) {');
  ok('findPreGameBrief is in the source exactly once', preBody !== null);
  const oldBody = functionBody(raw, 'async function findBriefs(env, id) {');
  ok('findBriefs is in the source exactly once (the control needs it)', oldBody !== null);
  if (!preBody || !oldBody) return { bad, cov };
  const preCode = stripComments(preBody);

  const mPre = [...preCode.matchAll(/`(\s*SELECT brief_text FROM briefs[^`]*)`\s*\)\s*\.bind\(([^)]*)\)\s*\.first\(\)/g)];
  ok('findPreGameBrief has exactly one `SELECT brief_text FROM briefs` lookup', mPre.length === 1, `found ${mPre.length}`);
  if (mPre.length !== 1) return { bad, cov };
  const sql = mPre[0][1];
  const binds = mPre[0][2].split(',').map((x) => x.trim()).filter(Boolean);
  const placeholders = (sql.match(/\?/g) || []).length;
  ok('the bind list has one value per placeholder', placeholders === binds.length, `${placeholders} placeholders, ${binds.length} binds: ${binds.join(', ')}`);
  ok('the binds are the id, then the id inside % %', binds.length === 2 && binds[0] === 'id' && binds[1] === '`%${id}%`', binds.join(' | '));

  // the control: findBriefs' own game lookup, as written
  const mOld = [...stripComments(oldBody).matchAll(/`(\s*SELECT id, brief_type, brief_text[^`]*\bFROM briefs\s+WHERE game_id = \? OR id LIKE \?[^`]*)`\s*\)\s*\.bind\(([^)]*)\)\s*\.all\(\)/g)];
  ok('findBriefs has exactly one game lookup the control can run', mOld.length === 1, `found ${mOld.length}`);

  const ddl = raw.match(/`(\s*CREATE TABLE IF NOT EXISTS briefs \([^`]*\))`/)?.[1];
  ok('the briefs DDL is in the source', typeof ddl === 'string' && ddl.length > 0);
  if (!ddl || mOld.length !== 1 || placeholders !== binds.length) return { bad, cov };

  const db = new DatabaseSync(':memory:');
  db.exec(ddl);
  const add = db.prepare('INSERT INTO briefs (id, date, brief_type, game_id, brief_text, created_at) VALUES (?, ?, ?, ?, ?, ?)');
  const row = (id, type, gid, at, text = `text of ${id}`) => add.run(id, '2026-12-17', type, gid, text, at);

  // G1: the shape of 2026-12-17: pre_game written in the morning, live in the day, recap after the final
  row('pre_game_G1', 'pre_game', 'G1', '2026-12-17 10:01:00');
  row('game_live_G1', 'game_live', 'G1', '2026-12-17 10:02:00');
  row('game_recap_G1', 'game_recap', 'G1', '2026-12-17 22:00:00');
  // G2: a game with no pre_game row (the 20 repaired rows): the line must be absent, not a recap
  row('game_live_G2', 'game_live', 'G2', '2026-12-17 10:02:00');
  row('game_recap_G2', 'game_recap', 'G2', '2026-12-17 22:00:00');
  // G3: six rows match, pre_game the OLDEST (401879222): LIMIT 5 over findBriefs cuts it
  row('pre_game_EPL_G3', 'pre_game', 'G3', '2026-12-02 10:01:00');
  row('game_live_G3', 'game_live', 'G3', '2026-12-02 10:02:00');
  row('night_owl_2026-12-02_espn:G3', 'night_owl', 'espn:G3', '2026-12-02 19:37:00');
  row('game_recap_G3', 'game_recap', 'G3', '2026-12-02 21:30:00');
  row('night_owl_2026-12-03_espn:G3', 'night_owl', 'espn:G3', '2026-12-03 00:05:00');
  row('game_brief_EPL_G3', 'game_brief', 'EPL_2026-12-02_eG3', '2026-12-03 03:00:00');
  // G4: two pre_game rows for one game: the newest
  row('pre_game_G4_old', 'pre_game', 'G4', '2026-12-17 09:00:00');
  row('pre_game_G4_new', 'pre_game', 'G4', '2026-12-17 11:00:00');
  // G5: found by an id the row only CONTAINS (the internal archive id), its game_id being the bare ESPN id
  row('pre_game_EPL_2026-12-13_eG5', 'pre_game', 'G5', '2026-12-13 10:05:00');
  row('game_recap_epl_G5', 'game_recap', 'G5', '2026-12-13 16:00:00');
  // G6: found by game_id although its id does not contain the game id
  row('pre_game_oddid', 'pre_game', 'G6', '2026-12-17 10:00:00');
  // G7: only a later night_owl row mentions the game
  row('night_owl_2026-12-18_espn:G7', 'night_owl', 'espn:G7', '2026-12-18 00:05:00');
  cov.games = 7;

  const pre = (id) => db.prepare(sql).get(...binds.map((b) => (b === 'id' ? id : `%${id}%`)))?.brief_text ?? null;
  eq('G1 (pre_game, live, recap): the pre_game text, not the recap', pre('G1'), 'text of pre_game_G1');
  eq('G2 (live and recap only): no pre-game text at all, so the line is absent', pre('G2'), null);
  eq('G3 (six rows, pre_game the oldest): the pre_game text, which LIMIT 5 over findBriefs cuts', pre('G3'), 'text of pre_game_EPL_G3');
  eq('G4 (two pre_game rows): the newest', pre('G4'), 'text of pre_game_G4_new');
  eq('G5 looked up by the internal archive id the row id contains', pre('EPL_2026-12-13_eG5'), 'text of pre_game_EPL_2026-12-13_eG5');
  eq('G5 looked up by the bare id', pre('G5'), 'text of pre_game_EPL_2026-12-13_eG5');
  eq('G6 found by game_id though its id does not contain it', pre('G6'), 'text of pre_game_oddid');
  eq('G7 (only a night_owl row): no pre-game text', pre('G7'), null);
  eq('an unknown game finds nothing', pre('NOPE'), null);

  // control (Rule 90): findBriefs' lookup over the same rows returns the wrong row, so the fixtures can fail the old code
  const old = (id) => db.prepare(mOld[0][1]).all(...mOld[0][2].split(',').map((x) => x.trim()).filter(Boolean).map((b) => (b === 'id' ? id : `%${id}%`)));
  const control = (label, cond, detail) => { cov.controls++; ok(`CONTROL ${label}`, cond, detail); };
  const first = (id) => old(id)[0]?.id ?? null;
  cov.log.push(`old lookup, first row: G1 -> ${first('G1')}; G2 -> ${first('G2')}; G7 -> ${first('G7')}; G3 -> ${old('G3').length} rows, types ${old('G3').map((r) => r.brief_type).join('/')}`);
  cov.log.push(`new lookup:            G1 -> ${pre('G1')}; G2 -> ${pre('G2')}; G7 -> ${pre('G7')}; G3 -> ${pre('G3')}`);
  control('findBriefs()[0] for G1 is the recap, not the pre_game row', old('G1')[0]?.brief_type === 'game_recap', `got ${old('G1')[0]?.brief_type}`);
  control('findBriefs()[0] for G2 is a live or recap row, where the pre-game line should be absent', ['game_recap', 'game_live'].includes(old('G2')[0]?.brief_type), `got ${old('G2')[0]?.brief_type}`);
  control('findBriefs() for G3 returns five rows and the pre_game row is not among them', old('G3').length === 5 && !old('G3').some((r) => r.brief_type === 'pre_game'), `${old('G3').length} rows: ${old('G3').map((r) => r.brief_type).join(', ')}`);
  control('findBriefs()[0] for G7 is a night_owl row', old('G7')[0]?.brief_type === 'night_owl', `got ${old('G7')[0]?.brief_type}`);

  // text checks (limits stated in the header)
  const code = stripComments(raw);
  txt('the cron debrief block takes its pre-game text from findPreGameBrief(env, _archRow.id)',
    /\[\s*_gameRow\s*,\s*_preGameBrief\s*,\s*_seriesRow\s*\]\s*=\s*await Promise\.all\(\[\s*findGame\(env, _archRow\.id\),\s*findPreGameBrief\(env, _archRow\.id\),/.test(code));
  txt('/journalism/game-complete takes its pre-game text from findPreGameBrief(env, gameId)',
    /\[\s*gameRow\s*,\s*preGameBrief\s*,\s*seriesRow\s*\]\s*=\s*await Promise\.all\(\[\s*findGame\(env, gameId\),\s*findPreGameBrief\(env, gameId\),/.test(code));
  txt('no code path assigns pre_game_brief from gameBriefs[0]', !/pre[_]?[gG]ame[_]?[bB]rief\s*=\s*[^;\n]*gameBriefs/.test(code) && !/pre_game_brief:\s*[^,\n]*gameBriefs/.test(code));
  txt('the shared prompt builder prints the Pre-game line only when the text is non-empty',
    /if \(debriefCtx\.pre_game_brief\)\s*\n\s*lines\.push\(` Pre-game: \$\{debriefCtx\.pre_game_brief\}`\);/.test(code));
  txt('the cron debrief block prints the Pre-game line only when the text is non-empty',
    /if \(_dc\.pre_game_brief\)\s*_lines\.push\(` Pre-game: \$\{_dc\.pre_game_brief\}`\);/.test(code));
  return { bad, cov };
}

// Mutants of the source text. [name, [[anchor, replacement], ...]]. Every anchor must occur exactly once.
export const MUTANTS = [
  ['drop the brief_type filter', [[" AND brief_type = 'pre_game'\n         ORDER BY created_at DESC\n         LIMIT 1`", "\n         ORDER BY created_at DESC\n         LIMIT 1`"]]],
  ['filter on the recap type', [["AND brief_type = 'pre_game'\n         ORDER BY created_at DESC\n         LIMIT 1`", "AND brief_type = 'game_recap'\n         ORDER BY created_at DESC\n         LIMIT 1`"]]],
  ['oldest first, not newest', [['AND brief_type = \'pre_game\'\n         ORDER BY created_at DESC\n         LIMIT 1`', "AND brief_type = 'pre_game'\n         ORDER BY created_at ASC\n         LIMIT 1`"]]],
  ['drop the ORDER BY', [["AND brief_type = 'pre_game'\n         ORDER BY created_at DESC\n         LIMIT 1`", "AND brief_type = 'pre_game'\n         LIMIT 1`"]]],
  ['lose the id LIKE half', [['WHERE (game_id = ? OR id LIKE ?) AND brief_type = \'pre_game\'', "WHERE (game_id = ? OR game_id = ?) AND brief_type = 'pre_game'"]]],
  ['lose the game_id half', [['WHERE (game_id = ? OR id LIKE ?) AND brief_type = \'pre_game\'', "WHERE (id = ? OR id LIKE ?) AND brief_type = 'pre_game'"]]],
  ['swap the bind order', [['    ).bind(id, `%${id}%`).first();\n    return row?.brief_text ?? null;', '    ).bind(`%${id}%`, id).first();\n    return row?.brief_text ?? null;']]],
  ['the cron debrief block back on findBriefs', [['findPreGameBrief(env, _archRow.id),', 'findBriefs(env, _archRow.id),']]],
  ['game-complete back on findBriefs', [['findPreGameBrief(env, gameId),', 'findBriefs(env, gameId),']]],
  ['game-complete takes the first of gameBriefs again', [[
    'const [gameRow, preGameBrief, seriesRow] = await Promise.all([\n                                findGame(env, gameId),\n                                findPreGameBrief(env, gameId),',
    'const [gameRow, _pgb, seriesRow] = await Promise.all([\n                                findGame(env, gameId),\n                                findBriefs(env, gameId),'],
    ['                            if (gameRow) {\n                                let series_summary = null;', '                            if (gameRow) {\n                                const preGameBrief = _pgb?.gameBriefs?.[0]?.brief_text ?? null;\n                                let series_summary = null;']]],
  ['the shared builder prints the line without the guard', [['    if (debriefCtx.pre_game_brief)\n      lines.push(` Pre-game: ${debriefCtx.pre_game_brief}`);', '    lines.push(` Pre-game: ${debriefCtx.pre_game_brief}`);']]],
  ['the cron block prints the line without the guard', [['if (_dc.pre_game_brief)     _lines.push(` Pre-game: ${_dc.pre_game_brief}`);', '_lines.push(` Pre-game: ${_dc.pre_game_brief}`);']]],
];

export function applyMutant(raw, pairs) {
  let out = raw;
  for (const [a, b] of pairs) {
    const n = out.split(a).length - 1;
    if (n !== 1) throw new Error(`mutant anchor occurs ${n} times, not 1: ${JSON.stringify(a.slice(0, 70))}`);
    out = out.replace(a, () => b);
  }
  if (out === raw) throw new Error('mutant changed nothing');
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const argv = process.argv.slice(2);
  const src = argv.includes('--source') ? argv[argv.indexOf('--source') + 1] : 'src/index.js';
  const raw = readFileSync(src, 'utf8');
  if (argv.includes('--self-test')) {
    const real = runChecks(raw);
    let caught = 0;
    for (const [name, pairs] of MUTANTS) {
      const r = runChecks(applyMutant(raw, pairs));
      if (r.bad.length) { caught++; console.log(`  caught     ${name}`); } else console.log(`  NOT CAUGHT ${name}`);
    }
    console.log(`self-test: ${caught}/${MUTANTS.length} mutants caught; the real source ${real.bad.length ? 'FAILS' : 'passes'} its own checks`);
    if (real.bad.length) console.log(real.bad.map((b) => `  FAIL ${b}`).join('\n'));
    process.exit(caught === MUTANTS.length && !real.bad.length ? 0 : 1);
  }
  const { bad, cov } = runChecks(raw);
  console.log("the recap prompt's Pre-game line carries the game's own pre_game brief");
  if (bad.length) { console.log(bad.map((b) => `  FAIL ${b}`).join('\n')); process.exit(1); }
  console.log(`ok: ${cov.assertions} lookups on node:sqlite over ${cov.games} games (three-row, no pre_game, six rows with pre_game oldest, two pre_game, internal id, game_id only, night_owl only) + ${cov.controls} controls that the old lookup returns the wrong row + ${cov.text} text checks`);
  for (const l of cov.log) console.log(`  ${l}`);
  console.log('COVERAGE: findPreGameBrief\'s lookup and findBriefs\' lookup, executed; the two call sites and the two prompt builders are not run, so their wiring and the non-empty guard are read as text (Rule 91)');
}
