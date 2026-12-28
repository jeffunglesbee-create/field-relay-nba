# CC-CMD 2026-12-28: the GIO editorial block reaches no writer. Wiring it is the owner's call.

**Status:** FILED 2026-12-28, not built. **Waits on two owner decisions** (below), because one is a change to an ADR-002 fail-closed guard and the other reorders every final recap prompt. Nothing else in the GIO pass-2 deploy depends on it: the block is dormant today and ships dormant.

Found while landing GIO pass 2 (`outbox/cc-session-2026-12-27-gio-journalism-pass2-landing.md`, continuation of 2026-12-28). Searched first (BUILD-ON-A): `grep -ln "gio_archive_editorial\|buildGioArchiveEditorialContext" docs outbox` finds only the two pass-2 session docs, so no open CC-CMD covers it.

## Probe block (every figure from a command run 2026-12-27 and re-read at HEAD 2026-12-28)

```bash
git grep -n "assembleContext(" -- src/index.js            # the five call sites: 7916 (GAME-BRIEF-BACKFILL, loops slice(0,3)), 9941 (15-minute cycle, slate games), 15723 (BACKFILL-GAME-BRIEFS), 18937 (diagnostic /journalism/context-probe), 20356 (GAME-COMPLETE)
sed -n 1791,1800p src/context-assembler.js                # the guard: the block returns '' unless game.state is 'final', or game.isFinal === true, or game.finalized_at is set; then it needs game.sport, game.date or game.gameDate, and game.espnEventId, game.espn_event_id or game.id
```

- **It returns the empty string at all five sites.** The game objects handed to `assembleContext` carry none of `state`, `isFinal`, `finalized_at`, `date`, `gameDate`, `espnEventId`, `espn_event_id` or `id` in a form the guard reads: 5 of 5 shapes returned '' and reached the database 0 times; a control shape with those keys reached it (scratch probe, 2026-12-27, `editorial-reach-probe.mjs`). So the 15-minute cron, the backfills and the whistle path pay nothing for it today, and gain nothing.
- **When it does run** (a soccer final with `bsd_event_id`): 3 D1 queries (the game, 250 peers, up to 12 briefs) and up to 18 R2 gets (stats, incidents, 8 + 8 prior incidents), read from the code, not measured.
- **The journalism route it calls** looks a game up by `WHERE (espn_event_id = ? OR id = ?) AND date = ?` on `regular_season_games` only. Sport is not in the key, and a missing row or a null `finalized_at` answers 404 ("fails closed": a row not known to be over is not described). Playoff games therefore 404.
- **Source order.** `assembleContext` sorts by ascending priority and skips a block if `tokens > budget * 1.5` or `tokens > remaining + 50`. This block is priority 35, budget 240, so it is last and first to be starved. Priorities now: espn_summary 3, match_events 4, odds_story 5, savant / nhl_series / nba_clutch / soccer_xg / bsd_history 7, soccer_season_form 8, team_form 9.
- **One statement about shooting per prompt** (`src/shot-figures.js`, `statesShooting`): it matches lines beginning `Shot figures this match:`, `Shots on goal this match:`, `Shooting this match:` or `State no shot count `. The editorial packet's `Approved claims` lines are none of those, so a count in the process finding's clause (it appears only where the shot module says it is worth stating) would sit beside the module's own line and the rule would not see it.

## Found by probing the pass-2 inputs on real data (2026-12-28)

- **`teamCallbacks` would fire for nearly every soccer final.** The route's own brief query, run for the 10 prior games of the 20 team sides in the EPL on 2026-12-26 and 27: 10 of 10 hold a post-game `game_recap` (267 to 333 characters, stored under the ESPN event id). So the "Prior FIELD brief callback" line would reach the writer on almost every game once the block is wired; that is an owner-visible volume, and the line quotes a stored generated recap (the parallel session corrected 268 stored soccer recaps on 2026-12-28, so the excerpt is the corrected text). Coverage: 1 label, 2 days, 10 prior games; not a rate for the other labels.
- **A latent loop.** `computeTeamBriefCallbacks` walks up to three earlier games per team and keeps the first with a brief, but the route loads briefs for each team's single most recent earlier game (`recentTeamPriorIds`, `src/gio-journalism.js`), so the second and third can never match: the callback fires only if that one game has a post-game brief. Two honest fixes: load three games per team (the lookup is capped at 12 ids, so six games and their ESPN ids already exceed it) or read one game. Row P8 never tests the fall-through, so either fix needs a row that does.
- **The fault line fires rarely.** The production loader run over the newest game of every team in 6 labels (121 teams, 620 R2 reads): 5 fired (4%), every one with verdict `broken` ("finally got through the opening quarter-hour cleanly after a stretch of early concessions"). Command and coverage in `outbox/gio-fault-lines-trigger-rate-probe-2026-12-28.out`.

## The two decisions

1. **Where the block may read.** (A) Backfills only (sites 7916 and 15723): they run on rows already finalized, so the guard's `finalized_at` is true and no guard changes. (B) Also the whistle (site 20356): at the whistle `/archive/game` and `/journalism/game-complete` are posted back to back and neither is awaited, so `finalized_at` may not be written yet and the stored R2 copy is still the in-play capture (`copyFinal` false, `bsd_event_id` probably unset). Making the block fire there means reading around `finalized_at`, which weakens a guard whose comment says a row without it "is not known to be over". That is an ADR-002 amnesty-zone question, not a code one.
2. **Priority.** 6 puts the block ahead of every priority-7 and priority-8 source, not only `team_form`. Alternatives: keep 35 (it is fed only what is left), or 9.5, just behind `team_form`. Neither can be measured before deploy: it needs the Worker's bindings. After a deploy, `GET /journalism/context-probe` (site 18937) shows the assembled context for a game.

## Tasks (each with its artifact, Rule 89)

1. Owner decides 1 and 2. Artifact: the decision, quoted in this file's Status.
2. Build only what was chosen. If (A): pass the row's `finalized_at`, `date`, `espn_event_id` and `sport` to the block at sites 7916 and 15723 (their SELECT at 15723 has no `finalized_at` column today; add it). Artifact: `scripts/check-gio-r2-depth.mjs` gains a row that calls `assembleContext` with a real finalized row's shape and asserts the packet is non-empty, and a mutant that drops `finalized_at` from the hand-over turns it red.
3. Make `statesShooting` see the packet: either the packet's shooting clause starts with one of the matched prefixes, or the module's patterns include the packet's line. Artifact: `scripts/check-shot-figures.mjs` row that assembles a soccer final carrying both and asserts one statement; `scripts/mutate-shot-figures.mjs` mutant for the pattern.
4. After deploy: `curl -s "$RELAY/journalism/context-probe?..."` for one soccer final per backfill and print the block's token count and whether it was kept; commit the output to `outbox/`. Print `checked N of M games`.

## Done condition

A soccer final handed through a chosen call site returns a non-empty `[GIO ARCHIVE EDITORIAL BRIEF` block in `assembleContext`'s output (row in task 2, run in the deploy gates), and the live probe in task 4 shows it kept inside the budget on at least one real game, with the number of games checked printed.
