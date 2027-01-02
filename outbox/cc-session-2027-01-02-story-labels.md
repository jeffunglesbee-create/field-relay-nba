# CC session 2027-01-02: the two story labels that read the drama peak are chosen without it (relay)

**Date:** 2027-01-02 (UTC). Written at 14:12 UTC.
**Repo:** field-relay-nba, branch `main`.
**HEAD progression:** `8aefdf863` → `e75f277ea` (a CI record commit on origin/main, fast-forwarded) → `99203d608` (the rule, its checks and breaks, two real rows as a fixture) → `dfbe65110` (the contract) → merge `d9d99fa97` (origin/main: eleven commits, all under `outbox/`, no code) → the commit carrying this note.
**State when written:** built, checked here and committed. Not pushed and not deployed when this note was written; what the deploy shows is recorded after it, below this note's last section or in a later entry.
**Work order:** field-laboratory `docs/CC-CMD-2026-12-26-gio-archive-journalism-landing.md`, item 8 and its entry under "Rulings and holds". The laboratory carries the rule first (LAB-FIRST-A: built and checked there before this, suite 807 of 807 and 11 of 11 breaks caught) and this route mirrors it. When this note was written the laboratory's change and field-tonight's copy were in their working trees, not committed. Nothing new was filed.

## What the owner asked for

