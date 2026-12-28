# 2026-12-28 - World Cup recap corrections

Owner: "Yes" to preparing them with no database write, then, after reading the before-and-after page,
"Yes, push it and apply the corrections".

## What this commit holds
- `outbox/wc-recap-corrections-2026-12-28.json`: 231 stored `game_recap` rows for the World Cup, each with its old text,
  new text, both hashes and the new word count. It is also the saved copy that `mode=restore` writes back.

## Which recaps
272 World Cup recaps (the 35 rows under that sport name that are not World Cup matches were left out) were read against
ESPN's data for all 104 matches. 231 change, 41 do not. 60 of the changed rows are the first write-up on a match screen.
83% of the words in the changed rows stay as written; 7 rows lose more than half.

## How the corrections were made
- Each recap was read by one reader and re-read by a challenger, then the corrected set was read once more by a fresh
  pair (find, then judge).
- Claims ESPN's data contradicts were corrected, or cut where there was no true replacement.
- Leftover template text was cut (another sport's wording, placeholder scores and records, one leaked writer instruction).
- "Tonight", "night" and "afternoon" were fixed where they contradict the kickoff time.
- Mid-match texts were kept, per the owner's earlier ruling.

## Checks before the write
- The apply script against a stand-in SQLite table: check (231 pending), apply (231 done), restore (231 back to the old
  text); a row outside the plan was untouched.
- Stored text re-read through `/context/date`: 231 of 231 equal the plan's old text.
- The earlier soccer audit, rerun on the corrected texts: 8 World Cup rows flagged (99 before). 5 are mid-match texts,
  3 are true statements the audit cannot parse.

## Not checked or not fixed
- 32 of 104 match screens show a different kind of write-up first (mostly night_owl). Those rows are not in the plan.
- 4 knockout recaps call a match a draw without mentioning the shootout.
- Claims ESPN's data cannot settle (history before the tournament, injuries, odds, broadcaster, weather).

## To apply
1. Push `main`. No `src/**`, `wrangler.toml` or `workers/**` change, so no deploy.
2. Dispatch `apply-recap-shot-corrections.yml` with `mode=check`, `plan_file=outbox/wc-recap-corrections-2026-12-28.json`.
3. Dispatch with `mode=apply`. Undo: `mode=restore` with the same plan file.

The workflow commits its outcome as `outbox/wc-recap-corrections-2026-12-28-<mode>-result.json`. This document was written
before either run.
