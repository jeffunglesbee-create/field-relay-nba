# CC session — 2026-12-27 — the recap writer copied "3 shots" from its own instructions

**Approval:** owner "Yes" to replacing "3 shots" with "## shots" in both writer instructions, adding a test and pushing to main.

## What was wrong (read 2026-12-27, D1 `field-archive`, read-only; truth is ESPN's match summary)
- 2,156 soccer `game_recap` rows read; 321 give a shot count (337 counts, 318 of them "3").
- 280 recaps could be judged against ESPN (the rest: no ESPN shot data, or "shots converted" wording): 254 carry a count that matches neither team.
- Example, 2026-12-26 Bristol City at QPR: "Both sides recorded 3 shots this match." ESPN: 13 and 21.
- The stored prompt for that recap (`prompt_records` 3864 to 4496) holds **no shot data** and does hold `"Wembanyama blocked 3 shots"`.
- The figure was in the active-voice style line, which every sport's prompt gets (no sport gating).
- `check-negative-examples-are-not-instantiable.mjs` reads "do not write this" examples only; the figure was in a "write this" one, and it was not in `PROMPT_EXAMPLE_LITERALS`, so layer 2f did not report it.

## Changed
- `src/journalism-quality.js`: the active-voice example reads `"Wembanyama blocked ## shots"`. A copy is now visible and is reported by 2f (`##` is tracked).
- `src/index.js`: the same line in `RELAY_STYLE_RULES`. That list has no reference anywhere in `src` or `scripts`, so this copy reaches no prompt.
- `scripts/check-negative-examples-are-not-instantiable.mjs`: no sport's instructions may carry a shot count; `src/index.js` style lines are read as text. Already run by `deploy.yml` (self-test and main).

## Verified
- Test on the unchanged source: 8 failed, exit 1. On the changed source: all passed, exit 0.
- Local run of the `run` steps of `deploy.yml` and `guards.yml` in copies of `302f7975b`: 252 distinct steps, 250 passed, 13 not run here (deploy, secrets or workflow expressions).
  - `check-archive-date-keying.mjs`: needs `RELAY_SHARED_SECRET`, which this container does not hold. Its self-test passed (15 of 15).
  - `absence-collapse-ratchet.sh`: 22 against a baseline of 21, at `scripts/check-nhl-slate-espn-id.mjs` (not part of this change). Main's `67e1b557d` fixes it; after merging main the ratchet passes, as do the four prompt checks.

## Not verified
- **Effect on new recaps: STAGED.** Blocked until a soccer recap is written after the deploy. Verify with:
  `SELECT sport, brief_id, recorded_at FROM prompt_records r WHERE brief_type='game_recap' AND recorded_at > '<deploy time UTC>'` joined to `briefs` on `id = brief_id`, then compare every "N shots" in `brief_text` with ESPN's summary for that match. Any "## shots" or unsupported count is a failure.
- The model can still write a count with no data behind it; this removes one source. No check yet compares a shot count with the match facts.

## Not changed
- Stored recaps keep their false counts. Rewriting or clearing them is the owner's decision.
- Related task file: field-laboratory `docs/CC-CMD-2026-08-23-prompt-numeral-mining.md` (CLOSED 2026-08-24) removed other example figures and left this one. Not edited here (approval covered this repo).

## Found on the way, not changed
- `prompt_records` since 2026-12-26: 502 recap writes for 79 finished matches. The five most rewritten have one `game_hash` across 9 to 11 writes. Cause not looked at.
