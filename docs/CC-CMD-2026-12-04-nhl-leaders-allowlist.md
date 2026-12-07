# Claude Code Command — the relay's `/nhl` route serves the two NHL leaders paths the page has asked for since 2026-06-01

**Date:** 2026-12-04
**Branch:** main — commit directly, no feature branch, no PR
**Repos:** field-relay-nba (this file; the vendor probe and the allow-list), jubilant-bassoon (the page: `src/legacy/field.js`, `fetchNHLPlayoffLeaders`; its CC-CMD `docs/CC-CMD-2026-12-04-layer3-adjacent-client-defects.md`, Section 7, which holds the measurements on the deployed page and the client half of the fix)
**Type:** fix — relay allow-list, paired with a client change. Rules 60 and 70.
**Status:** DONE 2026-12-06, recorded 2026-12-07 ("Result, 2026-12-07" below). Task 1 (the vendor probe) ran 2026-12-04: run 47332294760, 8 of 8 answered, both controls fired. Task 2 (the client derives the season) was live 2026-12-04. Task 3 (the relay allow-list) landed 2026-12-06 in `2303ed6f6`, and the relay's own base now answers the page's requests. Two things are not shown, both named in that Result: Done 2's "before" half, and the Rule 45 question for the host, which is the owner's.
**Origin:** the owner's standing order "Fix all reds: decisions: Go with Claudes best recommendations and state what they are". Layer 3's test F03 is red because the page's first load makes two requests the relay refuses; the client CC-CMD's Section 7 traces them.

## Why

The page's `fetchNHLPlayoffLeaders` runs once per page load, from a 3-second boot timer (`setTimeout(nhlPlayoffLeadersPrefetch, 3000)` in `src/legacy/field.js`; nothing else calls it), keeps the answer for 15 minutes in memory and in `localStorage`, and asks this relay for:

```
GET /nhl/v1/skater-stats-leaders/20252026/3?categories=points,goals,assists&limit=10
GET /nhl/v1/goalie-stats-leaders/20252026/3?categories=wins,goalsAgainstAverage,savePctg&limit=10
```

`/nhl/*` forwards to `api-web.nhle.com`, but only for the paths `nhlAllowed` lists: five exact (`NHL_ALLOWED_EXACT`) and six prefixes (`NHL_ALLOWED_PREFIXES`), none of them a leaders path. The two requests get `403`, header `X-RELAY-Error: nhl-path-not-whitelisted`, body `NHL path not allowed`. The page reads a non-2xx as "no data": `sk` and `gk` are both null, the function returns its stale cache or `{}` before its `catch`, and `captureFieldError` is never called, so the refusal is silent. The journalism prompt's `[PLAYOFF STATS:]` tag is built only from that cache, so through this relay it has never had data to build from.

Read 2026-12-04 over the full history (7,890 commits, not shallow): `git log -S'stats-leaders'` finds **0 commits** that add or remove either path. The allow-list was never wrong about them; nothing ever allowed them. The page has asked since 2026-06-01.

**An inherited claim, now read.** The client's comment above `fetchNHLPlayoffLeaders` says both endpoints were "VERIFIED via cors-probe runs 20260601T194319Z (skater) + 20260601T194440Z (goalie) — both returned 200 with documented shape". The two result files are not in jubilant-bassoon's tree; they are in its history: added by `8a3c8e6bb` and `ad6d89212` (2026-06-01), deleted by the outbox cleanup `31727e470` (2026-06-19). Read with `git show 8a3c8e6bb:outbox/cors-result-20260601T194319Z.txt` and `git show ad6d89212:outbox/cors-result-20260601T194440Z.txt` in that repo. What they show: `cors-probe.yml` is a plain `curl` from a runner at the URL in a trigger file, so both requests went to **the vendor** (`api-web.nhle.com`), not to this relay; the vendor answered `HTTP/2 200`, `content-type: application/json`, on 2026-06-01, and the rows carry `lastName.default`, `teamAbbrev` and a numeric `value`, the fields the page's builder reads. Two limits. The queries were not the page's: `limit=5` where the page sends `limit=10`, and the goalie categories `savePctg,goalsAgainstAverage,wins,shutouts` where the page sends `wins,goalsAgainstAverage,savePctg`. And a vendor read says nothing about this relay: `scripts/live-route-probe.mjs` records (measured 2026-10-11) that four route blocks (lineups, both broadcasts routes, `/nhl-stats/*`) were never live while their documents were closed, because the probes behind those documents called the vendor directly from a runner. So the client's claim is true of the vendor on 2026-06-01, silent on this relay, and older than 14 days (Rule 73). Task 1 re-measures the vendor with the page's own query; Task 3 reads the relay.

