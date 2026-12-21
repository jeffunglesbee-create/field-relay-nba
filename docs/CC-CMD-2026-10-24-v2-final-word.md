# Claude Code Command — /v2/games says a game is over in two words, and the client reads only one

**Date:** 2026-10-24
**Repo:** field-relay-nba (owns the contract, Rule 60); consumer in jubilant-bassoon
**Branch:** main in each repo. Commit directly; no feature branch, no PR.
**Type:** B (a contract with two values for one state)
**Confidence gate:** >= 95 before any commit
**Status:** DONE 2026-12-14. Option (a), the owner's choice ("A, please"): relay `2874aa6`, serving since 17:56:29Z, read on all 8 boards by field-laboratory's probe run 49357545227 (verdict PASS). TASK 0 done 2026-10-24 (workflow wf_4d87d314-9a8, each premise re-run by a refuter). Results, and what is not read yet with its unblock, are at the end.
**Filed by:** the map and review of TASK 1 of
`docs/CC-CMD-2026-10-22-nba-cdn-403-in-season.md` (workflows wf_c5379dd3-9f6
and wf_b338e9b9-f0d), Rule 87.4.

---

## What was measured

**The relay's words for a finished game, by adapter** (src/index.js):

| adapter | sports | finished |
|---|---|---|
| `adaptESPNWCSoccer` | wc26 and the club soccer leagues | `'final'` |
| `adaptNhle` | NHL | `'final'` |
| `adaptESPNBasketball` | NBA (since 2026-10-24) | `'final'`, by a `sportKey === 'nba'` case |
| `adaptESPNBasketball` | WNBA, AFL | `'post'` |
| `adaptESPNMLB` | MLB | `'post'` |
| `adaptESPNFootball` | NFL, CFB | `'post'` |

**The client reads only one** (jubilant-bassoon `src/legacy/field.js`,
`mapV2ToESPN`):
`const state = fg.state==='final' ? 'post' : isActuallyLive ? 'in' : 'pre';`
Here `isActuallyLive` is true when `fg.state !== 'final'`, `periodNum > 0` and
a score is above 0.

The map extracted that function and ran it (2026-10-24):
- the relay's live MLB final for 2026-10-23 (`state 'post'`, periodNum 9,
  3-2) came out as `'in'`;
- the same object with `state 'final'` came out as `'post'`.

`refreshMLBStatus` overwrites MLB's state to `'post'` later
(`outbox/cc-mlb-stuck-inn9-never-final-2026-07-12.md`). Nothing does that for
WNBA, NFL, AFL or CFB.

**The NBA case is the workaround, not the fix.** NBA keeps `'final'` so that
moving its board off the CDN would not show every NBA final as live. It goes
when this CC-CMD lands.

## TASK 0 — premises, one command each (Rule 100)

1. **The misreading reaches the screen for each `'post'` sport.** For WNBA,
   NFL, AFL and CFB, read `FIELD_V2_SOURCES` and whether that sport's cards
   come from `fetchV2AllScores`. A sport not fed by V2 refutes it for that
   sport.
2. **Nothing reads `'post'` from /v2/games and would break on `'final'`.**
   Grep both repos for `=== 'post'` and `state === 'post'` against V2 game
   objects (AmbientDO and GameDO already accept both). A reader that requires
   `'post'` refutes option (a) as a one-file change.

## TASK 0 — results (2026-10-24)

**Premise 1 CONFIRMED for all five `'post'` sports.** The real
`mapV2ToESPN`, extracted and run on real relay finals, and each sport's card
read path:

| sport | relay finals run | client state | what else writes the card |
|---|---|---|---|
| WNBA | 5 (2026-09-20) | `'in'` ×5 | nothing; V2 is the only source |
| NFL | 12 (2026-10-18) | `'in'` ×12 | ESPN writes `'post'` every 15 min once all games are final; the 30 s V2 poll overwrites it within about 30 s |
| CFB | 4 visible (2026-10-17) | `'in'` ×4 | ESPN polls CFB once, at bootstrap, then never again |
| AFL | 1 (the 2026-09-26 Grand Final) | `'in'` | Squiggle's `'post'` goes only to the legacy store, which the card does not read |
| MLB | 1 (2026-10-23) | `'in'` | `refreshMLBStatus` sets `'post'` every 90 s; the V2 poll overwrites it within about 30 s |

The same objects with `state: 'final'` come out `'post'`. So a finished NFL,
CFB, WNBA, AFL or MLB game shows as live for most of the time, and `anyLive`
keeps the poll at 30 s. NFL and CFB are in season now.

