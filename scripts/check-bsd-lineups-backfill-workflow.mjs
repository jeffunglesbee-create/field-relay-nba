#!/usr/bin/env node
// The wiring of .github/workflows/bsd-lineups-backfill.yml, read as a parsed workflow, and broken on purpose (--mutate, CLAUDE.md Rule 90).
// scripts/workflow-yaml-check.mjs only asks whether a workflow PARSES: the adversarial review of 2026-12-28 (workflow wf_a6fef775-08b, finding W7) tried 15 semantic
// breaks of this workflow (dry-run wiring dropped, the cap raised ninefold, a secret in the verify job, the artifact names not matching, the marker test inverted...)
// and the repo's guards caught none. Each rule here is one of those, stated as what the parsed workflow must say.
//
//   node scripts/check-bsd-lineups-backfill-workflow.mjs            the rules, against the workflow as it is
//   node scripts/check-bsd-lineups-backfill-workflow.mjs --mutate   each rule broken on purpose; every break must turn the check red
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseYaml } from './lib/parse-workflow-yaml.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const WF = path.join(here, '..', '.github', 'workflows', 'bsd-lineups-backfill.yml');
const RUNNER = path.join(here, 'backfill-bsd-lineups.mjs');

const SECRETS = ['BSD_API_TOKEN', 'CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID'];

