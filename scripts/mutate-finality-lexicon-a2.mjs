#!/usr/bin/env node
// Mutation harness for scripts/check-finality-lexicon-a2.mjs (CLAUDE.md Rule 90, MUTATE-FIRST-A).
// Each mutant is a broken copy of src/journalism-quality.js written to a temp directory -- the tracked file is
// never written -- and run through the check with --quality; it must turn the check red. The harness distrusts
// itself first: every anchor must occur exactly once, every mutant must differ from the source, and the
// unmodified copy and a comment-only copy must pass with at least MIN_ASSERTIONS assertions. NOT CAUGHT, or an
// anchor that is not unique, is a failure of the harness, not a pass.
//
// EQUIVALENT (not mutated, with the reason): the wording of the era 9 entry (scripts/check-scoring-era-recorded.mjs
// owns its shape, and the dimension reads no era text); the comments above the lexicon constants.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const MIN_ASSERTIONS = 61;
const dir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(dir, '..');
const CHECK = path.join(dir, 'check-finality-lexicon-a2.mjs');
const REL = 'src/journalism-quality.js';
const src = fs.readFileSync(path.join(root, REL), 'utf8');

const M = (name, anchor, replacement) => ({ name, anchor, replacement });
const R = String.raw;
const SCORE_LED = R`  ['score-led result', /\b\d+\s*[-–]\s*\d+\s+(?:(?:road|home)\s+)?(?:win|victory|loss|defeat|draw|rout)\b/i],` + '\n';
const WIN_OVER = R`  ['win over', /\b(?:win|victory)\s+(?:over|against)\b/i],` + '\n';
const PAST_TEAM = R`  ['past a team', /\bpast\s+(?!(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|January|February|March|April|May|June|July|August|September|October|November|December)\b)[A-Z]/],` + '\n';
const DREW = R`  ['drew a score', /\bdrew\s+\d+\s*[-–]\s*\d+\b/i],` + '\n';
const MINUTE_WINNER = R`  ['minute winner', /\b\d+(?:st|nd|rd|th)-minute winner\b/i],` + '\n';
const FOUR_Q = R`  ['through four quarters', /\bthrough four quarters\b/i],` + '\n';
const SOME = R`_FINAL_FORMS.some(([, re]) => re.test(forFinal))`;
const MASK_CALL = R`t.replace(_SCORELESS_AS_RESULT, (m) => m.replace(/scoreless/i, 'blanked'))`;
const REMAINS_CALL = R`
              || _REMAINS_SCORELESS.test(t);`;
const Z1 = R`(?:played to a|finished in a|ended in a|broke a|broke the|break the|breaking the)`;
const Z2 = R`(?:held|holding|holds?|kept|keeps?|keeping|leaving|leaves|left)`;
const GAP = R`[^.!?\n]{0,40}?`;
const THROUGH = R`through (?!(?:90|120) minutes\b)\d+ (?:minutes|innings)`;