**Premise 2 REFUTED for option (a) as a one-file change.**
- `scripts/score-fill.mjs` keeps only `state === 'post'` games from
  `/v2/games`. It runs on a live cron, `score-fill.yml` at
  `50 3,7,11,15,19,23 * * *`, with 5 green runs. Under (a) it would score
  nothing.
- `scripts/mlb-failover-verify.mjs` goes red on `'final'` (dispatch only).
- Four adapters test `state === 'post'` for their `'F'` label: football, ESPN
  MLB, the MLB statsapi secondary and the WNBA secondary. The table above also
  lacked two adapters that emit `'post'`: `adaptMlbStatsApi` and the WNBA
  secondary (`adaptWnbaCDN`).
- No relay runtime reader requires `'post'`: AmbientDO and GameDO accept
  both, and the WC writer is gated to soccer.

**Option (b) is two client lines, not one.** `mapV2ToESPN` reads only
`'final'`, and so does `fetchV2AllScores`' stale-final guard. Changing only the
first leaves the guard never engaging for `'post'` sports.

## The decision (owner)

- **(a) The relay says `'final'` everywhere.** The `'post'` adapters change, and
  so does every relay reader that requires `'post'` (premise 2). This follows
  Rule 60: the relay owns the word. No client change, and the NBA case goes.
- **(b) The client reads both.** One line in `mapV2ToESPN`, plus a SW bump and
  smoke. The relay keeps two words, and the NBA case can go. Rule 64 would call
  this a client-side compensation.

## Done condition (Rule 90 artifacts)

1. TASK 0's two outputs committed.
2. One word for a finished game on every V2 board, or a client reading that
   accepts both, chosen by the owner. In either case, `mapV2ToESPN` run on
   each adapter's real final returns `'post'`, with a check that goes red
   when the misreading is restored.
3. The `sportKey === 'nba'` case is removed, and
   `scripts/check-v2-games-nba-board.mjs` N1/N7 are changed to the chosen word.

---

## Found 2026-11-22 (field-laboratory, live scores for the other sports)

The laboratory's page now reads live scores for NBA, WNBA, NHL, MLB, NFL, CFB and AFL (`docs/CC-CMD-2026-11-11-live-scores-other-sports.md` in field-laboratory). Its decoder reads BOTH
words for a finished game, `final` and `post`, which is this CC-CMD's option (b), so it works under either decision. It is a client-side compensation (Rule 64) the owner has not been
asked to accept as the answer: if the owner picks option (a), `final` everywhere, the `post` branch in `LiveFeed.readingFor` is dead code (Rule 63) and is removed in the same session as the
relay change, with its Suite row and its mutation (`other-post-is-not-over`). Evidence read 2026-11-22: a finished CFB game of 2026-11-21 serves `state` `post`
(`outbox/relay-cfb-post-body-2026-11-22.md` in field-laboratory); the relay adapters in `src/index.js` give `post` for WNBA, AFL, MLB, NFL and CFB and `final` for NBA and NHL.

---

## Found 2026-12-14 (field-laboratory, the Night Owl College Football count; the owner: "Cfb games were played, archiving failed")

The weekly read of `CFB` `night_owl` briefs (jubilant-bassoon `docs/CC-CMD-2026-11-26-night-owl-sport-label-predicates.md`, Task 1) read zero on 2026-11-30, 12-07 and 12-14. On 2026-12-14 the owner wrote: "Cfb games were
played, archiving failed". The games were played and the relay archived them. The Night Owl row is written by the client, and the client does not write it for a game the relay serves as `post`. That is this CC-CMD's
defect, reaching an archive. Status unchanged; the direction is still the owner's.

**Measured 2026-12-14.** The record is `outbox/cfb-final-word-page-test-2026-12-14.txt` in field-laboratory (commit `1fdc6a1b`), with the script that produced its runs beside it:

| what | result |
|---|---|
| the live relay, `GET /v2/games?sport=nfl&date=2026-12-13` | `post` on 13 of 13 games (control, NHL 2026-12-13: `final` on 4 of 4) |
| the real client page (jubilant-bassoon `b0e8f1e9`, bundled), the relay stubbed to serve the Celebration Bowl's fields with state `final` | `espnScores` `post`; a finals entry saved; Night Owl panel shown; 1 POST of `night_owl_<date>_espn:401874421` to `/archive/brief` |
| the same page and fixture, state `post` (what the relay serves) | `espnScores` `in` for 45 of 45 s; nothing saved; panel hidden; 0 `night_owl` POST |
| the same, state `post`, ESPN's one-shot CFB poll answering 4 s after V2's | `post` for about 25 s, then `in` again at the next V2 poll; 1 POST. The one path that writes a CFB row under `post` |
| ARCHIVE_DB, counts only | CFB `night_owl` rows on 2 of the 13 Saturdays with 44 or more games (09-12 n 7, 11-14 n 13) and NFL on 1 date (09-28 n 2); since 2026-11-01 the 14 sports and leagues served as `final` that played have rows on 6 to 40 days each; the relay's own CFB briefs and the games table hold rows for 11-21 (58 games), 11-28 (53), 12-05 (5) and 12-12 (2) |

