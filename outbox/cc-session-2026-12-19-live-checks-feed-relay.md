# Session 2026-12-19 (relay): GET /quality/live-checks, the read route over live_check_records

Scope: task 3 of `field-laboratory` `docs/CC-CMD-2026-12-19-sport-vocabulary-ledger.md` (the covering CC-CMD, found by content, BUILD-ON-A: no new CC-CMD filed), the relay half.
The owner's words: "Yes" to "build the production feed locally now, with the push held". Nothing in this session is pushed or deployed. The lab half is recorded in
`outbox/cc-session-2026-12-19-live-checks-feed-lab.md` in `field-laboratory`.

## HEAD progression

| repo | before | after (local) |
|---|---|---|
| field-relay-nba | `382cf2580`, then `3d400b597` (origin/main after another session pushed `f84f0b6a7`, the `GET /quality/prompt-records` route, while this work was held) | `96605e421` as pushed (`74a6da64d` before the final rebase onto `origin/main`; the route, helper, checks, provenance, CONTRACTS, workflow steps; first built as `a31ed0d4a` and rebased with conflicts in five files, resolved by keeping both sides), then this record, pushed as `406312a9a` |
| jubilant-bassoon | `7a8bcd4d`, then `a7c23c3e` (the client's copy took the prompt-records section in `7dd3bd08`) | the CONTRACTS.md copy, re-made byte-identical to the rebased relay file |
| field-laboratory | `68c6399c` (held, sentinel promotion) on `origin/main` `8f84badd` | `8ebd99c0` (the daily record, its harness, its workflow), `cec318d7` (the CC-CMD status) |

## What was built

- `src/live-refusal.js`: `readLiveCheckRecords(env, { date, sport, outcome, limit, offset })`. Read-only. 400 on a bad date or outcome. Rows and counts read under ONE where clause,
  so the denominator prints with the answer (Rule 91). `by_sport` has one entry per label as stored: a null label is its own entry and is inside every total (unclassified is all
  of them, not none), each with `rows`, `briefs`, the three outcomes and a `first_verdict` cross-tab. The module still has exactly one INSERT and no UPDATE or DELETE (asserted).
- `src/index.js`: the route `GET /quality/live-checks`, placed after the figure-window route; 503 `ARCHIVE_DB not bound`; a failed read is a 503 `query_failed` with its cause, never an
  empty success (Rule 99). The only other change is the import line.
- `src/route-provenance.js`: regenerated, 195 to 196 routes (194 before the other session's `/quality/prompt-records`), the new entry `{ k: "store", s: "d1:ARCHIVE_DB" }`.
- `CONTRACTS.md`: a final section and a sync line; the client copy was made byte-identical (`cmp` empty).
- `scripts/check-live-checks-feed.mjs` (74 assertions) and `scripts/mutate-live-checks-feed.mjs` (55 of 55 caught, an unmutated control and a comment-only control that pass), run by one new step each
  in `deploy.yml` and `guards.yml`.
- Direct-dependency changes only (Rule 69): `scripts/check-live-refusal-a1.mjs` accepts the second imported name in the import regex; `scripts/mutate-live-refusal-a1.mjs` anchors that one mutant on the new import line.

## Premises tested (Rule 100), one command each

| premise | command | result |
|---|---|---|
| `origin/main` had only a data commit ahead of my base, so the push is a fast-forward after a trivial rebase | `git fetch` and `git log HEAD..origin/main` at the moment the push was approved | REFUTED: 10 commits, among them `f84f0b6a7` (another session's `GET /quality/prompt-records` route, with its own CONTRACTS section, provenance entry, check, harness and two workflow steps). The rebase conflicted in `deploy.yml`, `guards.yml`, `CONTRACTS.md`, `src/index.js`, `src/route-provenance.js`; each was resolved to keep both sides (CONTRACTS.md rebuilt from origin's file plus my section; provenance regenerated, not hand-merged), `src/index.js`'s diff against origin is exactly my import and my route, and every gate and harness below was re-run on the rebased tree, not carried over |
| the new route cannot disturb an existing harness's anchors | the first run of the figure-window harness against the edited tree | REFUTED: exit 2, `ANCHOR for "a failed read is not caught" occurs 2 times`. My route's catch comment copied the figure-window route's. Reworded mine (the other harness untouched); my own harness anchor follows it. 69 of 69 afterwards |
| rewording fixed every collision, not only the one that was reported | `anchor-diff.mjs` (scratch): every string literal of 14 or more characters in all 166 harness scripts, counted per `src/*.js` file at HEAD and in the working tree | 2,691 (literal, file) pairs occur at HEAD. 6 counts changed before the rewording (one was the Rule 99 anchor above, one a file-name mention in the header comment of `live-refusal.js` that I had dropped and restored). 4 changed after, all read: three are strings of my own harness (two fragments of anchors the harness asserts unique, and the import line I changed on purpose); one is a 14-character label, `EFL League Two`, that now occurs once more in `src/index.js` (my route's comment), inside a harness that passed 75 of 75 on the edited tree. The census reads string literals only; an anchor built by concatenation would not appear in it, which is why the sweep below was also run |
| the whole family still passes on the edited tree | every `scripts/mutate-*.mjs` that mentions `index.js` (49), run one at a time | see the sweep table |
| a harness that "timed out" is not read as a failure or a pass | `mutate-cbbd-proxy.mjs`: 433 mutations, 432 caught, 1 `HARNESS ERR` at the 900 s cap I imposed | the one mutant (`context: the include list is a prefix match`) applied by hand to a copy: `531 of 532 passed` with a FAIL line, caught; then the whole harness was rerun with a 55 minute cap (below) |
| the three in-place harnesses can run on an uncommitted edit | `mutate-fill-spend`, `mutate-odds-attribution`, `mutate-team-key-substitution`, `mutate-fifa-rank-names` | REFUTED: each refuses ("src/index.js has unstaged changes"); they ran after the commit and are green |

## The sweep, with its denominator (Rule 91)

Run twice. The first sweep was on the tree before the rebase (49 harnesses read `src/index.js`; it found the collision above and two in-place harnesses that refuse an uncommitted tree).
The sweep that counts is the second one, on the REBASED committed tree `74a6da64d` (the hash before the final rebase; pushed as `96605e421`), one harness at a time, with the 12 gate scripts first:

- **50 harnesses read `src/index.js`** (49 plus the other session's `mutate-prompt-record.mjs`). **48 of 50 exit 0.**
  `mutate-cbbd-proxy.mjs` 433 of 433 caught in 973 s (a 900 s cap had cut it to 432 and one `HARNESS ERR` in the first sweep: a timeout, not a catch); `mutate-prompt-record.mjs` 99 of 99;
  `mutate-live-checks-feed.mjs` 55 of 55; `mutate-figure-window-record.mjs` 69 of 69; `mutate-live-refusal-a1.mjs` 75 of 75; `mutate-afl-journalism-context.mjs` 103 of 103;
  `mutate-backfill-soccer-labels.mjs` 75 of 75; the four in-place harnesses ran on the committed tree and are green.
- **2 of 50 are not exit 0:** `mutate-team-identity-columns.mjs` (red at HEAD before this session, below) and `mutate-deploy-odds-wrappers.mjs`, whose first full run in this sweep was my own misuse
  (`--only=` with text that matches no case is refused, exit 1 in 1 s). It was then run with `--only='the wrapper returns true'`: the control (every `deploy.yml` step out of the HEAD archive, including
  both new steps and the other session's) and the three cases that name that label. It does NOT cover the other 40-odd cases, about 4 minutes each: they edit odds-guard sites, and no anchor in
  them changed (the census above, re-run on the rebased tree against `origin/main`: 168 harness scripts, 2,829 (literal, file) pairs, the same four explained changes). Result: `GREEN CONTROL: HEAD, unmutated`, then `3 of 3 cases as expected (control green first): 3 mutants must turn a step red`, exit 0; its own coverage line reads `33 of 171 runnable pre-deploy steps (the odds ones) ... 3 of 3 wrappers mutated, 4 bodies each, plus 27 site cases`, of which only the 3 above ran.
- Not run at all: 0 of the 50 harnesses.

Pre-existing, found by this sweep and NOT touched (Rule 69): `scripts/mutate-team-identity-columns.mjs` exits 2 at HEAD as well (`ANCHOR for "ARCHIVE-CATCHUP drops team identity fields" occurs 0 times`;
the anchor's `note: gm.note || null` neighbour line was added by `cad8b1c37` on 2026-12-01, so the anchor has been stale since then). No workflow runs that harness, so no gate was red. Left as a carry-forward in
this record only; a fix is a one-anchor edit and its own commit.

## Gates run on the committed tree (counts measured)

| gate | result |
|---|---|
| `node scripts/check-live-checks-feed.mjs` | 74 assertions ok |
| `node scripts/mutate-live-checks-feed.mjs` | 55 of 55 caught, controls ok |
| `node scripts/check-figure-window-record.mjs` / its harness | 411 assertions / 69 of 69 caught |
| `node scripts/check-live-refusal-a1.mjs` / its harness | 91 assertions / 75 of 75 caught |
| `node scripts/check-route-provenance.mjs` | PASS, 196 routes mapped, 194 with a declared source; the one undeclared route it names is `/health/sources`, within its budget of 1, as before this session |
| `node scripts/check-provenance-stamp-stability.mjs` | 6 of 6 |
| `node scripts/check-route-shadowing.mjs` | 0 suspicious route-prefix groups (200 route checks scanned) |
| `node scripts/check-prompt-record.mjs` / its harness (the other session's) | 480 assertions / 99 of 99 caught, on the merged tree |
| `node scripts/check-no-bdl.mjs` | PASS, 0 hits |
| `node --check` on `src/index.js`, `src/live-refusal.js` and the new scripts | ok; `src/index.js` still holds exactly 2 NUL bytes, as at HEAD |

## What the coverage does NOT include (Rule 91)

The check runs the route block on stubs and the read helper against a `node:sqlite` adapter shaped like D1. It has never run against production D1 or through the Worker runtime, so a difference
between SQLite and D1's SQL dialect on `COUNT(DISTINCT brief_id)` or the `GROUP BY` would not be seen here.

## Production read after the deploy (added 2026-12-19, Rule 73 context: curl and a read-only `SELECT`, live, one read each)

Deploy RELAY Worker run 50544221634 `success` (completed 22:29:35Z) and Repo guards run 50544221593 `success` (22:36:17Z), both on `406312a9a`; in each, the step "the live-checks feed counts per sport label, fails loudly, and the table stays insert-only" is `success`. Read 2026-12-19 22:40Z: `GET /quality/live-checks?limit=1` answers `ok: true`, `coverage.rows` 165 (briefs 39; clean 161, retried-accepted 3, refused 1; 161 + 3 + 1 = 165), and `SELECT COUNT(*) FROM live_check_records` on `field-archive` is 165 (165 with `date = '2026-12-19'`); `?date=2026-12-19` gives `coverage.rows` 165 and its 11 `by_sport` entries sum to 165. Not read: any row's `draft_text` through the route, and the route under a failing D1 (the 503 path is covered by the check only).

## Not verified, each with its unblock (Rule 74)

| item | blocked by | unblocked when | verify |
|---|---|---|---|
| the route on production D1 (VERIFIED 2026-12-19, see "Production read after the deploy") | was the relay push; deployed by run 50544221634 | done | `curl -s "https://field-relay-nba.jeffunglesbee.workers.dev/quality/live-checks?limit=1"` answers `ok: true`, and `coverage.rows` equals `SELECT COUNT(*) FROM live_check_records` on `field-archive` (read 2026-12-19 earlier in the session: 84 rows) |
| its consumer (Rule 63) | the lab push is held | the lab pushes and `live-checks-record` is dispatched once with `date` set to a finished UTC day | `outbox/live-checks-by-sport-<date>.json` is committed by the run and its `per_label[].rows` sum to the day's row count |
| the contracts identity check | the client push is held | the client's `main` has the copy before the relay's push | `.github/workflows/contracts-identity-check.yml` passes on the relay push |
| the first run of the new `deploy.yml` and `guards.yml` steps on a runner | the push | the push | both runs show the step "the live-checks feed counts per sport label, fails loudly, and the table stays insert-only" green |

## Order of the pushes, when the owner says yes (one yes per push)

1. `jubilant-bassoon` `main`: the CONTRACTS.md copy (the same file as the relay's merged one; `cmp` empty).
2. `field-relay-nba` `main`: `96605e421` and this record (`406312a9a`), pushed 2026-12-19; Deploy RELAY Worker run 50544221634 and Repo guards run 50544221593, both `success`.
3. `field-laboratory` `main`: rebuild the three lab commits on `origin/main`. `68c6399c` (the sentinel promotion) stays local until the 2026-12-20 07:00Z sentinel read and its own yes, so the
   two new lab commits are cherry-picked onto `origin/main` without it, as was done for the earlier docs commits.
