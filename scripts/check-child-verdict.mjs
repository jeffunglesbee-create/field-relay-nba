#!/usr/bin/env node
/**
 * check-child-verdict.mjs — a check that does not end is read by the verdict it printed, and the check can fail
 * (owner, 2026-12-29: "Yes" to "Should a hung check child count by the verdict it printed?"; scripts/child-verdict.mjs; the record is
 * outbox/cc-session-2026-12-27-guard-hang-report.md and outbox/cc-session-2026-12-29-child-verdict.md).
 *
 *   K1  a child that ends is read by its REAL exit status, whatever it printed (a verdict that disagrees with the exit code loses), also when it exits inside the grace; the
 *       environment and the working directory reach the child; the default grace is sane; a finished run leaves no timer behind (the process that ran it ends by itself)
 *   K2  a child that printed its verdict and does not end is killed and read by that verdict: red is 1, clean is 0 (a hang can turn neither into the other); a verdict split
 *       across two chunks is read; a character split across two chunks is kept; a timeout shorter than the grace reads the verdict already printed; the report hook runs on this
 *       path too, before the kill, and a child that exits during it is read by its real status
 *   K3  a child that printed NO verdict and does not end is a timeout with status null, never a catch; the report runs, awaited, BEFORE the kill; a report that throws does not stop
 *       the kill; a verdict printed after the limit, or an exit after it, is too late
 *   K4  a process that exited while a grandchild held its streams open is read by its real exit code (null when a signal ended it); a process that cannot start is `error`; a reader
 *       that throws or answers with anything but 0, 1 or null is `error`; a call without a limit is refused; the hang report names the descendants of the child and no other process
 *   K5  the two verdict readers read what the real children really print (a clean and a mutated run of each, run through the helper); a real child that does not end but printed its
 *       verdict is counted and named, one that printed none fails the row
 *   K6  both harnesses use the helper, pass their own reader and say so when they read a child by its verdict, and both start their child with --no-concurrent-sparkplug, before the
 *       script path (a text pin on the code line itself, which a commented copy of the call or a second unused call does not satisfy: W18 and W19; K8 and K9 are what runs them; the retired-id flag is the owner's "Yes to no concurrent sparkplug", the score harness's is "Yes, add the flag to the score harness", 2026-12-31)
 *   K7  deploy.yml and guards.yml both run this check as ONE step whose own keys are exactly if and run, with if: always(), directly under steps:, in a job with no if or
 *       continue-on-error (the block reader of check-score-claims.mjs S11, copied: that file runs when it is imported)
 *   K8  the retired-id harness on three doubles whose self-test does not end (scripts/child-verdict-doubles.mjs A, B, C): a verdict printed and no exit is CAUGHT with a NOTE; an "ok"
 *       printed and no exit is read as ok (the baseline passes, a no-op mutation stays NOT CAUGHT); nothing printed is HUNG and never a catch
 *   K9  the score harness on three doubles (D, E, F), the same three ways, ending with a clean summary that does not end: SURVIVED
 * and `--mutate`: one break per rule above, each of which must turn the row it targets red by its own assertion (Rule 90). Each mutant runs only its own row.
 *
 * NOT COVERED (Rule 91), and printed with the result:
 *  - a real runner hang, in THIS check. One real hang has been read by the helper since it landed (Repo guards run 52604977589, 2026-12-29 20:54Z: the score check's child for mutant
 *    M17 printed its red verdict and did not end; all three threads waiting, no descendants; it was read by that verdict after 13 s, where the old harness would have failed at 180 s;
 *    outbox/cc-session-2026-12-29-child-verdict.md section 10). This check runs none: the doubles' children are made to hang. The retired-id child of 2026-12-29 had also printed its
 *    verdict (a FAIL line among 582 bytes of stderr). If a child hangs BEFORE printing, this change does nothing for it: it stays a HUNG failure, and the report printed before the kill
 *    (threads, wait points) is how the cause is found.
 *  - the cause of a child that does not end (unknown).
 *  - the full-size runs of the doubles (the harnesses' own 10 and 165 mutations): outbox/child-verdict-doubles-2026-12-30.out, run once, not here.
 *  - children with descendants (neither harness's has any), and the other scripts that kill a child at a limit (listed in the session doc; not changed).
 *  - K5 is 4 real runs. K1 to K4 depend on timers (the margins are stated beside each) and on this machine starting a node child within seconds. K8 and K9 were red when the machine was busy
 *    (2026-12-29: 3 of 4 whole runs of this check at once: the hang report killed another run's child, since fixed; and the score check's own timing row S14 went red on a clean child). In
 *    scenario F, which needs a clean child, the doubles' copy of the score check no longer runs S14's body (scripts/child-verdict-doubles.mjs); K8 and K9 then held under six busy
 *    processes (3 of 3 runs of all six doubles at small size; before the change 3 of 5 runs of F failed that way). S14 is still run, and broken on purpose, by the real check.
 */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync, existsSync, unlinkSync, realpathSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import path from 'node:path';

const HERE = fileURLToPath(import.meta.url);
const SCRIPTS = path.dirname(HERE);
const ROOT = path.dirname(SCRIPTS);
const E = process.env;
// What is read (and, in --mutate, replaced by a broken copy) comes from the environment; what is RUN as a real child in K5 never does.
const HELPER = E.CHILD_VERDICT_HELPER || path.join(SCRIPTS, 'child-verdict.mjs');
const SCORE_TEXT = E.CHILD_VERDICT_SCORE || path.join(SCRIPTS, 'check-score-claims.mjs');
const RETIRED_TEXT = E.CHILD_VERDICT_RETIRED || path.join(SCRIPTS, 'mutate-check-retired-model-ids.mjs');
const DEPLOY_YML = E.CHILD_VERDICT_DEPLOY_YML || path.join(ROOT, '.github', 'workflows', 'deploy.yml');
const GUARDS_YML = E.CHILD_VERDICT_GUARDS_YML || path.join(ROOT, '.github', 'workflows', 'guards.yml');
const REAL_SCORE = path.join(SCRIPTS, 'check-score-claims.mjs');
const REAL_RETIRED = path.join(SCRIPTS, 'check-retired-model-ids.mjs');
const MODULE = path.join(ROOT, 'src', 'journalism-quality.js');
const ONLY = E.CHILD_VERDICT_ONLY ? E.CHILD_VERDICT_ONLY.split(',') : null;          // a mutant runs only the row it targets
const SCENARIO_IDS = E.CHILD_VERDICT_SCENARIOS ? E.CHILD_VERDICT_SCENARIOS.split(',') : null;

const scratch = mkdtempSync(path.join(tmpdir(), 'child-verdict-'));
const strays = [];
const cleanup = () => { for (const f of strays) { try { unlinkSync(f); } catch { /* already gone */ } } try { rmSync(scratch, { recursive: true, force: true }); } catch { /* already gone */ } };
process.on('exit', cleanup);
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { cleanup(); process.exit(130); });

const { runChild, GRACE_MS, scoreClaimsVerdict, retiredIdsVerdict, dumpProcess } = await import(pathToFileURL(HELPER).href);
const { runScenarios } = await import(pathToFileURL(path.join(SCRIPTS, 'child-verdict-doubles.mjs')).href);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const isAlive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

