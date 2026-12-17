# Claude Code Command — soccer briefs say nothing about the league table, in any competition

**Date:** 2026-12-17
**Repo:** field-relay-nba (`src/soccer-table.js`, `src/index.js`: the per-game loop in `handleJournalismCycle`, the `/journalism/game-complete` route). Client: no change (the brief text is the same field, `brief:game:{id}`).
**Branch:** main. Commit directly; no feature branch, no PR.
**Type:** B (a new fact in the data every soccer game brief is written from, one new outbound fetch per competition per run)
**Confidence gate:** >= 95 before any commit
**Status:** PARTIAL: deployed, and the game-brief done condition MET 2026-12-17: code `d1b6e9fc`, `b6cd8040`, `ec9106dc`; deploy `workflow_dispatch` run 50127979694 (the push run 50118128213 failed on an unrelated ratchet site, fixed in `f79263a8`); read 19:36Z, `contextHash` `5cf18885:t-10f39802`, text uses Everton 13th / Fleetwood 9th with the line's figures. The hash can start with a minus sign (the regex below was corrected from `[0-9a-f]+` to `-?[0-9a-f]+`). Recap read 22:18Z (4-0, final): correct and table-consistent, but the completion route's own addition is not isolated from the `Pre-game:` context; slate line still STAGED. Criteria in the session doc. Found and filed separately: `docs/CC-CMD-2026-12-17-sweep-overwrites-pre-game-row.md`.
**Filed by:** the owner, 2026-12-17: "Next games aren't until 3pm est, but soccer briefs need to take the table into consideration for context. This is all competitions".

BUILD-ON-A: searched `docs/CC-CMD-*.md` for standings / league table / table position. Five files matched (`2026-06-24-wc-brief-standings-context`, `2026-12-11-soccer-classifier-and-goal-tally-guard`, `2026-09-11-epl-identity-resolve`, `2026-12-03-cross-sport-relay-plan`, `2026-06-24-wc-brief-standings-context`'s outbox record). Only the World Cup one is about brief context, and it is the World Cup only. None holds or rules on this work.

---

## What was measured (2026-12-17, a GitHub runner, `scripts/soccer-standings-probe.mjs`, runs 50108915740 and 50109482043; artifacts `outbox/soccer-standings-probe-*.json`)

ESPN `https://site.api.espn.com/apis/v2/sports/soccer/<slug>/standings`, the URL the relay's own `/espn-standings` route builds. **19 competitions fetched, 14 returned a table with entries, 5 did not** (the coverage is in the probe's own output).

| competition | result |
|---|---|
| eng.1, eng.2, eng.3, eng.4, esp.1, ita.1, ger.1, fra.1 | one group, 18 to 24 entries, every entry has `rank`, `gamesPlayed`, `points`, `pointDifferential`, `team.id`, and `note` (zone) |
| usa.1 | two groups (Eastern, Western Conference), 15 each; `ordered by points` is false |
| eng.trophy | 16 groups of 4; **no `note`**; entries not in rank order inside a group; holds under-21 sides |
| uefa.champions, uefa.europa, uefa.europa.conf | one group "League Phase", 36 entries, `note` on every entry |
| fifa.world | 12 groups of 4 (not used: its context comes from `WC2026_DB`) |
| **eng.league_cup, eng.fa, uefa.champions_qual, uefa.europa_qual, uefa.europa.conf_qual** | **HTTP 200, 208 to 285 bytes, a competition header and `seasons: []`. No table.** |

## Premises, and the one command that tested each (Rule 100)

| premise the design rests on | the command | result |
|---|---|---|
| a table exists for every soccer competition | the probe, 19 slugs | **No.** Five have none. Straight knockouts have no table; the context for them is each club's domestic league. |
| the array order is the table order | `orderedByPoints` per slug in the probe | **No** for usa.1, eng.trophy, fifa.world. The position is the `rank` stat. |
| a club can be matched by name | the EFL Trophy rows | **No.** `Sunderland U21` has short name `Sunderland` (id 18785), `Everton U21` is id 18776 against the senior 368. A name match puts the wrong club's row on a brief. Matched by ESPN team id. |
| the scoreboard's team ids are the standings' ids | the probe's scoreboard arm, `eng.league_cup` 20261217 and 20261216 | **Yes.** Fleetwood Town 3891, Everton 368 on both; Crystal Palace 384, Sunderland 366 on both. |
| the two clubs of today's cup tie are in a domestic table | the same artifact | **Yes.** Fleetwood Town 9th in League Two (27 pts from 19, GD +3); Everton 13th in the Premier League (18 pts from 15, GD -4). |
| the completion route has team ids | `src/game-do.js` L491-503 | **No.** It sends `sport`, `gameId`, `home`, `away` (names) and scores. That route matches by exact name and refuses an ambiguous one. |

## What was built

