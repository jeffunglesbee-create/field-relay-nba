#!/usr/bin/env node
// Can a step that spends vendor credits run after a step that failed?
// docs/CC-CMD-2026-12-04-fill-spends-after-its-own-gate-fails.md
//
//   node scripts/check-spend-after-gate.mjs              the live check: every workflow under WORKFLOW_DIR (default .github/workflows)
//   node scripts/check-spend-after-gate.mjs --self-test  prove the judge and the scan on counted cases
//
// scripts/mutate-spend-after-gate.mjs proves this file can fail. The rule and its reason are in scripts/lib/spend-after-gate.mjs.
// SPEND_AFTER_GATE_LIB points the check at a mutated copy of the library; nothing is ever mutated in place.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { parseYaml } from './lib/parse-workflow-yaml.mjs';

const LIB = process.env.SPEND_AFTER_GATE_LIB
  ? pathToFileURL(path.resolve(process.env.SPEND_AFTER_GATE_LIB)).href
  : './lib/spend-after-gate.mjs';
const { judgeWorkflow, coverageLine, BYPASS, SPEND_SECRETS } = await import(LIB);

/** Judge every workflow file in a directory. A file that does not parse is a finding, and a scan that found no spend step at all is one too:
 *  it would be reporting "nothing wrong" about a population it did not see. */
export async function scan(dir) {
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /\.ya?ml$/.test(f)).sort() : [];
  const failures = [];
  let jobs = 0, spendSteps = 0;
  for (const f of files) {
    const full = path.join(dir, f);
    const { ok, doc, error } = await parseYaml(fs.readFileSync(full, 'utf8'), full);
    if (!ok || !doc || typeof doc !== 'object') { failures.push(`${full}: does not parse${error ? `: ${error}` : ''}`); continue; }
    const r = judgeWorkflow(doc);
    jobs += r.jobs; spendSteps += r.spendSteps;
    for (const m of r.findings) failures.push(`${full}: ${m}`);
  }
  if (spendSteps === 0) failures.push(`${dir}: the scan found no step that names ${SPEND_SECRETS.join('/')} in ${files.length} workflow file(s), so it cannot say the fill is gated. The secret was renamed or the directory is wrong`);
  return { failures, files: files.length, jobs, spendSteps };
}

async function live() {
  const DIR = process.env.WORKFLOW_DIR || '.github/workflows';
  const r = await scan(DIR);
  console.log(`spend-after-gate: ${r.files} workflow(s) in ${DIR}, ${r.spendSteps} spend step(s), ${r.failures.length} finding(s)`);
  console.log(`  ${coverageLine(r)}`);
  for (const m of r.failures) console.log(`  FAIL ${m}`);
  process.exit(r.failures.length ? 1 : 0);
}

