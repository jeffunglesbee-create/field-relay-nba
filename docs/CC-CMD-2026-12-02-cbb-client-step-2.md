# Claude Code Command — college basketball on the client (Step 2 of the CBB handoff)

**Date:** 2026-12-02
**Repos:** jubilant-bassoon (the page), field-laboratory (the typed feed), **field-tonight (the separate site that reads the relay for "what is on tonight"; named by the owner on 2026-12-02 and measured below)**, field-relay-nba (nothing: Step 1 is done and live)
**Branch:** main — commit directly, no feature branch, no PR
**Type:** A (feature) — display only; the relay already computes nothing here (Rule 47)
**Status:** OPEN 2026-12-02; BUILT IN PART the same day on the owner's "go" (section "Built after the owner's go" below): the relay half and field-tonight. The jubilant-bassoon and field-laboratory tasks are NOT built. Step 1 (the relay: `GET /cbbd/*`, `GET /v2/games?sport=cbb`) shipped 2026-12-02 and is verified live except the live labels. `GET /cbbd/*` has answered only the admin bearer since the same day (see "Vendor terms" below): it is not something a page can call.
Session doc: `outbox/cc-session-2026-12-02-cbb-wiring.md`.

**LAB-FIRST-A applies** (owner order 2026-10-18): anything that COMPUTES goes to field-laboratory. This work computes nothing; it renders values the relay forwards (`curatedRank`, `periodLabel`, `state`, scores). Keep it that way.

## Why it is filed and not built (the recommendation the owner delegated on 2026-12-02)

1. **The ask is not in hand.** The owner's handoff named Step 2 as "a separate future ask" and never said what the page should show: a section of its own? the ambient panel? ranked games only (`isFeaturedTierGame` reads `curatedRank`)? Building a client surface on a guess is the unprompted rewrite Rule 69 prohibits, in a 34,000-line page whose layout is not to be changed without approval (CLAUDE.md rule 9).
2. **A precondition is not proven.** The relay's labels for a game IN PROGRESS (`H1`, `H2`, `OT`) are proven on five real captured events and on synthetic overtimes, not on the deployed route: nothing was live when `cbb-live-verify.yml` ran at 02:00 ET (`v2-live-labels` was vacuous). A client built against an unproven live label is Rule 61 (end-to-end before done) violated in advance. Prove it first: dispatch `cbb-live-verify.yml` between 7 and 11 PM ET and read `v2-live-labels`. **Partly proven since:** on 2026-12-02 at 16:31Z the deployed relay's `v2-live-labels` read `2 live: H1` (run 46926243994, `outbox/cbb-live-verify-20261202T163130Z.json`), so the first-half label is observed live; `H2` and `OT` are still proven only on captured events and synthetic overtimes.

## Vendor terms (read 2026-12-02: https://collegebasketballdata.com/terms, "Effective date: August 12, 2026"; the page can change, its section 13 says so)

The owner asked for collegebasketballdata.com to be read. What it says, and what each line changes here:

- Section 2: "You may not give third parties direct or programmatic access to your key or to stored raw API responses." Section 5: "You may not: ... operate a raw feed, public database mirror, proxy, substitute API, or substantially equivalent data service; ... give customers direct or programmatic access to stored raw API responses; expose, transfer, publish, or embed an API key in public or client-side code". **So this step does not call `/cbbd/*` from the page, and the page never holds the admin bearer.** The route was made admin-bearer-only on 2026-12-02 (`src/index.js`, the `/cbbd/` block; check `scripts/check-cbbd-proxy.mjs` R25) and a browser that asks it gets a 401.
- Section 4 allows "privately cache, store, normalize, and retain API responses" and "display reasonable portions of factual API Data as part of a larger product", and defines Derived Outputs as outputs produced "rather than reproducing a substantial portion of the Raw Data". **If the page wants a CBBD value (an adjusted rating on a game row, say), the relay serves the ONE number for the ONE team as part of a board it already serves, small and purpose-built, not the 365-row ratings array or the 1,546-row teams array.** That is a design the owner approves in task 1 and a human reviews against the Terms first (Rule 45); this file does not decide it. The board that exists today, `GET /v2/games?sport=cbb`, is ESPN's data (`X-FIELD-Source: site.api.espn.com`), not CBBD's, and is not affected.
- Section 5, last bullet: "represent API Data as official data from the NCAA, a conference, a school, a league, or another third party." Nothing on the page may label CBBD values as the NCAA's or a school's. Section 8: the Terms grant no rights to team names, logos or player likenesses; the page's existing handling of those is unchanged by this and is not assessed here.
- Section 6, attribution: "Attribution is appreciated but not required. When practical, we recommend 'Data provided by CollegeBasketballData.com.'" If task 2 shows any CBBD-sourced value, show that line where it is shown.
- Section 3: CFBD and CBBD "count against the same shared quota pool". Anything this step adds that reads the vendor must go through the relay's cache and limiter (`src/cbbd.js`), never a new fetch helper (Rule 78).
- NOT DECIDED, for human review (Rule 45): whether the route's earlier public form was within these Terms, and whether the admin-bearer route that the owner's own workflows read is "private caching" under section 4. The vendor's published contact for questions is section 14: admin@collegefootballdata.com. Update 2026-12-03: the owner has since accepted under Rule 45, for all three questions; see the update in "Owner's choice, and what was measured after it" below and `outbox/cbbd-terms-read-20261202.md` ("The owner's decision on file").

