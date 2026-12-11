#!/usr/bin/env node
// Rule 90 for check 17 of verify-staged-items (the staged CFB seeder note, docs/CC-CMD-2026-12-03-cross-sport-relay-plan.md item 5): each mutation breaks one clause of cfbSeederNote /
// CFB_NOTE_LABELLED_DAYS (scripts/staged-verdicts.mjs) or of the executor block (scripts/verify-staged-items.mjs), and scripts/staged-verdicts-check.mjs must go red on a line naming cfb_seeder_note.
// A check that has only ever passed has proven nothing. Each mutation asserts its anchor is unique and applied before reporting a result (NOT CAUGHT with nothing mutated is worse than no test).
// A crash or a timeout is BROKE, not CAUGHT: an assertion about this check must have fired. Mutates in place and restores; needs both files' changes staged or committed.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';

const V = 'scripts/staged-verdicts.mjs', X = 'scripts/verify-staged-items.mjs', CHECK = 'scripts/staged-verdicts-check.mjs', ID = 'cfb_seeder_note';
for (const f of [V, X, CHECK]) if (spawnSync('git', ['diff', '--quiet', '--', f]).status !== 0) { console.log(`FAIL — ${f} has unstaged changes; restoring would lose them.`); process.exit(1); }
if (spawnSync('node', [CHECK], { stdio: 'ignore' }).status !== 0) { console.log(`FAIL — ${CHECK} is already red on clean source.`); process.exit(1); }
console.log(`baseline: ${CHECK} passes on clean source\n`);

