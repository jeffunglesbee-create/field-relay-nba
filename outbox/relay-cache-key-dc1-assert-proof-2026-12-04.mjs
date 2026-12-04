#!/usr/bin/env node
// Proof that the DC1 assertion (outbox/relay-cache-key-dc1-assert-2026-12-04.mjs) can fail (Rule 90, MUTATE-FIRST-A). An assertion that has only ever passed has proven nothing.
//
//   node outbox/relay-cache-key-dc1-assert-proof-2026-12-04.mjs      (from the repo root; no network)
//   OUT=<path.json> writes the rows. Exit 0 only if every run behaved exactly as declared.
//
// Two kinds of run, every expectation declared below BEFORE the first run, from the mechanism of the assertion:
//   SCENARIOS  the unedited assertion on the three real artifacts (C1-C3: SJC and SEA before the fix, SEA after) and on edited copies of the post-fix artifact (D1-D6), plus two usage cases.
//              A scenario declares the exit code and a substring the output must contain.
//   MUTANTS    single anchored edits of the assertion itself; each declares exactly which scenarios it must break (a scenario breaks when the edited assertion's behaviour no longer matches
//              what was declared for the unedited one). The sets are compared EXACTLY.
// The harness ABORTS (it does not report) unless the unedited assertion behaves as declared in every scenario, every anchor occurs exactly once, and every edit changed the text.
//
// NOT covered, stated so the gap is not inferred away (Rule 91): the shape of an artifact the probe has not written yet (only the three real artifacts and edits of one of them), the
// wording of the CC-CMD's DC1 line, and whether the post-fix artifact shows the FIX (it cannot: SJC and SEA were already fine before it; DC3 at IAD is the proof).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const ASSERT = 'outbox/relay-cache-key-dc1-assert-2026-12-04.mjs';
const REAL = {
  sjc: 'outbox/fd-cors-lifecycle-probe-2026-12-04T0424Z-47266337249.json',
  sea: 'outbox/fd-cors-lifecycle-probe-2026-12-04T0446Z-47268889935.json',
  post: 'outbox/fd-cors-lifecycle-probe-2026-12-04T0636Z-47282560356.json',
};
const OUT = process.env.OUT || null;
const abort = (m) => { console.error(`ABORT: ${m}`); process.exit(2); };

const isHit = (r) => r.headers && String(r.headers['cf-cache-status']).toUpperCase() === 'HIT';
const relayHits = (d) => d.rows.filter((r) => String(r.url).startsWith(d.relay) && isHit(r));
const otherRow = (d) => d.rows.find((r) => !String(r.url).startsWith(d.relay));

const SCEN = [
  { id: 'C1', base: 'sjc', exit: 0, says: '9 of 13 relay requests were answered from the cache' },
  { id: 'C2', base: 'sea', exit: 0, says: '13 of 22 relay requests were answered from the cache' },
  { id: 'C3', base: 'post', exit: 0, says: '13 of 22 relay requests were answered from the cache' },
  { id: 'D1', base: 'post', edit: (d) => { delete relayHits(d)[0].headers['x-field-proxy']; }, exit: 1, says: '1 of 13 HIT(s) without the relay stamp' },
  { id: 'D2', base: 'post', edit: (d) => { relayHits(d)[0].headers['access-control-allow-origin'] = 'http://localhost'; }, exit: 1, says: '1 of 13 HIT(s) without the relay stamp' },
  { id: 'D3', base: 'post', edit: (d) => { for (const r of relayHits(d)) r.headers['cf-cache-status'] = 'MISS'; }, exit: 1, says: '0 of 22 relay requests were answered from the cache' },
  { id: 'D4', base: 'post', edit: (d) => { d.coverage = 'coverage: checked 22 of 23 requests'; }, exit: 1, says: 'FAIL P1 whole look' },
  { id: 'D5', base: 'post', edit: (d) => { d.complete = false; }, exit: 1, says: 'FAIL P1 whole look' },
  { id: 'D6', base: 'post', edit: (d) => { const r = otherRow(d); r.headers['cf-cache-status'] = 'HIT'; delete r.headers['x-field-proxy']; }, exit: 0, says: '13 of 22 relay requests were answered from the cache' },
  { id: 'D7', base: null, args: [], exit: 64, says: 'usage:' },
  { id: 'D8', base: null, raw: '{}', exit: 64, says: 'not a relay probe artifact' },
];