// A hung fake ends by itself after 8 s, so a helper that fails to kill it leaves a process for seconds, not for ever.
const HANG = 'setTimeout(() => {}, 8000);';
// A grandchild that holds the pipes open for 6 s after its parent has gone.
const GRANDCHILD = "require('child_process').spawn(process.execPath, ['-e', 'setTimeout(() => {}, 6000)'], { stdio: ['ignore', 'inherit', 'inherit'], detached: true }).unref();";
const fakeVerdict = (o, e) => (/^FAIL S\d+:/m.test(e) ? 1 : /^rows passed/m.test(o) ? 0 : null);
let serial = 0;
const fake = async (script, { timeoutMs = 3000, graceMs = 400, defaultGrace = false, onTimeout, verdictOf = fakeVerdict, env, cwd, atResolve } = {}) => {
  const pidFile = path.join(scratch, `pid-${++serial}`);
  const t0 = Date.now();
  const opts = { timeoutMs, verdictOf, onTimeout, env, cwd };
  if (!defaultGrace) opts.graceMs = graceMs;
  // A helper that never settles (a report that throws and takes the promise with it) must fail the row that asked, by its own assertion, and not leave the whole check
  // waiting on a top-level await that node ends with a warning and no FAIL line.
  let giveUp;
  const never = new Promise((resolve) => { giveUp = setTimeout(() => resolve({ how: 'never settled', status: null, signal: null, exited: false, stdout: '', stderr: '' }), timeoutMs + (opts.graceMs || GRACE_MS) + 12000); });
  const r = await Promise.race([runChild(process.execPath, ['-e', `require('fs').writeFileSync(process.argv[1], String(process.pid));${script}`, pidFile], opts), never]);
  clearTimeout(giveUp);
  const ms = Date.now() - t0;
  const snap = atResolve ? atResolve() : undefined;
  await sleep(200);
  const pid = existsSync(pidFile) ? Number(readFileSync(pidFile, 'utf8')) : null;
  return { ...r, ms, snap, alive: pid ? isAlive(pid) : null };
};

