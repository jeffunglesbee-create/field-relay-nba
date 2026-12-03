#!/usr/bin/env node
/**
 * Rule 90 for scripts/check-cbb-archive-sql.mjs (node:sqlite, Node 22).
 *
 * Each mutation changes ONE thing in a copy of src/cbb-archive.js (src/ is copied whole into a directory of its own, and the check is aimed at that copy through ARCH_MODULE) and the check must go
 * red for every one. A mutant counts as CAUGHT only when an assertion failed ("N of M passed." with N < M and a FAIL line): a crash or a timeout proves nothing about what the check asserts and is reported
 * as a harness error. A mutation whose anchor is missing or not unique applies NOTHING, so it fails the harness by name instead of passing quietly (the 2026-09-05 harness printed NOT CAUGHT with no
 * mutation applied, which is worse than no test). These are the SQL and DDL mutants: the ones only an ENGINE can see, because the deploy gate's check records the statements and never runs them. The
 * planner's own mutants are in scripts/mutate-cbbd-proxy.mjs.
 *
 * NO MUTANT IS LISTED AS EQUIVALENT. One that looks like it is (CHUNK, the held-read size) is not a mutant of this check at all: SQLite binds up to 32,766 values, D1 100, so the engine cannot tell 90 from
 * 200 and the deploy gate's check (which records the statement) is the one that holds it.
 */
import { readFileSync, writeFileSync, rmSync, mkdirSync, readdirSync, copyFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';

const born = [];
process.on('exit', () => { for (const p of born) rmSync(p, { force: true, recursive: true }); });
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(130));

const tree = (text) => {
  const dir = join('src', `.mutant-sql-tree-${Math.random().toString(36).slice(2, 8)}`);
  mkdirSync(dir); born.push(dir);
  for (const f of readdirSync('src')) if (f.endsWith('.js')) copyFileSync(join('src', f), join(dir, f));
  if (text !== null) writeFileSync(join(dir, 'cbb-archive.js'), text);
  return resolve(dir, 'index.js');
};
let lastErr = '';
const run = (env) => {
  let out = '', code = 0;
  lastErr = '';
  try { out = execFileSync(process.execPath, ['--no-warnings', 'scripts/check-cbb-archive-sql.mjs'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 120000, env: { ...process.env, ...env } }); }
  catch (e) { out = String(e.stdout === undefined ? '' : e.stdout); code = e.status === undefined || e.status === null ? 1 : e.status; lastErr = String(e.stderr || '').trim().split('\n').filter(Boolean).slice(-3).join(' | ').slice(0, 300); }
  const m = /^(\d+) of (\d+) passed\.$/m.exec(out);
  if (code === 0) return m && m[1] === m[2] ? 'pass' : 'error';
  return m && Number(m[1]) < Number(m[2]) && /^FAIL  /m.test(out) ? 'red' : 'error';
};
if (run({}) !== 'pass') { console.log('FAIL: the check is already red on clean source.'); process.exit(1); }
if (run({ ARCH_MODULE: tree(null) }) !== 'pass') { console.log('FAIL: an UNMUTATED copy at the mutant location is red, so no verdict below would mean anything.'); process.exit(1); }
console.log('baseline: the check passes on current source and on an unmutated copy at the mutant location\n');

