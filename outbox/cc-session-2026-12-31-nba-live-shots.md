# CC session 2026-12-31: `GET /nba/live/shots` and the page that reads it

**Scope:** field-relay-nba (the route), jubilant-bassoon (the contract copy), field-playground (the page's source), one claude.ai artifact.
**Asked by the owner:** "Before deciding, what's the earliest we could have nba shots live?" The answer given was the first tip of 2026-12-31,
SA at CHA, 18:00Z, ESPN event 401910226, if a compact relay route and a page were built. The owner then answered "Yes" to: "Do you authorize a
new relay route `/nba/live/shots` and its allow-list entry, so I can start the build now for tomorrow's 18:00Z game?"
**Earlier the same day:** `outbox/cc-session-2026-12-31-live-source-probe.md` (which sources are live at all).

## Why a route was needed

The reader is a claude.ai artifact page. A page there cannot fetch another host; it reads the relay through the FIELD Handoff connector's
`probe_relay_route`, which serves only allow-listed routes and cuts a reply at 12,000 characters (`src/index.js`, `MAX_BODY`). ESPN's NBA summary
through `/espn-summary` was 297,376 to 474,340 bytes on the four games read on 2026-12-31. The same reason produced `/nfl/live/plays` on 2026-12-22.

## HEAD progression (field-relay-nba `main`)

| commit | what |
|---|---|
| `dc03c86` | start (another session's docs commit) |
| `3f5a855` | `feat: GET /nba/live/shots, every field goal attempt of one NBA game, compact` |
| `2ba37aa` | `fix: the live source probe counts an unreadable wallclock as unread, not as time zero` |
| `7a4de8a` | merge of `origin/main` (one outbox artifact pushed by CI meanwhile); pushed 04:55Z |

### `3f5a855`, the route

- `src/nba-live-shots.js` (new): `liveShotsFrom(summary, event, from, nowMs)`. One row per field goal attempt, in ESPN's array order.
  Row fields: `seq, period, clock, home, x, y, made, points, type, shooter`; `type` and `shooter` are indexes into `types` and `players`.
  A reply over 11,000 bytes is cut from the newest end with `more: true`.
- `src/index.js`: the import, the route `GET /nba/live/shots?event=<digits>&from=<0..9999>` directly after `/nfl/live/plays`, and
  `'/nba/live/shots'` in the `/mcp` handler's `ALLOWED_EXACT`. Upstream is the same 25 s cached ESPN summary `/espn-summary` reads
  (`relayFetch`, source label `espn-summary`). Nothing else in the fetch handler changed.
- `src/route-provenance.js`: regenerated (199 routes).
- `scripts/check-nba-live-shots.mjs`: 14 checks against three real pruned summaries, with ESPN's sentence as the second witness;
  `--mutate` 20 of 20 mutants caught, each anchor unique and applied.
- `scripts/check-nba-live-shots-route.mjs`: 9 checks through the real worker with `fetch` and `caches` stubbed; `--mutate` 9 of 9 caught.
- `.github/workflows/deploy.yml`: one step that runs both checks and both mutation modes before a deploy.
- `CONTRACTS.md`: the section `GET /nba/live/shots`.

### `2ba37aa`, a defect of mine from earlier the same day

`guards` was red on `main` from `fe8ce9d` (02:25Z) on one step of 126, "no aggregate launders an unknown into a number": my rewrite of
`scripts/probe-live-sources.mjs` took a latest wallclock with a reduce that turned an unparseable stamp into 0. I did not read the guards
result after that push. It stayed red through three later pushes, one of them another session's (`dc03c86`). The same step is in `deploy.yml`,
so this deploy would have stopped on it. Found by running deploy.yml's 205 pre-deploy steps locally before pushing.

## What was measured before the shape was fixed (2026-12-31, relay `/espn-summary`, events 401910220 final, 401910224 and 401910225 in play, 401910226 not started)

| premise | measurement |
|---|---|
| a shooting play is a field goal attempt | no: free throws are `shootingPlay` too, `pointsAttempted: 1`, with a placeholder coordinate. Field goals: 390 of 390 carry a real integer coordinate |
| `sequenceNumber` orders the plays | no: 9 inversions over three games. The array order is the order of play |
| the first participant is the shooter | 390 of 390 |
| where the basket is | x 25, y 0, in feet: the distance from that point is within 1.5 ft of the sentence's distance on 281 of 285 |
| the rows equal ESPN's box score | no, found while testing the page: 56 of 59 shooters equal; each of the other 3 has one more attempt in the rows, a missed `Heave Jump Shot` at the end of a period. A made heave was not seen |
| a game not started | no `plays` key; the route answers 200 with `shots: []` |

Sizes of the route's reply: 159 attempts 6,895 bytes (final), 131 attempts 5,755, 100 attempts 4,810, not started 505.

## The page

- claude.ai artifact "NBA live shots", slug `1f3f717c-e6a3-43af-b8cf-a567f5c44da8`, private to the owner. Declares the `mcp` capability for
  `FIELD Handoff` / `probe_relay_route` only.
- Source: field-playground `prototypes/nba-live-shots/index.html`, branch `claude/keen-einstein-bfpeu9`, commits `88db135` and `cffbfe0`.
- Reads `/v2/games?sport=nba&date=<Eastern date>` for yesterday, today and tomorrow (every 5 minutes) and
  `/nba/live/shots?event=<id>` for the chosen game (every 30 s, the platform's floor), following `more` with `from`.
- Draws both teams on one half court, basket at the top. Two fixed series colours (away blue, home orange), filled for a make and hollow for a
  miss; the pair was run through the dataviz palette validator in light and dark. A table view holds every attempt, including those not drawn.
- The tally counts the route's rows and says so when they include missed heaves, which the box score leaves out.
- Not built on the playground's existing court prototypes (`prototypes/nba_live_relay_pbr.html` and three others, found mid-session after I
  had told the owner none existed). Those are 3D pages that fetch the relay directly, which an artifact page cannot do.

## Verified, and how

Status when this was written (05:00Z): the route is pushed and its deploy (run 52904752155, started 04:55:29Z) is still running. The section
"After the deploy" at the end is added when it finishes.

- **The module and the route, before the push.** `node scripts/check-nba-live-shots.mjs` 14 of 14, `--mutate` 20 of 20 caught;
  `node scripts/check-nba-live-shots-route.mjs` 9 of 9, `--mutate` 9 of 9 caught.
- **deploy.yml's pre-deploy steps, run here before the push:** 205 run steps, each run once on a copy of the commit. 203 passed. Step 177
  ("no aggregate launders an unknown into a number") failed for the defect `2ba37aa` fixes and passes after it. Step 68 (absence-collapse
  ratchet) failed in the copies because it requires the checkout directory to be named `field-relay-nba`; it passes in the real checkout.
  Step 92 (child verdict, 61 of 61 mutants) had not finished when I pushed; it finished green three minutes later. No step uses a secret
  expression. Not run here: the wrangler deploy itself and the steps after it.
- **CONTRACTS.md identity.** The relay's push-triggered check (52904752122) failed: it read the client repo 30 s before the client push landed.
  The client's own check on `1d33b039` passed, and the relay check re-run by dispatch (52905094971) passed.
- **The page, in a browser here,** against a stand-in for `window.claude` that answers from `src/nba-live-shots.js` on the three real summaries
  and two captured `/v2/games` replies: 131 of 131 attempts drawn (in play), 158 of 159 (final; one from beyond half court is in the table
  only), a paged read of 60 + 60 + 39 rows, the not-started state, a refused route, and no connector. No console errors; no sideways scroll
  at 390 px. Coverage: three games, one browser (Chromium), two widths.
- **The page inside claude.ai, by the owner's screenshot (04:54Z, phone):** the game list is a real read of `/v2/games` through the connector
  (it shows "NY at UTAH, 9:00 PM, live"), and the shots read was refused with the page's own message that the route is not deployed yet.

## Not verified (STAGED), with what unblocks each

- **The deployed route.** Blocked by: the deploy run. Unblocked when: run 52904752155 succeeds. Verify:
  `curl -s "https://field-relay-nba.jeffunglesbee.workers.dev/nba/live/shots?event=401910224" | node -e 'const d=JSON.parse(require("fs").readFileSync(0,"utf8"));console.assert(Array.isArray(d.shots)&&d.shots.length===d.shotsInFeed&&d.fields.length===10,"shape");console.log(d.state,d.shotsInFeed)'`
  and `probe_relay_route` with `/nba/live/shots?event=401910224` must answer status 200 with `bodyBytes` under 12,000.
- **The page showing shots inside claude.ai.** Blocked by: the same deploy. Unblocked when: the owner reloads the page after it. What proves it:
  dots on the court and "N of N attempts drawn" under it.
- **A whole game followed live from tip-off.** Blocked by: no game starts before 2026-12-31 18:00Z (SA at CHA, event 401910226). What proves
  it: the page left open from before the tip shows attempts appearing without a reload.
- **Whether the 30 s watch keeps running inside claude.ai** over many minutes. Not observed; the one screenshot is a single moment.

## Residuals

- Which sideline ESPN's x axis puts on the left was not checked against video. The page says so.
- The owner's open decision from the earlier session doc stands: a non-ESPN live NBA reader (nba.com's CDN refuses the Worker).
- field-playground's work is on branch `claude/keen-einstein-bfpeu9`, not its `main`: that repo has no CLAUDE.md and the session was
  assigned that branch.

## After the deploy (added 05:40Z)

**Deploy run 52904752155:** success, 04:55:29Z to 05:36:44Z, on `7a4de8a`. Job `deploy` 247 steps, none failed, none skipped; job `verify` 19 steps, none failed.

**Done-condition probes, from this session's container against the deployed Worker, 05:37Z:**

| request | answer |
|---|---|
| `GET /nba/live/shots?event=401910224` | 200, 6,953 bytes, `x-field-proxy: relay-nba-live-shots`, `cache-control: public, max-age=25`, CORS `*` |
| `GET /nba/live/shots?event=401910226` (not started) | 200, 505 bytes, `state: "pre"`, `shots: []`, `latest: null` |
| `GET /nba/live/shots?event=abc` | 400 `{"error":"event must be a numeric ESPN game id"}` |
| `GET /nba/live/shots?event=401910224&from=abc` | 400 `{"error":"from must be a whole number from 0 to 9999"}` |
| `GET /nba/live/shots?event=401910224&from=100` | 200, 3,863 bytes |
| `POST /nba/live/shots?event=401910224` | 405 |
| `probe_relay_route` `/nba/live/shots?event=401910226` (the FIELD Handoff connector) | status 200, `bodyBytes` 505, the whole body |

**The deployed rows against ESPN's box score, all 6 games of 2026-12-30 (all final by then), read through `/espn-summary` in the same minute:**
rows 155 to 185 a game, every reply one page (`more: false`), 6,710 to 7,561 bytes, no row without a position or a shooter. Field goals and
three-pointers made and attempted, counted from the rows per team: 8 of 12 team lines equal the box score; the other 4 equal it once one
missed `Heave Jump Shot` is removed (NO, DET, PHX, HOU). No line differs otherwise. Coverage: 6 games, finished only.

**Still STAGED:** no game was in play after the deploy (the last final came before 05:37Z), so the route and the page are not yet seen on a
game in play. Next game: SA at CHA, 2026-12-31 18:00Z, event 401910226. The owner reloading the page is what shows shots inside claude.ai.
The page's heave note was updated to the six-game figure (artifact version `1798695471-3e80`).

## Owner's report (added 15:35Z)

The owner reloaded the page after the deploy and reported: "Dots appear on the court". That closes "the page showing shots inside claude.ai"
for a finished game: connector, relay route and drawing work end to end in the real app. It is the owner's words, not a capture; which game
and how many dots were not stated. `guards` on `380b933`, the first commit after the fix `2ba37aa`, completed success.

**Still STAGED, unchanged:** a game in play (first: SA at CHA, 18:00Z, event 401910226), and the 30 s refresh over many minutes.

## A game in play (added 2027-01-01 22:40Z)

**The owner's report:** "Shots appear without a reload", after watching the page during play. That closes the page following a game in
play and the refresh inside claude.ai. It is the owner's words, not a capture; which game and for how long were not stated.

**My own read of the deployed route, 2027-01-01 22:39Z, from this session's container:**

- One game in play, SA at WSH (event 401910235, `state: "in"`, "10:26 - 2nd Quarter"): 49 rows of 49, one page, 2,933 bytes. Field goals and
  three-pointers made and attempted counted from the rows equal ESPN's box score for both teams, read through `/espn-summary` in the same
  few seconds. `latest.wallclock` was 31 s before `servedAt`. Coverage: one game, one read.
- The 9 finished games of 2026-12-31 (events 401910226 to 401910234): 159 to 194 rows, every reply one page, 6,686 to 7,909 bytes.
- Over those 10 games, 20 team lines: 15 equal the box score; the other 5 equal it once their missed heaves are removed (one line had 3,
  four had 1). None differs otherwise. No made heave in any of the 16 games read over the two days.

**Nothing of this route is STAGED now.** Not measured: an overtime game, a reply that needs a second page (the largest seen is 7,909 bytes
of the 11,000 allowed), and which sideline ESPN's x axis puts on the left.

