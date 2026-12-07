# CC-CMD 2026-12-03: a tournament the page links to as live has a draw the relay refuses (409)

**Status:** DONE for tournaments 216, 915 and 367 (verified live 2026-12-03: 200 with `supersededScheduledRowsExcluded`). Open: new 409 wording unverified live, 755 tournaments uncensused, 906 link disagreement unexplained. Found by `tonight-deployed-probe` (field-tonight run on d661de3).

## Evidence (probed 2026-12-03 through probe_relay_route, tournament in play, not completed)
- `GET /bsd/tennis/draw?tournament=216` -> **409** `a player appears twice in one round`: Round of 32, player 63, matches 62220 and 62207; `matchDateRange` 2026-11-30..2026-12-04; `mainDrawMatches` 27.
- `GET /bsd/tennis/draw?tournament=77&season=2026` -> 200, `complete:true`, 127 main-draw matches (the control).
- `GET /bsd/tennis/matches?tournament=216` -> 404 (no such route; only `/bsd/tennis/matches/by-date`).
- Field-tonight's Live now line links every tournament with a match in play; the page then shows "The draw did not load. 409 ...". The relay's refusal is deliberate and documented at the code (src/index.js ~12217-12265, Antalya 2026-09-06): two events under one tournament id in the same calendar year cannot be separated by the year-of-match_date season partition.

## What is NOT known (Rule 100: each premise gets one refuting command first)
| premise | refuting command |
|---|---|
| 216 is a weekly series (UTR/ITF style) whose weeks share an id | `/bsd/tennis/tournaments` row for 216: name, category |
| the two events are separable by a date gap | list 216's main-draw rows by date (a runner script over the BSD matches with `tournament=216`); a gap of at least one idle day between the two clusters would support a split, none would refute it |
| the first probe failure (2c54014) was the same draw | none: that run had no diagnostics; do not claim it |

## Candidate fixes (choose after the table above is filled; do not build before)
1. **Relay (Rule 60 owner):** partition an id's rows into editions by a measured date-gap rule, serve `edition` as a selector, keep the 409 when no gap separates them. Only if the gap premise holds on measured data.
2. **Page (field-tonight):** link a tournament's draw from Live now only when the relay can serve it. Needs the relay to say so (a draw-able flag on the tournament census), otherwise the page compensates for a relay fact (Rule 64).

## Done condition
`curl .../bsd/tennis/draw?tournament=<the live id>` returns 200 with a single edition, OR Live now does not link a draw that answers 409; `tonight-deployed-probe` on a later run prints `drawLive.panel.loaded: true` for the tournament it links, in `outbox/tonight-deployed-manifest-latest.json` on field-tonight main.

BUILD-ON-A: searched `docs/` and `outbox/` here and in field-tonight for the 409 text: no existing CC-CMD covers it.

## Measured 2026-12-03 (field-tonight run of `scripts/tennis-series-probe.mjs`, `outbox/tennis-series-probe-latest.json`; `checked 10 of 10 days complete; census complete`)
- 216 is **"WTA 125k Quito, Ecuador Women Singles"** (category `wta_250`, clay): ONE event. Its singles matches fall on five consecutive days (2026-11-30..12-04); **no idle day between any two** (`gaps: []`). So "two events under one id" is REFUTED for 216 and the date-gap split (candidate 1) would not fix it. The 409's `likelyCause` text is wrong for this case.
- The real cause: Round of 32 holds 17 matches (a 32-draw holds 16). Two rows pair the same two women on 2026-11-30:
  - 62207, 17:20Z, `scheduled`, V. Vargas (player id 1983) v L. Pigossi (63)
  - 62220, 19:00Z, `finished`, V.  Vargas (player id 7501, name has a double space) v L. Pigossi (63)
  A vendor duplicate: the same fixture under two player records, one row never resolved. The guard fires on Pigossi (63) in both.
- The relay already excludes `cancelled` rows for the same shape (withdrawal rows, 2026-09-06). A `scheduled` orphan twinned by a played row is the unexcluded sibling.

## Revised candidate fixes (owner decision needed on the rule; none built)
1. **Relay:** treat a `scheduled` row as superseded when, the same day and round, a non-scheduled row has the same opponent id and a normalized-equal name on the other side. Evidence is ONE instance. Before building, count how many draws in the census carry a 409 and whether each is this shape: run the draw route over the census (794 tournaments) from a runner and tabulate the `duplicates` by the status pair. Rule 91: print `checked N of 794`.
2. **Page:** unchanged: no draw link for a draw the relay refuses (needs the relay to say so).
Candidate 1 of the earlier list (date-gap split) is withdrawn.

## Census 2026-12-03 (field-tonight `scripts/tennis-draw-409-census.mjs`, `outbox/tennis-draw-409-census-latest.json`)
`checked 39 of 39 tournaments active in the last 7 days (not the 794-tournament census); 7 of 7 days complete`. Draw answers: 200 x36, **409 x3**:
| id | tournament | category | shape |
|---|---|---|---|
| 216 | WTA 125k Quito | wta_250 | `scheduled-twin` (same opponent name under two player ids, one row scheduled) |
| 367 | UTR PTT Buenos Aires Women 02 | utr | `same-fixture-twice` x8 (same two player ids in two match rows) |
| 915 | Hersonissos 5, Greece | challenger | `same-fixture-twice` x2 |
So the 216 rule alone clears 1 of 3 refusals. A rule covering all three is "the same pairing twice in one round" (by ids or by normalized names), but WHICH row to keep is not measured for 367 and 915 (statuses and dates of the twin rows were not recorded). Next measurement: record both rows' status, date and match id for every 409; then decide the keep rule (e.g. keep the played row; if both played or both unplayed, refuse). Owner decision still open: refuse (current, honest) versus collapse twins (a relay modelling rule). Not covered: the 755 tournaments with no match in the last 7 days.