So the archive did not fail for the types the relay writes, and no write is attempted for the type the client writes. A margin over 20, which skips the call in `renderNightOwlRecap`, does not explain it: 2026-12-05 and
2026-12-12 hold no game with a margin over 20. The 20 historical CFB rows are consistent with the 25 s path; that is not shown to be their cause (the order of the two answers on those days was not measured).

**Premise 2 re-read against HEAD `dd92ee0` (Rule 72; the 2026-10-24 grep looked for `=== 'post'` only).** Commands, in field-relay-nba: `grep -anE "state *[!=]==? *'post'|\? *'post'|=== *'post'" src/*.js scripts/*.mjs` and the same for `'final'`.
- Emitters of `'post'`: `adaptESPNBasketball` (the table above lists WNBA and AFL; it also serves `cbb`, which `isCbb` shows, and only `nba` gets `final`), `adaptESPNFootball`, `adaptESPNMLB`, `adaptMlbStatsApi` and
  `adaptWnbaCDN`, each with an `'F'` label test on `post`. `cbb` is new since this CC-CMD was filed.
- Readers that require `post` on V2 objects: `scripts/score-fill.mjs` (the filter `g.state === 'post'`) and `scripts/mlb-failover-verify.mjs` (the vocabulary check), as in TASK 0; and, new, the scripts that carry `post` as a CBB final:
  `cbb-live-verify.mjs`, `check-cbb-sinks.mjs` and `check-cbbd-proxy.mjs`. Scripts whose mutation anchors spell the adapter line move with it: `check-v2-games-nba-board.mjs` (N1/N7 and the anchors at its lines 231 to 268) and `mutate-cbbd-proxy.mjs`.
