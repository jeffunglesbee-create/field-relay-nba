# Session 2026-12-03: the field-tonight plan's "Remaining Relay-Side Work", measured, then items 2, 3 and 5 built and verified live

**Ask:** the owner pasted the plan's section 2 with no instruction, then answered four questions: item 2 "Extend the builder (Recommended)" (their stated exception to LAB-FIRST-A), item 3 "Add offense and defense ratings", item 4 "Yes, read the terms (Recommended)", item 5 "CFB and CBB". Then "push it".
**Spec:** `docs/CC-CMD-2026-12-03-cross-sport-relay-plan.md` (premises measured before anything was built; Build record; Live verification; Owner decisions still open).
**HEAD progression (relay `main`):** `f9371c8` (start) to `36e54fe`, plus the runners' artifact commits. jubilant-bassoon: `9589e8b7` (CONTRACTS sync), `0bfc7c31` (builder).

## Commits

| repo | commit | what |
|---|---|---|
| field-relay-nba | `450e5ae` | item 3: `offensiveRating` and `defensiveRating` per side on `/v2/games?sport=cbb`; board map key `cbbd-board:v2:`; check 508/508, harness 413/413 |
| field-relay-nba | `a8f47a3` | item 2, relay half: `team_epa_recent.json` on both read paths of `/nflverse/<file>` |
| field-relay-nba | `9c7b4d1` | item 5: `note` for CFB (`NOTED_LABELS`) and CBB (`cbb_games.note`, lazy `ADD COLUMN`); 15-case check over the real probe artifact, 34 + 35 archive mutants |
| field-relay-nba | `96e2651` | item 5: one-off backfill (`college-note-backfill.mjs`, dispatch-only workflow, dry run by default); 19 assertions, 30 mutants |
| field-relay-nba | `6983a9f` | docs: build record |
| field-relay-nba | `36e54fe` | item 2: `nfl-recent-epa-live-verify.yml` and its script; 37 breakages, 32 of 32 mutants caught |
| jubilant-bassoon | `0bfc7c31` | item 2 builder: last 4 weeks vs season-to-date EPA per team (`aggregate_team_epa_recent`); 12 checks, 13 mutants |
| jubilant-bassoon | `9589e8b7` | CONTRACTS.md synced byte-identical (the identity check runs in both repos) |

## Verified end to end (Rule 61), with the artifact

- **Item 3:** `cbb-live-verify` run 47185839264, `outbox/cbb-live-verify-20261203T193118Z.json`, 22 of 22; 53 of 58 sides carry the five values, 5 carry `cbbd: null`.
- **Item 2:** `nfl-ngs-update` run 47185874975 wrote both files; run 47187360785 (`outbox/nfl-recent-epa-live-verify-20261203T193923Z.json`), 8 of 8, both served from R2, 32 teams, `seasonToDate` equal to `team_epa.json` on 4 fields for all 32, 96 of 96 deltas, one window (weeks 9 to 12).
- **Item 5:** backfill runs 47185878973 (dry), 47186126289 (17 CBB + 4 CFB written), 47187459280 (0 + 0: idempotent). D1: `cbb_games` 20 of 186 with a note; CFB 4 of 891. `/context/date/2026-12-04?include=cbb` serves `note`.

## Continuation: the port to field-tonight, the guards fix, the FPL probe (same day)

| repo | commit | what |
|---|---|---|
| field-relay-nba | `bb267af`, `f837ac1` | FPL squad-stats probe (dispatch only) and its artifact; run 47191940271, 9 of 9 verdicts true |
| field-relay-nba | `9a1efe4` | the owner's item 4 decision ("all three") recorded in the CFBD terms document |
| field-relay-nba | `4b2c277` | guards fix: Status opens with PARTIAL; the CFB seeder claim names `cfb_seeder_note`, check 17; 24 of 24 mutants |
| field-tonight | `14759cb`, `72a5685` | the NFL recent-EPA builder ported, R2 the only sink; 30 checks, 31 mutants; gate 14 of 14 locally |
| field-relay-nba | `e026b34` | the live verifier's `same-run` check retired for `stamps-present`; 34 of 34 mutants |
| jubilant-bassoon | `ba790d4b`, `d97904f0` | builder reverted and its outbox copy deleted; CONTRACTS synced |
| field-relay-nba | `34efd03` | `team_epa_recent.json` R2-only (allow-list entry removed), CONTRACTS names the new producer |

Verified end to end: field-tonight run 47194484461 (R2 write and read-back), relay live verify run 47194759721 (the route serves that object, `x-source: r2`, `updated` 2026-12-03T20:18:25Z, 8 of 8). Artifact: `outbox/nfl-recent-epa-live-verify-20261203T202000Z.json`.
Premises refuted in this continuation (Rule 100): (1) "the plan's section 1 is wired in field-tonight": `main` has no Fpl, ESPN Summary or NFL EPA decoder (listed `src/` and grepped); (2) "the same-run check will keep holding": it held only while one script wrote both files, and the second producer made it wrong the moment it ran; (3) "my CC-CMD is guard-clean": `guards.yml` failed on it twice, because I did not run `cc-cmd-status-check` and `staged-verifier-check` before pushing it; both are now run before a CC-CMD is committed. Tested and TRUE: the field-tonight token can write R2.
Not verified: the relay deploy of `34efd03` and a second live verify after it; the first scheduled Monday run (2026-12-07 07:30 UTC); consumers in field-tonight (none exist on `main`).