const K5_READ_BY_VERDICT = [];
const DOUBLES_RUN = [];
const ALL_ROWS = ['K1', 'K2', 'K3', 'K4', 'K5', 'K6', 'K7', 'K8', 'K9'];
const EXPECTED_ROWS = ONLY ? ALL_ROWS.filter((r) => ONLY.includes(r)) : ALL_ROWS;
const rows = [];
const check = async (id, desc, fn) => {
  if (ONLY && !ONLY.includes(id)) return;
  const errors = [];
  const t = (f) => { try { f(); } catch (e) { errors.push(String(e.message).split('\n')[0]); } };
  try { await fn(t); } catch (e) { errors.push(`threw: ${String(e.message).split('\n')[0]}`); }
  rows.push({ id, desc, ok: errors.length === 0, error: errors.slice(0, 4).join(' | ') });
};
const is = (got, want, what) => assert.deepEqual(got, want, `${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
// A process-wide handler that RECORDS what escaped (and prints it), so a defect that would end this check outside any row fails the row instead.
const watch = (event) => {
  const seen = [];
  const handler = (e) => { seen.push(e); console.error(`  (${event}: ${e && e.stack ? e.stack.split('\n').slice(0, 2).join(' | ') : e})`); };
  process.on(event, handler);
  return { seen, stop: async () => { await sleep(150); process.off(event, handler); } };
};

await check('K1', 'a child that ends is read by its real exit status; environment, working directory and timers behave', async (t) => {
  const [clean, red, disagree, early, envcwd, dflt] = await Promise.all([
    fake("console.log('rows passed'); process.exit(0);"),
    fake("console.error('FAIL S1: x'); process.exit(1);"),
    fake("console.error('FAIL S1: x'); process.exit(0);"),
    fake("console.error('FAIL S1: x'); setTimeout(() => process.exit(7), 150);", { graceMs: 3000 }),
    fake("console.log(JSON.stringify([process.env.CV_TEST, process.cwd()])); process.exit(0);", { env: { ...E, CV_TEST: 'passed' }, cwd: scratch }),
    fake("console.error('FAIL S1: x'); setTimeout(() => process.exit(4), 300);", { defaultGrace: true }),
  ]);
  t(() => is([clean.how, clean.status], ['exit', 0], 'K1 a clean child that ends'));
  t(() => is([red.how, red.status], ['exit', 1], 'K1 a red child that ends'));
  t(() => is([disagree.how, disagree.status], ['exit', 0], 'K1 a child whose exit code disagrees with its verdict is read by the exit code'));
  t(() => is([early.how, early.status], ['exit', 7], 'K1 a child that prints its verdict and ends inside the grace is an exit, not a verdict'));
  t(() => is([dflt.how, dflt.status], ['exit', 4], 'K1 a child that ends 300 ms after its verdict is an exit under the default grace'));
  t(() => is(JSON.parse(envcwd.stdout || '[]'), ['passed', realpathSync(scratch)], 'K1 the environment and the working directory reach the child'));
  t(() => assert.ok(GRACE_MS >= 3000 && GRACE_MS <= 30000, `K1 the default grace is neither a race nor a stall (${GRACE_MS} ms)`));
  // A finished run leaves no timer behind: the process that ran it ends by itself, long before the limits it was given (60 s). Once with no verdict, once with one.
  const lone = await new Promise((resolve) => {
    const t0 = Date.now();
    const code = `import { runChild } from ${JSON.stringify(pathToFileURL(HELPER).href)};
      const a = await runChild(process.execPath, ['-e', 'console.log(1)'], { timeoutMs: 60000, graceMs: 60000, verdictOf: () => null });
      const b = await runChild(process.execPath, ['-e', 'console.error("FAIL S1: x")'], { timeoutMs: 60000, graceMs: 60000, verdictOf: () => 1 });
      console.log('done ' + a.how + ' ' + b.how);`;
    const c = spawn(process.execPath, ['--input-type=module', '-e', code], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    c.stdout.on('data', (d) => { out += d; });
    const timer = setTimeout(() => c.kill('SIGKILL'), 15000);
    c.on('close', (status, signal) => { clearTimeout(timer); resolve({ status, signal, out, ms: Date.now() - t0 }); });
  });
  t(() => is([lone.out.trim(), lone.status], ['done exit exit', 0], `K1 a finished run leaves no timer behind (it ended after ${lone.ms} ms, signal ${lone.signal})`));
});

await check('K2', 'a child that printed its verdict and does not end is killed and read by that verdict', async (t) => {
  const hookOrder = [];
  let hookSaw = null;
  const exitOrder = [];
  const [red, clean, split, early, utf, hv, hex] = await Promise.all([
    fake(`console.error('FAIL S1: x'); ${HANG}`, { timeoutMs: 6000 }),
    fake(`console.log('rows passed (S1)'); ${HANG}`),
    fake(`process.stderr.write('FA'); setTimeout(() => process.stderr.write('IL S2: y\\n'), 150); ${HANG}`),
    fake(`console.error('FAIL S1: x'); ${HANG}`, { graceMs: 8000, timeoutMs: 3000 }),
    fake(`process.stderr.write('FAIL S1: '); process.stderr.write(Buffer.from([0xF0, 0x9F])); setTimeout(() => process.stderr.write(Buffer.from([0x98, 0x80, 0x0A])), 150); ${HANG}`),
    fake(`console.error('FAIL S1: x'); ${HANG}`, {
      onTimeout: async ({ child, stderr, exited, afterVerdict }) => { hookOrder.push('hook-start'); hookSaw = { stderr, exited, afterVerdict, alive: isAlive(child.pid) }; await sleep(300); hookOrder.push('hook-end'); },
      atResolve: () => hookOrder.slice(),
    }),
    fake("console.error('FAIL S1: x'); setTimeout(() => process.exit(5), 600); setTimeout(() => {}, 8000);", {
      graceMs: 300, onTimeout: async () => { exitOrder.push('hook-start'); await sleep(1200); exitOrder.push('hook-end'); },
    }),
  ]);
  t(() => is([red.how, red.status], ['verdict', 1], 'K2 a red verdict then a hang'));
  t(() => assert.ok(red.stderr.includes('FAIL S1: x'), 'K2 the output the child had written is returned'));
  t(() => assert.ok(red.ms >= 350 && red.ms < 5500, `K2 the grace is waited and the timeout is not (${red.ms} ms of a 6000 ms timeout)`));
  t(() => is(red.alive, false, 'K2 a child read by its verdict is killed'));
  t(() => is([clean.how, clean.status], ['verdict', 0], 'K2 a clean verdict then a hang is clean, not a catch'));
  t(() => is(clean.alive, false, 'K2 the clean child is killed too'));
  t(() => is([split.how, split.status], ['verdict', 1], 'K2 a verdict split across two chunks'));
  t(() => is([early.how, early.status], ['verdict', 1], 'K2 a timeout shorter than the grace reads the verdict already printed'));
  t(() => assert.ok(early.ms < 6000, `K2 that is not the 8 s grace (${early.ms} ms)`));
  t(() => assert.ok(utf.stderr.includes('FAIL S1: \u{1F600}'), `K2 a character split across two chunks is kept (got ${JSON.stringify(utf.stderr)})`));
  t(() => is([hv.how, hv.status, hv.snap], ['verdict', 1, ['hook-start', 'hook-end']], 'K2 the report runs on the verdict path, and finishes before the result comes back'));
  t(() => is([hookSaw && hookSaw.afterVerdict, hookSaw && hookSaw.exited, hookSaw && hookSaw.alive, hookSaw && hookSaw.stderr], [true, false, true, 'FAIL S1: x\n'], 'K2 the report saw a live child that had printed its verdict'));
  t(() => is([hex.how, hex.status, hex.exited], ['exit', 5, true], 'K2 a child that exits during the report is read by its real exit status, not by the verdict'));
});

await check('K3', 'a child that printed no verdict and does not end is a timeout, never a catch', async (t) => {
  const order = [];
  const saved = console.error;
  const logged = [];
  const rejections = watch('unhandledRejection');
  console.error = (...a) => { logged.push(a.join(' ')); };
  let silent, late, thrower, lateHook, exitHook;
  try {
    let seen = null;
    [silent, late, thrower, lateHook, exitHook] = await Promise.all([
      fake(`console.log('working'); ${HANG}`, {
        onTimeout: async ({ child, stdout, exited, afterVerdict }) => { order.push('hook-start'); seen = { stdout, exited, afterVerdict, alive: isAlive(child.pid) }; await sleep(600); order.push('hook-end'); },
        atResolve: () => ({ order: order.slice(), seen }),
      }),
      fake(`setTimeout(() => console.error('FAIL S1: late'), 3500); ${HANG}`, { timeoutMs: 1000 }),
      fake(`console.log('working'); ${HANG}`, { onTimeout: () => { throw new Error('boom'); } }),
      fake(`setTimeout(() => console.error('FAIL S1: late'), 1200); ${HANG}`, { timeoutMs: 1000, graceMs: 300, onTimeout: async () => { await sleep(1500); } }),
      fake(`setTimeout(() => process.exit(0), 1200); ${HANG}`, { timeoutMs: 1000, onTimeout: async () => { await sleep(1500); } }),
    ]);
  } finally { console.error = saved; }
  await rejections.stop();
  t(() => is(rejections.seen.length, 0, 'K3 a report that throws raises no unhandled rejection'));
  t(() => is([silent.how, silent.status], ['timeout', null], 'K3 no verdict, no end'));
  t(() => assert.ok(silent.ms >= 2900, `K3 the whole timeout is waited (${silent.ms} ms)`));
  t(() => is(silent.alive, false, 'K3 a child that timed out is killed'));
  t(() => is(silent.snap.order, ['hook-start', 'hook-end'], 'K3 the report finished before the result came back'));
  t(() => is([silent.snap.seen.stdout, silent.snap.seen.exited, silent.snap.seen.afterVerdict, silent.snap.seen.alive], ['working\n', false, false, true], 'K3 the report saw the child alive, with what it had written'));
  t(() => is([late.how, late.status, late.stderr], ['timeout', null, ''], 'K3 a verdict printed after the timeout is too late'));
  t(() => is([thrower.how, thrower.status, thrower.alive], ['timeout', null, false], 'K3 a report that throws does not stop the kill'));
  t(() => assert.ok(logged.some((l) => /onTimeout report failed \(boom\)/.test(l)), `K3 a report that throws says so (logged: ${JSON.stringify(logged)})`));
  t(() => is([lateHook.how, lateHook.status], ['timeout', null], 'K3 a verdict printed during the report is too late'));
  t(() => is([exitHook.how, exitHook.status], ['timeout', null], 'K3 a child that exits during the report is still a timeout'));
});

await check('K4', 'a process that exited with a stream open, a signal, a start that fails and a reader that misbehaves', async (t) => {
  const uncaught = watch('uncaughtException');
  const [gc, gcCode, sigkilled, missing, thrower, badValue] = await Promise.all([
    fake(`${GRANDCHILD} console.error('FAIL S1: z'); process.exit(1);`),
    fake(`${GRANDCHILD} console.error('FAIL S1: z'); process.exit(3);`),
    fake(`${GRANDCHILD} console.log('rows passed'); process.kill(process.pid, 'SIGKILL');`),
    runChild('/nonexistent/child-verdict-test-command', [], { timeoutMs: 2000, graceMs: 400, verdictOf: fakeVerdict }),
    fake("console.log('x'); setTimeout(() => {}, 8000);", { verdictOf: () => { throw new Error('reader boom'); } }),
    fake("console.log('x'); setTimeout(() => {}, 8000);", { verdictOf: () => undefined }),
  ]);
  let refused = null;
  try { await runChild(process.execPath, ['-e', '0'], { verdictOf: fakeVerdict }); } catch (e) { refused = e; }
  // The report names the processes that descend from a hung child, children and their children, and no other: a bystander that runs the same command line is left out
  // (the harnesses kill what the report names; an earlier version matched command lines and two runs at once killed each other's children).
  const treeJs = path.join(scratch, 'child-verdict-tree.js');
  const treeOut = path.join(scratch, 'tree-pids');
  writeFileSync(treeJs, `const { spawn } = require('child_process'); const fs = require('fs');
const [role, out] = process.argv.slice(2);
if (role === 'leaf') setTimeout(() => {}, 8000);
else { const c = spawn(process.execPath, [${JSON.stringify(treeJs)}, role === 'top' ? 'mid' : 'leaf', out], { stdio: 'ignore' }); if (role === 'mid') fs.writeFileSync(out, process.pid + ' ' + c.pid); setTimeout(() => {}, 8000); }`);
  const bystander = spawn(process.execPath, [treeJs, 'leaf', treeOut], { stdio: 'ignore' });
  const top = spawn(process.execPath, [treeJs, 'top', treeOut], { stdio: 'ignore' });
  let tree = null, treeAlive = null;
  try {
    for (let i = 0; i < 100 && !existsSync(treeOut); i++) await sleep(50);
    const [mid, leaf] = existsSync(treeOut) ? readFileSync(treeOut, 'utf8').split(' ').map(Number) : [null, null];
    tree = { mid, leaf, named: dumpProcess({ pid: top.pid }).others.map((c) => c.pid).sort((x, y) => x - y), bystander: bystander.pid };
    treeAlive = isAlive(bystander.pid);
    for (const pid of [mid, leaf].filter(Boolean)) { try { process.kill(pid, 'SIGKILL'); } catch { /* ended meanwhile */ } }
  } finally { top.kill('SIGKILL'); bystander.kill('SIGKILL'); }
  await uncaught.stop();
  t(() => assert.ok(tree && tree.mid && tree.leaf, 'K4 dumpProcess names the descendants of the child and nothing else: the test tree did not start'));
  if (tree && tree.mid && tree.leaf) t(() => is(tree.named, [tree.mid, tree.leaf].sort((x, y) => x - y), 'K4 dumpProcess names the descendants of the child and nothing else (its child and its grandchild, not the bystander that runs the same command)'));
  t(() => is(treeAlive, true, 'K4 dumpProcess names the descendants of the child and nothing else: the bystander was not touched'));
  t(() => is(uncaught.seen.length, 0, 'K4 no call here raises an uncaught error'));
  t(() => is([gc.how, gc.status, gc.exited], ['exit', 1, true], 'K4 exited, stream open, verdict printed'));
  t(() => assert.ok(gc.ms < 5000, `K4 it does not wait for the grandchild (${gc.ms} ms of a 6000 ms hold)`));
  t(() => is([gcCode.how, gcCode.status, gcCode.exited], ['exit', 3, true], 'K4 the real exit code wins over the verdict when the process has exited'));
  t(() => is([sigkilled.how, sigkilled.status, sigkilled.signal], ['exit', null, 'SIGKILL'], 'K4 a process ended by a signal has no status, whatever it printed'));
  t(() => is([missing.how, missing.status, missing.exited], ['error', null, false], 'K4 a command that does not exist is an error'));
  t(() => assert.ok(missing.error && missing.error.code === 'ENOENT', 'K4 the error is returned'));
  t(() => is([thrower.how, thrower.status, thrower.alive], ['error', null, false], 'K4 a reader that throws ends the run as an error and the child is killed'));
  t(() => assert.ok(thrower.error && /reader boom/.test(thrower.error.message), 'K4 the reader\'s error is returned'));
  t(() => is([badValue.how, badValue.status, badValue.alive], ['error', null, false], 'K4 a reader that answers with anything but 0, 1 or null is an error'));
  t(() => assert.ok(refused instanceof TypeError, 'K4 a call without a limit is refused'));
});

await check('K5', 'the verdict readers read what the real children really print', async (t) => {
  const mutatedModule = path.join(ROOT, 'src', `.mutant-child-verdict-${process.pid}.js`);
  const modText = readFileSync(MODULE, 'utf8');
  const anchor = 'export const SCORE_WINDOW = 4;';
  assert.equal(modText.split(anchor).length - 1, 1, `K5 anchor must appear once: ${anchor}`);
  writeFileSync(mutatedModule, modText.replace(anchor, 'export const SCORE_WINDOW = 0;'), 'utf8');
  strays.push(mutatedModule);
  const retiredText = readFileSync(REAL_RETIRED, 'utf8');
  const retiredAnchor = 'if (line.includes(r.id)) hits.push(';
  assert.equal(retiredText.split(retiredAnchor).length - 1, 1, `K5 anchor must appear once: ${retiredAnchor}`);
  const mutatedRetired = path.join(scratch, 'retired-mutant.mjs');
  writeFileSync(mutatedRetired, retiredText.replace(retiredAnchor, 'if (false) hits.push('), 'utf8');
  // Through the helper, as the harnesses run them, so that a real child that does not end (the thing this change exists for) is read and named here and does not turn this
  // step red; one that printed nothing and does not end still does. The real score check carries absolute timing budgets (S14): under 16 children at once it went red on a
  // clean tree (measured 2026-12-29: 3 of 4 runs of this check at once), so its two runs go one after the other, beside the two cheap self-tests.
  const go = (args, env, verdictOf) => runChild(process.execPath, args, { env: { ...E, ...env }, cwd: ROOT, timeoutMs: 240000, verdictOf });
  const retiredRuns = Promise.all([go([REAL_RETIRED, '--self-test'], {}, retiredIdsVerdict), go([mutatedRetired, '--self-test'], {}, retiredIdsVerdict)]);
  const sClean = await go([REAL_SCORE], {}, scoreClaimsVerdict);
  const sRed = await go([REAL_SCORE], { SCORE_CLAIMS_MODULE: mutatedModule }, scoreClaimsVerdict);
  const [rClean, rRed] = await retiredRuns;
  const readByVerdict = [];
  for (const [name, r, reader, want] of [['the score check, clean', sClean, scoreClaimsVerdict, 0], ['the score check on a mutated module', sRed, scoreClaimsVerdict, 1],
    ['the retired-id self-test, clean', rClean, retiredIdsVerdict, 0], ['the retired-id self-test on a mutated copy', rRed, retiredIdsVerdict, 1]]) {
    t(() => is(reader(r.stdout, r.stderr), want, `K5 ${name}: the reader's verdict`));
    if (r.how === 'exit') t(() => is(r.status, want, `K5 ${name}: the exit status`));
    else if (r.how === 'verdict') readByVerdict.push(name);
    else t(() => assert.fail(`K5 ${name}: the child did not end and printed no verdict (${r.how})`));
  }
  K5_READ_BY_VERDICT.push(...readByVerdict);
  t(() => is([scoreClaimsVerdict('', ''), retiredIdsVerdict('', '')], [null, null], 'K5 nothing printed is no verdict'));
  t(() => is([scoreClaimsVerdict('  S9 coverage: 19 real sentences', ''), retiredIdsVerdict('baseline: the self-test passes', '')], [null, null], 'K5 progress lines are no verdict'));
});