/** All the findings for one workflow text: [] when it is wired as designed. `runnerText` is the runner's source (the file names it writes). */
async function judge(text, runnerText) {
  const bad = [];
  const tmp = path.join(os.tmpdir(), `bsd-lineups-wf-${process.pid}-${Math.floor(Math.random() * 1e9)}.yml`);
  fs.writeFileSync(tmp, text);
  const p = await parseYaml(text, tmp);
  fs.rmSync(tmp, { force: true });
  if (!p.ok) return [`does not parse: ${p.error}`];
  const d = p.doc, jobs = d.jobs || {};
  const on = d.on ?? d[true] ?? {};
  const stepsOf = (j) => (jobs[j] && jobs[j].steps) || [];
  const allEnv = (j) => stepsOf(j).flatMap((s) => Object.entries(s.env || {}));
  const stepNamed = (j, re) => stepsOf(j).find((s) => re.test(s.name || ''));

  // triggers
  if (!on.schedule || !on.schedule.some((x) => /^20 0 \* \* \*$/.test(x.cron))) bad.push('no daily schedule at 20 0 * * *');
  const inputs = (on.workflow_dispatch && on.workflow_dispatch.inputs) || {};
  if (!inputs.dry_run || String(inputs.dry_run.default) !== 'true') bad.push('a dispatch does not default to a plan (dry_run default must be the string true)');
  if (JSON.stringify(on).includes('pull_request')) bad.push('a pull_request trigger would run this with secrets');
  if (!d.concurrency || d.concurrency.group !== 'bsd-lineups-backfill' || d.concurrency['cancel-in-progress'] !== false) bad.push('concurrency must be one group that does not cancel a run in progress');
  if (!d.permissions || d.permissions.contents !== 'read') bad.push('the workflow default is not contents: read');

  // secrets: exactly one step of exactly one job holds them
  for (const j of Object.keys(jobs)) {
    const raw = JSON.stringify(jobs[j]);
    const holders = stepsOf(j).filter((s) => SECRETS.some((k) => JSON.stringify(s.env || {}).includes(`secrets.${k}`)));
    if (j === 'backfill') { if (holders.length !== 1) bad.push(`the backfill job must hold the secrets in exactly one step, not ${holders.length}`); }
    else if (/secrets\.(BSD_API_TOKEN|CLOUDFLARE_API_TOKEN|CLOUDFLARE_ACCOUNT_ID)/.test(raw)) bad.push(`the ${j} job holds a secret`);
    if (jobs[j].env && /secrets\./.test(JSON.stringify(jobs[j].env))) bad.push(`the ${j} job has a secret at job level`);
  }
  const holder = stepsOf('backfill').find((s) => SECRETS.every((k) => JSON.stringify(s.env || {}).includes(`secrets.${k}`)));
  if (!holder) bad.push('the backfill step does not hold all three secrets');
  else {
    const env = holder.env || {};
    if (!/github\.event_name == 'workflow_dispatch' && inputs\.dry_run \|\| 'false'/.test(String(env.DRY_RUN))) bad.push(`DRY_RUN is not "dispatch ? its choice : false": ${env.DRY_RUN}`);
    if (!/inputs\.max_calls \|\| needs\.gate\.outputs\.max_calls/.test(String(env.MAX_CALLS))) bad.push(`MAX_CALLS is not "the input, else the gate's pilot rule": ${env.MAX_CALLS}`);
    if (/\b900\b/.test(String(env.MAX_CALLS)) || /\b9000\b/.test(String(env.MAX_CALLS))) bad.push('a number is written into MAX_CALLS instead of the gate output');
    if (!/node scripts\/backfill-bsd-lineups\.mjs/.test(String(holder.run))) bad.push('the secret step does not run the runner script');
    if (!(Number(holder['timeout-minutes']) > 0)) bad.push('the secret step has no time limit of its own');
  }
  for (const j of ['gate', 'verify', 'backfill', 'commit']) if (!jobs[j]) bad.push(`no ${j} job`);
  if (jobs.backfill && !(Array.isArray(jobs.backfill.needs) && jobs.backfill.needs.includes('gate') && jobs.backfill.needs.includes('verify'))) bad.push('the backfill job does not wait for both gate and verify');
  if (jobs.commit && jobs.commit.needs !== 'backfill') bad.push('the commit job does not wait for the backfill job');
  for (const j of Object.keys(jobs)) if (!(Number(jobs[j]['timeout-minutes']) > 0)) bad.push(`the ${j} job has no time limit`);
  if (jobs.commit && !(jobs.commit.permissions && jobs.commit.permissions.contents === 'write')) bad.push('the commit job cannot write');
  for (const j of ['gate', 'verify', 'backfill']) if (jobs[j] && jobs[j].permissions && jobs[j].permissions.contents === 'write') bad.push(`the ${j} job can write`);
  for (const j of ['gate', 'verify', 'backfill']) for (const s of stepsOf(j)) if (s.uses && /checkout/.test(s.uses) && !(s.with && s.with['persist-credentials'] === false)) bad.push(`${j}: a checkout keeps the credential`);

  // the gate: main only, and the pilot rule reads the last committed report
  if (!stepNamed('gate', /only on main/i) || !/refs\/heads\/main/.test(String(stepNamed('gate', /only on main/i).run))) bad.push('the gate does not insist on main');
  const pilot = stepsOf('gate').find((s) => s.id === 'pilot');
  if (!pilot) bad.push('no pilot step in the gate');
  else {
    const r = String(pilot.run);
    if (!/MAX=100/.test(r)) bad.push('the pilot rule does not start at 100');
    if (!/d\.mode==="run" && !d\.partial && !d\.stoppedBecause && d\.written>0 \? 900 : 100/.test(r)) bad.push('the pilot rule is not "a clean run that wrote, then 900, else 100"');
    if (!/if \[ -f outbox\/bsd-lineups-backfill-latest\.json \]; then/.test(r)) bad.push('the pilot rule does not read the last report');
  }
  if (!jobs.gate || !jobs.gate.outputs || !/steps\.pilot\.outputs\.max_calls/.test(String(jobs.gate.outputs.max_calls))) bad.push('the gate does not export max_calls from the pilot step');
  if (JSON.stringify(jobs.gate || {}).includes('complete.json')) bad.push('the gate reads the marker (a scheduled run must keep running after the marker, so arrivals are not left without a lane)');

  // verify: the checks run, the mutation harness on a dispatch only, no secret
  const runs = (j) => stepsOf(j).map((s) => String(s.run || '')).join('\n');
  if (!/node scripts\/check-backfill-bsd-lineups\.mjs/.test(runs('verify'))) bad.push('verify does not run the rules check');
  if (!/node scripts\/check-backfill-bsd-lineups-run\.mjs/.test(runs('verify'))) bad.push('verify does not run the control-flow harness');
  if (!/node scripts\/check-bsd-lineups-backfill-workflow\.mjs\n/.test(runs('verify') + '\n')) bad.push('verify does not run this wiring check');
  const mut = stepsOf('verify').find((s) => /mutate-backfill-bsd-lineups/.test(String(s.run || '')));
  if (!mut || !/workflow_dispatch/.test(String(mut.if))) bad.push('the mutation harness is not limited to a dispatch');

  // the artifact: the commit job takes ONLY this run's, into its own directory, with no way to continue past a miss
  const up = stepsOf('backfill').find((s) => /upload-artifact/.test(s.uses || ''));
  if (!up || up.with.name !== 'bsd-lineups-backfill' || !/outbox\/bsd-lineups-backfill-\*\.json/.test(String(up.with.path))) bad.push('the backfill job does not upload outbox/bsd-lineups-backfill-*.json as bsd-lineups-backfill');
  if (!up || !/always\(\)/.test(String(up.if))) bad.push('the upload does not run when the script failed');
  const down = stepsOf('commit').find((s) => /download-artifact/.test(s.uses || ''));
  if (!down || down.with.name !== 'bsd-lineups-backfill') bad.push('the commit job does not download the artifact the backfill job uploads');
  if (!down || down.with.path === 'outbox' || !down.with.path) bad.push('the commit job downloads into outbox, where an earlier run\'s files are');
  if (down && down['continue-on-error']) bad.push('a missing artifact does not fail the commit job');
  const accept = stepsOf('commit').find((s) => s.id === 'accept');
  if (!accept) bad.push('no accept step');
  else {
    const names = /\^bsd-lineups-backfill-\(([a-z|]+)\)\\\.json\$/.exec(String(accept.run));
    const accepted = names ? names[1].split('|').sort() : [];
    if (JSON.stringify(accepted) !== JSON.stringify(['complete', 'latest', 'ledger', 'plan'])) bad.push(`the accept step takes ${JSON.stringify(accepted)}, not complete, latest, ledger and plan`);
    if (!/artifact\/bsd-lineups-backfill-\*\.json/.test(String(accept.run))) bad.push('the accept step does not read the artifact directory');
    if (!/-lt 1000000 \]/.test(String(accept.run))) bad.push('the accept step does not bound the size of each file at 1 MB');
    if (!/node -e 'JSON\.parse\(require\("fs"\)\.readFileSync\(process\.argv\[1\],"utf8"\)\)' "\$f"/.test(String(accept.run))) bad.push('the accept step does not parse each file as JSON');
    const written = new Set([...runnerText.matchAll(/bsd-lineups-backfill-(latest|ledger|complete|plan)\.json/g)].map((m) => m[1]));
    for (const n of written) if (!accepted.includes(n)) bad.push(`the runner writes bsd-lineups-backfill-${n}.json and the accept step refuses it`);
    for (const n of accepted) if (!written.has(n)) bad.push(`the accept step takes bsd-lineups-backfill-${n}.json and the runner never writes it`);
  }
  const copy = stepsOf('commit').find((s) => /Put this run/.test(s.name || ''));
  if (!copy || !/artifact\/bsd-lineups-backfill-\$n\.json/.test(String(copy.run)) || /plan/.test(String(copy.run))) bad.push('the copy into outbox is missing, or copies the plan');
  const commit = stepsOf('commit').find((s) => /probe-commit-retry/.test(String(s.run || '')));
  if (!commit || !/PROBE_PATHS='outbox\/bsd-lineups-backfill-\*\.json'/.test(String(commit.run))) bad.push('the commit step does not commit exactly outbox/bsd-lineups-backfill-*.json');
  if (!commit || !/skip != 'true'/.test(String(commit.if))) bad.push('a plan or a run that asked nothing is committed');
  const verdict = stepsOf('commit').find((s) => /stopped early/i.test(s.name || ''));
  if (!verdict || !/artifact\/bsd-lineups-backfill-/.test(String(verdict.run)) || /outbox\//.test(String(verdict.run))) bad.push('the verdict reads a file from outbox (an earlier run\'s) instead of this run\'s artifact');
  if (!verdict || !/unverified/.test(String(verdict.run)) || !/stoppedBecause/.test(String(verdict.run)) || !/sizeDiffers/.test(String(verdict.run))) bad.push('the verdict does not fail on a stop, a size that differs or a listing that failed');
  if (jobs.commit && !/always\(\)/.test(String(jobs.commit.if))) bad.push('the commit job does not run after a failed backfill');
  return bad;
}

