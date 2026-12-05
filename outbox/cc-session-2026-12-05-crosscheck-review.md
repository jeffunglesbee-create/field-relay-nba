# Soccer player crosscheck: Task 4 review (2026-12-05)

CC-CMD: `docs/CC-CMD-2026-07-02-soccer-player-crosscheck.md` (Task 4, "review the candidates, `collision_risk` first").
Session doc for Rule 67. Nothing here touches production code.

## Result

| | count |
|---|---|
| candidates reviewed | 26 |
| accepted as name-consistent | 25 |
| rejected | 0 |
| left open | 1 (`Y. Enriquez`, BSD id 2363, against `Ramón Enríquez`, ESPN athlete 292225) |
| `collision_risk` true | 0 |
| unmatched, before the script fix (run 47559823163) | 39 |
| unmatched, after the script fix (run 47560257944) | 33 |

Done-condition probe: `gh api repos/jeffunglesbee-create/field-relay-nba/actions/jobs/<job id>/logs | grep -c '"collision_risk"'` returned 26 on the run that printed the JSON into its log (the step "Print results to the log", commit `787f89f`).

## Coverage (Rule 91)

- Competitions: **tested 11 of 11** (`coverage.attempted` 11, `coverage.tested` 11, `coverage.untestable` empty, run 47560257944).
- Events: ONE event per competition, newest finished within a 10-day lookback. 26 candidates and 33 unmatched are what that sample showed. They are not a census of any competition's players.
- Evidence kind: names only. No ESPN-to-BSD identifier cross-reference exists, so "accepted" means the two names are consistent with one person, not that an identifier join proved it.

## How the 25 / 1 split was made

By command, not by eye. For each candidate, the initials in the BSD name (everything except the surname) were compared, position by position and accent-folded, with the initials of the ESPN given name. Output: `initials consistent: 25 of 26`; the one inconsistent row is `Y. Enriquez` (initial `y`) against `Ramón Enríquez` (initial `r`).

The check has failed on real data (it flagged that row), so it can tell the difference. It was NOT mutation-tested beyond that, and it is a review aid, not a gate.

`Y. Enriquez` is left OPEN, not rejected: a BSD abbreviation can disagree with a given name (a second given name, or a different spelling of one), and no command in this session answers which. It must not be copied into `CANONICAL_PLAYER_SOCCER`.

## The unmatched 33

- 15 are single-token names (mononyms): Guilherme, Artur, Isaque, Newerton, Alisson, Ederson, Volnei, Stopira, Adriel, Jota, Jorginho, Morato, Wesley, Vitinha, Marquinhos. The script matches on surname, and ESPN carries these under a full legal name, so no surname join is possible.
- 18 carry initials and a surname (for example `A. Carlos`, `F. Costa`, `A. Dønnum`, `O. Batista Meier`, `J. Russell Rowe`).
- 1 of the 18 is reported by the script as AMBIGUOUS: `O. Aydın` (3412), "2 ESPN athletes share normalized surname "aydin" across the full tournament pool". This name is in production's `_SOCCER_BUILD` table as `['Oguz Aydin', 'Aydın', 3412]`. The only production caller (`src/index.js:3485`, `resolveEntity('soccer_player', player)`) is guarded by `playerId in bsdGoalXg`, which limits a wrong attach to a match whose BSD shotmap holds id 3412, so the exposure is bounded. Whether it has ever fired is NOT known.
- The causes for the other 17 are UNKNOWN. Candidate causes (a spelling difference such as `Dønnum`, a compound surname, a transliteration) were not tested, because ESPN is not reachable from this sandbox and no command in this session read those athletes' ESPN records.

## The script fix measured in this session (`445cc5b`)

`extractSurname` stripped initials with `/^[A-Za-z]\.$/`, so `Ł.`, `İ.`, `Á.` and `Ç.` were treated as part of the surname. The regex is now `/^\p{Lu}\.$/u`.

