#!/usr/bin/env node
// The KV sweep refreshes only the row type it writes, and never the pre_game row.
// docs/CC-CMD-2026-12-17-sweep-overwrites-pre-game-row.md (built on CC-CMD-2026-07-16-sweep-kv-briefs-id-mismatch.md).
//
// THE DEFECT. sweepKVBriefs finds the row to refresh with a lookup by game_id. The lookup had no brief_type and no
// ORDER BY, and a game has up to three rows that share game_id (pre_game, game_live, game_recap), so it took whichever
// D1 returned first: the oldest, the pre_game row. The upsert's DO UPDATE then wrote the KV brief text over it. Read on
// 2026-12-17: 20 of 20 games with a recap row had a pre_game row whose text and context_hash were the recap's, and the
// original pre-game brief was lost from D1.
//
// WHAT THIS CHECKS, by running the statement and not by reading it (Rule 89): the lookup is taken out of
// sweepKVBriefs as written, executed on a real SQL engine (node:sqlite) against the briefs DDL taken from the same
// file, on fixtures with the three-row shape, and must return the row of the type being swept, the other live/recap
// row when that type has none, nothing when only a pre_game row (or an unrelated type) exists, a prefixed game_id, and
// the newest of two. The bind list is read against the placeholders and bound by name to the values the sweep has.
//
// WHAT IT DOES NOT CHECK, said here and in the printed coverage (Rule 91): it does not run sweepKVBriefs. The
// function's D1, KV and ESPN-finality dependencies are not stood up, so the surrounding control flow (that
// `_sweepType` is computed first, that the upsert writes only `_sweepType`) is read as text, and a text check is only that.
//
// `node scripts/check-sweep-row-type.mjs`              check src/index.js
// `node scripts/check-sweep-row-type.mjs --source F`    check another file (the mutation harness below uses it)
// `node scripts/check-sweep-row-type.mjs --self-test`   the real source must pass and every mutant must be caught (Rule 90)
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

