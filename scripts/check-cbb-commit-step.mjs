#!/usr/bin/env node
/**
 * The "Commit the artifact" step of the college-basketball runner workflows (cbb-source-probe.yml, cbb-live-verify.yml and, from 2026-12-02, cbbd-limiter-verify.yml), RUN, not read (2026-12-02).
 *
 * WHY. The first version of these steps carried an inline retry loop. A review ran it against a local bare origin and found that it ended GREEN with the artifact lost: when `git pull --rebase`
 * stops on a conflict, HEAD is left detached at origin/main's own tip, and `git merge-base --is-ancestor HEAD origin/main` is TRUE for HEAD == tip. Both workflows write a fixed,
 * shared file (outbox/<name>-latest.txt), so two overlapping dispatches always conflict on it. A second hole in the same step: `git add a-latest.txt a-*.json 2>/dev/null || true`
 * stages NOTHING when no file matches the glob (an unmatched pathspec aborts the whole add), so a run whose only artifact was its crash log committed nothing and ended green.
 * scripts/check-push-lands.mjs reads the shape of the step as text and calls the is-ancestor form safe; this runs it. Three repo ratchets (check-git-state-swallow, check-abort-form-loop, check-push-lands.py)
 * then refused the inline loop, and the steps now call the repo's ONE commit-with-retry loop, scripts/probe-commit-retry.sh (74 workflows use it). What this file still proves, per workflow, is that the
 * step's own environment (the paths it stages, its author, its concurrency group, `if: always()`) makes that loop do the right thing for THESE two artifacts.
 *
 * Each scenario builds a bare origin and two clones, lands the concurrent run's change in one, lets the step run in the other under `bash -e -o pipefail` (the Actions shell; `sleep`
 * is a no-op here so the back-off does not stall), and then asks origin what is on main:
 *   conflict      another run changed the same -latest.txt first: the step must land THIS run's artifacts, and exit 0
 *   unrelated     another run pushed an unrelated file first: land, exit 0
 *   rejected      origin refuses every push: the step must exit 1 and origin must not hold the artifact
 *   crash-only    the run wrote only its -latest.txt (a crash log) and no JSON: it must still be committed and landed (the glob that matched nothing)
 * and, in every landing scenario, that outbox/.drive-uploaded (the Drive ledger, which accumulates) is NOT swept into the commit, and that the commit carries the workflow's own name.
 *   nothing       the run wrote nothing: exit 0, no commit
 * plus the workflow's own text: one run at a time (a concurrency group named for the workflow, not cancelling), and `if: always()` so a failed measurement still commits its crash log.
 *
 * YML_PROBE and YML_VERIFY point it at a mutated copy (scripts/mutate-cbb-commit-step.mjs). COVERAGE is printed with the count (Rule 91).
 */
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, chmodSync, rmSync, copyFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const WF = [
  { name: 'cbb-source-probe', yml: resolve(process.env.YML_PROBE || '.github/workflows/cbb-source-probe.yml') },
  { name: 'cbb-live-verify', yml: resolve(process.env.YML_VERIFY || '.github/workflows/cbb-live-verify.yml') },
  { name: 'cbbd-limiter-verify', yml: resolve(process.env.YML_LIMITER || '.github/workflows/cbbd-limiter-verify.yml') },
];
const work = mkdtempSync(join(tmpdir(), 'cbb-commit-step-'));
process.on('exit', () => rmSync(work, { recursive: true, force: true }));
let total = 0, passed = 0, finished = false;
process.on('exit', () => { if (!finished) { console.log(`FAIL  the check ended before its last assertion (${total} ran)`); console.log(`${passed} of ${total + 1} passed.`); process.exitCode = 1; } });
const eq = (label, got, want) => { total++; const g = JSON.stringify(got), w = JSON.stringify(want); if (g === w) { passed++; return; } console.log(`FAIL  ${label}\n        got  ${g}\n        want ${w}`); };

