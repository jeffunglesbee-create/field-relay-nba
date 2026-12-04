#!/usr/bin/env node
// Mutation proof for scripts/fd-cors-lifecycle-probe.mjs (Rule 90, MUTATE-FIRST-A: a check that has only ever passed has proven nothing).
//
//   node scripts/mutate-fd-cors-lifecycle-probe.mjs        no network: the probe's self-test is pure
//   OUT=<path.json> writes the rows. Exit 0 only if every run behaved exactly as declared.
//
// Each mutant is a COPY of the probe in a temp directory; nothing in the repo is modified. The harness ABORTS (it does not report) unless every anchor occurs exactly once in the probe, the edit
// changed the text, and the mutant still parses: "not caught" with nothing applied is worse than no test (the failure Rule 90 names in the mutation harness of 2026-09-05).
// The checks a mutant must break are declared HERE, from the mechanism, before any run, and compared EXACTLY: a mutant that breaks more or fewer checks than declared is a MISMATCH to
// investigate, never a pass. "Broken" means "did not print PASS". Checks are named by ordinal (their order in the control run), and the control must print exactly the number declared, so
// adding or removing a check forces this file to be re-derived instead of silently shifting the numbers.
//
// PRECONDITIONS, checked on every run, because the probe's plan is only a fair look if it asks the relay for things the relay accepts, and the TTL it straddles is the relay's TTL:
//   1. the REAL fdCacheTtl in src/index.js (extracted and evaluated, not pattern-matched) answers the probe's FD_TTL_S for the path the plan asks;
//   2. the REAL fdAllowed accepts that path, and the REAL fplAllowed accepts the FPL path of group D;
//   3. the probe's FD_TTL_S and the page's origin are present as the declared constants.
//
// NOT mutated, stated so the gap is not inferred away (Rule 91): the real https path of send() (TLS, Cloudflare, a socket that a real edge closes), which only a live run exercises: checks 8 and 9
// run send() against LOOPBACK http servers and watch the cut from the server's side, so they prove the cuts are made and recorded, not that Cloudflare's worker sees them as a disconnect; main()
// (the dispatch's own lines, "checked N of 23 requests" and "aborts: N of 3 ...", say whether every answer was read and every cut landed); the choice of the five days in main(); the UA and
// Accept-Encoding strings; the header comment's declared readings, which are prose.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PROBE = path.join(HERE, 'fd-cors-lifecycle-probe.mjs');
const RELAY_SRC = path.join(HERE, '..', 'src', 'index.js');
const OUT = process.env.OUT || null;
const N_CHECKS = 9;
// 1 plan: 25 labels, one URL per window (A, B, F, G, H), C at the vendor, D at FPL, exactly F1/G1/H1 carry an abort   2 plan: the Origins and the one identity request
// 3 plan: strictly increasing, A8 inside the TTL, A9 past it, the F/G/H reads 4 s and 6 s after the cut request   4 summarizeHeaders: every header, sorted, cut, cookie names only
// 5 signature: ten discriminators, a dash for an absent one   6 looked: any status counts   7 coverage: answer denominator (23), abort denominator (3), exit codes
// 8 send, before-response cut: server sees the client leave, clock starts at the write, an answer already started is left alone   9 send, after-headers cut: status and headers kept, no body, server sees the client leave

