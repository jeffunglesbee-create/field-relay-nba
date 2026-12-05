# ESPN name diagnose: the 17 unmatched crosscheck names, the Macià and Purić ids, UEFA, and the summary branch (2026-12-05)

Session doc (Rule 67). Covers the run the owner released with "all 3 go", what it read, what it found, what it does not show, and what is not done.

## Authority, and what it covers

- The three items were held on 2026-12-05 because they read ESPN. After the owner asked "When can espn be used again?" and was told production reads never stopped and only Claude's own ESPN-reading runs were held, the owner wrote, whole: **"all 3 go"**.
- Read as release for exactly the three items that had been listed: (1) read the 17 unexplained unmatched crosscheck names; (2) confirm the Macià (BSD 5143) and Purić (BSD 5154) ids; (3) read the UEFA events and the summary fallback branch the string-form probe did not read. One run was dispatched, once. No further ESPN-reading run is authorised by those words and none was dispatched.
- Endpoints: scoreboard (single date), summary, team list, team roster. The team list and roster URLs are the ones `scripts/soccer-player-crosscheck.js` already reads (lines 168 and 181). Honest User-Agent `field-relay-espn-name-diagnose/1.0`; no espn.com `Origin` or `Referer` (asserted by an integration check and by a mutant); 300 ms between requests.

## The run

Run 47577465298, commit `585ee578`, dispatched 22:32:22Z, finished success 22:35:12Z. Workflow `.github/workflows/espn-name-diagnose.yml` (dispatch only, `contents: read`, 20-minute timeout), script `scripts/espn-name-diagnose.mjs`. The self-test step passed first (32 assertions), then four parts, each red if any primary request is not 200. None was.

| part | requests | answered 200 | what it read |
|---|---|---|---|
| `unmatched` | 226 | 226 | 8 team lists + 218 rosters |
| `ids` | 50 | 50 | 1 relay request (BSD event 8346) + 1 team list + 48 rosters |
| `uefa` | 84 | 84 | 3 competitions x 28 days of scoreboards |
| `summary` | 53 | 53 | 41 scoreboard days + 12 summaries |
| total | 413 | 413 | 412 to ESPN, 1 to the relay |

For scale: the string-form probe earlier made 154 ESPN requests over four runs. The crosscheck runs' own ESPN requests are not counted in this doc.

## Part 1: the 17 names (226 requests)

Coverage, printed by the script: 17 of 17 names searched in the competition's own pool and in the other 7 pools; 218 of 218 team rosters read; 0 teams under 15 athletes after the fallback contexts; 0 fallback requests. The 17 names come from ONE BSD event per competition (run 47560257944, the crosscheck), so this is not a census of any competition. Names only: no ESPN-to-BSD identifier join exists, so "found" below means a name consistent with the BSD string, not a proven same-person match.

The class column is computed by the script. The reading column is mine, from the printed names, and was not computed.