const ENV = { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
// The environment the STEP runs in: no GIT_AUTHOR_* / GIT_COMMITTER_* (those would override the identity the step sets with `git config`, and the step's author is part of what is checked), and a `sleep` that does not sleep.
const stepEnv = (root) => { const e = { ...process.env, GIT_TERMINAL_PROMPT: '0', PATH: `${join(root, 'bin')}:${process.env.PATH}` }; for (const k of Object.keys(e)) if (/^GIT_(AUTHOR|COMMITTER)_/.test(k)) delete e[k]; return e; };
const g = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', env: ENV, stdio: ['ignore', 'pipe', 'pipe'] });

// The step named "Commit the artifact", as the runner would hand it to bash: its `env:` entries exported, then its one-line `run:`. null when either is not there.
function stepOf(yml) {
  const lines = readFileSync(yml, 'utf8').split('\n');
  const i = lines.findIndex((l) => /name:\s*Commit the artifact/.test(l));
  if (i < 0) return null;
  const base = lines[i].length - lines[i].trimStart().length;
  const block = [];
  for (let k = i + 1; k < lines.length; k++) {
    const l = lines[k];
    if (l.trim() !== '' && l.length - l.trimStart().length <= base) break;
    block.push(l.trim());
  }
  const exports = []; let inEnv = false, run = null, inRun = false;
  for (const t of block) {
    if (inRun) { run = run === '' ? t : `${run}\n${t}`; continue; }
    if (t === 'env:') { inEnv = true; continue; }
    const r = /^run:\s*(.*)$/.exec(t);
    if (r) { inEnv = false; if (r[1] === '|') { inRun = true; run = ''; } else run = r[1]; continue; }
    if (inEnv) { const e = /^([A-Z0-9_]+):\s*(.*)$/.exec(t); if (e) exports.push(`export ${e[1]}='${e[2]}'`); else inEnv = false; }
  }
  return run === null || run === '' ? null : { script: exports.concat([run]).join('\n'), always: block.includes('if: always()') };
}
const stepBody = (yml) => { const x = stepOf(yml); return x ? x.script : null; };

function scenario(wf, kind) {
  const root = mkdtempSync(join(work, `${wf.name}-${kind}-`));
  const origin = join(root, 'origin.git'), A = join(root, 'A'), B = join(root, 'B');
  g(root, 'init', '--bare', '-b', 'main', origin);
  g(root, 'clone', '-q', origin, A);
  mkdirSync(join(A, 'outbox'));
  writeFileSync(join(A, `outbox/${wf.name}-latest.txt`), 'v0\n');
  writeFileSync(join(A, 'outbox/.drive-uploaded'), 'ledger-v0\n');   // the appended Drive ledger: a run that stages `outbox/` sweeps it in
  g(A, 'add', '.'); g(A, 'commit', '-qm', 'seed'); g(A, 'push', '-q', 'origin', 'HEAD:main');
  g(root, 'clone', '-q', origin, B);
  if (kind === 'conflict') { writeFileSync(join(A, `outbox/${wf.name}-latest.txt`), 'run A output\n'); g(A, 'add', '.'); g(A, 'commit', '-qm', 'A'); g(A, 'push', '-q', 'origin', 'HEAD:main'); }
  if (kind === 'unrelated') { writeFileSync(join(A, 'outbox/other.txt'), 'x\n'); g(A, 'add', '.'); g(A, 'commit', '-qm', 'A'); g(A, 'push', '-q', 'origin', 'HEAD:main'); }
  if (kind === 'rejected') { const h = join(origin, 'hooks/pre-receive'); writeFileSync(h, '#!/bin/sh\nexit 1\n'); chmodSync(h, 0o755); }
  writeFileSync(join(B, 'outbox/.drive-uploaded'), 'ledger-v0\nrun B delivered something\n');   // changed in B, never to be committed by this step
  mkdirSync(join(B, 'scripts')); copyFileSync(resolve('scripts/probe-commit-retry.sh'), join(B, 'scripts/probe-commit-retry.sh'));   // what actions/checkout puts there
  const json = `outbox/${wf.name}-20261202T000000Z.json`;
  if (kind !== 'nothing') writeFileSync(join(B, `outbox/${wf.name}-latest.txt`), 'run B output\n');
  if (kind !== 'nothing' && kind !== 'crash-only') writeFileSync(join(B, json), '{"b":1}\n');
  const script = stepBody(wf.yml);
  mkdirSync(join(root, 'bin')); writeFileSync(join(root, 'bin/sleep'), '#!/bin/sh\nexit 0\n'); chmodSync(join(root, 'bin/sleep'), 0o755);
  const r = script === null ? { status: 'NO STEP', stdout: '', stderr: '' }
    : spawnSync('bash', ['-e', '-o', 'pipefail', '-c', script], { cwd: B, encoding: 'utf8', timeout: 120000, env: stepEnv(root) });
  const show = (p) => { try { return g(root, '--git-dir', origin, 'show', `main:${p}`).trim(); } catch (_) { return null; } };
  return { exit: r.status, latest: show(`outbox/${wf.name}-latest.txt`), json: show(json), ledger: show('outbox/.drive-uploaded'), author: g(root, '--git-dir', origin, 'log', '-1', '--format=%an', 'main').trim(), commits: Number(g(root, '--git-dir', origin, 'rev-list', '--count', 'main').trim()) };
}

for (const wf of WF) {
  const text = readFileSync(wf.yml, 'utf8');
  const conc = /^concurrency:\n  group: (\S+)\n  cancel-in-progress: (\S+)\n/m.exec(text);
  eq(`C0 ${wf.name}: one run at a time, a concurrency group named for the workflow that queues instead of cancelling (both runs write the fixed -latest.txt)`, conc ? [conc[1], conc[2]] : null, [wf.name, 'false']);
  // The first version of these steps did not PARSE (a colon-space inside a plain scalar): GitHub ran neither workflow and named each run after its file path. A step this file extracts by text
  // proves nothing about a file that is not YAML, so the file is parsed by a real YAML parser first (scripts/workflow-yaml-check.mjs does the same for all of them, in the Workflow YAML Gate).
  const parsed = spawnSync('python3', ['-c', 'import sys, yaml; d = yaml.safe_load(open(sys.argv[1], encoding="utf-8")); print(len(d["jobs"]))', wf.yml], { encoding: 'utf8' });
  eq(`C0a ${wf.name}: the workflow file parses as YAML and has jobs`, [parsed.status, (parsed.stdout || '').trim()], [0, '1']);
  eq(`C0b ${wf.name}: the step is found by name, with a one-line run and its environment`, stepBody(wf.yml) !== null, true);
  eq(`C0c ${wf.name}: the step runs after a FAILED measurement (if: always()), so a crash log is still committed`, (stepOf(wf.yml) || {}).always, true);
  const c = scenario(wf, 'conflict');
  eq(`C1 ${wf.name}: another run changed the same -latest.txt first (a rebase conflict): the step exits 0 and THIS run's artifacts are on origin/main, its own -latest.txt winning (the is-ancestor guard passed green with them lost)`, [c.exit, c.latest, c.json], [0, 'run B output', '{"b":1}']);
  eq(`C1b ${wf.name}: ... the Drive ledger that this step must not stage is untouched on origin, and the commit carries the workflow's own name`, [c.ledger, c.author], ['ledger-v0', wf.name]);
  const u = scenario(wf, 'unrelated');
  eq(`C2 ${wf.name}: an unrelated file pushed first is a race the loop retries through: land, exit 0, ledger untouched`, [u.exit, u.latest, u.json, u.ledger], [0, 'run B output', '{"b":1}', 'ledger-v0']);
  const r = scenario(wf, 'rejected');
  eq(`C3 ${wf.name}: origin refuses every push (a hook, not a race): the step is RED (exit 1) and origin holds neither artifact`, [r.exit, r.latest, r.json], [1, 'v0', null]);
  const k = scenario(wf, 'crash-only');
  eq(`C4 ${wf.name}: a run that wrote only its -latest.txt (a crash log, no JSON of that name tracked yet) still commits it and lands (an unmatched glob used to abort the whole add)`, [k.exit, k.latest, k.json, k.ledger], [0, 'run B output', null, 'ledger-v0']);
  const n = scenario(wf, 'nothing');
  eq(`C5 ${wf.name}: a run that wrote nothing exits 0 and makes no commit`, [n.exit, n.latest, n.commits], [0, 'v0', 1]);
}

finished = true;
console.log(`COVERAGE: ${total} assertions: the "Commit the artifact" step of ${WF.length} workflows run under bash -e -o pipefail against a local bare origin in 5 scenarios each (conflict, unrelated, rejected, crash-only, nothing), plus the concurrency block and \`if: always()\` as text. NOT covered: GitHub's real remote (hooks, branch protection, the token), a conflict on a file that is not a regenerated -latest (the shared script aborts those by design), and two runs that interleave inside the step.`);
console.log(`${passed} of ${total} passed.`);
process.exit(passed === total ? 0 : 1);
