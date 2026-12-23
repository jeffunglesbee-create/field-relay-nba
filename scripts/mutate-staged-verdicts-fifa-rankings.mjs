#!/usr/bin/env node
// Rule 90 for check 20 of verify-staged-items (the staged rank-resolved comparison, docs/CC-CMD-2026-12-11-empty-series-scores-in-scored-soccer.md "What it does not establish"): each mutation breaks one clause of
// fifaRankingsAnswers (scripts/staged-verdicts.mjs), of the executor block that reads /fifa-rankings/Argentina (scripts/verify-staged-items.mjs), of the claim's tag or of the deploy step that runs this script,
// and scripts/staged-verdicts-check.mjs must go red on a line naming fifa_rankings_resolve.
// A check that has only ever passed has proven nothing. Each mutation asserts its anchor is unique and applied before reporting a result (NOT CAUGHT with nothing mutated is worse than no test).
// A crash or a timeout is BROKE, not CAUGHT: an assertion about this check must have fired. Mutates in place and restores; needs every mutated file's changes staged or committed.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';

const V = 'scripts/staged-verdicts.mjs', X = 'scripts/verify-staged-items.mjs', CHECK = 'scripts/staged-verdicts-check.mjs', ID = 'fifa_rankings_resolve';
const D = '.github/workflows/deploy.yml', DOC = 'docs/CC-CMD-2026-12-11-empty-series-scores-in-scored-soccer.md';
for (const f of [V, X, CHECK, D, DOC]) if (spawnSync('git', ['diff', '--quiet', '--', f]).status !== 0) { console.log(`FAIL — ${f} has unstaged changes; restoring would lose them. Stage or commit first.`); process.exit(1); }
if (spawnSync('node', [CHECK], { stdio: 'ignore' }).status !== 0) { console.log(`FAIL — ${CHECK} is already red on clean source.`); process.exit(1); }
console.log(`baseline: ${CHECK} passes on clean source\n`);

