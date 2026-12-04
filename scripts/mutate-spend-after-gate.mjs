// Rule 90 for scripts/check-spend-after-gate.mjs and scripts/lib/spend-after-gate.mjs.
//
// The check exists because a gate that cannot stop a spend is not a gate, so it has to be shown able to fail
// in every way that lets one through: a condition it does not recognise, a step it does not count as a gate,
// a secret it does not see, a population it does not scan, an exit code it does not set.
//
// Mutants are placed BESIDE their original and deleted on exit, a POSITIVE CONTROL runs an unmutated copy at the
// mutant location first, and every anchor is asserted to match exactly once. Nothing is ever mutated in place.
import { readFileSync, writeFileSync, unlinkSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve, dirname } from 'node:path';

const TARGETS = {
  lib:   { path: 'scripts/lib/spend-after-gate.mjs', ext: 'mjs' },   // the check is pointed at the copy (SPEND_AFTER_GATE_LIB)
  check: { path: 'scripts/check-spend-after-gate.mjs', ext: 'mjs' },  // the copy is run, beside the original so its relative imports resolve
};
const originals = Object.fromEntries(Object.entries(TARGETS).map(([k, t]) => [k, readFileSync(t.path, 'utf8')]));
const born = [];
const place = (text, tag, target) => {
  const t = TARGETS[target];
  const p = join(dirname(t.path), `.mutant-${tag}-${Math.random().toString(36).slice(2, 8)}.${t.ext}`);
  writeFileSync(p, text); born.push(p); return resolve(p);
};
// existsSync, not a try that swallows: the ratchet on bare catches (scripts/check-empty-catches.mjs) is why.
process.on('exit', () => { for (const p of born) if (existsSync(p)) unlinkSync(p); });

// WHICH ASSERTION WENT RED is kept beside the verdict: a mutant caught by a crash, or by an unrelated assertion, proves less
// than one caught by the assertion written for it.
let lastRed = '';
const firstRed = (out) => { const m = /^\s*FAIL\s+(.*)$/m.exec(String(out || '')); return m ? m[1].trim().slice(0, 150) : '(no assertion failed: a crash)'; };
const runSelfTest = (target, path) => {
  const script = target === 'lib' ? resolve(TARGETS.check.path) : path;
  const env = target === 'lib' ? { ...process.env, SPEND_AFTER_GATE_LIB: path } : { ...process.env };
  try { execFileSync(process.execPath, [script, '--self-test'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env }); lastRed = ''; return true; }
  catch (e) { lastRed = firstRed(e && e.stdout); return false; }
};

for (const t of Object.keys(TARGETS)) {
  if (!runSelfTest(t, resolve(TARGETS[t].path))) { console.log(`FAIL — the self-test is already red on clean ${t} source: ${lastRed}`); process.exit(1); }
  if (!runSelfTest(t, place(originals[t], 'control', t))) {
    console.log(`FAIL — an UNMUTATED copy of the ${t} at the mutant location is red, so no ${t} verdict below would mean anything: ${lastRed}`);
    process.exit(1);
  }
}
console.log('baseline: the self-test passes on current source and on an unmutated copy at the mutant location, for the library and the check\n');