const text = fs.readFileSync(WF, 'utf8');
const runnerText = fs.readFileSync(RUNNER, 'utf8');
const found = await judge(text, runnerText);

if (!process.argv.includes('--mutate')) {
  for (const f of found) console.log(`FAIL ${f}`);
  console.log(found.length === 0 ? 'ok bsd-lineups-backfill.yml is wired as designed (rules judged: triggers, secrets, jobs, gate, verify, artifact, commit)' : `${found.length} rule(s) broken`);
  process.exit(found.length === 0 ? 0 : 1);
}

// ---- --mutate: each break must turn the check red, with the anchor unique and applied
const M = (name, anchor, replacement) => ({ name, anchor, replacement });
const MUTANTS = [
  M('the dispatch defaults to a write', "default: 'true'\n        type: choice", "default: 'false'\n        type: choice"),
  M('the dry-run wiring is dropped', "DRY_RUN: ${{ github.event_name == 'workflow_dispatch' && inputs.dry_run || 'false' }}", "DRY_RUN: ${{ inputs.dry_run }}"),
  M('the cap is written in, ninefold', 'MAX_CALLS: ${{ inputs.max_calls || needs.gate.outputs.max_calls }}', "MAX_CALLS: ${{ inputs.max_calls || '9000' }}"),
  M('the cap ignores the gate', 'MAX_CALLS: ${{ inputs.max_calls || needs.gate.outputs.max_calls }}', 'MAX_CALLS: ${{ inputs.max_calls }}'),
  M('the pilot rule starts at 900', 'MAX=100\n', 'MAX=900\n'),
  M('the pilot rule forgets a stop', ' && !d.stoppedBecause', ''),
  M('the pilot rule forgets that it wrote nothing', ' && d.written>0', ''),
  M('the gate stops reading the last report', 'if [ -f outbox/bsd-lineups-backfill-latest.json ]; then', 'if false; then'),
  M('the gate does not insist on main', 'refs/heads/main', 'refs/heads/dev'),
  M('the gate reads the marker again', 'echo "max_calls=$MAX" >> "$GITHUB_OUTPUT"', 'if [ -f outbox/bsd-lineups-backfill-complete.json ]; then MAX=0; fi; echo "max_calls=$MAX" >> "$GITHUB_OUTPUT"'),
  M('the BSD token is in the verify job', "      - name: The rules check can still fail\n        run: node", "      - name: The rules check can still fail\n        env:\n          BSD_API_TOKEN: ${{ secrets.BSD_API_TOKEN }}\n        run: node"),
  M('a secret is at job level in the commit job', "  commit:\n    needs: backfill\n", "  commit:\n    needs: backfill\n    env:\n      CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}\n"),
  M('the Cloudflare token is dropped from the secret step', '          CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}\n          CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}\n          DRY_RUN', '          CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}\n          DRY_RUN'),
  M('the secret step has no limit of its own', '        timeout-minutes: 45\n', ''),
  M('a job has no time limit', "  gate:\n    runs-on: ubuntu-latest\n    timeout-minutes: 5\n", "  gate:\n    runs-on: ubuntu-latest\n"),
  M('the backfill job does not wait for the verify job', 'needs: [gate, verify]', 'needs: [gate]'),
  M('the commit job runs only after a clean backfill', "if: ${{ always() && needs.backfill.result != 'skipped' }}", "if: ${{ needs.backfill.result == 'success' }}"),
  M('a pull_request trigger is added', 'on:\n  schedule:', 'on:\n  pull_request:\n  schedule:'),
  M('the schedule is every minute', "cron: '20 0 * * *'", "cron: '* * * * *'"),
  M('a run can be cancelled in progress', 'cancel-in-progress: false', 'cancel-in-progress: true'),
  M('the backfill job can write to the repository', "  backfill:\n    needs: [gate, verify]\n    runs-on: ubuntu-latest\n    timeout-minutes: 60\n    permissions:\n      contents: read", "  backfill:\n    needs: [gate, verify]\n    runs-on: ubuntu-latest\n    timeout-minutes: 60\n    permissions:\n      contents: write"),
  M('a checkout keeps the credential in the backfill job', "  backfill:\n    needs: [gate, verify]\n    runs-on: ubuntu-latest\n    timeout-minutes: 60\n    permissions:\n      contents: read\n    steps:\n      - uses: actions/checkout@v4\n        with:\n          persist-credentials: false", "  backfill:\n    needs: [gate, verify]\n    runs-on: ubuntu-latest\n    timeout-minutes: 60\n    permissions:\n      contents: read\n    steps:\n      - uses: actions/checkout@v4"),
  M('the control-flow harness is not run', 'run: node scripts/check-backfill-bsd-lineups-run.mjs', 'run: echo skipped'),
  M('the wiring check is not run', 'run: node scripts/check-bsd-lineups-backfill-workflow.mjs\n      - name: The mutation', 'run: echo skipped\n      - name: The mutation'),
  M('the mutation harness runs on every event', "if: ${{ github.event_name == 'workflow_dispatch' }}\n        run: |\n          node scripts/check-bsd-lineups-backfill-workflow.mjs --mutate", "if: ${{ true }}\n        run: |\n          node scripts/check-bsd-lineups-backfill-workflow.mjs --mutate"),
  M('the artifact has another name in the upload', "          name: bsd-lineups-backfill\n          path: |", "          name: bsd-lineups-backfill-files\n          path: |"),
  M('the upload skips a failed script', "if: always()\n        uses: actions/upload-artifact@v4", "uses: actions/upload-artifact@v4"),
  M('the commit job downloads into outbox', '          path: artifact\n', '          path: outbox\n'),
  M('a missing artifact does not fail the commit job', '          name: bsd-lineups-backfill\n          path: artifact\n', '          name: bsd-lineups-backfill\n          path: artifact\n        continue-on-error: true\n'),
  M('the ledger is not an accepted name', '(latest|ledger|complete|plan)\\.json$', '(latest|complete|plan)\\.json$'),
  M('a name the runner never writes is accepted', '(latest|ledger|complete|plan)\\.json$', '(latest|ledger|complete|plan|extra)\\.json$'),
  M('the plan is accepted into outbox', 'for n in latest ledger complete; do', 'for n in latest ledger complete plan; do'),
  M('the size bound is dropped', '-lt 1000000', '-lt 100000000'),
  M('the files are no longer parsed', "node -e 'JSON.parse(require(\"fs\").readFileSync(process.argv[1],\"utf8\"))' \"$f\" || { echo \"$b is not JSON\"; exit 1; }", 'true'),
  M('a plan is committed', "if: ${{ steps.accept.outputs.skip != 'true' }}\n        run: |\n          PROBE_AUTHOR_NAME", "if: ${{ true }}\n        run: |\n          PROBE_AUTHOR_NAME"),
  M('the commit takes any outbox file', "PROBE_PATHS='outbox/bsd-lineups-backfill-*.json'", "PROBE_PATHS='outbox/*.json'"),
  M('the verdict reads an earlier run\'s file', 'fs.readFileSync("artifact/bsd-lineups-backfill-"+n+".json","utf8"));}catch{return null;}};\n            const d=f("latest")||f("plan");', 'fs.readFileSync("outbox/bsd-lineups-backfill-"+n+".json","utf8"));}catch{return null;}};\n            const d=f("latest")||f("plan");'),
  M('the verdict forgets a listing that failed', '||d.verified.unverified', ''),
  M('the verdict forgets a stop', 'if(d.stoppedBecause){console.error("STOPPED: "+d.stoppedBecause);process.exit(1);}', ''),
];