## STAGED (Rule 74)

The CFB **seeder** writing a note for a new row. Blocked by: no CFB game day seeded since the deploy. Unblocked by: the next CFB game day. Automated: `trig_019uUTjkYTpxpW5wA4essb6R`, 2026-12-06T14:00Z. Verify: `SELECT date, COUNT(*), SUM(note IS NOT NULL AND note <> '') FROM regular_season_games WHERE sport = 'CFB' AND date >= '2026-12-04' GROUP BY date` on ARCHIVE_DB; done when `with_note` is above 0 on a day ESPN labels.

**VERIFIED 2026-12-06 14:00Z, by that task (no defect).** 2026-12-04: 5 rows, 5 with a note; 2026-12-05: 5 rows, 5 with a note, equal to ESPN's 5 events by id and by text (probe run 47658388643); the dry-run backfill (run 47658390847) has 0 left to write across 887 held rows. The rows were created at 10:00 UTC on their own days, after the last backfill run (2026-12-03 19:39Z), so the ESPN walk's `competitionNote` is their writer (a grep found no third writer; not proved). The item's daily verifier had read PASS on 2026-12-05 (`outbox/staged-verification-20261205T151151Z.json`). Not read: ESPN's board for 2026-12-04, and the days 2026-12-12 and 2026-12-19. Detail and coverage: the CC-CMD, "Live verification", under the STAGED claim.

## Premises that were wrong, and what refuted them (Rule 100)

- The live checker's first version read `data` as an array. The builder's real files key it by team code. Running the judge on `jubilant-bassoon/outbox/nfl/team_epa_recent.json` before commit failed both 200 checks; it was fixed before it shipped. (The self-test had passed 22 of 22 on fixtures I had written from the same wrong belief.)
- Mutation of that checker left 12 survivors on the first pass. 6 needed new breakages (a team missing from both files, a value missing from both, a delta off by 0.005, a flipped sign, a fractional week, a width one week over); 3 were vacuous-green on empty data; 2 conditions were provably implied by others and were removed from the code; 1 constant (`RECENT_WEEKS`) needed a boundary breakage.
- Two archive mutants and several backfill mutants survived on earlier passes and were closed by tests, not by listing them as equivalent (recorded in the CC-CMD build record).

## What it does not show (Rule 91)

- Item 3: one date (2026-12-03), one board. Item 2: one moment, one season, the route and not the R2 object directly. Item 5: the CFB seeder path was live-proven on 2026-12-06 (above; ESPN's board for 2026-12-04 not read); the CBB seeder path is (3 notes on 2026-12-04 rows, written before the backfill existed).
- 12 teams show 3 games inside the 4-week window; the cause was not checked.
- Item 2, UPDATE 2026-12-07 21:00Z: the scheduled run happened (field-tonight run 47916741899, 20:54Z, 13h24m late; jubilant's 47909691676, 20:17Z, 13h18m late) and live-verify run 47917940917 is 8 of 8 with `recent.updated` 20:54:37Z and `seasonToDate` 0 differing. A 10:25Z record (run 47799876870) is `ok` false on that check: a manual dispatch from the same account (not this session) refreshed the recent table while jubilant's season file was last week's. Whether the schedules fire on time next Monday is not shown. Detail: the CC-CMD, "Port to field-tonight", Follow-up 2026-12-07 (21:00Z). The earlier statement follows, kept as written.
- Item 2, the first scheduled run (2026-12-07 07:30 UTC): NOT happened as of 09:03Z. field-tonight's `nfl-team-epa-recent.yml` has one run (the 2026-12-03 dispatch); jubilant's `0 7 * * 1` job landed 9h32m to 12h46m late on the last three Mondays; `recent.updated` in live-verify run 47785915800 is still 2026-12-03T20:18Z. Late or dropped is not established; re-check armed for 2026-12-07T21:00Z. Detail: the CC-CMD, "Port to field-tonight", Follow-up 2026-12-07.
- Local guard sweep: 50 of 51 passed; `mutate-odds-label-split.mjs` showed 1 harness error in the sweep and 27 of 27 alone. The cause is not established (candidate: my removal of stale `src/.mutant-*` files during the sweep). `guards.yml` on `36e54fe` is the CI answer and was still running when this was written.

## Open for the owner (nothing here is mine to close)

1. **Item 4:** DECIDED 2026-12-03, "all three" (A, B and C), recorded in `outbox/cfbd-terms-read-20261203.md`. Nothing is built; gated on the unread field shapes, an untried key and the three vendor questions (Rule 45: no legal assessment made).
2. **Item 1:** close `CC-CMD-2026-06-23-soccer-fbref-fetch` as superseded, or say otherwise.