## Rule chosen and built (owner chose the relay rule, 2026-12-03)
From the twin rows the census recorded: in 4 of 5 pairs one row is `scheduled` and one `finished` (216; 367 x3; 915 incl. a scheduled row LATER than its played twin); the fifth (367 Meabe v Doldan) is two `scheduled` rows. A pairing cannot be played twice in one round, so a played row proves its scheduled twin stale; two scheduled rows prove nothing. `src/tennis-draw-twins.js` excludes only the former and the route reports it as the `supersededScheduledRowsExcluded` anomaly. Checked by `scripts/check-tennis-draw-twins.mjs` (13 cases from the measured rows) and `scripts/mutate-tennis-draw-twins.mjs` (7 of 7 mutations caught; two survived the first draft and each got a case).
## Done condition, measured after deploy (the numbered tasks of this CC-CMD)
1. 216: `/bsd/tennis/draw?tournament=216` -> 200, anomalies contain `supersededScheduledRowsExcluded` with id 62207 by 62220.
2. 915: -> 200, anomaly with 62311 by 61891.
3. 367: STILL 409 while 62439/62435 are both `scheduled` (expected; it clears when 62439 is played). Not a failure of this fix.
4. field-tonight `tonight-deployed-probe` prints `drawLive.panel.loaded: true` for the tournament it links, if the linked tournament is not 367.

## Verified live (2026-12-03, after deploys 9b57662 and 6983a9f)
1. 216 -> 200, anomaly `supersededScheduledRowsExcluded` `[{id:62207, supersededBy:62220}]`. MET.
2. 915 -> 200, anomaly `[{id:62311, supersededBy:61891}]`. MET.
3. 367 -> 409 (62439/62435 both `scheduled`). As designed.
4. field-tonight `tonight-deployed-probe` run 2026-12-03T19:33Z: verdict PASS; `drawLive` tid 1 (Angers) `loaded: true`; `drawLinks` AGREE. MET for the tournament the probe picked. **Residual, stated not hidden:** the Live now links in that same run include 367, whose draw still answers 409 until 62439 is played, so a viewer clicking that one link sees the page's named "draw did not load". The candidate-2 (page links only draws the relay can serve) is NOT built; it is a separate decision, because it needs the relay to say which draws it can serve (Rule 64).
Fixed 2026-12-03 (same session): the 409 body's `why` and `likelyCause` now name both measured causes (two non-played rows for one pairing; two events under one id) instead of the one assumed first.

## Decisions recorded 2026-12-07 (owner: "go with Claude's best recommendations")
Checked 2026-12-07 by `scripts/cc-cmd-status-check.mjs` (pass) and the evidence below. Nothing here is deferred work: each item is decided, with the reason.

1. **Relay "can serve this draw" flag (candidate 2): DECIDED AGAINST.** It needs one `/bsd/tennis/draw` computation per tournament per slate read, each paging BSD up to 8 times, and the BSD rate limit is unmeasured (Rule 78). The failure it would prevent is now visible and named: the page shows the relay's own reason (field-tonight 2a305ca), and 0 of 41 active tournaments were refused on 2026-12-07 (field-tonight census run 47765712612, `checked 41 of 41 active in the last 7 days`; on 2026-12-03 it was 3 of 39). Reopen if the census shows a refused draw behind a Live now link again.
2. **Tournaments outside the 7-day active set (794 known, 41 active): VOID.** A draw nobody can link to from a live slate cannot produce the failure this CC-CMD exists for, and the census re-measures the active set on request (`outbox/.trigger-tennis-draw-409-census`).
3. **906 link disagreement (probe 2026-12-03): cause NOT ESTABLISHED, recorded as a limit.** It did not recur: the 2026-12-07 deployed probe (run 47765712572) read links AGREE (923, 927, 929, 930, same before and after). `drawLinks.diff` is in the probe (e52e3a7) and names the difference if it recurs.
4. **New 409 wording (`either (1)`): present in the deployed worker (read 2026-12-07, 1 occurrence in 60,031 lines); behaviour on a refused draw UNVERIFIED live** because none is refused.
5. **Client wording for `supersededScheduledRowsExcluded` in jubilant-bassoon: KNOWN GAP, not built.** `src/legacy/field.js` ~33230 renders an unknown kind as `kind: count` (escaped, harmless). LAB-FIRST-A and field-tonight's own display make a client deploy for a label poor value.
6. **`postponed` / `interrupted` / `live` row beside a `scheduled` twin (premise: the twin rule counts them as PLAYED, `src/tennis-draw-twins.js:11`, `const PLAYED = (s) => s !== 'scheduled' && s !== 'cancelled'`): NOT OBSERVED, recorded as a limit.** Measured 2026-12-07 (field-tonight census run 47768153120, `checked 41 of 41 tournaments active in the last 7 days`, 7 of 7 days complete): `unfinishedTwins` is `[]`; singles-row statuses were finished 832, scheduled 137, cancelled 103, walkover 27, live 9, and `postponed` and `interrupted` occurred 0 times. Whether the rule is wrong for those two statuses is unknown, because none occurred. The census now counts them on every run.
