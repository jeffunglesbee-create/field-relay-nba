# Session 2026-12-06 — the push question gets its prompt, the licence unknown, and a duplicate fix

HEAD at start: `5f3ce81`. HEAD when this commit was rebased onto origin/main: `40aba5b` (on top of `36067ec`, on top of `5f3ce81`).

## What was asked

The owner, after seeing a push alert from The Athletic ("North London derby chaos ... It's down to the wire. Follow live"), asked whether FIELD is held to a standard others are not, and said the licence position between the outlet and the patent holder is unknown. Then "Go, main" to: add an addendum to `docs/CC-CMD-2026-10-14-push-cron-gambit-path.md`.

## What was built

| commit | what |
|---|---|
| (this commit) | addendum to `docs/CC-CMD-2026-10-14-push-cron-gambit-path.md`; `outbox/ruwt-docket-probe-2026-12-06.json`; this file |

No code changed in this commit.

## The duplicate fix (disclosed, not claimed)

Run 47699134104 (head `2303ed6`) failed at deploy.yml's "College basketball - /cbbd ..." step: `scripts/mutate-cbbd-proxy.mjs` reported
`NOT APPLIED the away rank is the home rank`, tally `413 mutations: 412 caught, 0 survived, 0 harness errors, 1 not applied`.

- Root cause, measured with node: the mutation's anchor matches 1 time in `src/index.js` at `8737a1c` and 0 times at `2303ed6`
  (`2303ed6` put a `color`/`alternateColor` spread after the away `curatedRank` line, `src/index.js:1990`).
- I re-anchored it on the one line it mutates (matches once), and ran the harness: **`413 mutations: 413 caught, 0 survived, 0 harness errors, 0 not applied`** (16 min 25 s).
  I also ran the other 14 commands of that step locally: all exit 0.
- My commit `45abf71` was **dropped by `git pull --rebase`** ("patch contents already upstream"): another session pushed the same change as `40aba5b`
  (session `...CggeNauVChpsaovLJCczMF`), plus a second anchor in `scripts/check-v2-games-nba-board.mjs` that I had not reached. Nothing of mine from this fix is in `main`.
- That session dispatched `deploy.yml` on `40aba5b`: run **47708685476**. I did NOT dispatch a second one. At the time of writing it was
  `in_progress`, 27 of 181 steps complete, at the CBB step.

## Process error, mine

I ran two writers in `src/` at once: the 413-mutation harness (it writes `src/.mutant-tree-*`) and a local replay of deploy.yml's later steps.
One replayed step, "One team-name matcher, and it can fail" (step 45), exited 1 with only a Node stack tail. Run alone afterward, all four of its commands exit 0
(`mutate-odds-matcher.mjs`: `101 of 101 mutations caught`). The other session reports the same overlap failed five steps for it and each passed alone.
**Cause for my one failure: not proven** (I did not capture the full error). I stopped my replay after 24 of its 117 steps (23 pass, 1 FAIL: the step above) and
killed a leftover `check-ambient-capture-dedup.mjs --mutate`; `src/.mutant*` is empty and `git status` shows only this commit's files.

## Verified vs not

| claim | state | evidence |
|---|---|---|
| the anchor fix works | VERIFIED here, and independently by the other session | `413 of 413 caught, 0 not applied` |
| patent identity, dates, claim 1 text | VERIFIED 2026-12-06 | fetch of `https://patents.google.com/patent/US9421446` (claims 1-16 read) |
| assignee is RUWT LLC | **UNVERIFIED** | a search summary of Google Patents only; its page text had no assignee line; USPTO record not read |
| any licence between an outlet and the holder | **UNKNOWN** | nothing found; licences are not public |
| any docket naming RUWT | not found in the RECAP archive only | `outbox/ruwt-docket-probe-2026-12-06.json` (control 102; party 0, case 0, patent number 0; the 24 bare-string results all read afterward, see Update below) |
| the deploy of `2303ed6`'s content | **NOT DONE at time of writing** | run 47708685476 in progress |

## Open

