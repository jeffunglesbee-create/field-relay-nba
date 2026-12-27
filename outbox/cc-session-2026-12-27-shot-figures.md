# CC session 2026-12-27: the recap writers are given the shot figures, named by sport

**Owner:** "What's the baseline? How is shots defined in this instance? ... Differentiating between shots and shots on goal/target? Which are differentiated in soccer but not hockey." Then: "Yes, build then push".

## What was found (read 2026-12-27)

- The recap writers were given no shot figure. Since 2026-12-26, the match data of 0 of 431 finished-match cron prompts and 0 of 100 NHL finals prompts contains the word "shot"; their instructions did (13 of 16 stored instruction blocks, 9 with "3 shots"). The game-complete writer (NBA) sees play-by-play that names jump shots and three-pointers, and no totals.
- The writers' instructions carried the example "3 shots" until the deploy at 16:23Z that day. Stored recaps that say exactly "3 shots" outside soccer: NHL 57, college football 20, NFL 12, NBA 5, WNBA 1. Of the 41 recaps and in-play texts written between 16:30Z and about 17:40Z, none carries a shot count.
- The soccer list (scratch, not committed; nothing applied): 337 shot figures judged against ESPN's box score, 289 in struck sentences (35 of them an on-target figure written as total shots), 48 kept (30 check out, 18 sentences could not be checked).

## Where each figure comes from

| sport | feed field | scoreboard | summary | NHL landing |
|---|---|---|---|---|
| soccer | `totalShots`, `shotsOnTarget` | yes | yes | |
| basketball | field goals, three-pointers (made, attempted) | yes | yes, as `42-107` | |
| hockey | shots on goal | no (saves only) | `shotsTotal` | `sog` |

`shotsTotal` is shots on goal: ESPN and the NHL feed both gave 16 and 42 for TB at FLA on 2026-12-26.

## Built

- `src/shot-figures.js`: one line per match, or nothing. A side is never given without the other; 0 and 0 is treated as no data; nothing is computed from another number; football and baseball get no line.
- Cron per-game writer: completed matches only, from the scoreboard it already reads. A hockey final reads the ESPN summary once, where a recap is about to be written (`cacheTtl: 300`).
- NHL finals writer: `sog` from the landing feed it already reads.
- Game-complete writer: inside `buildESPNSummaryContext`, from the summary it already reads; nothing before the start.
- The game line is unchanged, so the pinned variants do not move.

## Checks

- `scripts/check-shot-figures.mjs`: 24 of 24. Against the code before this change it fails 15 of 24.
- `scripts/mutate-shot-figures.mjs`: 17 of 17 broken copies caught.
- Both run in `deploy.yml` and `guards.yml`.

## Effects to expect

- NHL finals prompts change, so a final still in the pull window is written once more after the deploy.
- A stored recap whose match input is unchanged is put back as it was (`src/stored-recap.js`), false figure included. Correcting stored text is a separate write the owner has not approved.

## STAGED: what the model writes

Unblocked when recaps are written after the deploy. Read `briefs` rows with `brief_type='game_recap'` and `updated_at` or `created_at` after the deploy, and compare every "N shots", "shots on target", "shots on goal" and "field goals" with that match's box score. Done when a soccer, a hockey and a basketball recap have each been read and no figure differs. A count in a football recap, or a count the writer was not given, means an instruction is not enough and a refusing check is the next step.

## Not covered

- Live and pre-game texts from the cron writer are given no figure.
- Hockey shot type (wrist, tip-in) is in the NHL play feed and is not passed.
- The World Cup and golf writers are unchanged.

## Seen, not fixed

`buildESPNSummaryContext` reads ESPN's `leaders` as a list of categories; the feed sends a list of teams, each with categories. So `[ESPN GAME LEADERS]` appears in 0 of 38 stored game-complete prompts.
