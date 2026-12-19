# CC-CMD 2026-12-18: Archive rows no ESPN listing can fill: the separate sources, and who holds each

**Repo:** field-relay-nba (the accounting) with field-tonight (two of the sources). **Type:** B.
**Status:** BUILT 2026-12-18; the candidate sources of 2026-12-19 are TESTED in section 2a (results in sections 6 and 7). FILED with `docs/CC-CMD-2026-12-18-archive-streams-gap.md` Task 3. Owner, 2026-12-18: "if a row can't be filled then a separate source must be used and accounted for in the build."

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


## 2a. The candidate sources added 2026-12-19 (from a parallel Antigravity session's Section 2), each tested before it was written into this build
Listed in that session's edit as sources for the rows left. Each is a claim until one command has read a real document of it (Rule 72); this table is that result. Keys-only probe: `scripts/archive-streams-source-probe.mjs`, workflow `archive-streams-source-probe.yml`, artifact `outbox/archive-streams-source-probe-latest.json`; the ESPN rows by the backfill dry run (run 50417607425).

| claimed source | for | result (2026-12-19) |
|---|---|---|
| BSD, `bsdLeagueId: 6` | Ligue 1 (67) | USED (tier `bsd`, US-territory rows only). Held back by the first-page-only finding until the route pages (`src/bsd-paging.js`, section 8 of the gap CC-CMD). |
| ESPN `fra.1` + the Drive Broadcast Accuracy doc, the `LIGUE_1` bundle | Ligue 1 | ESPN `fra.1`: MEASURED, lists nothing for 67 of 67 rows (run 50366162137). `LIGUE_1` is the CLIENT's bundle-table key, which is what 70 archive rows wrongly hold as `streams` (section 5). A doc stating that beIN carries the league is a rule, not a per-game listing: not used. |
| ESPN summary + `api-web.nhle.com` `tvBroadcasts` / `nhleGameId` | NHL (52) | USED. ESPN's summary does not know the 38 `nhl_` rows (they carry NHL's own id); NHL's landing document filled 38 (tier `nhl-landing`). 13 rows carry ESPN ids and have no NHL id. |
| ESPN `soccer/eng.fa` only; `bsdLeagueId: null`; ESPN+ via `bundleIfListed` | FA Cup (45) | CONFIRMED NEGATIVE: ESPN lists nothing for 44 of 45; 0 of 45 rows have a BSD id (D1). `bundleIfListed` is the client's. Stays unfilled, named. |
| ESPN `australian-football/afl` | AFL (74) | TESTED NEGATIVE: 74 of 74 not found, board or summary. The rows' `espn_event_id` (e.g. 38494) is not an ESPN event id. |
| Squiggle (`src/afl-squiggle.js`), Kali AFL Stats | AFL (74; 138 AFL archive rows in all) | Squiggle TESTED NEGATIVE, twice. (1) Through the relay's own `/squiggle` route on 2026-12-19 (a game document, no broadcaster field). (2) Read directly on a runner on 2026-12-19 with the contact address the owner supplied for the purpose (`claude@field.dev`, passed as a workflow input to the User-Agent `FIELD-Global-Sports-Intelligence/1.0 (jeffunglesbee-create/jubilant-bassoon) - <address>`, Squiggle's own shape; run 50439491596): `?q=games;year=2026` answered 200 with 218 games and `?q=tips;year=2026;source=8` 200 with 218 tips; the 26 game keys and 21 tip keys hold ids, teams, scores, venue, times, round, status and tips, and **no broadcast-like key with a value in any of the 436 documents**. **All 138 AFL archive rows carry a Squiggle game id in `espn_event_id`** (138 of 138 matched exactly), so the join is exact if a broadcaster source for AFL is ever found. The relay's own Worker secret `SQUIGGLE_CONTACT` is still `unset` (staged-verification check 14, 2026-12-19 03:46Z): the supplied address was used for this probe only and was not set on the Worker, which is the owner's step. Kali AFL Stats: not tested, a third party whose terms are for a human to read (Rule 45). |
| `cflscoreboard.cfl.ca` | CFL (53) | TESTED NEGATIVE: 20 completed tournaments read, no broadcast-like field with a value. |
| `echo.pims.cfl.ca/api` | CFL (53) | TESTED POSITIVE and USED (tier `cfl-fixtures`): `/seasons/75/fixtures?limit=300&per_page=300` returns 95 fixtures, 86 with `broadcasting_options` (a list of strings); **all 53 CFL archive rows equal a fixture's `genius.id` exactly** (no name matching) and all 53 have a list. 53 filled. The list states no territory (Canadian and US networks together; the run log shows six distinct values), so it is stored as the vendor gave it, as the ESPN rows are; the doc says so rather than hiding it. |
| FBSchedules "2026 US TV rule: 34 games on CBSSN, others free on CFL+" | CFL | NOT USED: a third party page and a rule, not a per-game listing (Rule 45). Observation only: the CFL list above carries CBSSN on 34 games, the same count. |
| `aflapi.afl.com.au/afl/v2/matches` (competition 3, `aflw:<id>`) | AFLW (1) | TESTED NEGATIVE: 117 matches read the way the relay reads them, no broadcast-like field with a value. |
| ESPN `soccer/fifa.world` + the FBref GH Actions workflow | FIFA World Cup (92) | ESPN USED and MEASURED: 92 of 92 filled (apply run 50393469962). FBref not needed. |
| ESPN `football/college-football` + CollegeFootballData (`src/cfbd.js`) | CFB (7) | ESPN USED and MEASURED: 7 of 7 filled (6 on the board with `groups=80`, 1 by the summary). CollegeFootballData not needed. |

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

