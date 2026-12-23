# 2026-12-23 — step 2b: `/v2/gio` serves the live facts (relay)

Contract: field-laboratory `docs/GIO-GAMELINE-FIELD-CONTRACT-2026-12-22.md`, step 2b. Owner: step 2b "built and pushed by 19:30z in order to read a live soccer game and not wait until Saturday. Please expedite".

## What changed

- `src/gio-v1.js`: `status`, `situation`, `scoring`, `scoreboard` and `competitors.*.teamLeaders`; three provenance groups, `status`, `situation`, `scoring`. All from the same event and reader as step 2a (`scoreboardFacts`), so no new upstream request. `?_espn=off` leaves them null.
- Two group states used here: `not_applicable` (a situation outside play, goals before the start) and `empty` (the `scoring` group: asked, no goal and no red card). `empty` is in `provenance.groups` only, not in `provenance.sources`.
- `scripts/check-gio-v1.mjs`: rows F9 to F13 and mutations M176 to M194. Sixteen earlier mutations turn the new rows red too; their declared sets were widened.
- `scripts/v2-gio-soccer-live-verify.mjs` and its mutation script: new read check `live_facts_coherent`; the ESPN-off check covers the new fields; the board read must carry a status.
- `CONTRACTS.md`, the same text as the copy in jubilant-bassoon.

## Evidence (all before the push)

- `check-gio-v1.mjs`: F9 to F13 failed before the build, 191 rows pass after it; 194 of 194 mutations caught.
- 10,524 saved team events: 0 differences between what the GIO serves (step 2a and 2b fields) and the check's second reader of the event. Seen: goals on 4,586, red cards on 756, empty scoring on 234, team leaders on 5,080, scoreboard odds on 253, a situation on 3.
- The route run locally on the deployed slates and real ESPN (college football, NBA, Scottish Championship, Premier League; each also with ESPN off): field-tonight's compiled decoder reads all eight and all 10,524 assembled objects, and refuses a broken one.
- Live verifier: self-test passes, 194 of 194 mutations caught.
- Laboratory mirror: parity 227 of 227 cases, 128 of 128 mutations.
- Every plain `node|bash|sh scripts/` line in `deploy.yml` and `guards.yml` except `distribute-relay-secret.sh` (it writes to other repos): 255 of 258 exit 0 in a clean clone. The three: two need `RELAY_SHARED_SECRET`, one requires the folder to be named `field-relay-nba` and passes there. Of the break suites, the eight that name a changed file were run and pass; the others were not run for this change.

## What is true of the data

- A goal or a red card carries no team side: the contract's field table did not ask for one.
- ESPN's soccer pre-game leaders repeat a category ("goals" and "goalsLeaders", the same content). Served as sent.
- College football events carry no `details` list, so `scoring` is null there and its group `unavailable`.

## Integration state (Rule 65)

- **Contract:** `GET /v2/gio?sport=&date=&event=`, fields above; cache behaviour unchanged.
- **Consumers:** field-laboratory `scripts/gio-lib.mjs` mirrors them. field-tonight ignores them. jubilant-bassoon `prototype.html` reads none of them.
- **Deploy and live read:** not yet, at the time of this commit. Blocked by: the deploy. To read:
  `curl -s 'https://field-relay-nba.jeffunglesbee.workers.dev/v2/gio?sport=scochamp&date=2026-12-23&event=espn:401878501' | node -e 'const g=JSON.parse(require("fs").readFileSync(0,"utf8")); console.assert(g.status&&g.status.detail,"status"); console.log(JSON.stringify({status:g.status,situation:g.situation,scoring:g.scoring,scoreboard:g.scoreboard,leaders:g.competitors.home.teamLeaders,groups:[g.provenance.groups.status,g.provenance.groups.situation,g.provenance.groups.scoring]}))'`
