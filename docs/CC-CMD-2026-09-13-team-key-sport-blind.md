# CC-CMD-2026-09-13 — `resolveTeamKey` resolves a college to a pro club

**Status:** CLOSED 2026-12-30. All tasks met; the restated done condition reads 0 failing of 154 (census of 2026-12-30).

Second CC-CMD from `CC-CMD-2026-09-11-odds-identity-join-cfb`, filed per Rule
87.4. That one's Task 0 was to probe a real Saturday slate before writing the
matcher. It found this instead, and this must be fixed **first**: matching a key
that is wrong is meaningless.

## Measured live, `/identity/mismatches?date=2026-09-12&sports=CFB`

80 CFB rows, 24 vendor events, 0 matched, and:

```json
"key_substituted": 6,
[ {"name":"Liberty",    "key":"newyorkliberty"},
  {"name":"Minnesota",  "key":"minnesotaunitedfc"},
  {"name":"Colorado",   "key":"coloradorapids"},
  {"name":"Houston",    "key":"houstondynamofc"},
  {"name":"Cincinnati", "key":"fccincinnati"},
  {"name":"Charlotte",  "key":"charlottefc"} ]
```

`resolveTeamKey`'s alias map is **sport-blind**. A college named for a city
resolves to that city's professional club — five MLS sides and one WNBA side.

**These keys are written into D1.** The archive therefore asserts a college
football game was played by the Colorado Rapids. That is DO NOT INVENT at the
source, and strictly worse than the join it breaks: an unmatched row is a
missing fact, a substituted key is a false one.

> **CORRECTED 2026-09-13 during Task 1 — the paragraph above is wrong and is
> kept, struck, because the reasoning it caused is worth being able to retrace.**
> Checked at HEAD across all 20 `resolveTeamKey` call sites (`src/index.js`
> 1218, 6597, 6610, 6739, 6748, 12987, 12989, 15038, 15049, 15078;
> `context-assembler.js` 449-461; `ambient-do.js` 822-825; `wp-resolver.js`
> 62-63): **not one writes a key.** Every one builds a transient `byPair` join
> key or compares two names. `regular_season_games` stores `home`/`away`
> display names; the key is computed at join time and discarded. The archive
> does not assert the Rapids played a college game.
>
> The real harm is **asymmetry**, and it is the opposite direction from the one
> claimed. The join resolves BOTH sides, so a substitution is harmless when
> symmetric. Measured: D1 holds `Colorado` → `coloradorapids`, the NCAAF vendor
> holds `Colorado Buffaloes` → `coloradobuffaloes`, the pair misses, the row
> keeps NULL odds. **A missing fact, not a false one** — exactly the milder of
> the two outcomes this paragraph contrasted.
>
> It does not make the fix less necessary. It relocates it: the failure is the
> zero-coverage join the parent CC-CMD is about, not a corrupted archive. And
> it renames Task 1's artifact — see below.

`San José St → sanjosest` is correctly NOT flagged — accent folding, not
substitution. The distinction is the check's whole job.

## Why this blocks the matcher

The parent CC-CMD's remaining work is a pair matcher. Six of eighty pairs have a
side whose key names a different team in a different sport. A matcher that
"succeeds" on `coloradorapids|weberst` would write MLS odds onto a college
football game — a worse outcome than the zero coverage it replaced, and the
exact failure the parent CC-CMD's own gate section warns about.

## Tasks

0. **Probe the blast radius, not just CFB.** `resolveTeamKey` is imported in
   `src/index.js:105` and used by the odds join, the archive writers and
   `wp-resolver.js`. Run `/identity/mismatches` across every sport in
   `ARCHIVE_SPORT_TO_ODDS_KEY` and record `key_substituted` per sport. **The
   artifact is a committed response per sport**, with the totals. Six in one CFB
   slate is a lower bound on one day of one sport; NFL (`Houston Texans` vs
   `Houston Dynamo`), NBA and NHL share city names with MLS sides too.

1. **Count the rows already written.** ~~`SELECT sport, home, away FROM
   regular_season_games` where a resolved key is not derived from its own
   name.~~ **RESPECIFIED 2026-09-13** once the premise above was corrected. No
   key is stored, so there is no stored-key count to take. What the backfill
   decision actually turns on is the mirror case:

   - **the exposure** — rows whose display name resolves to a key that is not
     derived from that name, by sport. Harmless on its own; it is the
     denominator.
   - **the rows that matter** — of those, the ones that **carry odds**. Odds on
     a substituted row means something matched under a key that is not the
     row's own name. That is the only way a false fact could have been written,
     and each such row is named, not counted, because a count cannot be acted
     on or checked.

   **The artifact is `GET /identity/substitution-census`'s committed response**:
   `by_sport` for the exposure, `rows_with_odds_under_a_substituted_key` for the
   rows needing a human look, and a `coverage` string carrying the denominator
   (Rule 91). Read-only, no Odds-API credit. If that list is empty, this is a
   forward-only fix and no backfill question arises — and the backfill would be
   a live D1 mutation, the user's call, not this CC-CMD's (see "Out of scope").

2. **Make the resolver sport-aware, or make the alias map refuse to guess.**
   Two candidate shapes, and the choice needs Task 0's numbers:
   - thread `sport` through `resolveTeamKey` and scope `CANONICAL_TEAM` by it;
   - or drop the bare city aliases so `Colorado` resolves to `colorado` and only
     an exact full-name alias (`Colorado Rapids`) maps to the club.
   The second is smaller and cannot mis-scope, but changes keys for MLS rows
   that currently resolve via the short form — which is why Task 0 comes first.
   **Do not add a fallback chain (Rule 76).**

