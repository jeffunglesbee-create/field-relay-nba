#!/usr/bin/env node
/**
 * Rule 90 for scripts/check-cbb-commit-step.mjs: each mutation changes ONE thing in a copy of one of the two runner workflows (YML_PROBE / YML_VERIFY point the check at it) and the
 * check must go red. CAUGHT = an assertion failed ("N of M passed." with N < M and a FAIL line); a crash or timeout is a harness error; an anchor that is missing or not unique applies
 * NOTHING and fails the harness by name. The loop itself is scripts/probe-commit-retry.sh and is tested by scripts/check-probe-commit-retry.sh; these mutants break what is THIS workflow's: the paths it stages, the script it runs,
 * its author, `if: always()`, its concurrency group.
 */
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';

const born = [];
process.on('exit', () => { for (const p of born) rmSync(p, { force: true }); });
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(130));
const FILES = { probe: ['.github/workflows/cbb-source-probe.yml', 'cbb-source-probe', 'YML_PROBE'], verify: ['.github/workflows/cbb-live-verify.yml', 'cbb-live-verify', 'YML_VERIFY'] };
const texts = Object.fromEntries(Object.entries(FILES).map(([k, [f]]) => [k, readFileSync(f, 'utf8')]));
const copy = (which, text) => { const p = join('scripts', `.mutant-commit-${which}-${Math.random().toString(36).slice(2, 8)}.yml`); writeFileSync(p, text); born.push(p); return resolve(p); };
let lastErr = '';
const run = (env) => {
  let out = '', code = 0; lastErr = '';
  try { out = execFileSync(process.execPath, ['scripts/check-cbb-commit-step.mjs'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 300000, env: { ...process.env, ...env } }); }
  catch (e) { out = String(e.stdout === undefined ? '' : e.stdout); code = e.status === undefined || e.status === null ? 1 : e.status; lastErr = String(e.stderr || '').trim().split('\n').filter(Boolean).slice(-3).join(' | ').slice(0, 300); }
  const m = /^(\d+) of (\d+) passed\.$/m.exec(out);
  if (code === 0) return m && m[1] === m[2] ? 'pass' : 'error';
  return m && Number(m[1]) < Number(m[2]) && /^FAIL  /m.test(out) ? 'red' : 'error';
};
if (run({}) !== 'pass') { console.log('FAIL: the check is already red on clean workflows.'); process.exit(1); }
if (run({ YML_PROBE: copy('probe', texts.probe), YML_VERIFY: copy('verify', texts.verify) }) !== 'pass') { console.log('FAIL: unmutated copies at the mutant location are red.'); process.exit(1); }
console.log('baseline: the check passes on the current workflows and on unmutated copies at the mutant location\n');

const MSG = { probe: 'probe: cbb sources, espn slate and cbbd tier', verify: 'probe: cbb live verify of the deployed relay' };
const M = [];
for (const which of ['probe', 'verify']) {
  const name = FILES[which][1];
  M.push(
    [which, 'the paths it stages leave out the -latest file (a crash log is never committed)', `PROBE_PATHS: outbox/${name}-latest.txt outbox/${name}-*.json`, `PROBE_PATHS: outbox/${name}-*.json`],
    [which, 'the paths it stages leave out the JSON artifact', `PROBE_PATHS: outbox/${name}-latest.txt outbox/${name}-*.json`, `PROBE_PATHS: outbox/${name}-latest.txt`],
    [which, 'it stages the whole outbox (the appended Drive ledger goes in with it)', `PROBE_PATHS: outbox/${name}-latest.txt outbox/${name}-*.json`, `PROBE_PATHS: outbox/`],
    [which, 'it stages another workflow\'s files', `PROBE_PATHS: outbox/${name}-latest.txt outbox/${name}-*.json`, `PROBE_PATHS: outbox/other-latest.txt outbox/other-*.json`],
    [which, 'the step runs nothing', `run: |\n          bash scripts/probe-commit-retry.sh "${MSG[which]}"`, `run: |\n          true`],
    [which, 'the step names a script that does not exist', `bash scripts/probe-commit-retry.sh "${MSG[which]}"`, `bash scripts/probe-commit-retry.shx "${MSG[which]}"`],
    [which, 'the step passes no commit message', `bash scripts/probe-commit-retry.sh "${MSG[which]}"`, `bash scripts/probe-commit-retry.sh`],
    [which, 'the commit is not attributed to the workflow', `PROBE_AUTHOR_NAME: ${name}\n`, ``],
    [which, 'the step is skipped after a failed measurement', `        if: always()\n        env:`, `        env:`],
    [which, 'the run line is one plain scalar with a colon-space in it (the file no longer parses: the first version of this step)', `run: |\n          bash scripts/probe-commit-retry.sh "${MSG[which]}"`, `run: bash scripts/probe-commit-retry.sh "${MSG[which]}"`],
    [which, 'the concurrency group is shared with another workflow', `group: ${name}\n`, `group: shared\n`],
    [which, 'a newer run cancels an older one mid-push', "cancel-in-progress: false", "cancel-in-progress: true"],
    [which, 'no concurrency block', `concurrency:\n  group: ${name}\n  cancel-in-progress: false\n`, ""],
  );
}
let caught = 0, survived = 0, errors = 0, notApplied = 0;
for (const [which, label, anchorOrList, toOrList] of M) {
  const pairs = Array.isArray(anchorOrList) ? anchorOrList.map((a, i) => [a, toOrList[i]]) : [[anchorOrList, toOrList]];
  let mutated = texts[which], bad = null;
  for (const [anchor, to] of pairs) {
    const n = mutated.split(anchor).length - 1;
    if (n !== 1) { bad = `anchor found ${n} times in ${FILES[which][0]}; a mutation that changes nothing proves nothing`; break; }
    const next = mutated.replace(anchor, () => to);
    if (next === mutated) { bad = 'replacement equals the anchor'; break; }
    mutated = next;
  }
  if (bad) { notApplied++; console.log(`NOT APPLIED  [${which}] ${label}  (${bad})`); continue; }
  const v = run({ [FILES[which][2]]: copy(which, mutated) });
  if (v === 'red') { caught++; console.log(`CAUGHT       [${which}] ${label}`); }
  else if (v === 'pass') { survived++; console.log(`NOT CAUGHT   [${which}] ${label}`); }
  else { errors++; console.log(`HARNESS ERR  [${which}] ${label}  (crashed or timed out: not a catch) ${lastErr}`); }
}
console.log(`\n${M.length} mutations: ${caught} caught, ${survived} survived, ${errors} harness errors, ${notApplied} not applied`);
process.exit(survived === 0 && errors === 0 && notApplied === 0 ? 0 : 1);