- `src/soccer-table.js` (pure): `parseTable`, `findEntry` (id first; a name only when it identifies one entry), `soccerTableFact`, `tableReader` (one fetch per slug per run, a throw is a null table), `tablePlan`.
- The line: `Table (Premier League): Crystal Palace 20th, 11 pts from 15 games, GD -16 (Relegation) | Sunderland 17th, 13 pts from 15 games, GD -11`, or for a cup, `Domestic league: Fleetwood Town 9th in League Two, 27 pts from 19 games, GD +3 | Everton 13th in the Premier League, 18 pts from 15 games, GD -4`. **No W-D-L triple**: `context-assembler.js` (2026-08-22) found a model writes "0-0-0 stalemate in league standings" from one.
- `handleJournalismCycle`: the line is appended to `gameLine` (the data every pre-game brief, game brief and the pre-game validator read), and, before kickoff only, to the game hash, so a brief written without it is rewritten once and a table that moves before kickoff rewrites it. After kickoff the hash is unchanged, so a brief is not rewritten each time another match ends.
- `/journalism/game-complete`: the line is added to the recap's `sportContext` for soccer, unless the FPL block already carries a `League table:` line (the EPL).
- `scripts/check-soccer-table.mjs`: five real payloads kept byte for byte in `scripts/fixtures/soccer-standings/`; 22 mutants, each of which must make the check fail; registered in `deploy.yml` and `guards.yml`.

## Who reads what changed (Rule 39)

`gameLine` feeds: the pre-game prompt and `validatePreGameBrief` (`src/pre-game-batch.js`), the batched pre-game prompt (`_pgDeferred`), the `game-brief` prompt enqueued on `JOURNALISM_QUEUE`. The recap's `sportContext` feeds `buildGameCompletePrompt`. The brief text is stored as before (`brief:game:{id}`, D1 `briefs`); no field is added, so `CONTRACTS.md` is unchanged.

Cost (Rule 78): ESPN's site API takes no key and has no quota. One fetch per standings slug per run, only for slugs a soccer game on the slate needs, 900 s edge TTL (`cf.cacheTtl`, the `/espn-standings` route's TTL). A day with games in all four English divisions and a cup is at most five fetches per 15-minute run.

## Done condition (Rule 87.2, Rule 89: an artifact, not a verb)

For the EFL Cup quarter-final Fleetwood Town v Everton (`espnEventId 401932186`, kickoff 2026-12-17T20:00Z), after the deploy and one cron tick:

```
curl -s https://field-relay-nba.jeffunglesbee.workers.dev/journalism/game/401932186 | node -e '
 const d=JSON.parse(require("fs").readFileSync(0,"utf8"));
 console.assert(/:t-?[0-9a-f]+$/.test(d.contextHash), "hash carries the table", d.contextHash);
 console.assert(d.generatedAt > DEPLOY_MS, "regenerated after the deploy");
 console.assert(/League Two|Premier League|9th|13th/.test(d.brief), "the text uses the table");'
```

(The earlier assertion `!/0-0 draw/` was dropped: read at 18:11Z, the stored brief already had no such sentence before the deploy, so it could not tell this work from not having it. The text assertion is a read of the model's output and may fail without the code being wrong; it is reported either way.) The brief text is the model's, so the table line reaching the prompt is proved by `contextHash` (the hash is computed from the line) and the model using it is read from the text, not assumed. Results are in the session doc, `outbox/cc-session-2026-12-17-soccer-table-context.md`.

## Decisions, each with its reason (nothing here is deferred work)

- **Slate brief: built** (`ec9106dc`). The slate line for each soccer game carries the same table line, in place, so `gameLines` and `gameMeta` stay parallel.
- **The two archive backfills (`src/index.js` ~L7843 and ~L15564) and the `/debug` context route (~L18690) do not get the line, on purpose.** A backfill writes a brief for a game that finished days or weeks ago; the standings ESPN serves today are not the standings that game was played under, and a recap saying "Everton 13th" about a game from October would state a position the club did not hold. The completion route fires at full time, the same day, so it is the one recap path that takes the table.
- **`assembleContext` was not given a table source.** The registry takes the sport and names, not ids, and four of its five callers are the paths above; the two paths that matter read the table directly with ids where they have them.
- **The 2026-12-17 finding about the stored brief for today's tie** (a pre-kickoff `game_live` brief that says Fleetwood "earned a 0-0 draw at home in this matchup, forcing the tie into extra time") is added to the OPEN `docs/CC-CMD-2026-11-29-pre-game-prompt-window-leak.md` as an addendum (BUILD-ON-A), not filed again.

## Not covered, and why it is not hidden

- The table is **not** in the brief's grounding check for the KV `game_live` / `game_recap` path, which has none for figures (only `pre_game` rows pass `validatePreGameBrief`). A figure the model writes from the table line is checked by nobody on that path.
- A recap generated at full time reads ESPN's table with a 15-minute edge cache, so it may or may not include the match just finished. The line makes no claim of movement; it states a position.
- Competitions with no table and no domestic league in the four English divisions or the big five (the FA Cup's non-league clubs, qualifiers' clubs outside those leagues): no line, by design.
