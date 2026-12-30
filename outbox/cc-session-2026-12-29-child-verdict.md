# Session 2026-12-29: a check child that printed its verdict and does not end is read by that verdict

**Owner order:** "Yes", 2026-12-29, to my closing question "Should a hung check child count by the verdict it printed?" (`outbox/cc-session-2026-12-27-guard-hang-report.md`, which had left this open as "the owner's, because it changes what a catch is"). Nothing else was approved: a child with no verdict that does not end stays a failure, and a hung child that printed a clean verdict never becomes a catch.

**HEAD progression:** `fcfcd70c` → code commit (`ci:`) → this record (`docs:`). The shas are in HANDOFF.md's close-out. Nothing under `src/`, `workers/` or `wrangler.toml` changed, so the push starts no deploy (the guards workflow runs).

## 1. What was built

| file | what |
|---|---|
| `scripts/child-verdict.mjs` (new) | `runChild(command, args, { env, cwd, timeoutMs, graceMs, verdictOf, onTimeout })`. Four outcomes: `exit` (the process ended: its real exit status wins over anything it printed; `null` when a signal ended it), `verdict` (a verdict was printed and the process was still running when the 10 s grace ran out: killed, read by that verdict), `timeout` (no verdict by the limit: status `null`, never a catch), `error` (could not start, or the reader threw or returned anything but 0, 1 or null). The report hook `onTimeout` is awaited, with the child still alive, on **both** kill paths (no verdict at the limit, and verdict plus no exit at the grace). After the limit a verdict or an exit that arrives during the hook is too late. The readers `scoreClaimsVerdict` and `retiredIdsVerdict` read what the two children really print. `dumpProcess` lists threads and descendants. |
| `scripts/mutate-check-retired-model-ids.mjs` | uses the helper; prints `NOTE` for each run read by its verdict and a count line `NOTE: X of N self-test runs were read by their verdict and not by their exit`, plus a `::warning::` annotation when X is above 0; the hang report runs on the verdict path too. Labels name the baselines. |
| `scripts/check-score-claims.mjs` | `--mutate` uses the helper the same way (`NOTE  K of 165 children were read by their verdict…`, names capped at 8, `::warning::`). On a child with no verdict at the limit it still prints `MUTANT HUNG (killed at N ms, no verdict printed)` and fails. |
| `scripts/check-child-verdict.mjs` (new) | the check: 9 rows (K1 to K9) and 60 mutants, run in `deploy.yml` and `guards.yml` right after the score-claims step (`if: always()`, rule D1). |
| `scripts/child-verdict-doubles.mjs` (new) | six test doubles of the two harnesses, children made not to end (section 3). Small size runs inside the check (K8, K9); `--full` runs the harnesses' own 10 and 165 mutations. |
| `outbox/child-verdict-doubles-2026-12-29.out` | the committed output of `node scripts/child-verdict-doubles.mjs --full` on the final code. |
| `.github/workflows/deploy.yml`, `guards.yml` | one step each. |

Incidental, said here so no one finds them later: the score harness's children are now spawned with stdin `ignore` (they used the default pipe; `grep -n stdin` over the score check, the retired-id harness and the retired-id check prints nothing, so nothing reads it); a spawn `error` event is now handled; the hang report's fields changed (it now says whether a verdict had been printed).

## 2. The review, and what it changed

An offline adversarial review of the first version (5 reviewers, 5 verifiers, all findings confirmed by a verifier; one claim, about a stale runtime figure, refuted) found the first version wrong in ways that none of its own rows could see. The helper was rewritten from the findings:

1. **A clean verdict, then exit 1 with a stream open, was read as a catch.** Now a process that has exited is read by its real exit status (`how: 'exit'`).
2. **The diagnostics never ran on the verdict path**, the only shape actually seen. The hook now runs, awaited, before the kill on both paths.
3. A no-verdict child that exited or printed during the awaited hook was read as an exit or a verdict. Fixed with an `expired` flag; check rows K3 pin it.
4. A reader that throws, or returns something other than 0, 1 or null, is now an `error`, and a call without a limit is refused.
5. A process ended by a signal with a grandchild holding its pipes is read by its real status (`null`).
6. The check's own real-child run (K5) and its `--mutate` jobs used a plain spawn with a 240 s kill, so a runner hang in a real mutant would have turned the new gate red. Both now go through `runChild` with a reader, and a hang after a verdict is counted and named.
7. No row ran the harnesses on a hang; K6 was a text pin. K8 and K9 now run them on doubles.
8. The workflow pin was weaker than the score check's S11. It is now the same block reader (own keys exactly `if` and `run`, parent `steps:`, job without `if` or `continue-on-error`), with 11 workflow mutants.

