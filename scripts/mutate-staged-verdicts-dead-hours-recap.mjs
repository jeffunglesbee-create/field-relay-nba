#!/usr/bin/env node
// Rule 90 for check 22 of verify-staged-items (the dead-hours recap claim, docs/CC-CMD-2026-07-16-dead-hours-bypass.md): each mutation breaks one clause of deadHoursRecapPayload / deadHoursRecap
// (scripts/staged-verdicts.mjs), of the executor block (scripts/verify-staged-items.mjs), of the claim's tag or of the deploy step, and scripts/staged-verdicts-check.mjs must go red on a line naming
// dead_hours_recap_catchup. A check that has only ever passed has proven nothing. Each mutation asserts its anchor is unique and applied before reporting a result (NOT CAUGHT with nothing mutated is
// worse than no test). A crash or a timeout is BROKE, not CAUGHT: an assertion about this check must have fired. Mutates in place and restores; needs the files' changes staged or committed.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';

const V = 'scripts/staged-verdicts.mjs', X = 'scripts/verify-staged-items.mjs', CHECK = 'scripts/staged-verdicts-check.mjs', ID = 'dead_hours_recap_catchup';
const D = 'docs/CC-CMD-2026-07-16-dead-hours-bypass.md', W = '.github/workflows/deploy.yml';
for (const f of [V, X, CHECK, D, W]) if (spawnSync('git', ['diff', '--quiet', '--', f]).status !== 0) { console.log(`FAIL — ${f} has unstaged changes; restoring would lose them.`); process.exit(1); }
if (spawnSync('node', [CHECK], { stdio: 'ignore' }).status !== 0) { console.log(`FAIL — ${CHECK} is already red on clean source.`); process.exit(1); }
console.log(`baseline: ${CHECK} passes on clean source\n`);

