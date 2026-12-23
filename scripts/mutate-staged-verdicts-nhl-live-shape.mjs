#!/usr/bin/env node
// Rule 90 for check 21 of verify-staged-items (the staged in-play NHL shape, docs/CC-CMD-2026-12-14-v2-gio-route.md section 9): each mutation breaks one clause of nhlGioLiveShape or of its payload builder
// (scripts/staged-verdicts.mjs), of the executor block that reads the captures and the guard (scripts/verify-staged-items.mjs), of the claim's tag or of the deploy step that runs this script,
// and scripts/staged-verdicts-check.mjs must go red on a line naming nhl_gio_live_shape.
// A check that has only ever passed has proven nothing. Each mutation asserts its anchor is unique and applied before reporting a result (NOT CAUGHT with nothing mutated is worse than no test).
// A crash or a timeout is BROKE, not CAUGHT: an assertion about this check must have fired. Mutates in place and restores; needs every mutated file's changes staged or committed.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';

const V = 'scripts/staged-verdicts.mjs', X = 'scripts/verify-staged-items.mjs', CHECK = 'scripts/staged-verdicts-check.mjs', ID = 'nhl_gio_live_shape';
const D = '.github/workflows/deploy.yml', DOC = 'docs/CC-CMD-2026-12-14-v2-gio-route.md', CAP = '.github/workflows/nhl-gio-fixture-capture.yml';
for (const f of [V, X, CHECK, D, DOC, CAP]) if (spawnSync('git', ['diff', '--quiet', '--', f]).status !== 0) { console.log(`FAIL — ${f} has unstaged changes; restoring would lose them. Stage or commit first.`); process.exit(1); }
if (spawnSync('node', [CHECK], { stdio: 'ignore' }).status !== 0) { console.log(`FAIL — ${CHECK} is already red on clean source.`); process.exit(1); }
console.log(`baseline: ${CHECK} passes on clean source\n`);

