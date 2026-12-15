#!/usr/bin/env node
/**
 * mutate-bsd-gio-fixture-capture.mjs — the self-test of scripts/bsd-gio-fixture-capture.mjs has to be able to fail (Rule 90).
 * Each mutation breaks one thing the capture asserts, in a copy of the script placed NEXT TO the original (its relative imports must resolve), and runs that copy's
 * `--self-test`. CAUGHT means a non-zero exit. NOT covered, said here (Rule 91): that `--live` calls exitCodeFor (one line in the live branch, which a self-test never runs). Every anchor must occur exactly once and the mutation must change the text, or this script stops (Rule 90's corollary).
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(here, 'bsd-gio-fixture-capture.mjs');
const COPY = path.join(here, '.mutant-bsd-gio-fixture-capture.mjs');
const source = fs.readFileSync(SRC, 'utf8');

const mutations = [
  ['control: the id answered need not be the id asked', "else if (String(detail.body?.id) !== String(row.bsd_event_id))", 'else if (false)'],
  ['control: a stored id that does not answer 200 is not a failure', 'if (detail.status !== 200) failures.push(`positive control: ${row.id} stored id', 'if (false) failures.push(`positive control: ${row.id} stored id'],
  ['control: the not-started event may fail to answer', 'if (detail.status !== 200) failures.push(`positive control: the not-started event', 'if (false) failures.push(`positive control: the not-started event'],
  ['control: the negative control is never a failure', "if (neg.status === 200) failures.push('negative control", "if (false) failures.push('negative control"],
  ['read: a null venue_id still asks for a venue', 'const venue = venueId == null ? null : await client.get', 'const venue = await client.get'],
  ['read: the not-started event is never read', 'if (open) {', 'if (false) {'],
  ['read: a missing archive row is not an error', 'if (missing.length) throw', 'if (false) throw'],
  ['coverage: the missing not-started event is not said', 'NO not-started event with a venue found, so that state is not on file', '1 not-started event read'],
  ['coverage: the declared budget is not the real one', 'export const CALL_BUDGET = 24', 'export const CALL_BUDGET = 1000'],
  ['exit: failures do not fail the run', 'export const exitCodeFor = o => (o.failures.length ? 1 : 0)', 'export const exitCodeFor = o => 0'],
];

let caught = 0;
const missed = [];
try {
  for (const [name, anchor, replacement] of mutations) {
    const hits = source.split(anchor).length - 1;
    if (hits !== 1) { console.error(`ANCHOR NOT UNIQUE (${hits} matches): ${name}`); process.exit(2); }
    const mutated = source.replace(anchor, () => replacement);
    if (mutated === source) { console.error(`MUTATION DID NOT APPLY: ${name}`); process.exit(2); }
    fs.writeFileSync(COPY, mutated);
    const r = spawnSync(process.execPath, [COPY, '--self-test'], { encoding: 'utf8', timeout: 120000 });
    const isCaught = r.status !== 0;
    if (isCaught) caught++; else missed.push(name);
    console.log(`${isCaught ? 'CAUGHT    ' : 'NOT CAUGHT'} ${name}`);
  }
} finally {
  fs.rmSync(COPY, { force: true });
}
console.log(`${caught} of ${mutations.length} mutations caught`);
if (missed.length) { console.error(`NOT CAUGHT: ${missed.join('; ')}`); process.exit(1); }
