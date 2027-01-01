#!/usr/bin/env node
// The wiring of .github/workflows/bsd-past-season-backfill.yml, read as a parsed workflow, and broken on purpose (--mutate, CLAUDE.md Rule 90).
// scripts/workflow-yaml-check.mjs only asks whether a workflow PARSES. Each rule here is what the parsed workflow must say so that the two tokens sit in one
// step, a dispatch is a plan unless it says otherwise, and the commit job keeps only this run's own files. The rules are those of
// scripts/check-bsd-player-files-backfill-workflow.mjs (step 3's fill), with three of this workflow's own: a plan IS committed (it is the record of the statuses
// the season lists carry), the reports an earlier run committed are removed before the runner starts, and two reports in one artifact are refused.
//
//   node scripts/check-bsd-past-season-backfill-workflow.mjs            the rules, against the workflow as it is
//   node scripts/check-bsd-past-season-backfill-workflow.mjs --mutate   each rule broken on purpose; every break must turn the check red
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseYaml } from './lib/parse-workflow-yaml.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const WF = path.join(here, '..', '.github', 'workflows', 'bsd-past-season-backfill.yml');
const RUNNER = path.join(here, 'backfill-bsd-past-season.mjs');
const NAME = 'bsd-past-season-backfill';
const SECRETS = ['BSD_API_TOKEN', 'CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID'];

