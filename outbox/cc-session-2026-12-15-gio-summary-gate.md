# Session 2026-12-15: GET /v2/gio reads ESPN's summary for soccer (built, NOT pushed)

HEAD progression: `a90f941` (start) -> `9ed5427` -> `455a5a7` -> `70ab5e5` -> `e09a87a` -> docs commit. All local; `git status -sb` says `main...origin/main [ahead N]`. A push to `main` deploys (`deploy.yml` filters on `src/**`); the owner was told a deploy would be asked for separately.

## What the owner asked, and what it found
Order: "Yes, build the relay change, but first, are there any similar elements to espn-summary and handleV2games that need to be brought in alongside them?" Answer, with the evidence in `docs/CC-CMD-2026-12-14-v2-gio-route.md` section 7: yes, four, plus three recorded and left alone. Probes behind it are field-laboratory runs 49595705844, 49598130791 and 49598964894 (`outbox/espn-summary-gio-fields-*` there; coverage printed by each run: 15 of 19 soccer-pathed entries, 1 NHL event, 4 football events, each read bare, with the relay's headers and through `/espn-summary`; controls OK).

## Commits (single-concern, each independently revertable)
| commit | change | rows | mutants |
|---|---|---|---|
| `9ed5427` | `espnSummaryPath(cfg)`: `<espnSport \|\| 'soccer'>/<espnLeague>`, not for `espnSource`; route reads the host from `ESPN_API_BASE` (`espnBase`) | G1-G6 | M13-M17 |
| `455a5a7` | `injuriesCount` null when the summary has no `injuries` list | G7-G9 | M18-M19 |
| `70ab5e5` | `venue.indoor` null when the summary venue has no `grass` key | G10-G12 | M20-M21 |
| `e09a87a` | the draw share follows `drawOdds.moneyLine`; the 11-key sport list, the `sport` parameter and the `drawMoneyLine` fallback removed | G13-G15 | M22-M24 |
Docs commit: `CONTRACTS.md` GIO section (summary coverage, "not stated is not zero", surface flag), the CC-CMD section 7, this doc.

## Verified here
- `node scripts/check-gio-v1.mjs`: PASS; `--mutate`: 24 of 24 CAUGHT, every declared red set exact (M17 first crashed the handler instead of failing a row, so its mutation was rewritten, not its declaration; M24 first referenced a parameter that no longer exists, so it reintroduces the parameter in the same mutant).
- G1 runs the gate over the 31 REAL `V2_LEAGUES` entries read out of `src/index.js` (26 with a path; nhl, pga, aflw, atp, wta without; 19 soccer-pathed; 7 with `espnSport`). G2 pins `const _espnSportPath = cfg.espnSport || 'soccer';` in `handleV2Games`; G3 pins `espnBase: ESPN_API_BASE`.
- G13's expected shares (0.569, 0.211, 0.22 for -150/+350/+330) were computed by hand before the run.
- `node --check` on `src/gio-v1.js` and `src/index.js`; `check-no-bdl` 0 hits.
- The done-condition command (CC-CMD section 7) run against the PRE-change sweep evidence prints `soccer cells 18 bad 18` and exits 1, so it can fail.

## NOT verified
- The deployed Worker. The sandbox cannot read `*.workers.dev`; the check is the done-condition command after a deploy and a sweep re-run.
- That the Worker's own bare, cached fetch of a soccer summary succeeds. The runner's bare fetch did (15 of 15) and the Worker was measured only through `/espn-summary` with the relay's headers; the sweep measured the Worker's bare fetch for nba, nfl, cfb and cbb only. ESPN's host has blocked Worker egress twice in 2026 (`index.js` comments near line 1000), so this is a real risk and it degrades to `summary: "unavailable"` (G6), not to an error.
- 11 of the 19 soccer-pathed entries' paths beyond the 15 probed: uclqual, europaqual, conferencequal and wc26 had no game; their summaries are unmeasured.
- `afl`: its gate was already open (`espnSport`), and no afl game fell in the sweep window.

## Open owner decisions (not mine to make)
1. **`venue.indoor` for football.** ESPN's summary venue has no roof key; `indoor` is `grass === false`, a SURFACE flag, so Cramton Bowl, Mercedes-Benz Stadium and SoFi read `true` on the deployed route today. Options: keep (documented in CONTRACTS as a surface flag), serve it only for basketball and hockey, or serve null everywhere. The client shows " · Indoor" only for `true`. Unchanged here.
2. **Widen `espnSummaryAllowed`?** It refuses `eng.league_cup` and the three qualifying competitions (underscore) and `australian-football/afl` (hyphen in the sport segment); the 2026-12-11 CC-CMD left it as a deploy-sized option and `check-espn-summary-allow-list.mjs` pins the shape. Nothing in this change needs it.
3. **Push and deploy** the four commits. Rule 70: relay first; the client's `CONTRACTS.md` copy (byte-identical, Rule 86) follows the deploy.

## Update 2026-12-15, after the deploy (VERIFIED)
- Pushed `86d2c80`; deploy run 49601539616 success; guards run 49601539591 success. Done-condition command on sweep run 49610828162's evidence (`outbox/gio-breadth-sweep-20261215T180702Z.json`, field-laboratory): `soccer cells 18 bad 0`, exit 0.
- Client `CONTRACTS.md` synced byte-identical, jubilant-bassoon `a866ee8`; the STAGED diff command below printed no difference. The push-triggered identity check failed first (the relay copy moved before the client's) and passed on re-dispatch, run 49603710986.
- Open owner decisions 1 and 2 above are unchanged and still open; decision 3 (push and deploy) is closed.

## STAGED (Rule 74)
- Client `CONTRACTS.md` sync. Blocked by: relay deploy. Unblocked when: `deploy.yml` succeeds for the pushed commits. Verify: `diff <(sed -n '/^## Game Intelligence Object/,/^## /p' field-relay-nba/CONTRACTS.md) <(sed -n '/^## Game Intelligence Object/,/^## /p' jubilant-bassoon/CONTRACTS.md)` prints nothing.
- NHL through `/v2/gio`: the slate game has no `espnEventId`. Wave 2 (identity), owner decision against the 2026-07-15 "no resolver" recommendation.
