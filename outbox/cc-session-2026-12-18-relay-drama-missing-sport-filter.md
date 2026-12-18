# Session 2026-12-18: the sport filter on GET /archive/drama-missing, the relay's part of rulings 2b and 3b

Rule 67 entry for the sections "Rulings of 2026-12-17", "Built 2026-12-17 (2b and 3b)" and "Results of 2b (2026-12-18)" at the end of `docs/CC-CMD-2026-12-11-soccer-classifier-and-goal-tally-guard.md`. The laboratory's part is `outbox/cc-session-2026-12-18-lab-client-reader-span.md` in field-laboratory (the span measurement, the cap's fixtures, the live probe). The client's part is `outbox/cc-session-2026-12-18-client-drama-backfill-routing.md` in jubilant-bassoon (the cap, the routing).

One optional query parameter on one route, with its check, its mutation harness, a step in each workflow and a CONTRACTS.md section; then records. A request with no `sport` is answered as before. No binding, cron, Durable Object or route name changed. Nothing in D1 was written, reset or rescored by this work: every D1 read in it is read-only, and no count or reset was dispatched (ruling 1a).

## Manifest

| what | value |
|---|---|
| owner's words | "1a. 2b. 3b." (2026-12-17), the reply to the menu that answered "what are the options for the left open items?". The menu and the three letters are quoted in the CC-CMD section "Rulings of 2026-12-17" |
| relay commits | `99a34d9` (the rulings, docs, authored 2026-12-17T23:34Z); `88ef266` (code, 23:50Z: the route parameter, the check, its harness, one step in each workflow, the CONTRACTS.md section); `1c59cda` (records of item 1, the span, the client cap and the armed read, 2026-12-18T00:42Z); then this records commit. `99a34d9` is an ancestor of `88ef266`, and `88ef266` of `1c59cda` (`git merge-base --is-ancestor`, exit 0 each); between `99a34d9` and `88ef266` are only bot commits and another session's docs commits |
| HEAD progression | probe block read at `525fe6c`; `88ef266` was rebased over three bot commits that change only files under `outbox/` before the push (CC-CMD, "Proof of item 1"); head `1c59cda` at the push of about 00:45Z; local main then fast-forwarded through bot commits to `e3aab8a` and to `e596ab8` (another session's docs commit) before this records commit. No merge commit, no force-push |
| deploy | Deploy RELAY Worker run 50195268335, event `push`, head `1c59cda` (full sha `1c59cda35e72ba7c9b57739a1237a9a6ac39f9b9`), started 2026-12-18T00:45:48Z, `completed success` at 01:23:13Z |
| guards | Repo guards run 50195268374 on the same head, `success` |
| live proof | field-laboratory `37d4ccea`: `outbox/drama-missing-sport-filter-probe-20261218T030330Z.json` and `.log`, 26 of 26 cases |
| the client's side | jubilant-bassoon `b97ef091` (span cap, SW_VERSION `2026-12-17a`), `314413f4` (CONTRACTS.md, 00:48Z), `ca75405e` (routing, SW_VERSION `2026-12-17b`, 01:43Z), `7703a52f` (its records, 03:25Z) |
| the laboratory's side | field-laboratory `dfeb356c` (cap fixtures and mutants), `b4288add` (the client's list held to the relay's tables), `37d4ccea` (live probe), `bd4670e0` (its session-doc result) |
| scheduled read of 3b | task `trig_01VVM1KQW5Qvxnac7GWDhMju`, `enabled`, cron `37 10 * * *` UTC, `next_run_at` 2026-12-18T10:37:00Z (read from the scheduled-task API at about 03:40Z); my one-shot task `trig_01PruCbNQwSehomQjmhdQcsH` was deleted |

## 1. Premises tested before they were written down (Rule 100)

The full table is "Probed before building" in the CC-CMD. The ones the design rests on, with the result of the one command that could refute each:

| premise | result |
|---|---|
| D1's soccer labels are the relay's table values, so a list of exact labels names them | Holds. All 19 values of `SOCCER_LEAGUE_LABELS` are among the 32 distinct labels in `regular_season_games` |
| the client already holds the archive's label list | **Refuted.** Its table holds display labels that differ (`MLS Soccer` against `MLS`, `Premier League` against `EPL`). The client sends its own list of archive labels |
| the relay has a convention for a class token in `sport` | **Refuted.** The three routes that read `sport` take one exact label; none takes a class. The filter takes exact labels |
| nothing but the client sends a request the parameter could change | Holds. Five callers found; the runner, the live probe, the laboratory's stand-in and the client's savant probe send no `sport` |
| the "before" of the live artifact is the unfiltered body | Holds. Read at 2026-12-18T00:22:58Z from this session's sandbox, before the deploy: `?limit=40&sport=NoSuchLabel` and `?limit=40&sport=MLB` were byte-identical (`cmp`) to `?limit=40` |
| the 2026-12-04 addendum's "pass each row's league to `fetchSoccerHistoricalStates`" is safe | **Refuted** by the D2 ruling's own evidence (48 of 48 pairs identical under both slugs for `fifa.world`; EFL Cup's own slug refused 12 of 12). D-1 is routing by sport only |

## 2. What was done

1. Recorded the three rulings in the CC-CMD (`99a34d9`), not as a new CC-CMD (BUILD-ON-A).
2. Read the route, its consumers, CONTRACTS.md, D1's labels, the client's label sets and the test conventions before writing any code.
3. Built the filter (`88ef266`): `GET /archive/drama-missing?limit=N&sport=A,B` lists only NULL-final rows whose `sport` is one of the exact labels named, and the cap of 20 applies after the filter. The check `scripts/check-drama-missing-sport-filter.mjs` runs the real worker over a SQLite D1 with decoy rows: `52 of 52 passed` on the pushed tree, `18 of 52 passed` with 34 `FAIL` lines on the route text of `origin/main` before the change. The harness `scripts/mutate-drama-missing-sport-filter.mjs`: `mutations: 32 of 32 caught`. Both read locally at about 00:40Z on 2026-12-18 under Node 22.23.5.
4. Pushed code and records together; read the deploy and the guards by their own step rows (section 4).
5. The laboratory's live probe judged the deployed route against production rows and the client's own list (section 4).
6. Armed 3b (section 3), and read D1 twice, read-only (section 4).
7. This records commit: the CC-CMD's Status clause and its section "Results of 2b (2026-12-18)", the CONTRACTS.md "Last synced" line and the Consumers bullet of the new section (which still said the client sends `?limit=20` with no `sport`), this entry and the HANDOFF entry. The client's copy of CONTRACTS.md is synced in its own client commit (Rule 86).

## 3. Integration state (Rule 65)

- **Relay contract.** `GET /archive/drama-missing?limit=N&sport=A,B` answers `{ok:true,games:[...]}` as before. `sport` is a comma-separated list of exact `regular_season_games.sport` labels: case-sensitive, no trimming, at most 40 labels of at most 64 characters. `sport` given more than once, an empty parameter, an empty element, a padded label, too many labels or too long a label answer 400 `{ok:false,error}`; there is no fallback to all sports. A repeated label inside one list is accepted (`sport=MLB,MLB` answers 200; `sport=MLB&sport=MLB` answers 400). A failed D1 read stays the 503 of CONTRACTS.md. The route sets no `cache-control` header, so there is no TTL to document. The relay stays dumb (Rule 47): a selection, no computation.
- **Client consumer.** `runDramaBackfillDiscovery` in `src/legacy/field.js` sends `?limit=20&sport=<labels>` since `ca75405e`: the 20 labels of `DRAMA_BACKFILL_SPORTS` (MLB and the 19 soccer labels), comma-joined and URL-encoded, and it refuses a row of any other sport. The span cap (6 hours) is in `fetchSoccerHistoricalStates` since `b97ef091`.
- **Integration status.** VERIFIED for the route (26 of 26 cases on production) and for the client's request (section 4). Waiting, with its unblock criteria in section 5: a listed-sport NULL final going through the client's path on the deployed page.
- **Known mismatches.** The Consumers bullet of the new CONTRACTS.md section was stale from the moment the client's routing landed; this commit corrects it and the client's copy follows. Adjacent and not changed (Rule 69): `?limit=-3` removes the cap of 20 in SQL (`Math.min(20, -3)` is -3); no caller sends a negative `limit`.
- **3b, the scheduled read.** Read-only: it reads the newest `drama-backfill.yml` run logs for an `all deferred` line and D1 for the NULL-final count and for client-shaped arcs (`drama_arc LIKE '{%'`). It reports to the owner only when Task 4's trigger holds (an `all deferred` line and more than 20 NULL finals) or a client-shaped arc exists. Retiring it needs the owner's word.

## 4. Observed

- **Deploy (Rule 73: 2026-12-18, `gh api` on the run's job steps, run complete).** Run 50195268335, job `deploy`: step 29, "GET /archive/drama-missing lists only the sports it is asked for", `success` (00:47:46Z to 00:47:52Z); step 170, "Deploy to Cloudflare Workers", `completed success` (01:21:08Z to 01:21:28Z). `git merge-base --is-ancestor 88ef266 1c59cda` exits 0.
- **Guards.** Run 50195268374, the step of the same name, step 35, `success` (00:50:58Z to 00:51:06Z).
- **The route on production, judged on rows (2026-12-18T03:03:30Z to 03:03:36Z, run from this session's sandbox against production, `--client-src` at `ca75405e`).** `row level: JUDGED on 5 unfiltered row(s) of 2 sport(s), below the cap of 20; 15 labelled case(s) compared as sets, 15 of them discriminate`; `cap: not in play: the list is below the cap`; `checked 26 of 26 cases: 26 PASS, 0 FAIL, 0 NOT JUDGED`. The five rows were NHL and NBA, so no soccer label returned a row in that reading, and the cap property (the filter applies before the cap of 20) is held by the check's 25 filler rows, not by production rows.
- **The client's request on the deployed page (2026-12-18, `layer-suites-probe.yml` run 50213702155 in jubilant-bassoon, 03:00:03Z to 03:06:58Z).** 9 of 9 loads, `espn-summary` named 0 times. The reading discriminates: at 03:00:01Z the unfiltered list held the five NHL and NBA NULL finals and the client's 20-label request returned none of them.
- **The comparison on the served page (field-laboratory run 50200154942, dispatched 2026-12-18T01:19:37Z).** `served page: 2104518 bytes, 1 of 1 pages read; SW_VERSION 2026-12-17a`; `checked 8 of 8 guard tokens; 8 found exactly once`; `checked 2432 of 2432 scored soccer finals; read 2432, read failed 0`; the verdict `PASS: checked 2432 of 2432; the client would write a differing final for 0 of 2432 read games (refused 2); 2 of 2432 span more than 6 h (allowed 6), N stands`.
- **D1 (`field-archive`, table `regular_season_games`, read-only, through the Cloudflare D1 tool, about 03:34Z on 2026-12-18).** 7,796 rows; `drama_arc` first character: `[` 4,138 (4,118 at 2026-12-17 after 23:12Z), the text `null` 3,170 (3,170), SQL NULL 488 (508), `{` 0 (0). NULL finals 5, 0 older than 7 days, all 2026-12-17: NBA 401910130 and 401910131, NHL 401892946, 401892950 and 401892951. The 20 listed at 23:12Z (UEFA Europa Conference League 18, EFL Cup 1, EFL League Two 1) are gone from the list and the counts moved by exactly 20; that fits the runner having written them, and row identity was not read. The client-shaped count is 0: no stored arc has the client's shape.
- **The unblock command, run at 03:19Z and 03:36Z** (section 5, first item), printed `rows the client is given: 0` both times.

## 5. Open, each with its unblock (Rule 74)

- **A listed-sport NULL final through the client's path.** Waiting: the first NULL final of a listed sport; none exists (0 rows at 03:00:01Z, 03:19Z and 03:36Z). Unblocked when this prints 1 or more, run from the jubilant-bassoon repository root:

```
L=$(node -e 'const s=require("fs").readFileSync("src/legacy/field.js","utf8");const m=s.match(/DRAMA_BACKFILL_SPORTS\s*=\s*\[([\s\S]*?)\]/);process.stdout.write(encodeURIComponent([...m[1].matchAll(/\x27([^\x27]+)\x27/g)].map(x=>x[1]).join(",")))')
curl -s "https://field-relay-nba.jeffunglesbee.workers.dev/archive/drama-missing?limit=20&sport=$L" | node -e 'const d=JSON.parse(require("fs").readFileSync(0,"utf8"));console.log("rows the client is given:",(d.games||[]).length)'
```

  Then dispatch `layer-suites-probe.yml` in jubilant-bassoon (`gh api -X POST repos/jeffunglesbee-create/jubilant-bassoon/actions/workflows/layer-suites-probe.yml/dispatches -f ref=main`) and read its artifact for an `espn-summary` response with status 400 or more: none expected.
- **D4, the stored rows.** The owner and counsel (Rule 45, '326). Ruling 1a is the interim choice: nothing written, reset or rescored.
- **Task 4, paging `/archive/drama-missing`.** Held (ruling 3b). Trigger: an `all deferred` line in a `drama-backfill.yml` run log and more than 20 NULL finals. The scheduled task above reads it daily; its first read is 2026-12-18T10:37Z.
- **The `limit` expression.** Adjacent, found here, not changed (Rule 69). It is its own commit, its own check and a Worker deploy; no caller sends a negative `limit`.
- **Reads after this records push.** The Repo guards run for this commit and the identity check for the client's CONTRACTS.md sync are read after the push; the Drive delivery of this file is read from `drive-upload-outbox.yml`. Verify: `gh api -X GET 'repos/jeffunglesbee-create/field-relay-nba/actions/workflows/guards.yml/runs?per_page=3' --jq '.workflow_runs[] | [.id,.head_sha[0:8],.status,.conclusion] | @tsv'`.
