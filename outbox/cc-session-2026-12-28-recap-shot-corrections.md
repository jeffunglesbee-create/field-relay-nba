# Session — 2026-12-28 — stored soccer recaps: false shot claims corrected

Owner, after seeing the before-and-after page: "Yes, save the old text, push it, then write the corrections".
Earlier: "Push but use rule 42 and novel thinking to not cut anything".

## What changes
- 268 rows of `briefs` (field-archive), 271 sentences. No sentence is removed; every row keeps its sentence count.
- 160 sentences: the number replaced by rule. 97: reworded by hand. 12: early FA Cup matches where ESPN shows 0 shots on target for both
  teams although goals were scored, so no shot number is stated. 2: other sentences in the same recaps (a 4-0 score that was 2-0, and a
  "struggled to generate consistent offense" line for a team with 30 shots).
- 6 sentences counted false earlier are true as written and are left alone (an earlier count of 7 was wrong).

## Where the figures come from
ESPN match summaries (team box score and commentary), read 2026-12-28. Of 272 matches, commentary shot totals agree with the box score for
219, differ by one for 7, and are incomplete for 33, where the box score is the only source; the rest are the broken-figure matches above
and one fetch that failed on a duplicate id format. Mid-match recaps use as-of-minute figures counted from commentary.

## Files
- `outbox/recap-shot-corrections-2026-12-28.json` — id, old text, new text, sha256 of each, new word count. This is the saved copy.
- `scripts/apply-recap-shot-corrections.mjs` — `MODE=check|apply|restore`; writes a row only where its stored text is exactly the saved copy.
- `.github/workflows/apply-recap-shot-corrections.yml` — manual dispatch only.

## Checked before the push
- All 268 rows re-read from the public archive route: each held the saved old text.
- The script against a fake database: apply, repeat, restore and apply-again pass; a wrong key, a row edited by someone else (left as it
  was), a missing row and silently ignored writes each exit 1.
- Workflow checks: git-state-swallow, no-literal-secret-writes, sync-secret-wiring, workflow-timeouts, ancestor-guard-census, push-lands,
  workflow-if-eval, no-bdl: all pass.

## Guard failure after the push, and the fix
Guards run 52220886201 failed one step, "No absence-collapse site appears beyond the baseline": the new script returned
`j.results || []`, so a reply without results read as no rows. The script now throws instead. That check was not run before the push;
only the checks that read workflows were.

## Not done, and limits
- A second reader checked the first pass of the wording; the fixes made after it were checked by the author and a number check only.
- Errors that are not about shots were seen and not changed: Club Brugge v Aston Villa (says Brugge won 3-2; lost 2-3), AGF v Egnatia (says
  AGF did not score; 1-1), Wigan v Barnsley (says Wigan scored 3; 2), PSG v Barcelona (says PSG overcame a deficit), a Dortmund v Villarreal
  recap (says Villarreal scored none and also 2), Real Sociedad v Espanyol (says Espanyol failed to break through; scored), Le Havre v
  Monaco ("shots into 0 points"). Nobody searched all recaps for this kind.

## To undo
Dispatch "Apply soccer recap shot corrections" with mode `restore`.

## Result (written after the push)
- Check run 52220932578: 268 rows held the saved old text; nothing written.
- Apply run 52221036719: 268 updates sent, 268 rows hold the new text (`outbox/recap-shot-corrections-apply-result.json`).
- Read back through the public archive route: 268 of 268 hold the new text with a matching word count; the other 1,891 soccer recaps are
  unchanged and no row appeared or disappeared.
- Another non-shot error, seen in this read and not changed: `game_recap_760428_2026-07-15` (Spain 0-0 Cape Verde) gives Spain 14 points
  and a +12 goal difference; a three-match group allows at most 9 points.