const SRC = readFileSync('src/cbb-archive.js', 'utf8');
const M = [
  ['ON CONFLICT is keyed on the id, not the ESPN event id', 'ON CONFLICT(espn_event_id) DO UPDATE SET', 'ON CONFLICT(id) DO UPDATE SET'],
  ['the ESPN event id is not the primary key', 'espn_event_id TEXT NOT NULL PRIMARY KEY,', 'espn_event_id TEXT NOT NULL,'],
  ['the date index is not made', "  `CREATE INDEX IF NOT EXISTS idx_${CBB_TABLE}_date ON ${CBB_TABLE}(date)`,\n", ''],
  ['created_at has no default', "created_at TEXT DEFAULT (datetime('now')),", 'created_at TEXT,'],
  ['a venue not sent erases the held one', 'venue         = COALESCE(excluded.venue, venue),', 'venue         = excluded.venue,'],
  ['a broadcaster not sent erases the held one', 'streams       = COALESCE(excluded.streams, streams),', 'streams       = excluded.streams,'],
  ['a season slug not sent erases the held one', 'phase         = COALESCE(excluded.phase, phase),', 'phase         = excluded.phase,'],
  ['a tip time not sent erases the held one', 'start_time    = COALESCE(excluded.start_time, start_time),', 'start_time    = excluded.start_time,'],
  ['a home team id not sent erases the held one', 'home_team_id  = COALESCE(excluded.home_team_id, home_team_id),', 'home_team_id  = excluded.home_team_id,'],
  ['an away team id not sent erases the held one', 'away_team_id  = COALESCE(excluded.away_team_id, away_team_id),', 'away_team_id  = excluded.away_team_id,'],
  ['a home score not sent erases the held one', 'home_score    = COALESCE(excluded.home_score, home_score),', 'home_score    = excluded.home_score,'],
  ['an away score not sent erases the held one', 'away_score    = COALESCE(excluded.away_score, away_score),', 'away_score    = excluded.away_score,'],
  ['the finalized stamp is overwritten by a later write', 'finalized_at  = COALESCE(finalized_at, excluded.finalized_at)', 'finalized_at  = excluded.finalized_at'],
  ['the finalized stamp is never made', "CASE WHEN ? IS NOT NULL THEN datetime('now') ELSE NULL END", 'NULL'],
  ['every row gets a finalized stamp', "CASE WHEN ? IS NOT NULL THEN datetime('now') ELSE NULL END", "datetime('now')"],
  ['the id does not follow a moved game', '  id            = excluded.id,\n', ''],
  ['the date does not follow a moved game', '  date          = excluded.date,\n', ''],
  ['the home name does not follow the event', '  home          = excluded.home,\n', ''],
  ['the away name does not follow the event', '  away          = excluded.away,\n', ''],
  ['the delete has no score guard', 'WHERE espn_event_id = ? AND home_score IS NULL`;', 'WHERE espn_event_id = ?`;'],
  ['the delete removes only scored rows', 'AND home_score IS NULL`;', 'AND home_score IS NOT NULL`;'],
  ['the held-rows read does not ask for the score', 'espn_event_id, id, date, home, away, home_team_id, away_team_id, home_score, venue, streams, phase, start_time', 'espn_event_id, id, date, home, away, home_team_id, away_team_id, venue, streams, phase, start_time'],
  ['the held-rows read does not ask for the date', "'espn_event_id, id, date, home, away,", "'espn_event_id, id, home, away,"],
  ['the day read is not in tip order', 'ORDER BY start_time, espn_event_id', 'ORDER BY espn_event_id'],
  ['the day read ignores the day', 'WHERE date = ? ORDER BY', 'WHERE ? IS NOT NULL ORDER BY'],
  // 2026-12-03, the `note` column (docs/CC-CMD-2026-12-03-cross-sport-relay-plan.md item 5)
  ['a note not sent erases the held one', 'note          = COALESCE(excluded.note, note),', 'note          = excluded.note,'],
  ['the upsert never writes the note', 'r.note ?? null, r.home_score];', 'null, r.home_score];'],
  ['a row with no note key throws on bind (undefined is bound)', 'r.note ?? null, r.home_score];', 'r.note, r.home_score];'],
  ['the migration is never run', 'for (const sql of CBB_MIGRATIONS) {', 'for (const sql of []) {'],
  ['the migration swallows every error, not only a duplicate column', 'if (!/duplicate column/i.test(String(e && e.message))) throw e;', ''],
  ['the migration adds the column under another name', 'ADD COLUMN note TEXT', 'ADD COLUMN notes TEXT'],
  ['a failed migration still marks the table ready', "    try { await db.prepare(sql).run(); }\n    catch (e) { if (!/duplicate column/i.test(String(e && e.message))) throw e; }\n  }\n  ready.add(db);", "    try { await db.prepare(sql).run(); }\n    catch (e) { ready.add(db); if (!/duplicate column/i.test(String(e && e.message))) throw e; }\n  }\n  ready.add(db);"],
  ['a changed note on an unscored row is not a change', "'start_time', 'note'];", "'start_time'];"],
  ['the held-rows read does not ask for the note', 'phase, start_time, note\';', 'phase, start_time\';'],
  ['the row takes no note from ESPN', 'note: headlineNote(comp),', 'note: null,'],
];
let caught = 0, survived = 0, errors = 0, notApplied = 0;
for (const [label, anchor, to] of M) {
  const n = SRC.split(anchor).length - 1;
  if (n !== 1) { notApplied++; console.log(`NOT APPLIED  ${label}  (anchor found ${n} times; a mutation that changes nothing proves nothing)`); continue; }
  const mutated = SRC.replace(anchor, () => to);
  if (mutated === SRC) { notApplied++; console.log(`NOT APPLIED  ${label}  (replacement equals the anchor)`); continue; }
  const v = run({ ARCH_MODULE: tree(mutated) });
  if (v === 'red') { caught++; console.log(`CAUGHT       ${label}`); }
  else if (v === 'pass') { survived++; console.log(`NOT CAUGHT   ${label}`); }
  else { errors++; console.log(`HARNESS ERR  ${label}  (the check crashed or timed out: that is not a catch) ${lastErr}`); }
}
console.log(`\n${M.length} mutations: ${caught} caught, ${survived} survived, ${errors} harness errors, ${notApplied} not applied`);
process.exit(survived === 0 && errors === 0 && notApplied === 0 ? 0 : 1);
