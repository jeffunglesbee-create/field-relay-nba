# World Cup rows with no finished time, and stored recaps that are not recaps

Date: 2026-12-31. Scope: measurement and a write plan. **Nothing was written**: no D1 write, no code change, no route change.
HEAD when read: relay `27ca2f749`.

## Why

My 18:31Z report listed, under decisions that are the owner's: "World Cup matches get no archive brief: 99 of 103 scored rows lack a
finished time". The owner answered "Yes", then "To all, for all". My reading of that answer (mine, not the owner's words): find the
cause, prepare the fix, and write nothing to the archive until the owner has seen the values.

Work orders this touches, read first (BUILD-ON-A):

- `docs/CC-CMD-2026-07-07-finalized-at-timestamp.md` (the stamp; its own words: no backfill claimed).
- field-laboratory `docs/CC-CMD-2026-08-20-brief-data-quality.md`, CLOSED. Ask 2 replaced the classifier that typed any text with a
  score as a recap. Rev 8 (2026-08-23) retyped 15 recaps to `game_live` and set the rules followed here: scope by a measured id list,
  generate the revert from the observed state before writing, and "we cannot tell" is not "it is live".
- field-laboratory `docs/CC-CMD-2026-08-23-finality-dimension.md` (the 2026-12-22 resolutions: in-play text is kept, and is not typed
  as a recap; new rows only, old rows were not retyped).
- `docs/CC-CMD-2026-12-28-gio-editorial-wiring.md` (the archive brief route fails closed on a game with no finished time; unchanged here).

## What was read (read-only)

| source | what | result |
|---|---|---|
| ESPN scoreboard, one day per request, 2026-06-11 to 2026-07-19 | 39 requests, 19:29Z | 39 of 39 answered; 104 matches, 104 completed |
| relay archive-by-sport route | World Cup rows, 19:39Z | 103 rows, 103 scored, 99 with no finished time |
| relay archive query route | stored write-ups with sport FIFA World Cup, 14 pages | 637 rows; 348 join a World Cup row (bare or prefixed game id) |
| relay archive brief route | the 4 World Cup games already marked finished, 19:39Z | 4 answers saved |
| D1, SELECT only | counts and the ESPN comparison | 4 statements |

Coverage: 103 of 103 World Cup rows compared with ESPN; 236 of 236 write-ups typed `game_recap` for these matches had their first
sentence read. The other 215 scored rows without a finished time (see finding 3) were counted, not checked.

## Findings

1. **Cause.** The finished time was added on 2026-07-08 (`0713af4fe`) and is written when a score is filled; the archive write route
   was fixed on 2026-07-12 (`310ceff84`). Rows scored before that never got it, and no job revisits a scored row. By design there
   was no backfill.
2. **The 99 scores are right.** Each of the 99 rows equals ESPN's completed result (92 full time, 4 after extra time, 3 decided on
   penalties). List with ESPN beside each row: `outbox/wc-finished-time-plan-2026-12-31.json`.
3. **The gap is wider than the World Cup.** 314 scored rows have no finished time: 290 in the regular table over 10 labels and 24 in
   the playoff table. The page asks the brief route for soccer only, which is 146 rows: World Cup 99, EPL 26, MLS 10, La Liga 6,
   Ligue 1 2, three UEFA finals. My 18:31Z report named only the World Cup 99; that understated it.
