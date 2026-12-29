/**
 * child-verdict.mjs — run a check as a child process and read it by the verdict it printed, when it does not end.
 *
 * Owner, 2026-12-29: "Yes" to "Should a hung check child count by the verdict it printed?" (outbox/cc-session-2026-12-27-guard-hang-report.md, and
 * outbox/cc-session-2026-12-29-child-verdict.md for what was built and what was reviewed).
 *
 * WHY. On the runner, a node child that has finished its work sometimes does not exit: `scripts/mutate-check-retired-model-ids.mjs` lost the mutant
 * "a hit is never recorded" four times in seven runs on 2026-12-29 (the process had written its FAIL lines, every thread was in futex_do_wait, no answer
 * to a signal), and `scripts/check-score-claims.mjs --mutate` lost two of its 165 children in one run. The harness killed them at its limit and counted
 * them as failures, so a mutant that WAS caught turned a gate red. The cause of the child that does not end is not known (it is not the tree: 12 of 12 local
 * runs of the pushed tree ended). This module does not explain it. It decides what a harness may conclude from it, and it keeps the diagnostics that may find it.
 *
 * WHAT IT DECIDES. A child's verdict is the exit status its own last act would give, once it has printed it: the FAIL lines before `process.exit(1)`, the
 * summary line before `process.exit(0)`. `verdictOf(stdout, stderr)` says `1`, `0` or `null` (not printed yet); anything else is a defect of the reader and
 * ends the run as `error`.
 *   how 'exit'     the process ended: the status is its REAL exit status (null if a signal ended it, with `signal` set). This includes a process that exited
 *                  while a stream stayed open and had printed a verdict (read after the grace): its real status wins over the verdict, always.
 *   how 'verdict'  the verdict was printed and the process was STILL RUNNING `graceMs` later (or `timeoutMs` ran out after it was printed). The child is killed
 *                  and the status is the verdict's. The caller prints a NOTE. This is the only case the owner approved.
 *   how 'timeout'  no verdict by `timeoutMs`. The child is killed and the status is null: a failure, never a catch (Rule 90), because a child that printed
 *                  nothing and does not end may be an infinite loop the mutation made. Whatever the child does after the limit (print a verdict, exit) is too late.
 *   how 'error'    the process could not be started, or `verdictOf` threw or returned something that is not 0, 1 or null.
 * A hang cannot turn a clean run into a catch or a catch into a pass: a clean verdict read this way is 0, a red one is 1, as the child itself would have said.
 *
 * `onTimeout({ child, stdout, stderr, exited, afterVerdict, waitedMs })` runs, awaited, BEFORE the child is killed, on both paths that kill one (no verdict at
 * the limit; a verdict and no exit at the grace): the retired-id harness reads thread states there. Without it the one hang seen so far (a verdict, then no exit)
 * would leave nothing to investigate. A hook that throws is reported and the kill goes ahead.
 *
 * NOT DONE HERE: only the child is killed. A harness whose child has descendants kills them itself (the retired-id harness does, from its hook).
 */
import { spawn } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';

export const GRACE_MS = 10000;

