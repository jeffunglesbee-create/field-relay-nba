#!/usr/bin/env node
/**
 * child-verdict-doubles.mjs — the two mutation harnesses, run against children that really do not end.
 *
 * scripts/check-child-verdict.mjs proves the helper (scripts/child-verdict.mjs) on fake children. This proves the harnesses' own reading of what the helper returns, which
 * the real children of the two harnesses can not show (none has hung outside the runner). Each scenario builds a test double in a temp directory, from COPIES of the tracked
 * files with one edit each, and runs the real harness code on it. Nothing in the repository is written; every double is removed at the end.
 *
 *   A  retired-id harness; the self-test prints FAIL lines and then does not exit                          -> every mutant CAUGHT, each with a NOTE and a thread dump; a workflow annotation
 *   B  retired-id harness; the self-test prints "ok" and then does not exit, plus a mutation that changes only a comment
 *                                                                                                            -> the baseline passes with a NOTE; the comment mutation stays NOT CAUGHT; exit 1
 *   C  retired-id harness; the self-test prints nothing and does not exit (the limit is shortened)         -> every mutant HUNG with "no verdict printed"; 0 caught; no NOTE; exit 1
 *   D  score harness (--mutate); every red child prints its FAIL rows and then does not exit               -> every mutant CAUGHT, each with a NOTE; exit 0
 *   E  score harness (--mutate); the child of every module mutant prints nothing and does not exit         -> those mutants HUNG with "no verdict printed" (never caught); the workflow mutant is caught
 *   F  score harness (--mutate); a mutation that changes only a comment, whose child prints the CLEAN summary and then does not exit
 *                                                                                                            -> SURVIVED, with a NOTE: a clean verdict that does not end is not a catch
 * The doubles run the helper with its real grace (10 s). They shortened it to 1 s until 2026-12-30: on a busy runner a child that was still on its way out was then read by its
 * verdict, and rows F ("1 of 6") and E ("0 of 5") each failed one guards run on 2026-12-29. Their hung children end by themselves after 40 s, so a harness that stops killing
 * them leaves nothing behind for long (and the scenario says so: it fails if a child of the double is still running when the harness has ended).
 *
 * Small mode (what scripts/check-child-verdict.mjs runs, rows K8 and K9): the harnesses run on 2 to 5 mutations. Full mode (`--full`, outbox/child-verdict-doubles-2026-12-30.out):
 * the retired-id harness on its 10 mutations and the score harness on its 165, about 12 minutes. `--only A,B` runs some of the scenarios.
 * Prints "checked N of N scenarios" and RESULT PASS or RESULT FAIL; exit 0 only on PASS.
 */
import { cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { procList, procText } from './child-verdict.mjs';

const SCRIPTS = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(SCRIPTS);
// What is copied into a double comes from the environment when a mutation of scripts/check-child-verdict.mjs wants a broken copy to be what the double runs.
const SOURCES = {
  'child-verdict.mjs': process.env.CHILD_VERDICT_HELPER || path.join(SCRIPTS, 'child-verdict.mjs'),
  'check-score-claims.mjs': process.env.CHILD_VERDICT_SCORE || path.join(SCRIPTS, 'check-score-claims.mjs'),
  'mutate-check-retired-model-ids.mjs': process.env.CHILD_VERDICT_RETIRED || path.join(SCRIPTS, 'mutate-check-retired-model-ids.mjs'),
  'check-retired-model-ids.mjs': path.join(SCRIPTS, 'check-retired-model-ids.mjs'),
};

const FAIL_EXIT = "if (bad.length) { for (const b of bad) console.error('FAIL ' + b); process.exit(1) }";
const OK_LINE = "console.log('check-retired-model-ids self-test: ok (the scan names the retired id in src/ and workers/ and stays quiet elsewhere)')";
const HANG = 'setTimeout(() => process.exit(99), 40000)';
const RETIRED_TRUNCATE = (n) => ['scripts/mutate-check-retired-model-ids.mjs', 'let caught = 0, bad = 0\n', `M.length = ${n}\nlet caught = 0, bad = 0\n`];
const SCORE_KEEP = ['scripts/check-score-claims.mjs', 'const jobs = [];', "{ const keep = ['M1 ', 'M2 ', 'M3 ', 'M4 ', 'M-Y1 ']; MUTATIONS.splice(0, MUTATIONS.length, ...MUTATIONS.filter((m) => keep.some((k) => m[0].startsWith(k)))); }\nconst jobs = [];"];
// The score check's own row S14 compares timings, and on a busy machine it goes red on a child that is otherwise clean. Scenario F needs a clean child (its no-op mutant must print the
// CLEAN summary), so F alone runs the check with S14's body switched off (measured 2026-12-30: 1 of 13 runs of D, E and F in turn on an idle 4-core machine, 3 of 5 runs of F beside
// six busy processes; with the change, 0 of 5 and 3 of 3 runs of all six). D and E keep S14 live: at full size M-P1, M-P1b, M-P2 and M-P3 are caught by S14 and by nothing else, and
// with S14 off they survive (measured 2026-12-30, full-size D: 4 survivors). S14 itself is broken on purpose by the real check (M-P1 to M-P3 of scripts/check-score-claims.mjs --mutate).
const SCORE_NO_TIMING = ['scripts/check-score-claims.mjs', "await check('S14', 'one pair costs the same however long its sentence is; the inputs that took seconds finish inside a budget', () => {",
  "await check('S14', 'one pair costs the same however long its sentence is; the inputs that took seconds finish inside a budget', () => {\n  return; // the double does not time the check"];
const SCORE_NOOP = ['scripts/check-score-claims.mjs', 'const jobs = [];', "MUTATIONS.push(['M-noop the module changes only a comment', 'module', 'export const SCORE_WINDOW = 4;', 'export const SCORE_WINDOW = 4; // unchanged', 'S1', {}]);\nconst jobs = [];"];
const SCORE_RED_HANG = ['scripts/check-score-claims.mjs', 'if (failed.length) process.exit(1);', `if (failed.length) { ${HANG}; await new Promise(() => {}); }`];
const SCORE_SILENT_HANG = ['scripts/check-score-claims.mjs', 'const M = await import(pathToFileURL(MODULE_PATH).href);',
  `if (process.env.SCORE_CLAIMS_MODULE && !process.argv.includes('--mutate')) { ${HANG}; await new Promise(() => {}); }\nconst M = await import(pathToFileURL(MODULE_PATH).href);`];
const SCORE_CLEAN_HANG = ['scripts/check-score-claims.mjs', '  process.exit(0);\n', `  ${HANG};\n  await new Promise(() => {});\n`];

const count = (text, re) => (text.match(re) || []).length;

export const SCENARIOS = [
  {
    id: 'A', what: 'retired-id self-test prints FAIL, then does not exit',
    edits: (full) => [['scripts/check-retired-model-ids.mjs', FAIL_EXIT, `if (bad.length) { for (const b of bad) console.error('FAIL ' + b); ${HANG}; return }`], ...(full ? [] : [RETIRED_TRUNCATE(3)])],
    command: () => ({ script: 'scripts/mutate-check-retired-model-ids.mjs', args: [], env: {} }),
    expect: (r, full) => {
      const n = full ? 10 : 3;
      return [
        [r.status === 0, `exit 0 (got ${r.status})`],
        [new RegExp(`${n} mutations: ${n} caught, 0 not caught, not applied or errored`).test(r.out), `all ${n} mutations CAUGHT`],
        [count(r.out, /^CAUGHT /gm) === n, `${n} CAUGHT lines`],
        [count(r.out, /^ {2}NOTE {2}.* \(m\d+\.mjs\): the self-test printed its verdict \(a FAIL line\) and did not end/gm) === n, `a NOTE for each of the ${n}`],
        [count(r.out, /^ {2}HUNG {2}.* \(m\d+\.mjs\) after \d+ ms, its verdict printed/gm) === n, `a hang report for each of the ${n}, before the kill, saying the verdict was printed`],
        [/^ {4}thread \d+ /m.test(r.out), 'the thread dump is in the report'],
        [new RegExp(`^NOTE: ${n} of ${n + 2} self-test runs were read by their verdict`, 'm').test(r.out), `the denominator line says ${n} of ${n + 2}`],
        [/^::warning::mutate-check-retired-model-ids: /m.test(r.out), 'a workflow annotation is printed'],
        [!/no verdict printed/.test(r.out), 'no report says that a verdict was missing'],
      ];
    },
  },
  {
    id: 'B', what: 'retired-id self-test prints ok, then does not exit; one mutation changes only a comment',
    edits: (full) => [['scripts/check-retired-model-ids.mjs', OK_LINE, `${OK_LINE}\n  ${HANG}`],
      ['scripts/mutate-check-retired-model-ids.mjs', 'const M = [\n', "const M = [\n  ['a comment changes (no-op, must stay NOT CAUGHT)', '// A literal, NOT RETIRED[0].id', '// A literal, NOT RETIRED[0].id!'],\n"],
      ...(full ? [] : [RETIRED_TRUNCATE(3)])],
    command: () => ({ script: 'scripts/mutate-check-retired-model-ids.mjs', args: [], env: {} }),
    expect: (r, full) => {
      const n = full ? 11 : 3;
      return [
        [r.status === 1, `exit 1 (got ${r.status})`],
        [/^baseline: the self-test passes on the source and on an unmutated copy/m.test(r.out), 'the baseline passes although its "ok" runs did not end'],
        [/^NOT CAUGHT {3}a comment changes/m.test(r.out), 'the no-op mutation is NOT CAUGHT, not a catch'],
        [new RegExp(`${n} mutations: ${n - 1} caught, 1 not caught, not applied or errored`).test(r.out), `${n - 1} caught, 1 not caught`],
        [new RegExp(`^NOTE: 3 of ${n + 2} self-test runs were read by their verdict`, 'm').test(r.out), `the denominator line says 3 of ${n + 2} (two baselines and the no-op)`],
        [count(r.out, /the self-test printed its verdict \(ok\) and did not end/g) === 3, 'three NOTEs say the verdict was ok'],
      ];
    },
  },
  {
    id: 'C', what: 'retired-id self-test prints nothing, then does not exit',
    edits: (full) => [['scripts/check-retired-model-ids.mjs', FAIL_EXIT, `if (bad.length) { ${HANG}; return }`],
      ['scripts/mutate-check-retired-model-ids.mjs', 'const LIMIT_MS = 120000', `const LIMIT_MS = ${full ? 4000 : 6000}`], ...(full ? [] : [RETIRED_TRUNCATE(2)])],
    command: () => ({ script: 'scripts/mutate-check-retired-model-ids.mjs', args: [], env: {} }),
    expect: (r, full) => {
      const n = full ? 10 : 2;
      return [
        [r.status === 1, `exit 1 (got ${r.status})`],
        [count(r.out, /^ {2}HUNG {2}.* \(m\d+\.mjs\) after \d+ ms, no verdict printed/gm) === n, `${n} HUNG reports that say no verdict was printed`],
        [new RegExp(`${n} mutations: 0 caught, ${n} not caught, not applied or errored`).test(r.out), '0 caught: a hang with no verdict is never a catch'],
        [new RegExp(`^NOTE: 0 of ${n + 2} self-test runs were read by their verdict`, 'm').test(r.out), `the denominator line says 0 of ${n + 2}`],
        [/^ {4}thread \d+ /m.test(r.out), 'the thread dump is in the report'],
        [!/::warning::/.test(r.out), 'no workflow annotation when nothing was read by its verdict'],
      ];
    },
  },
  {
    id: 'D', what: 'score harness: every red child prints its FAIL rows, then does not exit',
    edits: (full) => [SCORE_RED_HANG, ...(full ? [] : [SCORE_KEEP])],
    command: () => ({ script: 'scripts/check-score-claims.mjs', args: ['--mutate'], env: {} }),
    expect: (r, full) => {
      const n = full ? 165 : 5;
      return [
        [r.status === 0, `exit 0 (got ${r.status})`],
        [new RegExp(`check-score-claims --mutate: ${n} of ${n} mutants caught`).test(r.out), `${n} of ${n} mutants caught`],
        [count(r.out, /^ {2}NOTE {2}.*: the child printed its verdict \(red\) and did not end/gm) === n, `a NOTE for each of the ${n}`],
        [new RegExp(`^ {2}NOTE {2}${n} of ${n} children were read by their verdict`, 'm').test(r.out), `the denominator line says ${n} of ${n}`],
        [/^::warning::check-score-claims --mutate: /m.test(r.out), 'a workflow annotation is printed'],
        [count(r.err, /^ {2}HUNG {2}.* after \d+ ms, its verdict printed/gm) === n, `a hang report for each of the ${n}, before the kill`],
        [!/MUTANT (HUNG|SURVIVED|CAUGHT FOR THE WRONG|RED IN THE RIGHT|COULD NOT)/.test(r.err), 'no failure line on stderr'],
      ];
    },
  },
  {
    id: 'E', what: 'score harness: the child of every module mutant prints nothing, then does not exit',
    edits: (full) => [SCORE_SILENT_HANG, ...(full ? [] : [SCORE_KEEP])],
    command: (full) => ({ script: 'scripts/check-score-claims.mjs', args: ['--mutate'], env: { SCORE_CLAIMS_MUTATE_TIMEOUT_MS: full ? '5000' : '8000' } }),
    expect: (r, full) => {
      const hung = count(r.err, /^MUTANT HUNG \(killed at \d+ ms, no verdict printed\)/gm);
      const caught = Number((/check-score-claims --mutate: (\d+) of \d+ mutants caught/.exec(r.out) || [])[1]);
      const total = full ? 165 : 5;
      return [
        [r.status === 1, `exit 1 (got ${r.status})`],
        [full ? hung > 0 : hung === 4, `${full ? 'some' : 'the four'} module mutants HUNG with no verdict printed (${hung})`],
        [hung + caught === total, `HUNG ${hung} + caught ${caught} = ${total}: nothing is counted twice or dropped`],
        [caught > 0, `the mutants whose child does not hang are still caught (${caught})`],
        [new RegExp(`^ {2}NOTE {2}0 of ${total} children were read by their verdict`, 'm').test(r.out), `the denominator line says 0 of ${total}`],
        [!/MUTANT SURVIVED/.test(r.err), 'no mutant survived'],
        [count(r.err, /^ {2}HUNG {2}.* after \d+ ms, no verdict printed/gm) === hung, 'a hang report for each, before the kill'],
      ];
    },
  },
  {
    id: 'F', what: 'score harness: a no-op mutation whose child prints the CLEAN summary, then does not exit', smallOnly: true,
    edits: () => [SCORE_NO_TIMING, SCORE_CLEAN_HANG, SCORE_KEEP, SCORE_NOOP],
    command: () => ({ script: 'scripts/check-score-claims.mjs', args: ['--mutate'], env: {} }),
    expect: (r) => [
      [r.status === 1, `exit 1 (got ${r.status})`],
      [/^MUTANT SURVIVED: M-noop/m.test(r.err), 'the no-op mutant SURVIVED: a clean verdict that does not end is not a catch'],
      [/check-score-claims --mutate: 5 of 6 mutants caught/.test(r.out), '5 of 6 caught (the five that really break something)'],
      [/^ {2}NOTE {2}1 of 6 children were read by their verdict/m.test(r.out), 'the denominator line says 1 of 6'],
      [/^ {2}NOTE {2}M-noop.*the child printed its verdict \(clean\) and did not end/m.test(r.out), 'its NOTE says the verdict was clean'],
    ],
  },
];

const exec = (dir, script, args, env, limitMs) => new Promise((resolve) => {
  const c = spawn(process.execPath, [script, ...args], { cwd: dir, env: { ...process.env, ...env } });
  let out = '', err = '';
  c.stdout.on('data', (d) => { out += d; });
  c.stderr.on('data', (d) => { err += d; });
  const timer = setTimeout(() => c.kill('SIGKILL'), limitMs);
  c.on('close', (status) => { clearTimeout(timer); resolve({ status, out, err }); });
});
// processes whose command line names the double's directory and that are still running (a zombie has an empty command line and does not count)
const leftOver = (dir) => procList('/proc').filter((n) => /^\d+$/.test(n) && procText(`/proc/${n}/cmdline`).split('\0').join(' ').includes(dir)).map(Number);

export async function runScenarios({ ids = SCENARIOS.map((s) => s.id), full = false } = {}) {
  const base = mkdtempSync(path.join(tmpdir(), 'child-verdict-doubles-'));
  try {
    mkdirSync(path.join(base, 'base', 'scripts'), { recursive: true });
    mkdirSync(path.join(base, 'base', '.github', 'workflows'), { recursive: true });
    for (const [name, from] of Object.entries(SOURCES)) cpSync(from, path.join(base, 'base', 'scripts', name));
    cpSync(path.join(ROOT, 'src'), path.join(base, 'base', 'src'), { recursive: true });
    cpSync(path.join(ROOT, 'workers'), path.join(base, 'base', 'workers'), { recursive: true });
    for (const f of ['deploy.yml', 'guards.yml']) cpSync(path.join(ROOT, '.github', 'workflows', f), path.join(base, 'base', '.github', 'workflows', f));
    const results = [];
    for (const s of SCENARIOS.filter((x) => ids.includes(x.id))) {
      const t0 = Date.now();
      const sizeFull = full && !s.smallOnly;
      const dir = path.join(base, s.id);
      cpSync(path.join(base, 'base'), dir, { recursive: true });
      for (const [rel, from, to] of s.edits(sizeFull)) {
        const p = path.join(dir, rel);
        const text = readFileSync(p, 'utf8');
        const n = text.split(from).length - 1;
        if (n !== 1) throw new Error(`double ${s.id}: the anchor must appear once in ${rel} (found ${n}): ${from.slice(0, 80)}`);
        writeFileSync(p, text.replace(from, () => to), 'utf8');
      }
      const cmd = s.command(sizeFull);
      const r = await exec(dir, cmd.script, cmd.args, cmd.env, 25 * 60 * 1000);
      const left = leftOver(dir);
      const checks = [...s.expect(r, sizeFull), [left.length === 0, `no child of the double is left running (${left.length})`]];
      for (const pid of left) { try { process.kill(pid, 'SIGKILL'); } catch { /* ended meanwhile */ } }
      const failed = checks.filter(([ok]) => !ok);
      results.push({ id: s.id, what: s.what, size: sizeFull ? 'full' : 'small', ok: failed.length === 0, checks, secs: Math.round((Date.now() - t0) / 1000), tail: failed.length ? (r.out + r.err).slice(-700) : '' });
      rmSync(dir, { recursive: true, force: true });
    }
    return results;
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const full = process.argv.includes('--full');
  const onlyArg = process.argv.find((a) => a.startsWith('--only='));
  const ids = onlyArg ? onlyArg.slice(7).split(',') : SCENARIOS.map((s) => s.id);
  const results = await runScenarios({ ids, full });
  for (const r of results) {
    console.log(`SCENARIO ${r.id}: ${r.ok ? 'PASS' : 'FAIL'} (${r.secs} s, ${r.size}) ${r.what}`);
    for (const [ok, what] of r.checks) console.log(`    ${ok ? 'ok  ' : 'FAIL'} ${what}`);
    if (r.tail) console.log(`    output tail: ${JSON.stringify(r.tail)}`);
  }
  const passed = results.filter((r) => r.ok).length;
  console.log(`checked ${results.length} of ${SCENARIOS.length} scenarios (${full ? 'full size' : 'small'}); ${passed} passed`);
  console.log(passed === results.length && results.length > 0 ? 'RESULT PASS' : 'RESULT FAIL');
  process.exit(passed === results.length && results.length > 0 ? 0 : 1);
}