| BSD name (id, competition) | closest ESPN athlete, own pool (id) | computed class | reading |
|---|---|---|---|
| E. Edwards Jr (9479, mls) | Earl Edwards (216999) | BSD_SUFFIX_DROPPED_BY_ESPN | suffix "Jr" in BSD, absent in ESPN |
| A. Carlos (5068, mls) | Antônio Carlos (196842), lastName empty | BSD_SURNAME_IS_A_TOKEN_RUN_IN_ESPN_FULLNAME | ESPN sends no lastName |
| M. Matvienko (12619, ucl) | Mykola Matviyenko (226181) | EDIT_DISTANCE_LE_2 | transliteration |
| V. Tobias (12618, ucl) | Vinícius Tobias (307928), lastName empty | BSD_SURNAME_IS_A_TOKEN_RUN_IN_ESPN_FULLNAME | ESPN sends no lastName |
| F. Costa (75341, conference) | Flinto Augusto Patrão Da Costa (3113464), lastName "Da Costa" | BSD_SURNAME_IS_ONE_TOKEN_OF_ESPN_LASTNAME | compound surname |
| J. Gorby (889, conference) | Gorby (326029), lastName empty | TOKEN_RUN, initials unknown | mononym |
| G. Moscardo (898, laliga) | Gabriel Moscardo (361468), lastName "Moscardo De Salles" | BSD_SURNAME_IS_ONE_TOKEN_OF_ESPN_LASTNAME | compound surname |
| O. E. Hilali (1275, laliga) | Omar El Hilali (310682), lastName "El Hilali" | BSD_SURNAME_IS_ONE_TOKEN_OF_ESPN_LASTNAME | compound surname |
| O. Batista Meier (41585, bundesliga) | Oliver Batista Meier (276330), lastName "Meier" | ESPN_LASTNAME_IS_ONE_TOKEN_OF_BSD_SURNAME | compound split differently |
| J. Russell Rowe (9013, ligue1) | Jacen Russell-Rowe (297121) | EXACT_AFTER_STRONG_FOLD | hyphen against space |
| A. Dønnum (1950, ligue1) | Aron Donnum (252740) | EXACT_AFTER_STRONG_FOLD | ø: the crosscheck's fold does not fold it |
| P. Felipe (4012, eflchamp) | none; in another pool: Pedro Felipe (361455) | ONLY_IN_ANOTHER_POOL (token run) | not in the eng.2 pool read; initials consistent |
| D. Munie (9483, mls) | Paul Marie (229876), initials inconsistent | SURNAME_HIT_INITIALS_INCONSISTENT | not found; the hit is a different surname |
| P. Henrique (12621, ucl) | Luis Henrique (286369), initials inconsistent | SURNAME_HIT_INITIALS_INCONSISTENT | not found; another pool has Caio Henrique, also inconsistent |
| M. P. Guerrero (52452, europa) | Rodrigo Guerreiro (374738), initials inconsistent | SURNAME_HIT_INITIALS_INCONSISTENT | not found; the hit is a different surname |
| B. Fontes (1902, conference) | none; another pool: Bambasé Conté (336355) | ONLY_IN_ANOTHER_POOL (edit distance) | not found; Conté is noise |
| J. Otto (2344, laliga) | none in any pool | NOT_IN_ANY_POOL | not found |

Computed class counts, as printed: EXACT_AFTER_STRONG_FOLD 2, BSD_SUFFIX_DROPPED_BY_ESPN 1, token run 2 (+1 with initials unknown), BSD surname is one token of ESPN lastName 3, ESPN lastName is one token of BSD surname 1, EDIT_DISTANCE_LE_2 1, SURNAME_HIT_INITIALS_INCONSISTENT 3, ONLY_IN_ANOTHER_POOL 2, NOT_IN_ANY_POOL 1 (17 in all).

My grouping of those: **11 of 17** explained by a named spelling difference with consistent or unknown initials (ø 1, hyphen 1, compound surname split differently 4, ESPN `lastName` empty 3, suffix 1, transliteration 1); **1** present only in another competition's pool; **5** not found (Munie, Henrique, Guerrero, Fontes, Otto). The `EDIT_DISTANCE_LE_2` class is noisy on short surnames (Fontes to Conté, Carlos to Farnós); I judged those by reading the names, so the 5 "not found" is a reading, and a stricter or looser edit-distance rule would move it.

**Production reach: none.** `_SOCCER_BUILD` (`src/identity-resolver.js`, read directly) holds 9 pairs: Yilmaz, Çakir, Yildiz, Aydin, Elmali, Bardakçi, Pulisic, Macià, Puric. None of the 17 is among them. These 17 are a finding about the crosscheck's matcher, which is an audit tool.

## Part 2: the ids 5143 and 5154 (50 requests)