4. **One match has no row.** Netherlands 1 Morocco 1 (Morocco won 3-2 on penalties, ESPN 760488, 2026-06-29). Not in either table.
5. **37 stored "recaps" open with a preview or an in-play line.** Of the 236 rows typed `game_recap`, 23 open with a preview
   ("Erling Haaland enters MetLife Stadium for this FIFA World Cup match carrying 2 goals through 1 game this season for Norway.")
   and 14 with an in-play line ("France leads Morocco 2-0 at Gillette Stadium in the 67th minute of this FIFA World Cup match
   broadcast on FOX."). Sources: cron 31, kv_capture 6. They date from the classifier that ask 2 replaced. The 2026-08-23 repair
   matched six phrases and needed a bare-id join to a row with no finished time; it retyped 15 rows and these 37 were not among
   them. List with the deciding words, first sentence and text hash for each: `outbox/wc-recap-refile-plan-2026-12-31.json`.
   Timestamps cannot decide this: no upsert touches `created_at` or `updated_at` when it rewrites the text, so the list is by
   reading, and every row is in the file for the owner to read.
6. **Two of the four World Cup briefs that answer today quote an in-play line.** France 0 Spain 2 (07-14) prints "In France's
   previous outing against Morocco on 2026-07-09, FIELD noted:" followed by the 67th-minute line above. England 1 Argentina 2
   (07-15) quotes "England leads 2-1 in overtime at Hard Rock Stadium after a 93' goal."

## What the briefs would read (replay, no network, no write)

The relay's own `handleV2GioJournalismRoute` was run locally against a stand-in database answering its three SELECTs from the saved
rows. Check of the replay: 4 of 4 local answers equal the live answers (label, sentences, text, team callbacks, window). The
comparison was broken on purpose once (one saved live sentence altered): it reported DIFFERS, 3 of 4.

| variant | answer | no quoted line | quoted | quote is a preview or in-play line |
|---|---|---|---|---|
| today | 4 of 103 | 0 | 4 | 2 |
| finished time on the 99 | 103 of 103 | 47 of the 99 | 52 | 19 |
| finished time on the 99, and the 37 refiled | 103 of 103 | 54 of the 99 | 45 | 3 |

- Labels for the 99 in both variants: Routine hold 76, Level finish 23. The three shootout matches read as level, which is true to
  the stored score; the archive has no shootout field.
- With the 37 refiled, the two in-play quotes of finding 6 become after-match lines ("France advanced to the FIFA World Cup
  Semifinals after defeating Morocco 2-0 at Gillette Stadium on FOX.").
- The 3 that remain are previews typed `narrative_context`, which is what they are. The route's skip list
  (`game_live`, `pre_game`, `pre_game_overwritten`) does not name that type. Closing it is a change to the route for every sport,
  not a data fix, and is not proposed here.
- Expected answer for each of the 103 games after both writes: `outbox/wc-archive-brief-expected-2026-12-31.json`.

## Side effects, read in source

Finished time:

- The brief route's gate is the only reader that changes what a viewer sees.
- Closing-odds refill inside the archive write route: `archiveSportToOddsKey('FIFA World Cup')` returns null (run, not read), so
  these rows cannot spend an odds credit there.
- The cron odds snapshot is scoped to the one date it is called with. The record streak board reads 14 days. Yesterday's recap reads yesterday.
- `isGameFinalByEventId` types a swept text by this column. The sweep works from KV, whose brief keys live one hour (the code's own comment); KV was not probed.
- Change log: read by the brief freshness guard (odds, lineup, savant, weather and injury sources only) and by the read-only
  changelog route. `markConsumed` has no caller, so nothing is consumed or pruned.

Refiling (`brief_type` only, text untouched):

- `brief_type` is insert-only in every briefs upsert (rev 8 of the brief-data-quality work order), so no writer reverts it.
- **The WC26 coverage sweep will act.** It runs on the cron, 3 games a tick, group phase only, with a 30-day tried marker, and it
  treats a game as covered when any `game_recap` row not from the client exists. 17 games would have no recap row left: 11 group
  games and 6 knockout games (Mexico v Ecuador, Switzerland v Algeria, Argentina v Cape Verde, Colombia v Ghana, USA v Belgium,
  Argentina v Switzerland). The sweep would write a recap for up to 11 of them. Those games have never had one: what is filed as
  their recap today is a preview or an in-play line.
- `findPreGameBrief` hands a game's `pre_game` row to its recap prompt. A refiled preview becomes that line for its own game.
- 84 of 103 games keep at least one recap row after the plan (101 today).

## Proposed writes (only on the owner's yes; the order matters)

1. Refile the 37 rows, one statement each: `UPDATE briefs SET brief_type = ? WHERE id = ? AND brief_type = 'game_recap'`.
   Expect 37 changes. Done first so no brief answers with an in-play quote in between.
2. Mark the 99 rows finished with the time of the write, which is what every existing writer does:
   `UPDATE regular_season_games SET finalized_at = datetime('now') WHERE id = ? AND finalized_at IS NULL AND home_score = ? AND away_score = ?`.
   Expect 99 changes, and one change-log row per game (source `finalized_at_backfill`, field `finalized_at`, old value empty).
   No end time is derived: ESPN gives none, and the column means when the archive marked the game over.
3. Re-read all 103 from the live route and compare with the expected file.
4. Revert, if wanted: `finalized_at` back to NULL for the 99 ids, `brief_type` back to `game_recap` for the 37 ids. Both lists
   are in the plan files with the values observed before any write.

## Not verified

- What the app shows for a World Cup game with no recap row.
- Whether the sweep's tried marker or `wc_results` would hold any of the 11 back. Each recap it writes needs a read against ESPN.
- The other 215 rows without a finished time: 47 soccer rows the page asks for, 138 AFL, 24 playoff, 6 PGA Tour.
- The replay was checked against 4 live answers, all from rows already marked finished. The other 99 are a prediction until re-read.

## Seen, not part of this

- `brief-label-migration.yml` (weekly) has failed its last four scheduled runs, 2026-12-07 to 2026-12-28. Its 12-28 record names two
  rows with a lowercase sport, `nhl` and `mlb`, one each. Its recap check reads 0. The three earlier records were not opened.
- `went_to_ot` is empty on the three shootout rows and on two extra-time rows. The brief route never reads it.

## Files

- `outbox/wc-finished-time-plan-2026-12-31.json`: 99 rows.
- `outbox/wc-recap-refile-plan-2026-12-31.json`: 37 rows.
- `outbox/wc-archive-brief-expected-2026-12-31.json`: 103 expected answers.

The replay and census tools are in the session scratchpad and were not committed.

## Approved, and what was checked before the write (21:10 to 21:30 UTC)

My question to the owner, among three: whether to "(2) move the 37 World Cup texts out of the recap type and then mark the 99
World Cup matches finished in the archive". The owner answered "Yes to all, for all".

Read before writing, all read-only:

- **Every reader of the finished time in `src/`.** None sorts or filters by how recent it is. They ask whether it is set
  (the brief route, the per-team archive reader for BSD-covered leagues, the record board inside its dates) or whether it is
  unset on one date (the day's finalizer, the cron odds snapshot). Yesterday's recap reads one date.
- **The tables, from D1.** `briefs` has no unique index on game and type, so a type change cannot collide. A trigger sets
  `updated_at` only when the text changes, so a type-only change leaves it. `change_log.new_value` is NOT NULL. The four World
  Cup rows already marked carry times of the form `2026-07-14 21:00:20`.
- **The coverage sweep cannot land on a refiled row.** The World Cup writer's own recap row is `game_recap_wc26_espn:<id>`.
  Of the 37 ids, 0 have that form and 0 are in the writer's list of older ids (counted by script).
- **The brief route** sets `Cache-Control: public, max-age=300` on an answer. Whether anything caches a refusal was not read.
- **A fresh download** at 21:26:04 UTC through the two read routes (637 stored texts, 103 rows), compared by script with the two
  plan files: each of the 37 is still typed `game_recap` and its text hash equals the plan's; each of the 99 has no finished
  time and the plan's score; the rows with a score and no finished time are exactly the plan's 99.
  The comparison was broken on purpose five ways (a text changed, a row already refiled, a score changed, a row already marked,
  a page of the download missing): exit 1 each time, with the cause named and no file written.

The statements are in `outbox/wc-archive-writes-2026-12-31.json`. What differs from "Proposed writes" above, and why:

- **One statement per type, not one per row.** Each carries its id list and a fingerprint of the rows it expects (count, sum of
  the event numbers, characters of text, words). If the list or any row differs, the statement changes nothing.
- **The finished-time statement** uses `datetime('now')` as proposed. It carries all 99 rows with their scores and changes
  nothing unless all 99 match.
- **The change-log rows** are written from the rows that statement marked (World Cup rows with a finished time at or after
  2026-12-31 21:26:10): `old_value` NULL, `new_value` and `ts` the time written.
- **Saved first:** `outbox/wc-recap-refile-saved-texts-2026-12-31.json` holds the 37 rows whole, as the read route served them.
- **Revert** statements are in the same file. The change-log rows would stay as the record.
- **How it is written:** through the D1 connector this session has, as its earlier approved archive writes were.

## The writes (21:30 UTC) and what was read afterwards

Four statements, in this order, each run once. D1's own count of rows changed:

| statement | changed | expected |
|---|---|---|
| 14 in-play texts to `game_live` | 14 | 14 |
| 23 previews to `pre_game` | 23 | 23 |
| finished time on the World Cup rows | 99 | 99 |
| change-log rows, source `finalized_at_backfill` | 99 | 99 |

The time written is `2026-12-31 21:30:35` on all 99.

Read afterwards:

- **From D1:** 103 World Cup rows, 103 with a finished time; 1 distinct new time; 0 rows of any other sport marked since the
  floor; 99 change-log rows for 99 games, each with `old_value` NULL and `new_value` and `ts` equal to its game's finished time.
- **A second download** through the read routes at 21:32:01 UTC, diffed by script against the first (21:26:04): 637 stored texts
  before and after, 0 new; 37 differ, in `brief_type` only, each to its planned type (`updated_at` unchanged, as the trigger
  predicts); 103 rows before and after; 99 differ, in `finalized_at` only, all the plan's ids.
  The diff was broken on purpose five ways (a text outside the plan retyped, a planned text shortened, a planned text sent to
  the other type, a row outside the plan changed, a planned row left unmarked): exit 1 each time, with the cause named.
- **All 103 briefs from the live route,** one request at a time, 21:32:33 to 21:33:27 UTC: 103 of 103 answer 200 with the
  expected label and every expected sentence (`outbox/wc-archive-brief-expected-2026-12-31.json`). Labels: Routine hold 79,
  Level finish 23, Quiet crack 1. 49 briefs carry a quoted line. Before the write, 4 of 103 answered.
  The comparison was broken on purpose twice (one sentence altered, one game's answer replaced by a 404): exit 1 both times.

Checked 103 of 103 games and 637 of 637 stored World Cup texts.

Not verified, and not changed by this write:

- What the coverage sweep does next. 17 games now have no row typed `game_recap` (11 group games, 6 knockout). The sweep can ask
  for a recap for up to 11 of them, 3 a tick. None had been written at the second download (0 new stored texts). Each one it
  writes needs a read against ESPN; the check-in of 2027-01-01 22:45 UTC is where that is read.
- What the app shows for a World Cup game with no recap row.
- That a brief's sentences are right. The comparison is against the replay's prediction, which reads the same stored rows.
- The three previews typed `narrative_context` that a brief still quotes (see "What the briefs would read").

One time in the commit message of `499b03685`'s neighbour is wrong: `cb2bd2f1a` says ESPN was read again at 21:34 UTC. The file
was written at 21:28:04 UTC. I wrote the time without reading the clock. The Man City v Chelsea record carries the right time.

## The sweep, read 2027-01-01 (23:01 to 23:07 UTC)

"Not verified" left two things open: whether the sweep would be held back, and a read of each recap it wrote against ESPN.

**What the sweep did.** Seven writer calls in three cron ticks, one `bracket_delta` row each (03:00:40, 03:00:40, 03:00:41,
03:15:29, 03:15:30, 03:15:30 and 03:30:36 UTC). Four left a recap row, three did not:

| event | match (ESPN) | recap row |
|---|---|---|
| 760441 | Mexico 1-0 South Korea | `game_recap_wc26_espn:760441`, 03:01:11 |
| 760445 | Scotland 0-1 Morocco | `game_recap_wc26_espn:760445`, 03:01:14 |
| 760443 | Türkiye 0-1 Paraguay | `game_recap_wc26_espn:760443`, 03:01:17 |
| 760452 | New Zealand 1-3 Egypt | `game_recap_wc26_espn:760452`, 03:16:12 |
| 760454 | Norway 3-2 Senegal | none |
| 760455 | Jordan 1-2 Algeria | none |
| 760459 | Colombia 1-0 DR Congo | none |

So 4 of the 11 group games have a recap now. Why three calls left none was not read. The day's prompt record holds four World
Cup recap prompts, the four that were written.

**It has stopped, and the cause is in the picker.** `pickWC26BriefGaps` returns the first three uncovered games by date, and
the tried marker is looked at afterwards. The three games that were tried and left uncovered are the first three on every tick,
so every tick skips all three and the other four of the 11 are never reached. The marker lives 30 days. Read from the source
and from the times above (no row after 03:30:36); the markers themselves (KV) were not read.

**The four recaps against ESPN's summary** (`site.api.espn.com`, `fifa.world`, read 23:02 UTC; 4 of 4 read):

| | result |
|---|---|
| score | 4 of 4 match |
| scorer named, and the minute | 4 of 4 match (50', 2', 2', 67'); the sending-off in Türkiye v Paraguay (45'+3') matches |
| venue | named in none |

What does not hold. The prompts of 760441 and 760443 were read whole; the other two were not.

1. **The table is the finished group table, labelled as this match's.** The prompt's block is headed "GROUP A STANDINGS (after
   this result)" and shows every team with three matches played (Mexico on 9 points from 3 wins) for a match of 18 June. Each
   of the four winners has a later group match on record in the archive (events 760467, 760464, 760469 and 760476, dated 24 to
   26 June), so none of the four was its group's last. All four texts state the group from that table: "a perfect group stage"
   and "with nine points" (760441), "a 2-1-0 record in Group C" and "level on points with Brazil at the top of the table"
   (760445), "a 2-1 record for the leaders" (760443), "the second spot in Group G" and "level on points with Belgium at the
   top of the table" (760452). The sweep writes months later, so the table it reads is the finished one.
2. **A figure with nothing behind it, in three of four.** "the 2-1 and 2-3 scorelines in other group affairs" (760441), "a 2-3
   record in their recent competitive outings" (760445), "a 2-3 goal differential spread across the bottom half" (760443). In
   the two prompts read, the only "2-3" is the instruction "Write a 2-3 sentence post-match brief".
3. **Club names the prompt does not carry.** The prompt's rule for international matches says "Include club affiliation on
   first mention of each goalscorer or key player" and gives no club: the three clubs named in 760441 and 760443 are not in
   their prompts. The four texts name five clubs in all. None was checked (ESPN's summary gives no club).
4. **The date.** Two texts give the UTC date, a day after the local one: "on 06-19" for a match played on the evening of 18
   June (760441) and "on 06-20" for 19 June (760443). The prompt's line is `Date: 2026-06-19`, the stored match date.
5. **One row is filed a day early.** The sweep builds the start as midnight UTC of the stored match date, and each of the four
   rows is filed the day before the UTC date of its match: right for the three late kick-offs, and 2026-06-18 for Scotland v
   Morocco, played 2026-06-19 (22:00 UTC).

**The two structural checks.** The 37 re-filed rows: 37 of 37 still carry the planned type (14 `game_live`, 23 `pre_game`),
read from all 648 World Cup brief rows (`GET /archive/query`, 13 pages of 50). The game rows: 103 of 103 have a finished time
(`GET /archive/sport/FIFA World Cup`).

**A side effect.** Each of the seven calls told the bracket object, so seven `bracket_delta` rows dated 2027-01-01 now sit
among the World Cup rows (each says nothing moved).

**Not changed.** No stored text is corrected by this read. For the owner: whether the four texts get the smallest edits (cut
the table claims, the figure with nothing behind it and the unchecked clubs; correct the two dates), and whether the sweep is
repaired or switched off before its markers run out (about 2027-01-31), since a recap written months later reads the finished
table.