export function runChild(command, args, { env = process.env, cwd, timeoutMs, graceMs = GRACE_MS, verdictOf, onTimeout } = {}) {
  return new Promise((resolve, reject) => {
    if (!(timeoutMs > 0) || !(graceMs > 0) || typeof verdictOf !== 'function') {
      reject(new TypeError('runChild needs a positive timeoutMs, a positive graceMs and a verdictOf function'));
      return;
    }
    const t0 = Date.now();
    const child = spawn(command, args, { env, cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    let stdout = '', stderr = '', exit = null, done = false, expired = false, verdict = null, graceTimer = null, timer = null;
    const finish = (r) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      clearTimeout(graceTimer);
      resolve({ stdout, stderr, ms: Date.now() - t0, ...r });
    };
    const kill = () => {
      try { child.kill('SIGKILL'); } catch { /* already gone */ }
      child.stdout.destroy();
      child.stderr.destroy();
    };
    // The limit, or the grace after a printed verdict, has run out. The report runs first (the child is still there to look at), then the child is killed, and
    // from then on only what had been printed BEFORE this point decides: a verdict printed during the report, or an exit during it, changes nothing for a child that
    // had no verdict.
    const settle = async () => {
      if (done || expired) return;
      expired = true;
      const afterVerdict = verdict !== null;
      try {
        if (onTimeout) await onTimeout({ child, stdout, stderr, exited: exit !== null, afterVerdict, waitedMs: Date.now() - t0 });
      } catch (e) {
        console.error(`child-verdict: the onTimeout report failed (${e && e.message}); the child is killed all the same`);
      }
      kill();
      const exited = exit !== null;
      if (!afterVerdict) finish({ how: 'timeout', status: null, signal: null, exited });
      else if (exited) finish({ how: 'exit', status: exit.code, signal: exit.signal, exited });
      else finish({ how: 'verdict', status: verdict, signal: null, exited });
    };
    const seen = () => {
      if (done || verdict !== null) return;
      let v;
      try {
        v = verdictOf(stdout, stderr);
        if (v !== 0 && v !== 1 && v !== null) throw new TypeError(`verdictOf must return 0, 1 or null, got ${JSON.stringify(v)}`);
      } catch (error) {
        kill();
        finish({ how: 'error', status: null, signal: null, exited: exit !== null, error });
        return;
      }
      if (v !== null) {
        verdict = v;
        graceTimer = setTimeout(settle, graceMs);
      }
    };
    child.stdout.on('data', (d) => { stdout += d; seen(); });
    child.stderr.on('data', (d) => { stderr += d; seen(); });
    child.on('error', (error) => finish({ how: 'error', status: null, signal: null, exited: false, error }));
    child.on('exit', (code, signal) => { exit = { code, signal }; });
    child.on('close', (code, signal) => { if (!expired) finish({ how: 'exit', status: code, signal, exited: true }); });
    timer = setTimeout(settle, timeoutMs);
  });
}

// What a process that does not end was doing (Linux only; the lines are empty elsewhere): each thread's state and wait point, and the processes that descend from it.
export const procText = (p) => { try { return readFileSync(p, 'latin1').trim(); } catch { return ''; } };   // catch-ok: a /proc entry that vanished is an empty answer
export const procList = (p) => { try { return readdirSync(p); } catch { return []; } };                    // catch-ok: same
export const stateOf = (stat) => stat.slice(stat.lastIndexOf(')') + 2).split(' '); // [state, ppid, ...]
// Every process that descends from `pid` (children, their children, and so on), by parent id and by nothing else. The harnesses kill what this returns, so it must never name a
// process that is not the hung child's own: an earlier version also took any process whose command line contained the child's script name, and two harnesses running at once
// then killed each other's children (measured 2026-12-29: 3 of 4 runs of scripts/check-child-verdict.mjs at once went red on it).
const descendants = (pid) => {
  const all = procList('/proc').filter((n) => /^\d+$/.test(n) && Number(n) !== process.pid)
    .map((n) => ({ pid: Number(n), stat: procText(`/proc/${n}/stat`), cmd: procText(`/proc/${n}/cmdline`).split('\0').join(' ').trim() }))
    .filter((c) => c.stat);
  const found = [];
  const queue = [pid];
  while (queue.length) {
    const parent = queue.shift();
    for (const c of all) if (Number(stateOf(c.stat)[1]) === parent && !found.includes(c)) { found.push(c); queue.push(c.pid); }
  }
  return found;
};
export const dumpProcess = (child) => {
  const lines = [];
  for (const t of procList(`/proc/${child.pid}/task`)) {
    const stat = procText(`/proc/${child.pid}/task/${t}/stat`);
    if (stat) lines.push(`    thread ${t} ${stat.slice(stat.indexOf('(') + 1, stat.lastIndexOf(')'))} state ${stateOf(stat)[0]} waiting in ${procText(`/proc/${child.pid}/task/${t}/wchan`) || '?'}`);
  }
  const others = descendants(child.pid);
  for (const c of others) lines.push(`    process ${c.pid} state ${stateOf(c.stat)[0]} ${c.cmd.slice(0, 160)}`);
  return { lines, others };
};

// The verdict of each harness's child, read from what that child really prints (scripts/check-child-verdict.mjs K5 runs both against real output).
// scripts/check-score-claims.mjs prints its FAIL rows to stderr after every row has run and then exits 1, or prints its summary line and exits 0.
export const scoreClaimsVerdict = (stdout, stderr) => (/^FAIL S\d+:/m.test(stderr) ? 1 : /^check-score-claims: \d+ of \d+ rows passed/m.test(stdout) ? 0 : null);
// scripts/check-retired-model-ids.mjs --self-test prints its FAIL lines to stderr and exits 1, or prints its "self-test: ok" line and ends.
export const retiredIdsVerdict = (stdout, stderr) => (/^FAIL /m.test(stderr) ? 1 : /^check-retired-model-ids self-test: ok/m.test(stdout) ? 0 : null);