- BSD event 8346 through the relay: 32 `average_positions` entries, neither id 5143 nor id 5154 among them.
- ESPN `fifa.world`: 48 of 48 team rosters read, 1,247 athletes, 0 rescued by fallback. No athlete with surname macia or puric; neither table variant (`Carlos Macià`, `Aleksa Puric`) present after the fold; `espnSurnameHitCount` 0 for both.
- **Both ids remain unconfirmed.** This run says only that a name search of ESPN's current World Cup rosters finds neither player; it does not say the ids are wrong, nor that the players are absent from the tournament.
- Origin of the ids, probed: the CC-CMD (`docs/CC-CMD-2026-07-02-goalscorer-xg.md`) cites `outbox/soccer-player-crosscheck.json` as their source. `gh api repos/jeffunglesbee-create/<repo>/commits?path=outbox/soccer-player-crosscheck.json` returned 0 commits on the default branch for each of the five repos (field-relay-nba, jubilant-bassoon, field-laboratory, field-playground, field-tonight), and `git log --all --diff-filter=A` returned 0 in the two with full history (field-relay-nba, field-laboratory; the other three are shallow clones here, which is why the API was asked). Not checked: non-default branches. The ids first appear in relay commit `300f1ed8` (`git log -S5143 --reverse -- src/identity-resolver.js`). Where they came from is not known.

## Part 3a: UEFA (84 requests)

Dates 2026-11-08 to 2026-12-05, three competitions x 28 days, 84 of 84 answered 200. 54 of 54 events had `details`: Champions 18 events and 102 names, Europa 18 and 136, Conference 18 and 138. **376 name strings** (339 distinct): non-ASCII 66, **non-NFC 0 of 376**, combining mark 0, abbreviated 0, ASCII initial 0, **non-ASCII initial 0 of 376**.

## Part 3b: the summary fallback (53 requests)

The window is the World Cup, 2026-06-10 to 2026-07-20 (41 scoreboard days, 41 requests). 104 completed `fifa.world` events found; 12 summaries sampled evenly (12 requests), 12 of 12 with `keyEvents`. 57 goal and card text strings: non-ASCII 11, **non-NFC 0 of 57**, combining mark 0. The relay uses these strings as plain text (`src/index.js`, the summary branch after `matchEvents`) and passes none of them through `resolveEntity`, so a decomposed string there cannot reach `_stripPlayerSoccer`. The one `resolveEntity('soccer_player', ...)` caller remains `src/index.js:3485`, re-checked by grep this session.

Together with the 507 names of the earlier probe (0 decomposed, 0 abbreviated), the question "can an ESPN string reach `_stripPlayerSoccer` decomposed or with a non-ASCII initial" is **not observed in 883 name strings** (507 + 376) from the scoreboard `details` path, nor in 57 strings from the summary path (which does not feed that function). That is "not observed", with those denominators, not "cannot happen".

## Premises, and the one command that tried to refute each (Rule 100)

| premise | command | result |
|---|---|---|
| the 17 are a mix of ESPN-side spellings and genuine absences | read 218 of 218 rosters and searched all 8 pools | 11 spellings, 1 other-pool, 5 not found; the 5 is a reading (see above) |
| a name present in another pool would be missed by an own-pool search | searched the other 7 pools too | 1 found only there (P. Felipe) |
| 5143 and 5154 are in the World Cup squads ESPN lists | name search of 48 of 48 rosters | not found; ids stay unconfirmed |
| the ids came from a committed crosscheck output | `gh api .../commits?path=...` on 5 repos | 0 commits in all 5, default branch; the file the CC-CMD cites was never committed there |
| UEFA strings behave like the 7 leagues probed earlier | read 54 of 54 events in the window | 0 of 376 decomposed or abbreviated |
| the summary branch could hand a decomposed string to the resolver | read the branch, then 57 strings | it does not call `resolveEntity`; 0 of 57 decomposed |

## How the script was checked (Rule 90)

