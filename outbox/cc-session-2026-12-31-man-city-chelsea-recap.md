# Manchester City v Chelsea, 2026-12-12: one sentence of the stored recap corrected

Date: 2026-12-31. ESPN event 401878742. Record written before the write; the result is at the end.

## Who asked for what

My 18:31 UTC report listed this recap among the decisions that were the owner's, and the owner answered "Yes", then "To all, for
all". I prepared two wordings and showed them. My next question named the first: whether to "(1) write recap text A into
the two stored Man City v Chelsea rows in the archive". The owner answered "Yes to all, for all".

## What was wrong

The stored recap put two scorers with the wrong club and called one match's goals "this season".

| | sentence |
|---|---|
| before | Cole Palmer, Colwill, and Iliman Ndiaye scored for Chelsea this season; Erling Haaland, Ndiaye, and Morgan Rogers netted for City this season. |
| after | Cole Palmer, Colwill, and Morgan Rogers scored for Chelsea; Erling Haaland and Iliman Ndiaye netted for City. |

Nothing else in the text changes. The new text is 62 words.

## Where it is stored

Two rows of `briefs` hold the same text, byte for byte (389 bytes):

- `game_recap_epl_401878742`
- `pre_game_EPL_2026-12-12_e401878742`, typed `pre_game_overwritten`

## The check against ESPN (read again at 21:34 UTC, one request)

ESPN's summary lists 6 goals. For each, three fields were compared: the club the goal is credited to, the commentary line, and
the club whose roster holds the player.

| minute | scorer | credited to |
|---|---|---|
| 20 | Levi Colwill | Chelsea |
| 52 | Erling Haaland | Manchester City |
| 62 | Iliman Ndiaye | Manchester City |
| 74 | Morgan Rogers | Chelsea |
| 78 | Cole Palmer | Chelsea |
| 84 | Levi Colwill, own goal | Manchester City |

- Score 3-3, Etihad Stadium, records 8-4-3 and 7-2-6: equal to the text's other sentences.
- The own goal stays where the recap already has it, in its first sentence.
- Checked 2 stored rows and 1 match against 1 source. Earlier today the same check was broken on purpose three times and went
  red each time; those breaks were not re-run at 21:34.

## How it is written

- Plan file: `outbox/recap-corrections-2026-12-31-man-city-chelsea.json` (2 rows; old and new text with their SHA-256).
- The existing correction workflow, `apply-recap-shot-corrections`, on a runner: `check`, then `apply`. Its statement is
  `UPDATE briefs SET brief_text = ?, word_count = ? WHERE id = ? AND brief_text = ?`, so a row whose text has changed since is
  left alone. `restore` puts the old text back from the same file.
- A text change sets `updated_at` on these two rows (the table's trigger).
