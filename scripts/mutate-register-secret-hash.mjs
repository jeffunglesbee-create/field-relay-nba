#!/usr/bin/env node
// Rule 90 for scripts/register-secret-hash.mjs: the check has only ever passed until it has been made to fail.
//
// Each mutant breaks one thing the script exists to get right, in a COPY of the script (next to an unmodified copy of the probe it imports),
// and its own self-test must then exit non-zero. Before any result is reported the harness asserts for every mutant that its anchor occurs
// exactly once in the source and that the copy differs from the original: "NOT CAUGHT" with nothing mutated would be worse than no test
// (Rule 90, corollary for the harness). It also runs the unmutated source first, which has to pass: a self-test that fails on clean source
// would "catch" every mutant for the wrong reason.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(here, 'register-secret-hash.mjs');
const PROBE = path.join(here, 'pat-identity-probe.mjs');
const original = fs.readFileSync(SRC, 'utf8');

const R = String.raw;
const MUTANTS = [
  ['the gate is skipped (a dead value is filed)', 'if (!live) return { code: 4', 'if (false) return { code: 4'],
  ['the gate is inverted (only a dead value is filed)', 'if (!live) return { code: 4', 'if (live) return { code: 4'],
  ['a shut gate exits 0 instead of 4', 'return { code: 4, message: `the gate is shut', 'return { code: 0, message: `the gate is shut'],
  ['a record that is not usable exits 0', 'catch (e) { return { code: 1, message: `the gate record is not usable', 'catch (e) { return { code: 0, message: `the gate record is not usable'],
  ['an empty value is accepted (the hash of nothing is filed)', "if (typeof secret !== 'string' || secret.length === 0) return", "if (typeof secret !== 'string') return"],
  ['the maximum is written as 1, not 0', '${glue}${hash}  0  ${label}', '${glue}${hash}  1  ${label}'],
  ['the hash is SHA-1', "crypto.createHash('sha256').update(s, 'utf8')", "crypto.createHash('sha1').update(s, 'utf8')"],
  ['an already-registered hash is filed again', 'const existing = entriesOf(registryText).find((e) => e.sha === hash);', 'const existing = undefined;'],
  ['the line is glued onto a last line with no newline', R`const glue = registryText.endsWith('\n') || registryText === '' ? '' : '\n';`, "const glue = '';"],
  ['the value is printed in the success line', 'message: `registered sha256 ${hash} at max 0 as', 'message: `registered ${secret} sha256 ${hash} at max 0 as'],
  ['a label that contains the value is accepted', R`/[\r\n]/.test(label) || label.includes(secret))`, R`/[\r\n]/.test(label))`],
  ['a label that spans lines is accepted', R` || /[\r\n]/.test(label)`, ''],
  ['a missing registry is not noticed', 'if (!fs.existsSync(registryPath))', 'if (false)'],
];

function selfTestOn(file) {
  return spawnSync(process.execPath, [file, '--self-test'], { encoding: 'utf8' });
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'register-hash-mutants-'));
let bad = 0;
try {
  fs.copyFileSync(PROBE, path.join(dir, 'pat-identity-probe.mjs'));
  const clean = path.join(dir, 'register-secret-hash.mjs');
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
    fs.writeFileSync(clean, mutated);
    const r = selfTestOn(clean);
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