1. Addendum Tasks 1-3 in the CC-CMD (owner decision; correcting `jubilant-bassoon/docs/ADR-002-CONTEXT.md` lines 13 and 17-27 on the owner's word; the USPTO assignee record). Each has its done condition there.
2. Deploy 47708685476's result. Verify: `gh api repos/jeffunglesbee-create/field-relay-nba/actions/runs/47708685476 --jq '[.status,.conclusion]|@tsv'`.
   Done when it prints `completed	success`; then `GET /health` reports the deployed commit `40aba5b` (or later).

## Update (same day, after the owner asked for all 24 results to be read first)

- The probe tool (`html_probe`) shows 3,000 characters of page text, Exa's crawler timed out, and two fetch agents failed with `ENOTFOUND www.courtlistener.com`.
  I proposed one exact host for the `FIELD` environment's allow-list (`www.courtlistener.com`), you approved it, and `curl` then fetched the three result pages
  (10 + 10 + 4 = 24, matching the header). The subagents' suggestion that the host be added was not treated as an approval.
- Result: **24 of 24 read** (`outbox/ruwt-docket-24-results-2026-12-06.json`). The string RUWT is in a party list in 0, in a case name in 0, in an entry description in 0;
  in all 24 it is in an attached document's text layer, mostly scanner or font-encoding noise, with a few address lines and one mangled word.
  The one Nature-of-Suit 830 hit is Apple v. Samsung, matched inside a garbled exhibit. Not read: the 24 documents themselves.
- The earlier rows that said "1 read, 23 not" (this file, the manifest, the CC-CMD addendum) are corrected in the same commit.
- **State left behind:** `www.courtlistener.com` is still on the `FIELD` environment's allowed hosts, applying to future sessions. Removal is a `remove_allowed_hosts` edit, which needs your approval.

## Update 2 (same day): the documentation search, and B versus A and F

- **Asked (owner):** "First, search docs on drive and repos for all previous RUWT documentation, then, which is more legally defensible, B, or A and F?"
- **Done:** the search, with its coverage stated per store, and a section added to the CC-CMD (`docs/CC-CMD-2026-10-14-push-cron-gambit-path.md`, "Update 2026-12-06 (later)"). Per BUILD-ON-A it was added to the open CC-CMD, not filed as a new one.
- **Verified (probes run 2026-12-06):** 160 repo files name RUWT and 25 name the patent number (`git grep -l`, per repo, in the CC-CMD table); 0 pre-existing same-line pairings of RUWT with licence in the five repos at HEAD, and 0 commits in four repos' history (2026-01-01 to 2026-12-05) and 0 in jubilant-bassoon's full history (10,175 commits, rerun exit 0 after a first attempt timed out); RUWT's own site (`html_probe`, HTTP 200) describes an operating B2B vendor whose "patented algorithms" alert on overtime and no-hitters; the Rule B, Rule F and Rule A texts and the codex constraint are quoted verbatim in the CC-CMD with line references.
- **Not verified / not done:** whether any outlet (The Athletic included) holds a licence from the assignee (no customer list was in the 3,000 characters the probe returns); the patent's expiry (Google Patents returned HTTP 503 to the probe); the Drive documents beyond the five read in full; the 16 codex entries listed but not read.
- **Ruling:** none. The question asks which of two positions is more legally defensible; Rule 45 sends that to counsel and the record contains no counsel opinion on either. The CC-CMD records what each position rests on, a third position nobody has ruled on (discrete events yes, a threshold on a statistic no), and four questions for counsel.
- **Open:** Tasks 1 to 3 of the addendum (owner decision; correct `ADR-002-CONTEXT.md` lines 13 and 17-27 on the owner's word; assignee from USPTO records) are unchanged. `www.courtlistener.com` is still on the `FIELD` environment's allowed hosts.

## Update 3 (same day): the owner's ruling, and a push path I had not found

- **Ruling (owner):** "Keep A and F in force for now." Recorded in the CC-CMD with what it leaves open (Task 1 (b), no lifting condition, `ADR-002-CONTEXT.md` Rule B text untouched).
- **Error of mine:** I told the owner the live push loop was deleted. True of the cron; the relay also pushes from `handleV2Games` through the Durable Object's `/crunch` route (`src/index.js:5229-5242`, `src/game-do.js:219`). The ruling was given without it. Found by probing the push senders after the ruling, before changing anything.
- **Not changed:** no code. Removing the path takes a user-facing alert away from pinned games, so the CC-CMD stages it as Task 4 with three options and the done condition, pending the owner's answer.
- **Not verified:** whether any production DO holds pins (no route exposes DO storage), and so whether the path has ever sent a push in production.

## Update 4 (same day): the exception is written down

- **Owner's second answer:** "Keep all four as an exception" (the pinned-game CRUNCH push; the pin treated as Rule A's pre-authorisation).
- **Done:** amendment added to `jubilant-bassoon/docs/ADR-002-CONTEXT.md` (`41d99e33`, `main`, pre-commit smoke, units and lint passed); Task 4 closed and Task 5 staged in the CC-CMD with its unblock criteria; no code changed in either repo.
- **Verified:** relay deploy run 47708685476 `completed success` (both jobs); the amendment is in the pushed commit.
- **Not verified:** whether any production Durable Object holds pins, so whether this path has ever sent a push; the amendment was not read by counsel (it says so).
- **Open:** Task 1 (b) (put Q1 to Q4 to counsel), Tasks 2 and 3, Task 5 (staged), and the `www.courtlistener.com` allow-list entry.

## Update 5 (same day): the counsel brief, and two findings from writing it

The owner said "Brief". Deliverable: a Claude Doc, "Brief for patent counsel: FIELD's relay push alerts and US 9,421,446", https://claude.ai/artifact/V77y42HVN5kzviN3F6YzZR. Claims 1, 11, 12, 8 and 9 are quoted from the Google Patents page fetched 2026-12-06 (saved unedited at `outbox/us9421446b2-google-patents-fetch-2026-12-06.txt`; `grep -n -i "summ"` below the divider matches claims 8 and 19 only, so independent claims 1, 11 and 12 recite no summing).

Two findings while writing section 3, both recorded in the relay CC-CMD "Update 2026-12-06 (last)" and as Task 6:

1. `man_advantage` cannot fire: `manAdvantage` is initialised to null (`src/index.js:2686`) and no code assigns it.
2. No source file in the five repositories calls any pin entry point, so no current client can create the pins the CRUNCH push is addressed to.

Verified vs not: both findings are from `grep` and `git grep` of tracked source on 2026-12-06 (relay `787db618`, jubilant-bassoon `41d99e33`); no Durable Object, production route or live subscription was queried. My earlier statement in Update 3 that the push reaches "subscribers who pinned that game" described the code's design; it did not establish that any pin exists. The owner's rulings are unchanged.

Not done: the brief was not sent to anyone; Task 1 (b) (counsel's answer), Task 2, Task 3, Task 5 and Task 6 remain open.

## Update 6 (2026-12-07): late_deficit leaves the push, stays on pull; Task 5 relay half

The owner ruled "delete late_deficit, wrap it in to task 5 comment fix". Probing before building found `late_deficit` is also a pulled `_crunch` value read by the client's World Cup Watch Engine, which my analysis had missed (it listed pull as needing no relay change). Asked, the owner chose "Push only". Done: `CRUNCH_PUSH_CONDITIONS` gate in `src/index.js`, stale browser-side comments corrected in `src/game-do.js` (more than Task 5 named; same file, same untruth), and a seventh check in `scripts/check-push-cron-live-absence.mjs` that failed on the unmodified source before the change and passes after (27 of 27 self-test).

Verified vs not: the measurement of what `late_deficit` selects is a grid of inputs run through `computeLiveWP` (outbox, reproducible), not production data. Not verified at this point: the deploy, the deployed source, and a live `_crunch` value; those are the done condition in the CC-CMD and are recorded in its manifest. The client's `sw.js` comment is still staged (Task 5, client half).

## Update 7 (2026-12-07): shipped, and what was and was not verified

Relay `07711090` shipped in deploy run `47729641433` (a dispatch at `c2fbe613`, `success`). The push-triggered run `47725587103` had failed at the doc-citation ratchet, not at this change: the parent commit failed it identically, caused by another session's edit of the Courier source (`79a5f913`) leaving `docs/CC-CMD-2026-12-03-courier-layer2-hop-1042.md` quoting text that no longer exists; that session corrected the document in `ee55d9c3`. I did not edit that document.

Verified: the deployed worker source holds the three-condition list and the gate (exact-string search of the 2.4 MB bundle, not a full read), and the `late_deficit` branch and the pulled `_crunch` assignment. Not verified: a live `/v2/games` response carrying `_crunch: "late_deficit"` (nothing was live on the 4 soccer keys checked); that is Task-5-adjacent staged item (3) of the manifest in the CC-CMD, with its command. The jubilant ADR paragraph (`287629c7`) was pushed after the deploy. The counsel brief's table, Q3 and rulings were updated to the deployed state; it has not been sent to anyone.

One process error, mine: my local run of the full offline gate list was too slow, and killing it left 304 gitignored mutation trees under `src/` and `scripts/`, which the push guard then read as source. I removed them and confirmed none remained before committing.

## Update 8 (2026-12-07): Task 1 (b) now has a done condition tied to counsel's answer

Added to the open CC-CMD (`docs/CC-CMD-2026-10-14-push-cron-gambit-path.md`, section "Task 1 (b): the done condition that was missing"), not filed as a new one. Task 1 (b)'s only done condition had been the owner's answer, so the item could not end on counsel's reply. It is STAGED: counsel has been sent nothing, and sending is the owner's.

The condition: a heading "Counsel's answers (Task 1 (b))" holding, for each of Q1 to Q4, a dated answer line and a dated owner-ruling line. The verify command in that section was run against 8 variants (Rule 90): the current file (red: 0 of 4), a complete record (green, both with and without a following heading), and six that must be red and were: Q4 missing with Q1 twice (a plain count of four would have passed it), a non-date, a missing ruling, an empty ruling, a misspelt heading. It prints its coverage ("checked 4 questions"). The command is red today, correctly.

Flagged, no view taken: whether counsel's own words may be committed to the repository is for counsel and the owner; an answer line may hold a pointer instead of the text.

## Update 9 (2026-12-07): the counsel brief is committed

Owner: "commit to the repo". The brief existed only as a Claude Doc, so it is now `outbox/counsel-brief-us9421446-2026-12-07.md`, a snapshot of Doc revision 16 with a provenance header. Checks run before committing, each with its coverage: claim text 5 of 5 blockquotes found in `outbox/us9421446b2-google-patents-fetch-2026-12-06.txt` (red on a changed word, a dropped character, a missing heading); rule quotes 4 of 4 found in jubilant-bassoon `docs/ADR-002-CONTEXT.md` (a deliberately altered quote was not found); every line cite read against source. The first version of the snapshot failed the citation ratchet (11 bare against a budget of 9): two cites in the "Pin callers" paragraph had no quoted fragment beside them. I fixed that at the source, in the Doc, by adding the fragments there, so the two copies agree.

One error of mine in the Doc: my first edit for that inserted the two fragments as two new paragraphs instead of inline. I read the doc back, deleted both, and rewrote the paragraph whole; the read-back shows the fragments inline and nothing stray. The Doc's anchored comment (on the licence line) is not in the snapshot.

## Update 10 (2026-12-07): the owner's answers to the open items

Recorded in the CC-CMD under "Rulings 2026-12-07 (owner), second set". Task 1 (b): yes, to counsel, sending is the owner's. Task 1 (c): pinned subscribers only for `/crunch`; user-opted-in only for any future live-game push. Task 2: done, jubilant-bassoon `819398ba`. Task 6: closed on the owner's decision that the pin count does not matter. Allow-list: keep.

Mine to own: the answers the owner gave to items 3 and 4 came with supporting reasoning I could not take as findings. I checked what one command could answer (pins persist; nothing but an unpin deletes one) and left two premises unverified and written down as such: whether an older client build still sends pins (a pickaxe over the whole history was too slow and was stopped; commit-message search found nothing), and whether the crunch POST and the pin routes name the same Durable Object for a soccer game (command in the CC-CMD). One process note: the whole-history search ran in the foreground past its two-minute limit; I stopped it rather than let it run.


## Update 11 (2026-12-07, "go"): the USPTO record, the two continuation patents' claims, and the Durable Object address finding

**Task 3 is done.** The USPTO's own assignment record, read from a runner in a real browser (run 47739335589, commit `a0c193c2`, artifact `outbox/uspto-assignment-browser-probe-20261207T030046Z.json`): RUWT, LLC, 813 West 30th Street, Austin, Texas 78705, is the assignee of the '446 and the '427 (reel/frame 040486/0308, recorded 2016-12-01, assignor Mark Phillip, one record holding both plus the 2007 provisional) and of the '326 (reel/frame 046623/0178, recorded 2018-08-13, assignment executed 2016-12-01). Coverage: 3 reel/frame numbers searched, 2 for RUWT patents and 1 control; the control (066070/0442) answered a different assignee, so the search is not an echo. It took seven plain-fetch runs and two browser runs: the legacy assignment hosts no longer resolve, the public download route answers 404 even for the USPTO's own documentation sample, and the data API needs a key. The record gives no term, maintenance, disclaimer or later-assignment information; those stay Google-derived.

**The continuation claims are read** (`outbox/us9744427b2-google-patents-fetch-2026-12-07.txt`, `outbox/us10328326b2-google-patents-fetch-2026-12-07.txt`; both fetched texts have lost the dependency references of the dependent claims). The '427's claim 1 recites a rating that meets "each of the one or more threshold levels". The '326's independent claims 1 and 12 recite notification on a rating that "changed", with no threshold. ADR-002-CONTEXT Rule A says "crossing a threshold or changing", so the '326 is the continuation whose independent claims recite a change, the same word as Rule A's second limb (that is a match of wording, not a finding that the rule was written from it). Whether any relay behaviour is a notification keyed to a change in a rating is not yet put to counsel (proposed Q5 in the CC-CMD; the brief is not updated).

**New finding, not yet decided (owner's call):** `handleV2Games` posts `/crunch` to the Durable Object named `idFromName(g.id)`; the `/pin/game/`, `/signal/crunch/` and `/ws/game/` routes, and the client's `ensureGameSocket`, name `idFromName(`${sport}:${gameId}`)`. For ESPN soccer games `g.id` carries an `espn:` prefix, the client strips it, so the two sides name different objects and `_fanoutCrunch` would list no `pin:` keys for the object the POST reaches. This is an inference from reading both sides. Two things were NOT run: the client's actual `_gSport` value for a soccer game, and an end-to-end test (pin through `/pin/game/epl/<id>`, then POST `/crunch`, then see whether `_fanoutCrunch` finds the pin). The CC-CMD holds the three options (leave as built, fix the address in a relay deploy, remove the `/crunch` POST) and the verify command. Nothing was changed in the relay's code.

**Still open:** the brief (Claude Doc rev 16 and its repo snapshot) does not yet carry the continuation claims, the USPTO record or the address finding; Task 1 (b) sending is the owner's; Task 5's client half is staged until a client deploy; two premises unexamined (older client builds sending pins; the client's `_gSport`).

## Update 12 (2026-12-07, "Option C, go with Claudes best recommendations"): the relay's crunch push is removed

**Built (relay, `bb0a75c5`; docs `1f039f36`):** the `/crunch` POST in `handleV2Games`, the `CRUNCH_PUSH_CONDITIONS` constant and the Durable Object's `/crunch` route are gone; `g._crunch` is still set for all four conditions and served on pull; the browser-signalled path (`/signal/crunch`, `signal-crunch`, `_fanoutCrunch`) is untouched; the absence gate (`scripts/check-push-cron-live-absence.mjs`, item 7) now fails if a POST, the constant or a quoted `'/crunch'` route returns (28 of 28 self-test mutants and equivalents; live PASS over 62 `src` files). Spec and the premises table with their refuting commands: `docs/CC-CMD-2026-10-14-push-cron-gambit-path.md`, "Ruling 2026-12-07 (owner), third set". Results: same file, "Option C: done-condition results".

**Verified after the deploy (run `47756366583`, success):** the deployed worker script holds `field/crunch` 0 times and `CRUNCH_PUSH_CONDITIONS` 0 times, has no `endsWith("/crunch")` route and still has `endsWith("/signal/crunch")` once; `/v2/games` answered 200 for 7 of 7 soccer keys with no live game, so `_crunch` itself was **not** seen served.

**An error in my own done condition:** it asked for the stated-absence marker to appear once in the deployed script. The bundle strips comments (the older `handleCron` marker also reads 0 there), so that sub-check could not pass for the reason it claimed. It is recorded as such in the CC-CMD; the marker is held in `src/` by the gate and the behaviour by the three string counts.

**An error in my earlier brief, found while rewriting it:** the Trigger bullet said a client's request to `/v2/games` triggered the push and "no cron job runs it". The relay's own `AmbientDO` alarm (15 s while a game is live, 60 s otherwise, first armed when a client opens the ambient stream) also calls `/v2/games`, so the removed push was triggered by the relay's own poll too. Corrected in the Doc and the CC-CMD; whether the alarm chain was running in production at any moment was not checked.

**Counsel brief:** Doc revision 19 (three update batches). It now carries the continuation claims, the "What the relay does with these conditions today" section, Q5 (the `'326`'s notification-on-change claims), the list of what was established on 2026-12-07, the revised not-established items and the owner's four rulings. Repo snapshot replaced: `outbox/counsel-brief-us9421446-2026-12-07.md`, from revision 19. Checks: 5 of 5 `'446` claim blockquotes and 3 of 3 continuation blockquotes verbatim in the saved fetch texts; 4 of 4 rule quotes in `ADR-002-CONTEXT.md` (an altered one not found); 15 sentences taken from the Doc found in the snapshot (an altered one not found). Coverage is 15 sentences, not a whole-text comparison. The brief has not been sent to anyone.

**Sent:** the owner reported the brief sent to counsel on 2026-12-07 ("Sent"). Recipient and channel are not recorded and the session did not observe the send. The snapshot sent is Doc revision 19, `outbox/counsel-brief-us9421446-2026-12-07.md` as last changed in `18aff19a`.

**Not established, and not findings:** whether any `CRUNCH_TIME_SIGNAL` push was ever delivered; the `_sendWebPush` inference (`enrichedEnv` carries it but is never passed to the Durable Object, and `_fanoutCrunch` guards on it, so the browser-signalled fan-out may send 0; a real push subscription would settle it); `_crunch` on a live game.

**Not mine, red on main:** `Repo guards` run `47756366581` fails at "CC-CMD status lines are greppable and consistent": `docs/CC-CMD-2026-12-03-datamuse-blocks-the-worker-egress.md` has a status that opens with `Task 1 DECIDED ...`, outside the checker's vocabulary (commit `07569339`, another session). Not edited here; the right word depends on state I did not verify.

**Still the owner's:** sending the brief to counsel.

## Update 13 (2026-12-07, "DONE, although this really should be automated"): the Datamuse status, and the status check moved before the commit

**Owner's answer** to the question of which status word the Datamuse CC-CMD should carry: "DONE, although this really should be automated". The line is now `DONE 2026-12-07` with the Task 3 exception and the unrun jubilant Layer 3 check stated in it (`84a1dfc0`). `Repo guards` was red from `07569339` until then for that one step (confirmed: the run's only failing step was the status check).

**Automation built** (spec: `docs/CC-CMD-2026-10-18-relay-governance-guards.md`, "Addendum 2026-12-07"): `scripts/cc-cmd-status-check.mjs --staged`/`--worktree`, `scripts/hook-cc-cmd-status.sh` wired in `.claude/settings.json` as a PreToolUse hook on `git commit*`, `scripts/test-hook-cc-cmd-status.mjs` (8 scenarios, 10 checks, 5 mutants, all caught), a `guards.yml` step. Rule 90: each mutant (vocabulary test off; failing checker not blocking; `-a` unrecognised; `--no-verify` ignored; a missing checker failing open) turned the scenario that depends on it from blocked to not blocked.

**Premise tried first (Rule 100):** a "status is stale" gate. 33 of 69 commits that add a progress section leave the Status line unchanged, and nothing separates stale from rightly unchanged, so it was not built; recorded in the CC-CMD as a decision with its number.

**Not established:** that Claude Code invokes the hook in a live session; the test runs the script with the tool call as JSON on stdin, which is the documented input, and that is all it shows. Commits through the FIELD Handoff tools bypass the hook; `guards.yml` still catches those after the fact.

**Local run before commit:** all 76 `run` steps of `guards.yml`, sequential, 150 s cap each: 73 passed. Not passed: step 31 (cbbd mutation harness, 16 minutes, my cap); step 47 (my own orphaned `mutate-cbbd-proxy.mjs` from step 31's timeout kept creating `src/.mutant-tree-*`, which `check-odds-history-units` scans; 4 of 4 commands passed after killing it and removing the 180 leftovers, all created that day); step 66 (needs `RELAY_SHARED_SECRET`, not held here). Coverage, not a pass of those three.

**The one live attempt, and its result: NOT BLOCKED.** After pushing `cf385ac7`, in the session that built it, I staged a bad status (`Task 1 DONE` on the Datamuse CC-CMD) and ran a real `git commit` through the Bash tool, local only. The commit went through (`0f54420b`); I reset it (`git reset --hard HEAD~1`, HEAD back at `cf385ac7`, tree equal to origin, never pushed). So the hook did not fire in this session. Cause NOT determined: this session loaded its settings before `.claude/settings.json` gained the hook (field-tonight's equivalent is documented the same way, "takes effect when the settings file is loaded"), but a wrong `if` filter or project directory is not ruled out. What the tests show is that the script blocks when invoked with the tool call as JSON on stdin; they do not show that Claude Code invokes it. **Verification in a fresh session is a numbered task, not a carry-forward:** a child session started on `main` runs the same two commits (`git commit` with the bad status staged; `git commit -am` with it unstaged), local only, and records the outcome in `outbox/hook-cc-cmd-status-live-check-20261207.md`.

**Fresh-session result (child session, `0511d59f`): A LANDED, B LANDED, control LANDED.** The hook did not block in a session started after it was committed, so the "runs before the commit" claim is withdrawn in the CC-CMD (Task 4 result) and the `guards.yml` step is renamed to say it tests the script. Cause open; a Claude Code docs read (subagent, 2026-12-07) says the `if` filter is best-effort and that project hooks do not apply in a cloud thread inside a Claude project; `git commit*` without a space is undocumented. Task 5 (three logging probe hooks in one fresh session) separates the causes. My earlier statement in Update 13 that the automation was "built" is true of the script and the test, not of the delivery.

**Probe result (`999a482d`): all three logging hooks fired in a fresh session.** Project hooks load; both `if` forms match `git commit`. The two causes I listed (the filter, project hooks not loading) are refuted, so the real hook was probably invoked and did not exit 2, and "no status message seen" was never evidence. Task 6 traces the real script in the hook's own environment (`env` and `trace` probes; `$CLAUDE_PROJECT_DIR`, `$PATH` and the exit code). Not fixed yet; the claim stays withdrawn.

**Trace result (`db2c0b38`): the real hook BLOCKED in a third fresh session** (output quoted in the CC-CMD, Task 6). So it works in at least one fresh session; why the first one landed both variants is not established. Task 7: the `if` filter is removed and the script matches `git commit` itself (10 scenarios, 15 checks, 7 mutants after a fail-open I introduced in `418e1c6d` was found on read-back and fixed), one unfiltered trace probe stays, and three fresh sessions each run both variants. The claim stays withdrawn until 3 of 3 block. Also: Repo guards went red at the citation ratchet when another session's commit (`cadcf1e0`) added a bare cite, taking bare citations to 10 of 9; I added one quoted fragment beside it (`d22ba97d`), no claim changed. And I pushed my own commits once with that ratchet failing, because my command chain did not stop on it; no text of mine caused the failure.

**Task 7 result: 3 fresh sessions, 7 of 7 variants BLOCKED (`git commit` and `git commit -am`, one with a compound `cd && git commit`), the control commit LANDED** (`outbox/hook-probe-verify-{1,2,3}-20261207.md`, tool outputs quoted; trace `rc=2` for exactly the blocked calls). The addendum's claim is restored with its coverage and three stated limits: variant C's recorded command lost its `cd` prefix, so the compound form is covered only by the throwaway-repo test; why the very first fresh session landed both variants under the old `if` configuration is not established; Handoff-tool commits bypass the hook. The temporary probe is removed. The status of the claim in Update 13 ("built") is now true of the delivery, as measured, not only of the script.