export function runChecks(raw) {
  const bad = [];
  const ok = (label, cond, detail = '') => { if (!cond) bad.push(label + (detail ? `\n    ${detail}` : '')); };
  const cov = { assertions: 0, games: 0 };
  const eq = (label, got, want) => { cov.assertions++; if (got !== want) bad.push(`${label}\n    got : ${JSON.stringify(got)}\n    want: ${JSON.stringify(want)}`); };

  const start = raw.indexOf('async function sweepKVBriefs(env) {');
  ok('sweepKVBriefs is in the source exactly once', start >= 0 && raw.indexOf('async function sweepKVBriefs(env) {', start + 1) < 0);
  if (start < 0) return { bad, cov };
  const end = raw.indexOf('\n}\n', start);
  const body = raw.slice(start, end + 2);
  const code = body.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');

  // the lookup, as written: SELECT id FROM briefs ... .bind(...).first()
  const re = /`(\s*SELECT id FROM briefs[^`]*)`\s*\)\s*\.bind\(([^)]*)\)\s*\.first\(\)/g;
  const found = [...code.matchAll(re)];
  ok('the sweep has exactly one `SELECT id FROM briefs` lookup', found.length === 1, `found ${found.length}`);
  if (found.length !== 1) return { bad, cov };
  const sql = found[0][1];
  const binds = found[0][2].split(',').map((x) => x.trim()).filter(Boolean);
  const placeholders = (sql.match(/\?/g) || []).length;
  ok('the bind list has one name per placeholder', placeholders === binds.length, `${placeholders} placeholders, ${binds.length} binds: ${binds.join(', ')}`);
  ok('every bound name is one the sweep has in scope (gameId, _sweepType)', binds.every((b) => b === 'gameId' || b === '_sweepType'), binds.join(', '));

  const ddl = raw.match(/`(\s*CREATE TABLE IF NOT EXISTS briefs \([^`]*\))`/)?.[1];
  ok('the briefs DDL is in the source', typeof ddl === 'string' && ddl.length > 0);
  if (!ddl || placeholders !== binds.length) return { bad, cov };

  const db = new DatabaseSync(':memory:');
  db.exec(ddl);
  const add = db.prepare('INSERT INTO briefs (id, date, brief_type, game_id, brief_text, created_at) VALUES (?, ?, ?, ?, ?, ?)');
  const row = (id, type, gid, at) => add.run(id, '2026-12-17', type, gid, `text of ${id}`, at);
  // G1: the shape that lost 20 pre-game briefs: oldest is pre_game, then live, then recap
  row('pre_game_G1', 'pre_game', 'G1', '2026-12-17 10:01:00');
  row('game_live_G1', 'game_live', 'G1', '2026-12-17 10:02:00');
  row('game_recap_G1', 'game_recap', 'G1', '2026-12-17 22:00:00');
  // G2: a pre_game row and a row of a type the sweep never writes
  row('pre_game_G2', 'pre_game', 'G2', '2026-12-17 10:01:00');
  row('night_owl_G2', 'night_owl', 'G2', '2026-12-17 10:03:00');
  // G3: only a pre_game row (a game the consumer has not written a live row for yet)
  row('pre_game_G3', 'pre_game', 'G3', '2026-12-17 10:01:00');
  // G4: a source-prefixed game_id, a pre_game row older than the live row
  row('pre_game_G4', 'pre_game', 'espn:G4', '2026-12-17 10:01:00');
  row('game_live_G4', 'game_live', 'espn:G4', '2026-12-17 10:02:00');
  // G5: two live rows for one game, the later one must win
  row('game_live_G5_old', 'game_live', 'G5', '2026-12-17 10:02:00');
  row('game_live_G5_new', 'game_live', 'G5', '2026-12-17 21:00:00');
  // G6: a game that has just gone final: pre_game and live exist, no recap yet
  row('pre_game_G6', 'pre_game', 'G6', '2026-12-17 10:01:00');
  row('game_live_G6', 'game_live', 'G6', '2026-12-17 10:02:00');
  cov.games = 6;

  const lookup = (gameId, sweepType) => {
    const vals = binds.map((b) => (b === 'gameId' ? gameId : sweepType));
    return db.prepare(sql).get(...vals)?.id ?? null;
  };
  eq('G1 swept as a recap refreshes the recap row, not the oldest (pre_game) row', lookup('G1', 'game_recap'), 'game_recap_G1');
  eq('G1 swept as live refreshes the live row', lookup('G1', 'game_live'), 'game_live_G1');
  eq('G2 (pre_game and night_owl): nothing the sweep may refresh, recap', lookup('G2', 'game_recap'), null);
  eq('G2 (pre_game and night_owl): nothing the sweep may refresh, live', lookup('G2', 'game_live'), null);
  eq('G3 (only a pre_game row): nothing, so the sweep inserts a fresh row instead', lookup('G3', 'game_live'), null);
  eq('G4 found by its bare id through the source prefix, and not the pre_game row', lookup('G4', 'game_live'), 'game_live_G4');
  eq('G5 two live rows: the newest', lookup('G5', 'game_live'), 'game_live_G5_new');
  eq('G6 just final, no recap row yet: the live row is refreshed, never the pre_game row', lookup('G6', 'game_recap'), 'game_live_G6');
  eq('an unknown game finds nothing', lookup('NOPE', 'game_live'), null);

  // text checks (limits stated in the header): the type is known before the lookup, and the upsert writes it
  const iType = code.indexOf('const _sweepType');
  const iLookup = code.indexOf(found[0][0]);
  ok('`_sweepType` is assigned before the lookup that binds it', iType >= 0 && iType < iLookup);
  ok('the upsert binds `_sweepType` as brief_type and no other literal type', /sweepDate,\s*_sweepType,/.test(code));
  ok("the sweep never names 'pre_game' in code (comments stripped)", !/pre_game/.test(code));
  return { bad, cov };
}

// Mutants of the source text. [name, [[anchor, replacement], ...]]. Every anchor must occur exactly once.
export const MUTANTS = [
  ['drop the brief_type filter', [["              AND brief_type IN ('game_live', 'game_recap')\n", '']]],
  ['add pre_game back to the allowed types', [["brief_type IN ('game_live', 'game_recap')", "brief_type IN ('game_live', 'game_recap', 'pre_game')"]]],
  ['allow only live rows', [["brief_type IN ('game_live', 'game_recap')", "brief_type IN ('game_live')"]]],
  ['drop the ORDER BY', [["            ORDER BY (brief_type = ?) DESC, created_at DESC\n", ''], ['.bind(gameId, gameId, _sweepType).first()', '.bind(gameId, gameId).first()']]],
  ['invert the type preference', [['(brief_type = ?) DESC', '(brief_type != ?) DESC']]],
  ['oldest first, not newest', [['created_at DESC\n            LIMIT 1', 'created_at ASC\n            LIMIT 1']]],
  ['swap the bind order', [['.bind(gameId, gameId, _sweepType).first()', '.bind(_sweepType, gameId, gameId).first()']]],
  ['lose the prefixed-id match', [["(game_id = ? OR game_id LIKE '%:' || ?)", '(game_id = ? OR game_id = ?)']]],
  ['the original lookup, restored', [[
    "          `SELECT id FROM briefs\n            WHERE (game_id = ? OR game_id LIKE '%:' || ?)\n              AND brief_type IN ('game_live', 'game_recap')\n            ORDER BY (brief_type = ?) DESC, created_at DESC\n            LIMIT 1`\n        ).bind(gameId, gameId, _sweepType).first();",
    "          `SELECT id FROM briefs WHERE game_id = ? OR game_id LIKE '%:' || ? LIMIT 1`\n        ).bind(gameId, gameId).first();"]]],
  ['compute the type after the lookup', [
    ["      const _sweepFinal = await isGameFinalByEventId(env, gameId);\n      const _sweepType  = gameBriefTypeForFinality(_sweepFinal);\n      let existingId = null;", '      let existingId = null;'],
    ['      const briefId = existingId ||', '      const _sweepFinal = await isGameFinalByEventId(env, gameId);\n      const _sweepType  = gameBriefTypeForFinality(_sweepFinal);\n      const briefId = existingId ||']]],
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
  console.log('the KV sweep refreshes only the row type it writes');
  if (bad.length) { console.log(bad.map((b) => `  FAIL ${b}`).join('\n')); process.exit(1); }
  console.log(`ok: ${cov.assertions} lookups on node:sqlite over ${cov.games} games (three-row, non-sweep type, pre_game only, prefixed id, two live, just-final) + 5 text checks`);
  console.log('COVERAGE: the lookup statement of sweepKVBriefs, executed; sweepKVBriefs itself is not run, so its control flow is read as text (Rule 91)');
}