## 5a. The `resolveBundle:` placeholders, resolved without rejecting or clearing anything (2026-12-19)
Owner: "no [to rejecting] if at all possible, use novel thinking to achieve positive result." What was measured, then done:
- **It was one episode, not a standing writer.** All 87 rows (70 regular, 17 postseason) are dated 2026-05-09 to 2026-05-31; none since. The relay's writer is untouched, so nothing is rejected.
- **A token is a placeholder, never data**, so the backfill's guard now treats `resolveBundle:%` as blank (`BLANK_OR_PLACEHOLDER`, in the script; `src/` is not changed because nothing writes the token any more): a sourced listing replaces it, and a real value is never replaced.
- **Result (apply run 50435202457): 54 placeholders replaced by sourced listings** (espn-board 37, espn-summary 15, bsd 2). The decode idea, that the key itself names the network FIELD's own client table gave the game (`EPL_PEACOCK` is Peacock), was TESTED before use: where a sourced listing also existed the decoded label was among the listed names on **44 of 54** rows (EPL_PEACOCK 13 of 16, EPL_USA 5 of 8, LIGUE_1 0 of 2, WNBA_USA 1 of 2, WNBA_NBC 2 of 3, the rest all). About 4 in 5 is not enough to write as a listing, so the decode tier exists but is OFF unless asked for (`--decode-bundle-keys`); the per-key table is in the apply artifact (`bundleKeyTableCheck`).
- **33 stay as they were** (87 minus the 54), each accounted: 14 are scored postseason rows with a placeholder no source lists (they carry no ESPN id; `placeholder-kept-no-sourced-listing`), and 19 are unscored rows with no ESPN id (IPL 2, La Liga 4, WNBA 10, and 3 postseason), held back like the MLS ones. The owner can switch the decode on for the 14 with the 80% figure in view.

### 5b. The decode, switched on for the 14 (owner, 2026-12-19)
Owner order: "Switch on the decode for the 14." Dry run first (run 50499916399): exactly the 14 scored postseason rows with a placeholder no source listed (NBA 7, NHL 7, 2026-05-20 to 05-30), nothing else. Apply run 50500508709: 14 written, tier `bundle-key`, the after-apply null counts equal the accounting. The value stored is the network FIELD's own client table named for the game (e.g. `NBA_ESPN` -> ESPN), spelled as Scout's registry spells it. **It is a prediction the client made in May, not a listing:** where a sourced listing could be compared, the label was among it on 44 of 54 rows, so about one of these 14 may name a network the game was not on. 19 placeholder rows remain in D1 (IPL 2, La Liga 4, WNBA 10 and 3 postseason): unscored rows with no ESPN id, held back.
