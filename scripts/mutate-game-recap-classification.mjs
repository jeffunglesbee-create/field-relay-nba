#!/usr/bin/env node
// Rule 90 for the generation-time half of scripts/check-game-recap-classification.mjs: each mutation breaks one thing the check
// guards in a COPY of src/index.js and the check must go red (exit 1, with a message on stderr). The unmutated copy goes first
// and must pass (the positive control); each anchor must occur exactly once and the replacement must change the text, or this
// harness stops without a verdict (an anchor that did not apply would print NOT CAUGHT for nothing, the failure Rule 90 names).
//   node scripts/mutate-game-recap-classification.mjs
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const src = readFileSync('src/index.js', 'latin1');
const dir = mkdtempSync(join(tmpdir(), 'mutate-recap-class-'));
const runCheck = (text) => {
  const f = join(dir, 'index.js');
  writeFileSync(f, text, 'latin1');
  return spawnSync(process.execPath, ['scripts/check-game-recap-classification.mjs', '--source', f], { encoding: 'utf8' });
};

const control = runCheck(src);
if (control.status !== 0) { console.error('positive control FAILED: the unmutated source does not pass the check\n' + control.stdout + control.stderr); rmSync(dir, { recursive: true }); process.exit(2); }
console.log('positive control: the unmutated source passes');

const MUTATIONS = [
  ['the consumer stops writing isFinal into the KV payload',
    "                isFinal: job.isFinal === undefined ? null : !!job.isFinal,\n", ''],
  ['the KV payload carries a constant isFinal',
    'isFinal: job.isFinal === undefined ? null : !!job.isFinal,', 'isFinal: true,'],
  ['the KV payload carries the opposite of the job flag',
    'isFinal: job.isFinal === undefined ? null : !!job.isFinal,', 'isFinal: job.isFinal === undefined ? null : !job.isFinal,'],
  ['kv_capture ignores the payload flag',
    'classifyGameBriefType({ isFinal: kvIsFinal ?? _isFinal, homeScore: home_score })', 'classifyGameBriefType({ isFinal: _isFinal, homeScore: home_score })'],
  ['kv_capture lets the game state now outrank the payload flag',
    'classifyGameBriefType({ isFinal: kvIsFinal ?? _isFinal, homeScore: home_score })', 'classifyGameBriefType({ isFinal: _isFinal ?? kvIsFinal, homeScore: home_score })'],
  ['kv_capture types every capture by a constant',
    'classifyGameBriefType({ isFinal: kvIsFinal ?? _isFinal, homeScore: home_score })', 'classifyGameBriefType({ isFinal: true, homeScore: home_score })'],
  ['kv_capture never reads the flag out of the payload',
    "                                if (typeof parsed.isFinal === 'boolean') kvIsFinal = parsed.isFinal;\n", ''],
  ['kv_capture reads the flag inverted',
    "if (typeof parsed.isFinal === 'boolean') kvIsFinal = parsed.isFinal;", "if (typeof parsed.isFinal === 'boolean') kvIsFinal = !parsed.isFinal;"],
  ['kv_capture takes any truthy flag, not only a boolean',
    "if (typeof parsed.isFinal === 'boolean') kvIsFinal = parsed.isFinal;", 'if (parsed.isFinal) kvIsFinal = parsed.isFinal;'],
];

let caught = 0;
for (const [name, anchor, replacement] of MUTATIONS) {
  const n = src.split(anchor).length - 1;
  if (n !== 1) { console.error(`ANCHOR NOT UNIQUE (${n}) for "${name}"; no verdict`); rmSync(dir, { recursive: true }); process.exit(2); }
  const mutated = src.replace(anchor, () => replacement);
  if (mutated === src) { console.error(`MUTATION DID NOT APPLY for "${name}"; no verdict`); rmSync(dir, { recursive: true }); process.exit(2); }
  const r = runCheck(mutated);
  if (r.status === 1 && /FAIL/.test(r.stderr)) { caught++; console.log(`CAUGHT      ${name}`); }
  else console.log(`NOT CAUGHT  ${name} (exit ${r.status})`);
}
rmSync(dir, { recursive: true });
console.log(`${caught} of ${MUTATIONS.length} mutations caught`);
process.exit(caught === MUTATIONS.length ? 0 : 1);