## field-tonight (the owner's "relay to go out to tonight", measured 2026-12-02 at 17:10Z; read-only, nothing there was changed)

The owner said CBBD data "will get used in the relay to go out to tonight"; `tonight` is the repository `jeffunglesbee-create/field-tonight` (a separate public site, https://field-tonight.jeffunglesbee.workers.dev), not the time of day (the first answer to that message read it as the time of day; the owner then said which it is). What it is today, read at `dd2dee74`:

- It reads the relay on pull only. Its slate is `/context/date/<date>` (`src/Program.fs:18`); `/v2/games?sport=<key>` is only a live overlay for sports it already models (`src/LiveScore.fs`, `liveSportKey`). It never calls `/cbbd` (it cannot: the route needs the admin bearer, and a public page must never hold one).
- **Today's page has 33 cards and none is college basketball** (`outbox/tonight-slate-probe-latest.json`, 2026-12-02 15:11Z: NBA 11, MLS 9, EPL 8, NHL 3, La Liga 2). It has no college basketball at all: no `Sport` case (`src/Desk.fs:222`), no `liveSportKey` entry, and no team colours (`src/TeamColours.fs` holds 1,378 `NCAAF` rows and none for basketball).
- The relay does not serve cbb on `/context/date`: `src/seed-manifest.js` excludes it, "UNBLOCKED WHEN the client has a cbb section that wants date pages: thread espnQuery through the walkers first" (a `src` change with its own check, then the `LEAGUES` row, then a backfill by date). `/v2/games?sport=cbb` carries 71 games for 2026-12-02 (ESPN's Division I group) against 7 on ESPN's default board (`cbb-live-verify` run `46926243994`, `v2-query-discriminates`).

**What a new sport costs in that repository, MEASURED in a throwaway copy (nothing committed; the repository is read-only from this session):** adding `| CBB` to the `Sport` union and compiling with `dotnet build` gives exactly **2 errors**, both FS0025 incomplete matches: `src/Desk.fs:381` (`sportMeta`: label, home-away convention, soccer or not, modelled or not) and `src/Scout.fs:309` (Scout's Pick's tournament gate: whether a college-basketball game is an embedded tournament, as for the NBA and college football, or a plain league fixture). With those two plus the `allSports` list and `liveSportKey -> Some "cbb"`, it builds with 0 errors and 0 warnings (22 s), Fable compiles it (24 s) and the suite holds **892 of 892** checks. The values I typed to make it compile (`AwayAtHome`, "embedded") are placeholders of mine, not decisions; they are the owner's, and Scout's Pick's rules decide the second.

**The decision this leaves for the owner (nothing here is built until it is made):**

| option | what goes out tonight | what it takes (estimates; the basis is said) |
|---|---|---|
| A | nothing: the page stays at 33 cards, no CBBD value anywhere | nothing; compliant as it stands |
| B | college basketball cards on the page from ESPN's data, no CBBD value | 4 edits in field-tonight (measured) plus colours (a one-line registry mapping to the `NCAAF` rows is one option, its coverage unmeasured) plus the slate source: seed cbb on the relay (a relay change and deploy, about 1 hour end to end by today's measured gates and deploy) or read `/v2/games?sport=cbb` from the page (a new slate path). And a product question first: all 71 games (the page would go from 33 to 104 cards), the ranked ones, or the featured 7. About 3 to 5 hours, mostly the decisions |
| C | B plus one CBBD value per card (an adjusted rating, say), with "Data provided by CollegeBasketballData.com." | B, plus a probe of how well ESPN's team names join CBBD's (unmeasured, about 15 minutes on a runner), a relay field and its contract, the decoder and card in field-tonight, and the Rule 45 question above answered by the owner. Not tonight |

### Owner's choice, and what was measured after it (2026-12-02, 17:27 to 17:32Z)

The owner chose **option C** (cards from ESPN's data plus a CBBD value on each side) "for major and mid-major conferences", in these words: "C, for major and mid-major conferences. No one's in trouble for anything, but we do need to get CBBD (source) up and running, what would you like to see for cbb (sport)?" That is recorded as the owner's decision to show CBBD values on a public board. It carries no legal assessment from this repository: the three Rule 45 questions in `outbox/cbbd-terms-read-20261202.md` are as they were. Update 2026-12-03: the owner's later words, "Already accepted attribution per rule 45" (02:40Z), and their "Yes" (12:09Z) to the question whether "accepted" was meant to cover all three questions, are recorded in that document's "The owner's decision on file". The questions themselves are unchanged and unassessed here (no legal assessment, Rule 45); row C's condition, "the Rule 45 question above answered by the owner", now has the owner's acceptance on file for each of the three.

Measured by `cbb-board-probe.yml` (runs `46933367662`, `46933641443`, `46933669063`; artifacts `outbox/cbb-board-probe-20261202T172735Z.json` and `T173226Z`), ESPN's Division I board of 2026-12-02 against the vendor's season-2027 tables, read through the deployed relay:

- **The join key is ESPN's team id.** ESPN `team.id` equals the vendor's `sourceId` for **134 of 142 sides, 0 ambiguous**; `displayName` also joins 134, `shortDisplayName` and `abbreviation` 132. The 8 sides left are not Division I (Bob Jones, Piedmont, Penn State York, Penn State Scranton, Trinity College of Jacksonville, Randall, Haskell, Eastern Oregon): the vendor's table holds the 365 Division I teams. All 365 ratings rows have a team row and the reverse. The board carries no team id per side today (`{ name, abbr, score, curatedRank }`), so the id join needs `teamId` added to each side, for `cbb` only, as `curatedRank` is.
- **What the vendor gives per team:** `school, mascot, abbreviation, displayName, shortDisplayName, primaryColor, secondaryColor, conference, logos` on `/teams`; `offensiveRating, defensiveRating, netRating, rankings {offense, defense, net}` and `conference` on `/ratings/adjusted`. The vendor ranks the teams itself, so a rank is forwarded as sent and nothing is computed (Rule 47). Logos are not used (the Terms, section 8, grant no rights to them).
- **The vendor names 34 conferences and ranks none of them as major or mid-major**, so the list is one the owner declares. Games of 2026-12-02 (71), with a side in the list / both sides in it / neither: the six majors (ACC, Big 12, Big East, Big Ten, Pac-12, SEC) **19 / 9 / 52**; those six plus A-10, American, Mountain West, WCC and MVC **37 / 14 / 34**; those six plus ten mid-majors (American, A-10, Mountain West, WCC, MVC, CUSA, Sun Belt, MAC, CAA, Big West) **53 / 26 / 18**. The relay forwards the vendor's conference name; the list lives in the page.

## What is already known (probed 2026-12-02 against jubilant-bassoon `main` `5544872`; every line number is a hypothesis until re-probed, Rule 72)

```
grep -n "FIELD_V2_SOURCES\s*=\|V2_PERIOD_PREFIX\s*=\|function injectV2SportSection\|function mapV2ToESPN" src/legacy/field.js
  -> 15626 FIELD_V2_SOURCES, 15669 V2_PERIOD_PREFIX, 15992 mapV2ToESPN, 16218 injectV2SportSection; the per-sport calls are at 16564 to 16639 (`if (FIELD_V2_SOURCES.nba) injectV2SportSection('nba', 'NBA')`)
```

- `src/legacy/field.js` is the ONLY JS edit target (the pre-commit hook syncs it into `index.html`; editing the script block of `index.html` is blocked). SW_VERSION in `index.html` and `sw.js` must match and be bumped on a deploy-triggering commit. `node smoke.js index.html` must show 0 failed.
- `V2_PERIOD_PREFIX` builds a label from a prefix and a period number (`nba:'Q'`), which gives `H3` for a first overtime of a two-half sport. The relay already sends the right label in `periodLabel` (`H1`, `H2`, `OT`, `OT2`, `F`, `NS`): read that, do not rebuild it (Rule 60: the relay owns the contract; a client-side relabel is a band-aid, Rule 64).
- `mapV2ToESPN` reads only `state === 'final'` as finished; this board says `'post'` for a final, as WNBA, NFL and CFB do. How it treats those is the thing to read first.
- `fg.home.curatedRank` / `fg.away.curatedRank` are already read into `homeCuratedRank` / `awayCuratedRank` (`isFeaturedTierGame`). `curatedRank` is a number (1 to 25 ranked, 99 unranked) or null, never absent on this board.
- The client already has its own direct-ESPN `NCAA Basketball` row with `periodPrefix: "H"` and no `groups=` query: it shows ESPN's DEFAULT (featured) board, the subset the relay measured at 11 of 66 events on 2026-12-01. Whether the new section replaces it or sits beside it is the owner's call.
- field-laboratory: `src/LiveFeed.fs` has no cbb. Its own rule (CLAUDE.md, "Probe-first") is that `npm run build` is `dotnet fable ... && node scripts/build-site.mjs` and only the whole of it proves the page: a half-run reads a stale build as the source.

## Tasks (each is a numbered task with its own artifact, Rules 87 and 89)

0. **Probe block, first.** The grep above; `curl -s "$RELAY/v2/games?sport=cbb&date=$(date +%F)"` through `probe_relay_route` or a runner; the client's `mapV2ToESPN` read; write what differs from this document back into it.
1. **Owner input (a question, not a task to guess):** where does college basketball appear, and which games (all, ranked only, today's slate)? And does the page want any value that only CBBD has (a rating, a ranking), which would be the small purpose-built answer under "Vendor terms" above and not a call to `/cbbd/*`? Record the answer in this file before any code.
2. **Client:** `FIELD_V2_SOURCES.cbb`, an `injectV2SportSection('cbb', ...)` call placed by the answer to 1, the label read from `periodLabel`, `'post'` handled as a final, smoke assertions for each, SW_VERSION bumped in both files. Artifact: `node smoke.js index.html` with 0 failed and the new assertions named, and a commit diff naming exactly these hunks.
3. **Lab:** the typed feed in `LiveFeed.fs` if the page needs it (LAB-FIRST-A), then the WHOLE `npm run build`. Artifact: the page rendering the case, read from the fresh build (the stale-build lesson in the lab's CLAUDE.md).
4. **End to end (Rule 61, and the client's Rule 90 for anything visual):** the CI-as-proxy Playwright pattern against the deployed page while a game is live: screenshots and a boolean manifest (`cbbSectionPresent`, `liveLabelsMatch`, `rankShown`), committed to `outbox/`.
5. **Outbox manifest last:** commits, deploy run ids, the artifact paths.

## Done condition

The deployed page shows college basketball as the owner specified, a live game's period reads `H1`, `H2` or `OT` as the relay sent it, a final reads as a final, and `outbox/` holds the manifest from task 4 with every boolean true.

## Blocked by / unblocked when

Blocked by: the owner's answer to task 1; and `v2-live-labels` non-vacuous for `H2` and `OT` on the deployed relay (`H1` observed 2026-12-02 16:31Z; tonight, 7 to 11 PM ET, is when second halves and overtimes are on). Unblocked when both are on file here.

## Built after the owner's go (2026-12-02, about 17:35Z onward)

**Owner, verbatim:** "2, seed into /context/date on the relay, go. Push access to field-tonight is approved." (option C, conference set 2: ACC, Big 12, Big East, Big Ten, Pac-12, SEC and A-10, American, Mountain West, WCC, MVC; a game is drawn when EITHER side's conference is in the list.)

**What was built.** Relay (`outbox/cc-session-2026-12-02-cbb-board-values-and-archive.md`): `teamId` per cbb side; the vendor's conference, net rating and net rank per side with the `cbbd` envelope and the credit line (`GET /v2/games?sport=cbb`); the board never waits on the vendor beyond 3 s; cbb rows in their own table `cbb_games`, written by `seedCbbArchive` each journalism tick and served on `GET /context/date/<day>?include=cbb`; the live verifier judges all of it (commits `5c7bd3c0`, `a6a8e17e`, `30370b0f`, `5cf6d438`, `95ed7930`). field-tonight (`outbox/cc-session-2026-12-02-cbb.md` there): `Sport.CBB`, the conference filter, the values line on each card, the credit line, and the slate request with `?include=cbb`.

**What changed from the plan in this document, with the measurement.** The plan said "seed into /context/date", read as: write the cbb rows into the archive's `regular_season_games` table. A first build did that and an adversarial review measured the result: college rows reached every reader that takes a day's rows with no sport filter (a college blowout became the Phase 3 headline, Night Stars went from 1 game to 31, the morning recap was 16 of 16 college, the dead-hour backfills read every row of a date and call the model). Its rows are now in a table of their own and `/context/date` serves them only to a caller that asks. If the owner wants them in the default response, the change is one line (`includeCbb`) once the other consumers model CBB.

**Deferred, each with its own CC-CMD (Rule 87.4):** field-tonight `docs/CC-CMD-2026-12-02-cbb-team-colours.md` (ESPN's own `team.color`, forwarded by the relay) and `docs/CC-CMD-2026-12-02-cbb-attention-and-comeback.md` (the live close-game rule and the margin words). Tasks 2 and 3 above (jubilant-bassoon, field-laboratory) remain OPEN and are not what the owner asked for.

**Premise corrections found by building:** `STATUS_SCHEDULED` events DO appear on the board (71 on 2026-12-02: `outbox/cbb-source-probe-20261202T153420Z.json` `espnStatusStateByName`), which the adapter's comment had recorded as never seen; the unmeasured `NS` claim in CONTRACTS now has real evidence to be checked against on the first deployed board.

**Rule 45:** whether three numbers per team are "reasonable portions" under the vendor's Terms of Use section 4 is for a human; nothing here is a legal verdict. Update 2026-12-03: the owner has accepted under Rule 45, for all three questions (`outbox/cbbd-terms-read-20261202.md`, "The owner's decision on file"); this repository still makes no legal assessment.

## Update 2026-12-03 (BUILD-ON-A; `docs/CC-CMD-2026-12-03-cross-sport-relay-plan.md` item 3)

The field-tonight plan lists "forward `offensiveRating`, `defensiveRating`, `tempo` from `/ratings/adjusted` on `/v2/games?sport=cbb`" as remaining. Measured against this file and the six `outbox/cbb-source-probe-20261202T*.json` artifacts: the board already forwards conference, net rating and net rank per side; `/ratings/adjusted` rows carry `season, teamId, team, conference, offensiveRating, defensiveRating, netRating, rankings` and **no `tempo`** (whether another endpoint carries pace is unverified). Forwarding offense and defense ratings goes beyond the three numbers the owner's Rule 45 acceptance names; it is the owner's decision (Terms section 4), recorded as Decision 3 there. Nothing built.

## Update 2026-12-12 (BUILD-ON-A; the owner asked for CBBD and CFBD to be made completely private; findings only, no decision taken)

Session doc: `outbox/cc-session-2026-12-12-cbbd-key-checks.md`. Read from source at `231aea2`; nothing here changed the route.

- `/cbbd/*` already answers 401 `cbbd-unauthorized` without the admin bearer, before the allow-list, the cache or the vendor (`src/index.js:18281`); CFBD has no route. The last runner reading of the 401 on the deployed relay is `outbox/cbb-live-verify-20261207T012654Z.json` (`cbbd-refuses-anonymous`); not re-read on 2026-12-12.
- The board does not use the route (`cbbdRows` calls `cbbdServe(..., env, {})`, `src/cbbd.js:408`); the public vendor-derived values are the `/v2/games` overlays, ruled in by the owner on 2026-12-02 (cbb) and 2026-12-03 (cfb).
- The route's bearer `FIELD_MCP_SECRET` is held by 19 relay workflows (3 read `/cbbd`) and gates the MCP OAuth and the admin routes: its blast radius is larger than this route's. Bearer-authenticated 200s carry `Cache-Control: public, max-age=N` (`src/cbbd.js:225`, pinned in six places of `scripts/check-cbbd-proxy.mjs`); not measured as a leak.
- The key's value is in none of the five repositories' git history, and the vendor accepts it (run 48919976872: 5 of 5 repositories, 25,779 commits, 0 hits; `/info` 200). Covers git history only; the open codex incident `exposed-pat-pre-rule80-history` (a repo-and-workflow-scope PAT, rotation unconfirmed) is outside it and outranks any change to the route.
- **Waiting on the owner (nothing is built, none of it is deferred work):** (1) whether that PAT was rotated; (2) option A (remove `/cbbd/*`, with a metadata-only bearer endpoint for the cache and limiter proofs) or leave it, and if left, `private, no-store` on its 200s; (3) at cache expiry, a visibly stale value or a named failure, which gates a forced-refresh warm-up so the public board never calls the vendor. Option B (stripping CORS) was analysed and changes who can read nothing: the 401 comes first.

## Ruling 2026-12-12 (owner): leave `/cbbd/*` as it is

Asked to choose between option A (remove `/cbbd/*`), option B (keep it, strip CORS) and leaving it, the owner answered, in their words: "Out of a, b, and leave, the choice is leave". So:

- Option A and option B are not to be built. `/cbbd/*` stays bearer-only, with its allow-list, its CORS `*` and its pins R1f, R2d and R25 in `scripts/check-cbbd-proxy.mjs` as they are. Nothing may undo or work around this ruling (BUILD-ON-A).
- **Not covered by the ruling, and not built:** the `Cache-Control: public, max-age=N` to `private, no-store` change on the route's 200s. It was put as a conditional ("if left") recommendation, not as one of the three choices, and the owner's answer does not mention it. It changes behaviour that six pins assert, so it waits for its own answer.
- Still open: (1) whether the exposed PAT of codex incident `exposed-pat-pre-rule80-history` was rotated; (3) whether a cache expiry serves a visibly stale value or a named failure, which gates the cron warm-up.

## Order 2026-12-12 (owner, later the same night): delete the `/cbbd/*` route — SUPERSEDES the ruling above

After the "leave" ruling the owner wrote "Remove A as well". Asked whether that meant deleting the route, they chose, in the form's words, "Delete the /cbbd/* route (Recommended only if you now want A)". That is a direct owner order naming the route, the exception relay `CLAUDE.md` allows to "Do NOT remove or rename existing routes". BUILD-ON-A: the earlier ruling is not worked around; it is replaced by a later answer from the same person, and this section says so.

The owner also stated, in the same turn, their reading of the vendor's Terms of Use: "CBBD Terms §2 & §5 ban public raw proxies/mirrors, while §4 explicitly allows private server-side caching/normalization and displaying portions of factual data inside a larger product." Recorded as the owner's reading. It is not this repository's legal assessment (Rule 45), and nothing here depends on it being right: it is the reason the owner gave for removing the raw route and keeping the private cache.

**Done (commit and run ids in `outbox/cc-session-2026-12-12-cbbd-route-deleted.md`):**
- The `/cbbd/` route block is deleted from `src/index.js` and its entry from `src/route-provenance.js` (190 routes, was 191); `outbox/provenance-census-latest.json` and `outbox/provenance-view.html` regenerated, as for `/bdl`. A request to `/cbbd/*` now reaches the `/nba/*` catch-all: 403, `Path not allowed`, `X-RELAY-Error: path-not-whitelisted`.
- Kept, and still pinned: the key, the KV cache, the limiter (`CBBD_RATE`), the fail-closed answers, the allow-list `CBBD_ROUTES`, `cbbdUrl`, `cbbdServe`, `cbbdBoard` and the board's `cbbd` values on `GET /v2/games?sport=cbb`; CFBD's board through the same `cbbdServe`. The `cors0` parameter and the `EXPOSE` list of `cbbdServe` are kept with their pins because every caller now passes `{}` and a mutant dropping them must stay caught; whether to delete them is a separate, unasked change.
- `scripts/check-cbbd-proxy.mjs` now asserts the route is gone (R26, R26b, R26c: 11 cases through the real worker) and drives the kept path directly (`serveDirect`); R25 (the bearer gate) is deleted with the route. `scripts/cbb-live-verify.mjs` asserts the same on the deployed relay (`cbbd-route-gone-admin`, `cbbd-route-gone-anonymous`).
- Retired, because their only subject was the route: `scripts/cbbd-limiter-verify.mjs`, `scripts/mutate-cbbd-limiter-verify.mjs`, `.github/workflows/cbbd-limiter-verify.yml` (a live burst against `/cbbd/scoreboard`) and `scripts/cbb-board-probe.mjs`, `.github/workflows/cbb-board-probe.yml` (read `/cbbd/teams|ratings|conferences` through the relay; `cbb-source-probe.yml` reads the vendor directly). Their records in `outbox/` stay as recorded.

**Consequences, stated plainly:**
- The limiter's live proof (30 simultaneous cold reads, measured loose on 2026-12-02: 23 reached the vendor, 7 refused) and the cache's live proof can no longer be re-run through a URL. The limiter and cache are still asserted by `check-cbbd-proxy.mjs` over stubs, which is the part that was always pinned; the measured-loose finding is unchanged and no longer re-measurable.
- The metadata-only bearer endpoint named in decision 2 as the replacement for those proofs was NOT built. Nobody asked for it after the order was given.
- The `Cache-Control: public, max-age` to `private, no-store` question is moot: the only response it applied to is gone.

**Still open (unchanged by this order):** (1) whether the exposed PAT of codex incident `exposed-pat-pre-rule80-history` was rotated; (3) whether a cache expiry serves a visibly stale value or a named failure, which gates a forced-refresh warm-up.

## Update 2026-12-12, 07:15Z (BUILD-ON-A; the scheduled re-read of `v2-archive-seeded` for 2026-12-11; findings only, nothing built, no decision taken)

**Read.** `cbb-live-verify.yml` run 48944997743 (dispatch, `date=2026-12-11`, 07:04Z) ended red on `v2-archive-seeded` alone: "17 CBB row(s) ... 8 finished game(s) whose row has no score". At 04:25Z to 04:31Z it was 5, so three more games finished in between and none of the five was scored. The check names its first five ids and the artifact keeps no response bodies, so the rows were read from the archive itself: `SELECT ... FROM cbb_games WHERE date = '2026-12-11'` on ARCHIVE_DB (read-only, Cloudflare MCP, 07:08Z).

**What the rows say (17 rows).**
- 9 scored: tips 17:00Z (2), 00:00Z (6), 00:30Z (1). Their `finalized_at` is 1.75 to 2.5 hours after tip, on 15-minute ticks; the last is `2026-12-12 02:30:26`.
- 8 unscored: tips 01:00Z (Purdue-Tennessee 401906856, Memphis-Grand Canyon 401911402, Colorado St-Wyoming 401924923), 01:30Z (Kansas St-Wichita St 401909803), 02:30Z (San Diego-Prairie View 401917566, Oregon St-Lamar 401925016), 03:00Z (San Diego St-Montana St 401925883, UC Irvine-Northern Iowa 401927391).
- Of the rows dated 12-05 through 12-12 (the range read), none has a `finalized_at` after `2026-12-12 02:30:26`; 12-12's 102 rows are all unscored and their games start at 17:00Z or later. Dates after 12-12 were not read.
- The same shape on earlier nights. `MAX(finalized_at)` per `date` for 12-05 through 12-10 is, every night, `10:00:24` to `10:00:28` of the next day. On 12-09 and 12-10 every game tipping at 01:00Z or later (19 rows and 8 rows, listed in full) is stamped `10:00:24` (12-09) or `10:00:26` (12-10), 5.0 to 9.0 hours after tip.

**Premises, and the one command that tried to refute each (Rule 100).**
| premise | what it was tried against | result |
|---|---|---|
| it is lag, a few ticks late | the rows above: no finalisation after 02:30:26 although games tipping 01:00Z were over by about 03:15Z | refuted: the five earliest unscored games had been over for hours at 04:25Z and were still unscored at 07:05Z |
| it began with tonight's `/cbbd` deletion | the same query on 12-09 and 12-10, before the deletion | refuted: the same 10:00 stamps; and `git diff 231aea2ba..HEAD -- src` touched no archive line (session doc `outbox/cc-session-2026-12-12-cbbd-route-deleted.md`, Open 1) |
| other sports share the gap | `regular_season_games`, `MAX(finalized_at)` per sport and day | NOT established either way, and not claimed. For 12-10 the latest stamp of NBA, NHL and NFL is a 10:00 morning one (so at least one row each was finalised then; the rows were not listed), soccer rows of 12-11 are stamped 21:30 to 22:00 (live), and at 07:07Z one NBA row (the Cup final, tip 01:00Z) and three NHL rows (tips 00:00Z, 00:00Z, 03:00Z) of 12-11 had no score. The same shape, unexamined |
| the seeder runs every tick (the comment at `src/index.js:9178`, "Per tick it costs three cached ESPN reads", and this CC-CMD's earlier text) | the read below | refuted: it runs every live-hours tick |

**Mechanism, read from `src/index.js` at HEAD (the rows above are the run-time evidence; the gate was not mutated to prove it).**
- `seedCbbArchive` has one call site, line 9182, inside `handleJournalismCycle`, after the live-hours gate `const isLiveHours = hour >= 10 || hour <= 2;` (line 8537, UTC).
- For UTC hours 3 to 9 the function enters the dead-hours block (backfills and sweeps), and every path of that block returns (lines 8783, 8785, 8804, 8807) before it reaches the CBB step. The last live tick of a night is 02:45 (an NHL final is stamped `02:45:25`); the first after it is 10:00.
- `seedAflwArchive` (line 9172) sits in the same place. That is a code read; no AFLW game was looked at.

**The ruling this must not undo.** `docs/CC-CMD-2026-07-16-dead-hours-bypass.md`, CONTEXT: the `isLiveHours` gate "is deliberate, pre-existing, correct behavior - not a bug", and editing it "would be a real, permanent behavior change requiring its own separately-scoped review". No option below edits the gate or its call site.

**What it means.** A game tipping at 01:00Z (8 pm ET) or later goes final about 03:00Z or later and has no score in the archive until 10:00Z (5 to 6 am ET). `v2-archive-seeded` ("every finished game is scored") is a true positive against the wording "each tick", and it will be red every night for the late games between about 03:00Z and 10:00Z. The unscored NBA and NHL rows of the same night (premises table) have the same shape and are not this CC-CMD's subject: options (a) and (b) as written reach the CBB seeder only, and nobody has yet read how the main archive's morning pass is scheduled. How field-tonight shows a played-but-unscored game overnight was not re-read here; the owner's 2026-12-11 ruling "B + C" on how an unscored final reads is the nearest open item (HANDOFF, `field-tonight-notscored-on-read-estimate`).

**Options for the owner, none built.**
- (a) Call `seedCbbArchive` from the dead-hours block as well. It edits the gate's block, so it needs the separately-scoped review the 07-16 CC-CMD names.
- (b) Decouple it: call it from the `*/15` entry of `scheduled()`, outside `handleJournalismCycle`, so the journalism gate stays exactly as it is and the seeder runs every 15 minutes. This is the one I would recommend in principle: the seeder is not journalism and sits in that cycle only because the cycle was convenient. `scheduled()`'s structure, the time budget of a 15-minute tick and what else it already does were NOT read for this entry; reading them is task 0 of whoever builds it.
- (c) Change the words, not the behaviour: finals for tips at 01:00Z and later are scored at 10:00Z; the comment at line 9178 and this CC-CMD say "live-hours ticks"; the verifier is read for a date only after 10:30Z the next day.

**Unblocked when** the owner chooses (a), (b) or (c). **Verify (Rule 89), for the first night after a change:** `SELECT espn_event_id, start_time, finalized_at FROM cbb_games WHERE date = '<day>' AND start_time >= '<day+1>T01:00Z'` on ARCHIVE_DB shows every `finalized_at` earlier than `<day+1> 10:00:00` (under (c): all `10:00:2x`, which is today's behaviour), and `cbb-live-verify.yml` with `date=<day>`, dispatched at 06:00Z the next day, reads `v2-archive-seeded` PASS (under (c): dispatched after 10:30Z).

**Predicted, and scheduled.** If this reading is right, the eight rows get `finalized_at` of the form `2026-12-12 10:00:2x` and `v2-archive-seeded` for 2026-12-11 passes after that tick. A one-time re-read is scheduled for about 10:25Z; its result is appended here.

**Result of the re-read, 2026-12-12 10:26Z: the prediction held.** The same `SELECT` on `cbb_games` for `2026-12-11` now returns 17 rows, all scored. The nine that were scored at 07:08Z are unchanged (last stamp `2026-12-12 02:30:26`). The eight that were not (401906856, 401911402, 401924923, 401909803, 401917566, 401925016, 401925883, 401927391) all carry `finalized_at` `2026-12-12 10:00:26`, the same second as the 12-10 late rows (`2026-12-11 10:00:26`): one tick, the first live-hours tick after the dead hours. `cbb-live-verify.yml` run 48963089799 (dispatch, `date=2026-12-11`, 10:25Z, success) read 15 of 15 checks green; `v2-archive-seeded`: "17 CBB row(s) ... for 17 game(s) ESPN played: no game missing, no stray row, none held twice, every finished game scored" (`outbox/cbb-live-verify-20261212T102623Z.json`). What this settles: the gap is the dead-hours window (about 03:00Z to 09:59Z) and it closes at 10:00Z, which is what the mechanism predicts and a lag of a few ticks does not. What it does not settle: it is consistent with the gate being the cause, and it is not a proof of it, since another path that also ran first at 10:00 would stamp the same second; the gate was never mutated. The owner's choice of (a), (b) or (c) is still open and nothing was built.

## 2026-12-12 pointer: the board's vendor block carries every `/ratings/adjusted` field

The owner's order of 2026-12-12 ("every field in /ratings/adjusted and the CFBD ratings files. we want it all.") added `side.cbbd.adjusted` to the board, additive, beside the flat keys this file describes. Contract, premises and done condition: `docs/CC-CMD-2026-12-12-vendor-ratings-all-fields.md`. This file's text stays as recorded.

**2026-12-12, 21:59Z and 22:05Z: `v2-archive-seeded` measured again, on the new deploy (nothing built; the owner's choice of (a), (b) or (c) is still open).** `cbb-live-verify` on the default day (2026-12-12), runs 49031497330 and 49032131602, was red on that check alone: 4 finished games without a score at 21:59Z (401926871, 401926071, 401925869, 401920882) and 2 different ones at 22:05Z (401906811, 401918061), the first four scored by then. On the finished day 2026-12-11 the same check passes on the same deploy (run 49031657950: 17 rows for 17 games, every finished game scored). `src/cbb-archive.js` imports nothing from the modules the 2026-12-12 ratings change touched (grep: no `cbbd`, `cfbd` or `plainRow` in it), and `v2-cbbd-all-fields` passed in all three runs. This is the same-day case the section above describes, seen on an evening slate; it is not a defect of the ratings change.