const MUTATIONS = [
  ['G1 always() is no longer a bypass', '/\\b(?:always|failure|cancelled)\\s*\\(/i', '/\\b(?:failure|cancelled)\\s*\\(/i',
   'the shape that shipped passes: a red gate still lets the fill spend', 'lib'],
  ['G2 failure() is no longer a bypass', '/\\b(?:always|failure|cancelled)\\s*\\(/i', '/\\b(?:always|cancelled)\\s*\\(/i',
   'a step that runs only after a failure is waved through', 'lib'],
  ['G3 cancelled() is no longer a bypass', '/\\b(?:always|failure|cancelled)\\s*\\(/i', '/\\b(?:always|failure)\\s*\\(/i',
   'a cancelled run is treated as a clean one', 'lib'],
  ['G4 the bypass pattern is case-sensitive', '/\\b(?:always|failure|cancelled)\\s*\\(/i', '/\\b(?:always|failure|cancelled)\\s*\\(/',
   'ALWAYS() is read by GitHub and missed here', 'lib'],
  ['G5 every step counts as a gate', "export const isGate = (step) => typeof (step && step.run) === 'string';", 'export const isGate = (step) => !!step;',
   'checkout and setup-node are judgements, so a diagnostic with nothing to bypass is flagged and the allowance for it is lost', 'lib'],
  ['G6 no step counts as a gate', "export const isGate = (step) => typeof (step && step.run) === 'string';", 'export const isGate = () => false;',
   'the ledger check in front of the fill is not a gate, so nothing is ever bypassed', 'lib'],
  ['G7 continue-on-error on a gate is ignored', '    if (open.length) {', '    if (false) {',
   'the job goes on after a failed gate with no condition at all', 'lib'],
  ['G8 continue-on-error written as a string is not read', "const truthy = (v) => v === true || String(v).toLowerCase() === 'true';", 'const truthy = (v) => v === true;',
   "'true' is as valid as true", 'lib'],
  ['G9 no secret marks a step as spending', "export const SPEND_SECRETS = ['ODDS_API_KEY'];", 'export const SPEND_SECRETS = [];',
   'nothing is a spend step, and the check reports a clean tree about a population it did not see', 'lib'],
  ['G10 a job-level secret does not make its steps spend', 'export const spends = (step, job) => mentions(step) || mentions(job && job.env);', 'export const spends = (step, job) => mentions(step);',
   'a key put in the job env instead of the step escapes', 'lib'],
  ['G11 the job-level bypass is not judged', '  if (mentions(job) && needs &&', '  if (false && mentions(job) && needs &&',
   'a spend job that needs the gate job and runs on always() escapes', 'lib'],
  ['G12 needs written as a string is not counted', '(Array.isArray(needs) ? needs.length : 1)', '(Array.isArray(needs) ? needs.length : 0)',
   'needs: gate escapes where needs: [gate] does not', 'lib'],
  ['G13 a gate AFTER the spend step counts', '    const before = steps.slice(0, i).filter(isGate);', '    const before = steps.filter(isGate);',
   'a later gate is blamed for an earlier spend', 'lib'],
  ['G14 a spend step with nothing before it is judged', '    if (!before.length) return;\n', '',
   'diagnose-cfb-name-join.yml, whose always() has nothing to bypass, is flagged', 'lib'],
  ['G15 spend steps are not counted', '    spendSteps++;\n', '',
   'the coverage line says zero and the floor of the scan reads a population of none', 'lib'],
  ['G16 the finding forgets what it bypassed', "steps before it that can fail: ", "steps before it: ",
   'a reader of the failure is not told which gate was ignored', 'lib'],
  ['C1 a scan that saw no spend step passes', '  if (spendSteps === 0) failures.push(', '  if (false) failures.push(',
   'the secret is renamed, the check reports clean, and nothing is gated', 'check'],
  ['C2 a workflow that does not parse is skipped', "failures.push(`${full}: does not parse${error ? `: ${error}` : ''}`); continue; }", 'continue; }',
   'a file nothing judged is reported as a file with nothing wrong', 'check'],
  ['C3 a .yaml workflow is not read', "/\\.ya?ml$/.test(f)", "/\\.yml$/.test(f)",
   'GitHub runs both extensions and one of them is invisible here', 'check'],
  ['C4 the judge\'s findings are dropped', '    for (const m of r.findings) failures.push(`${full}: ${m}`);\n', '',
   'the judge says no and the scan says yes', 'check'],
  ['C5 the live exit code ignores the findings', '  process.exit(r.failures.length ? 1 : 0);', '  process.exit(0);',
   'a CI step reads the exit code, and the finding is printed to a log nobody opens', 'check'],
];

let caught = 0;
for (const [name, anchor, repl, why, target] of MUTATIONS) {
  const orig = originals[target];
  const hits = orig.split(anchor).length - 1;
  if (hits !== 1) { console.log(`FAIL       ${name}\n            anchor matched ${hits} times in the ${target} source, expected 1 — NOTHING MUTATED.`); continue; }
  const mutated = orig.replace(anchor, repl);
  if (mutated === orig) { console.log(`FAIL       ${name}\n            file unchanged — NOTHING MUTATED.`); continue; }
  const path = place(mutated, 'm', target);
  if (readFileSync(path, 'utf8') === orig) { console.log(`FAIL       ${name}\n            the written copy is identical — NOTHING MUTATED.`); continue; }
  const red = !runSelfTest(target, path);
  console.log(`${red ? 'CAUGHT    ' : 'NOT CAUGHT'} ${name}\n            (${why})${red ? `\n            first red: ${lastRed}` : ''}`);
  if (red) caught++;
}

console.log(`\n${caught} of ${MUTATIONS.length} mutations caught.`);
console.log('COVERAGE: the library (the bypass pattern, what counts as a gate, a spend step, the job level) and the check (the floor, the parser,');
console.log('the extension filter, the findings, the exit code). It does NOT run against the real workflows: that is the live check.');
process.exit(caught === MUTATIONS.length ? 0 : 1);