## 3. What was run, with the denominators (Rule 91)

- **The check** `node scripts/check-child-verdict.mjs`: 9 of 9 rows, 1 m 18 s; `--mutate`: **60 of 60 mutants caught**, each red in its own row by its own pinned assertion, 3 m 40 s (32 on the helper, 5 on the readers, 12 on the two harnesses, 11 on the workflow steps). Before that count, one mutant (H14, a report that throws takes the promise with it) was counted as caught only because the check crashed on an unsettled await with no FAIL line; the row now gives up on a run that never settles and fails K3 by its own assertion.
- **The doubles, full size** (`outbox/child-verdict-doubles-2026-12-29.out`): A (retired-id self-test prints FAIL lines and does not end): 10 of 10 mutations caught, each with a NOTE and a thread dump, `10 of 12 … read by their verdict`, exit 0. B (prints `ok` and does not end; one mutation changes only a comment): the baselines pass with NOTEs, the comment mutation stays NOT CAUGHT, `10 caught, 1 not caught`, exit 1. C (prints nothing and does not end): 10 HUNG reports saying `no verdict printed`, 0 caught, exit 1. D (score harness, red children that do not end): 165 of 165 caught, each with a NOTE, exit 0. E (score harness, module-mutant children print nothing): 154 HUNG with no verdict, 11 caught, `0 of 165` read by verdict, exit 1. F (a comment-only mutation whose child prints the CLEAN summary and does not end): small size only, `MUTANT SURVIVED`, exit 1. Every scenario also asserts that no child of the double is still running when the harness ends. **6 of 6 scenarios; F ran at small size only.**
- **The real harnesses, quiet machine:** score check 15 of 15 rows; `--mutate` 165 of 165 (3 m 37 s), `0 of 165 children were read by their verdict`; retired-id harness 10 of 10, `0 of 12`, five runs in a row.
- Gates run on the staged tree: see section 5.

## 4. Premises (Rule 100), each with the one command that tried to refute it

| premise | command | result |
|---|---|---|
| a hung child that printed a clean verdict never counts as a catch | double B and double F | held: the no-op mutation stayed NOT CAUGHT in B and SURVIVED in F, with the NOTE saying the verdict was ok / clean |
| a hung child that printed nothing stays a failure | doubles C and E | held: 0 caught in C; E's 154 children are HUNG failures, exit 1 |
| a process that exited is read by its exit status, not by what it printed | check rows K1, K4 and mutants H2, H11, H15, H28 | held |
| the hang report names only the hung child's own processes | `node scripts/child-verdict-doubles.mjs --only=A,B,C` four at once, and K4's process tree with a bystander that runs the same command | **refuted, then fixed** (section 6) |
| the shape seen on the runner is "verdict printed, then no exit" for both harnesses | the 2026-12-29 runner report for the retired-id mutant (a FAIL line among 582 bytes of stderr, all threads waiting) | **true for one harness, unknown for the other.** The two score-check children that hit the 180 s limit printed only their names at the time. The doubles make children hang; none was found hanging |
| nothing reads the score children's stdin | `grep -n stdin scripts/check-score-claims.mjs scripts/mutate-check-retired-model-ids.mjs scripts/check-retired-model-ids.mjs` | prints nothing |

## 5. Verified here, and what is not

**Verified (outputs above):** the helper's four outcomes on fake children; both harnesses on six doubles, at full size; 60 of 60 mutants; the real harnesses clean.

**NOT verified, stated where the check prints it:**
- A real runner hang (at the time of the first push; **one was read afterwards, section 10**). The owner's "Yes" covers a hang that printed its verdict. If a child hangs before printing, this change does nothing for it: they stay `MUTANT HUNG … no verdict printed` failures, and the hang report printed before the kill (threads, wait points, descendants) is the evidence for finding the cause. The next `HUNG` or `NOTE` block on a runner tells which.
- The cause of the hang (unknown; not reproduced locally in about 600 runs on 2026-12-27, 12 of 12 on 2026-12-29, and the runs here).
- K8 and K9 on a busy machine (section 6).
- The other scripts that kill a child at a limit. The review's read of `scripts/` found 135 besides these two, 88 of them wired into `deploy.yml` or `guards.yml` (a verifier did not reproduce the counts exactly, so read them as directional). **Two of the 88 changed.** About 81 have the same shape (a hang is a gate failure). Seven count a hang as caught: `mutate-bsd-fanout-live-verify`, `mutate-bsd-paging`, `mutate-bsd-stats-poll`, `mutate-bsd-uefa-join`, `mutate-bsd-ws-capture`, `mutate-bsd-ws-fanout`, `mutate-ambient-alarm-failure`. None has a recorded verdict-then-hang. The owner approved two, so no other was touched.

