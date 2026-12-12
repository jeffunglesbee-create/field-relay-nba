#!/usr/bin/env node
// Rule 90 for scripts/pat-identity-probe.mjs: the check has only ever passed until it has been made to fail.
//
// Each mutant breaks one thing the probe exists to get right, in a COPY of the script, and its own
// self-test must then exit non-zero. Before any result is reported the harness asserts for every
// mutant that its anchor occurs exactly once in the source and that the copy differs from the original:
// "NOT CAUGHT" with nothing mutated would be worse than no test (Rule 90, corollary for the harness).
// It also runs the unmutated source first, which has to pass: a self-test that fails on clean source
// would "catch" every mutant for the wrong reason.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(here, 'pat-identity-probe.mjs');
const original = fs.readFileSync(SRC, 'utf8');

const MUTANTS = [
  ['scope sets compared by prefix only (a subset matches)', 'return x.length === y.length && x.every((v, i) => v === y[i]);', 'return x.every((v, i) => v === y[i]);'],
  ['scopes header read with a case-sensitive lookup (the 2026-08-09 bug)', "facts.scopesHeader = res.headers.get('x-oauth-scopes');", "facts.scopesHeader = Object.fromEntries(res.headers)['X-OAuth-Scopes'] ?? null;"],
  ['error text is not scrubbed of the value', "return text.split(secret).join('[value removed]');", 'return text;'],
  ['401 no longer means DEAD', 'if (f.status === 401) {', 'if (f.status === 402) {'],
  ['any status from 401 up means DEAD (a 503 is called dead)', 'if (f.status === 401) {', 'if (f.status >= 401) {'],
  ['a token with no scopes header is not recognised as non-classic', 'if (f.scopesHeader === null) {', 'if (false) {'],
  ['expiry tolerance widened to five days', 'return Math.abs(a - b) <= DAY_MS;', 'return Math.abs(a - b) <= 5 * DAY_MS;'],
  ['a missing expiry header counts as a match', 'if (headerValue === null) return false;\n  const got', 'if (headerValue === null) return true;\n  const got'],
  ['the exposed profile no longer exits red', "exit: 3, text: 'Authenticates as a classic token with scopes repo", "exit: 0, text: 'Authenticates as a classic token with scopes repo"],
  ['the value is printed as the class', 'valueClass: classOfValue(secret),', 'valueClass: secret,'],
  ['the COVERAGE line is dropped', "    'COVERAGE             checked 1 secret", "    'checked 1 secret"],
  ['the prefix table calls a fine-grained token classic', "['github_pat_', 'fine-grained personal access token'],", "['github_pat_', 'classic personal access token'],"],
  ['the dead-value gate opens on anything but DEAD', "return record.verdict === 'DEAD';", "return record.verdict !== 'DEAD';"],
  ['the dead-value gate opens on any verdict that starts with D (DIFFERENT-PROFILE)', "return record.verdict === 'DEAD';", "return record.verdict.startsWith('D');"],
  ['the dead-value gate no longer rejects a record with no verdict', "typeof record.verdict !== 'string') throw", "false) throw"],
  ['the live-value gate opens on any 200 (MATCHES-EXPOSED-PROFILE included)', "return record.verdict === 'DIFFERENT-PROFILE' && record.status === 200;", "return record.status === 200;"],
  ['the live-value gate also opens on MATCHES-EXPOSED-PROFILE', "return record.verdict === 'DIFFERENT-PROFILE' && record.status === 200;", "return (record.verdict === 'DIFFERENT-PROFILE' || record.verdict === 'MATCHES-EXPOSED-PROFILE') && record.status === 200;"],
  ['the live-value gate no longer requires a 200', "return record.verdict === 'DIFFERENT-PROFILE' && record.status === 200;", "return record.verdict === 'DIFFERENT-PROFILE';"],
  ['the live-value gate is inverted', "return record.verdict === 'DIFFERENT-PROFILE' && record.status === 200;", "return record.verdict !== 'DIFFERENT-PROFILE' && record.status === 200;"],
  ['the live-value gate no longer rejects a record whose status is not a number', "typeof record.status !== 'number') throw", "false) throw"],
];

function selfTestOn(file) {
  return spawnSync(process.execPath, [file, '--self-test'], { encoding: 'utf8' });
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pat-probe-mutants-'));
let bad = 0;
try {
  const clean = path.join(dir, 'clean.mjs');
  fs.writeFileSync(clean, original);
  const base = selfTestOn(clean);
  if (base.status !== 0) {
    console.log('BASELINE FAILED: the unmutated self-test does not pass, so no mutant result means anything');
    console.log(base.stdout.split('\n').filter((l) => l.startsWith('FAIL')).join('\n'));
    process.exit(1);
  }
  console.log('baseline  unmutated self-test passes');

  let caught = 0;
  MUTANTS.forEach(([name, from, to], i) => {
    const hits = original.split(from).length - 1;
    if (hits !== 1) { console.log(`ANCHOR ERROR  #${i + 1} ${name}: anchor occurs ${hits} times, needs exactly 1`); bad++; return; }
    const mutated = original.replace(from, () => to);
    if (mutated === original) { console.log(`NOT APPLIED  #${i + 1} ${name}`); bad++; return; }
    const file = path.join(dir, `m${i + 1}.mjs`);
    fs.writeFileSync(file, mutated);
    const r = selfTestOn(file);
    if (r.status === 0) { console.log(`NOT CAUGHT   #${i + 1} ${name}`); bad++; return; }
    caught++;
    const first = r.stdout.split('\n').find((l) => l.startsWith('FAIL'));
    console.log(`caught       #${i + 1} ${name}${first ? `  <- ${first.slice(6, 70)}` : '  <- (crashed)'}`);
  });
  console.log(`\nmutants: ${caught} of ${MUTANTS.length} caught, anchors unique and applied for ${MUTANTS.length - bad}`);
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
process.exit(bad === 0 ? 0 : 1);