3. **Read every caller before changing it (Rule 71, Rule 13).** `resolveTeamKey`
   is a shared identity function. List every call site and what each does with
   the key — a changed key silently re-partitions anything that groups by it.

4. **Mutation (Rule 90).** A city name that is both a college and a pro club
   must resolve differently per sport, and the check must go red if it does not.
   `Colorado` under CFB and `Colorado` under MLS is the enumerated pair.

5. **Done condition.** ~~`/identity/mismatches` reports `key_substituted: 0`
   for every sport probed in Task 0, with the committed responses as the
   artifact.~~ **RESTATED 2026-09-13**, after the fix shipped (`9366af9`) and
   before it was checked against this wording — which it can never meet.

   `key_substituted` / `substituted_rows` is computed with `substitutedKey`,
   and `substitutedKey` IS standalone `resolveTeamKey`. Task 3 enumerated every
   caller and found three — `ambient-do.js:822`, `wp-resolver.js:62`,
   `index.js:1219` — that bridge a vendor name to a FIELD name with **no payload
   in hand** and depend on exactly these short forms. So `resolveTeamKey` was
   left alone deliberately, and CFB still reports 14. **The original wording
   measured the alias table's shape, not the join's behaviour, and no correct
   fix could have zeroed it.** Writing it that way was a spec failure at the
   point it was written (Rule 89), not an execution shortfall now.

   What the fix does establish, and what this condition now says:

   > **No substituted display name can reach another sport's club through a
   > join, and every name that legitimately joined before still does.**

   **The artifact is `GET /identity/substitution-census`'s
   `cross_sport_reach` block**, which exercises the **deployed** resolver and
   the **real** `src/odds-join.js` — not an assertion about them — once per
   distinct `(sport, name)` pair the scan itself classified substituted:

   - `cross_sport_reach_failures` must be **0**;
   - each row shows both halves, so a reader sees what was asked:
     `escapes_into_a_payload_without_it` must be `false` (the defect: before
     `9366af9` it was `true` for all of them) and
     `own_club_payload_still_joins` must be `true` (nothing lost);
   - `cross_sport_reach_coverage` carries the denominator (Rule 91), and
     `cross_sport_reach_probed` / `_shown` / `_omitted` sit beside the list so
     the 50-row display cap cannot be read as the count. Failures are never
     capped.

   Both halves were shown to discriminate before the probe was trusted
   (Rule 90): reverting `resolveTeamKeyIn` to `return resolveTeamKey(name)`
   turns `escapes_into_a_payload_without_it` true for 7/7 CFB names with
   `own_club_payload_still_joins` unchanged, and disabling the
   `availableKeys.has(alias)` return turns `own_club_payload_still_joins` false
   with `escapes` unchanged. Durable coverage is S1/S2 in
   `scripts/mutate-sport-blind-resolution.mjs`.

   **The exposure count is not deleted, it is demoted.** `substituted_rows`
   stays in the census and in the watch's summary as a readout, because it is
   the denominator the reach probe runs over. It is no longer a condition.

   `identity-ambiguity-watch.yml` carried this wording too, as two conditions
   that could never flip to DONE. Both are replaced by the reach condition in
   `scripts/identity_ambiguity_conditions.py`; the fixture that proves the old
   wording was unmeetable is `every condition met, exposure unchanged`, whose
   CFB and NFL counts are deliberately 14 and 6.

6. **Outbox manifest** per Rule 67.

## Out of scope

- **Backfilling existing D1 rows.** A live mutation of archive rows is
  authorised case by case by the user and never wired to a cron by a session.
  Task 1 produces the count so that decision can be made; it does not make it.
- The pair matcher itself. That is the parent CC-CMD, and it resumes once
  `key_substituted` is 0.

## Not claimed

That six is the total. It is six in one sport on one day, found by a check that
did not exist this morning. Task 0 exists because the number is a lower bound.

## CLOSED 2026-12-30

Owner, 2026-12-30: "All please", answering a list that included closing this work order if its task list is met.

| task | evidence |
|---|---|
| 0 - blast radius per sport | `outbox/identity-key-substitution-probe-20260913.json` covered CFB, MLS, EPL and NFL. `by_sport` in `outbox/identity-substitution-census-20261230.json`, committed 2026-12-30, covers all 19 sports in `ARCHIVE_SPORT_TO_ODDS_KEY` |
| 1 - rows carrying odds under a substituted key | answered forward-only on 2026-09-13 (no substituted CFB or NFL row carried odds). The census of 2026-12-30 is the committed response; the odds-carrying rows it lists are mostly in-sport aliases, and college rows got their odds after the fix |
| 2 - resolver | `resolveTeamKeyIn`, shipped in `9366af9` |
| 3 - callers read | `outbox/cc-session-2026-09-13-team-key-sport-blind.md` |
| 4 - mutation | `check-sport-blind-resolution.mjs` passes 27 of 27, 5 mutations caught (run 2026-12-30) |
| 5 - done condition (restated) | `cross_sport_reach_failures` 0, probed 154 of 154 |
| 6 - outbox manifest | `outbox/cc-session-2026-09-13-team-key-sport-blind.md` |

Backfilling archive rows stays out of scope, as written above.
