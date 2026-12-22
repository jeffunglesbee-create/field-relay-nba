#!/usr/bin/env node
// Mutation harness for home_team_id, away_team_id, and phase persistence (CLAUDE.md Rule 90).
// Breaks each rule in src/index.js on a temp copy beside src/index.js, runs
// scripts/check-team-identity-columns.mjs --source <mutant>, and requires every mutant to go red.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const MIN_ASSERTIONS = 13;
const dir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(dir, '..');
const REAL = path.join(root, 'src', 'index.js');
const MUT = path.join(root, 'src', '.mutant-team-identity-index.js');
const MODREAL = path.join(root, 'src', 'archive-finalize.js');
const MODMUT = path.join(root, 'src', '.mutant-team-identity-finalize.js');
const modSrc = fs.readFileSync(MODREAL, 'utf8');
const CHECK = path.join(dir, 'check-team-identity-columns.mjs');
const src = fs.readFileSync(REAL, 'utf8');

const M = (name, anchor, replacement) => ({ name, anchor, replacement });
const MUTANTS = [
  M('ensureTeamIdentityColumns not called in POST /archive/game', 'await ensureTeamIdentityColumns(env);', ''),
  M('ensureTeamIdentityColumns skips postseason_games', "for (const table of ['regular_season_games', 'postseason_games']) {\n    for (const col of ['home_team_id', 'away_team_id', 'phase']) {", "for (const table of ['regular_season_games']) {\n    for (const col of ['home_team_id', 'away_team_id', 'phase']) {"),
  M('ensureTeamIdentityColumns skips phase column', "for (const col of ['home_team_id', 'away_team_id', 'phase']) {", "for (const col of ['home_team_id', 'away_team_id']) {"),
  M('ensureTeamIdentityColumns uses bare empty catch', "catch (e) { console.warn(`[TEAM-IDENTITY] ${table}.${col}: ${e.message} (expected once the column exists)`); }", "catch (e) {}"),
  M('home_team_id blank string not normalized to null', "const homeTeamIdVal = home_team_id != null && String(home_team_id) !== '' ? String(home_team_id) : null;", "const homeTeamIdVal = home_team_id != null ? String(home_team_id) : null;"),
  M('phase whitespace not trimmed to null', "const phaseVal = typeof phase === 'string' && phase.trim() !== '' ? phase.trim() : null;", "const phaseVal = typeof phase === 'string' ? phase : null;"),
  M('regular ON CONFLICT overwrites home_team_id with null instead of COALESCE', "finalized_at  = COALESCE(finalized_at, excluded.finalized_at),\n                               home_team_id  = COALESCE(excluded.home_team_id, home_team_id),\n                               away_team_id  = COALESCE(excluded.away_team_id, away_team_id),\n                               phase         = COALESCE(excluded.phase, phase)`\n                        ).bind(\n                            id, sport, league || null", "finalized_at  = COALESCE(finalized_at, excluded.finalized_at),\n                               home_team_id  = excluded.home_team_id,\n                               away_team_id  = COALESCE(excluded.away_team_id, away_team_id),\n                               phase         = COALESCE(excluded.phase, phase)`\n                        ).bind(\n                            id, sport, league || null"),
  M('postseason ON CONFLICT overwrites phase with null instead of COALESCE', "finalized_at  = COALESCE(finalized_at, excluded.finalized_at),\n                               home_team_id  = COALESCE(excluded.home_team_id, home_team_id),\n                               away_team_id  = COALESCE(excluded.away_team_id, away_team_id),\n                               phase         = COALESCE(excluded.phase, phase)`\n                        ).bind(\n                            id, sport, series_key", "finalized_at  = COALESCE(finalized_at, excluded.finalized_at),\n                               home_team_id  = COALESCE(excluded.home_team_id, home_team_id),\n                               away_team_id  = COALESCE(excluded.away_team_id, away_team_id),\n                               phase         = excluded.phase`\n                        ).bind(\n                            id, sport, series_key"),
  M('ARCHIVE-CATCHUP drops team identity fields', "            date: dateKey,\n            home: gm.home,\n            away: gm.away,\n            home_team_id: gm.homeTeamId || null,\n            away_team_id: gm.awayTeamId || null,\n            phase: gm.phase || null,\n            note: gm.note || null,\n            home_score: gm.homeScore,", "            date: dateKey,\n            home: gm.home,\n            away: gm.away,\n            note: gm.note || null,\n            home_score: gm.homeScore,"),
  M('ARCHIVE-SEED drops team identity fields', "            date: dateKey,\n            home: gm.home,\n            away: gm.away,\n            home_team_id: gm.homeTeamId || null,\n            away_team_id: gm.awayTeamId || null,\n            phase: gm.phase || null,\n            note: gm.note || null,\n            venue: gm.venue,", "            date: dateKey,\n            home: gm.home,\n            away: gm.away,\n            note: gm.note || null,\n            venue: gm.venue,"),
  { name: 'the yesterday sweep body drops team identity fields', module: true, anchor: "        date: day,\n        home: gm.home,\n        away: gm.away,\n        home_team_id: gm.homeTeamId || null,\n        away_team_id: gm.awayTeamId || null,\n        phase: gm.phase || null,\n        note:", replacement: "        date: day,\n        home: gm.home,\n        away: gm.away,\n        note:" },
  { name: 'the yesterday sweep collector drops team identity fields', module: true, anchor: "            homeTeamId: idOf(home),\n            awayTeamId: idOf(away),\n            phase:", replacement: "            phase:" },
];

