# Session 2026-12-29: what was read after the push

- **Day list:** 2026-12-25 and 2026-12-13, which each hold doubled NBA rows, serve no event id twice.
- **Guards run 52518908881:** one step failed: 164 of 165 score-claim mutants, `M9d` killed after 180 s. Alone, that mutant
  finishes in about 1 s and is caught (8 of 8). The same kind of hang was recorded 2026-12-27 in another harness; cause unknown.
- **Score filler:** `score-fill.yml` runs 52513519664, 52415727460, 52295673097 and 52216830227 each filled 0 scores with
  433 to 445 games unresolved, and each reported success. Not investigated or changed.
- **App-written briefs, measured:** 4,711 rows have `source='client'` (385 created 2026-12-16 to 12-29, 353 of them night-time
  recaps); 333 of the 385 were rewritten after creation. Two decisions about that write path are with the owner.
- **Test brief:** the app's post-deploy browser check had stored a brief for its synthetic game; fixed in jubilant-bassoon
  (`outbox/cc-session-2026-12-29-pl-verify-test-brief.md` there). The stored rows are unchanged.