const MUTANTS = [
  { id: 'S1', what: 'a pass with no HIT at all is allowed', from: "'saw a HIT', hits.length > 0,", to: "'saw a HIT', true,", breaks: ['D3'] },
  { id: 'S2', what: 'the relay stamp is not required', from: "!r.headers['x-field-proxy'] || ", to: '', breaks: ['D1'] },
  { id: 'S3', what: 'the access-control-allow-origin value is not checked', from: "r.headers['access-control-allow-origin'] !== '*'", to: 'false', breaks: ['D2'] },
  { id: 'S4', what: 'a HIT on another origin counts as the relay\'s', from: 'const hits = own.filter(', to: 'const hits = d.rows.filter(', breaks: ['D6'] },
  { id: 'S5', what: 'a look at 22 of 23 requests reads as whole', from: 'cov !== null && cov[1] === cov[2]', to: 'cov !== null', breaks: ['D4'] },
  { id: 'S6', what: 'an incomplete artifact reads as whole', from: 'd.complete === true && ', to: '', breaks: ['D5'] },
  { id: 'S7', what: 'the exit code is always 0', from: 'process.exit(checks.every((c) => c[2]) ? 0 : 1);', to: 'process.exit(0);', breaks: ['D1', 'D2', 'D3', 'D4', 'D5'] },
  { id: 'S8', what: 'no argument exits 2, not 64', from: "<outbox/fd-cors-lifecycle-probe-*.json>'); process.exit(64); }", to: "<outbox/fd-cors-lifecycle-probe-*.json>'); process.exit(2); }", breaks: ['D7'] },
  { id: 'S9', what: 'a file that is not an artifact exits 0', from: '(needs rows[] and relay)`); process.exit(64);', to: '(needs rows[] and relay)`); process.exit(0);', breaks: ['D8'] },
];

const src = fs.readFileSync(ASSERT, 'utf8');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dc1-proof-'));
let seq = 0;
function run(scriptPath, sc) {
  let args;
  if (sc.args) args = sc.args;
  else if (sc.raw !== undefined) { const f = path.join(tmp, `d-${seq++}.json`); fs.writeFileSync(f, sc.raw); args = [f]; }
  else if (sc.edit) { const d = JSON.parse(fs.readFileSync(REAL[sc.base], 'utf8')); sc.edit(d); const f = path.join(tmp, `d-${seq++}.json`); fs.writeFileSync(f, JSON.stringify(d)); args = [f]; }
  else args = [REAL[sc.base]];
  const r = spawnSync('node', [scriptPath, ...args], { encoding: 'utf8', cwd: process.cwd() });
  const out = `${r.stdout}${r.stderr}`;
  return { ok: r.status === sc.exit && out.includes(sc.says), exit: r.status };
}

// Control first: the unedited assertion must behave as declared everywhere, or the harness cannot say anything.
for (const p of Object.values(REAL)) if (!fs.existsSync(p)) abort(`the real artifact ${p} is missing`);
const control = SCEN.map((sc) => ({ id: sc.id, ...run(ASSERT, sc) }));
const badControl = control.filter((c) => !c.ok);
if (badControl.length) abort(`the unedited assertion deviates from the declared behaviour in ${badControl.map((c) => `${c.id} (exit ${c.exit})`).join(', ')}`);

const rows = [];
let allAsDeclared = true;
for (const m of MUTANTS) {
  const n = src.split(m.from).length - 1;
  if (n !== 1) abort(`${m.id}: the anchor occurs ${n} times, not once`);
  const text = src.replace(m.from, () => m.to);
  if (text === src) abort(`${m.id}: the edit changed nothing`);
  const f = path.join(tmp, `${m.id}.mjs`);
  fs.writeFileSync(f, text);
  const broke = SCEN.filter((sc) => !run(f, sc).ok).map((sc) => sc.id);
  const asDeclared = JSON.stringify(broke) === JSON.stringify(m.breaks);
  if (!asDeclared) allAsDeclared = false;
  rows.push({ id: m.id, what: m.what, declared: m.breaks, broke, asDeclared });
}
fs.rmSync(tmp, { recursive: true, force: true });

const lines = [`control: the unedited assertion behaves as declared in ${control.length} of ${control.length} scenarios (${SCEN.map((s) => s.id).join(' ')})`];
for (const r of rows) lines.push(`${r.id} ${r.asDeclared ? 'as declared' : 'MISMATCH   '} ${r.what}; broke ${r.broke.join(' ') || 'nothing'} (declared ${r.declared.join(' ') || 'nothing'})`);
const failing = SCEN.filter((s) => s.exit !== 0).map((s) => s.id);
const seen = failing.filter((id) => rows.some((r) => r.asDeclared && r.broke.includes(id)));
lines.push(`coverage: ${rows.filter((r) => r.asDeclared).length} of ${rows.length} mutants broke exactly the declared scenarios; ${seen.length} of ${failing.length} failing scenarios (${failing.join(' ')}) were broken by at least one mutant`);
console.log(lines.join('\n'));
if (OUT) fs.writeFileSync(OUT, JSON.stringify({ assertion: ASSERT, control: control.map((c) => ({ id: c.id, ok: c.ok, exit: c.exit })), mutants: rows, coverage: lines[lines.length - 1] }, null, 2));
process.exit(allAsDeclared && seen.length === failing.length ? 0 : 1);