const M = [
  // the verdict
  ['V1 labelled rows with no note are not a failure', V, 'return labelledRows > 0 && labelledWithNote === 0 ? ', 'return false ? ', 'a seeder that writes no note reads as waiting'],
  // V2 (PASS relaxed from `labelledWithNote > 0` to `labelledRows > 0`) was written and SURVIVED, and is provably equivalent: the FAIL branch before it already returns whenever labelledRows > 0 && labelledWithNote === 0,
  // so the PASS branch is reached with labelledRows > 0 only when labelledWithNote > 0. Removed rather than listed as caught; V1 and V3 cover the two branches around it.
  ['V2 PASS needs every labelled row noted', V, ': labelledWithNote > 0 ? `PASS', ': labelledWithNote === labelledRows && labelledRows > 0 ? `PASS', 'ESPN labels one of the two 2026-12-12 events, so a day with one noted row never passes'],
  ['V4 nothing created is PASS', V, 'sinceRows === 0 ? `PENDING', 'sinceRows === 0 ? `PASS', 'a deploy nobody has exercised reads as verified'],
  ['V5 an ordinary Saturday is FAIL', V, ": `PENDING — ${sinceRows} CFB row(s) created since the deploy, none on a labelled day", ": `FAIL — ${sinceRows} CFB row(s) created since the deploy, none on a labelled day", 'the first regular-season Saturday turns the check red'],
  ['V6 a count that is NaN is accepted', V, '!counts.every((n) => Number.isInteger(n) && n >= 0) || ', '', 'a D1 answer that is not a count is judged as one'],
  ['V7 a negative count is accepted', V, 'Number.isInteger(n) && n >= 0', 'Number.isInteger(n)', 'a count below zero is judged as one'],
  ['V8 labelled rows above the rows created are accepted', V, 'labelledRows > sinceRows || ', '', 'a payload that contradicts itself is judged'],
  ['V9 noted rows above the labelled rows are accepted', V, ' || labelledWithNote > labelledRows)', ')', 'a payload that contradicts itself is judged'],
  ['V10 a malformed payload is PENDING, not FAIL', V, "return `FAIL — the three CFB counts were not read as counts", "return `PENDING — the three CFB counts were not read as counts", 'a broken contract between the executor and the verdict reads as waiting'],
  ['V11 the first labelled day moves', V, "['2026-12-05', '2026-12-12', '2026-12-19']", "['2026-12-06', '2026-12-12', '2026-12-19']", 'a labelled day that drifted'],
  ['V12 the negative control no longer fails', V, 'cfbSeederNote.mustFailOn = { sinceRows: 5, labelledRows: 5, labelledWithNote: 0 }', 'cfbSeederNote.mustFailOn = { sinceRows: 5, labelledRows: 5, labelledWithNote: 5 }', 'a verdict that passes its own negative control'],
  ['V13 the verdict is not registered', V, '  cfb_seeder_note: cfbSeederNote,\n', '', 'a verdict nobody runs'],
  // the executor
  ['E1 the postseason table is read instead', X, 'FROM regular_season_games WHERE sport = ?1 AND created_at', 'FROM postseason_games WHERE sport = ?1 AND created_at', 'every CFB row is missed'],
  ['E2 the baseline is not applied', X, "AND created_at > ?${days.length + 2}`", "AND created_at > ''`", 'rows seeded before the deploy testify about it'],
  ['E3 the sport is matched with LIKE', X, 'FROM regular_season_games WHERE sport = ?1 AND created_at', 'FROM regular_season_games WHERE sport LIKE ?1 AND created_at', 'CFB-prefixed labels are counted'],
  ['E4 the note is not tested', X, "AND note IS NOT NULL AND note <> ''), 0) AS labelled_with_note", "), 0) AS labelled_with_note", 'every labelled-day row counts as noted'],
  ['E5 an empty note counts as a note', X, "AND note IS NOT NULL AND note <> ''), 0) AS labelled_with_note", "AND note IS NOT NULL), 0) AS labelled_with_note", 'a row with an empty-string note passes'],
  ['E6 the labelled count ignores the day', X, "COALESCE(SUM(date IN (${marks})), 0) AS labelled_rows", "COALESCE(SUM(1), 0) AS labelled_rows", 'every row counts as being on a labelled day'],
  ['E7 the verdict is bypassed', X, 'status: cfbSeederNote(counts),', "status: 'PASS',", 'the manifest says PASS whatever the archive holds'],
  ['E8 the check count is not raised', X, 'const EXPECTED_CHECKS = 20;', 'const EXPECTED_CHECKS = 19;', 'all_passed can be true with check 20 unaccounted for'],
  ['E9 the baseline moves earlier', X, "const T_CFB_NOTE_DEPLOY  = '2026-12-03 19:31:56';", "const T_CFB_NOTE_DEPLOY  = '2026-11-27 00:00:00';", 'rows seeded before the deploy count as evidence for it'],
  ['E10 only two of the three days are bound', X, "['CFB', ...days, T_CFB_NOTE_DEPLOY],", "['CFB', ...days.slice(0, 2), T_CFB_NOTE_DEPLOY],", 'the third labelled day is never counted'],
  ['E11 a failed read is PASS', X, "status: `PENDING — could not read: ${String(e.message || e).slice(0, 120)}`,\n    });\n}\n\n// ── Check 18", "status: `PASS — could not read: ${String(e.message || e).slice(0, 120)}`,\n    });\n}\n\n// ── Check 18", 'a read that failed reads as verified'],
  ['E12 a read with no row reads as zero rows', X, 'const counts = { sinceRows: Number(r?.since_rows), labelledRows: Number(r?.labelled_rows), labelledWithNote: Number(r?.labelled_with_note) };', 'const counts = { sinceRows: Number(r?.since_rows ?? 0), labelledRows: Number(r?.labelled_rows ?? 0), labelledWithNote: Number(r?.labelled_with_note ?? 0) };', 'no answer at all reads as nothing created, which is PENDING and not a broken read'],
];

let caught = 0, ran = 0;
for (const [name, file, anchor, replace, why] of M) {
  const src = fs.readFileSync(file, 'utf8');
  const hits = src.split(anchor).length - 1;
  if (hits !== 1) { console.log(`FAIL       ${name}\n            anchor matched ${hits} times in ${file}, expected 1 - NOTHING MUTATED.`); continue; }
  if (anchor === replace) { console.log(`FAIL       ${name}\n            replacement equals the anchor - NOTHING MUTATED.`); continue; }
  ran++;
  fs.writeFileSync(file, src.replace(anchor, () => replace));
  const run = spawnSync('node', [CHECK], { encoding: 'utf8', timeout: 60000 });
  fs.writeFileSync(file, src);
  const fails = String(run.stdout ?? '').split('\n').filter((l) => /^\s*FAIL\s/.test(l) && l.includes(ID));
  const red = run.status !== 0 && fails.length > 0;
  console.log(`${red ? 'CAUGHT    ' : run.status !== 0 ? 'BROKE     ' : 'NOT CAUGHT'} ${name}\n            (${why})${red ? `\n            <- ${fails[0].trim().slice(0, 140)}` : ''}`);
  if (red) caught++;
}
console.log(`\n${caught} of ${M.length} mutations caught (${ran} applied).`);
process.exit(caught === M.length ? 0 : 1);
