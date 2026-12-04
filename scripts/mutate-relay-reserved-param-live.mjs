#!/usr/bin/env node
/**
 * Rule 90 for scripts/check-relay-reserved-param-live.mjs (docs/CC-CMD-2026-12-04-relayfetch-cache-key.md, Task 4).
 *
 * That script's own --self-test asks a real run() four questions of local stubs that each fail one clause, and requires the exit code declared for each stub. This breaks the script in ONE place per
 * mutant, on a COPY, and requires the self-test to go red on exactly the cases the mechanism says it must: a check that has only ever passed has proven nothing.
 *   - Each anchor is asserted to occur exactly once, and the mutated copy to differ from the source. Either failing ABORTS the run (exit 2): a mutation that was not applied leaves the source
 *     clean, and a self-test that passes on a clean source would read as NOT CAUGHT.
 *   - Each mutant DECLARES the self-test cases that must report MISMATCH. They were derived from what the change does to each stub and written before the first run. The set that mismatches must
 *     EQUAL the declared one; a mismatch of the declaration is investigated, never edited to fit.
 *   - Every case in the self-test must be failed by at least one mutant, or it does not belong there.
 *   - The control (the unmodified script) must match all of its cases.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const SRC = 'scripts/check-relay-reserved-param-live.mjs';
const orig = fs.readFileSync(SRC, 'utf8');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'relay-reserved-live-'));
const target = path.join(dir, 'check-relay-reserved-param-live.mjs');

const REFUSED_LINE = "return row.status === 400 && row.relayError === 'fd-reserved-param' && row.acao === '*';";
const SPELL = {
  last:    "    ['last',    `${base}/fd/matches?${q}&${MARK}=1`],\n",
  first:   "    ['first',   `${base}/fd/matches?${MARK}=1&${q}`],\n",
  encoded: "    ['encoded', `${base}/fd/matches?${q}&%5F%5Ffield_relay_key=0`],\n",
  bare:    "    ['bare',    `${base}/fd/matches?${q}&${MARK}`],\n",
};
const SKIPS = ['skip-last', 'skip-first', 'skip-encoded', 'skip-bare'];

const MUTANTS = [
  { id: 'Y1',  what: 'the status clause is dropped from refused()',                anchor: 'row.status === 400 && ',                      replace: '',                                         declared: ['wrong-status'] },
  { id: 'Y2',  what: 'the X-RELAY-Error clause is dropped from refused()',         anchor: "row.relayError === 'fd-reserved-param' && ",  replace: '',                                         declared: ['wrong-header'] },
  { id: 'Y3',  what: 'the CORS clause is dropped from refused()',                  anchor: " && row.acao === '*';",                       replace: ';',                                        declared: ['no-cors'] },
  { id: 'Y4',  what: 'a request with no answer counts as a look',                  anchor: "return typeof row.status === 'number';",      replace: 'return true;',                             declared: ['silent'] },
  { id: 'Y5',  what: 'there is only ever one attempt',                             anchor: 'for (let a = 1; a <= attempts; a++) {',       replace: 'for (let a = 1; a <= 1; a++) {',           declared: ['flaky-2', 'none-2'] },
  { id: 'Y6',  what: 'the run does not stop at the first attempt that passes',     anchor: 'if (n === rows.length && ok === rows.length) break;', replace: '',                                 declared: ['good-stops-at-first-pass'] },
  { id: 'Y7',  what: 'one refusal out of four is enough to pass',                  anchor: 'last.ok === total ? 0 : 1',                   replace: 'last.ok > 0 ? 0 : 1',                      declared: ['partial', ...SKIPS] },
  { id: 'Y8',  what: 'refused() is always true',                                   anchor: REFUSED_LINE,                                  replace: 'return true;',                             declared: ['none', 'wrong-status', 'wrong-header', 'no-cors', 'partial', ...SKIPS, 'flaky-2', 'none-2'] },
  { id: 'Y9',  what: 'refused() is always false',                                  anchor: REFUSED_LINE,                                  replace: 'return false;',                            declared: ['good', 'flaky-2', 'good-stops-at-first-pass'] },
  { id: 'Y10', what: 'the "last" spelling is not asked',                           anchor: SPELL.last,                                    replace: '',                                         declared: ['skip-last'] },
  { id: 'Y11', what: 'the "first" spelling is not asked',                          anchor: SPELL.first,                                   replace: '',                                         declared: ['skip-first'] },
  { id: 'Y12', what: 'the percent-encoded spelling is not asked',                  anchor: SPELL.encoded,                                 replace: '',                                         declared: ['skip-encoded', 'silent'] },
  { id: 'Y13', what: 'the name-alone spelling is not asked',                       anchor: SPELL.bare,                                    replace: '',                                         declared: ['skip-bare'] },
];

function abort(msg) { console.error(`ABORT: ${msg}`); process.exit(2); }
function selfTest(text) {
  fs.writeFileSync(target, text);
  const r = spawnSync(process.execPath, [target, '--self-test'], { encoding: 'utf8', timeout: 120000 });
  const out = String(r.stdout || '');
  const mismatched = new Set([...out.matchAll(/^MISMATCH\s+(\S+):/gm)].map((m) => m[1]));
  const matched = new Set([...out.matchAll(/^MATCH\s+(\S+):/gm)].map((m) => m[1]));
  return { status: r.status, mismatched, matched, tail: out.trim().split('\n').slice(-1)[0] || String(r.stderr || '').slice(0, 300) };
}

const control = selfTest(orig);
if (control.status !== 0 || control.mismatched.size !== 0 || control.matched.size === 0) abort(`the control (unmodified script) does not match all its cases: exit ${control.status}, ${control.mismatched.size} mismatched, last line: ${control.tail}`);
const ALL = new Set(control.matched);
console.log(`control: ${ALL.size} of ${ALL.size} self-test cases match on the unmodified script`);

let mismatches = 0;
let matched = 0;
const killed = new Set();
for (const m of MUTANTS) {
  const n = orig.split(m.anchor).length - 1;
  if (n !== 1) abort(`${m.id}: the anchor occurs ${n} times, not once`);
  const mutated = orig.replace(m.anchor, () => m.replace);
  if (mutated === orig) abort(`${m.id}: the mutation was not applied (the result equals the source)`);
  for (const id of m.declared) if (!ALL.has(id)) abort(`${m.id}: declares a case the self-test does not have: ${id}`);
  const r = selfTest(mutated);
  if (r.mismatched.size + r.matched.size === 0) abort(`${m.id}: the self-test printed no case lines (exit ${r.status}): ${r.tail}`);
  const declared = new Set(m.declared);
  const missing = [...declared].filter((x) => !r.mismatched.has(x));
  const extra = [...r.mismatched].filter((x) => !declared.has(x));
  for (const x of r.mismatched) killed.add(x);
  if (missing.length || extra.length || r.status !== 1) {
    mismatches++;
    console.log(`MISMATCH ${m.id} (${m.what}): declared ${declared.size}, mismatched ${r.mismatched.size}, exit ${r.status} (wanted 1)`);
    if (missing.length) console.log(`   declared but still MATCHED: ${missing.join(', ')}`);
    if (extra.length) console.log(`   mismatched but NOT declared: ${extra.join(', ')}`);
  } else {
    matched++;
    console.log(`MATCH    ${m.id} (${m.what}): ${r.mismatched.size} case(s) went red, exactly the declared set`);
  }
}
const unkilled = [...ALL].filter((x) => !killed.has(x));
if (unkilled.length) { mismatches++; console.log(`UNKILLED: no mutant turns ${unkilled.length} case(s) red, so they do not belong in the self-test: ${unkilled.join(', ')}`); }
console.log(`coverage: ${MUTANTS.length} mutants applied (each anchor unique, each result different from the source); ${killed.size} of ${ALL.size} self-test cases are turned red by at least one mutant`);
console.log(`mutate-relay-reserved-param-live: ${matched} of ${MUTANTS.length} mutants matched their declared set exactly${unkilled.length ? '; unkilled cases above' : ''}`);
fs.rmSync(dir, { recursive: true, force: true });
process.exit(mismatches ? 1 : 0);
