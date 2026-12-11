# CC-CMD 2026-12-11: stop requesting BSD's `/momentum/` (it answers 404; the series is in `/stats/`)

**Status:** OPEN. Owner go-ahead 2026-12-11 ("Yes", to "run it the next time a match is live, and then remove the dead `/momentum/` request"): Task 0 is scheduled for 2026-12-11 21:00Z (`trig_014jivrsMfC93FpqhwMd1ntY`, up to three attempts 20 minutes apart; the first match read for that day is Mushuc Runa v Deportivo Cuenca, 20:30Z); Tasks 1 to 5 follow only if every live event reads 404. Task 0 was met at attempt 1 (2026-12-11 21:01Z: 3 of 31 live events, all league 108, 404; run 48874824564); Tasks 1 to 5 are in progress. Not built yet. It was held for the owner's go-ahead because: it changes production Worker code (`src/index.js`, deploys on push) and changes a cost pin written for the 2026-11-26 Carabao addendum of `docs/CC-CMD-2026-08-08-efl-carabao-cup-coverage.md` (three BSD requests per captured match per tick becomes two). No ruling in that document or in `docs/CC-CMD-2026-06-25-bsd-capture-fix.md` says the `/momentum/` request must stay; the pin is a measurement of what the code did.

**BUILD-ON-A search (2026-12-11, by content):** "momentum" across `scripts/`, `.github/workflows/` and `docs/` (the earlier momentum CC-CMDs, `CC-CMD-2026-06-25-C-bsd-momentum-context.md` and `-bsd-capture-fix.md`, assume the endpoint exists and read it through the relay or capture it; none measured it); the 2026-08-13 removal of the `/average-positions/` call (code comments in `_bsdCaptureStatsWithAvgPositions`) is the precedent and the template. No open CC-CMD covers this.

## Evidence (read, not argued)

`outbox/cc-session-2026-12-05-bsd-conference-league-id.md`, "Momentum probe": `/api/v2/events/<id>/momentum/` is **404 on 9 of 9 finished events** (conference, ucl, wc26, europa), body `{"error": true, "status": 404, "detail": "Not found"}`; `/stats/` and the stored `stats.json` carry a `momentum` series (92 points on 8 of 9). **Live is not measured** (nothing was live).

## Task 0: live window first (probe, no code)

Run `bsd-momentum-probe.yml` while a match is in play (the probe's own output says `LIVE NOT MEASURED` when nothing is live). If a live match answers `/momentum/` with a series, STOP: this document is wrong for the live window, and the capture's request is right in the window it was written for.

```
gh api -X POST repos/jeffunglesbee-create/field-relay-nba/actions/workflows/bsd-momentum-probe.yml/dispatches -f ref=main
# then: node -e "const j=require('./outbox/bsd-momentum-probe-latest.json'); console.assert(j.live.count>0 && j.live.probed.length>0, 'nothing live'); console.log(JSON.stringify(j.live))"
```

## Tasks (only when Task 0 reads 404 live too, and the owner has said go)

1. **Probe block first** (current HEAD, every line read, not remembered): `grep -n "'momentum'" src/index.js` (sites at `:3049`, `:3259`, `:3343` as of `280f1c0`), `grep -n "momentum" src/context-assembler.js` (`:693` reads the relay's `/bsd/events/:id/momentum`, which is `/stats/`-derived and stays; `:814` is the dead fallback), `sed -n 80,95p scripts/check-bsd-club-capture-leagues.mjs`.
2. **Remove the request** from the two endgame crons and the WC post-final capture: `['momentum', 'incidents']` becomes `['incidents']`; `['momentum', 'stats', 'incidents', 'average-positions']` loses `'momentum'`. (`'average-positions'` at `:3343` also 404s per the 2026-08-13 diagnosis and retries 7 times; probe it first and, if it still does, remove it in the same commit; if it does not, leave it and say so.) Remove the dead club fallback at `context-assembler.js:814-826` (Rule 76: a fallback to a file nothing writes).
3. **The pin, with its mutation harness** (Rule 90): `scripts/check-bsd-club-capture-leagues.mjs` becomes "exactly two requests per captured match per tick (incidents, stats)", its mock stops serving `/momentum/` and the expected key lists lose `momentum.json`; `scripts/mutate-bsd-club-capture-leagues.mjs` gets a mutation that puts the request back and must go red. Run both locally: the check green, every mutation caught.
4. **Deploy and read it** (inside this CC-CMD, not after): `deploy.yml` on the pushed commit concludes `success`; then, on the next match night with a club-league match in its 80-120 window, `GET /bsd/r2/list?prefix=bsd%2F<slug>%2F` lists `stats.json` and `incidents.json` for each match and `GET /bsd/r2/read?key=bsd/<slug>/<id>/stats.json` carries `momentum` of at least 1 point.
5. **Outbox manifest last:** commit hash, deploy run id, the probe output of tasks 0 and 4, and what was not measured.

## Done condition

`node scripts/check-bsd-club-capture-leagues.mjs` exits 0 with the two-request pin and `node scripts/mutate-bsd-club-capture-leagues.mjs` catches every mutation including the new one; `grep -c "'momentum'" src/index.js` reads 0 at the pushed commit; and the task 4 probe shows a captured match whose `stats.json` carries a non-empty `momentum` series. "Deploy succeeded" is not the done condition.

## Found 2026-12-11 20:40Z by the daily read: the relay's deploy gates are red at `10d3de6d`, read this before Task 2's push

`deploy.yml` runs three checks as blocking steps before `wrangler deploy`, and all three fail on `main` now, so a push that touches `src/**` stops before the deploy step. No such push has landed since the red began (the last deploy was 12-09). Two of the three come from this CC-CMD's own commits and the third is another session's. The evidence, the commands and the full list (five red checks in `guards.yml`, 47 of its steps skipped since 00:46Z) are in section 20 of `outbox/cc-session-2026-12-04-window-fingerprint.md`. No ruling or task above is touched.

1. `node scripts/check-doc-citations.mjs`: 11 bare citations against a budget of 9, from the paragraph `885ac8c6` added to `outbox/cc-session-2026-12-05-bsd-conference-league-id.md` (two citations with no quoted fragment beside them). Quote what they cite; do not raise `docs/citation-budget.txt`.
2. `bash scripts/absence-collapse-ratchet.sh`: `|| []` 200 over a baseline of 199, one site, the live-events parse in `scripts/bsd-momentum-probe.mjs`. Edit it after Task 0's last attempt and not before: the probe is Task 0's instrument.
3. `node scripts/staged-verifier-check.mjs`: one untagged claim in `docs/CC-CMD-2026-12-11-empty-series-scores-in-scored-soccer.md`, not this CC-CMD's.

Two more are red in `guards.yml` only, and are this CC-CMD's. `node scripts/cc-cmd-status-check.mjs` reads 332 without a Status against a budget of 331 because the status line above is written with the colon inside the bold, and the check reads only lines that open with the bold word `Status:` followed by the colon outside it. `python3 scripts/check-push-lands.py` fails on `.github/workflows/bsd-momentum-probe.yml`, step `Commit the artifact`, whose own landing check (`git cat-file -e`) is not one of the two shapes it accepts (`merge-base --is-ancestor`, or `rev-parse HEAD` against `rev-parse origin`).
