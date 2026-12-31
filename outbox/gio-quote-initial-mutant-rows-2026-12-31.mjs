#!/usr/bin/env node
// For each of the six mutants of the initial rule (M20 to M25), which rows of scripts/check-gio-journalism.mjs go red.
//
//   node outbox/gio-quote-initial-mutant-rows-2026-12-31.mjs
//
// `node scripts/check-gio-journalism.mjs --mutate` says only how many mutants were caught. This prints the rows, so "M21 is caught by
// J19" is a line of output and not a reading of the code. The mutants are read from the check's own MUTATIONS table (nothing is retyped
// here); each is applied to a COPY of src/gio-journalism.js, which the check loads through GIO_JOURNALISM_MODULE, and the copy is removed.
// It makes no request. Exit 0 only when all six were run and each turned at least one row red.
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const CHECK = fileURLToPath(new URL('../scripts/check-gio-journalism.mjs', import.meta.url));
const SRC = fileURLToPath(new URL('../src/gio-journalism.js', import.meta.url));
const check = readFileSync(CHECK, 'utf8');
const start = check.indexOf('const MUTATIONS = [');
const end = check.indexOf('\n];', start);
if (start < 0 || end < 0) throw new Error('MUTATIONS table not found in scripts/check-gio-journalism.mjs');
const MUTATIONS = new Function(check.slice(start, end + 3).replace('const MUTATIONS =', 'return'))();
const src = readFileSync(SRC, 'utf8');

console.log(`# node scripts/check-gio-journalism.mjs with GIO_JOURNALISM_MODULE set to a copy of src/gio-journalism.js carrying one mutant, ${new Date().toISOString()}`);
console.log(`# the mutants are entries M20 to M25 of the check's own table (${MUTATIONS.length} entries in all); each anchor is found exactly once before it is applied`);
let ran = 0, bad = 0;
for (const [name, from, to] of MUTATIONS) {
  if (!/^M2[0-5] /.test(name)) continue;
  const occurrences = src.split(from).length - 1;
  if (occurrences !== 1) throw new Error(`anchor found ${occurrences} times, not once: ${name}`);
  const mutated = src.replace(from, to);
  if (mutated === src) throw new Error(`mutant not applied: ${name}`);
  const tmp = fileURLToPath(new URL(`../src/.gio-journalism-mutant-rows-${process.pid}.mjs`, import.meta.url));
  writeFileSync(tmp, mutated, 'utf8');
  let res;
  try { res = spawnSync(process.execPath, [CHECK], { env: { ...process.env, GIO_JOURNALISM_MODULE: tmp }, encoding: 'utf8' }); }
  finally { unlinkSync(tmp); }
  const red = [...`${res.stdout}\n${res.stderr}`.matchAll(/^FAIL (J\d+)/gm)].map((m) => m[1]);
  if (res.status === 0 || red.length === 0) bad++;
  console.log(`${name}: exit ${res.status}; rows red: ${red.join(', ') || 'none'}`);
  ran++;
}
console.log(`ran ${ran} of the 6 mutants M20 to M25; ${ran - bad} turned a row red`);
process.exit(ran === 6 && bad === 0 ? 0 : 1);