(An earlier draft of this file said no such artifacts exist in any clone. That was wrong: the search covered each clone's tree and its file contents, and the files are in history only. `git log --all --name-only` over file names found them.)

## BUILD-ON-A: existing CC-CMDs and session docs searched by content, not title

`docs/`, `outbox/`, `CONTRACTS.md` and `HANDOFF.md` searched 2026-12-04, before this file existed, for `nhl-path-not-whitelisted`, `NHL_ALLOWED_PREFIXES`, `NHL_ALLOWED_EXACT`, `nhlAllowed`, `stats-leaders` and `playoff leaders`.

- `CC-CMD-2026-06-26-nhl-nhle.md` — the NHL V2 migration. Its Change 5 adds the draft paths to `NHL_ALLOWED_EXACT` and `NHL_ALLOWED_PREFIXES`, so the list has been extended by a CC-CMD before, one path family at a time. The route and its allow-list date from `faab85a10` (2026-05-17, "Add NHL relay route"), the first commit that contains `NHL_ALLOWED_EXACT` or the header `nhl-path-not-whitelisted`. No Status line; nothing in it rules on leaders.
- `CC-CMD-2026-10-11-nhl-shift-charts-on-ice.md` — DONE. Rules that a second HOST needs its own base constant and its own route, not an allow-list entry. These two paths are on the host `NHL_BASE` already names, so that ruling does not bind them and they join `NHL_ALLOWED_PREFIXES`.
- `CC-CMD-2026-11-30-nhl-team-summary-route.md` — DONE. Its header cites the owner direction "NHL change approved" (2026-11-30) for `/nhl-stats/team/summary`; that approval was for that path and is not borrowed here (this file's authority is the standing order in Origin, and the owner can overrule it). Its done condition is the convention reused here: `scripts/live-route-probe.mjs` reads the new path as refused before the change (run 46479705999) and as served after it (run 46487562897).
- `outbox/cc-nhl-series-gsax-403-2026-07-11.md` — the same 403 header from a different cause: `pathname.startsWith('/nhl')` had no trailing slash, so `/nhl-gsax/…` and `/nhl-series/…` reached `nhlAllowed` ahead of their own handlers (fixed in that session's Task 4). Here the paths are genuine `/nhl/…` paths that `nhlAllowed` has never listed.
- `outbox/precedents-source-clearance-2026-11-26.md` — the Rule 45 precedent survey. Its only "playoff leaders" hit is the NBA source decision (ADR-003, stats.nba.com). Its line 218 reports that the Source Cleanup Audit (Drive) lists `NHL api-web` as YELLOW (re-point under Option B, remove under Option A), that the Option B ADR does not name NHL, and that no Rule 45 text for it exists. The Drive documents were not re-read here. That is the owner's question and nothing here decides it (see Not to do).

No ruling or hold in any of them is undone or worked around by this file.

## Probe block (Rule 87.1; run from base commit `0669f7769`)

```
git log --oneline -1                                   # 0669f7769 chore: undeployed src watch
git rev-parse --is-shallow-repository; git rev-list --count HEAD    # false, 7890
git log --oneline -S'stats-leaders' | wc -l            # 0
grep -an "NHL_BASE =\|NHL_ALLOWED_EXACT = \[\|NHL_ALLOWED_PREFIXES = \[\|function nhlAllowed\|function nhlCacheTtl" src/index.js
```

The `/nhl/` handler (read 2026-12-04): `cleanPath` is the pathname without `/nhl`, `nhlPath` is `cleanPath` plus the query string, the allow-list judges `cleanPath` only, and the forward is `relayFetch(NHL_BASE + nhlPath, NHL_HEADERS, nhlCacheTtl(cleanPath), 'nhl', ctx)`. So the query string reaches the vendor unchanged, and the TTL comes from `nhlCacheTtl`, which returns 30 seconds for any path it does not name (standings: 3,600 s; schedule: 300 s).

## What each claim rests on (Rule 100: the premise, the one thing that could refute it, the result)

| # | premise | refuting command or read | result |
|---|---|---|---|
| 1 | The relay refuses the paths because nothing ever allowed them, not because a change removed them | `git log -S'stats-leaders'` over the full history | **Confirmed, 0 commits.** |
| 2 | The vendor serves both paths today | Task 1, S-REG and G-PAGE | **Shown, 2026-12-04 12:13Z, run 47332294760:** HTTP 200 on both (also 200 on 2026-06-01, per the two `cors-probe` artifacts above; those queries were not the page's). |
| 3 | The page's own query returns rows the page's builder can read (`lastName.default`, a numeric `value`, `teamAbbrev`) | Task 1, per-category `readable` counts | **Shown:** 10 rows and 10 readable in each of the six categories (points, goals, assists, wins, goalsAgainstAverage, savePctg). |
| 4 | 20252026 game type 3, what the page asks today, has rows | Task 1, S-PAGE and G-PAGE | **Shown:** state `rows` on both (9,931 and 9,938 bytes). The page's request is answered today with last season's playoffs. |
| 5 | 20262027 game type 3, what a derived season asks today (no 2027 playoffs yet), answers rows, empty arrays or an error | Task 1, S-NEXT and G-NEXT | **Shown:** HTTP 200 with empty arrays on both (37 and 50 bytes, state `empty`), not an error. So the client needs no playoff gate to stay green on the F03 check: an empty answer is a 2xx. Not shown: what the vendor answers for the new season between July 1 and its first game (see Result). |
| 6 | The vendor looks at the season at all | Task 1, S-REG (20252026/2) against S-NONE (20992100/2): the two differ in the season only | **Shown:** S-REG 200 `rows`, S-NONE 404 `{"message":"Not Found",…}`. The vendor tells an unknown season from a known one. |
| 7 | A vendor read says what the relay will serve | Task 3 re-runs the same eight requests with `--base` on the relay | **Not assumed.** `scripts/live-route-probe.mjs` records the opposite case. |
| 8 | Opening the relay first would be harmless | reading `getNHLPlayoffLeadersForGame` and `buildSeriesContextTags` in `src/legacy/field.js` | **Refuted by reading, not run.** Neither has a playoff gate: the first matches on sport and team abbreviation, the second emits `[PLAYOFF STATS: …]` for any game that carries `playoffLeaders`. While the page still asks for 20252026, an NHL game of the 2026-27 regular season whose team is in last season's playoff leaders would carry last season's playoff leaders into its journalism prompt. The client changes first. |

## The change

**Task 1 — the vendor probe (built 2026-12-04).** `scripts/nhl-leaders-probe.mjs` sends eight requests with the relay's own header set (`NHL_HEADERS`, kept equal by its self-test) to the vendor, or to `--base`: the page's two (S-PAGE, G-PAGE), the derived season's two (S-NEXT, G-NEXT), `current` for both (S-CUR, G-CUR), a positive control (S-REG: 20252026 game type 2, a finished regular season, must read as rows) and a negative control (S-NONE: 20992100 game type 2, must not). It prints per-request status, a one-word state (`rows`, `empty`, `unreadable-rows`, `no-categories`, `not-json`, `http-NNN`, `no-answer`), per-category row and readable-row counts and a first-row sample, and ends with `COVERAGE: N of 8 requests answered; ...`. Exit 0: eight answered, both controls fired. Exit 1: not observable. Exit 2: a control answered and did not fire. It decides nothing else.

- `scripts/mutate-nhl-leaders-probe.mjs`: 71 mutants, each of which the self-test must turn red. The self-test runs the real script as a child process against a stub vendor in eleven worlds (a good vendor, the derived season 404, a negative control that returns empty arrays, a vendor that ignores the season, a positive control that is 404, unreadable or not JSON, a partial run, a short run with a wrong control, a dead negative control, and the relay's own refusal), each with the exit code, the coverage line and the artifact it must give. First run: 66 of 71 caught; the five that were not were gaps in the self-test (no assertion on the printed record lines, row counts, the refusal body, the ABSENT marker for `teamAbbrev` and `value`, or a 3xx), and the self-test was strengthened, not the mutants dropped. `git status` then showed the harness had polluted `outbox/` (a mutant of the base check let the self-test's bad-base child run against `http://example.com` and write three artifacts); the child now has a loopback base and a temp `--out`, and the harness fails with `POLLUTED` if `outbox/` differs afterwards, which a sabotage mutant proved it can do. Last run: 71 of 71 caught, `outbox/` as found.
- `.github/workflows/nhl-leaders-probe.yml`: dispatch-only, optional `base` input, artifact committed by `scripts/probe-commit-retry.sh`. Wired into `guards.yml` (self-test and mutants) and `deploy.yml` (the self-test, because it reads `src/index.js` and a src-only push does not run `guards.yml`).
- Done: dispatch it with no input, read `outbox/nhl-leaders-probe-latest.txt` and the JSON from `origin/main`, and record the states, the counts and the samples in the result section below.

**Task 2 — the client derives the season first.** `jubilant-bassoon` `docs/CC-CMD-2026-12-04-layer3-adjacent-client-defects.md`, Section 7, Task 7(b). Whether it also gates on the playoffs is Task 1's reading of S-NEXT and G-NEXT. Deployed and live before Task 3.

**Task 3 — the relay allows the two paths, after Task 2 is live.** In `src/index.js`: `/v1/skater-stats-leaders/` and `/v1/goalie-stats-leaders/` join `NHL_ALLOWED_PREFIXES`, and `nhlCacheTtl` gets a leaders TTL (the page's own cache is 15 minutes and the vendor itself sent `max-age=10` and `max-age=4` on 2026-06-01; the value is chosen with a Rule 78 read of the existing TTL constants and of how `relayFetch` stores them, not from memory). `CONTRACTS.md` gets the entry, copied identically to jubilant-bassoon's copy (Rule 86). `scripts/live-route-probe.mjs` gets a block for the two paths (Rule 62: the 2026-11-30 precedent), run before the change (FAIL, refused) and after it (PASS). Then `nhl-leaders-probe.yml` is dispatched with `base` set to `https://field-relay-nba.jeffunglesbee.workers.dev/nhl`.

**Task 4 — record it.** The result in this file, the session doc and HANDOFF, and in the client CC-CMD's Section 7; then the client re-dispatches `layer3-mutation.yml` (its Task 7(d)).

## Done condition (Rule 89: each names the artifact that proves it)

1. Task 1: `outbox/nhl-leaders-probe-latest.txt`, committed by the runner, contains `COVERAGE: 8 of 8 requests answered` and `VERDICT: both controls fired` (exit 0). If the run is red, the artifact is the same file, its reason is quoted in the result section, and the remaining Tasks are re-planned from it rather than from this file's expectations.
2. Task 3, before: `outbox/live-route-probe-*.json` reads the new block as `refused`. After: the same block reads as served, with rows the builder can read.
3. Task 3, after: the workflow dispatched with the relay base prints `COVERAGE: 8 of 8 requests answered` and each of the eight ids in the same state as in Done 1, or a recorded reason for each that differs.
4. The client's: its next `layer3-mutation.yml` run prints `coverage: 25 of 25 mutants as declared` with `control red: none`, and the deployed page's `/nhl/v1/skater-stats-leaders` and `/nhl/v1/goalie-stats-leaders` requests answer 2xx.

## Not to do

- Do not open the relay's allow-list before the client stops asking for 20252026 (premise 8).
- Do not add any other `/v1/*` path, change another path's TTL, or touch `NHL_STATS_BASE` and its list.
- Do not add the two paths to the client's `KNOWN_RESPONSES` table in the meantime: that would record the defect as expected.
- Rule 45 (no legal verdicts): these two paths are on `api-web.nhle.com`, the host `/nhl/*` has proxied since 2026-05-17. This file makes no assessment of that host's terms. Flagged for human review: as `outbox/precedents-source-clearance-2026-11-26.md` reports (line 218), the Source Cleanup Audit in Drive lists `NHL api-web` as YELLOW (re-point under Option B, remove under Option A), the Option B ADR does not name NHL, and no Rule 45 text for the host was found. No new host is added; whether to keep using this one is the owner's decision, and an answer of "remove" or "re-point" overrides Task 3.

## Result

**Task 1, read 2026-12-04 12:13Z.** Run 47332294760 (`nhl-leaders-probe.yml`, dispatched on `1fb0942c0`, no `base` input, so the vendor). Artifacts committed by the runner in `f7f519b67`: `outbox/nhl-leaders-probe-latest.txt` and `outbox/nhl-leaders-probe-20261204T121355Z.json`. Printed: `COVERAGE: 8 of 8 requests answered; states {"rows":5,"empty":2,"http-404":1}; positive control S-REG fired; negative control S-NONE fired` and `VERDICT: both controls fired`. Conditions (Rule 73): a runner, the 2026-27 NHL regular season in progress, no playoffs under way.

| id | request | answer |
|---|---|---|
| S-PAGE, G-PAGE | the page's two, 20252026 game type 3 | 200 `rows`: 10 rows, 10 readable, in each of the six categories. Skater points leader Marner (VGK) 29; goalie wins leader Hart (VGK) 14. |
| S-NEXT, G-NEXT | 20262027 game type 3 | 200 `empty`: three empty arrays (37 bytes) and three empty arrays (50 bytes). |
| S-CUR, G-CUR | `current`, no season or game type | 200 `rows`: 10 readable per category. Skater points leader McDavid (EDM) 67; goalie wins leader Wallstedt (MIN) 18. |
| S-REG | 20252026 game type 2 (positive control) | 200 `rows`. Points leader McDavid 138. |
| S-NONE | 20992100 game type 2 (negative control) | 404 `{"message":"Not Found",…}`. |

What it decides:

- **The client derives the season and keeps game type 3, with no playoff gate** (Task 2). An empty 200 is what the vendor gives a season with no playoffs yet, and the page already reads empty arrays as no data.
- **`current` is rejected.** Its totals are regular-season sized (McDavid 67 points now, against 29 for S-PAGE's playoff leader and 138 for last regular season's), so it answers with the season in progress, and the page would print those leaders under a `[PLAYOFF STATS:]` tag. The probe did not read a season id from the rows, so "the season in progress" is an inference from the totals, not a reading.
- **Premise 7 is untouched.** Everything above is the vendor. The relay still answers 403 to both paths; Task 3's re-run with `--base` reads the relay.
- **Not shown: the vendor's answer for the new season between July 1 and its first game.** Today's S-NEXT is a season already under way. If the vendor answers 404 for a season that has no games yet, the page's request in that window would be a 404 and Layer 3's F03 would go red once, loudly, which is the signal to look. Unblocked by: the first July after Task 2 deploys. Verify: dispatch `nhl-leaders-probe.yml` and read S-NEXT and G-NEXT in `outbox/nhl-leaders-probe-latest.txt`; any state other than `empty` or `rows` is the finding.

## Result, 2026-12-07 (Tasks 2 to 4, and each Done condition against its artifact)

Every line below was read on 2026-12-07 from the artifact it names. The Status above is corrected to match.

| Done | artifact | reading |
|---|---|---|
| 1 | `outbox/nhl-leaders-probe-20261204T121355Z.json`, committed by `f7f519b67` (`nhl-leaders-probe-latest.txt` was overwritten by Done 3's run) | Met 2026-12-04, as in the Result above. |
| 2, before | none | **Not shown.** Block 1c of `scripts/live-route-probe.mjs` was added by `2303ed6f6`, the commit that opened the allow-list, and `grep -l stats-leaders outbox/live-route-probe-*.json` finds only `live-route-probe-20261206T232008Z.json` and `live-route-probe-latest.json`: no committed run read it against the closed list. The closed state is shown by premise 1 above and by the client's Layer 3 runs through 2026-12-06, where F03 named the two 403s (jubilant-bassoon `docs/CC-CMD-2026-12-04-layer3-adjacent-client-defects.md`, Section 7). |
| 2, after | `outbox/live-route-probe-latest.json`, probed 2026-12-06T23:20:08Z, committed by `787db6183` | Met. Finding "/nhl/v1/*-stats-leaders serves readable skater and goalie rows": PASS, `skaterStatus` 200, `goalieStatus` 200, `skOk` true, `gkOk` true. The artifact's own summary reads 7 pass, 0 fail, 1 unmeasured over 8 surfaces. |
| 3 | `outbox/nhl-leaders-probe-20261206T225959Z.json`, committed by `2049d7cdc`, base the relay's `/nhl` | Met. `COVERAGE: 8 of 8 requests answered; states {"rows":5,"empty":2,"http-404":1}; positive control S-REG fired; negative control S-NONE fired`. Per id: S-PAGE and G-PAGE 200 rows, S-NEXT and G-NEXT 200 empty, S-CUR and G-CUR 200 rows, S-REG 200 rows, S-NONE 404. That is the vendor's state for each id, none differing. |
| 4 | jubilant-bassoon Layer 3 Mutation run 47712708586 (2026-12-06 22:52Z on `cc1aab8b7`, success) | Met. `coverage: 25 of 25 mutants as declared (0 not judged, 0 not applied); control red: none`. |

**Order.** The client derived the season first (jubilant-bassoon `2319eb051`, deployed by Deploy gate run 47336072424 on 2026-12-04 12:40Z) and the relay allow-list followed on 2026-12-06 (`2303ed6f6`, 20:40Z), so premise 8 and the first "Not to do" held.

**What the record does not settle.** (1) `2303ed6f6` also carries the Datamuse scorer, a Courier flag and CBB team colours (its title names all four), so it is not single-concern; recorded, not rewritten. (2) The Rule 45 question for `api-web.nhle.com` is the owner's, and nothing this search found answers it: `git grep -c -i nhle -- 'docs/*.md'` finds 80 lines in 17 files here, and `git grep -n -i nhle -- 'docs/*.md' HANDOFF.md CLAUDE.md` piped through `grep -i 'owner\|rule 45\|accepted\|terms of\|licen'` leaves one line, the flag in "Not to do" above. Drive and chat were not searched. (3) The vendor's answer for the new season between July 1 and its first game is still not shown (the last bullet of the Result above).

**A different failure on the same client test.** From 2026-12-07 06:09Z the client's F03, F04 and F10 are red again, for the NBA scoreboard 403 and not for these paths: `docs/CC-CMD-2026-10-25-nba-boxscore-path-cdn-403.md`, ADDENDUM 2026-12-07.
