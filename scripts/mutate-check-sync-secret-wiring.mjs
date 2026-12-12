#!/usr/bin/env node
// Rule 90 for scripts/check-sync-secret-wiring.mjs: the check has only ever passed until it has been made to fail.
//
// Each mutant breaks the WORKFLOW in the way the check exists to catch, in a COPY (the check takes --workflow FILE), and the check must then
// exit non-zero. Before any result is reported the harness asserts for every mutant that its anchor occurs exactly once in the workflow and
// that the copy differs from the original ("NOT CAUGHT" with nothing mutated is worse than no test), and it runs the check on the unmutated
// workflow first, which has to pass: a check that fails on a clean workflow would "catch" every mutant for the wrong reason.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const WF = path.join(root, '.github/workflows/sync-secret-to-worker.yml');
const CHECK = path.join(here, 'check-sync-secret-wiring.mjs');
const original = fs.readFileSync(WF, 'utf8');

const MUTANTS = [
  ['sync writes the secret name, not the resolved binding', '\\"name\\":\\"${BINDING}\\"', '\\"name\\":\\"${SECRET_NAME}\\"'],
  ['field-deploy is dropped from the shell case', 'field-relay-nba|field-claude-proxy|field-deploy) ;;', 'field-relay-nba|field-claude-proxy) ;;'],
  ['the resolve step does nothing', 'run: node scripts/worker-secret-target.mjs "$TARGET_WORKER" "$SECRET_NAME" >> "$GITHUB_OUTPUT"', 'run: echo resolved'],
  ['the resolve step is given its arguments the wrong way round', 'worker-secret-target.mjs "$TARGET_WORKER" "$SECRET_NAME"', 'worker-secret-target.mjs "$SECRET_NAME" "$TARGET_WORKER"'],
  ['the empty-binding guard is removed', 'if [ -z "$BINDING" ]; then echo', 'if false; then echo'],
  ['the worker is not interpolated into the URL', '/workers/scripts/${WORKER}/secrets', '/workers/scripts/field-relay-nba/secrets'],
  ['the sync step prints the value', 'echo "Syncing $SECRET_NAME → $WORKER as $BINDING..."', 'echo "Syncing $SECRET_VALUE → $WORKER as $BINDING..."'],
  ['the sync job is granted id-token: write', 'jobs:\n  sync:\n    runs-on: ubuntu-latest\n', 'jobs:\n  sync:\n    runs-on: ubuntu-latest\n    permissions:\n      id-token: write\n'],
  ['the workflow as a whole is granted id-token: write', 'permissions:\n  contents: read\n\njobs:', 'permissions:\n  contents: read\n  id-token: write\n\njobs:'],
  ['verify-courier runs for every worker', "if: inputs.worker == 'field-deploy'", 'if: true'],
  ['verify-courier does not wait for the sync', '    needs: sync\n', ''],
  ['verify-courier is not granted id-token: write', '      id-token: write\n      contents: read\n    steps:', '      contents: read\n    steps:'],
  ['field-deploy is dropped from the worker choice', '          - field-claude-proxy\n          - field-deploy\n', '          - field-claude-proxy\n'],
  ['the probe targets a real file', 'FILE="outbox/.courier-liveness-$(cat /proc/sys/kernel/random/uuid)"', 'FILE="HANDOFF.md"'],
  ['the probe targets the wrong repository', '\\"repo\\":\\"field-relay-nba\\"', '\\"repo\\":\\"jubilant-bassoon\\"'],
  ['the OIDC token is not masked', 'echo "::add-mask::$TOKEN"', 'true'],
  ['the probe passes on "Deleted" without stopping at once', "if echo \"$OUT\" | grep -q 'Deleted '; then", 'if false; then'],
  ['the probe accepts any ok:true', " && echo \"$OUT\" | grep -q 'already absent'; then", '; then'],
  ['the probe accepts "already absent" without ok:true', "if echo \"$OUT\" | grep -q '\"ok\":true' && echo", "if echo \"$OUT\" | grep -q 'already' && echo"],
  ['the probe does not retry', 'for attempt in 1 2 3 4 5 6; do', 'for attempt in 1; do'],
  ['the probe passes with no OIDC token', 'if [ -z "$TOKEN" ] || [ "$TOKEN" = "null" ]; then echo "❌ no OIDC token"; exit 1; fi', 'true'],
  ['the probe sends the wrong bearer', '-H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json"', '-H "Authorization: Bearer $ACTIONS_ID_TOKEN_REQUEST_TOKEN" -H "Content-Type: application/json"'],
];

const runCheck = (file) => spawnSync(process.execPath, [CHECK, '--workflow', file], { encoding: 'utf8' });

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sync-wiring-mutants-'));
let bad = 0;
try {
  const copy = path.join(dir, 'sync-secret-to-worker.yml');
  fs.writeFileSync(copy, original);
  const base = runCheck(copy);
  if (base.status !== 0) {
    console.log('BASELINE FAILED: the check does not pass on the unmutated workflow, so no mutant result means anything');
    console.log(base.stdout.split('\n').filter((l) => l.startsWith('FAIL')).join('\n'));
    process.exit(1);
  }
  console.log('baseline  the check passes on the unmutated workflow');

  let caught = 0;
  MUTANTS.forEach(([name, from, to], i) => {
    const hits = original.split(from).length - 1;
    if (hits !== 1) { console.log(`ANCHOR ERROR  #${i + 1} ${name}: anchor occurs ${hits} times, needs exactly 1`); bad++; return; }
    const mutated = original.replace(from, () => to);
    if (mutated === original) { console.log(`NOT APPLIED  #${i + 1} ${name}`); bad++; return; }
    fs.writeFileSync(copy, mutated);
    const r = runCheck(copy);
    if (r.status === 0) { console.log(`NOT CAUGHT   #${i + 1} ${name}`); bad++; return; }
    caught++;
    const first = r.stdout.split('\n').find((l) => l.startsWith('FAIL'));
    console.log(`caught       #${i + 1} ${name}  <- ${first ? first.slice(6, 80) : (r.stderr.split('\n')[0] || '(crashed)').slice(0, 80)}`);
  });
  console.log(`\nmutants: ${caught} of ${MUTANTS.length} caught, anchors unique and applied for ${MUTANTS.length - bad}`);
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
process.exit(bad === 0 ? 0 : 1);
