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