- Readers of `final` on V2 objects that option (a) would newly feed: none found. `state === 'final'` in `src/index.js` sits in the `fifa.world` branch, the NHL branch and `seedAflwArchive` (aflapi's own word); AmbientDO and GameDO accept both.
- Not affected, because they read ESPN's own word (`status.type.state`): `nfl-playoff-projections.js`, `game-line.js`, `espn-core-mirror.mjs`, `check-cfbd-board.mjs`.

**Effect on the decision.** Neither option is built. What this adds: the cost of leaving it open is named (a finished CFB game is held as live on the page, as the 2026-10-24 run showed for NFL, and the Night Owl panel and its archive row appear
only inside the 25 s window above, if at all; college basketball is served `post` by the same adapter and has not been run on the page), and (a)'s list grew by the `cbb` scripts. **Recommendation, for the owner to take or not: (a).** It follows Rule 60 and "no fallbacks, only fixes", the page run with `final` shows
the client working end to end for the Night Owl chain, and (b) leaves two words that every later consumer must know again (the laboratory's `LiveFeed.readingFor` already had to). If the owner chooses (a), item 2 of the done
condition gains one artifact: the committed page-test script run against the relay's real word for CFB, with 1 `night_owl` POST and `espnScores` `post`. **Unblocked when:** the owner names (a) or (b). The weekly CFB read stays at
zero until one lands; its scheduled prompt says so.

---

## Results 2026-12-14 (option (a); the owner: "A, please")

**Built.** Relay `2874aa6` (13 files, 355 insertions, 36 deletions), serving since 17:56:29Z. Deploy RELAY Worker run 49344709200: the `deploy` and `verify` jobs succeeded. Repo guards run 49344709163: success.
- `src/index.js`: the five adapters that said `'post'` say `'final'` (`adaptESPNBasketball` for WNBA, AFL and college basketball, `adaptESPNFootball` for NFL and CFB, `adaptESPNMLB`, `adaptMlbStatsApi`, `adaptWnbaCDN`), their `'F'` label tests follow the word,
  and the `sportKey === 'nba'` case is gone, so every basketball board is one expression. `adaptESPNWCSoccer`, `adaptNhle` and the AFLW path already said `'final'` and are untouched.
- `src/game-do.js`: a comment only. GameDO and AmbientDO keep accepting both words on purpose: a game stored as `post` before the deploy and served as `final` after it is not a new completion, and a rollback of the relay must not stop the hook.
- Readers that required `'post'` now read `'final'`: `scripts/score-fill.mjs`, `scripts/mlb-failover-verify.mjs`, `scripts/cbb-live-verify.mjs` and its harness `scripts/mutate-cbb-live-verify.mjs`, `scripts/check-cbb-sinks.mjs`, `scripts/check-cbbd-proxy.mjs`.
  The two checks whose mutation anchors spell the adapter line moved with it: `scripts/check-v2-games-nba-board.mjs` (N1, N7 and the anchors) and `scripts/mutate-cbbd-proxy.mjs`.
- New `scripts/check-v2-games-final-word.mjs`, run by `deploy.yml` before the deploy and by `guards.yml`: the real worker on `GET /v2/games` against a stubbed ESPN and statsapi, 14 ok rows (W0 the precondition, W1 to W8 the eight ESPN boards, S1 to S3 the two secondaries and the exported WNBA adapter,
  G1 and its control: no writer and no brief on a finished game of any ESPN board), and `--mutate`, 12 of 12 caught (each of the five adapters back to `post`, the NBA case back, each of the five label tests on the retired word alone, the World Cup writer's league gate gone).

**Done condition.**
1. TASK 0's outputs: committed 2026-10-24, above.
2. One word for a finished game on every V2 board, and the page reading it. field-laboratory probe run 49357545227, evidence `outbox/v2-final-word-20261214T181811Z.txt` and `.json` (field-laboratory `908a09d9`): 8 of 8 boards read after the deploy, 71 of 71 finished games `final` (the label `F` on 7 of 8 boards; nhl labels a regulation final `''`, an overtime final `F/OT`, a shootout final `F/SO`, and its label is not judged),
   the client's real bundle held 35 of 35 finished games of its 7 polled sports as `post` in `espnScores`, and the Night Owl chain made 1 `night_owl` POST for College Football. The same bodies with `final` put back to `post` fail on every board, in the page (35 held as `in`) and in the owl chain; the run is red unless they do.
   The artifact this CC-CMD's 2026-12-14 section added to the done condition (the page-test run against the relay's real word for CFB, 1 `night_owl` POST and `espnScores` `post`) is that run's layer O.
3. The `sportKey === 'nba'` case is removed and `scripts/check-v2-games-nba-board.mjs` N1 and N7 name `'final'`: that check passes at HEAD.

**Read and left alone (premise 2, re-read 2026-12-14).** `src/ambient-do.js` and `src/game-do.js` accept both words. `/nfl/scenarios`' `openGames` filter reads ESPN's own `status.type.state` through `parseEspnScheduleGames`, `src/game-line.js` takes a raw ESPN event, and `scripts/espn-core-mirror.mjs` reads ESPN-core's state: none of them reads the V2 word, so none moved.
The WNBA slate in KV (`wnba:slate:<date>`, 1800 s) is written by a runner that imports the adapter from `main`, so no slate holding `post` outlives 17:42Z.

**score-fill, measured.** `scripts/score-fill.mjs` covers MLB, WNBA and `FIFA World Cup 2026`; before the change its filter kept only `post`, so a `final` World Cup game could never match. Read after the deploy: `score-fill.yml` dispatched 18:44:37Z (run 49363912393, success): 476 null-score past games, 435 in sports with no V2 board, 41 supported and all 41 unmatched, 0 scores filled, no World Cup row among them.
The run before the deploy (49199973772, 02:40Z): 500 rows, 475 unsupported, 25 supported and unmatched, 0 filled. The first unmatched rows are the same in both (`MLB | Pirates vs Brewers (2026-07-10)`). The change moved nothing here; the cause of the unmatched MLB rows was not read.

**Not read yet, each with its unblock (Rule 74).**
- A finished football card on the deployed page on a game day, and the first CFB `night_owl` row written under the fix. Blocked by: no CFB game has finished on the deployed page since 17:56:29Z. Unblocked when: one does. Verify: the weekly read `trig_012tAW791WnG6YqenhkndfzQ` (next run 2026-12-21T12:15Z; its prompt now says the fix has deployed, so a zero is a failure to investigate), or on a game day
  `gh workflow run v2-final-word-probe.yml -R jeffunglesbee-create/field-laboratory -f after=<time>` for the board and `live-score-probe.yml` there for the card. Done is a CFB `night_owl` row dated after the deploy.
- The MLB statsapi and WNBA KV secondaries have no live route; `check-v2-games-final-word.mjs` holds them on synthetic fixtures only (S1 to S3).
- The client's stale-final guard in `fetchV2AllScores` (jubilant-bassoon `src/legacy/field.js`, the `fg.state === 'final' && fg.start` block) applied to NBA, NHL and soccer finals only; it now applies to every sport's finals. Read from source, not run on a live board; the probe's page run passed 35 of 35 under its own clock.
- field-tonight's two decoders (`src/LiveFeed.fs` `readingFor`, `src/CanonicalFeed.fs` `phaseOfV2`) read both words; the `post` arm of each is dead after this change. Removing it is the owner's call, and nothing was changed there.
- The laboratory's own `post` arm was removed (field-laboratory `373da82d`), with its Suite row, its probe branches and their mutations.

---

## Results 2026-12-21 (the first CFB `night_owl` rows under the fix; the weekly read `trig_012tAW791WnG6YqenhkndfzQ`; counts only)

Status unchanged (DONE 2026-12-14). The first item of "Not read yet" above names two things: a finished football card on the deployed page, and the first CFB `night_owl` row written under the fix. The row is read, and the item's own done sentence ("Done is a CFB `night_owl` row dated after the deploy") is met. The card is not read.

**The rows, read twice on 2026-12-21.**
- field-laboratory `night-owl-cfb-read.yml`, run 50798981050 (12:18Z, laboratory `815d5b33`, counts only; recorded in jubilant-bassoon `3600b831`, `outbox/night-owl-college-football-after-2026-12-21.json`): `CFB` `night_owl` briefs created after 2026-11-26 22:46:00 number 8, with 0 xG mentions, 0 clean sheets and 0 `goal` once `field goal`, `goal line` and `goal-line` are removed; 3 say `touchdown`, the positive control. The same statement over all time reads 28; on 2026-12-14 it read 20, and the window read 0.
- One read-only SELECT through the Cloudflare D1 connector at about 12:34Z (the response reports `changed_db` false and `rows_written` 0; it returns a count and two timestamps and selects no text): the same 8 rows, earliest `created_at` 2026-12-16 05:06:19, latest 2026-12-20 05:11:13 (UTC), and 0 rows at or before 2026-12-14 17:56:29, the time this CC-CMD gives for the fix serving. All eight are dated after the deploy.

**The word, read at 12:18Z (checked 8 of 8 dates).** `GET /v2/games?sport=cfb&date=<D>` on the deployed relay for 2026-12-14 to 2026-12-21, HTTP 200 each, full bodies by curl: 13 games, 11 `final`, 0 `post`, 2 `pre` (the 2026-12-21 games, not started at the read). The 11 finished games sit on the boards of 2026-12-15 (2), 2026-12-16 (1), 2026-12-18 (3) and 2026-12-19 (5); the boards of 2026-12-14, 12-17 and 12-20 hold no game. Source check: `git grep -a -c -E "[?:] 'post'" origin/main -- src/index.js` prints nothing and exits 1 at `652c182f` (12:18Z) and again at `64458ed6` (12:40Z); at `2874aa6^` it prints 5, so the pattern can match.

**What this changes in the first "Not read yet" item.** Its Blocked-by (no CFB game has finished on the deployed page since 17:56:29Z) no longer holds: 11 finished games sit on the boards of 2026-12-15 to 2026-12-19. Its Verify named the weekly read, which has run: `trig_012tAW791WnG6YqenhkndfzQ` is a one-shot, now `enabled` false with `ended_reason` `run_once_fired` (last fired 2026-12-21T12:15:20Z). It is not re-armed, because its done condition passed.

**Still not read, and a correction to its verify path (Rule 74).** A finished football card on the deployed page: nothing in this section opens the page. The item named `live-score-probe.yml` in field-laboratory for the card. Its header, read 2026-12-21 at laboratory `815d5b33`, says it judges a live score on a card while a game is in play and answers NOTHING-TO-JUDGE, which is not a pass, at any other time; it cannot read a finished card. The item's other probe, `v2-final-word-probe.yml`, reads the boards, the page's `espnScores` holding and the Night Owl POST (its layers R, P and O), not a card. Blocked by: no instrument that reads a finished football card. Unblocked when: the owner asks for a finished-card read; the work is a probe in field-laboratory (LAB-FIRST-A) that opens the deployed page after a CFB game has finished and writes the card's chip text to a manifest in `outbox/`. Verify: that manifest. The Status stays DONE, because the item's done sentence names the row.

**Not shown.** Which finished games the eight rows belong to (the reads select no event, team or text), and why eight rows for eleven finished games: a row is written by a browser session that has the page open when a game ends, and which sessions had it open is not read.
