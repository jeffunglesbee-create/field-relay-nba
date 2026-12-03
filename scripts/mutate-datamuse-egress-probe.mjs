#!/usr/bin/env node
// Mutation proof for scripts/datamuse-egress-probe.mjs (Rule 90, MUTATE-FIRST-A: a check that has only ever passed has proven nothing).
//
//   node scripts/mutate-datamuse-egress-probe.mjs        no network, no browser: the probe's self-test is pure
//   OUT=<path.json> writes the rows. Exit 0 only if every run behaved exactly as declared.
//
// Each mutant is a COPY of the probe in a temp directory; nothing in the repo is modified. The harness ABORTS (it does not report) unless every anchor occurs exactly once in the probe, the edit
// changed the text, and the mutant still parses: "not caught" with nothing applied is worse than no test (the failure Rule 90 names in the mutation harness of 2026-09-05).
// The checks a mutant must break are declared HERE, from the mechanism, before any run, and compared EXACTLY: a mutant that breaks more or fewer checks than declared is a MISMATCH to
// investigate, never a pass. "Broken" means "did not print PASS". Checks are named by ordinal (their order in the control run), and the control must print exactly the number declared, so
// adding or removing a check forces this file to be re-derived instead of silently shifting the numbers.
//
// PRECONDITION, checked on every run: the probe's RELAY_UA must be a string that src/index.js really contains. The probe's row direct-ua-relay asks "is the UA the Worker sends refused?", which
// means nothing if the constant drifted from the source it was copied from.
//
// NOT mutated, stated so the gap is not inferred away (Rule 91): request() and main(), the network code, which only a live run exercises (and the dispatch's own coverage line, "checked N of 7
// requests", says whether every request got an answer); the REQUESTS table (a wrong label or URL is visible in every row of the artifact); the KEEP header list (which headers are worth reading is
// a choice, and headerNames records every header name anyway).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PROBE = path.join(HERE, 'datamuse-egress-probe.mjs');
const RELAY_SRC = path.join(HERE, '..', 'src', 'index.js');
const OUT = process.env.OUT || null;
const N_CHECKS = 6;
// 1 pick (identifying headers, rate-limit families, cookie names without values)   2 prefix   3 looked: any status counts   4 looked: no answer does not
// 5 looked: relay-web-fetch needs an inner status   6 coverage: denominator and exit code

const MUTANTS = [
  { id: 'P1', why: 'pick drops the rate-limit families (the prefix match is gone): check 1 loses x-ratelimit-remaining and x-rate-limit-limit',
    edits: [['if (KEEP.has(name) || KEEP_PREFIX.test(name)) out[name]', 'if (KEEP.has(name)) out[name]']], broken: [1] },
  { id: 'P2', why: 'pick keeps every header: check 1 sees etag',
    edits: [['if (KEEP.has(name) || KEEP_PREFIX.test(name)) out[name]', 'if (true) out[name]']], broken: [1] },
  { id: 'P3', why: 'pick records whole cookies, not their names: check 1 sees the value and the wrong names',
    edits: [["out.cookieNames = (Array.isArray(sc) ? sc : [sc]).map((c) => String(c).split('=')[0].trim());", 'out.cookieNames = (Array.isArray(sc) ? sc : [sc]).map((c) => String(c));']], broken: [1] },
  { id: 'X1', why: 'prefix never truncates: check 2 (the long string comes back whole)',
    edits: [['export const prefix = (s, n) => (String(s).length > n ?', 'export const prefix = (s, n) => (false ?']], broken: [2] },
  { id: 'X2', why: 'prefix miscounts what it cut by one: check 2',
    edits: [['...[+${String(s).length - n}]', '...[+${String(s).length - n - 1}]']], broken: [2] },
  { id: 'L1', why: 'looked counts only a 2xx: check 3 (403 and 502 are looks)',
    edits: [["if (row.webFetch) return !!(row.inner && typeof row.inner.status === 'number');\n  return true;", "if (row.webFetch) return !!(row.inner && typeof row.inner.status === 'number');\n  return row.status < 300;"]], broken: [3] },
  { id: 'L2', why: 'looked no longer needs a numeric status: an errored row counts (check 4) and so the 6-of-7 count reads 7 of 7 (check 6)',
    edits: [["if (!row || typeof row.status !== 'number') return false;", 'if (!row) return false;']], broken: [4, 6] },
  { id: 'L3', why: 'a relay-web-fetch row counts whatever the relay answered: check 5 (a 401 and an empty inner would read as looks at Datamuse)',
    edits: [["if (row.webFetch) return !!(row.inner && typeof row.inner.status === 'number');", 'if (row.webFetch) return true;']], broken: [5] },
  { id: 'C1', why: 'coverage exits 0 whatever it counted: check 6',
    edits: [['exit: n === total ? 0 : 2 }', 'exit: 0 }']], broken: [6] },
  { id: 'C2', why: 'coverage compares the count to the rows it was given, not to the requests declared: a run cut short at 5 of 7 exits 0 (check 6)',
    edits: [['exit: n === total ? 0 : 2 }', 'exit: n === rows.length ? 0 : 2 }']], broken: [6] },
  { id: 'C3', why: 'coverage prints the rows it was given as the denominator: "checked 5 of 5" for a run cut short (check 6)',
    edits: [['return { line: `coverage: checked ${n} of ${total} requests`', 'return { line: `coverage: checked ${n} of ${rows.length} requests`']], broken: [6] },
];

