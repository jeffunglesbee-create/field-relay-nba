#!/usr/bin/env node
// Rule 90 (MUTATE-FIRST-A) for scripts/gamedo-cors-verify.mjs, the runner instrument whose green is the done condition of
// docs/CC-CMD-2026-12-08-gamedo-http-routes-carry-no-cors.md Task 3. Its own --self-test runs the whole script against a stub relay; this
// breaks a COPY of the script (written beside it, deleted after; the real file is never written) and requires that self-test to go red on
// exactly the declared cases. The harness ABORTS unless every anchor occurs exactly once and the replacement changed the text.
//
// DECLARED BEFORE THE FIRST RUN, from the script's text and the self-test's eight cases (numbered 1 to 8 in the order they print):
//   case 1 baseline vs no header (green)   case 2 baseline vs header (red)   case 3 after vs header (green)   case 4 after vs no header (red)
//   case 5 after vs another origin (red)   case 6 status 200 (red)           case 7 wrong label (red)          case 8 unreachable relay (red)
//   Z0  control, as committed: nothing red.
//   V1  the baseline check removed: case 2 goes green where red was wanted: FAIL 2.
//   V2  the after check removed: cases 4 and 5 go green where red was wanted: FAIL 4, 5.
//   V3  the after check accepts any header at all (`!== null` in place of `!== '*'`): FAIL 5.
//   V4  the status check removed: FAIL 6.
//   V5  the label check removed: FAIL 7.
//   V6  a route with no answer is not reported (the row is skipped before the status check): case 8, the unreachable relay, goes green where red was wanted: FAIL 8.
//   V7  the exit code inverted (`problems.length ? 0 : 1`): FAIL 1, 2, 3, 4, 5, 6, 7, 8 (every case's exit flips).
//   V8  the request drops the Origin header: EQUIVALENT against the stub (it does not read it): nothing red. Declared so it is not mistaken for a gap
//       in the self-test: the header's presence is a fact about the real relay, read from the runner's output, not from a stub.
// Coverage is the last printed line (Rule 91).

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const TARGET = 'scripts/gamedo-cors-verify.mjs';
const SRC = fs.readFileSync(TARGET, 'utf8');
const OUT = process.env.OUT ? process.env.OUT : null;

const MUT = [
  { id: 'Z0', what: 'control: the script as committed', find: null, expect: [] },
  { id: 'V1', what: 'the baseline check removed', find: "    if (label === 'baseline' && r.acao !== null) problems.push(`${r.route}: baseline expected NO access-control-allow-origin, got ${JSON.stringify(r.acao)}`);\n", repl: '', expect: [2] },
  { id: 'V2', what: 'the after check removed', find: "    if (label === 'after' && r.acao !== '*') problems.push(`${r.route}: after expected access-control-allow-origin: *, got ${JSON.stringify(r.acao)}`);\n", repl: '', expect: [4, 5] },
  { id: 'V3', what: 'the after check accepts any header', find: "if (label === 'after' && r.acao !== '*')", repl: "if (label === 'after' && r.acao === null)", expect: [5] },
  { id: 'V4', what: 'the status check removed', find: "    if (r.status !== 400) problems.push(`${r.route}: status ${r.status}, the GameDO answers a body of {} with 400 before it touches storage`);\n", repl: '', expect: [6] },
  { id: 'V5', what: 'the label check removed', find: "  if (label !== 'baseline' && label !== 'after') problems.push(`label must be baseline or after, got ${JSON.stringify(label)}`);\n", repl: '', expect: [7] },
  { id: 'V6', what: 'a route with no answer is not reported', find: "    if (!r.answered) { problems.push(`${r.route}: no answer (${r.error})`); continue; }\n", repl: '    if (!r.answered) continue;\n', expect: [8] },
  { id: 'V7', what: 'the exit code inverted', find: "return problems.length ? 1 : 0;", repl: "return problems.length ? 0 : 1;", expect: [1, 2, 3, 4, 5, 6, 7, 8] },
  { id: 'V8', what: 'EQUIVALENT against the stub: the request drops the Origin header', find: "headers: { Origin: ORIGIN, 'Content-Type': 'application/json' }", repl: "headers: { 'Content-Type': 'application/json' }", expect: [] },
];

const tmp = [];
const cleanup = () => { for (const f of tmp) { try { fs.unlinkSync(f); } catch (e) { if (e.code !== 'ENOENT') console.error(`cleanup of ${f} failed: ${e.message}`); } } };
process.on('exit', cleanup);
process.on('SIGINT', () => process.exit(130));

const rows = [];
let anchorsOk = 0, anchorsNeeded = 0;
for (const m of MUT) {
  let text = SRC;
  if (m.find !== null) {
    anchorsNeeded++;
    const n = SRC.split(m.find).length - 1;
    if (n !== 1) { console.error(`ABORT ${m.id}: anchor occurs ${n} times (must be exactly 1): ${JSON.stringify(m.find.slice(0, 100))}`); process.exit(3); }
    text = SRC.replace(m.find, () => m.repl);
    if (text === SRC) { console.error(`ABORT ${m.id}: the replacement did not change the script`); process.exit(3); }
    anchorsOk++;
  }
  const file = path.join(path.dirname(TARGET), `.mut-gamedo-cors-verify-${m.id}.mjs`);
  fs.writeFileSync(file, text);
  tmp.push(file);
  const r = spawnSync(process.execPath, [file, '--self-test'], { encoding: 'utf8', timeout: 120000, maxBuffer: 8 * 1024 * 1024 });
  const out = r.stdout + r.stderr;
  // Cases print in order; the Nth `PASS`/`FAIL` line is case N.
  const verdicts = [...out.matchAll(/^(PASS|FAIL)\s/gm)].map((x) => x[1]);
  const failed = verdicts.map((v, i) => (v === 'FAIL' ? i + 1 : null)).filter((x) => x !== null);
  const tally = out.match(/self-test: (\d+) cases, (\d+) failed/);
  const same = JSON.stringify([...m.expect].sort((a, b) => a - b)) === JSON.stringify(failed);
  const consistent = tally !== null && Number(tally[1]) === verdicts.length && Number(tally[2]) === failed.length;
  rows.push({ id: m.id, what: m.what, expected: m.expect, got: failed, cases: verdicts.length, verdict: same && consistent ? 'AS-DECLARED' : 'MISMATCH', tail: same && consistent ? undefined : out.split('\n').slice(-12).join('\n') });
  fs.unlinkSync(file);
}

console.log('spec: scripts/gamedo-cors-verify.mjs --self-test (its verdict over the rows)');
for (const r of rows) {
  console.log(`${r.id}  ${r.verdict.padEnd(11)} red cases=[${r.got.join(', ')}]  ${r.what}`);
  if (r.verdict !== 'AS-DECLARED') { console.log(`      declared: [${r.expected.join(', ')}]`); if (r.tail) console.log(r.tail); }
}
const bad = rows.filter((r) => r.verdict !== 'AS-DECLARED');
const equiv = rows.filter((r) => r.expected.length === 0 && r.id !== 'Z0').length;
console.log(`\ncoverage: ${rows.length} of ${MUT.length} runs (${MUT.length - 1 - equiv} mutants that must turn a case red, ${equiv} declared equivalent, 1 control); anchors unique and applied: ${anchorsOk} of ${anchorsNeeded}; as declared ${rows.length - bad.length} of ${rows.length}; ${TARGET} untouched`);
if (OUT) fs.writeFileSync(OUT, JSON.stringify({ spec: 'gamedo-cors-verify', rows, anchorsOk, anchorsNeeded }, null, 2));
process.exit(bad.length ? 1 : 0);