async function selfTest() {
  let ran = 0, bad = 0;
  // Strict equality over scalars, and COUNTED: a hardcoded total hides a deleted case.
  const one = (label, got, want, why) => (ran++, JSON.stringify(got) === JSON.stringify(want)
    ? console.log(`  PASS  ${label} -> ${JSON.stringify(got)}  (${why})`)
    : (bad++, console.log(`  FAIL  ${label}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}  (${why})`)));
  const wf = (jobs) => ({ jobs });
  const job = (steps, extra = {}) => ({ 'runs-on': 'ubuntu-latest', ...extra, steps });
  const SETUP = [{ uses: 'actions/checkout@v4' }, { uses: 'actions/setup-node@v4' }];
  const GATE = { name: 'The dead-pair ledger can fail', run: 'node scripts/check-dead-pairs.mjs' };
  const SPEND = (extra = {}) => ({ name: 'Fill', env: { ODDS_API_KEY: '${{ secrets.ODDS_API_KEY }}' }, run: 'node scripts/targeted-odds-fill.mjs', ...extra });
  const n = (doc) => judgeWorkflow(doc).findings.length;
  const one1 = (steps, extra) => wf({ fill: job(steps, extra) });

  // ── the shape that shipped, and its repair ─────────────────────────────
  one('THE SHAPE THAT SHIPPED: a gate, then a spend step with always()', n(one1([...SETUP, GATE, SPEND({ if: 'always()' })])), 1, 'targeted-odds-fill.yml from 2026-09-15 to 2026-12-04: a red gate stopped nothing');
  one('its repair: no condition', n(one1([...SETUP, GATE, SPEND()])), 0, 'the default is success of every earlier step');
  one('...and the finding names the step and what precedes it',
    /^fill: step "Fill" spends credits and its condition \(always\(\)\) .*steps before it that can fail: "The dead-pair ledger can fail"$/.test(judgeWorkflow(one1([...SETUP, GATE, SPEND({ if: 'always()' })])).findings[0] || ''), true,
    'a reader of the failure is told which gate was bypassed');

  // ── every spelling of "after a failure" ───────────────────────────────
  one('failure()', n(one1([...SETUP, GATE, SPEND({ if: 'failure()' })])), 1, 'runs only after a failure: worse');
  one('cancelled()', n(one1([...SETUP, GATE, SPEND({ if: 'cancelled()' })])), 1, 'a cancelled run is not a clean one');
  one('wrapped in ${{ }}', n(one1([...SETUP, GATE, SPEND({ if: '${{ always() }}' })])), 1, 'the same condition, spelled the long way');
  one('compound', n(one1([...SETUP, GATE, SPEND({ if: "always() && inputs.apply == 'true'" })])), 1, 'an input does not undo always()');
  one('upper case', n(one1([...SETUP, GATE, SPEND({ if: 'ALWAYS()' })])), 1, 'GitHub reads function names without case');
  one('a condition that is not a bypass: an input', n(one1([...SETUP, GATE, SPEND({ if: "inputs.apply == 'true'" })])), 0, 'it can only skip the step');
  one('success()', n(one1([...SETUP, GATE, SPEND({ if: 'success()' })])), 0, 'success() is the default spelled out');

  // ── when nothing before the step can fail ─────────────────────────────
  one('always() after setup steps only', n(one1([...SETUP, SPEND({ if: 'always()' })])), 0, 'diagnose-cfb-name-join.yml: checkout and setup are not judgements');
  one('the gate comes AFTER the spend step', n(one1([...SETUP, SPEND({ if: 'always()' }), GATE])), 0, 'a later gate cannot stop an earlier spend, and is not this rule');
  one('a step with always() that spends nothing, after a gate', n(one1([...SETUP, GATE, { name: 'Commit the log', if: 'always()', run: 'bash scripts/probe-commit-retry.sh' }])), 0, 'the log is the reason for always()');
  one('a step that names another secret only', n(one1([...SETUP, GATE, { name: 'Seed', if: 'always()', env: { RELAY_SHARED_SECRET: '${{ secrets.RELAY_SHARED_SECRET }}' }, run: 'node x.mjs' }])), 0, 'the relay secret is not a vendor credit');

  // ── a gate that cannot stop the job ────────────────────────────────────
  one('a gate with continue-on-error: true', n(one1([...SETUP, { ...GATE, 'continue-on-error': true }, SPEND()])), 1, 'the job goes on after the failure with no condition at all');
  one('...written as a string', n(one1([...SETUP, { ...GATE, 'continue-on-error': 'true' }, SPEND()])), 1, 'YAML and expressions both spell it');
  one('...false', n(one1([...SETUP, { ...GATE, 'continue-on-error': false }, SPEND()])), 0, 'the default');

  // ── the job level ──────────────────────────────────────────────────────
  one('a spend job that needs a gate job and runs on always()', n(wf({ gate: job([...SETUP, GATE]), fill: job([SPEND()], { needs: ['gate'], if: 'always()' }) })), 1, 'the same bypass, one level up');
  one('...with the needs as a string', n(wf({ gate: job([...SETUP, GATE]), fill: job([SPEND()], { needs: 'gate', if: 'always()' }) })), 1, 'both spellings of needs');
  one('...with no condition', n(wf({ gate: job([...SETUP, GATE]), fill: job([SPEND()], { needs: ['gate'] }) })), 0, 'needs alone waits for success');
  one('...with always() and nothing needed', n(wf({ fill: job([SPEND()], { if: 'always()' }) })), 0, 'there is no earlier job to bypass');
  one('a job whose env names the secret: every step of it spends', n(one1([...SETUP, GATE, { name: 'Run', if: 'always()', run: 'node x.mjs' }], { env: { ODDS_API_KEY: 'x' } })), 1, 'the secret is in scope for the whole job');

  // ── counting ───────────────────────────────────────────────────────────
  one('two spend steps are two', judgeWorkflow(one1([...SETUP, GATE, SPEND(), SPEND({ name: 'Again' })])).spendSteps, 2, 'the coverage line says how many it judged');
  one('a workflow with no jobs', JSON.stringify(judgeWorkflow({})), '{"findings":[],"jobs":0,"spendSteps":0}', 'nothing to judge is not an error here; the scan decides what that means');
  one('the bypass pattern is exactly these three', [BYPASS.source, BYPASS.flags], ['\\b(?:always|failure|cancelled)\\s*\\(', 'i'], 'a fourth would have to be added on purpose');

  // ── the scan: files on disk, the floor and the parser ──────────────────
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'spend-after-gate-'));
  const put = (sub, name, text) => { const d = path.join(tmp, sub); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, name), text); return d; };
  const WF = (cond) => `name: t\non:\n  workflow_dispatch:\njobs:\n  fill:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - name: Gate\n        run: node scripts/check.mjs\n      - name: Fill\n${cond ? `        if: ${cond}\n` : ''}        env:\n          ODDS_API_KEY: \${{ secrets.ODDS_API_KEY }}\n        run: node scripts/fill.mjs\n`;
  const bad1 = await scan(put('shipped', 'fill.yml', WF('always()')));
  one('SCAN: the shipped shape on disk is one finding, and the spend step was seen', [bad1.failures.length, bad1.spendSteps], [1, 1], 'a real YAML parse, not a line scan');
  const ok1 = await scan(put('repaired', 'fill.yml', WF('')));
  one('...its repair is clean', [ok1.failures.length, ok1.spendSteps], [0, 1], 'the same file without the condition');
  const yamlExt = await scan(put('yaml-ext', 'fill.yaml', WF('always()')));
  one('...a workflow named .yaml is read as well as .yml', [yamlExt.failures.length, yamlExt.files], [1, 1], 'GitHub runs both');
  const none = await scan(put('empty', 'other.yml', 'name: t\non:\n  workflow_dispatch:\njobs:\n  a:\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo hi\n'));
  one('THE FLOOR: a scan that saw no spend step fails', [none.failures.length, /found no step that names ODDS_API_KEY/.test(none.failures[0] || '')], [1, true], 'it would be saying "nothing wrong" about a population it did not see');
  const missing = await scan(path.join(tmp, 'no-such-dir'));
  one('...and a directory that is not there', missing.failures.length, 1, 'the same floor');
  const broken = await scan(put('broken', 'x.yml', 'name: [unclosed\n'));
  one('A WORKFLOW THAT DOES NOT PARSE IS A FINDING', broken.failures.some((m) => /does not parse/.test(m)), true, 'a file this cannot read is a file nothing judged');
  // ── the live path, end to end: the exit code is what a CI step reads ───────
  const runLive = (dir) => spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { encoding: 'utf8', env: { ...process.env, WORKFLOW_DIR: dir } });
  const liveBad = runLive(path.join(tmp, 'shipped')), liveOk = runLive(path.join(tmp, 'repaired'));
  one('LIVE EXIT CODE: the shipped shape exits 1 and names the finding', [liveBad.status, /FAIL .*fill\.yml: fill: step "Fill" spends credits/.test(liveBad.stdout)], [1, true], 'a CI step reads the exit code, not the text');
  one('...and its repair exits 0', liveOk.status, 0, 'the same check on the same workflow without the condition');
  fs.rmSync(tmp, { recursive: true, force: true });

  console.log(`\n${ran - bad} of ${ran} passed`);
  console.log('COVERAGE: the judge on in-memory workflows, the scan on files in a temp directory, and the live path as a subprocess on those files. It does NOT read the real workflows: that is the live check.');
  process.exit(bad ? 1 : 0);
}

if (process.argv.includes('--self-test')) await selfTest(); else await live();
