# CC session — 2026-12-24 — football team leaders are read from the game's list once play starts

- Owner: "#1, yes fix", on the finding that `/v2/gio` `competitors.*.teamLeaders` is empty for NFL and the game line almost never carries NFL leaders.
- Cause, probed: once a football game starts, ESPN's scoreboard leaves `competitors[].leaders` empty and lists leaders on `competitions[0].leaders`, one player per category, each naming their team. Read 2026-12-24: 12 NFL finals (12-20), 5 college football finals (12-19), 1 college football game in play. Before kickoff the competitor lists are filled.
- Fix: `src/game-facts.js`. A side with an empty list takes the categories whose game-level player is on that team. The game line and `/v2/gio` both read it.
- Limit: ESPN names one player per category for the whole game. In 7 of the 17 finals one side led no category and still has none (27 of 34 sides now have leaders). The other side's figure is not in this feed.
- Tests: three real finished games added to `scripts/fixtures/game-line-variants-golden.json` (their trim had dropped the game-level list), expected lines written by a second reader; both checks failed on them before the fix. Line breaks 52 of 52 caught, route breaks 220 of 220.
- Consequence: the figure-window record now gets a `Game` window for in-play and final football briefs.
- Seen, not changed: the cron's `matchupNote` (`src/index.js`) reads only the competitor lists, so a finished football game's note has no leader; a two-overtime college game is labelled `Q1-Q6` in the line.
- Deployed (run 51682125098, success). Read live the same evening: the 12 NFL finals of 12-20, 24 of 24 sides equal to ESPN's game-level list by team id (4 sides led no category and serve null); one college final (401874298) served both sides.
