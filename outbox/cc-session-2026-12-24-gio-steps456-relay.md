# Session 2026-12-24: GIO steps 4, 5, 6 and the halftime line (relay)

**Asked:** owner, "Yes to all, for all", to: lift the hold on step 6 and build steps 4, 5 and 6 locally, pushing no code. The plan is field-laboratory `docs/GIO-GAMELINE-FIELD-CONTRACT-2026-12-22.md`.

## Step 4: every leader category

`leaders[]` had a cap of six. ESPN lists 6 in all for basketball and hockey, 8 to 10 for football and 4 to 10 for soccer (sampled 2026-12-24, no category repeated within a team). The cap is gone. Two new rows read two real captures (`scripts/fixtures/gio-leaders-uncapped.json`); they failed before the change. 208 of 208 breaks caught.

## Step 6: team figures (hold lifted: "Yes to all, for all")

`competitors.*.statistics` = `[{name, label, value}]` from the summary's box score, only for a game the summary says is in play or completed. Baseball is not served (`grouped_figures_not_served`). New provenance group `statistics`. Fixture: `scripts/fixtures/gio-team-statistics.json` (7 real captures, cut to the status and `boxscore.teams`). Checks TS1 to TS7 failed before the code; 215 of 215 breaks caught.

**Integration state (Rule 65):** relay contract in `CONTRACTS.md` "Team figures"; consumer `jubilant-bassoon` `prototype.html` (`teamBoxRows`, the Game Intelligence block). STAGED, verifier: after a push, read `GET /v2/gio` for one in-play or finished game per sport and compare each list with ESPN's summary. Unblocked by: the relay deploy. **Order:** the relay deploys before the page does, or the page shows no box score.

## Half-time line (its own commit, `671f9d9d0`)

At half time ESPN still sends the last down and distance (401874413: down 2, distance 10, last play "End of Half."), and the game line, which goes into the slate brief prompt, printed "2 & 10" under "Halftime". It now prints neither form at half time. The end of a quarter is unchanged, because the down carries over. `game-line-test.mjs` failed on the old code, and a fix that dropped the down at every break also fails it. 70 of 70 pinned lines unchanged; 49 of 49 breaks caught, after repointing one whose text had moved.

`/v2/gio` still serves ESPN's `situation` as sent, half-time leftovers included; the page hides them itself.

## Commits

`7d7940c26` (step 4), `0ca736c8e` (step 6), `336fb9f62` (merge of another session's four commits), `671f9d9d0` (half time). Step 5 is in the client: its record is `jubilant-bassoon` `outbox/cc-session-2026-12-24-gio-steps456-client.md`.

## Pushed and deployed (2026-12-24, owner "Yes")

Pushed `9dc073693`; `deploy.yml` run 51505321885 succeeded at 04:50Z and Repo guards run 51505322233 succeeded. **This answers the unblock step under "Team figures" above.** At 04:50Z, 14 games read from the deployed `/v2/gio` against ESPN's summary: figures identical in 14 of 14 (NBA, college basketball, NFL, college football, Scottish Championship, and four games not yet started, which serve none). Leader entries equal ESPN's in all 14 (football 10 of 10; the old relay served 6). Not observable from outside: the half-time line, which goes into a prompt.
