# Session 2026-12-24: GIO steps 4, 5, 6 and the halftime line (relay)

**Asked:** owner, "Yes to all, for all", to: lift the hold on step 6 and build steps 4, 5 and 6 locally, pushing no code. The plan is field-laboratory `docs/GIO-GAMELINE-FIELD-CONTRACT-2026-12-22.md`.

## Step 4: every leader category

`leaders[]` had a cap of six. ESPN lists 6 in all for basketball and hockey, 8 to 10 for football and 4 to 10 for soccer (sampled 2026-12-24, no category repeated within a team). The cap is gone. Two new rows read two real captures (`scripts/fixtures/gio-leaders-uncapped.json`); they failed before the change. 208 of 208 breaks caught.

## Step 6: team figures (hold lifted: "Yes to all, for all")

`competitors.*.statistics` = `[{name, label, value}]` from the summary's box score, only for a game the summary says is in play or completed. Baseball is not served (`grouped_figures_not_served`). New provenance group `statistics`. Fixture: `scripts/fixtures/gio-team-statistics.json` (7 real captures, cut to the status and `boxscore.teams`). Checks TS1 to TS7 failed before the code; 215 of 215 breaks caught.

**Integration state (Rule 65):** relay contract in `CONTRACTS.md` "Team figures"; consumer `jubilant-bassoon` `prototype.html` (`teamBoxRows`, the Game Intelligence block). STAGED, verifier: after a push, read `GET /v2/gio` for one in-play or finished game per sport and compare each list with ESPN's summary. Unblocked by: the relay deploy. **Order:** the relay deploys before the page does, or the page shows no box score.
