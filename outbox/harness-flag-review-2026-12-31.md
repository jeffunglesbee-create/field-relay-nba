# Adversarial review of the flag on the retired-id harness's children, and what was done with each finding

Review `wf_2ebf2836-ad0`, 2026-12-31, four independent reviewers (probe swap, counter, test design, pins), each finding then judged by a verifier that tried to refute it. **29 findings: 26 confirmed, 3 partly confirmed, 0 refuted.** The three that were only partly confirmed are marked. Every disposition below names the file or artifact that holds it; where nothing was built, that is said and why.

The subject: `scripts/mutate-check-retired-model-ids.mjs` (the flag first in the child's argv), `scripts/check-child-verdict.mjs` (its pin), `scripts/runner-harness-probe.mjs` and `scripts/mutate-runner-harness-probe.mjs` (arms swapped), `scripts/runner-hang-probe.mjs` and `scripts/mutate-runner-hang-probe.mjs`, `scripts/harness-hang-count.mjs` and `scripts/mutate-harness-hang-count.mjs` (the counter), `docs/CC-CMD-2026-12-31-retired-harness-child-flag.md`.

## Probe swap (7)

| id | verdict | finding | disposition |
|---|---|---|---|
| F1 | confirmed | CC-CMD premise 1 cites "19 samples" that no committed command can reproduce (the row keeps a yes or no) | The number is gone. The CC-CMD says what the row keeps: a process with the flag AND `--self-test` was seen, yes or no |
| F2 | **partly** | the flag arm's NOT-RUN now means the committed production harness cannot start its children on that node, but the probe exits 3 and the workflow accepts it | The reason now says so (the committed harness carries the flag, Node refuses an option it does not know with exit 9, probed 2026-12-31 with a made-up flag) and the NOT-RUN row requires both phrases; one mutant. The exit stays 3, an honest partial; the workflow's result step is not changed (not asked for) |
| F3 | confirmed | the mutation file's header called the flag's position equivalent and the copy "exactly the inserted text" | Header rewritten: the position is pinned by the anchor and by the mutants "the anchor puts the flag after the report flag" and "the default copy is taken the old way round"; the byte row is a removal |
| F4 | confirmed | HANDOFF bullets describe the old arms and the answered question | HANDOFF entry rewritten in the filing commit |
| F5 | confirmed | task 2 DONE with no committed post-swap output; the two committed v1 artifacts are one file | The outputs are committed: `outbox/runner-harness-probe-flagswap-*` and `outbox/runner-hang-probe-flagpin-*`. `--check` passes on the two distinct v1 artifacts (the 1,000-round one, of which `outbox/runner-harness-probe-latest.json` is a byte-identical copy, and the local 100-round one), output committed |
| F6 | confirmed | "the default arm is the harness as guards ran it" is true in behaviour, not in bytes | Worded "in behaviour, not in bytes" in the CC-CMD; the artifact's `subject` holds the sha256 of the committed harness and of the default copy; the pre-flag blob of the harness is `47775b10` (`git rev-parse HEAD:scripts/mutate-check-retired-model-ids.mjs` at the parent of the filing commit) |
| F7 | confirmed | `--check` never read `artifact.subject` | A v2 artifact is now checked for `subject.removed` = the flag, `subject.anchor` = the flagged argv, and two different sha256 values; row and five mutants |

## Counter (8)

| id | verdict | finding | disposition |
|---|---|---|---|
| F1 | confirmed | PRE is not frozen; the stopping rule moves with it | `--control <artifact>` freezes PRE; the control is committed (53 runs); a pre-flag run that finished later is `late-pre`, left out and counted; the stopping rule is `runsNeeded` of the frozen control, 78 |
| F2 | confirmed | a run counted clean whenever its NOTE line parsed | Parsing is scoped to the step's block; a run is NOT READ, with a named reason, unless the block holds the NOTE line once with 12 children, the mutations line once with 10 mutations, no baseline `FAIL:`, and no failed mutation that a no-verdict hang does not explain; a child that hung before printing a verdict makes its run hung |
| F3 | confirmed | the CC-CMD promised image versions and run ids the counter did not print | Per row and per window the `Runner Image` group's image and version; each hung POST run printed with run, job, workflow, commit and image (5, then "and N more") |
| F4 | confirmed | `--check` re-reads nothing, so edited rows pass it | Stated in the counter's header, its NOT-covered list, the CC-CMD's NOT covered, and the reading. **No `--verify` mode was built**: the rows name each run and job, and a reader can re-read the logs; a mode that re-reads GitHub is a separate task and nothing in the owner's order needs it |
| F5 | confirmed | a shallow clone or an unknown flag commit silently classed runs as not-POST | `windowOf` throws on a git exit that is not 0 or 1; a run on a commit the clone lacks is `unknown`, counted and named; a flag commit the clone lacks is refused with exit 64 |
| F6 | **partly** | the independence story was wrong (no branch runs; the duplicates are guards and deploy twins on one commit) and the test is not stratified | The "session branch" sentence is gone; the CC-CMD says a guards run and a deploy run of one commit are two runs (8 of 45 commits in the control have both). Counts by workflow are printed per window (guards 5 of 44, deploy 0 of 9 in the control). **No stratified secondary test was built**: the mix of the two windows is printed, and the caveat line says the windows are not matched |
| F7 | confirmed | header over-claims; mutants survived | Header corrected (a row whose arguments throw ends the self-test: an ERROR, never a catch); every surviving mutant was killed by a row; the final run is 157 of 157 caught |
| F8 | confirmed | a 1,000-run cap, re-attempts and fetch errors were silent | A listing whose run count differs from `total_count` stops the count with both numbers; `run_attempt` is stored; the first line of a log-fetch error is stored; earlier attempts of a re-run are not fetched, said in NOT covered |

## Test design (8)

| id | verdict | finding | disposition |
|---|---|---|---|
| F1 | confirmed | the stopping rule was tied to a PRE that moves | As counter F1: frozen control, 78 runs, p = 0.00964 at 78 and 0.01003 at 77 |
| F2 | confirmed | a no-verdict hang in POST counted as clean | As counter F2 |
| F3 | confirmed | the control is not concurrent and an adjacent-window shift is already in the record | CC-CMD premise 5 cites 0 of 46 then 8 of 46 and the hour of the 5 hung runs, says a non-concurrent comparison cannot carry a cause at alpha 0.01 by itself, and the counter prints the other harnesses' `HUNG` lines per window (23 of 53 runs; the reference holds only if those hangs share the mechanism, which is not established) |
| F4 | confirmed | image version and Node were promised and not printed | Image and version are printed. The Node version is NOT: the harness does not print `process.version`, so Node stays an inference from the image and is in NOT covered |
| F5 | confirmed | "whether it reduced it is the p above" is invalid after an early stop; "reported at once" has no watcher | Both sentences removed. An early look is reported as HUNG-WITH-FLAG without a p; the watcher is `send_later` at about 24 and 60 hours, said to be a reminder in the filing session and not a committed automation |
| F6 | **partly** | the label REMOVES is a causal verb and printed no caveat | Renamed LOWER-AFTER-FLAG; every label but NO-POST-RUNS ends with a CAVEAT line saying the windows are not concurrent, nothing shows a cause, and POST's 95% upper bound |
| F7 | confirmed | pace misstated (two of the three days were partial) | 26.4 runs a day over 48.2 hours, 17 on the one whole day; 78 runs is 3.0 to 4.6 days, and the pace is the parallel session's push rate |
| F8 | confirmed | wording ("contemporaneous", "session branch", "re-derivable with --check", no `run_attempt`) | Each corrected; `run_attempt` stored |

## Pins (6)

| id | verdict | finding | disposition |
|---|---|---|---|
| F1 | confirmed | nothing run by guards or deploy fails if the flag is taken out | `scripts/check-child-verdict.mjs` row K6 pins the flag first in the child's argv; the mutants W14 (no flag) and W15 (flag after the report flag) each go red in K6; `63 of 63 mutants caught` |
| F2 | confirmed | task 2 DONE with no artifact | As probe-swap F5; the counter's and the harness's outputs are committed too |
| F3 | confirmed | HANDOFF and the session doc not in the change set; the CC-CMD cited a section that did not exist | Section 18 of the session doc and the HANDOFF entry are in the filing commit |
| F4 | confirmed | the first probe's header and a row name still said its default arm is the harness's child | Header says the default arm is the child as the harness ran it until 2026-12-31 and the flag arm is its child now; the row is renamed; a mutant ("the harness argv needle has no flag") breaks its needle |
| F5 | confirmed | the "EQUIVALENT, NOT MUTATED" paragraph contradicted the mutant table | As probe-swap F3 |
| F6 | confirmed | the owner's control (0 in 46 against the logged 8 in 46, p = 0.0056) and the CC-CMD's (5 of 53, 78 runs) were not reconciled | The CC-CMD says they are different counts (the 8 pooled two detection thresholds and a window that began before the NOTE line), so the owner's p does not carry over; the counter's remaining mentions of 8 of 46 are the arithmetic of the owner's quoted figure and a synthetic control, named as such |

## What the review did not do

It did not run the harness, the probes or the counter against a post-flag run (none exists before the push). It did not look at the score harness, which the flag is not on. Its verifiers read the code and the committed artifacts; the numbers above are from the commands named in the session doc, section 18.