let bad = 0, caught = 0;
const clean = await judge(text, runnerText);
if (clean.length) { console.log(`CONTROL the unmodified workflow is not clean: ${clean.join('; ')}`); process.exit(1); }
const harmless = await judge(`${text}\n# harmless\n`, runnerText);
if (harmless.length) { console.log(`CONTROL a comment-only change turned the check red: ${harmless.join('; ')}`); process.exit(1); }
for (const mu of MUTANTS) {
  const count = text.split(mu.anchor).length - 1;
  if (count !== 1) { console.error(`ANCHOR for "${mu.name}" occurs ${count} times, not once`); process.exit(2); }
  const mutated = text.replace(mu.anchor, () => mu.replacement);
  if (mutated === text) { console.error(`mutant "${mu.name}" did not change the text`); process.exit(2); }
  const r = await judge(mutated, runnerText);
  if (r.length && !/^does not parse/.test(r[0])) { caught++; console.log(`CAUGHT   ${mu.name}`); }
  else if (r.length) { console.error(`mutant "${mu.name}" does not parse: ${r[0]}`); process.exit(2); }
  else { bad++; console.log(`NOT CAUGHT ${mu.name}`); }
}
// the runner's own file names: a runner that writes a name the workflow refuses
const renamed = runnerText.replace(/bsd-lineups-backfill-ledger\.json/g, 'bsd-lineups-backfill-ledgerx.json');
const rr = await judge(text, renamed);
if (rr.length) { caught++; console.log('CAUGHT   the runner writes a file name the workflow does not accept'); } else { bad++; console.log('NOT CAUGHT the runner writes a file name the workflow does not accept'); }
const total = MUTANTS.length + 1;
console.log(`\n${caught} of ${total} mutations caught; controls ok`);
process.exit(bad === 0 ? 0 : 1);