const MUTANTS = [
  { id: 'P1', why: 'group B asks the same URL as group A: check 1 (B must be a different day)',
    edits: [['const urlB = fdUrl(days.b);', 'const urlB = urlA;']], broken: [1] },
  { id: 'P2', why: 'A4 sends no Origin instead of https://example.org: check 2',
    edits: [["step('A4', 'A', urlA, 'https://example.org', BROWSER_AE, 3000),", "step('A4', 'A', urlA, null, BROWSER_AE, 3000),"]], broken: [2] },
  { id: 'P3', why: 'A3 sends the page Origin instead of http://localhost: check 2',
    edits: [["step('A3', 'A', urlA, 'http://localhost', BROWSER_AE, 2000),", "step('A3', 'A', urlA, PAGE_ORIGIN, BROWSER_AE, 2000),"]], broken: [2] },
  { id: 'P4', why: 'A6 asks for the browser encoding, so no request asks for identity: check 2',
    edits: [["step('A6', 'A', urlA, null, 'identity', 5000),", "step('A6', 'A', urlA, null, BROWSER_AE, 5000),"]], broken: [2] },
  { id: 'P5', why: 'A9 moves to 50 s, inside the 60 s TTL, so the "past the TTL" request is a hit: check 3',
    edits: [["step('A9', 'A', urlA, PAGE_ORIGIN, BROWSER_AE, 70000),", "step('A9', 'A', urlA, PAGE_ORIGIN, BROWSER_AE, 50000),"]], broken: [3] },
  { id: 'P6', why: 'A8 moves to 65 s, past the TTL, so the "late hit" is a miss: check 3',
    edits: [["step('A8', 'A', urlA, PAGE_ORIGIN, BROWSER_AE, 55000),", "step('A8', 'A', urlA, PAGE_ORIGIN, BROWSER_AE, 65000),"]], broken: [3] },
  { id: 'P7', why: 'B1, the request that populates the second URL, sends the page Origin like B2: check 2 (the echo test needs a different populating Origin)',
    edits: [["step('B1', 'B', urlB, 'https://example.org', BROWSER_AE, 8000),", "step('B1', 'B', urlB, PAGE_ORIGIN, BROWSER_AE, 8000),"]], broken: [2] },
  { id: 'P8', why: 'the vendor rows C1 and C2 ask the relay instead of the vendor: check 1',
    edits: [['const vendorMatches = `${VENDOR}/matches?competitions=PL&dateFrom=${days.a}&dateTo=${days.a}`;', 'const vendorMatches = `${RELAY}/fd/matches?competitions=PL&dateFrom=${days.a}&dateTo=${days.a}`;']], broken: [1] },
  { id: 'P9', why: 'A5 shares A4\'s time, so two steps are not strictly ordered: check 3',
    edits: [["step('A5', 'A', urlA, null, BROWSER_AE, 4000),", "step('A5', 'A', urlA, null, BROWSER_AE, 3000),"]], broken: [3] },
  { id: 'S1', why: 'summarizeHeaders drops every x- header (an allow-list by another name): x-field-proxy, the discriminator, is gone: check 4, and check 9 reads x-field-proxy off the after-headers row',
    edits: [['    } else {\n      headers[name] = prefix(', "    } else if (!name.startsWith('x-')) {\n      headers[name] = prefix("]], broken: [4, 9] },
  { id: 'S2', why: 'summarizeHeaders records whole cookies, not their names: check 4 sees the value and the wrong names',
    edits: [[".map((c) => String(c).split('=')[0].trim());", '.map((c) => String(c));']], broken: [4] },
  { id: 'S3', why: 'summarizeHeaders stops sorting the names: check 4',
    edits: [['for (const name of [...new Set(names)].sort()) {', 'for (const name of [...new Set(names)]) {']], broken: [4] },
  { id: 'S4', why: 'summarizeHeaders never cuts a long value: check 4',
    edits: [["headers[name] = prefix(Array.isArray(v) ? v.join(', ') : v, VALUE_CAP);", "headers[name] = Array.isArray(v) ? v.join(', ') : v;"]], broken: [4] },
  { id: 'S5', why: 'summarizeHeaders stops lowercasing the names, so a mixed-case header is not found under its lowercase name: check 4',
    edits: [['const names = Object.keys(raw).map((k) => k.toLowerCase());', 'const names = Object.keys(raw);']], broken: [4] },
  { id: 'G1', why: 'signature omits x-field-proxy, the one header that tells a built answer from a cached one: check 5',
    edits: [["fp=${v('x-field-proxy')} ttl=", 'ttl=']], broken: [5] },
  { id: 'G2', why: 'signature reads acao from the allow-methods header: check 5',
    edits: [["acao=${v('access-control-allow-origin')}", "acao=${v('access-control-allow-methods')}"]], broken: [5] },
  { id: 'G3', why: 'signature prints nothing, not a dash, for an absent header: check 5',
    edits: [["(h[k] === undefined ? '-' : h[k])", "(h[k] === undefined ? '' : h[k])"]], broken: [5] },
  { id: 'G4', why: 'signature drops the age: check 5',
    edits: [[" age=${v('age')}", '']], broken: [5] },
  { id: 'L1', why: 'looked counts only a 2xx: check 6 (a 403 and a 502 are looks)',
    edits: [["return !!row && typeof row.status === 'number';", "return !!row && typeof row.status === 'number' && row.status < 300;"]], broken: [6] },
  { id: 'L2', why: 'looked counts a row that got no answer: check 6, the lost D2 look reads as a look (check 7), and check 8 asserts a before-response cut is NOT a look',
    edits: [["return !!row && typeof row.status === 'number';", 'return !!row;']], broken: [6, 7, 8] },
  { id: 'C1', why: 'coverage exits 0 whatever it counted: check 7',
    edits: [['exit: n === total ? 0 : 2 }', 'exit: 0 }']], broken: [7] },
  { id: 'C2', why: 'coverage compares the count to the rows it was given, not to the requests declared: a run cut short at 12 of 23 exits 0 (check 7)',
    edits: [['exit: n === total ? 0 : 2 }', 'exit: n === rows.length ? 0 : 2 }']], broken: [7] },
  { id: 'C3', why: 'coverage prints the rows it was given as the denominator: "checked 12 of 12" for a run cut short (check 7)',
    edits: [['`coverage: checked ${n} of ${total} requests`', '`coverage: checked ${n} of ${rows.length} requests`']], broken: [7] },
  // ---- the abort arms (plan)
  { id: 'P10', why: 'F1 loses its abort, so F is a plain miss and three aborts become two: check 1 (exactly F1, G1, H1 carry one) and check 7 (23 answers expected, not 24)',
    edits: [["step('F1', 'F', urlF, PAGE_ORIGIN, BROWSER_AE, 20000, { kind: 'before-response', afterMs: 100 }),", "step('F1', 'F', urlF, PAGE_ORIGIN, BROWSER_AE, 20000),"]], broken: [1, 7] },
  { id: 'P11', why: 'F2 moves to 0.5 s after the cut request instead of 4 s (an entry not yet filled): check 3',
    edits: [["step('F2', 'F', urlF, PAGE_ORIGIN, BROWSER_AE, 24000),", "step('F2', 'F', urlF, PAGE_ORIGIN, BROWSER_AE, 20500),"]], broken: [3] },
  { id: 'P12', why: 'F3 moves to 70 s after the cut request, past the 60 s TTL: check 3',
    edits: [["step('F3', 'F', urlF, PAGE_ORIGIN, BROWSER_AE, 26000),", "step('F3', 'F', urlF, PAGE_ORIGIN, BROWSER_AE, 90000),"]], broken: [3] },
  { id: 'P13', why: 'G asks the same URL as F, so the G window reads the entry F left: check 1 (five windows, five URLs)',
    edits: [['const urlG = fdUrl(days.g);', 'const urlG = urlF;']], broken: [1] },
  { id: 'P14', why: 'H1 is cut before the answer instead of after the headers: check 1 (its kind is declared) and check 7 (22 answers expected, not 23)',
    edits: [["step('H1', 'H', urlH, PAGE_ORIGIN, BROWSER_AE, 45000, { kind: 'after-headers' }),", "step('H1', 'H', urlH, PAGE_ORIGIN, BROWSER_AE, 45000, { kind: 'before-response', afterMs: 100 }),"]], broken: [1, 7] },
  { id: 'P15', why: 'F1 is cut 5 s after the write, long after a miss has answered, so the cut could never land: check 1 (afterMs at most 250)',
    edits: [["BROWSER_AE, 20000, { kind: 'before-response', afterMs: 100 }),", "BROWSER_AE, 20000, { kind: 'before-response', afterMs: 5000 }),"]], broken: [1] },
  { id: 'P16', why: 'F2 sends no Origin, so the read after the cut is not read as the page: check 2',
    edits: [["step('F2', 'F', urlF, PAGE_ORIGIN, BROWSER_AE, 24000),", "step('F2', 'F', urlF, null, BROWSER_AE, 24000),"]], broken: [2] },
  // ---- the coverage of the arms
  { id: 'Q1', why: 'answerCoverage stops matching rows to the plan, so a void cut row that got an answer is counted as a look: 24 of 23 (check 7)',
    edits: [['return coverage(rows.filter((r) => meant.has(r.label)), answersExpected(steps));', 'return coverage(rows, answersExpected(steps));']], broken: [7] },
  { id: 'A1', why: 'answersExpected counts every step, the two cut before the answer included: check 7 (25, not 23)',
    edits: [["return steps.filter((s) => !(s.abort && s.abort.kind === 'before-response')).length;", 'return steps.length;']], broken: [7] },
  { id: 'Z1', why: 'abortCoverage exits 0 whatever landed: check 7',
    edits: [['exit: landed === planned.length ? 0 : 2 }', 'exit: 0 }']], broken: [7] },
  { id: 'Z2', why: 'abortCoverage takes its denominator from the rows, so a run that died before the cut reads "0 of 0": check 7',
    edits: [['const planned = steps.filter((s) => s.abort);', 'const planned = rows.filter((r) => r.abort);']], broken: [7] },
  { id: 'Z3', why: 'abortCoverage counts any row that carries an abort object as landed, a void window and a cut with no verdict included: check 7',
    edits: [['return !!r && !!r.abort && r.abort.honoured === true;', 'return !!r && !!r.abort;']], broken: [7] },
  // ---- send(): the cuts, against local servers
  { id: 'X1', why: 'the before-response cut records its row but never destroys the socket: the server answers normally, so it never saw the client leave: check 8',
    edits: [['        req.destroy();\n      }, s.abort.afterMs);', '      }, s.abort.afterMs);']], broken: [8] },
  { id: 'X2', why: 'the before-response cut row says honoured:false although it cut: check 8',
    edits: [['resolve({ ...base, abort: { kind, afterMs: s.abort.afterMs, honoured: true, atMs: Date.now() - wroteAt } });', 'resolve({ ...base, abort: { kind, afterMs: s.abort.afterMs, honoured: false, atMs: Date.now() - wroteAt } });']], broken: [8] },
  { id: 'X3', why: 'the before-response cut stops checking whether the answer has started, so it cuts a body in flight and calls it landed: check 8',
    edits: [['        if (responded) return;\n        resolve(', '        resolve(']], broken: [8] },
  { id: 'X4', why: 'the before-response cut ignores afterMs and always cuts at 100 ms: check 8 (atMs must sit near the 400 ms asked)',
    edits: [['}, s.abort.afterMs);', '}, 100);']], broken: [8] },
  { id: 'X5', why: 'the before-response clock starts when the request is created, not when it is written: a slow DNS lookup is cut before the server has been asked anything: check 8',
    edits: [["    req.on('finish', armCut);", '    armCut();']], broken: [8] },
  { id: 'X6', why: 'the after-headers cut records its row but never destroys the socket: the server finishes normally: check 9',
    edits: [['        res.destroy();\n        return;', '        return;']], broken: [9] },
  { id: 'X7', why: 'the after-headers row drops the status: not a look, and the status is asserted: check 9',
    edits: [['status: res.statusCode, bytes: 0,', 'bytes: 0,']], broken: [9] },
  { id: 'X8', why: 'the after-headers row says honoured:false although it cut: check 9',
    edits: [['abort: { kind, honoured: true, atMs: Date.now() - wroteAt } });', 'abort: { kind, honoured: false, atMs: Date.now() - wroteAt } });']], broken: [9] },
  { id: 'X9', why: 'every full read gets an abort field, a request with no abort included: check 9 (the control carries none)',
    edits: [["        if (kind === 'before-response') row.abort = { kind, afterMs: s.abort.afterMs, honoured: false, atMs: null };", '        row.abort = { kind, afterMs: kind ? s.abort.afterMs : null, honoured: false, atMs: null };']], broken: [9] },
  { id: 'X10', why: 'the moment of writing is never recorded, so the cut cannot say how long after the write it landed: check 8',
    edits: [["    req.on('finish', () => { wroteAt = Date.now(); });\n", '']], broken: [8] },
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

// Preconditions: the relay's own functions, extracted from src/index.js and EVALUATED, answer what the plan relies on.
const relaySrc = fs.readFileSync(RELAY_SRC, 'utf8');
const grab = (re, what) => {
  const m = re.exec(relaySrc);
  if (!m) { console.error(`ABORT: ${what} not found in src/index.js`); process.exit(2); }
  return m[0];
};
const fdTtlDeclared = /export const FD_TTL_S = (\d+);/.exec(src);
const pageDeclared = /export const PAGE_ORIGIN = '([^']+)';/.exec(src);
if (!fdTtlDeclared || !pageDeclared) { console.error('ABORT: FD_TTL_S or PAGE_ORIGIN is not declared in the probe'); process.exit(2); }
const fdPath = '/matches?competitions=PL&dateFrom=2026-12-09&dateTo=2026-12-09';
const fdTtlFn = new Function(`${grab(/function fdCacheTtl\(path\) \{[\s\S]*?\n\}/, 'fdCacheTtl')}\nreturn fdCacheTtl;`)();
const fdAllowedFn = new Function(`${grab(/const FD_ALLOWED_EXACT\s*= \[[^\]]*\];/, 'FD_ALLOWED_EXACT')}\n${grab(/const FD_ALLOWED_PREFIXES_FD = \[[^\]]*\];/, 'FD_ALLOWED_PREFIXES_FD')}\n${grab(/function fdAllowed\(path\) \{[\s\S]*?\n\}/, 'fdAllowed')}\nreturn fdAllowed;`)();
const fplAllowedFn = new Function(`${grab(/const FPL_ALLOWED_EXACT\s*= \[[^\]]*\];/, 'FPL_ALLOWED_EXACT')}\n${grab(/const FPL_ALLOWED_PREFIXES_FPL = \[[^\]]*\];/, 'FPL_ALLOWED_PREFIXES_FPL')}\n${grab(/function fplAllowed\(path\) \{[\s\S]*?\n\}/, 'fplAllowed')}\nreturn fplAllowed;`)();
const pre = [
  ['src/index.js fdCacheTtl(plan path) equals the probe FD_TTL_S', fdTtlFn(fdPath) === Number(fdTtlDeclared[1]), `${fdTtlFn(fdPath)} vs ${fdTtlDeclared[1]}`],
  ['src/index.js fdAllowed accepts the plan path', fdAllowedFn(fdPath) === true, String(fdAllowedFn(fdPath))],
  ['src/index.js fplAllowed accepts /fixtures?event=38', fplAllowedFn('/fixtures?event=38') === true, String(fplAllowedFn('/fixtures?event=38'))],
  ['the probe declares the page origin that failed (jubilant-bassoon liveUrl)', pageDeclared[1] === 'https://jubilant-bassoon.jeffunglesbee.workers.dev', pageDeclared[1]],
];
for (const [what, ok, got] of pre) {
  console.log(`precondition ${ok ? 'OK ' : 'BAD'} ${what} (${got})`);
  if (!ok) { console.error(`ABORT: precondition failed: ${what}`); process.exit(2); }
}

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'fd-cors-probe-mut-'));
const runCopy = (id, text) => {
  const dir = path.join(tmpRoot, id);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'fd-cors-lifecycle-probe.mjs');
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
