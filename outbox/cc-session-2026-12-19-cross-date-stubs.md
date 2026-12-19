# Session doc 2026-12-19: archive stubs dated on another day than their ESPN-id twin

Scope: `docs/CC-CMD-2026-09-13-archive-duplicate-rows.md`, section "Found 2026-12-19" (added under BUILD-ON-A; no new CC-CMD filed). Read-only against the archive; nothing was written to D1.

## HEAD progression
`9a739c62` (first finding) -> `f52ba8cc` (stub date read as the UTC day, on 3 pairs) -> `fd20806c` (the reader) -> this commit (the census result and its correction).

## What was built
- `scripts/read-cross-date-stubs.mjs`: SELECT-only reader. Every row of one sport with no ESPN event id (a stub) against every row with one (a twin), in both game tables, paired by `resolveTeamKey` (the census's own join key, unordered). Seven classes, coverage printed with the result. 49 assertions.
- `scripts/mutate-read-cross-date-stubs.mjs`: 33 mutations, 33 caught (Rule 90). Four were read to fail on an assertion rather than a crash; two that failed by crash were made to fail on assertions first.
- `.github/workflows/read-cross-date-stubs.yml`: dispatch only; self-test and mutation harness run before the read; the record is committed to `outbox/`.
- The merge plan (`buildSymmetricPlan`) and its apply path are untouched. They are the owner-approved write path with a fixed approved pair count, so the census is a separate reader, not an extension of them.

## Premises, and the command that tested each (Rule 100)
| premise | result |
|---|---|
| "a placeholder club resolves to no key" | refuted: `resolveTeamKey("TBC Away")` is `tbcaway`. Placeholders ("TBC Away" 9 uses, "TBC Home" 3, the only two in the archive) are excluded by name. |
| "a name-prefix join pairs the clubs" | refuted: 14 of 31 rows paired. `resolveTeamKey` paired 17 of 17 spellings tried. |
| "every cross-date stub carries the UTC day of its twin's kickoff" (my own statement, `f52ba8cc`, read on 3 pairs) | refuted as a rule. 160 of 160 stubs dated after a twin with a start_time carry it; 71 stubs are dated a day BEFORE the twin. |
| "every MLS `postseason_games` row is a stub" | held: 312 of 312 have no ESPN id and no start_time. |

## Result (run 50500783351, record `outbox/cross-date-stubs-2026-12-19T14-47-01-734Z.json`)
728 stubs against 339 twins (318 with a start_time). same-day 225, cross-date-utc 160, cross-date-adjacent 75, no-twin 256, placeholder 12. 460 stubs have a twin and 235 of them (51%) are on another date, so the page's same-day hiding rule can reach 225 of the 460. Detail, the 06-30 and 07-06 creation days, and the example (Chicago Fire v Charlotte, three rows for one match) are in the CC-CMD section.

## Verified vs not
- Verified: the counts above (the reader's own coverage line), the creation days of the 62 and 140 dash rows (D1 read through the Cloudflare connector, `created_at` by id list).
- Not verified: why the 06-30 import used a different date than the 07-06 one (the writer is outside this repository); the creation days of the 9 `postseason_games` rows dated a day before their twin; why 251 postseason stubs have no twin; whether any cross-date stub is a different game of a best-of-3 than its twin; how the page rendered any of them (only the 2026-12-19 final's card was seen, and only as present).

## Carry-forward
No second CC-CMD: the open work is the cleanup decision, which sits behind the owner approval already written into `docs/CC-CMD-2026-09-13-archive-duplicate-rows.md` ("nothing here is authorised until the owner approves the deletion"). Relay contract (Rule 65): none changed. Client consumer: none. Integration status: reader VERIFIED on live data (run 50500783351).
