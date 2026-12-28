#!/usr/bin/env node
/**
 * mutate-run-mutant-shards.mjs — each assertion of scripts/run-mutant-shards.mjs taken away or weakened must turn its self-test red.
 * A mutant counts only when the self-test ran to its own summary and reported a failure: a crash proves nothing.
 */
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const src = readFileSync('scripts/run-mutant-shards.mjs', 'utf8');
const M = [
  ['a red part passes', "if (code !== 0) faults.push(", "if (false) faults.push("],
  ['a part that says nothing passes', "if (!head) { faults.push(`part ${k} did not say it ran shard ${k} of ${n}`); continue; }", "if (!head) continue;"],
  ['any shard number is accepted as this part\'s', "`^shard ${k} of ${n}: ", "`^shard \\\\d+ of ${n}: "],
  ['the parts may disagree on the table', "else if (total !== all) faults.push(", "else if (false) faults.push("],
  ['missing verdicts pass', "if (printed !== mine) faults.push(", "if (false) faults.push("],
  ['a gap in the parts passes', "if (!total || sized !== total) faults.push(", "if (false) faults.push("],
  ['the parts are never given their shard', "MUTANT_SHARD: `${k}/${n}`", "MUTANT_SHARD: `0/1`"],
  ['only the first part is run', "Array.from({ length: n }, (_, k) => part(harness, k, n))", "[part(harness, 0, n)]"],
];

const dir = mkdtempSync(join(tmpdir(), 'mut-shards-'));
const run = text => {
  const file = join(dir, 'runner.mjs');
  writeFileSync(file, text);
  const r = spawnSync(process.execPath, [file, '--self-test'], { encoding: 'utf8', timeout: 60000 });
  const m = /^self-test: (\d+) of (\d+) passed$/m.exec(r.stdout || '');
  if (!m) return 'error';
  return r.status === 0 && m[1] === m[2] ? 'pass' : r.status !== 0 && Number(m[1]) < Number(m[2]) ? 'red' : 'error';
};
if (run(src) !== 'pass') { console.log('FAIL: the self-test is already red on an unmutated copy'); rmSync(dir, { recursive: true, force: true }); process.exit(1); }
let caught = 0;
for (const [label, anchor, to] of M) {
  const n = src.split(anchor).length - 1;
  if (n !== 1) { console.log(`NOT APPLIED  ${label}  (anchor found ${n} times)`); continue; }
  const v = run(src.replace(anchor, () => to));
  if (v === 'red') { caught++; console.log(`CAUGHT       ${label}`); }
  else console.log(`${v === 'pass' ? 'NOT CAUGHT ' : 'HARNESS ERR'}  ${label}`);
}
rmSync(dir, { recursive: true, force: true });
console.log(`\n${M.length} mutations: ${caught} caught`);
process.exit(caught === M.length ? 0 : 1);
