# CC session 2026-12-26 and 2026-12-31: what the non-ESPN sources serve during live play

**Repo:** field-relay-nba, branch main. **Scope:** read-only probes on GitHub runners. No `src/` change, no deploy.
**Owner's direction (this session):** "Prioritize non-espn sources but prioritize live above everything if possible. Use gh runner if/when needed."

## Commits (mine)

| commit | what |
|---|---|
| `93d1938` (2026-12-26) | `scripts/probe-live-sources.mjs` and `.github/workflows/probe-live-sources.yml` (dispatch only, `CBBD_API_KEY`) |
| `9cfa8cc` (2026-12-26) | the CBBD path is `/plays/game/{id}` |
| `54c0942` (2026-12-31) | the probe rewritten: picks games in play, prints denominators, no fixed summary |
| `fe8ce9d` (2026-12-31) | adds late finals, rugby timeline positions, rugby matches in play |

Runs: 51889924627 (2026-12-26), 52885930323 and 52886147571 (2026-12-31, 02:23Z and 02:25Z, with 5 NBA and 15 college games in play).
Artifacts: `outbox/probe-live-sources-20261231T022401Z.txt`, `outbox/probe-live-sources-20261231T022552Z.txt`.

## Measured 2026-12-31 (Rule 73: date, method, conditions on each line)

**College basketball, CBBD `/plays/game/{id}`, runner, games in play.**
- 6 of 6 reads of games the vendor's own scoreboard held as `in_progress` (3 games of 15, read twice, 2 minutes apart, all in the second half) answered 200 with `[]`.
- Finished games answer with plays. Game 376262 (started 00:30Z) held 545 plays whose latest wallclock was 303 s before the read; two others (started 00:00Z) held 415 and 457.
- Game 376233 (finished 24 h earlier): `homeWinProbability` on 466 of 466 plays; `shotInfo.location` on 131 of 185 shooting plays; x from 50 to 890, y from 10 to 480.
- The same game at ESPN in the same minute: 466 plays, `coordinate` on 185 of 185 shooting plays, 465 win probability entries, and the same final wallclock to the second. The vendor's `gameSourceId` is the ESPN event id.
- `/plays` is metered: `usedCalls` rose by 4 over a run of 4 `/plays` reads and by 7 over a run of 7, empty answers included (other callers of the pool are not excluded). Account: `patronLevel` 3, `monthlyLimit` 75000, `usedCalls` 1206 after the second run.

**NBA, `cdn.nba.com` play by play, runner, games in play.**
- 2 of 5 games in play read, twice. `x` and `y` on 102 of 102, 92 of 92, 104 of 104 and 96 of 96 field goals.
- Age of the latest action at the read: 19 s and 37 s (second run); 104 s and 187 s (first run; the 187 s one was a timeout, so the game was stopped).
- The relay's own routes in the same window (sandbox curl, 02:26:36Z): `/nba/liveData/scoreboard/todaysScoreboard_00.json` 403, `/nba/liveData/playbyplay/playbyplay_0022600473.json` 403.

**NBA, ESPN through the relay's existing `/espn-summary`, sandbox curl, game 401910220 in play (02:22:19Z).**
- 445 plays, `coordinate` on 196 of 196 shooting plays, 445 win probability entries, latest play wallclock 62 s before the read. One game, one read.

**Rugby, `api.wr-rims-prod.pulselive.com/rugby/v3`, runner, keyless.** The path was recalled, not documented; these answers are what confirm it.
- `/rankings/mru`: 200, 114 entries. `/match?startDate=2026-02-01&endDate=2026-03-31&sports=mru`: 200, 659 entries over 7 pages; the first page holds 3 "Six Nations 2026" and 3 "U20 Six Nations 2026" rows.
- `/match/{id}/summary`, `/timeline`, `/stats`: 200 each. The stats row carries `PcTerritoryFirst`, `PcTerritorySecond`, `PcPossessionFirst`, `PcPossessionSecond`, `Possession` and zone counts.
- Timeline events with a position: 0 of 306 over those 6 matches (40 tries, 28 conversions, 9 penalties among them).
- No match was in play (4 rows in the window, all `U`), so live behaviour is NOT measured.

**Not measured:** NFL (no game in play); CBBD's delay from the final whistle beyond the one 303 s reading; whether CBBD's live `[]` holds outside this one evening; a Cloudflare Container's egress to cdn.nba.com; the nba.com and ESPN ages on the SAME game; pages 2 to 7 of the rugby window.

## Three things I told the owner on 2026-12-26 that were wrong

1. **"The relay's nba.com proxy needs Referer and Origin: one line in `src/index.js`."** The relay already sends them (`NBA_HEADERS`, `src/index.js`), and the CDN refuses the Worker with them: `docs/CC-CMD-2026-10-22-nba-cdn-403-in-season.md` measured that on 2026-10-24, and the log I was reading (`outbox/nba-cdn-egress-probe-20261222T014436Z.log`) shows it on its sixth line. The owner approved that step; nothing was built from it.
2. **"`/plays` consumed 0 metered calls, so it may be unmetered."** The 0 was `undefined - undefined`: the account answer's fields are `remainingCalls` and `usedCalls`, not the names the probe read. It is metered.
3. **"World Rugby's API appears dead"** and, earlier, **"territory and possession are paid only."** The 404s were my guessed host and paths. The service answers keyless on the pulselive host and its stats carry territory and possession.

## What this means for "live first, non-ESPN second"

- CBB: during play the only measured source of plays is ESPN. CBBD is a post-game source.
- NBA: a live non-ESPN source exists (cdn.nba.com) but the Worker cannot read it; it needs a reader that is not the Worker. ESPN through `/espn-summary` is live today with nothing to build.
- Rugby: fixtures, results, scoring timeline, territory and possession are keyless; try positions are not there.

## Open decision (the owner's)

How NBA shots reach a page during play: `/espn-summary` as it is, or a runner that reads cdn.nba.com in a loop and writes R2 for the relay to serve. Recorded as an addendum to `docs/CC-CMD-2026-10-25-nba-boxscore-path-cdn-403.md` (BUILD-ON-A: no new CC-CMD). Rule 45: whether nba.com's files may be copied to R2 and served is for human review.

## CORRECTION 2026-12-31 02:40Z: "196 of 196" counted free throws

The ESPN line above, "`coordinate` on 196 of 196 shooting plays", counted every play that has a `coordinate` object. On the same saved answer (game 401910220, read 02:22:19Z): 139 of 139 field goals carry a real coordinate, and the 57 free throws carry a placeholder (`x` -214748340, `y` -214748365). A page that plots shots must drop the placeholder. The college line ("185 of 185") was counted with the placeholder excluded and stands. Also measured after this document was written: the summary answer was 424,913 bytes, the relay serves it with `access-control-allow-origin: *` and `cache-control: public, max-age=25`.