/** All the findings for one workflow text: [] when it is wired as designed. `runnerText` is the runner's source (the file names it writes). */
async function judge(text, runnerText) {
  const bad = [];
  const tmp = path.join(os.tmpdir(), `${NAME}-wf-${process.pid}-${Math.floor(Math.random() * 1e9)}.yml`);
  fs.writeFileSync(tmp, text);
  const p = await parseYaml(text, tmp);
  fs.rmSync(tmp, { force: true });
  if (!p.ok) return [`does not parse: ${p.error}`];
  const d = p.doc, jobs = d.jobs || {};
  const on = d.on ?? d[true] ?? {};
  const stepsOf = (j) => (jobs[j] && jobs[j].steps) || [];
  const runs = (j) => stepsOf(j).map((s) => String(s.run || '')).join('\n');

  // triggers: by hand only, and a dispatch is a plan unless it says otherwise
  const triggers = typeof on === 'string' ? [on] : Array.isArray(on) ? on : Object.keys(on);
  if (JSON.stringify(triggers) !== JSON.stringify(['workflow_dispatch'])) bad.push(`the only trigger must be workflow_dispatch, it has ${JSON.stringify(triggers)}`);
  const inputs = (on.workflow_dispatch && on.workflow_dispatch.inputs) || {};
  if (!inputs.dry_run || String(inputs.dry_run.default) !== 'true' || inputs.dry_run.type !== 'choice' || JSON.stringify((inputs.dry_run.options || []).map(String)) !== JSON.stringify(['true', 'false'])) bad.push('a dispatch does not default to a plan (dry_run must be a choice of true or false, default true)');
  if (!inputs.max_calls || String(inputs.max_calls.default) !== '100') bad.push('max_calls does not default to the pilot (100)');
  if (!d.concurrency || d.concurrency.group !== NAME || d.concurrency['cancel-in-progress'] !== false) bad.push('concurrency must be one group that does not cancel a run in progress');
  if (!d.permissions || d.permissions.contents !== 'read') bad.push('the workflow default is not contents: read');

  // secrets: exactly one step of exactly one job holds them
  for (const j of Object.keys(jobs)) {
    const raw = JSON.stringify(jobs[j]);
    const holders = stepsOf(j).filter((s) => /secrets\./.test(JSON.stringify(s)));
    if (j === 'backfill') { if (holders.length !== 1) bad.push(`the backfill job must hold secrets in exactly one step, not ${holders.length}`); }
    else if (/secrets\./.test(raw)) bad.push(`the ${j} job holds a secret`);
    if (jobs[j].env && /secrets\./.test(JSON.stringify(jobs[j].env))) bad.push(`the ${j} job has a secret at job level`);
  }
  if (d.env && /secrets\./.test(JSON.stringify(d.env))) bad.push('a secret is in the workflow-level env');
  const holder = stepsOf('backfill').find((s) => SECRETS.every((k) => (s.env || {})[k] === `\${{ secrets.${k} }}`));
  if (!holder) bad.push('the backfill step does not hold all three secrets under their own names');
  else {
    const env = holder.env || {};
    if (String(env.DRY_RUN) !== '${{ inputs.dry_run }}') bad.push(`DRY_RUN is not the dispatch's own choice: ${env.DRY_RUN}`);
    if (String(env.MAX_CALLS) !== '${{ inputs.max_calls }}') bad.push(`MAX_CALLS is not the dispatch's own number: ${env.MAX_CALLS}`);
    if (Object.keys(env).sort().join() !== [...SECRETS, 'DRY_RUN', 'MAX_CALLS'].sort().join()) bad.push(`the secret step's env is not the three secrets, DRY_RUN and MAX_CALLS: ${Object.keys(env).join(', ')}`);
    if (String(holder.run).trim() !== 'node scripts/backfill-bsd-past-season.mjs') bad.push('the secret step runs something other than the runner script');
    if (!(Number(holder['timeout-minutes']) > 0)) bad.push('the secret step has no time limit of its own');
    if (holder.uses) bad.push('the secret step runs an action');
  }
  // the artifact is this run's: the reports an earlier run committed are removed before the runner starts, and the ledger is not
  const before = stepsOf('backfill').slice(0, Math.max(0, stepsOf('backfill').indexOf(holder)));
  if (!before.some((s) => String(s.run || '').trim() === `rm -f outbox/${NAME}-latest.json outbox/${NAME}-plan.json` && !s.if)) bad.push('the backfill job does not remove exactly the two earlier reports before the runner starts');
  for (const j of ['gate', 'verify', 'backfill', 'commit']) if (!jobs[j]) bad.push(`no ${j} job`);
  if (Object.keys(jobs).length !== 4) bad.push(`the workflow has ${Object.keys(jobs).length} jobs, not the four`);
  if (jobs.verify && jobs.verify.needs !== 'gate') bad.push('the verify job does not wait for the gate');
  if (jobs.backfill && !(Array.isArray(jobs.backfill.needs) && jobs.backfill.needs.includes('gate') && jobs.backfill.needs.includes('verify'))) bad.push('the backfill job does not wait for both gate and verify');
  if (jobs.backfill && jobs.backfill.if) bad.push('the backfill job has a condition of its own (it must run only when gate and verify passed)');
  if (jobs.commit && jobs.commit.needs !== 'backfill') bad.push('the commit job does not wait for the backfill job');
  for (const j of Object.keys(jobs)) if (!(Number(jobs[j]['timeout-minutes']) > 0)) bad.push(`the ${j} job has no time limit`);
  if (jobs.commit && !(jobs.commit.permissions && jobs.commit.permissions.contents === 'write')) bad.push('the commit job cannot write');
  for (const j of ['gate', 'verify', 'backfill']) if (jobs[j] && jobs[j].permissions && jobs[j].permissions.contents === 'write') bad.push(`the ${j} job can write`);
  for (const j of ['gate', 'verify', 'backfill']) for (const s of stepsOf(j)) if (s.uses && /checkout/.test(s.uses) && !(s.with && s.with['persist-credentials'] === false)) bad.push(`${j}: a checkout keeps the credential`);
  for (const j of Object.keys(jobs)) for (const s of stepsOf(j)) if (s.uses && !/^actions\/(checkout|setup-node|upload-artifact|download-artifact)@v\d+$/.test(s.uses)) bad.push(`${j}: an action that is not one of GitHub's own four: ${s.uses}`);
  for (const j of Object.keys(jobs)) for (const s of stepsOf(j)) if (s['continue-on-error']) bad.push(`${j}: a step may fail without failing the job`);

  // the gate: main only
  const main = stepsOf('gate').find((s) => /only on main/i.test(s.name || ''));
  if (!main || !/\[ "\$GITHUB_REF" = "refs\/heads\/main" \] \|\| \{[^}]*exit 1; \}/.test(String(main.run))) bad.push('the gate does not insist on main');

  // verify: the input is checked and the three checks run, with no secret
  if (!/\[ "\$MAX_CALLS" -ge 4 \] && \[ "\$MAX_CALLS" -le 20000 \] \|\| \{[^}]*exit 1; \}/.test(runs('verify'))) bad.push('verify does not hold max_calls to 4 to 20000');
  for (const c of ['check-player-rows.mjs', 'check-backfill-bsd-past-season.mjs', 'check-bsd-past-season-backfill-workflow.mjs']) {
    if (!stepsOf('verify').some((s) => String(s.run || '').trim() === `node scripts/${c}` && !s.if)) bad.push(`verify does not run scripts/${c} on every run`);
  }
  const harness = stepsOf('verify').find((s) => /--mutate/.test(String(s.run || '')));
  const harnessLines = harness ? String(harness.run).split('\n').map((l) => l.trim()).filter(Boolean) : [];
  if (!harness || harness.if || !harnessLines.includes('node scripts/check-bsd-past-season-backfill-workflow.mjs --mutate') || !harnessLines.includes('node scripts/check-backfill-bsd-past-season.mjs --mutate')) bad.push('verify does not run both harnesses of on-purpose breaks on every run');

  // the artifact: the commit job takes ONLY this run's, into its own directory
  const up = stepsOf('backfill').find((s) => /upload-artifact/.test(s.uses || ''));
  if (!up || up.with.name !== NAME || String(up.with.path).trim() !== `outbox/${NAME}-*.json`) bad.push(`the backfill job does not upload exactly outbox/${NAME}-*.json as ${NAME}`);
  if (!up || !/^always\(\)$/.test(String(up.if))) bad.push('the upload does not run when the script failed');
  const down = stepsOf('commit').find((s) => /download-artifact/.test(s.uses || ''));
  if (!down || down.with.name !== NAME) bad.push('the commit job does not download the artifact the backfill job uploads');
  if (!down || down.with.path !== 'artifact') bad.push('the commit job does not download into a directory of its own');
  const accept = stepsOf('commit').find((s) => s.id === 'accept');
  if (!accept) bad.push('no accept step');
  else {
    const r = String(accept.run);
    const names = new RegExp(`\\^${NAME}-\\(([a-z|]+)\\)\\\\\\.json\\$`).exec(r);
    const accepted = names ? names[1].split('|').sort() : [];
    if (JSON.stringify(accepted) !== JSON.stringify(['latest', 'ledger', 'plan'])) bad.push(`the accept step takes ${JSON.stringify(accepted)}, not latest, ledger and plan`);
    if (!r.includes(`for f in artifact/${NAME}-*.json; do`)) bad.push('the accept step does not read the artifact directory');
    if (!/-lt 1000000 \]/.test(r)) bad.push('the accept step does not bound the size of each file at 1 MB');
    if (!/node -e 'JSON\.parse\(require\("fs"\)\.readFileSync\(process\.argv\[1\],"utf8"\)\)' "\$f" \|\| \{[^}]*exit 1; \}/.test(r)) bad.push('the accept step does not parse each file as JSON');
    if (!/const skip=!!latest&&latest\.mode==="run"&&latest\.calls===0&&!latest\.stoppedBecause&&!latest\.partial;/.test(r)) bad.push('the accept step does not skip exactly a run that asked about no match (a plan is committed)');
    if (!/if\(latest&&plan\)\{[^}]*process\.exit\(1\);\}/.test(r)) bad.push('the accept step takes two reports from one artifact');
    const written = new Set([...runnerText.matchAll(new RegExp(`${NAME}-([a-z]+)\\.json`, 'g'))].map((m) => m[1]));
    for (const n of written) if (!accepted.includes(n)) bad.push(`the runner writes ${NAME}-${n}.json and the accept step refuses it`);
    for (const n of accepted) if (!written.has(n)) bad.push(`the accept step takes ${NAME}-${n}.json and the runner never writes it`);
  }
  const copy = stepsOf('commit').find((s) => /Put this run/.test(s.name || ''));
  if (!copy || !String(copy.run).includes(`for n in latest ledger plan; do`) || !String(copy.run).includes(`cp "artifact/${NAME}-$n.json" "outbox/${NAME}-$n.json"`)) bad.push('the copy into outbox is not exactly the report, the ledger and the plan');
  if (!copy || !/skip != 'true'/.test(String(copy.if))) bad.push('a run that asked about no match is copied into outbox');
  const commit = stepsOf('commit').find((s) => /probe-commit-retry/.test(String(s.run || '')));
  if (!commit || !String(commit.run).includes(`PROBE_PATHS='outbox/${NAME}-*.json'`)) bad.push(`the commit step does not commit exactly outbox/${NAME}-*.json`);
  if (!commit || !/skip != 'true'/.test(String(commit.if))) bad.push('a run that asked about no match is committed');
  const verdict = stepsOf('commit').find((s) => /stopped early/i.test(s.name || ''));
  if (!verdict || !String(verdict.run).includes(`"artifact/${NAME}-"`) || /outbox\//.test(String(verdict.run))) bad.push('the verdict reads a file from outbox (an earlier run\'s) instead of this run\'s artifact');
  if (!verdict || verdict.if) bad.push('the verdict does not run on every commit job');
  else {
    const r = String(verdict.run);
    for (const [what, re] of [['a stop', /if\(d\.stoppedBecause\)\{[^}]*process\.exit\(1\);\}/], ['a run that did not finish', /if\(d\.partial\)\{[^}]*process\.exit\(1\);\}/],
      ['a key that did not verify', /if\(d\.verified && \(d\.verified\.missing\.length\|\|d\.verified\.sizeDiffers\.length\|\|d\.verified\.unverified\)\)\{[^}]*process\.exit\(1\);\}/]]) {
      if (!re.test(r)) bad.push(`the verdict does not fail on ${what}`);
    }
  }
  if (jobs.commit && String(jobs.commit.if).replace(/\s+/g, ' ').trim() !== "${{ always() && needs.backfill.result != 'skipped' }}") bad.push('the commit job does not run after a failed backfill (and only when the backfill ran)');
  return bad;
}

