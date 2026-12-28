# Session 2026-12-27: GIO journalism pass 2, landed on main with fixes (relay half)

Owner: "Land with fixes, let's reconcile everything and propose how to write lineups.json."
Branch pass 2 came from: `origin/antigravity/gio-journalism-pass2` (`87c3310e`). Its own record: `outbox/cc-session-2026-12-27-gio-journalism-pass2.md` (its "Not verified" list is closed below).

## HEAD progression (relay)

`59a30381` (origin/main when this began) -> `e569e54d` merge of pass 2 -> `ea00a88d` -> `7b187a8d` -> `f422cc9f` -> `8196f89b` -> `dc6ddb20` -> the commit that carries this document, the CI wiring and `docs/CC-CMD-2026-12-27-bsd-lineups-capture.md`. The client's `CONTRACTS.md` mirror landed first, as `6930015c` in jubilant-bassoon (push client first, then relay).

## What pass 2 got wrong when run on real data

Pass 2's checks used synthetic fixtures; every defect below was found by running the module on stored captures of finished matches.

| # | Defect | Evidence | Fix |
|---|---|---|---|
| 1 | The shot's side was read from `is_home`. BSD's shotmap carries `home`. Every shot counted for the away team. | 2,305 real shots in 80 matches: `home` on 2,305, `is_home` on 0. On a real EPL match all 23 shots fell to the away side. | `ea00a88d`. A shot with no boolean side makes the finding `unavailable` and says so. |
| 2 | Own goals were excluded by `goal_type`. The shot field is `gtype` (`regular`, `penalty`, `own`). | `outbox/gio-shot-side-orientation-probe-2026-12-27.out`: goal-type shots grouped by `home` equal the final score in 80 of 80 matches. | `ea00a88d` |
| 3 | The R2 prefix map was keyed on slugs; the archive stores competition labels ("La Liga", "Serie A", "UEFA Champions League"...). Only EPL, Bundesliga and MLS reached R2. | `outbox/gio-r2-prefix-by-label-probe-2026-12-27.out`: 14 labels x 6 matches = 84; 80 resolve (EFL Cup 4 of 6; conference qualifying 0 of 6, left unmapped on purpose). | `7b187a8d` |
| 4 | The finding fired on shot share alone, then wrote "out-created ... by 2.14 to 3.06 xG" for a team that had the lower xG. | Real Stoke 1-2 Wrexham (214247): Wrexham 3.06 xG to 2.14 on 10 shots to 21. | `f422cc9f`: the statement names what fired; xG direction is read from the sign; estimated-xG shots are counted in `limits`. |
| 5 | The finding was drawn from the in-play copy of a match's stats. | `outbox/bsd-stored-copy-2026-12-26.md`: 22 of 29 compared stored copies held fewer shots than BSD served (25 against 28 on Chelsea v Aston Villa). `src/bsd-finalize.js` replaces them hourly, 10 a run. | `dc6ddb20`: the finding waits for the object `bsd-finalize` marks `final`. |
| 6 | `GET /v2/gio/player` and the journalism route's `actorMemory` read `bsd/<prefix>/<id>/lineups.json`. The bucket holds none. | 0 of 1,783 stored matches across 15 prefixes; `git grep lineups.json` finds only the pass-2 module. | `8196f89b`: route unrouted, `actorMemory` served as `[]`, code kept and marked STAGED with unblock criteria. The key-actor name now reads the incident's `player` (it read `player_name`). |

## Verified here (commands in the commits)