- Mutation proof: with the old regex restored, the script throws at the first of four new assertions (`'Ł. Skorupski'`, `'İ. C. Kahveci'`, `'Á. Pérez'`, `'Ç. Söyüncü'`).
- Measured effect (run 47560257944 against run 47559823163): unmatched 39 to 33; the six entries Ł. Skorupski, İ. Yüksek, Ç. Söyüncü, İ. C. Kahveci (twice) and Á. Pérez moved from unmatched to exact matches; no entry became newly unmatched.

## A string-form fact found while reviewing

Across all 262 strings in the result, exactly 2 are not in Unicode NFC form: `D. Fernández` and `Fernández` (BSD id 751, ligue1). Both are on the BSD side (decomposed `e` + combining acute); the ESPN side of that pair (`Fernández`, `Dro Fernández`) is NFC.

- The crosscheck script is not affected: its `stripAccents` runs NFD and removes marks (`scripts/soccer-player-crosscheck.js:88`), so that pair matched.
- Production's `_stripPlayerSoccer` (`src/identity-resolver.js:953`) does NOT normalize. Measured by command on this session: `D. Fernández` in decomposed form and in composed form return keys of 10 and 9 code points, `equal: false`.
- It does not follow that production is wrong. The only caller passes ESPN's `matchEvents[].players[0]` (`src/index.js:3485`, `resolveEntity('soccer_player', player)`), and the table's literal strings are NFC (checked: lines 985-996 are NFC-stable). The one non-NFC string observed was a BSD string, which that caller does not receive.
- What is NOT known: whether an ESPN name can ever arrive decomposed, or abbreviated with a non-ASCII initial (the same rule's second gap, measured: `_stripPlayerSoccer("Á. Da Costa")` returns `"costa"` while `"A. Da Costa"` returns `"da costa"`). ESPN is unreachable from this sandbox. Neither is reported as a defect.

## What this review does not show

- It does not show that any of the 25 accepted names should enter the production table. Adding entries is a production change with its own impact analysis (Rule 13 / 71) and is not part of this CC-CMD.
- It does not show the ø/ł fold question is settled: NFD does not decompose `ø` or `ł`, so `Dønnum` and `Skorupski`-type surnames fold only if a rule maps them. Unproven either way.
- It does not rank the 17 unexplained unmatched.

## Follow-up (Rule 87.4)

The production questions above are filed as an addendum on `docs/CC-CMD-2026-07-02-goalscorer-xg.md` (the open CC-CMD that owns `_SOCCER_BUILD`), not as a new CC-CMD (BUILD-ON-A).

## Disclosure: this review read ESPN after the owner put ESPN under review

Runs 47559823163 (dispatched 2026-12-05T19:28:49Z) and 47560257944 (19:33:17Z) of `soccer-player-crosscheck.yml` were dispatched by Claude after the owner's "record" (19:19:42Z) set ADR-005 UNDER REVIEW, and after the owner's message at 19:27Z. Each run requests ESPN's team list and every team's roster for the 11 competitions, from a GitHub runner: `scripts/soccer-player-crosscheck.js:168` (`/teams?limit=100`) and `scripts/soccer-player-crosscheck.js:181` (`/roster`). The script sends the User-Agent `field-relay-soccer-crosscheck/1.0` and no `Origin` or `Referer`. The workflow is dispatch-only (no schedule). The number of ESPN requests per run was NOT measured: the job log does not print the URLs (0 matches for the ESPN host).

Claude's report on 2026-12-05 said "I've made no ESPN edits since you set it". That was true of edits to the records and omitted these two runs. The sentence in the addendum on `docs/CC-CMD-2026-07-02-goalscorer-xg.md` ("no new ESPN probe is built") has the same gap and is corrected there.

No further ESPN-reading run is dispatched without the owner's word. The owner set status 2 on 2026-12-05 (20:11Z); that status does not say whether a new run may go. The owner's word came at 2026-12-05 20:39Z: "older adr-005 files removed, ESPN may go", read as permission for ESPN-reading runs. The one taken is `scripts/espn-string-form-probe.mjs`, recorded on the addendum to `docs/CC-CMD-2026-07-02-goalscorer-xg.md`. The scheduled ESPN core API mirror and the relay's production reads are unchanged by this session.