const M = [
  // the verdict and its payload builder
  ['V1 no game in play is judged, not PENDING', V, '!(liveGames > 0) ? `PENDING — none of the', 'false ? `PENDING — none of the', 'a run with nothing in play is judged as if it had a capture'],
  ['V2 a capture the adapter cannot read is never FAIL', V, '  : readable < liveGames ? `FAIL', '  : false ? `FAIL', 'the one finding this item exists to surface is hidden'],
  ['V3 PASS does not need the guard to name the file', V, '  : !guardNamesIt ? `PENDING', '  : false ? `PENDING', 'a capture nobody asserts reads as verified'],
  ['V4 PENDING no longer names the workflow', V, 'run nhl-gio-fixture-capture.yml while a game is in play', 'run the capture while a game is in play', 'a wait that does not say what to run'],
  ['V5 the negative control no longer fails', V, "nhlGioLiveShape.mustFailOn = { artifacts: 2, liveGames: 2, readable: 0,", "nhlGioLiveShape.mustFailOn = { artifacts: 2, liveGames: 2, readable: 2,", 'a control that passes'],
  ['V6 the verdict is not registered', V, '  nhl_gio_live_shape: nhlGioLiveShape,\n', '', 'a verdict nobody runs'],
  ['V7 CRIT is not in play', V, "export const NHL_IN_PLAY = ['LIVE', 'CRIT']", "export const NHL_IN_PLAY = ['LIVE']", 'the last five minutes of a period are not seen'],
  ['V8 a landing that did not answer 200 is read', V, 'g.landing && g.landing.status === 200 && g.landing.body', 'g.landing && g.landing.body', 'a 500 error body is judged as an in-play document'],
  ['V9 the guard always names it', V, "guardNamesIt: liveFile !== '' && typeof guardText === 'string' && guardText.includes(liveFile)", 'guardNamesIt: true', 'a capture is asserted by a guard that never heard of it'],
  ['V10 a game with no venue is readable', V, "if (name && typeof name.name === 'string' && name.name.length > 0) readable++", 'readable++', 'an in-play document the adapter reads nothing from passes'],
  ['V11 any extension is a capture', V, String.raw`native-\d{8}T\d{6}Z\.json$/`, String.raw`native-\d{8}T\d{6}Z\.\w+$/`, 'the .txt beside each capture is parsed as one'],
  ['V13 PASS no longer says the schedule is gone', V, 'has done its job and its schedule was removed on 2026-12-18, so the workflow is dispatch-only', 'has done its job', 'a PASS that says nothing of the schedule it retired'],
  ['V14 the capture workflow gets its schedule back', CAP, 'on:\n  workflow_dispatch:\n', "on:\n  workflow_dispatch:\n  schedule:\n    - cron: '15 1,3 * * *'\n", 'a schedule that outlives its purpose spends runs for nothing'],
  ['V12 a game that is not in play counts', V, 'if (!L || !NHL_IN_PLAY.includes(L.gameState)) continue', 'if (!L) continue', 'a finished game is read as one in play'],
  // the executor
  ['E1 the check count is not raised', X, 'const EXPECTED_CHECKS = 22;', 'const EXPECTED_CHECKS = 21;', 'all_passed can be true with check 22 unaccounted for'],
  ['E2 a failed read is PASS', X, "status: `PENDING — could not read: ${String(e.message || e).slice(0, 120)}`,\n    });\n}\n// ── end of check 21 ──", "status: `PASS — could not read: ${String(e.message || e).slice(0, 120)}`,\n    });\n}\n// ── end of check 21 ──", 'a read that failed reads as verified'],
  ['E3 the verdict is bypassed', X, 'status: nhlGioLiveShape(p),', "status: 'PASS',", 'the manifest says PASS whatever is on file'],
  ['E4 the guard is not read', X, "readFileSync('scripts/check-gio-v1.mjs', 'utf8')", "''", 'a capture is declared asserted without looking at the guard'],
  ['E5 another directory is listed', X, "nhlGioNativeFiles(readdirSync('outbox'))", "nhlGioNativeFiles(readdirSync('docs'))", 'the captures are looked for where they are not'],
  ['E6 a row always qualifies', X, 'qualifying_rows: p.liveGames,', 'qualifying_rows: 1,', 'a run with no game in play counts one'],
  ['E7 the deciding file is dropped', X, 'decided_by: p.liveFile || null,', 'decided_by: null,', 'a PASS that does not say which capture decided it'],
  ['E8 the check reports another id', X, "id: 'nhl_gio_live_shape',\n        what: \"the NHL's own landing and right-rail documents have been captured", "id: 'nhl_gio_live_shaped',\n        what: \"the NHL's own landing and right-rail documents have been captured", 'the claim names an id the executor never reports'],
  ['E9 the failed-read check reports another id', X, "id: 'nhl_gio_live_shape',\n        what: \"an NHL capture of a game in play is on file", "id: 'nhl_gio_live_shaped',\n        what: \"an NHL capture of a game in play is on file", 'a failed read that is filed under a name nothing resolves'],
  ['E10 the adapter is replaced by one that always reads a venue', X, "readFileSync('scripts/check-gio-v1.mjs', 'utf8'), extractNhlNative);", "readFileSync('scripts/check-gio-v1.mjs', 'utf8'), () => ({ venue: { name: 'x' } }));", 'the real adapter is never asked, so the finding cannot surface'],
  // the claim and the gate
  ['W1 the claim loses its tag', DOC, '**STAGED** (verifier: nhl_gio_live_shape @ relay/staged-verification.yml)', '**STAGED**', 'the claim is an orphan again and takes Repo guards red'],
  ['W2 the deploy gate does not run this script', D, 'node scripts/mutate-staged-verdicts-nhl-live-shape.mjs', 'node scripts/mutate-staged-verdicts-fifa-rankings.mjs', 'a guard nobody runs catches nothing'],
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
