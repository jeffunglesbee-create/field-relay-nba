# CC-CMD 2026-12-18: Archive rows no ESPN listing can fill: the separate sources, and who holds each

**Repo:** field-relay-nba (the accounting) with field-tonight (two of the sources). **Type:** B.
**Status:** BUILT 2026-12-18 (results in section 6). FILED with `docs/CC-CMD-2026-12-18-archive-streams-gap.md` Task 3. Owner, 2026-12-18: "if a row can't be filled then a separate source must be used and accounted for in the build."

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
| NHL 52 (38 not on ESPN's board) | event not found by day | MEASURED: ESPN's summary does not know them either; 39 rows have ids starting `nhl_` carrying NHL's own game id, and NHL's landing document (tier 2b) filled 38 | this build (tier 2b); 13 remain with ESPN ids and no NHL id |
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

## 5. Found while building: non-broadcast tokens in `streams`
70 archive rows hold `resolveBundle:<KEY>` (EPL 26, WNBA 19, La Liga 10, MLS 10, Ligue 1 2, IPL 2, MLB 1; D1, 2026-12-18). The token is the CLIENT's bundle-table key (`jubilant-bassoon src/legacy/field.js` `resolveBundle`, which posts to `/archive/game`); the relay stores any string it is given. Premise to test before acting (Rule 100): that these rows come from the client's post and not from a relay path; command: `grep -n "resolveBundle" ~/jubilant-bassoon/src/legacy/field.js` and the `/archive/game` caller at lines 13869 and 13908. Not fixed here. Options for the owner: reject or null a value that starts `resolveBundle:` at `/archive/game` (Rule 60, the relay owns the contract) and clear the 70.

## 6. Results (2026-12-18)
The three added sources worked where the probe said they could: `espn-summary` filled 2 MLB rows that were not on the board, `bsd` filled 56 (Ligue 1 32, MLS 13, EFL Championship 8, EFL Cup 1, UEFA Champions League qualifying 1, Europa League qualifying 1), `nhl-landing` filled 38. What no source filled is named in section 2 and in the artifact; the UNTESTED candidates (NBA schedule document, aflapi, the CFL source) are the next ones to probe, each a one-command read on a runner before anything is built on it.