function runWith(text, modText) {
  fs.writeFileSync(MUT, text);
  if (modText !== undefined) fs.writeFileSync(MODMUT, modText);
  const parse = spawnSync(process.execPath, ['--check', MUT], { encoding: 'utf8' });
  if (parse.status !== 0) return { invalid: true, detail: (parse.stderr || '').split('\n').slice(0, 3).join(' | ') };
  const r = spawnSync(process.execPath, [CHECK, '--source', MUT, ...(modText !== undefined ? ['--module', MODMUT] : [])], { cwd: root, encoding: 'utf8', timeout: 60000 });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
}

let bad = 0;
const problems = [];
try {
  const clean = runWith(src);
  const m = clean.invalid ? null : /^ok (\d+) assertions/m.exec(clean.out);
  if (clean.invalid || clean.status !== 0 || m === null || Number(m[1]) < MIN_ASSERTIONS) {
    bad++;
    problems.push(`CONTROL unmodified copy did not pass with at least ${MIN_ASSERTIONS} assertions: ${clean.invalid ? clean.detail : clean.out.slice(0, 400)}`);
  }
  let caught = 0;
  for (const mu of MUTANTS) {
    const base = mu.module ? modSrc : src;
    const count = base.split(mu.anchor).length - 1;
    if (count !== 1) { console.error(`ANCHOR for "${mu.name}" occurs ${count} times, not once`); process.exitCode = 2; throw new Error('anchor'); }
    const mutated = base.replace(mu.anchor, () => mu.replacement);
    if (mutated === base) { console.error(`mutant "${mu.name}" did not change the text`); process.exitCode = 2; throw new Error('noop'); }
    const r = mu.module ? runWith(src, mutated) : runWith(mutated);
    if (r.invalid) { console.error(`mutant "${mu.name}" does not parse: ${r.detail}`); process.exitCode = 2; throw new Error('parse'); }
    if (r.status !== 0) { caught++; console.log(`CAUGHT   ${mu.name}`); }
    else { bad++; problems.push(`NOT CAUGHT ${mu.name}`); console.log(`NOT CAUGHT ${mu.name}`); }
  }
  console.log(`\n${caught} of ${MUTANTS.length} mutations caught; control ${clean.status === 0 ? 'ok' : 'FAILED'}; ${MIN_ASSERTIONS} assertions required of the clean copy`);
} catch (e) {
  if (process.exitCode !== 2) { console.error(e && e.stack ? e.stack : e); process.exitCode = 1; }
} finally {
  try { fs.unlinkSync(MUT); } catch (e) { console.warn(`cleanup skipped: ${e.message}`); }
  try { fs.unlinkSync(MODMUT); } catch (e) { /* only written by the module mutants */ }
}
if (bad) { console.log(problems.join('\n')); process.exitCode = 1; }