- `node scripts/check-gio-r2-depth.mjs`: 18 sync + 3 async rows on five real finished matches (exact figures asserted, e.g. `Gladbach out-created Schalke by 2.25 to 1.28 xG`, with no shot count, since 22 shots to 12 is under twice) and one real lineups+incidents pair. `--mutate`: 23 of 23 caught (updated 2026-12-28; the first landing had 16 + 3 and 18). Each new row was run on the old source first and failed there.
- `check-gio-journalism` 15 of 15, `--mutate` 12 of 12; `check-route-provenance` PASS; `check-gio-v1` PASS; `check-recap-assembles-context` passed; `check-empty-catches --baseline=0`; `absence-collapse-ratchet.sh`; `check-no-bdl`: PASS; `check-doc-checks-always-run.py` OK with the new step (106 run steps in `guards.yml`, 195 pre-deploy in `deploy.yml`).
- Probes, each printing its coverage (Rule 91): shot orientation `checked 80 of 80`; prefix by label `14 labels x 6`; lineups against incidents `checked 40 of 40` (37 conserve exactly, 3 named null ids on BSD's side, 0 unexplained).
- The wiring: `scripts/check-gio-r2-depth.mjs` and `--mutate` run in `deploy.yml` and `guards.yml` (the closed item 2 of the pass-2 doc). `CONTRACTS.md` is byte-identical in jubilant-bassoon (`6930015c`; the closed item 1).

## Rule 24: the autonomous path

`assembleContext` is called at 5 sites, 4 inside `handleJournalismCycle` (15-minute cron) and 1 in `executeGameBriefBackfill`. The new `gio_archive_editorial` block (priority 35, budget 240, skipped above 360 tokens, finals only, fail-independent) calls `handleV2GioJournalismRoute` in process per game. **Its cost per game is not measured.** The post-deploy probe times `/v2/gio/journalism` on the live Worker per game and records it (task below).

## Not verified, and the unblock

- **Deploy held by the owner.** After the push the owner said "Don't change shots right now", then "Relay as well. All three". Deploy run 52161317915 was force-cancelled at step 39 of 233, before `Deploy to Cloudflare Workers` started; `main` carries pass 2 and the live Worker does not. The unconditional checks of the other run on that commit (Repo guards) were left running. Release: dispatch `deploy.yml` on `main`.
- **Deploy and live read.** Nothing was deployed when this was written. The post-deploy probe (live `/v2/gio/journalism` for one final game per label; `analyses.process` reached for the 13 mapped labels; `actorMemory` is `[]`; `/v2/gio/player` no longer answers 200; time per game) runs after `deploy.yml` finishes and is committed as `outbox/gio-journalism-post-deploy-probe-2026-12-28.mjs` and `.out`.
- **STAGED: the player route and actor memory.** Blocked by: no `lineups.json` is written. Unblocked when `docs/CC-CMD-2026-12-27-bsd-lineups-capture.md` is built and its done condition passes. Verify: the done-condition item 3 in that document.
- **`computeR2FaultLines`** and **`teamCallbacks`** were not run on real captures here (fault lines read `incidents.json`, which exists; they are exercised by the check's synthetic rows only).
- Full `gate-sweep.mjs` was not run.
- The laboratory and field-tonight halves of pass 2 are a separate landing (their own session docs).

## Continuation, 2026-12-28 (owner: "Release", then "Adapt to the parallel session, not the other way round")

**What changed under this session.** A parallel session reverted pass 2 off `main` at 23:03Z on 12-27 (`b593ad73`) so its shot-definition change (`221384b2`, `src/shot-figures.js`, `outbox/cc-session-2026-12-27-shot-definition.md`) could deploy alone, left pass 2's shot edits in `outbox/gio-r2-depth-shot-edits-2026-12-27.patch`, and deployed (run 52188873440 and 52201129880 green). Its later push `9ef4f785` failed the gate "no aggregate launders an unknown into a number" (in its own `scripts/apply-recap-shot-corrections.mjs`, the tally reduce); it fixed that in `89112f8d`, which this session merged and re-ran green.

**Adapted to it, not the other way round.** Following that session's own restore recipe: revert of the revert (`9d98256e`), the patch applied (`ac933bab`), and the census line it said was required (`gio-r2-depth.js`: 3 reads, `scripts/check-shot-figures.mjs`). Then the process finding's own shot rule was replaced by the module's (`8d982897`): the old 0.40 share bar and the finding's own count wording are gone; a count appears only where `disagreesWithScore('soccer', ...)` says so.

| change | evidence |
|---|---|
| Shots fire alone only if xG is unusable or the side with more shots also had at least as much xG (the agreed share-only rule). | Real Stoke 1-2 Wrexham (21 shots to 10, xG 2.14 to 3.06) is now `nothing_notable`; row P5d. |
| xG is usable only when every COUNTED shot has a number BSD measured. | A premise tried and corrected: I had written "estimated xG is all-or-nothing". One command over the 80 sampled matches: 7 have exactly one estimated shot, and in all 7 it is an own goal (`type=goal gtype=own`), which the shot module does not count. So estimated own goals do not make a match unusable (row P5g, mutant M19), and an estimated or missing xG on a counted shot does (M20). The census figure "18 of 1,786 estimated on every shot" stands for counted shots. |
| Rate on real matches. | `node outbox/gio-process-trigger-rate-probe-2026-12-28.mjs`: `checked 80 of 80 sampled matches`, 63 decided, the finding fires on 6 (3 on xG, 3 on shots alone), 3 of the 6 state a shot count. The old rule fired on 11 of the same 63. Coverage is 80 of about 1,900 archived soccer rows. |
| Two new real captures. | Lyon 1-2 Marseille (27 shots to 6, xG 1.39 to 0.96) and Chelsea 0-2 Aston Villa (19 to 9, xG 1.44 to 1.42), added to `outbox/fixture-bsd-process-cases-2026-12-27.json` from the bucket. |
| The unreachable "winner created" xG wording is now "xG was level at A each". | With the new trigger the winner can never have more xG when the finding fires; the old branch could not be reached, so its mutant (M12) survived until a row for the tie was written (12 x 0.25 = 6 x 0.5, exact in binary). |
| The mutation harness left `src/.gio-r2-mutant-<ms>.mjs` behind when a mutant survived. | `process.exit` inside a `try` skips its `finally`. Shown on the old code (1 leftover file) and the new (0); `3dde8762`. |

**My own defect, found by a guards run.** The lineups CC-CMD opened its Status with `PROPOSED`, outside the vocabulary, and turned Repo guards red on `49972f25` and `f62fe83d`. `72568076` made it `FILED`; guards run 52186820338 is green.

**CONTRACTS.md** carries the new rule; the client copy was pushed first (jubilant-bassoon `7547c4e4`) and is byte-identical.

**Carried, with a home.** `gio_archive_editorial` stays dormant (it returns an empty string at all five `assembleContext` sites, probed 12-27); wiring it, and where its text sits against the shot module's one-statement-per-prompt rule (`statesShooting` matches three line prefixes and the editorial packet's `Approved claims` lines are none of them), is `docs/CC-CMD-2026-12-28-gio-editorial-wiring.md`. The null-id parser rules and the backlog timing are in the lineups CC-CMD.

**Deployed and read live (2026-12-28).** `deploy.yml` run 52316018179 on `4ad09188`: the `verify` and `deploy` jobs both succeeded. The post-deploy probe is
`outbox/gio-journalism-post-deploy-probe-2026-12-28.mjs` (output `.out`, `RESULT: PASS`). Its own coverage line reads: 14 games of 14 labels (the newest finalized
regular-season row of each, one game per label), 5 of 5 captured fixtures compared, 28 finalized postseason rows with a BSD id left out. What it showed:

| claim | evidence in the `.out` |
|---|---|
| The deployed relay holds the new shot rule. | The 5 captured matches (Schalke 2-1 Gladbach, Stoke 1-2 Wrexham, Coventry 1-3 Chelsea, Lyon 1-2 Marseille, Chelsea 0-2 Aston Villa): the live `analyses.process` equals the production function run on the same capture, statement, facts and limits (5 of 5 identical). Lyon-Marseille reads "(27 shots to 6)" and Schalke-Gladbach words no count. |
| `analyses.process` is reached for the mapped labels. | 14 of 14 answered 200 with an object: `nothing_notable` 11, `unavailable` 2 (the two August qualifying rounds), `not_applicable` 1 (the unmapped qualifying round). A `found` answer is read only on the 5 fixtures; the newest game of a label is mostly aligned. |
| `actorMemory` is `[]` and `/v2/gio/player` is not served. | `actorMemory` is checked on every answer. `GET /v2/gio/player` answered 404. |
| Time per game. | 19 calls, median 378 ms, max 571 ms. |
| The checker can fail. | Section D of the probe: six spoiled bodies are each reported, and the unspoiled one is not. |

**Two defects in the probe itself, found by its first run (the run printed FAIL (6), and the cause was read before anything was explained).** (1) MLS answered
404: the newest MLS row is a postseason row (`series_key` set); D1 holds it in `postseason_games` (0 rows in `regular_season_games`, measured) and the route reads
`regular_season_games` only, the same limit the April to June playoff-rows answer found. The probe now asks the newest regular-season row and prints the count of
postseason rows left out. (2) The five fixtures were asked by D1 id and the answer echoes the ESPN id, so the probe's echo assertion failed; it now compares to the
id parsed from the D1 id. Neither is a defect of the deploy.

**Not read live:** a `found` process answer on a game that was not captured; the route on a game whose stored copy is not yet final (named `unavailable`, seen for the two August rows).

**The laboratory and field-tonight halves, landed (2026-12-28).** Both keep `src/ArchiveBrief.fs` byte-identical (`cmp` says identical at the time of each commit) and follow the relay's shot rule.

| repo | on `main` | evidence |
|---|---|---|
| field-tonight | `0f3dee1` (merge of `antigravity/gio-journalism-pass2` on top of the parallel session's `cd50a26`), docs `a5195f5` | Local confidence gate 15 of 15 (100%). `verify` run 52326611098 success; deploy success; the live `version.txt` equals the commit. Suite 1546 of 1546; 5 new mutations 5 of 5 caught on the merged tree. |
| field-laboratory | `248fe9a1` (code `0e563d27`) | Suite 708 of 708; 11 new mutations 11 of 11 caught. Full gate `verify-full.yml` run 52330564355 on `0e563d27`: 19 of 19 jobs success, including "Confidence gate (>= 95)". Push runs on `248fe9a1`: `verify` 52339406949 and `guards` 52339406798 success. |

Not done, and where it is recorded: field-tonight's record says the page draws `actorMemory` only (`teamCallbacks` is decoded and drawn nowhere) and gives the unblock criteria for reading a dossier on the live page. Tonight's mutation record carries 1377 earlier verdicts that were not re-run here. The editorial wiring and the lineups writer wait for the owner.
