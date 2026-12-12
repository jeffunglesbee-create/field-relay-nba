#!/usr/bin/env node
// Rule 90 for scripts/worker-secret-target.mjs: the self-test has only ever passed until it has been made to fail.
//
// Each mutant breaks one rule the script exists to enforce, in a COPY of the script, and its own self-test must then exit non-zero. Before
// any result is reported the harness asserts for every mutant that its anchor occurs exactly once in the source and that the copy differs
// from the original ("NOT CAUGHT" with nothing mutated is worse than no test), and it runs the unmutated source first, which has to pass.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(here, 'worker-secret-target.mjs');
const original = fs.readFileSync(SRC, 'utf8');

const MUTANTS = [
  ['the Courier mapping is dropped (RELAY_GH_PAT lands under its own name)', 'return { ok: true, binding: COURIER_PAIR.binding };', 'return { ok: true, binding: secretName };'],
  ['the Courier maps to the wrong binding name', "binding: 'GITHUB_PAT' }", "binding: 'GH_PAT' }"],
  ['the Courier accepts any secret name', 'if (secretName !== COURIER_PAIR.secret) return', 'if (false) return'],
  ['the Courier accepts the binding name as a source name', 'if (secretName !== COURIER_PAIR.secret) return', 'if (secretName !== COURIER_PAIR.secret && secretName !== COURIER_PAIR.binding) return'],
  ['the Courier accepts a prefix of the pair name', 'if (secretName !== COURIER_PAIR.secret) return', 'if (!secretName.startsWith(COURIER_PAIR.secret)) return'],
  ['an unknown worker is accepted', "return { ok: false, reason: `unknown worker ${JSON.stringify(worker)}` };", 'return { ok: true, binding: secretName };'],
  ['the relay worker is remapped like the Courier', 'if (SAME_NAME_WORKERS.includes(worker)) return { ok: true, binding: secretName };', "if (SAME_NAME_WORKERS.includes(worker)) return { ok: true, binding: secretName === 'RELAY_GH_PAT' ? 'GITHUB_PAT' : secretName };"],
  ['a same-name worker alters the name', 'if (SAME_NAME_WORKERS.includes(worker)) return { ok: true, binding: secretName };', 'if (SAME_NAME_WORKERS.includes(worker)) return { ok: true, binding: secretName.toUpperCase() };'],
  ['the identifier check is removed (a quote can break the JSON body)', "if (typeof secretName !== 'string' || !IDENT.test(secretName)) return", "if (typeof secretName !== 'string') return"],
  ['the identifier check accepts spaces', 'export const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;', 'export const IDENT = /^[A-Za-z_][A-Za-z0-9_ ]*$/;'],
  ['the identifier check is not anchored at the end', 'export const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;', 'export const IDENT = /^[A-Za-z_][A-Za-z0-9_]*/;'],
  ['the claude-proxy worker is dropped from the allowed list', "['field-relay-nba', 'field-claude-proxy']", "['field-relay-nba']"],
  ['a refusal exits 0', 'process.exit(1); }\n  console.log(`binding=', 'process.exit(0); }\n  console.log(`binding='],
];

const CLI_MUTANTS = new Set(['a refusal exits 0']);

function selfTestOn(file) {
  return spawnSync(process.execPath, [file, '--self-test'], { encoding: 'utf8' });
}
function cliOn(file, worker, secret) {
  return spawnSync(process.execPath, [file, worker, secret], { encoding: 'utf8' });
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'worker-target-mutants-'));
let bad = 0;
try {
  const clean = path.join(dir, 'worker-secret-target.mjs');
  fs.writeFileSync(clean, original);
  const base = selfTestOn(clean);
  if (base.status !== 0) {
    console.log('BASELINE FAILED: the unmutated self-test does not pass, so no mutant result means anything');
    console.log(base.stdout.split('\n').filter((l) => l.startsWith('FAIL')).join('\n'));
    process.exit(1);
  }
  console.log('baseline  unmutated self-test passes');
  const baseCli = cliOn(clean, 'field-deploy', 'CLOUDFLARE_API_TOKEN');
  if (baseCli.status === 0) { console.log('BASELINE FAILED: the unmutated CLI exits 0 on a refusal'); process.exit(1); }
  console.log(`baseline  unmutated CLI refuses with exit ${baseCli.status}`);

  let caught = 0;
  MUTANTS.forEach(([name, from, to], i) => {
    const hits = original.split(from).length - 1;
    if (hits !== 1) { console.log(`ANCHOR ERROR  #${i + 1} ${name}: anchor occurs ${hits} times, needs exactly 1`); bad++; return; }
    const mutated = original.replace(from, () => to);
    if (mutated === original) { console.log(`NOT APPLIED  #${i + 1} ${name}`); bad++; return; }
    fs.writeFileSync(clean, mutated);
    // The self-test calls resolveBinding directly; the exit-code mutant lives in the CLI wrapper, so it is judged on the CLI, where a refusal
    // must exit non-zero (the clean baseline for that is asserted above) and the mutant is caught when it exits 0 instead.
    const isCli = CLI_MUTANTS.has(name);
    const r = isCli ? cliOn(clean, 'field-deploy', 'CLOUDFLARE_API_TOKEN') : selfTestOn(clean);
    const caughtIt = isCli ? r.status === 0 : r.status !== 0;
    if (!caughtIt) { console.log(`NOT CAUGHT   #${i + 1} ${name}`); bad++; return; }
    caught++;
    const first = r.stdout.split('\n').find((l) => l.startsWith('FAIL'));
    console.log(`caught       #${i + 1} ${name}${first ? `  <- ${first.slice(6, 70)}` : '  <- (cli exit code / crashed)'}`);
  });
  console.log(`\nmutants: ${caught} of ${MUTANTS.length} caught, anchors unique and applied for ${MUTANTS.length - bad}`);
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
process.exit(bad === 0 ? 0 : 1);