const parseChecks = (stdout) => {
  const rows = [];
  for (const line of String(stdout).split('\n')) {
    const m = /^(PASS|FAIL)\s\s(.*)$/.exec(line);
    if (m) rows.push({ ok: m[1] === 'PASS', name: m[2] });
  }
  return rows;
};
const count = (hay, needle) => hay.split(needle).length - 1;

const src = fs.readFileSync(PROBE, 'utf8');

// Precondition: the constant the row direct-ua-relay sends is the one the Worker sends.
const ua = /export const RELAY_UA = '([^']+)'/.exec(src);
if (!ua) { console.error('ABORT: RELAY_UA not found in the probe'); process.exit(2); }
const relaySrc = fs.readFileSync(RELAY_SRC, 'utf8');
const uaInSource = count(relaySrc, `'User-Agent': '${ua[1]}'`);
if (uaInSource < 1) { console.error(`ABORT: src/index.js does not send the User-Agent the probe claims (${ua[1]})`); process.exit(2); }
console.log(`precondition: RELAY_UA appears ${uaInSource} times as a sent User-Agent in src/index.js`);

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'datamuse-probe-mut-'));
const runCopy = (id, text) => {
  const dir = path.join(tmpRoot, id);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'datamuse-egress-probe.mjs');
  fs.writeFileSync(file, text);
  const parse = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (parse.status !== 0) throw new Error(`${id}: the mutant does not parse: ${parse.stderr.split('\n').slice(0, 3).join(' | ')}`);
  const r = spawnSync(process.execPath, [file, '--self-test'], { encoding: 'utf8', timeout: 60000 });
  return { checks: parseChecks(r.stdout), exit: r.status };
};

const rows = [];
let anchorsOk = 0;
let anchorsTotal = 0;
let asDeclared = 0;

const control = runCopy('control', src);
if (control.checks.length !== N_CHECKS || control.checks.some((x) => !x.ok) || control.exit !== 0) {
  console.error(`ABORT: the control printed ${control.checks.length} checks (declared ${N_CHECKS}), ${control.checks.filter((x) => !x.ok).length} not PASS, exit ${control.exit}`);
  process.exit(2);
}
const names = control.checks.map((x) => x.name);
rows.push({ id: 'control', broken: [], observed: [], status: 'AS-DECLARED' });
asDeclared += 1;
console.log(`control     AS-DECLARED  ${control.checks.length} checks, all PASS`);

for (const m of MUTANTS) {
  let text = src;
  for (const [find, repl] of m.edits) {
    anchorsTotal += 1;
    const n = count(text, find);
    if (n !== 1) { console.error(`ABORT ${m.id}: anchor occurs ${n} times, not once: ${JSON.stringify(find).slice(0, 100)}`); process.exit(2); }
    const next = text.replace(find, () => repl);
    if (next === text) { console.error(`ABORT ${m.id}: the edit changed nothing: ${JSON.stringify(find).slice(0, 100)}`); process.exit(2); }
    text = next;
    anchorsOk += 1;
  }
  const r = runCopy(m.id, text);
  const passed = new Set(r.checks.filter((x) => x.ok).map((x) => x.name));
  const observed = names.map((nm, i) => (passed.has(nm) ? null : i + 1)).filter(Boolean);
  const declared = [...m.broken].sort((a, b) => a - b);
  const same = JSON.stringify(observed) === JSON.stringify(declared);
  if (same) asDeclared += 1;
  rows.push({ id: m.id, why: m.why, broken: declared, observed, status: same ? 'AS-DECLARED' : 'MISMATCH' });
  console.log(`${m.id.padEnd(11)} ${same ? 'AS-DECLARED' : 'MISMATCH   '}  ${m.why}`);
  console.log(`            declared: [${declared.join(', ')}]   observed: [${observed.join(', ')}]`);
}

const total = rows.length;
const line = `coverage: ${total} of ${total} runs (${MUTANTS.length} mutants, ${total - MUTANTS.length} control); anchors unique and applied: ${anchorsOk} of ${anchorsTotal}; ${asDeclared} of ${total} behaved exactly as declared`;
console.log(`\n${line}`);
if (OUT) fs.writeFileSync(OUT, JSON.stringify({ coverage: line, rows }, null, 2) + '\n');
fs.rmSync(tmpRoot, { recursive: true, force: true });
process.exit(asDeclared === total && anchorsOk === anchorsTotal ? 0 : 1);