const text = fs.readFileSync(WF, 'utf8');
const runnerText = fs.readFileSync(RUNNER, 'utf8');
const found = await judge(text, runnerText);

if (!process.argv.includes('--mutate')) {
  for (const f of found) console.log(`FAIL ${f}`);
  console.log(found.length === 0 ? `ok ${NAME}.yml is wired as designed (rules judged: triggers, secrets, jobs, gate, verify, artifact, commit)` : `${found.length} rule(s) broken`);
  process.exit(found.length === 0 ? 0 : 1);
}

// ---- --mutate: each break must turn the check red, with the anchor unique and applied
const M = (name, anchor, replacement) => ({ name, anchor, replacement });
const SECRET_STEP = '          DRY_RUN: ${{ inputs.dry_run }}\n          MAX_CALLS: ${{ inputs.max_calls }}\n        run: node scripts/backfill-bsd-past-season.mjs';
const MUTANTS = [
  M('the dispatch defaults to a write', "default: 'true'\n        type: choice", "default: 'false'\n        type: choice"),
  M('dry_run takes any text', "        type: choice\n        options:\n          - 'true'\n          - 'false'\n", ''),
  M('a schedule is added', 'on:\n  workflow_dispatch:', "on:\n  schedule:\n    - cron: '20 0 * * *'\n  workflow_dispatch:"),
  M('a pull_request trigger is added', 'on:\n  workflow_dispatch:', 'on:\n  pull_request:\n  workflow_dispatch:'),
  M('a push trigger is added', 'on:\n  workflow_dispatch:', 'on:\n  push:\n    branches: [main]\n  workflow_dispatch:'),
  M('the default cap is the whole backlog', "        default: '100'", "        default: '20000'"),
  M('DRY_RUN falls back to a write', 'DRY_RUN: ${{ inputs.dry_run }}', "DRY_RUN: ${{ inputs.dry_run || 'false' }}"),
  M('the cap is written in', 'MAX_CALLS: ${{ inputs.max_calls }}\n        run: node scripts/backfill', "MAX_CALLS: '2000'\n        run: node scripts/backfill"),
  M('the secret step runs something else first', '        run: node scripts/backfill-bsd-past-season.mjs', '        run: |\n          env | sort\n          node scripts/backfill-bsd-past-season.mjs'),
  M('the secret step is handed another variable', SECRET_STEP, SECRET_STEP.replace('        run:', '          BSD_BASE: http://127.0.0.1:1\n        run:')),
  M('the BSD token is in the verify job', "      - name: The runner, against stand-in servers on this machine\n        run: node", "      - name: The runner, against stand-in servers on this machine\n        env:\n          BSD_API_TOKEN: ${{ secrets.BSD_API_TOKEN }}\n        run: node"),
  M('a secret is at job level in the commit job', "  commit:\n    needs: backfill\n", "  commit:\n    needs: backfill\n    env:\n      CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}\n"),
  M('a second step of the backfill job holds a secret', "      - name: Hand the artifacts to the commit job\n        if: always()\n", "      - name: Hand the artifacts to the commit job\n        if: always()\n        env:\n          BSD_API_TOKEN: ${{ secrets.BSD_API_TOKEN }}\n"),
  M('the Cloudflare token is dropped from the secret step', '          CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}\n          CLOUDFLARE_ACCOUNT_ID', '          CLOUDFLARE_ACCOUNT_ID'),
  M('the secret step has no limit of its own', '        timeout-minutes: 300\n', ''),
  M('a job has no time limit', "  gate:\n    runs-on: ubuntu-latest\n    timeout-minutes: 5\n", "  gate:\n    runs-on: ubuntu-latest\n"),
  M('the gate does not insist on main', '[ "$GITHUB_REF" = "refs/heads/main" ] ||', '[ "$GITHUB_REF" != "refs/heads/none" ] ||'),
  M('the gate only warns', 'got $GITHUB_REF"; exit 1; }', 'got $GITHUB_REF"; }'),
  M('the backfill job does not wait for the verify job', 'needs: [gate, verify]', 'needs: [gate]'),
  M('the backfill job runs whatever the checks said', "    needs: [gate, verify]\n    runs-on: ubuntu-latest\n", "    needs: [gate, verify]\n    if: always()\n    runs-on: ubuntu-latest\n"),
  M('the commit job runs only after a clean backfill', "if: ${{ always() && needs.backfill.result != 'skipped' }}", "if: ${{ needs.backfill.result == 'success' }}"),
  M('a run can be cancelled in progress', 'cancel-in-progress: false', 'cancel-in-progress: true'),
  M('the backfill job can write to the repository', "    timeout-minutes: 330\n    permissions:\n      contents: read", "    timeout-minutes: 330\n    permissions:\n      contents: write"),
  M('a checkout keeps the credential in the backfill job', "    timeout-minutes: 330\n    permissions:\n      contents: read\n    steps:\n      - uses: actions/checkout@v4\n        with:\n          persist-credentials: false\n", "    timeout-minutes: 330\n    permissions:\n      contents: read\n    steps:\n      - uses: actions/checkout@v4\n"),
  M('an outside action runs in the backfill job', "          node-version: '22'\n      # The reports an earlier run", "          node-version: '22'\n      - uses: someone/some-action@v1\n      # The reports an earlier run"),
  M('an earlier run\'s reports stay in the checkout', "      - name: Start without an earlier run's reports\n        run: rm -f outbox/bsd-past-season-backfill-latest.json outbox/bsd-past-season-backfill-plan.json\n", ''),
  M('the ledger is removed with the reports', 'run: rm -f outbox/bsd-past-season-backfill-latest.json outbox/bsd-past-season-backfill-plan.json', 'run: rm -f outbox/bsd-past-season-backfill-latest.json outbox/bsd-past-season-backfill-plan.json outbox/bsd-past-season-backfill-ledger.json'),
  M('the reports are removed after the runner', "      - name: Start without an earlier run's reports\n        run: rm -f outbox/bsd-past-season-backfill-latest.json outbox/bsd-past-season-backfill-plan.json\n", "      - name: Start without an earlier run's reports\n        if: ${{ false }}\n        run: rm -f outbox/bsd-past-season-backfill-latest.json outbox/bsd-past-season-backfill-plan.json\n"),
  M('two reports in one artifact are accepted', 'if(latest&&plan){console.error("two reports in the artifact: one of them is not this run\\u0027s");process.exit(1);}', ''),
  M('a plan is not committed', 'const skip=!!latest&&latest.mode==="run"', 'const skip=!latest||latest.mode==="run"'),
  M('the cap is not checked', '&& [ "$MAX_CALLS" -ge 4 ] && [ "$MAX_CALLS" -le 20000 ] ||', '||'),
  M('the rules check is not run', 'run: node scripts/check-player-rows.mjs', 'run: echo skipped'),
  M('the runner check is not run', 'run: node scripts/check-backfill-bsd-past-season.mjs\n      - name: This workflow', 'run: echo skipped\n      - name: This workflow'),
  M('the wiring check is not run', 'run: node scripts/check-bsd-past-season-backfill-workflow.mjs\n      - name: The harnesses', 'run: echo skipped\n      - name: The harnesses'),
  M('the runner\'s breaks are not run', '          node scripts/check-backfill-bsd-past-season.mjs --mutate\n', ''),
  M('the wiring\'s breaks are not run', '          node scripts/check-bsd-past-season-backfill-workflow.mjs --mutate\n', ''),
  M('the breaks run only when asked', "      - name: The harnesses still catch every break\n        run: |", "      - name: The harnesses still catch every break\n        if: ${{ false }}\n        run: |"),
  M('a check may fail without stopping the run', "        run: node scripts/check-player-rows.mjs\n", "        run: node scripts/check-player-rows.mjs\n        continue-on-error: true\n"),
  M('the artifact has another name in the upload', "          name: bsd-past-season-backfill\n          path: |", "          name: bsd-past-season-backfill-files\n          path: |"),
  M('the upload takes every outbox file', "            outbox/bsd-past-season-backfill-*.json\n          if-no-files-found", "            outbox/*.json\n          if-no-files-found"),
  M('the upload skips a failed script', "if: always()\n        uses: actions/upload-artifact@v4", "uses: actions/upload-artifact@v4"),
  M('the commit job downloads into outbox', '          path: artifact\n', '          path: outbox\n'),
  M('the ledger is not an accepted name', '(latest|ledger|plan)\\.json$', '(latest|plan)\\.json$'),
  M('a name the runner never writes is accepted', '(latest|ledger|plan)\\.json$', '(latest|ledger|plan|extra)\\.json$'),
  M('the plan is not copied into outbox', 'for n in latest ledger plan; do', 'for n in latest ledger; do'),
  M('the size bound is dropped', '-lt 1000000', '-lt 100000000'),
  M('the files are no longer parsed', "node -e 'JSON.parse(require(\"fs\").readFileSync(process.argv[1],\"utf8\"))' \"$f\" || { echo \"$b is not JSON\"; exit 1; }", 'true'),
  M('a run that asked nothing but stopped is skipped', '&&latest.calls===0&&!latest.stoppedBecause&&!latest.partial;', '&&latest.calls===0;'),
  M('a run that asked about no match is committed', "if: ${{ steps.accept.outputs.skip != 'true' }}\n        run: |\n          PROBE_AUTHOR_NAME", "if: ${{ true }}\n        run: |\n          PROBE_AUTHOR_NAME"),
  M('the commit takes any outbox file', "PROBE_PATHS='outbox/bsd-past-season-backfill-*.json'", "PROBE_PATHS='outbox/*.json'"),
  M('the verdict reads an earlier run\'s file', 'fs.readFileSync("artifact/bsd-past-season-backfill-"+n+".json","utf8"));}catch{return null;}};\n            const d=f("latest")||f("plan");', 'fs.readFileSync("outbox/bsd-past-season-backfill-"+n+".json","utf8"));}catch{return null;}};\n            const d=f("latest")||f("plan");'),
  M('the verdict forgets a listing that failed', '||d.verified.unverified', ''),
  M('the verdict forgets a stop', 'if(d.stoppedBecause){console.error("STOPPED: "+d.stoppedBecause);process.exit(1);}', ''),
  M('the verdict forgets a run that did not finish', 'if(d.partial){console.error("PARTIAL: the run did not finish");process.exit(1);}', ''),
  M('the verdict runs only on success', "      - name: A run that stopped early is not a clean run\n        run: |", "      - name: A run that stopped early is not a clean run\n        if: ${{ success() }}\n        run: |"),
];

let bad = 0, caught = 0;
if (found.length) { console.log(`CONTROL the unmodified workflow is not clean: ${found.join('; ')}`); process.exit(1); }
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
const renamed = runnerText.replace(/bsd-past-season-backfill-ledger\.json/g, 'bsd-past-season-backfill-ledgerx.json');
const rr = await judge(text, renamed);
if (rr.length) { caught++; console.log('CAUGHT   the runner writes a file name the workflow does not accept'); } else { bad++; console.log('NOT CAUGHT the runner writes a file name the workflow does not accept'); }
const total = MUTANTS.length + 1;
console.log(`\n${caught} of ${total} mutations caught; controls ok`);
process.exit(bad === 0 ? 0 : 1);