## 6. A defect found by running the check four times at once, and fixed

Running this check four times at once (a load test I ran because a timing margin of an earlier version had failed that way) turned **3 of 4 runs red in K8 and K9**. Read from the output, not guessed:

1. **Double B's baseline child died with `signal SIGKILL`.** The hang report killed every process whose command line contained the child's script name. That was in the harness since 2026-12-27 and had never mattered, because a hang never happened twice at the same moment. With four harnesses running at once, one's report killed another's child. It is a real defect: a gate step must never kill a process that is not its own. **Fixed:** `dumpProcess` names descendants by parent id only (children, their children, and so on). K4 now builds a three-level process tree beside a bystander that runs the same command line, and requires the list to be exactly the two descendants and the bystander alive; three mutants (a list of every node process, a list of children only, a list matched by command line) each turn it red. After the fix the retired-id doubles passed 4 of 4 runs at once.
2. **K9 (the score doubles) went red twice, by the score check's own row S14**, which compares timings and went red on `S14 cost: 20000 pairs in ONE sentence took 212 ms … 66 ms` when four copies shared 4 cores. That is the timing row of a gate I deployed earlier today, and it is correct to compare ratios; it is not made load-proof here. K8 and K9 mutants of this check now run one at a time (`--mutate` runs the rest two at a time), the header and the printed NOT COVERED line say K8 and K9 are load-sensitive, and in the workflows this step runs alone.

## 7. Carry-forwards

None deferred without a record. The two things that remain open are not work I can do now and each has its unblock criterion: **(1) the cause of the hang**, unblocked by the next `HUNG` block on a runner (command: read the log of the next red `Layer 2d-score` or retired-model-id step, or `gh run view <id> --log | grep -n "HUNG\|NOTE"`); **(2) whether the score check's children print before they hang**, unblocked by the same block (the new hang report names whether a verdict had been printed).

## 8. After the push: the runner's reading (Rule 87, done condition)