await check('K6', 'both harnesses use the helper, pass their own reader and say when they read a child by its verdict', async (t) => {
  const score = readFileSync(SCORE_TEXT, 'utf8'), retired = readFileSync(RETIRED_TEXT, 'utf8');
  t(() => assert.ok(/^import \{[^}]*\brunChild\b[^}]*\bscoreClaimsVerdict\b[^}]*\} from '\.\/child-verdict\.mjs';/m.test(score), 'K6 check-score-claims.mjs imports runChild and scoreClaimsVerdict'));
  t(() => assert.ok(/runChild\(process\.execPath, \[[^\]\n]*\bHERE\b[^\]\n]*\][^\n]*verdictOf: scoreClaimsVerdict/.test(score), 'K6 check-score-claims.mjs reads a child with scoreClaimsVerdict'));
  t(() => assert.ok(/\.how === 'verdict'/.test(score) && /NOTE/.test(score), 'K6 check-score-claims.mjs says when it read a child by its verdict'));
  t(() => assert.ok(/^if \(caught !== MUTATIONS\.length\) process\.exitCode = 1;$/m.test(score), 'K6 check-score-claims.mjs ends a red --mutate run by setting the exit code, not by process.exit (which drops queued stderr)'));
  t(() => assert.ok(/^import \{[^}]*\brunChild\b[^}]*\bretiredIdsVerdict\b[^}]*\} from '\.\/child-verdict\.mjs'/m.test(retired), 'K6 mutate-check-retired-model-ids.mjs imports runChild and retiredIdsVerdict'));
  t(() => assert.ok(/runChild\(process\.execPath[^\n]*verdictOf: retiredIdsVerdict/.test(retired), 'K6 mutate-check-retired-model-ids.mjs reads a child with retiredIdsVerdict'));
  t(() => assert.ok(/\.how === 'verdict'/.test(retired) && /NOTE/.test(retired), 'K6 mutate-check-retired-model-ids.mjs says when it read a child by its verdict'));
  t(() => assert.ok(/^[ \t]*const r = await runChild\(process\.execPath, \['--no-concurrent-sparkplug', '--report-on-signal'[^\n]*verdictOf: retiredIdsVerdict/m.test(retired), 'K6 mutate-check-retired-model-ids.mjs puts --no-concurrent-sparkplug first in its child argv (owner, 2026-12-31: "Yes to no concurrent sparkplug"; docs/CC-CMD-2026-12-31-retired-harness-child-flag.md counts the hang by it)'));
  t(() => assert.ok(/^const runJob = \(job\) => runChild\(process\.execPath, \['--no-concurrent-sparkplug', HERE\][^\n]*verdictOf: scoreClaimsVerdict/m.test(score), 'K6 check-score-claims.mjs puts --no-concurrent-sparkplug first in its child argv, before the script path (owner, 2026-12-31: "Yes, add the flag to the score harness"; a flag after the path is an argument of the script and does nothing; docs/CC-CMD-2026-12-31-retired-harness-child-flag.md counts the hang by the verdict)'));
});

// ── K7: the block reader of scripts/check-score-claims.mjs S11, by this step's name ──
const STEP = 'node scripts/check-child-verdict.mjs && node scripts/check-child-verdict.mjs --mutate';
const STEP_NAME = 'A child that printed its verdict and does not end is read by that verdict, and the check can fail';
const indentOf = (l) => l.match(/^\s*/)[0].length;
const isBlank = (l) => l.trim() === '' || l.trim().startsWith('#');
const stepFacts = (yml) => {
  const lines = yml.split('\n');
  const at = lines.findIndex((l) => l.trimStart().startsWith(`- name: ${STEP_NAME}`));
  if (at < 0) return null;
  const dash = indentOf(lines[at]);
  let end = at + 1;
  while (end < lines.length && !(lines[end].trim() !== '' && indentOf(lines[end]) <= dash)) end++;
  const body = lines.slice(at + 1, end).filter((l) => !isBlank(l));
  const own = body.filter((l) => indentOf(l) === dash + 2).map((l) => l.trim());
  let up = at - 1;
  while (up >= 0 && (isBlank(lines[up]) || indentOf(lines[up]) >= dash)) up--;
  const parent = up >= 0 ? lines[up].trim() : '';
  let job = up - 1;
  const stepsIndent = up >= 0 ? indentOf(lines[up]) : 0;
  while (job >= 0 && (isBlank(lines[job]) || indentOf(lines[job]) >= stepsIndent)) job--;
  const jobKeys = [];
  if (job >= 0) {
    const jobIndent = indentOf(lines[job]);
    for (let k = job + 1; k < lines.length && (isBlank(lines[k]) || indentOf(lines[k]) > jobIndent); k++) if (!isBlank(lines[k]) && indentOf(lines[k]) === jobIndent + 2) jobKeys.push(lines[k].trim().split(':')[0]);
  }
  return { own, keys: own.map((l) => l.split(':')[0]), parent, jobKeys };
};
await check('K7', 'deploy.yml and guards.yml each hold one step that runs this check and its mutants under if: always()', async (t) => {
  for (const [name, file] of [['deploy.yml', DEPLOY_YML], ['guards.yml', GUARDS_YML]]) {
    const yml = readFileSync(file, 'utf8');
    const facts = stepFacts(yml);
    t(() => assert.ok(facts, `K7 workflow: ${name} has no step named "${STEP_NAME}"`));
    if (!facts) continue;
    t(() => assert.equal(yml.split(`- name: ${STEP_NAME}`).length - 1, 1, `K7 workflow: ${name} must hold the step once`));
    t(() => assert.deepEqual(facts.own.filter((l) => l.startsWith('run:')), [`run: ${STEP}`], `K7 workflow: ${name} step must run exactly "${STEP}"`));
    t(() => assert.ok(facts.own.includes('if: always()'), `K7 workflow: ${name} step must carry "if: always()" at its own level (rule D1 of scripts/check-doc-checks-always-run.py)`));
    t(() => assert.deepEqual(facts.keys, ['if', 'run'], `K7 workflow: ${name} step must hold exactly the keys "if" and "run", got ${JSON.stringify(facts.keys)}`));
    t(() => assert.equal(facts.parent, 'steps:', `K7 workflow: ${name} step must sit directly under "steps:", got "${facts.parent}"`));
    t(() => assert.ok(!facts.jobKeys.includes('if') && !facts.jobKeys.includes('continue-on-error'), `K7 workflow: ${name} job must carry no "if" or "continue-on-error", got ${JSON.stringify(facts.jobKeys)}`));
  }
});

const doublesRow = (row, ids) => async (t) => {
  const run = ids.filter((id) => !SCENARIO_IDS || SCENARIO_IDS.includes(id));
  const results = await runScenarios({ ids: run, full: false });
  t(() => is(results.map((r) => r.id), run, `${row} the scenarios that ran`));
  for (const r of results) for (const [ok, what] of r.checks) if (!ok) t(() => assert.fail(`${row} scenario ${r.id} (${r.what}): ${what}`));
  DOUBLES_RUN.push(...results.map((r) => `${r.id}${r.ok ? '' : ' FAILED'}`));
};
await check('K8', 'the retired-id harness reads a self-test that does not end (doubles A, B, C)', doublesRow('K8', ['A', 'B', 'C']));
await check('K9', 'the score harness reads a child that does not end (doubles D, E, F)', doublesRow('K9', ['D', 'E', 'F']));

assert.deepEqual(rows.map((r) => r.id), EXPECTED_ROWS, `rows run: ${rows.map((r) => r.id)} (expected ${EXPECTED_ROWS})`);
const failed = rows.filter((r) => !r.ok);
for (const r of failed) console.error(`FAIL ${r.id}: ${r.desc} — ${r.error}`);
if (failed.length) process.exit(1);
if (!process.argv.includes('--mutate')) {
  console.log(`check-child-verdict: ${rows.length} of ${EXPECTED_ROWS.length} rows passed (${rows.map((r) => r.id).join(' ')})`);
  if (!ONLY) {
    console.log(`  covers: the helper on fake children (K1-K4); both readers on 4 real children (K5; ${K5_READ_BY_VERDICT.length} of 4 read by their verdict${K5_READ_BY_VERDICT.length ? `: ${K5_READ_BY_VERDICT.join('; ')}` : ''}); both harnesses' text (K6) and on ${DOUBLES_RUN.length} doubles (${DOUBLES_RUN.join(' ')}; small size); both workflow steps (K7)`);
    console.log('  NOT COVERED: a real runner hang in this check (the doubles make children hang; the one real hang read so far is in the session doc, section 10); the cause of one; the full-size doubles (outbox/child-verdict-doubles-2026-12-30.out); children with descendants in the harnesses; K8 and K9 on a machine busier than six spinning processes on 4 cores; the other scripts that kill a child at a limit');
  }
  process.exit(0);
}

// ── Mutation checks (Rule 90): each break goes into a copy, the anchor must appear exactly once, and the row it targets must go red by its own assertion ──
const STEP_TEXT = `      - name: ${STEP_NAME}\n        if: always()\n        run: ${STEP}`;
const M = [
  // [name, target, anchor, replacement, row, message, scenarios]
  ['H1 the grace is never started', 'helper', '        graceTimer = setTimeout(settle, graceMs);\n', '', 'K2', 'K2 the grace is waited and the timeout is not'],
  ['H2 the verdict wins over the real exit code', 'helper', "else if (exited) finish({ how: 'exit', status: exit.code, signal: exit.signal, exited });", "else if (exited) finish({ how: 'exit', status: verdict, signal: exit.signal, exited });", 'K4', 'K4 the real exit code wins'],
  ['H3 a clean verdict is read as red', 'helper', "else finish({ how: 'verdict', status: verdict, signal: null, exited });", "else finish({ how: 'verdict', status: 1, signal: null, exited });", 'K2', 'K2 a clean verdict then a hang is clean'],
  ['H4 a child is not killed', 'helper', "      try { child.kill('SIGKILL'); } catch { /* already gone */ }\n", '', 'K2', 'K2 a child read by its verdict is killed'],
  ['H5 a printed verdict is not remembered at the grace', 'helper', 'const afterVerdict = verdict !== null;', 'const afterVerdict = false;', 'K2', 'K2 a red verdict then a hang'],
  ['H6 a timeout has a status', 'helper', "if (!afterVerdict) finish({ how: 'timeout', status: null, signal: null, exited });", "if (!afterVerdict) finish({ how: 'timeout', status: 1, signal: null, exited });", 'K3', 'K3 no verdict, no end'],
  ['H7 the report is not awaited', 'helper', 'if (onTimeout) await onTimeout(', 'if (onTimeout) onTimeout(', 'K3', 'K3 the report finished before the result came back'],
  ['H8 stderr is not shown to the verdict reader', 'helper', 'v = verdictOf(stdout, stderr);', "v = verdictOf(stdout, '');", 'K2', 'K2 a red verdict then a hang'],
  ['H9 the grace is zero', 'helper', 'graceTimer = setTimeout(settle, graceMs);', 'graceTimer = setTimeout(settle, 0);', 'K1', 'K1 a child that prints its verdict and ends inside the grace'],
  ['H10 a spawn error is not handled', 'helper', "    child.on('error', (error) => finish({ how: 'error', status: null, signal: null, exited: false, error }));\n", '', 'K4', 'K4 a command that does not exist'],
  ['H11 a process that exited is reported as not exited', 'helper', "else if (exited) finish({ how: 'exit', status: exit.code, signal: exit.signal, exited });", "else if (exited) finish({ how: 'exit', status: exit.code, signal: exit.signal, exited: false });", 'K4', 'K4 exited, stream open, verdict printed'],
  ['H12 a read verdict is reported as an exit', 'helper', "else finish({ how: 'verdict', status: verdict, signal: null, exited });", "else finish({ how: 'exit', status: verdict, signal: null, exited });", 'K2', 'K2 a red verdict then a hang'],
  ['H13 the output is not decoded as text', 'helper', "    child.stderr.setEncoding('utf8');\n", '', 'K2', 'K2 a character split across two chunks is kept'],
  ['H14 a report that throws stops the harness', 'helper', "console.error(`child-verdict: the onTimeout report failed (${e && e.message}); the child is killed all the same`);", 'throw e;', 'K3', 'K3 a report that throws'],
  ['H15 the exit of a process is not noticed', 'helper', "    child.on('exit', (code, signal) => { exit = { code, signal }; });\n", '', 'K4', 'K4 exited, stream open, verdict printed'],
  ['H16 a timeout leaves the child alive', 'helper', "      kill();\n      const exited = exit !== null;\n", "      const exited = exit !== null;\n", 'K3', 'K3 a child that timed out is killed'],
  ['H17 a verdict printed during the report counts', 'helper', "if (!afterVerdict) finish({ how: 'timeout'", "if (verdict === null) finish({ how: 'timeout'", 'K3', 'K3 a verdict printed during the report is too late'],
  ['H18 an exit during the report counts', 'helper', "child.on('close', (code, signal) => { if (!expired) finish(", "child.on('close', (code, signal) => { if (true) finish(", 'K3', 'K3 a child that exits during the report is still a timeout'],
  ['H19 the default grace is a race', 'helper', 'export const GRACE_MS = 10000;', 'export const GRACE_MS = 5;', 'K1', 'K1 the default grace is neither a race nor a stall'],
  ['H20 the default grace is a stall', 'helper', 'export const GRACE_MS = 10000;', 'export const GRACE_MS = 1000000000;', 'K1', 'K1 the default grace is neither a race nor a stall'],
  ['H21 the environment does not reach the child', 'helper', 'spawn(command, args, { env, cwd,', 'spawn(command, args, { cwd,', 'K1', 'K1 the environment and the working directory reach the child'],
  ['H22 the working directory does not reach the child', 'helper', 'spawn(command, args, { env, cwd,', 'spawn(command, args, { env,', 'K1', 'K1 the environment and the working directory reach the child'],
  ['H23 the limit timer is not cleared', 'helper', '      clearTimeout(timer);\n      clearTimeout(graceTimer);\n', '      clearTimeout(graceTimer);\n', 'K1', 'K1 a finished run leaves no timer behind'],
  ['H24 the grace timer is not cleared', 'helper', '      clearTimeout(timer);\n      clearTimeout(graceTimer);\n', '      clearTimeout(timer);\n', 'K1', 'K1 a finished run leaves no timer behind'],
  ['H25 a reader that throws crashes the harness', 'helper', "finish({ how: 'error', status: null, signal: null, exited: exit !== null, error });", 'throw error;', 'K4', 'K4 no call here raises an uncaught error'],
  ['H26 a reader\'s answer is not checked', 'helper', "        if (v !== 0 && v !== 1 && v !== null) throw new TypeError(`verdictOf must return 0, 1 or null, got ${JSON.stringify(v)}`);\n", '', 'K4', 'K4 a reader that answers with anything but 0, 1 or null is an error'],
  ['H27 a call without a limit is accepted', 'helper', "if (!(timeoutMs > 0) || !(graceMs > 0) || typeof verdictOf !== 'function') {", 'if (false) {', 'K4', 'K4 a call without a limit is refused'],
  ['H28 a signal-ended process takes the verdict as its status', 'helper', 'status: exit.code, signal: exit.signal, exited });\n      else finish', 'status: exit.code ?? verdict, signal: exit.signal, exited });\n      else finish', 'K4', 'K4 a process ended by a signal has no status'],
  ['H29 the report names every node process', 'helper', 'if (Number(stateOf(c.stat)[1]) === parent && !found.includes(c))', "if (c.cmd.includes('node') && !found.includes(c))", 'K4', 'K4 dumpProcess names the descendants of the child and nothing else'],
  ['H30 the report names the children and not their children', 'helper', '{ found.push(c); queue.push(c.pid); }', '{ found.push(c); }', 'K4', 'K4 dumpProcess names the descendants of the child and nothing else'],
  ['H31 the report names a process by its command line', 'helper', 'if (Number(stateOf(c.stat)[1]) === parent && !found.includes(c))', "if ((Number(stateOf(c.stat)[1]) === parent || c.cmd.includes('child-verdict-tree.js')) && !found.includes(c))", 'K4', 'K4 dumpProcess names the descendants of the child and nothing else'],
  ['H32 the reader sees only the last chunk of stderr', 'helper', "child.stderr.on('data', (d) => { stderr += d; seen(); });", "child.stderr.on('data', (d) => { stderr = d; seen(); });", 'K2', 'K2 a verdict split across two chunks'],
  ['V1 the score verdict looks for another marker', 'helper', '/^FAIL S\\d+:/m.test(stderr) ? 1 :', '/^FAILED S\\d+:/m.test(stderr) ? 1 :', 'K5', 'K5 the score check on a mutated module'],
  ['V2 the clean score verdict looks for another line', 'helper', '/^check-score-claims: \\d+ of \\d+ rows passed/m.test(stdout) ? 0 : null', '/^check-score-claims: \\d+ of \\d+ rows ok/m.test(stdout) ? 0 : null', 'K5', 'K5 the score check, clean'],
  ['V3 the retired-id verdict looks for another marker', 'helper', '/^FAIL /m.test(stderr) ? 1 :', '/^FAILED /m.test(stderr) ? 1 :', 'K5', 'K5 the retired-id self-test on a mutated copy'],
  ['V4 the clean retired-id verdict looks for another line', 'helper', '/^check-retired-model-ids self-test: ok/m.test(stdout) ? 0 : null', '/^check-retired-model-ids self-test: fine/m.test(stdout) ? 0 : null', 'K5', 'K5 the retired-id self-test, clean'],
  ['V5 any progress line is a clean verdict', 'helper', '/^check-score-claims: \\d+ of \\d+ rows passed/m.test(stdout) ? 0 : null', '/S\\d+ coverage/m.test(stdout) ? 0 : null', 'K5', 'K5 progress lines are no verdict'],
  ['W1 the score harness passes no reader', 'score', 'verdictOf: scoreClaimsVerdict', 'verdictOf: () => null', 'K6', 'K6 check-score-claims.mjs reads a child with scoreClaimsVerdict'],
  ['W2 the retired-id harness passes no reader', 'retired', 'verdictOf: retiredIdsVerdict', 'verdictOf: () => null', 'K6', 'K6 mutate-check-retired-model-ids.mjs reads a child with retiredIdsVerdict'],
  ['W3 the score harness does not say it read a child by its verdict', 'score', ".how === 'verdict'", ".how === 'never'", 'K6', 'K6 check-score-claims.mjs says when it read a child by its verdict'],
  ['W4 the retired-id harness does not say it read a child by its verdict', 'retired', ".how === 'verdict'", ".how === 'never'", 'K6', 'K6 mutate-check-retired-model-ids.mjs says when it read a child by its verdict'],
  ['W13 the score harness ends a red run with process.exit, which drops queued stderr', 'score', 'if (caught !== MUTATIONS.length) process.exitCode = 1;', 'if (caught !== MUTATIONS.length) process.exit(1);', 'K6', 'K6 check-score-claims.mjs ends a red --mutate run by setting the exit code'],
  ["W14 the retired-id harness's child carries no flag", 'retired', "runChild(process.execPath, ['--no-concurrent-sparkplug', '--report-on-signal'", "runChild(process.execPath, ['--report-on-signal'", 'K6', 'K6 mutate-check-retired-model-ids.mjs puts --no-concurrent-sparkplug first'],
  ['W15 the retired-id harness puts the flag after the report flag', 'retired', "['--no-concurrent-sparkplug', '--report-on-signal', ", "['--report-on-signal', '--no-concurrent-sparkplug', ", 'K6', 'K6 mutate-check-retired-model-ids.mjs puts --no-concurrent-sparkplug first'],
  ["W16 the score harness's child carries no flag", 'score', "runChild(process.execPath, ['--no-concurrent-sparkplug', HERE]", 'runChild(process.execPath, [HERE]', 'K6', 'K6 check-score-claims.mjs puts --no-concurrent-sparkplug first'],
  ['W17 the score harness puts the flag after the script path, where it is an argument of the script and does nothing', 'score', "['--no-concurrent-sparkplug', HERE]", "[HERE, '--no-concurrent-sparkplug']", 'K6', 'K6 check-score-claims.mjs puts --no-concurrent-sparkplug first'],
  ["W18 the retired-id harness's real call has no flag and a commented copy of the flagged call is left above it (a text pin that reads comments is satisfied)", 'retired', "  const r = await runChild(process.execPath, ['--no-concurrent-sparkplug', '--report-on-signal',", "  // const r = await runChild(process.execPath, ['--no-concurrent-sparkplug', '--report-on-signal', 'x'], { verdictOf: retiredIdsVerdict })\n  const r = await runChild(process.execPath, ['--report-on-signal',", 'K6', 'K6 mutate-check-retired-model-ids.mjs puts --no-concurrent-sparkplug first'],
  ["W19 the score harness's real call has no flag and a commented copy of the flagged call is left above it", 'score', "const runJob = (job) => runChild(process.execPath, ['--no-concurrent-sparkplug', HERE],", "// const runJob = (job) => runChild(process.execPath, ['--no-concurrent-sparkplug', HERE], { verdictOf: scoreClaimsVerdict })\nconst runJob = (job) => runChild(process.execPath, [HERE],", 'K6', 'K6 check-score-claims.mjs puts --no-concurrent-sparkplug first'],
  ['W5 the retired-id harness reads a hung ok as red', 'retired', "return r.status === 0 ? 'pass' : 'red'", "return 'red'", 'K8', 'K8 scenario B', ['B']],
  ['W6 the retired-id harness does not count what it read by verdict', 'retired', '    byVerdict.push(label)\n', '', 'K8', 'K8 scenario A', ['A']],
  ['W7 the retired-id harness passes no report hook', 'retired', 'onTimeout: diagnose(folder, file, label)', 'onTimeout: undefined', 'K8', 'K8 scenario A', ['A']],
  ['W8 the retired-id harness counts a hang with no verdict as caught', 'retired', "  if (r.how === 'error') console.log(`  ERROR ${label} (${name}): could not be started or read: ${r.error && r.error.message}`)\n  return 'error'", "  if (r.how === 'error') console.log(`  ERROR ${label} (${name}): could not be started or read: ${r.error && r.error.message}`)\n  return 'red'", 'K8', 'K8 scenario C', ['C']],
  ['W9 the score harness does not report a survivor read by its verdict', 'score', 'if (status === 0) { console.error(`MUTANT SURVIVED: ${job.name}`); process.exitCode = 1; continue; }', 'if (false) { continue; }', 'K9', 'K9 scenario F', ['F']],
  ['W10 the score harness does not fail a hang with no verdict', 'score', "if (r.how === 'timeout') {", 'if (false) {', 'K9', 'K9 scenario E', ['E']],
  ['W11 the score harness does not count what it read by verdict', 'score', '    readByVerdict.push(job.name);\n', '', 'K9', 'K9 scenario D', ['D']],
  ['W12 the score harness passes no report hook', 'score', 'onTimeout: hangDump(job)', 'onTimeout: undefined', 'K9', 'K9 scenario D', ['D']],
  ['Y1 deploy.yml does not run the check', 'deploy', STEP, 'true', 'K7', 'K7 workflow: deploy.yml'],
  ['Y2 guards.yml does not run the mutants', 'guards', STEP, 'node scripts/check-child-verdict.mjs', 'K7', 'K7 workflow: guards.yml'],
  ['Y3 guards.yml runs the check without if: always()', 'guards', '        if: always()\n        run: ' + STEP, '        run: ' + STEP, 'K7', 'K7 workflow: guards.yml step must carry "if: always()"'],
  ['Y4 deploy.yml keeps the command only in a comment', 'deploy', '        run: ' + STEP + '\n', '        run: true # ' + STEP + '\n', 'K7', 'K7 workflow: deploy.yml step must run exactly'],
  ['Y5 guards.yml renames the step', 'guards', '- name: ' + STEP_NAME, '- name: A child is checked', 'K7', 'K7 workflow: guards.yml has no step named'],
  ['Y6 guards.yml step does not fail the job', 'guards', '        if: always()\n        run: ' + STEP, '        if: always()\n        continue-on-error: true\n        run: ' + STEP, 'K7', 'K7 workflow: guards.yml step must hold exactly the keys'],
  ['Y7 deploy.yml step has a map after its run line', 'deploy', '        run: ' + STEP + '\n', '        run: ' + STEP + '\n        env:\n          CI_NOTE: x\n', 'K7', 'K7 workflow: deploy.yml step must hold exactly the keys'],
  ['Y8 guards.yml step runs under a shell that does nothing', 'guards', '        if: always()\n        run: ' + STEP, '        if: always()\n        shell: bash -c "true" {0}\n        run: ' + STEP, 'K7', 'K7 workflow: guards.yml step must hold exactly the keys'],
  ['Y9 deploy.yml job does not fail on a red step', 'deploy', '  deploy:\n    runs-on: ubuntu-latest\n    steps:', '  deploy:\n    continue-on-error: true\n    runs-on: ubuntu-latest\n    steps:', 'K7', 'K7 workflow: deploy.yml job must carry no "if" or "continue-on-error"'],
  ['Y10 guards.yml job is off', 'guards', '  guards:\n    runs-on: ubuntu-latest\n    steps:', '  guards:\n    if: false\n    runs-on: ubuntu-latest\n    steps:', 'K7', 'K7 workflow: guards.yml job must carry no "if"'],
  ['Y11 deploy.yml step is text inside another step', 'deploy', STEP_TEXT, `      - name: Wrapper\n        run: |\n          - name: ${STEP_NAME}\n            if: always()\n            run: ${STEP}`, 'K7', 'K7 workflow: deploy.yml step must sit directly under'],
];
const TARGETS = { helper: [HELPER, 'CHILD_VERDICT_HELPER'], score: [SCORE_TEXT, 'CHILD_VERDICT_SCORE'], retired: [RETIRED_TEXT, 'CHILD_VERDICT_RETIRED'], deploy: [DEPLOY_YML, 'CHILD_VERDICT_DEPLOY_YML'], guards: [GUARDS_YML, 'CHILD_VERDICT_GUARDS_YML'] };
const jobs = M.map(([name, target, from, to, row, message, scenarios], idx) => {
  const [file, envName] = TARGETS[target];
  const text = readFileSync(file, 'utf8');
  const occurrences = text.split(from).length - 1;
  assert.equal(occurrences, 1, `mutation anchor must appear once (found ${occurrences}): ${name}`);
  const mutated = text.replace(from, () => to);
  assert.notEqual(mutated, text, `mutation was not applied: ${name}`);
  const tmp = path.join(scratch, `${target}-${idx}${path.extname(file)}`);
  writeFileSync(tmp, mutated, 'utf8');
  return { name, row, message, envName, tmp, scenarios };
});
// Each mutant runs only its own row, as a child read like every other child of this repository's harnesses: by its verdict when it does not end.
const mutantVerdict = (stdout, stderr) => (/^FAIL K\d+:/m.test(stderr) ? 1 : /^check-child-verdict: \d+ of \d+ rows passed/m.test(stdout) ? 0 : null);
const JOB_TIMEOUT_MS = 600000;
const runJob = (job) => runChild(process.execPath, [HERE], {
  env: { ...E, [job.envName]: job.tmp, CHILD_VERDICT_ONLY: job.row, ...(job.scenarios ? { CHILD_VERDICT_SCENARIOS: job.scenarios.join(',') } : {}) },
  timeoutMs: JOB_TIMEOUT_MS, verdictOf: mutantVerdict,
}).then((r) => ({ job, ...r }));
const results = [];
// The rows that run the two harnesses on doubles (K8, K9) go one at a time, after the rest: each starts several processes and waits on timers of its own, so two beside each other
// only make the machine busier (scenario F's copy of the score check does not time itself, see scripts/child-verdict-doubles.mjs). Everything else runs two at a time.
const pool = async (indexes, width) => {
  let next = 0;
  const worker = async () => { for (;;) { const n = next++; if (n >= indexes.length) return; const i = indexes[n]; results[i] = await runJob(jobs[i]); } };
  await Promise.all(Array.from({ length: width }, worker));
};
const doubleRow = (j) => j.row === 'K8' || j.row === 'K9';
await pool(jobs.map((_, i) => i).filter((i) => !doubleRow(jobs[i])), 2);
await pool(jobs.map((_, i) => i).filter((i) => doubleRow(jobs[i])), 1);
let caught = 0;
const readByVerdict = [];
for (const r of results) {
  const { job, status, stderr } = r;
  if (r.how === 'timeout') { console.error(`MUTANT HUNG (killed at ${JOB_TIMEOUT_MS} ms, no verdict printed): ${job.name}`); process.exitCode = 1; continue; }
  if (r.how === 'error') { console.error(`MUTANT COULD NOT BE RUN: ${job.name} (${r.error && r.error.message})`); process.exitCode = 1; continue; }
  if (r.how === 'verdict') { readByVerdict.push(job.name); console.log(`  NOTE  ${job.name}: the child printed its verdict (${status === 0 ? 'clean' : 'red'}) and did not end; it was killed after ${r.ms} ms and read by that verdict`); }
  if (status === 0) { console.error(`MUTANT SURVIVED: ${job.name}`); process.exitCode = 1; continue; }
  const redRows = [...stderr.matchAll(/^FAIL (K\d+):/gm)].map((m) => m[1]);
  if (!redRows.includes(job.row)) { console.error(`MUTANT CAUGHT FOR THE WRONG REASON: ${job.name} (expected ${job.row}, red rows: ${redRows.join(',') || 'none'}; stderr: ${stderr.slice(0, 300)})`); process.exitCode = 1; continue; }
  if (!stderr.includes(job.message)) { console.error(`MUTANT RED IN THE RIGHT ROW BUT NOT BY ITS ASSERTION: ${job.name} (wanted "${job.message}"; stderr: ${stderr.slice(0, 300)})`); process.exitCode = 1; continue; }
  console.log(`  ${job.name}: red in ${redRows.join(', ')}`);
  caught++;
}
console.log(`  NOTE  ${readByVerdict.length} of ${M.length} children were read by their verdict and not by their exit${readByVerdict.length ? ` (${readByVerdict.slice(0, 8).join('; ')})` : ''}`);
console.log(`check-child-verdict --mutate: ${caught} of ${M.length} mutants caught`);
if (caught !== M.length) process.exit(1);