- Self-test, 32 assertions, run in the workflow before any request. Integration check (`scripts/espn-name-diagnose-check/integration.mjs`, canned bodies, no network) and a mutation harness (`mutate.mjs`) with every anchor asserted unique and applied and a green baseline required first.
- At the time of the run there were 22 mutants, 22 of 22 caught. **A gap was found after the run:** nothing exercised the other-pool search (the stub returned the same roster for every pool, so the search always came back empty and the integration check could not tell). Two mutants were added, `other-pools-not-searched` and `other-pool-seen-not-seeded`, with three integration assertions behind them (an athlete placed only in the `esp.1` pool is found for P. Felipe and for no one else; an athlete already in the own pool is not reported again). The harness now reports **24 of 24 caught**, each by the assertion meant for it. The first attempt at the second mutant was an equivalent mutant (the own pool is already excluded by the `seen` set), found by reading before running, and was replaced by one that removes the seeding of `seen`. The first run of the new assertions failed on a wrong expectation of mine (the stub has two teams per pool, so the own pool holds the athlete twice); the harness stopped at its green-baseline gate, as it is meant to.
- `scripts/espn-name-diagnose.mjs` is unchanged since the run (`git status` shows only the three files under `scripts/espn-name-diagnose-check/` modified), so the 24 of 24 describes the script that ran.
- Not mutation-covered: the classifier's precision. A mutant tests that a rule exists; none tests that a rule is the right one, which is what the noisy `EDIT_DISTANCE_LE_2` hits show.

## What this does not show

- Not a census: one BSD event per competition produced the 17 names. The 17 fall in 8 of the crosscheck's 11 competitions.
- Names only. No ESPN athlete id is joined to a BSD player id anywhere, so no identity is proven.
- The UEFA window is four weeks; the World Cup summaries are 12 of 104 completed events.
- Nothing in production changed, and nothing observed asks for a change to `_stripPlayerSoccer`.

## Not done, and what unblocks it

1. **Crosscheck matcher:** the audit tool (`scripts/soccer-player-crosscheck.js`, read directly: it keys ESPN athletes by `normalizeForMatch(a.lastName)`, skips an empty key, and looks the BSD surname up exactly) does not fold ø, keeps a hyphen as a character, treats a compound `lastName` as one key, and cannot use an ESPN athlete with no `lastName`. By my reading that is 9 of the 11 explained names (ø 1, hyphen 1, empty `lastName` 3, compound surname 4); the suffix and the transliteration are the other 2. Accepting more classes raises recall and false positives (surnames such as Costa, Henrique and Carlos are common). Not built. Unblocked by the owner choosing which classes may be accepted. Recorded as a task on `docs/CC-CMD-2026-07-02-soccer-player-crosscheck.md`.
2. **Ids 5143 and 5154:** need a source other than a name search of today's ESPN rosters. Recorded on `docs/CC-CMD-2026-07-02-goalscorer-xg.md` with the unblock criterion.
3. **A wider read of club pools for surnames macia and puric** (about 226 requests, names only): not dispatched; needs the owner's word.

## HEAD progression

`8c6cb5ca` (docs) -> `3e2a24c1` (the probe exports its classifier) -> `585ee578` (the diagnose script, its workflow and harness) -> the harness-coverage commit and the commit carrying this doc, on `main`.

## Addendum: Task 5, the BSD id scan (same day, after the "Go")

The owner said "Go" to the offered next step. `scripts/bsd-id-scan.mjs` and `.github/workflows/bsd-id-scan.yml` (commits `b9789316`, `e98dd2f3`) read the relay's R2 capture of BSD World Cup events, which makes no BSD and no ESPN request. Runs 47579114106 (two ids) and 47579290734 (the same plus seven controls). Result, with denominators: 101 of 101 `.json` objects, 49 event directories, 98 objects with a `player_id`, 627 distinct ids; **5143 in 0 objects, 5154 in 0 objects**; controls found for 4 of the 7 other table ids (3734 with the BSD name `B. A. Yılmaz`, 2184, 3727, 3820) and not for 3724, 3412, 4217. Both ids stay unconfirmed; the capture covers 49 events and ESPN listed 104 completed World Cup events in the window. The proof (16 + 15 mutants caught, a stub of the two routes) and the next step are in `docs/CC-CMD-2026-07-02-goalscorer-xg.md`, Task 5.

Rule 100 premise tried: "the capture would hold the ids if they were World Cup players" was tested by the controls, and it does not hold on its own (3 of the 7 other ids are absent too).