Owner, 2027-01-01 (UTC): "B1-B5, picks approved." Pick B1 in my own words, as I had put it to the owner on 2026-12-30 (not the owner's words): two story labels, including "Late heist", are chosen partly from the drama score, though no number reaches the writer; pick: choose them without it.

The pick does not say what to choose them from. That choice is mine. I stated it to the owner before building (2027-01-02, about 13:18 UTC), under the owner's standing instruction "Go with Claudes best recommendations and state what they are before building". The owner answered after it was built and before anything was pushed (2027-01-02, shortly after 14:02 UTC): "'Late heist' and 'wire to wire' approved".

Owner, 2027-01-02: "All open decision pushes approved". My reading of that, not the owner's words: it covers the push of this change and its records, and the deploy that push starts.

## What was found

`classifyStoryShape` in `src/gio-journalism.js` chose `late_heist` for a market upset with a drama peak of 65 or more, and `wire_to_wire` for a win by 15 or more with a drama peak under 35. The label is served as `storyShape` and written to the recap writer as the line "Story shape: <label>". No drama number is in either, but the archive's post-game drama figure chose the label.

Measured on the deployed relay, read-only, 2027-01-02 12:49 to 12:54 UTC: the 470 finished regular games of 2026-12-18 to 2027-01-01, one read of `GET /v2/gio/journalism` each, every one answered 200.

| key served | games |
|---|---|
| `routine_hold` | 325 |
| `level_finish` | 47 |
| `quiet_crack` | 40 |
| `rematch_flip` | 37 |
| `late_heist` | 21 |
| `wire_to_wire` | 0 |
| `second_half_separation` | 0 |

- Market upsets (`analyses.delivery.upset`): 56. Their keys: `routine_hold` 26, `late_heist` 21, `rematch_flip` 6, `quiet_crack` 3.
- The rows' `went_to_ot`: 0 for 212, 1 for 24 (NHL 22, NBA 2), NULL for 234.
- The 21 late heists by league: NHL 7, NFL 4, NBA 3, EFL Championship 3, EFL League One 2, EFL League Two 1, CFB 1. By stored flag: 0 for 8, 1 for 2, NULL for 11.
- Against ESPN's period scores (US leagues only, 266 of 268 rows joined): of 34 upsets the winner was level or behind before the last period played in 12. Of the 15 late heists that could be checked, 10 were late in that sense and in 5 the underdog led going into the last period. Of 62 wins by 15 or more, the winner was ahead after every period in 45.
- The stored flag agrees with ESPN's period count in 204 of 204 NBA and NHL games. Not checked for MLB, MLS, EPL or WNBA.
- The archive row has no period-score column, and `drama_arc` is a list of drama numbers with no scores in it. `went_to_ot` is written by `computeWentToOT` in `src/index.js`, which has a rule for NBA, WNBA, NHL, MLB, EPL, MLS and the World Cup and answers NULL for every other league.

One premise was tested and dropped. A 130-95 game showed `routine_hold` although my saved copy of the day feed held no drama value for it, which by the old rule would have been `wire_to_wire`. The live feed showed a drama peak of 52 for that row: the saved feed was a copy taken before the value was written. The reading of the code stood.

## The rule as built (`99203d608`, one concern)

- `late_heist`: a market upset on a row whose `went_to_ot` is 1. A row that says 0, or does not say, takes the next key that fits.
- `wire_to_wire`: a win by 15 or more with the winner ahead after every period, read from `homeLinescores` and `awayLinescores`. No period scores, lists of different lengths, or a period score that is not a number each prove nothing.
- The function reads no drama value. The order of the rules and the other five keys are as they were.
- The route's archive read selects `went_to_ot` as well. It passes no period scores, because the row has none, so the route serves no `wire_to_wire`: the same as before (0 of 470).

What it costs, by the stored flags of the 470 rows (computed from the saved read before the deploy; what the deployed relay then served is under "Done condition"): `late_heist` goes from 21 games to 2, both NHL and both past regulation. Of the 19 that lose it, 8 rows say regulation and 11 do not say (NFL 4, CFB 1, EFL leagues 6). By ESPN's period scores 8 of the 19 were regulation comebacks; the row cannot prove them.

## Relay contract (Rule 65)

- **Endpoint:** `GET /v2/gio/journalism?sport=&date=&event=`. The response shape is unchanged: `storyShape {key, label}` with the same seven keys. What changed is which games get two of them.
- **CONTRACTS.md** (`dfbe65110`; the client's copy is byte-identical, jubilant-bassoon `8b28fccb`): one sentence added to the object's description.
- **Client consumer:** field-tonight `src/GioJournalism.fs` decodes `storyShape.key` and `storyShape.label`, and `src/DossierView.fs` prints the label as served. The page does not compute a label. No client code reads either rule.
- **Writer:** `formatEditorialPromptPacket` prints "Story shape: <label>" into the finished-game editorial block. The block's size limit and its other lines are untouched.
- **Integration status:** VERIFIED on the deployed relay, 2027-01-02 ("Done condition" below). It was STAGED until the deploy. **Known mismatches:** none.

## Errors during the build, with cause and fix

1. **A break survived on its first run** (`M35 period lists of different lengths are compared anyway`). Cause: my case gave the loser the shorter list only, and with the length test removed a missing loser score makes the running total not a number, which is never "ahead", so the answer did not change. Fix: the case runs both ways; with the winner's list shorter the break answers `wire_to_wire` and the row goes red.
2. **A case of mine asked the wrong rule.** A loser ahead after two periods who still loses by 15 or more has, by arithmetic, a second-half swing of 15 or more, and the second-half rule is asked first, so the row answered `second_half_separation`. Fix: the cases that test a missing period score keep each half's margin equal, and the row says so.
3. **The first version added period scores as they came.** Text scores would have been joined, not added. Fix: each period score is read with the module's own `finite()`, and one that is not a number makes the running total not a number. Three breaks cover it (M38 to M40).

## Checks

| check | result |
|---|---|
| `node scripts/check-gio-journalism.mjs` | 21 of 21 rows (J6 rewritten; J20 and J21 new) |
| the same rows against the source before this change | J6, J20 and J21 red, the other 18 green |
| `node scripts/check-gio-journalism.mjs --mutate` | 40 of 40 breaks caught (M26 to M40 new) |
| `node scripts/check-gio-editorial-live.mjs` | 9 of 9 rows (L9 new, on `node:sqlite`) |
| `node scripts/check-gio-editorial-live.mjs --mutate` | 23 of 23 breaks caught (2 new) |
| every check step of `deploy.yml` before its deploy step and of `guards.yml`, once per distinct command text | 254 of 255 passed, 13:39 to 14:10 UTC, in three scratch clones at `dfbe65110`. The one red is `guards.yml` step 75, "Every archived game is dated on the ET day of its own kickoff": it needs the relay's shared secret, which this container does not hold, and it is green in CI |
| the two fixture rows on the deployed relay, 13:45 UTC, before this change is deployed | both `late_heist`, both with `analyses.delivery.upset` true |

J21 runs the assembler over two real rows of 2026-12-18, saved whole as the deployed relay served them (`outbox/fixture-archive-rows-story-label-2026-12-18.json`): Islanders 3, Golden Knights 2 went past regulation (`went_to_ot` 1, drama peak 95) and is a late heist; Blackhawks 5, Senators 1 did not (`went_to_ot` 0, drama peak 70) and is a routine hold there. L9 proves the stored flag reaches both the served label and the writer's line through the route's own SQL.

Nothing ran against the live deploy except the reads named above.

## STAGED (Rule 74): lifted 2027-01-02, 14:57 UTC

The deploy run ended green and both verifies below were run; their results are under "Done condition". The section is kept as it was written before the deploy.

- **What is staged:** the rule in production.
- **Blocked by:** the push and the deploy of `99203d608`.
- **Unblocked when:** that deploy run ends green.
- **Verify (two rows, exact):**

```
curl -s 'https://field-relay-nba.jeffunglesbee.workers.dev/v2/gio/journalism?sport=nhl&date=2026-12-18&event=NHL_2026-12-18_e401892960' | node -e 'const d=JSON.parse(require("fs").readFileSync(0,"utf8")); console.assert(d.storyShape.key==="late_heist", d.storyShape.key); console.log(d.storyShape.key)'
curl -s 'https://field-relay-nba.jeffunglesbee.workers.dev/v2/gio/journalism?sport=nhl&date=2026-12-18&event=NHL_2026-12-18_e401891810' | node -e 'const d=JSON.parse(require("fs").readFileSync(0,"utf8")); console.assert(d.storyShape.key!=="late_heist", d.storyShape.key); console.log(d.storyShape.key)'
```

  Both print `late_heist` today. After the deploy the first still must, and the second must not.
- **Verify (all 470):** the same read as the "before" table, one game at a time. Pass when `late_heist` is served only on rows whose `went_to_ot` is 1 (2 expected, the first id above and `NHL_2026-12-22_e401892983`), `wire_to_wire` is 0, and no game that was not a late heist before changed its key.

## Not covered

- Rows of leagues `computeWentToOT` has no rule for (NFL, CFB, the EFL leagues and others) carry no flag, so an upset there gets no `late_heist`. Giving those leagues a rule is outside this pick.
- A regulation comeback is not a `late_heist`: the row cannot prove it. Storing period scores on the game row would let the label cover it and would let `wire_to_wire` be given at all. That is a schema change and needs the owner's yes.
- Period scores can show "ahead after every period". They cannot show "never trailed".
- Whether a soccer upset was late (a late goal) was not measured.

## Observed, not acted on

- `second_half_separation` also needs period scores and is served for no game (0 of 470, before and after). Its arithmetic adds the period scores as they come; no caller passes any, and this change does not touch it.
- When a break survives, the `--mutate` harness of `scripts/check-gio-journalism.mjs` leaves its mutant copy under `src/`. Seen once (error 1 above); I looked at the file and removed it by hand.
- 26 market upsets carried `routine_hold` before this change (their drama peak was under 65, or not stored for 2 of them). This change does not touch them.

## Done condition (Rule 87, Rule 89): MET 2027-01-02

The 470-game re-read on the deployed relay, as under STAGED: `late_heist` only where `went_to_ot` is 1, `wire_to_wire` 0, no other key changed. The artifact is the before-and-after table of keys.

- **Deploy:** run 53309184680 on `ddf2f97b1`, 14:16:00 to 14:58:38 UTC, success: the deploy job 250 of 250 steps, its "Deploy to Cloudflare Workers" step ended 14:57:31 UTC, the post-deploy `verify` job 19 of 19.
- **Two rows (15:00 UTC):** `NHL_2026-12-18_e401892960` serves `late_heist`; `NHL_2026-12-18_e401891810` serves `routine_hold`. Both served `late_heist` at 13:45 UTC, before the deploy.
- **All 470 (15:01:22 to 15:04:47 UTC, one game at a time, the same ids in the same order as the "before" read):** 470 of 470 answered 200.

| key | before (12:49 to 12:54 UTC) | after |
|---|---|---|
| `routine_hold` | 325 | 336 |
| `level_finish` | 47 | 47 |
| `quiet_crack` | 40 | 44 |
| `rematch_flip` | 37 | 41 |
| `late_heist` | 21 | 2 |
| `wire_to_wire` | 0 | 0 |
| `second_half_separation` | 0 | 0 |

- **What changed:** 19 games, every one a `late_heist` before. They now serve `routine_hold` (11), `quiet_crack` (4) and `rematch_flip` (4). Their rows say regulation (8) or do not say (11). By league: NHL 5, NFL 4, NBA 3, EFL Championship 3, EFL League One 2, EFL League Two 1, CFB 1.
- **What did not:** 0 games that were not a `late_heist` before changed their key. The market-upset flag is the same on all 470 (56 upsets before and after), and so are the delivery and rematch statuses.
- **The two that keep it:** `NHL_2026-12-18_e401892960` and `NHL_2026-12-22_e401892983`, both market upsets whose row says `went_to_ot` 1. They are the only two market upsets past regulation among the 470.
- **Artifact:** `outbox/story-label-before-after-2027-01-02.json` (the totals, the checks, the 19 changed rows and the 2 kept rows, each with its id, league, day, overtime flag and both keys).
- **Not covered by this read:** one read of each game on one day; what a recap writer then writes with the changed label; the laboratory's and field-tonight's copies of the rule, which no served value depends on (the page prints the label the relay serves).