const M = [
  // the verdict
  ['V1 a missing status is judged, not PENDING', V, "!Number.isInteger(http) ? 'PENDING — the route was not read", "false ? 'PENDING — the route was not read", 'a read that returned no status is judged as if it had one'],
  ['V2 PASS does not need ok', V, '(ok === true && Number.isInteger(rank) && rank >= 1', '(Number.isInteger(rank) && rank >= 1', 'a body that says ok false but carries a rank reads as an unblock'],
  ['V3 PASS does not need an integer rank', V, 'Number.isInteger(rank) && rank >= 1', 'rank >= 1', 'a string or fractional rank reads as an unblock'],
  ['V4 rank 0 is a rank', V, 'Number.isInteger(rank) && rank >= 1', 'Number.isInteger(rank) && rank >= 0', 'a rank of 0 reads as an unblock'],
  ['V5 a 503 is FAIL', V, '[429, 502, 503].includes(http)', '[429, 502].includes(http)', 'a missing key reads as a regression'],
  ['V6 every error status is PENDING', V, '[429, 502, 503].includes(http)', 'http >= 400', 'a 404 team-not-found waits forever instead of failing'],
  ['V7 any 2xx status is the answer', V, '  : http === 200\n    ? (ok === true', '  : http >= 200\n    ? (ok === true', 'a 502 is read as an answer and judged FAIL, never PENDING'],
  ['V8 PASS no longer names the re-dispatch', V, 'Re-dispatch probe-soccer-keyevents-coverage.yml', 'Re-dispatch the probe', 'an unblock that does not say what to run next'],
  ['V9 PENDING no longer names the cap', V, "the vendor's daily cap or a missing key still holds", 'the route still holds', 'a wait that does not say what it waits on'],
  ['V10 the negative control no longer fails', V, 'fifaRankingsAnswers.mustFailOn = { http: 200, ok: true, rank: null }', 'fifaRankingsAnswers.mustFailOn = { http: 200, ok: true, rank: 1 }', 'a control that passes'],
  ['V11 the verdict is not registered', V, '  fifa_rankings_resolve: fifaRankingsAnswers,\n', '', 'a verdict nobody runs'],
  // the executor
  ['E1 the check count is not raised', X, 'const EXPECTED_CHECKS = 22;', 'const EXPECTED_CHECKS = 21;', 'all_passed can be true with check 22 unaccounted for'],
  ['E2 a failed read is PASS', X, "status: `PENDING — could not read: ${String(e.message || e).slice(0, 120)}`,\n    });\n}\n\n// ── Check 21", "status: `PASS — could not read: ${String(e.message || e).slice(0, 120)}`,\n    });\n}\n\n// ── Check 21", 'a read that failed reads as verified'],
  ['E3 another team is read', X, '/fifa-rankings/Argentina`, { headers', '/fifa-rankings/Brazil`, { headers', 'the route is probed for a team the claim does not name'],
  ['E4 the verdict is bypassed', X, 'status: fifaRankingsAnswers(payload),', "status: 'PASS',", 'the manifest says PASS whatever the route answers'],
  ['E5 the user agent is dropped', X, "{ headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) });\n    let body = null;", "{ signal: AbortSignal.timeout(30000) });\n    let body = null;", 'a read the relay may refuse as anonymous'],
  ['E6 the timeout is dropped', X, "{ headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) });\n    let body = null;", "{ headers: { 'User-Agent': UA } });\n    let body = null;", 'a hung route holds the whole verification run'],
  ['E7 a body that is not JSON throws', X, 'try { body = await res.json(); } catch (_) { body = null; }', 'body = await res.json();', 'a 200 with a broken body reads as could-not-read, not as no rank'],
  ['E8 a row always qualifies', X, 'qualifying_rows: payload.http === 200 && payload.ok === true && Number.isInteger(payload.rank) ? 1 : 0,', 'qualifying_rows: 1,', 'a 502 counts as an answer'],
  ['E9 ok is forced true', X, 'const payload = { http: res.status, ok: body?.ok, rank: body?.rank };', 'const payload = { http: res.status, ok: true, rank: body?.rank };', 'a body that says ok false is judged as ok'],
  ['E15 the status is not the response\'s', X, 'const payload = { http: res.status, ok: body?.ok,', 'const payload = { http: 200, ok: body?.ok,', 'a 502 or a 404 is judged as a 200'],
  ['E10 the rank is read from the points', X, 'rank: body?.rank };', 'rank: body?.points };', 'the points value is judged as the rank'],
  ['E11 the relay error is dropped', X, 'upstream_error: body?.error ?? null,', 'upstream_error: null,', 'a PENDING that does not say what the vendor said'],
  ['E12 the source is dropped', X, 'source: body?.source ?? null,', 'source: null,', 'a PASS that does not say whether it came from the cache or the vendor'],
  ['E13 the check reports another id', X, "id: 'fifa_rankings_resolve',\n        what: \"the relay's /fifa-rankings/<team> answers with a rank again, which", "id: 'fifa_rankings_resolved',\n        what: \"the relay's /fifa-rankings/<team> answers with a rank again, which", 'the claim names an id the executor never reports'],
  ['E14 the failed-read check reports another id', X, "id: 'fifa_rankings_resolve',\n        what: \"the relay's /fifa-rankings/<team> answers with a rank again\",\n", "id: 'fifa_rankings_resolved',\n        what: \"the relay's /fifa-rankings/<team> answers with a rank again\",\n", 'a failed read that is filed under a name nothing resolves'],
  // the claim and the gate
  ['W1 the claim loses its tag', DOC, '**STAGED** (verifier: fifa_rankings_resolve @ relay/staged-verification.yml)', '**STAGED**', 'the claim is an orphan again and takes Repo guards red'],
  ['W2 the deploy gate does not run this script', D, 'node scripts/mutate-staged-verdicts-fifa-rankings.mjs', 'node scripts/mutate-staged-verdicts-cfb-seeder-note.mjs', 'a guard nobody runs catches nothing'],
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