const M = [
  // the payload builder
  ['B1 the start moves back before the deploy', V, "DEAD_HOURS_RECAP_SINCE = '2026-12-24 03:00:00'", "DEAD_HOURS_RECAP_SINCE = '2026-12-23 03:00:00'", 'the two recaps of the old behaviour would fail the claim'],
  ['B2 the band runs to 10:00', V, "DEAD_HOURS_RECAP_BAND = ['03:00:00', '09:30:00']", "DEAD_HOURS_RECAP_BAND = ['03:00:00', '10:00:00']", 'a final only the 10:00 tick could ask for is called a miss'],
  ['B3 a final before the start testifies', V, 'if (!(stamp > DEAD_HOURS_RECAP_SINCE && ', 'if (!(true && ', 'recaps from before the deploy are judged'],
  ['B4 the SINCE instant testifies', V, 'stamp > DEAD_HOURS_RECAP_SINCE', 'stamp >= DEAD_HOURS_RECAP_SINCE', 'the boundary moves'],
  ['B5 the lower edge of the band is dropped', V, 'time >= from && ', '', 'a final in live hours is judged'],
  ['B6 the upper edge of the band is inclusive', V, 'time < to && ', 'time <= to && ', 'a 09:30 final is judged'],
  ['B7 an open window is judged', V, ' && nowMs >= ten)) continue', ')) continue', 'a recap not yet due is read'],
  ['B8 held includes exactly ten minutes', V, "made < final + RECAP_DEAD_HOURS_MIN_AGE_MIN * 60000 ? 'held'", "made <= final + RECAP_DEAD_HOURS_MIN_AGE_MIN * 60000 ? 'held'", 'the boundary moves'],
  ['B9 nothing is held', V, "made < final + RECAP_DEAD_HOURS_MIN_AGE_MIN * 60000 ? 'held' :", "false ? 'held' :", 'a recap GameDO wrote reads as evidence for the ask'],
  ['B10 any writer counts as the trigger', V, "const trigger = r.source === 'completion-trigger'", 'const trigger = true', 'a client or cron row is read as the dead-hours ask'],
  ['B11 10:00 sharp is inWindow', V, "trigger && made < ten ? 'inWindow' : trigger && made >= ten ? 'late'", "trigger && made <= ten ? 'inWindow' : trigger && made >= ten ? 'late'", 'the 10:00 tick passes'],
  ['B12 a late recap is unjudged', V, "made >= ten ? 'late' : 'unjudged'", "made >= ten ? 'unjudged' : 'unjudged'", 'the miss is never counted'],
  // the verdict
  ['V1 a late recap is not a failure', V, 'return late > 0 ? `FAIL', 'return false ? `FAIL', 'the old behaviour passes'],
  ['V2 finals alone are PASS', V, ': inWindow > 0 ? `PASS', ': finals > 0 ? `PASS', 'a held game reads as the ask working'],
  ['V3 nothing judged is PASS', V, ': finals === 0 ? `PENDING — no NBA final', ': finals === 0 ? `PASS — no NBA final', 'an empty night reads as verified'],
  ['V4 held or unjudged finals are PASS', V, ': `PENDING — ${finals} late final(s) read', ': `PASS — ${finals} late final(s) read', 'nothing was observed and it reads as verified'],
  ['V5 counts that do not add up are judged', V, ' || held + inWindow + late + unjudged !== finals)\n    return `FAIL — the dead-hours', ')\n    return `FAIL — the dead-hours', 'a broken payload is judged'],
  ['V6 a count that is not a count is judged', V, 'if (![finals, held, inWindow, late, unjudged].every((n) => Number.isSafeInteger(n) && n >= 0) || ', 'if (', 'NaN or a negative number is judged'],
  ['V7 the negative control no longer fails', V, 'deadHoursRecap.mustFailOn = { finals: 2, held: 0, inWindow: 0, late: 2, unjudged: 0 }', 'deadHoursRecap.mustFailOn = { finals: 2, held: 0, inWindow: 2, late: 0, unjudged: 0 }', 'a verdict that passes its own negative control'],
  ['V8 the verdict is not registered', V, '  dead_hours_recap_catchup: deadHoursRecap,\n', '', 'a verdict nobody runs'],
  // the executor
  ['E1 the check count is not raised', X, 'const EXPECTED_CHECKS = 22;', 'const EXPECTED_CHECKS = 21;', 'all_passed can be true with check 22 unaccounted for'],
  ['E2 a failed read is PASS', X, "status: `PENDING — could not read: ${String(e.message || e).slice(0, 120)}`,\n    });\n}\n// ── end of check 22", "status: `PASS — could not read: ${String(e.message || e).slice(0, 120)}`,\n    });\n}\n// ── end of check 22", 'a read that failed reads as verified'],
  ['E3 the postseason table is not read', X, 'FROM regular_season_games UNION ALL SELECT espn_event_id, finalized_at, sport FROM postseason_games) g `', 'FROM regular_season_games) g `', 'a playoff final is never judged'],
  ['E4 a final with no recap drops out', X, "+ `LEFT JOIN briefs b ON b.id = 'game_recap_nba_' || g.espn_event_id `", "+ `JOIN briefs b ON b.id = 'game_recap_nba_' || g.espn_event_id `", 'a missing recap is invisible'],
  ['E5 the start is not bound', X, "['NBA', DEAD_HOURS_RECAP_SINCE],", "['NBA', '2026-01-01 00:00:00'],", 'the query reads from before the deploy'],
  ['E6 the verdict is bypassed', X, 'status: deadHoursRecap(p),', "status: 'PASS',", 'the manifest says PASS whatever the archive holds'],
  ['E7 the qualifying count drops the late ones', X, 'qualifying_rows: p.inWindow + p.late,', 'qualifying_rows: p.inWindow,', 'a miss reads as nothing to judge'],
  // the claim and the gate
  ['C1 the claim loses its tag', D, ' (verifier: dead_hours_recap_catchup @ relay/staged-verification.yml) blocked by', ' blocked by', 'the claim has no executor again'],
  ['C2 the deploy gate stops running this script', W, 'run: node scripts/mutate-staged-verdicts-dead-hours-recap.mjs', 'run: true', 'a guard nobody runs catches nothing'],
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
