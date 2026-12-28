#!/usr/bin/env node
/**
 * run-mutant-shards.mjs — one mutation harness in n processes side by side, by the harness's own MUTANT_SHARD=k/n.
 *
 *   node scripts/run-mutant-shards.mjs <harness.mjs> <n>
 *   node scripts/run-mutant-shards.mjs --self-test        stub harnesses: the green one, and every way the parts can fall short
 *
 * Exit 0 only when every part exits 0 AND the parts add up to the whole table: each part says which shard it ran, they agree on the
 * total M, their sizes sum to M, and each printed as many verdicts as it has mutations. A part that ran nothing, or a harness that
 * does not read MUTANT_SHARD, is red. Each part must be safe beside the others (its own temporary files).
 *
 * Written 2026-12-28 (owner: "Yes"): scripts/mutate-cbbd-proxy.mjs took 990 s one mutation at a time, mostly the check's own timers,
 * and 137 s as 8 parts with the same 433 verdicts.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const VERDICT = /^(CAUGHT|NOT CAUGHT|HARNESS ERR|NOT APPLIED) /gm;

const part = (harness, k, n) => new Promise(resolve => {
  const child = spawn(process.execPath, [harness], { env: { ...process.env, MUTANT_SHARD: `${k}/${n}` } });
  let out = '';
  child.stdout.on('data', d => { out += d; });
  child.stderr.on('data', d => { out += d; });
  child.on('close', code => resolve({ k, code, out }));
});

export async function runShards(harness, n, write = s => process.stdout.write(s)) {
  const parts = await Promise.all(Array.from({ length: n }, (_, k) => part(harness, k, n)));
  const faults = [];
  let total = null, sized = 0;
  for (const { k, code, out } of parts) {
    write(out);
    if (code !== 0) faults.push(`part ${k} exited ${code}`);
    const head = new RegExp(`^shard ${k} of ${n}: (\\d+) of (\\d+) mutations$`, 'm').exec(out);
    if (!head) { faults.push(`part ${k} did not say it ran shard ${k} of ${n}`); continue; }
    const [mine, all] = [Number(head[1]), Number(head[2])];
    if (total === null) total = all;
    else if (total !== all) faults.push(`part ${k} counts ${all} mutations, an earlier part ${total}`);
    const printed = (out.match(VERDICT) || []).length;
    if (printed !== mine) faults.push(`part ${k} printed ${printed} verdicts for its ${mine} mutations`);
    sized += mine;
  }
  if (!total || sized !== total) faults.push(`the parts add up to ${sized} of ${total ?? 'an unknown number of'} mutations`);
  return { faults, total, sized };
}

// ── self-test ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
// A stub harness with 10 mutations that shards the way the real one does; each FAULT is one way a run can fall short.
const STUB = `
const [k, n] = (process.env.MUTANT_SHARD || '0/1').split('/').map(Number);
const fault = process.argv[1].split('-').pop().replace('.mjs', '');
if (fault === 'silent' && k === 2) process.exit(0);
let mine = [...Array(10).keys()].filter(i => i % n === k);
if (fault === 'ignores') mine = [...Array(10).keys()];
if (fault === 'gap') mine = mine.filter(i => i < 8);
const all = fault === 'disagree' && k === 1 ? 12 : 10;
const said = fault === 'mislabels' && k === 1 ? 0 : k;
if (fault !== 'ignores') console.log('shard ' + said + ' of ' + n + ': ' + mine.length + ' of ' + all + ' mutations');
for (const i of fault === 'skips' && k === 0 ? mine.slice(1) : mine) console.log('CAUGHT       mutation ' + i);
process.exit(fault === 'red' && k === 3 ? 1 : 0);
`;

async function selfTest() {
  const dir = mkdtempSync(join(tmpdir(), 'shards-'));
  const cases = [
    ['good', 'ten mutations in four parts, every part green', true, null],
    ['red', 'one part exits 1', false, /part 3 exited 1/],
    ['silent', 'one part prints nothing and exits 0', false, /part 2 did not say/],
    ['ignores', 'the harness does not read MUTANT_SHARD', false, /did not say it ran shard/],
    ['gap', 'two mutations belong to no part', false, /add up to 8 of 10/],
    ['disagree', 'the parts count different tables', false, /part 1 counts 12 mutations/],
    ['skips', 'a part prints fewer verdicts than it has', false, /part 0 printed 2 verdicts for its 3/],
    ['mislabels', 'a part says it ran another shard', false, /part 1 did not say it ran shard 1 of 4/],
  ];
  let passed = 0;
  for (const [name, label, green, fault] of cases) {
    const file = join(dir, `stub-${name}.mjs`);
    writeFileSync(file, STUB);
    const { faults } = await runShards(file, 4, () => {});
    const ok = green ? faults.length === 0 : faults.some(f => fault.test(f));
    if (ok) passed++;
    console.log(`${ok ? 'ok  ' : 'FAIL'}  ${label}${ok ? '' : `  (faults: ${faults.join('; ') || 'none'})`}`);
  }
  rmSync(dir, { recursive: true, force: true });
  console.log(`self-test: ${passed} of ${cases.length} passed`);
  return passed === cases.length;
}

if (process.argv[2] === '--self-test') {
  process.exit((await selfTest()) ? 0 : 1);
} else {
  const [harness, n] = [process.argv[2], Number(process.argv[3])];
  if (!harness || !Number.isInteger(n) || n < 1) { console.error('usage: node scripts/run-mutant-shards.mjs <harness.mjs> <n> | --self-test'); process.exit(1); }
  const { faults, total, sized } = await runShards(harness, n);
  if (faults.length) { console.log(`\nRED ${harness} in ${n} parts: ${faults.join('; ')}`); process.exit(1); }
  console.log(`\n${harness}: ${sized} of ${total} mutations run in ${n} parts, every part green`);
}
