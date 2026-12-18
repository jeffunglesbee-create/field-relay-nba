# CC-CMD 2026-12-18: Archive rows no ESPN listing can fill: the separate sources, and who holds each

**Repo:** field-relay-nba (the accounting) with field-tonight (two of the sources). **Type:** B.
**Status:** FILED with `docs/CC-CMD-2026-12-18-archive-streams-gap.md` Task 3. Owner, 2026-12-18: "if a row can't be filled then a separate source must be used and accounted for in the build."

## 0. BUILD-ON-A
The EFL tiers' broadcast listing is owned by field-tonight `docs/CC-CMD-2026-12-01-efl-streaming-listings.md` (Roku Golazo); this CC-CMD does not duplicate it, it names it as the source for those rows and says what the archive needs from it. The MLS rows without a game are `docs/CC-CMD-2026-12-18-mls-unscored-slate-rows.md`. The relay's BSD broadcasts route (`docs/CC-CMD-2026-10-10-bsd-broadcasts-territory.md`, DONE) is used as is, territory filter applied by the caller.

## 1. What the build does with a row it cannot fill (`scripts/backfill-archive-streams.mjs`)
Every null-streams row in the window gets ONE disposition, and the run fails if the dispositions do not sum to the rows asked: `filled:<tier>`, `already-had-value`, `heldBack:unscored-no-espn-id`, or `unfillable:<reason>`. The tiers, in order: ESPN scoreboard (`espn-board`), ESPN per-event summary (`espn-summary`, for an event not on the board), the relay's BSD route for rows with a BSD id, US-territory rows only (`bsd`). An `unfillable` or `heldBack` label carries the NAME of the next source and the document that holds it (`NEXT_SOURCE` in the script), printed and written to `outbox/archive-streams-backfill-*-latest.json` under `nextSource` with the rows left. After an apply run the null count per label must EQUAL the unfilled plus held-back count, or the run fails.

## 2. The remainder by label, and its source (from the probe, run 50366162137, and the BSD id counts, D1 2026-12-18)
| rows left (null streams) | what ESPN did | source named | where it is held |
|---|---|---|---|
| EFL League One 218, League Two 227, Trophy 108 | lists nothing | Roku Golazo listings | field-tonight `CC-CMD-2026-12-01-efl-streaming-listings.md` |
| EFL Championship 96, EFL Cup 39 | lists nothing for these | BSD first (all 223 and 49 have a BSD id); what BSD lists no US channel for stays with the Golazo CC-CMD | this build (tier 3), then the same CC-CMD |
| Ligue 1 67 | lists nothing | BSD (all 67 have a BSD id) | this build (tier 3); what is left has no source identified |
| UEFA qualifiers 79, UEFA main 11 | not asked (qualifier slugs unknown) / asked with ESPN's public slugs, unverified | BSD (every one has a BSD id) | this build (tier 3) |
| NHL 52 (38 not on ESPN's board) | event not found by day | ESPN per-event summary by id (tier 2); the dry run says whether it answers | this build (tier 2); if it does not, the reason is named and no source is identified |
| FA Cup 45 | lists nothing | none identified | named in the accounting |
| MLB 2 | not on the board | MLB statsapi (schedule broadcasts), which field-tonight already reads for a verdict | field-tonight picks-reconstruct-v2 |
| MLS 600 (both tables) | no ESPN id | NOT filled: held back as unscored rows with no ESPN id | `CC-CMD-2026-12-18-mls-unscored-slate-rows.md` |
| AFL 74, CFL 53, AFLW 1, FIFA World Cup 92 (until asked), CFB 7 | not asked, other writers | none identified; World Cup and CFB are tried through ESPN's public slugs, the rest are named | named in the accounting |
| golf 142, PGA Tour 13 | not asked | none needed: an individual-competitor event, never a pick | named in the accounting |
| lowercase `wnba` 23 | not asked (label) | the label's own CC-CMD, not this one | named in the accounting |

## 3. Premises, each with the one command that tests it
| premise | command | state |
|---|---|---|
| ESPN's per-event summary lists broadcasts for an event the board does not carry | the dry run, `espnSummaryTopLevelKeys` and the `espn-summary` counts | UNTESTED until the dry run |
| BSD's US-territory rows fill Ligue 1, EFL Championship and Cup remainders | the dry run's `bsd` counts per label | UNTESTED until the dry run |
| a BSD channel name is acceptable text for a column Scout reads by exact name | not asserted: a name Scout's registry does not hold makes Gate 0 answer "unrecognised outlets", the same as null | stated, not tested |

## 4. Done condition
After the apply run, `outbox/archive-streams-backfill-apply-latest.json` reads `sumsToRowsAsked: true` and `afterApply.equalsUnfilledAndHeldBackPerLabel: true`, and every label with rows left has a `nextSource` that names a document. Nothing is left as a bare null.