Pushed to `main` at 16:12Z as `474696f9` (code `cf25bde1`, close-out `9ecff211`, two merges of the parallel session's `main`; the merges brought only `outbox/` files, no `src/`, `workers/` or workflow change). The push started no deploy (runs: Workflow YAML Gate, Auto-Merge Stray Branches, FIELD Outbox to Drive, Repo guards).

**Repo guards run `52560942711`: completed, success, all 120 steps** (the run's own log, downloaded as `actions/jobs/162627701205/logs`):

- retired-model-id mutants: `10 mutations: 10 caught`, `NOTE: 0 of 12 self-test runs were read by their verdict` (16:29Z)
- score claims: `check-score-claims --mutate: 165 of 165 mutants caught`, `0 of 165 children were read by their verdict` (16:47Z)
- this check: `9 of 9 rows passed` (1 m 16 s) and `60 of 60 mutants caught` (3 m 33 s), `0 of 60 children were read by their verdict`, step 105, 4 m 49 s in all (the workflow comment says about five minutes)

**What this run does not show:** no child hung in it, so the verdict path has still not run on a real hang (every reading above is `0 of N`). A local full-sweep of the same workflow's 115 local steps (111 on `cf25bde1`, 4 on the merged tree) also passed; its first run was stopped by my own 50-minute limit at step 113 and the last four ran separately. Two steps need a secret and were not run locally (they ran in the run above).

## 9. Owner's decision on the other scripts (2026-12-29): "Wait for a hang"

Asked whether to extend this reading to the other gate-wired scripts that kill a child at a limit, or to leave them until one records a hang, the owner answered "Wait for a hang". So those scripts stay as they are, including the seven that count a hang as caught (`mutate-bsd-fanout-live-verify`, `mutate-bsd-paging`, `mutate-bsd-stats-poll`, `mutate-bsd-uefa-join`, `mutate-bsd-ws-capture`, `mutate-bsd-ws-fanout`, `mutate-ambient-alarm-failure`). **Trigger to revisit:** a runner log of one of them that shows a child which printed its verdict and did not end. Nothing is to be built before that; a session that finds such a log adds it to this record and asks again (BUILD-ON-A).

## 10. The first real hang the change has read (Repo guards run 52604977589, commit `e0446f16`, 2026-12-29 20:54Z)

The run of the commit that recorded section 9 passed (every step green), and its log holds what sections 5 and 8 said had not been seen:

- **Where:** the `check-score-claims --mutate` step, the child of mutant `M17 "shut out" is no longer a result`.
- **What the report printed before the kill:** `HUNG  M17 … after 13365 ms, its verdict printed: the process had not exited`; three threads, `MainThread`, `V8Worker` and `SignalInspector`, each `state S waiting in futex_do_wait`; no descendant process listed.
- **What the harness printed after:** `NOTE  M17 …: the child printed its verdict (red) and did not end; it was killed after 13388 ms and read by that verdict (it had written 562 bytes to stdout and 1985 to stderr)`; the mutant was red in `S6, S9, S15`, the rows it was written for, and was counted caught. The step ended `check-score-claims --mutate: 165 of 165 mutants caught`, with the count line `NOTE  1 of 165 children were read by their verdict` and a workflow annotation.
- **What it answers:** the open question of sections 5 and 7, whether the score check's children print before they hang. This one did, and its report has the same shape as the retired-id child's of 11:08Z (all threads waiting in a futex, no children, process not exited). Before this change the step would have failed that mutant at the 180 s limit with `MUTANT HUNG` and printed nothing about what it had written; it cost 13 s.
- **What it does not answer:** the cause. The three waiting threads match the earlier report and say nothing about why the process does not end. The Node version is not in the log, and `guards.yml` has no `setup-node` step, so it is the runner image's own; I did not probe it. Rate: 1 of 165 children in this run, 0 of 165 in the previous guards run (52560942711), 2 lost in the one before that (52512967987, before the change); the retired-id harness had 0 of 12 in both runs since the change.
- **Owner's section 9 decision:** this is not the trigger it names (a log of one of the *other* scripts). Nothing else is built.

The check's own header and printed `NOT COVERED` line said no real hang had been found; both now point here (`scripts/check-child-verdict.mjs`; the check was re-run, 9 of 9 rows and 60 of 60 mutants).

### 10b. The second, in the retired-id harness (Repo guards run 52615245413, commit `436dd274`, 2026-12-29 21:31Z)

The run of the commit that recorded section 10 passed every step and read a second real hang, in the harness whose mutant failed this step four times in seven runs on 2026-12-29 before the change:

- **Which:** `a hit is never recorded (m3.mjs)`, the same mutant as the 11:08Z report. The self-test child printed its FAIL lines and did not end.
- **Its report, before the kill:** `HUNG … after 10114 ms, its verdict printed: the process had not exited`; `wrote 0 bytes to stdout and 582 to stderr` (the same 582 bytes as at 11:08Z); `MainThread`, `V8Worker` and `SignalInspector` each `state S waiting in futex_do_wait` (the same three threads and state as at 11:08Z and as the score check's `M17` child in section 10); no descendant process; **`no report on signal: the main thread was busy or blocked`** (SIGUSR2 sent, 3 s waited, no Node report written, as at 11:08Z).
- **Read by:** `NOTE  a hit is never recorded (m3.mjs): the self-test printed its verdict (a FAIL line) and did not end; it was killed after 13125 ms and read by that verdict`; `CAUGHT       a hit is never recorded`; `10 mutations: 10 caught`; `NOTE: 1 of 12 self-test runs were read by their verdict` and a workflow annotation. Before the change this was a 120 s `HUNG` error and a red step; it cost 13 s.
- **What it adds:** the fields both harnesses print are the same in both: the child had printed its verdict, all three threads wait in a futex, no descendant. Only the retired-id harness sends the signal, so only it shows that a signal that Node answers from the event loop gets no answer (the same at 11:08Z): its main thread is not running its event loop. That does not say where the process is stuck or why. The cause is still not known and is still STAGED. A hang before printing has still not been seen, so the part of the change that would not help (a child with no verdict) has not been exercised.
- **Rate, same mutant:** it hung in 4 of 7 runs before the change; in the three guards runs since (`52560942711`, `52604977589`, `52615245413`) it hung in the last and not in the other two (`0 of 12` each). Three runs, not a rate.

Nothing is changed by this. This is the last record commit made for this change unless a report differs from these two (a hang with no verdict, a hang in a different place, a report on signal that was written): each record commit starts a guards run of about 45 minutes, and two of the three runs since the change have read a hang, so every record would otherwise produce the next one.

## 11. Two defects in this change's own apparatus, found on 2026-12-30, and a guards failure that was not this change's

**Guards run on `dc3cfdd4` (52770978348) failed, at one step that this change does not touch.** Step 74, the absence-collapse ratchet: `scripts/check-called-off.mjs`, which came in with the parallel session's commit `ce4bec79`, was the one new site (`?? ''`, 3 against a baseline of 2). The same step had failed on `0bbe0209` (52762598232), before my push. The parallel session fixed it in `bc07b4db`; the guards run on `70a12a46` (52777760091) passed. My check's step was green in the failing run (only step 74 was red). Nothing here was changed for it.

**The parallel session changed this change's doubles** (`703b30cb`, 2026-12-30 13:28Z): the doubles' 1 s grace override is gone, because on a busy runner it had made rows F and E fail one guards run each on 2026-12-29. After that commit the check runs about nine minutes, not five (here: rows 2 m 22 s, mutants 6 m 19 s), and full-size D takes 609 s, not 242.

**Defect 1: scenario F (the clean-verdict no-op) failed under load, because the score check's own timing row S14 went red on a child that is otherwise clean.** The no-op mutant then printed `FAIL S14` and no clean summary, and the harness called it "caught for the wrong reason". Measured on the merged tree: K9 alone, 1 of 8 runs; doubles D, E and F in turn, 1 of 13; F alone, 0 of 25 on an idle 4-core machine and 3 of 5 beside six busy processes. Fix: **F alone** runs the double's copy of the score check with S14's body switched off (`SCORE_NO_TIMING` in `scripts/child-verdict-doubles.mjs`). Afterwards: F beside six busy processes 0 of 5; all six doubles at small size beside six busy processes 3 of 3. The first version of the fix switched S14 off in D and E as well, and that failed D at full size on its own count: M-P1, M-P1b, M-P2 and M-P3 are caught by S14 and by nothing else, so with S14 off all four survived (`MUTANT SURVIVED`, exit 1). Small size could not show this, because small size keeps five mutants and none of them is an M-P.

**Defect 2: the score harness's red path ended with `process.exit(1)` after tens of kilobytes on stderr, which drops whatever the pipe has not yet taken.** Full-size E (every module mutant's child hangs without printing) failed in two runs of all six doubles in sequence and passed alone: `HUNG 100 + caught 11` in the first, `HUNG 150 + caught 11` in the second, 154 + 11 expected and 154 when run alone. In the second run the harness had written 154 `HUNG ... no verdict printed` reports and 150 `MUTANT HUNG` summary lines; the four without a summary line were M-P1, M-P1b, M-P2 and M-P3, the last four hung mutants in the harness's printing order (it prints in the order of its mutation list, and the eleven mutants after them in that list are the workflow ones, which print to stdout). A probe isolates the cause, on this machine's Node (v22.24.0): a script writes 20,000 lines to stderr and a parent reads them slowly; with `process.exit(1)` the parent received 621 and 802 lines in two runs, with `process.exitCode = 1` it received all 20,000 in both runs. The harness's stdout summary (`... of 165 mutants caught`) arrived every time, because it is a few lines. The exit code was right in every case; what was lost is the harness's own failure text. Fix: `scripts/check-score-claims.mjs` ends the red path with `process.exitCode = 1` (comment beside it with the measurement); `K6` pins that line and mutant `W13` puts `process.exit(1)` back and is caught by it (61 mutants now). The same exit exists in `scripts/check-gio-editorial-wiring.mjs` (line 407) and after much shorter output in `scripts/check-score-claims.mjs` line 602, `scripts/mutate-check-retired-model-ids.mjs` line 100 and `scripts/check-child-verdict.mjs` line 485; those print a few kilobytes at most and were not changed.

**Result on the final code** (`outbox/child-verdict-doubles-2026-12-30.out`, which replaces the 12-29 file as the record of the final code): `check-child-verdict: 9 of 9 rows passed` (2 m 22 s); `--mutate`: `61 of 61 mutants caught` (6 m 19 s); `node scripts/child-verdict-doubles.mjs --full`: **6 of 6 scenarios** (A 132 s, B 28 s, C 70 s, D 609 s with 165 of 165 read by their verdict, E 200 s with 154 hung and 11 caught, F 10 s at small size), 17 m 29 s.

**What is not established.**
- One K9 failure of scenario E at small size, the first whole run of the check on the merged tree, was not diagnosed: I read its message only as far as "the four module mutants HUNG with no ve…" and did not keep the output. Afterwards, E alone at small size 3 of 3 passed, the whole check 3 of 3 passed and 12 further runs of E, F and D in sequence passed. Whether defect 2 or something else caused it, I do not know; at small size E's output is a few kilobytes, far under the size at which defect 2 was measured.
- Full-size E passed once in sequence after the fix and once alone before it. That is not a rate.
- The runner's Node version is not known (section 10), so whether a runner would lose the same lines is not measured; I did not check the earlier runner logs for a short `MUTANT` list.
- The fixes are in the doubles and in the score harness's last line. Nothing was changed in the helper, the retired-id harness's behaviour, or the other kill-at-limit scripts.
