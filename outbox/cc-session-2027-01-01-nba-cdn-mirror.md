# CC session 2027-01-01 / 01-02: a runner mirror of cdn.nba.com play-by-play, and `GET /nba/cdn/shots`

**Owner's words that authorize it:** "Prioritize non-espn sources but prioritize live above everything if possible. Use gh runner if/when needed"; "Check docs on drive and on repos for using nba/cdn with runner"; "Yes" (to "Do you accept storing cdn.nba.com play-by-play in R2 for the relay to serve, as a recorded Rule 45 decision?"); "Final confirmation given" (with section 9 clauses (i), (ii), (vi), (vii) and section 1 of NBA.com's terms in view). The decision record is `outbox/ADR-007-cdn-nba-com-play-by-play-mirror-2027-01-01.md`. No legal reading is made here or there (Rule 45).

**Times are UTC.** The evening measured is 2027-01-01 in the United States.

## HEAD progression

| repository | branch | from | to |
|---|---|---|---|
| field-relay-nba | main | `4dcdba76` (the previous session doc's commit) | `4eee51e8` the survey, `2445e008` ADR-007, `3aae8ed2` + `797e1d37` the probe, `c3fc5be3` the mirror and the route, `b266e925` the pace fix, the commit carrying this document, then `a7676170` the read-back fix |
| jubilant-bassoon | main | `ca768f75` | `453777a4` (CONTRACTS.md, byte-identical to the relay's) |
| field-playground | `claude/keen-einstein-bfpeu9` | `cc31261` | `cbcbfa8` (the page reads the second source) |

Other sessions' commits landed on relay main between these; they are not described here.

## What was built

1. **`src/nba-cdn-shots.js`** (pure). Turns one CDN play-by-play and its scoreboard entry into the compact object the mirror stores, in the row shape `/nba/live/shots` already serves (`LIVE_SHOTS_FIELDS`), with `x = 25 + xLegacy/10` and `y = yLegacy/10` (feet, ESPN's frame). Also the pass plan (which games to mirror, which stored keys to remove), the keep-watching rule, and the page cut to 11,000 bytes.
2. **`scripts/nba-cdn-mirror.mjs`** and **`.github/workflows/nba-cdn-mirror.yml`** (dispatch only, no schedule, no concurrency group, commits nothing). One run lasts 905 s. Each pass reads the CDN scoreboard, reads the play-by-play of every game in play, and overwrites one R2 object per game, `nba/live/shots/<ten-digit NBA game id>.json` in `field-relay-data`. A game's object is removed on the first pass that sees the game is not in play. Nothing else is written: no index object, no payload, no archive.
3. **The Worker asks GitHub to start a run on every `*/15` tick** (`dispatchNbaCdnMirror` in `src/index.js`, the copy of `dispatchEspnCoreMirror`). No cron frequency changed. With nothing in play or due, a run reads the scoreboard once, removes what is left and ends.
4. **`GET /nba/cdn/shots`** (the games the mirror holds) and **`GET /nba/cdn/shots?game=<id>&from=<0..9999>`** (one game's rows), read from R2, `Cache-Control: no-store`, `attribution: "NBA.com"` on every reply. 404 when the mirror holds no such game, 400 on an unreadable `game` or `from`. Added to the `/mcp` probe allow-list. Contract: `CONTRACTS.md`, both repositories.
5. **The page** (field-playground `prototypes/nba-live-shots/index.html`): draws NBA.com while the mirror holds the picked game and ESPN otherwise, unless the viewer chooses under Source; names the source under the score; shows how long ago the runner read NBA.com. A chosen NBA.com source with no mirror object shows a notice and draws nothing; it never draws ESPN in its place.

## The artifact: held, then updated on the owner's "Yes" (2027-01-02 12:25)

**Resolved.** I asked: "Do you want me to put the NBA.com source on the public artifact "NBA live shots" as it is shared now?" The owner answered "Yes". Before saving: the live artifact's file was byte-identical to my last save (sha256 `367fd879...`, so nobody else's change was overwritten), and the page was opened in Chromium with its connector calls answered by the REAL deployed routes (no game in play at 12:24): the mirror list was read (empty), ESPN's feed was drawn for a final game (173 attempts), the NBA.com choice was off with the line "NBA.com holds a game only while it is in play; it does not hold this one now.", 0 page errors. Saved at 12:25:08, version `1798892708-051d`; the served file's sha256 (`3a8e6b07...`) equals the playground file's. **Not seen:** the page drawing NBA.com's feed from the real route in a browser. That needs a game in play; it was seen against a stubbed connector only, and the route's data was read directly with three games in play. ADR-007 OPEN item 3 records the answer. What was written while it was held:

The claude.ai artifact "NBA live shots" read `owner` (private) at each of my saves on 2026-12-31 and 2027-01-01. At 2027-01-02 01:20 UTC the artifact service answers `public` for it, at the same version. My tools cannot change an artifact's sharing, so that was done outside this session. ADR-007 lists "private to the owner" among the facts the owner's confirmation was read against, so I did not put the NBA.com source on a public page on my own. The page is built, browser-tested and pushed as a file (`cbcbfa8`); the public artifact still draws ESPN only. ADR-007 OPEN item 3 holds the question. **Unblocked by:** the owner's answer. **Then:** save `prototypes/nba-live-shots/index.html` to the artifact (its connector declaration needs no change: the same tool, `probe_relay_route`), open it during a game, and see "Source: NBA.com" under the score with dots drawn.

## ADR-007's limits, as built

- Only the play-by-play of games in play and the scoreboard that finds them are read. No box score, standings, odds or other CDN file; no stats.nba.com.
- One R2 object per game, overwritten in place, removed when the game is no longer in play. The prefix is empty when nothing is in play.
- One route, one consumer (the page). The relay computes nothing from the rows beyond the unit change and the cut to size (RELAY-IS-DUMB: a neutral vendor publishes shot positions).
- "NBA.com" is named in every reply and on the page whenever that feed is drawn.
- Taking it off: the ADR's "TAKING IT OFF" section now holds the exact names (disable the workflow, delete the prefix).

## Measured (Rule 73: GitHub-hosted runners, 2027-01-01 23:33 to 2027-01-02 01:10 UTC, regular-season games in play)

The full figures are in `docs/CC-CMD-2026-10-25-nba-boxscore-path-cdn-403.md`, addendum 2027-01-02. In short:

- CDN play-by-play with nba.com `Referer` and `Origin`: 200 on 204 of 204 probe reads (three games, two runs) and on 597 of 597 mirror reads (runs 53222787782, 53224308444, 53225892058, 53227282865: 1, 161, 182 and 253). Scoreboard: 200 on 365 of 365 mirror reads (those four runs, 91 each, and the dry run's one).
- First seen: of 50 attempts that appeared in both feeds during a watch, the CDN showed 48 first, 2 in the same pass, ESPN none first; median gap 20 s at a 10 s resolution.
- Position: 160 of 160 matched pairs within 1 ft on both axes after the unit change.
- R2: 597 writes over four runs; the first write of each key in a run was read back and equal by sha256 (8 read-backs), the other 589 were checked by Cloudflare's answer only. Up to three games in play at once.
- Cloudflare's `Ratelimit` header, printed by run 53227282865 (the first with `b266e925`): on 258 of 258 answers; the last one read `"rtwo_gw_apigw";r=1196;t=1` under the policy header `"rtwo_gw_apigw";q=1200;w=300`; the lowest remaining in the run was 1,194 with 2 s to its reset. That is the header's text. I do not read more into it than this: the limit it names is not the one called `default` on Cloudflare's limits page, and its remaining count was near its quota throughout a run of 258 requests.

## Released: what ran and what was read

- **Pushed** 2027-01-02 00:23 (relay `c3fc5be3`) and 00:24 (client `453777a4`); the pace fix `b266e925` at 01:05, a runner script and `guards.yml` only, so no Worker deploy.
- **Deploy run 53222458944:** green, 249 of 249 steps in the deploy job and 19 of 19 in the verify job, finished about 01:18. **Repo guards 53222458993** (on `c3fc5be3`): green.
- **The deployed route, read directly at 01:18:51** (three games in play):
  - `GET /nba/cdn/shots`: 200, `Cache-Control: no-store`, `X-FIELD-Proxy: relay-nba-cdn-shots`, keys `attribution, games, servedAt, source`, `attribution` "NBA.com", 3 games, each mirrored 2.2 to 3.2 s before the read.
  - `GET /nba/cdn/shots?game=<id>` for each of the 3: 200; 65, 61 and 14 rows, equal to `shotsInFeed` in each; `fields` equal to the ten names of `/nba/live/shots`; x from 1.3 to 49.1 and y from -2.1 to 26.9 (feet); `&from=<rows - 3>` returned 3 rows and echoed `from`.
  - `?game=0022600486` (a finished game): 404 `no mirror for this game`. `?game=abc`, `?from=3`, `&from=-1`, `&from=10000`: 400 with the reason each.
- **Against `/nba/live/shots` at the same minute** (a shot named by period, clock and made or missed): 65 of 65 NBA.com rows had an ESPN twin in one game (ESPN held one row more), 61 of 61 and 14 of 14 in the other two. One moment, three games; the probe's first-seen figures above are the measurement of which is ahead.
- **Through the connector the page uses** (`probe_relay_route`, 01:19:55): 200, the same list, 908 bytes.
- **The Worker starts the mirror itself.** Run 53229763009 of `nba-cdn-mirror.yml` was created at 01:30:23, the same second as the ESPN core mirror's run 53229763154, which the same cron tick starts. I dispatched nothing at that time (my last hand dispatch was 01:19:51). There was no such run at 01:15:23, before the deploy finished. Until then I kept the objects current with five hand-dispatched runs (00:26, 00:40, 00:54, 01:07, 01:19).

## STAGED (Rule 74)

- **What:** a game's object being removed from R2 when the game ends, on the real store. **Blocked by:** no mirrored game had ended when this was written (the first, ORL @ DET, tipped about 00:41). **Unblocked when:** that game is final on the CDN scoreboard, about 02:50 to 03:10. **Verify:** `curl -s https://field-relay-nba.jeffunglesbee.workers.dev/nba/cdn/shots?game=0022600487` answers 404 `no mirror for this game`; the list reply no longer holds `0022600487`; and the log of the run that was live at that moment holds the line `removed nba/live/shots/0022600487.json (its game is not in play)` (`gh api repos/jeffunglesbee-create/field-relay-nba/actions/jobs/<job id>/logs`). A check-in for this session is scheduled for 03:10 to run exactly that and add the result below.

**Result, read 2027-01-02 03:10 to 03:17 (the scheduled check-in): VERIFIED.**

- The log of run 53239161122 (started by the 03:00:23 tick) holds `removed nba/live/shots/0022600488.json (its game is not in play)` at 03:00:56 and `removed nba/live/shots/0022600487.json (its game is not in play)` at 03:03:05, and ends with 3 objects under the prefix, the three games then in play. Its summary: 2 removed. So Cloudflare answered both DELETEs with a success.
- `GET /nba/cdn/shots?game=0022600487` and `?game=0022600488` at 03:10:37: 404 `no mirror for this game`. The list reply held 3 games (PHI @ MIL, DAL @ HOU, BOS @ UTA), each 3.7 to 4.7 s old. ESPN's scoreboard called ORL @ DET and LAC @ TOR `post` at the same read.
- Guards run 53227073752 (on the pace fix): success.

## The evening's runs started by the Worker, and the second failure of mine they showed

A run exists for each of the eight ticks from 01:30 to 03:15 (created at :23 or :24 past each). Six succeeded. **Two failed, at 02:00 and 03:15, both within 15 s of starting, both with `R2 read-back ...: HTTP 200, sha256 ... (wrote ...)`.**

- **Cause, from the timestamps:** the run before each was making its last pass at that moment (53231368814 from 02:00:33 to 02:00:36; 53239161122 until 03:15:36). The new run wrote a key and read it back, and read the other run's object, written in between. The read-back compared bytes and called any difference a bad write.
- **What it cost:** no run mirrored from 02:00:37 to 02:15:37 (fifteen minutes) or from 03:15:37 to 03:17 (when I started a run by hand). In those gaps the route served the last objects with their true `mirroredAt`; nothing was served as fresh that was not.
- **Why my check missed it:** its made-up R2 had one writer. The workflow's own header said two overlapping runs "put the same object in the same place", which I wrote and did not test. They do not: each object carries its own read time.
- **Fix, `a7676170` (pushed 03:16):** a read-back that holds this mirror's object for the same game with a different `mirroredAt` is another run's write; the key stays unverified and its next write is read back. Anything else is still a bad write, and so is a key that reads back another run's object six writes in a row. A removal answered 404 is an object already gone. The check's R2 has a second writer now: 40 of 40 checks, 46 of 46 on-purpose breaks.
- **On the fixed code, read 03:46:** the hand-started run 53240932558 (03:17) and the Worker's run 53242320937 (03:30) both succeeded, 231 and 182 play-by-play reads all 200, and the first removed PHI @ MIL's object at 03:25:26. The Worker's run 53243873781 (03:45) was still running 70 s after it started, past the point where the two failures happened. **Not shown on the real store:** the new branch itself. Both finished runs report `0 read-back(s) held another run's object`, so neither met the race; it is proven against the made-up R2 only. Each run's summary prints that count, so the first run that meets it will say so. Guards run 53240895664 on the fix was still in progress at 03:46.
- **Overnight, read 12:26:** the Worker started a run at each of the 35 ticks from 03:45 to 12:15 and all 35 succeeded. **The fixed branch met the race on the real store once:** run 53248431547 (04:30) reports `1 read-back(s) held another run's object for the same game and were tried again` and finished green. The last game's object was removed at 04:54:23 (five removals in all that evening, one per game); from then on each run read the scoreboard once, found the prefix empty and stopped. Guards run 53240895664 on the fix: success.
- **Two runs started late:** the runs GitHub created at 05:15:23 and 05:30:23 both began at about 05:45 (30 and 15 minutes after the Worker asked). Why is not known. No game was in play, so nothing aged; in a game that would be a gap of that length, which `mirroredAt` would show. 2 of the 44 Worker-started runs to that point (this line first said 43; the 03:30 run was left out of the sum).
- **A wrong number in that commit's message:** it says "Six other overlaps that evening did not fail". Counted afterwards from the run list, nine overlaps before the fix did not fail (00:40, 00:54, 01:07, 01:19, 01:30, 01:45, 02:30, 02:45, 03:00) and two did. The message stands as pushed; this is the correction.

## Totals for the evening, read from the logs of the eleven runs that finished (dry run apart)

CDN play-by-play 200 on 3,030 of 3,030 reads; CDN scoreboard 200 on 1,002 of 1,002 (the dry run's one included); 3,030 R2 writes; up to five games in play at once (455 reads in one 91-pass run). The two failed runs printed no summary and are not in these counts. Cloudflare's `Ratelimit` header in run 53239161122: on 299 of 299 answers, lowest remaining 1,198, policy `"rtwo_gw_apigw";q=1200;w=300`.

## Checks (each run plain and with its on-purpose breaks; Rule 90)

| check | result on the pushed code |
|---|---|
| `scripts/check-nba-cdn-shots.mjs` (shape, plan, page cut; synthetic fixture) | 23 of 23; 36 of 36 breaks caught |
| `scripts/check-nba-cdn-mirror.mjs` (the whole run against a made-up CDN, R2 and clock) | 40 of 40; 46 of 46 breaks caught (at `a7676170`; 34 and 39 at `b266e925`) |
| `scripts/check-nba-cdn-shots-route.mjs` (the real Worker export over a made-up R2 binding) | 16 of 16; 17 of 17 breaks caught |
| `scripts/check-nba-live-shots-route.mjs` (the neighbour route, after my edit beside it) | 9 of 9; 9 of 9 breaks caught |
| every pre-deploy step of `deploy.yml`, run locally on `c3fc5be3` | 207 of 207 (one, the absence-collapse ratchet, needs the checkout directory to be named `field-relay-nba`; it passed there) |
| page in Chromium against a stubbed connector (the relay's own modules build the replies) | 10 scenarios, 0 page errors (listed in the playground commit `cbcbfa8`) |

Coverage stated plainly: the three relay checks use made-up inputs. The real CDN, the real R2 and the deployed route are shown only by the runs and probes in the next sections.

## Defects I made and fixed in this work

1. The new route repeated a source line that `check-nba-live-shots-route.mjs` uses as a mutation anchor ("anchor found 2 times, not once"). Found by the local run of the deploy steps before any push; the route's test is now written differently and says why.
2. A dry run exited 0 although every scoreboard read had thrown. A run that never reads the scoreboard now fails.
3. The contract's example carried a real player's name and id written from memory. Replaced with a made-up entry, and the section says its example values are made up.
4. The first cadence probe compared shots by ordinal, which is confounded when the feeds differ by one row. Its figures were never reported as a finding; the probe now names a shot by period, clock and result (`797e1d37`).
5. **After the push:** the run's request budget (700) and fixed 10 s pass would have failed a run on a night with eight or more games in play at once. Found by arithmetic on the second real run's counts, before such a night. A pass is now at least one second per game mirrored and the budget is 1,000 (`b266e925`).
6. **After the push:** the code comment and the commit message of `c3fc5be3` said Cloudflare's `Ratelimit` header shows what is left of the account's shared allowance. That was written from Cloudflare's page and not tested (Rule 100: an untested premise, published). The runs' own counts contradict it: never below 1,194 remaining while 165 to 186 requests were made per run and another job wrote through the same token. The comment now says what was measured and that what the count covers is not known (`b266e925`). The commit message of `c3fc5be3` stands as written and is corrected here.
7. The relay's `CONTRACTS.md identity check` went red on `c3fc5be3` because the client's copy was pushed about a minute later. Green on a re-run (53222459012) once both were pushed; the client's own check was green (53222559782).

8. **After the release:** the read-back race above. Two runs of eight failed and the mirror was dark for fifteen minutes once. Fixed in `a7676170`.

## The owner's screenshot of the updated artifact (2027-01-02, 9:21 AM on the device, 14:21 UTC) and the wrap-up

The owner sent a screenshot of the artifact on their tablet with CLE at CHA picked, a game not started, and asked: "Analyze, then wrap up all relevant tasks and items".

**What it shows.**
- It is the new page: the line under the title reads "A game in play is read from NBA.com; any game can be read from ESPN.", and there is a Source row.
- **The first sighting of the new route through the real connector on the owner's device.** The NBA.com choice is off with the line "NBA.com holds a game only while it is in play; it does not hold this one now." The page writes that line only when the mirror's list was read and does not hold the game; when the list read is refused it writes a different line that names the refusal. So `GET /nba/cdn/shots` answered through the owner's connector.
- ESPN's read worked: "Read 12 s ago · ESPN has no plays for this game yet · 0 field goal attempts in the feed.", and the board reads NOT STARTED with the tip-off in the device's time.
- Nothing is cut off or overlapping at that width; the chips wrap onto a second row as built.

**What it showed that was wrong, and is fixed.** The empty court read "The game has not started. Attempts appear here once ESPN reports them." The line named the source being read, which before a game starts is always ESPN, and once the game starts the page draws NBA.com. It now reads "Attempts appear here once it is in play." (field-playground `e822126`; saved to the artifact at 14:25:07, version `1798899907-c2be`, still shared publicly, on the owner's "Yes" to carrying this source on that artifact and the instruction above).

**Closed in the wrap-up (read 14:22 to 14:26 UTC).**
- **What a visitor without the connector sees** (Chromium, the page file): with no claude.ai runtime, "This page cannot reach the relay here." and an empty court that says to open the page in claude.ai with the connector; with the runtime's `server_not_found` error, "The FIELD Handoff connector is not connected for you. Add it in your claude.ai connector settings, then reload this page." No data is drawn in either. Limit: the runtime's error was made up from the code name the page handles; a real stranger's visit on claude.ai was not made.
- **Delivery to Drive:** the upload workflow's logs name `outbox/cc-session-2027-01-01-nba-cdn-mirror.md` in runs 53229975302, 53244050256 and 53297237783, and `outbox/ADR-007-...` in the first and last.
- **CI on the record commits:** Repo guards and the Drive upload green on `f33ab162` and `aad143e6`.
- **The mirror since the last reading:** 8 of 8 Worker-started runs green from 12:30 to 14:15, nothing in play, nothing stored.
- **Repositories:** relay and client on `main`, clean and pushed; field-playground on `claude/keen-einstein-bfpeu9`, pushed (`e822126`).

**Still open, each with a check-in scheduled for this session.**
1. The page drawing NBA.com's feed from the real route in a browser. Needs a game in play; CLE at CHA tips at 18:00 UTC. Check-in 18:30 UTC.
2. The busiest slate so far: ten games on 2027-01-02, up to seven in play at once by their tip times (about 02:00 to 02:30 UTC on 01-03). Check-in 03:20 UTC on 01-03: the most games in one pass, the pass length, any failed or late run.

**Open and the owner's, not scheduled:** whether the field-playground page moves to `main`; which sideline is on the left, against video; ADR-006 OPEN 1.

## The owner's sideline convention (2027-01-02, about 14:33 UTC) and what was measured against it

The owner, on the open item "which sideline is on the left of the drawn court": "Sidelines: traditionally, looking from the broadcast angle the benches would be on the right sideline of the graphic, visiting at the top, home at the bottom".

**Read as:** the broadcast picture turned a quarter-turn clockwise. The far sideline on television (the benches) becomes the graphic's right; the left end on television (the visiting bench's end) becomes the top; the right end (the home bench's end) the bottom. That is a turn, not a mirror, and it describes a FULL court. The reading is mine; the owner's words are above.

**Measured** (`scripts/probe-nba-cdn-orientation.mjs`, relay `7db0a47a`; run 53312020841, a GitHub runner, the five games 0022600487 to 0022600491 after they finished; artifact `outbox/probe-nba-cdn-orientation-20270102T144037Z.txt`; counts and medians only, no feed text kept). 843 field goal attempts, 843 with both of the feed's positions:

- The feed gives each attempt twice: the legacy position the relay serves (relative to the basket attacked) and a full-court position (`x`, `y` in percent of the length and width, and `side`). `side` is `left` exactly when `x` is under 50: 843 of 843.
- **The legacy position is the full-court position folded onto one basket by a half-turn, not by a mirror.** Along the court it fits at both ends (843 of 843 within 2 percent). Across the court, at the feed's left end `y = 50 - xLegacy/5` on 431 of 431, and at its right end `y = 50 + xLegacy/5` on 412 of 412.
- **A team attacks one end for a half and the other end after it:** all 40 team-periods (5 games, 4 periods, 2 teams) are at one end only, and each team changes ends between periods 2 and 3.
- **The feed's full court is not laid out by home and away:** the home team's first-half end is `right` in 3 games and `left` in 2. Why is not known (the arena's bench layout, or the choice of baskets; the feed names neither).

**What that settles about the page's half court** (basket at the top, `25 + xLegacy/10` growing to the right):

- No sideline of it is the bench side for the whole game. A team's attempts are turned half a turn at half-time, so the physical sideline on the page's right in the first half is on its left in the second. This follows from the fold and needs no assumption.
- IF the feed's full court is the broadcast picture (x from the left of the screen, y from the far sideline down), THEN the page is a true overhead view and, in the owner's frame, attempts at the top end (television's left) are drawn exactly as the owner's graphic draws them, bench side on the right, and attempts at the bottom end are drawn turned half a turn, bench side on the left.
- **That IF is not verified, and it decides true view against mirror image.** The feed does not say where `y` is measured from or which sideline holds the benches. Two public write-ups found by search point opposite ways about the sign of the legacy x and are not evidence either way. One look at a game decides it: in a first half, an attempt from the corner on the far (bench) side of the LEFT basket on television is drawn in the page's RIGHT corner if the IF holds, and in its left corner if it does not.
- ESPN's feed has the same handedness as the legacy position (the cadence probe, 160 of 160 pairs within 1 ft), so both sources are drawn alike, right or wrong together.

**What the convention asks that the page does not do:** a full court. The NBA.com feed carries what a full court needs (the end of each attempt); the relay's rows do not carry it (`x`, `y`, `period`, `home` only), and which end a team attacks cannot be worked out from those (3 games one way, 2 the other). Whether ESPN's feed carries an end was not looked at. Put to the owner as a choice, not built.

## Decisions that are mine, for the owner to confirm or overrule

- **The strict reading of "no archive":** a game's object is removed on the pass that first sees the game ended, so the last shots of a game can be missing from the mirror's final state, and a finished game is served by ESPN's feed only. Keeping a finished game for some minutes would show its last shot and would hold a finished game's play-by-play; I did not choose that.
- **No index object:** the list reply is built from the game objects at request time.
- **The Worker dispatches on every tick**, as the ESPN core mirror does, and does not read the scoreboard itself (the CDN refuses the Worker for long stretches).
- **The page picks NBA.com by default** when the mirror holds the game, because it was ahead on 48 of 50 shots.
- **10 s passes.** The probe's 20 s median gap was measured at 10 s resolution.

## Not verified, and what would verify it

- **A night of eight or more games at once.** The pace is checked against a made-up CDN only. The most seen is five games at once.
- **Whether GitHub starts a run on time for every one of the Worker's requests.** Counted from the run list at 14:26 UTC: a run for each of the 52 ticks from 01:30 to 14:15 on 01-02, none missing; 50 green and 2 red (the read-back race, fixed); two of the green ones begun 15 and 30 minutes late. A late or missing run leaves the objects that much older, which `mirroredAt` shows and the page marks after 90 s.
- **Playoffs, and any other evening.** Three games on one evening.
- **What Cloudflare's `Ratelimit` header counts.** The summary of every run from `b266e925` on prints the header's own text and its policy header.
- **Whether the drawn court is a true view or a mirror image,** against video. Narrowed on 2027-01-02 by the owner's sideline convention and the orientation probe (section above): one corner attempt seen on television decides it.
