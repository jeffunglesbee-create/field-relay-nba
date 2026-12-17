# CC-CMD-2026-11-29-pre-game-prompt-window-leak

**Repo:** field-relay-nba
**Branch:** main — commit directly, do not create a feature branch or PR
**Status:** OPEN 2026-11-29. Filed with `CC-CMD-2026-11-29-pre-game-gate-single-figures` so that its out-of-scope question has an owner (Rule 87.4). Starts when that CC-CMD's Task 6 reads an unwritten share above 10%, or when the owner asks.
**Scope:** find why the model writes two kinds of wrong sentence in pre-game briefs. **Do not touch** the journalism prompt text in `src/journalism-quality.js` in this CC-CMD: the style block is shared by every sport and every journalism path (relay CLAUDE.md: read it before any change), so a change gets the owner's approval first (Task 3).

## The question

Two sentences from the live read of 2026-11-29 10:50Z, both written on the deployed batch path and both passed by the gate:

- NFL `401873092`: "featuring 3 shots on goal equivalents for team efficiency" (a unit that exists in no NFL data).
- Soccer, 4 of 10 read: "an over/under line of 2.5 goals this season" (a single-game line labelled as a season figure).

## Hypotheses, each with the one command that would refute it (Rule 100). None is believed yet.

- **H1 (the window rule).** The TIME-PERIOD ANCHORING (mandatory) rule in `PROSE_STYLE_RULES` asks every numeric statistic to carry a window, and the model applies it to a betting line. Refute: census the phrase in briefs written by paths that carry the rule and, if one exists, a path that does not; if the phrase is as common where no rule asked for a window, H1 is wrong. $0.
- **H2 (the example leak).** The ONE WINDOW PER COMPARISON example ("## shots this match ...") and "Wembanyama blocked 3 shots" sit in the style text for every sport, and the model copies a figure's shape. Refute: `node scripts/check-prompt-example-leak.mjs` and read what it covers (the batch path or not); census "shots" and "equivalents" in non-soccer, non-hockey briefs by `brief_type`. $0.
- **H3 (the batch format).** Twelve games in one prompt cross-contaminate. Refute: count the same defects in single-game briefs (the other `validatePreGameBrief` call site) from the same days. $0.

## Tasks

1. Run the three refutations over the stored briefs; **artifact** `outbox/pre-game-prompt-census-<date>.json` with `read N of M rows`. Name a cause per hypothesis, or write "not shown".
2. If a cause is shown, write the exact proposed text change and its blast radius (every sport and path that carries the block, counted from the code) to `outbox/`, and ask the owner once. If none is shown, say so and close.
3. Only on the owner's approval: make the change under Rule 90 (a check that has only passed proves nothing), measure the unwritten share and the defect counts again, and record both reads.
4. Outbox manifest last.

## Done condition

A census artifact naming a cause or "not shown" for each hypothesis, and either the owner's answer to the proposal or the closing note.

---

## Addendum 2026-12-17: the same class on the KV `game_live` path, read from a stored row (BUILD-ON-A, from `docs/CC-CMD-2026-12-17-soccer-table-context.md`)

The EFL Cup quarter-final Fleetwood Town v Everton (`espnEventId 401932186`, kickoff 2026-12-17T20:00Z, status `Scheduled`) had a stored brief, read at ~17:12Z from `/journalism/game/401932186` and from D1 (`briefs`, `game_live_efl cup_401932186` and `pre_game_EFL Cup_2026-12-17_e401932186`, both 424 characters, the same first 400 characters; `contextHash 5cf18885`, `generatedAt 1797524231475`):

> Everton's -340 DraftKings line reflects their Premier League status, but Fleetwood Town earned a 0-0 draw at home in this matchup, forcing the tie into extra time and potentially penalties. The replay advantage now tilts toward the away side in a cup competition where lower-division teams have capitalized on first-match stalemates before.

The game is a single-leg tie that had not kicked off: ESPN status `Scheduled`, and the scoreboard event in the standings probe's artifact (`outbox/soccer-standings-probe-2026-12-17T17-06-50-472Z.json`) has `notes: []`. No earlier leg or draw is in what was read. The row is stored as `game_live` before kickoff, and this is the KV game-brief path (queue consumer `type: 'game-brief'`), which the `pre_game` gate in `validatePreGameBrief` does not cover. **Not measured:** which prompt text the model was sent (the stored row does not keep it), whether `0-0` was in it, why a pre-kickoff game is typed `game_live` (`classifyGameBriefType` types a non-null score with `isFinal` false that way; whether ESPN sends a score of `0` before kickoff was not read), and how many other pre-kickoff soccer rows read like this. The unblock is the same measurement this CC-CMD's Task 1 asks for, run over `game_live` rows whose `date` is the day they were written and whose game has no `finalized_at`. The table line added by `docs/CC-CMD-2026-12-17-soccer-table-context.md` gives the model real positions to write from; it does not remove the invented sentence, and it is not claimed to.

**Re-read 2026-12-17T18:11Z (the 424-character text above is no longer what is stored).** `/journalism/game/401932186` returned a 304-character brief ("DraftKings favors Everton at -370 … leaving the hosts a 21.3% path to advance."), `generatedAt 1797528732213` (17:32:12Z), `contextHash` still `5cf18885`. D1 `SELECT id, length(brief_text), instr(brief_text,'0-0'), instr(brief_text,'draw'), instr(brief_text,'extra time') FROM briefs WHERE game_id='401932186'`: both rows `len 304`, all three `instr` 0; `game_live_efl cup_401932186` `updated_at 17:32:12`, `pre_game_EFL Cup_2026-12-17_e401932186` `updated_at 17:35:49`, `created_at` unchanged (10:02:18 and 10:01:35). So between ~17:12Z and 17:32Z something rewrote the brief with the sentence gone, before the table-line deploy landed (the hash has no `:t` suffix). **What rewrote the `pre_game` row, read at 22:18Z:** `sweepKVBriefs` (`src/index.js` ~L7057) takes the first row for the `game_id` whatever its `brief_type`, and the `pre_game` row is the oldest, so it takes the KV text; filed as `docs/CC-CMD-2026-12-17-sweep-overwrites-pre-game-row.md`. The `game_live` and KV text itself was regenerated by the queue consumer; **not measured:** why the 17:32Z regeneration dropped the sentence, and whether it came back on any other pre-kickoff soccer row. The finding above stands as a record of what was read at ~17:12Z; it is not a claim about what is stored now. The owner approved deleting the `pre_game` row on the premise that it held the sentence; it does not, so nothing was deleted.