const MUTANTS = [
  // the six final forms, each removed
  M('score-led result: removed', SCORE_LED, ''),
  M('score-led result: the en dash is dropped from the separator', R`/\b\d+\s*[-–]\s*\d+\s+(?:(?:road|home)`, R`/\b\d+\s*[-]\s*\d+\s+(?:(?:road|home)`),
  M('score-led result: draw is dropped from the nouns', R`(?:win|victory|loss|defeat|draw|rout)\b/i],`, R`(?:win|victory|loss|defeat|rout)\b/i],`),
  M('score-led result: victory is dropped from the nouns', R`(?:win|victory|loss|defeat|draw|rout)\b/i],`, R`(?:win|loss|defeat|draw|rout)\b/i],`),
  M('score-led result: the score no longer has to be adjacent (any digits then a noun)', R`\b\d+\s*[-–]\s*\d+\s+(?:(?:road|home)\s+)?(?:win`, R`\b\d+\s*[-–]\s*\d+\s+(?:\w+\s+)?(?:win`),
  M('win over: removed', WIN_OVER, ''),
  M('win over: victory is dropped', R`(?:win|victory)\s+(?:over|against)`, R`(?:win)\s+(?:over|against)`),
  M('past a team: removed', PAST_TEAM, ''),
  M('past a team: the capital is no longer required', R`June|July|August|September|October|November|December)\b)[A-Z]/],`, R`June|July|August|September|October|November|December)\b)[A-Za-z]/],`),
  M('past a team: the weekday and month exclusion is removed', R`/\bpast\s+(?!(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|January|February|March|April|May|June|July|August|September|October|November|December)\b)[A-Z]/],`, R`/\bpast\s+[A-Z]/],`),
  M('drew a score: removed', DREW, ''),
  M('minute winner: removed', MINUTE_WINNER, ''),
  M('through four quarters: removed', FOUR_Q, ''),
  M('through four quarters: widened to three quarters', R`/\bthrough four quarters\b/i],`, R`/\bthrough (?:three|four) quarters\b/i],`),
  // the forms are not consulted at all
  M('the final forms are never consulted', R` || ${SOME};`.trimStart(), R`;`),
  M('the final forms are ANDed with the old words instead of ORed', R`_READS_FINAL.test(forFinal) || ${SOME}`, R`_READS_FINAL.test(forFinal) && ${SOME}`),
  // the hedge exclusion
  M('through 90|120 minutes reads as a clock hedge again', THROUGH, R`through \d+ (?:minutes|innings)`),
  M('only 90 is excluded, not 120', R`(?!(?:90|120) minutes\b)`, R`(?!(?:90) minutes\b)`),
  M('only 120 is excluded, not 90', R`(?!(?:90|120) minutes\b)`, R`(?!(?:120) minutes\b)`),
  M('a live clock is no longer a hedge (the through-N form is removed)', THROUGH + '|', ''),
  // the scoreless mask
  M('the mask is not applied', MASK_CALL, 't'),
  M('the mask runs but leaves the word in place', R`m.replace(/scoreless/i, 'blanked')`, 'm'),
  M('the mask: "played to a" is dropped', Z1, R`(?:finished in a|ended in a|broke a|broke the|break the|breaking the)`),
  M('the mask: "broke a" is dropped', Z1, R`(?:played to a|finished in a|ended in a|broke the|break the|breaking the)`),
  M('the mask: "held" is dropped from the causative verbs', Z2, R`(?:holding|holds?|kept|keeps?|keeping|leaving|leaves|left)`),
  M('the mask has no reach (zero characters)', GAP, R`[^.!?\n]{0,0}?`),
  M('the mask has unlimited reach (a verb earlier in the sentence hides a later scoreless)', GAP, R`[^.!?\n]*?`),
  M('the mask crosses a sentence end', GAP, R`[\s\S]{0,40}?`),
  M('remain(s) scoreless is no longer tested on the unmasked text', REMAINS_CALL, ';'),
  M('a bare scoreless stops being a hedge anywhere', R`const _READS_HEDGED = /\b(scoreless|at halftime`, R`const _READS_HEDGED = /\b(at halftime`),
];

let bad = 0; const problems = [];
const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mutate-finality-a2-')));
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));
function runWith(body) {
  const f = path.join(TMP, 'quality.mutant.js');
  fs.writeFileSync(f, body);
  const r = spawnSync(process.execPath, [CHECK, '--quality', f, '--fail-fast'], { cwd: root, encoding: 'utf8', timeout: 120000 });
  return { status: r.status, out: `${r.stdout}${r.stderr}`, timedOut: r.error !== undefined && r.error.code === 'ETIMEDOUT' };
}
const clean = runWith(src);
const m = /^ok (\d+) assertions/m.exec(clean.out);
if (clean.status !== 0 || m === null || Number(m[1]) < MIN_ASSERTIONS) { bad++; problems.push(`CONTROL unmodified copy did not pass with at least ${MIN_ASSERTIONS} assertions: ${clean.out.slice(0, 300)}`); }
const comment = runWith(`${src}\n// harmless\n`);
if (comment.status !== 0) { bad++; problems.push('CONTROL a comment-only change turned the check red'); }

let caught = 0;
for (const mu of MUTANTS) {
  const count = src.split(mu.anchor).length - 1;
  if (count !== 1) { console.error(`ANCHOR for "${mu.name}" occurs ${count} times in ${REL}, not once`); process.exit(2); }
  const at = src.indexOf(mu.anchor);
  const mutated = src.slice(0, at) + mu.replacement + src.slice(at + mu.anchor.length);
  if (mutated === src) { console.error(`mutant "${mu.name}" did not change the text`); process.exit(2); }
  const r = runWith(mutated);
  const failed = (/^\s*FAIL\s+(.*)$/m.exec(r.out) || [])[1] || (r.timedOut ? 'TIMED OUT' : (/(?:Syntax)?Error[^\n]*/.exec(r.out) || [''])[0]);
  if (r.status !== 0 && !r.timedOut) { caught++; console.log(`CAUGHT   ${mu.name}\n           by: ${failed.slice(0, 120)}`); }
  else { bad++; problems.push(`NOT CAUGHT ${mu.name}`); console.log(`NOT CAUGHT ${mu.name}`); }
}
console.log(`\n${caught} of ${MUTANTS.length} mutations caught; controls ${bad === 0 ? 'ok' : 'see below'}; ${MIN_ASSERTIONS} assertions required of the clean copy`);
if (bad) { console.log(problems.join('\n')); process.exit(1); }
