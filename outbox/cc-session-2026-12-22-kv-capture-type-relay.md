# Session 2026-12-22: a mid-game text is kept as what it is, not filed as a recap (kv_capture types by the state when the text was written)

Owner order, 2026-12-22, answering the table of open decisions: "Mid game text is not a recap but should be kept. These items should be enhancing journalism not making it needlessly complicated. Rule 42 to resolve all of these." The covering CC-CMD, found by content (BUILD-ON-A), is field-laboratory `docs/CC-CMD-2026-08-23-finality-dimension.md`, ask A1 follow-on and ruling R1, with the 2026-12-22 resolution paragraph added there; no new CC-CMD was filed. Decision 1 of that table is the one built here.

HEAD at start: relay `c61864e18` (equal to `origin/main`). Source touched: `src/index.js` (the queue consumer's KV put, and the `/archive/game` KV capture), `scripts/check-game-recap-classification.mjs`, `scripts/mutate-game-recap-classification.mjs` (new), `.github/workflows/deploy.yml` (one step). Nothing is pushed or deployed.

## Rule 42: what the system literally showed

The same defect, "a live snapshot becomes a recap because the game is final now", had been fixed one writer at a time: the queue consumer types its row by `job.isFinal` (the state when it generated), the KV sweep and the KV repair carry an "ask 2" comment, and the `/archive/game` KV capture still typed by whether the game is final at the moment it runs. A game ends after its last in-play text, so the capture filed that text as `game_recap_<sport>_<id>`. The change that follows from what the data shows is one: the consumer already holds the state at generation (`job.isFinal`) and writes the KV value; it now puts that state in the value, and the capture reads it. No second comparison, retry or refusal is added.

## Probe block (Rule 87 and Rule 100; all reads 2026-12-22, ARCHIVE_DB read-only SELECTs)

| premise | the one command | result |
|---|---|---|
| the mid-game recaps are copies, not new text | `kv_capture` rows of `brief_type = 'game_recap'` joined to a `game_live` row of the same `game_id` with equal `brief_text` | **confirmed for all of them in the two sports it matters for: NBA 5 of 5 (all 2026-12-21), NHL 4 of 4 (2026-10-29..2026-12-21) have an identical live twin.** WC (FIFA World Cup) 41 rows (2026-07-06..2026-08-01): 0 of 41 have a live twin |
| the KV sweep has the same defect | the same join over `source = 'kv_sweep'`, `brief_type = 'game_recap'` | **refuted for the data: 119 rows, 0 with an identical live twin** (WC 112, MLB 5, one with no sport, NHL 1). The sweep is not changed |
| the consumer is the only writer of `brief:game:{id}` | every `put(` whose key contains `brief:game:` | **confirmed: one site** (the queue consumer), plus a separate `:failed` key. So a flag added at that put reaches every real KV value |
| the capture can read the flag | the capture parses the KV value as JSON already (`brief`, `contextHash`, ...) | confirmed: an added key is additive, and a raw-string value or an entry written before the field falls back to the old rule |
| a mid-game copy blocks the real recap | `src/yesterday-recap.js` tests `SELECT 1 FROM briefs WHERE id = ?` on `game_recap_<sport>_<id>`; the queue consumer's upsert overwrites `brief_text` on that id | read from source, not exercised: a recap-typed copy satisfies the test and the catch-up skips the game. After this change a mid-game text is no longer filed under the recap id, so the test is not satisfied by one |

Coverage (Rule 91): D1 reads cover all `kv_capture` and `kv_sweep` recap rows in the table (every date); the fix is read against the consumer's single KV put and the capture's single read, and the type decision is run (not read) by the check below on eight payload-flag by game-state cases. The 41 WC capture rows have no live twin; what the new rule does to a WC capture was not read from data, because the KV value of those days is gone (one-hour TTL).

## Built

- `src/index.js`: the consumer's KV value gains `isFinal` (`job.isFinal === undefined ? null : !!job.isFinal`, the same value that types the consumer's own row). The capture keeps `kvIsFinal` from the parsed value when it is a boolean and types by `kvIsFinal ?? _isFinal`, so the game's state now decides only for a value with no flag. A mid-game text is typed `game_live`; under the `game_live` id the cron already wrote, the capture's `ON CONFLICT(id) DO NOTHING` insert changes nothing, so the text stays in one row and no second row is made.
- `scripts/check-game-recap-classification.mjs`: new clauses 5 (the KV value carries the job's `isFinal`; the capture reads it), and a run of the source's own `classifyGameBriefType` call with `kvIsFinal ?? _isFinal` over eight cases (flag false and game final now: `game_live`; flag true: `game_recap`; no flag: the game's state now; no flag and unknown: the helper's stated default). `--source F` aims the check at another file.
- `scripts/mutate-game-recap-classification.mjs`: nine mutations in a copy (drop the field, constant true, inverted, the capture ignores the flag, the game state outranks the flag, constant type, never reads the flag, reads it inverted, accepts a truthy non-boolean); it asserts each anchor occurs once and changed the text, and runs the unmutated copy first.
- `.github/workflows/deploy.yml`: one step after "game_recap gated on finality".
- `CONTRACTS.md` (relay) and the client's copy: the `GET /journalism/game/{eventId}` entry names the stored value's keys and `isFinal`. The route answers the stored value as written, so the field is served; the client reads `brief` only at its four call sites (read at the client's `origin/main`). The client's copy was behind the relay's (the relay-only `GET /nfl/live/plays` section was not in it), so the straight copy brings that section too, and the copy's header says so.

Not built, on purpose (Rule 42, "not needlessly complicated"): an edit to the yesterday catch-up's existence test (`source <> 'kv_capture'`). It was in the first plan and is not needed once a mid-game copy is no longer filed under the recap id; one root change, not two.

## Verified

1. **Red first (Rule 90).** The extended check run against the parent source (`git show HEAD:src/index.js`) fails on both new clauses (the payload carries no flag; the capture does not read one) and passes the five old clauses. Against the fix: all clauses pass, `kv_capture types 8 of 8 (payload flag x game state now) cases as intended`.
2. **9 of 9 mutations caught**, positive control passed, every anchor unique and applied (`node scripts/mutate-game-recap-classification.mjs`).
3. `node --check src/index.js`; `deploy.yml` parses as YAML.
4. Targeted gates, run directly on the changed tree: empty-catch gate (baseline 112, bare holds at 112, control passes), the provider-ban guard of CLAUDE.md (0 hits), `check-yesterday-recap`, `check-sweep-row-type`, Rule 99 ratchet (OK), doc citations (bare budget 9, PASS).
5. `CONTRACTS.md` gates (`check-cbbd-proxy`, `check-claim-arithmetic-a9`, `check-drama-missing-sport-filter`, `match-events-check`, the provider-ban guard, doc citations) pass on the edited tree.
6. Gate sweep: the section "Gate sweep" below.

## Merge with origin

`origin/main` moved while this was built (three commits, among them `63e74561f`, "one league table and one yesterday sweep, for the live hours and the dead hours", which edits `src/index.js` and `src/archive-finalize.js`). Local `main` merged it (no conflict, merge commit `e4f5b5e51`), and on the merged tree: `node --check src/index.js`; `check-game-recap-classification` PASS; `mutate-game-recap-classification` 9 of 9 caught; `check-yesterday-recap`, the empty-catch gate (112), the provider-ban guard (0 hits), doc citations (budget 9), `check-commit-skip-prose` and the Rule 99 ratchet pass. The gate sweep below ran on the tree before this merge, so the merge's own `src/` change was covered by the targeted gates only, not by the sweep.

## Gate sweep

Every distinct plain `node scripts/...` or `bash scripts/...` line of `deploy.yml` and `guards.yml`, run in two isolated copies (the changed tree and `HEAD`), four at a time per copy: **375 lines in the changed tree (the new mutation harness is the one extra), 374 at `HEAD`; 347 exit 0 in each.** Same exit code in both for 369 lines; 5 lines differ (`check-provenance-stamp-stability`, `mutate-route-provenance-truncation`, `mutate-staged-verdicts-fifa-rankings`, `mutate-team-key-substitution`, `staged-verdicts-check`), and each of the 5 passes when run alone in both copies: the difference was parallel mutators rewriting files in one copy, not the change. 28 lines failed in the changed tree (25 of them identically at `HEAD`, 3 among the 5 above). Re-run one at a time in a clean copy of the changed tree:

- **17 pass alone**: the 3 of the 5 above that failed, `mutate-empty-catches`, `mutate-scope-claims`, `mutate-odds-matcher`, `mutate-provenance-stamp-stability`, the five `mutate-staged-verdicts-*` (late-deficit, nba-oncourt, nhl-live-shape, uefa-history, vendor-watch), `watch-odds-daily-vs-vendor --self-test`, `mutate-afl-journalism-context`, `mutate-ancestor-guard-census`, `mutate-cbb-commit-step`, `mutate-cbb-sinks` (all 5 of the differing lines pass alone, in both copies).
- **4 environmental, no relation to the change**: `absence-collapse-ratchet.sh` refuses a checkout not named `field-relay-nba` (it passes in the real tree: ratchet OK), `distribute-relay-secret.sh` needs an OIDC token, and the two `--live` checks need `RELAY_SHARED_SECRET`.
- **7 not shown to pass** (they timed out under load at both `HEAD` and the changed tree, and are other subsystems): `mutate-cbbd-proxy` (it also timed out at 900 s alone), `mutate-cfbd-board`, `mutate-odds-daily-vs-vendor --with-run`, `mutate-odds-join-probe`, `mutate-odds-site-caps`, `mutate-odds-site-drift --with-run`, `mutate-morning-report-cite`.

Coverage (Rule 91): 375 of the 375 lines were run; of the 28 failures, 17 were shown to pass alone, 4 are environmental, 7 are not shown (their baseline status under the same load is the same). Lines that are chained or carry shell syntax (`&&`, pipes, variables, workflow expressions) were not run by this sweep, which matched plain `node scripts/...` and `bash scripts/...` lines only.

## Not verified

- **Deployed behaviour.** Nothing is pushed. No capture of a game that ended after its last in-play text has been read with the new code.
- **The nine rows already stored** (NBA 401910162..166, NHL 401892979 and three earlier NHL rows) keep their recap type and mid-game text. Each has an identical `game_live` twin, so deleting the duplicate recap row loses no text, and the yesterday catch-up would then ask for a real recap for the NBA ones. That is a D1 write and needs the owner's yes; it is not done.
- **The 41 WC capture rows** were not examined row by row.

## Done condition (Rule 87), to be read after the push and one night

`SELECT COUNT(*) FROM briefs b WHERE b.source = 'kv_capture' AND b.brief_type = 'game_recap' AND b.created_at > <deploy time> AND EXISTS (SELECT 1 FROM briefs l WHERE l.game_id = b.game_id AND l.brief_type = 'game_live' AND l.brief_text = b.brief_text)` returns 0, and the NBA recaps of the next full slate each carry a `source` other than `kv_capture` or a text unlike the same game's `game_live` row.

## Carry-forwards

1. Push and deploy: need the owner's yes (the push deploys the Worker because `src/**` changed).
2. The repair of the nine existing rows: needs the owner's yes (a D1 write).
