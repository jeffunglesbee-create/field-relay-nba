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
- Gate sweep before the push, **incomplete**: every single-command `node|bash|sh scripts/` line in `deploy.yml` and `guards.yml` except `distribute-relay-secret.sh` (255 of 258 exit 0), and the eight break suites naming a changed file. It left out every step that chains commands, including the staged-claim gate that then failed the deploy (below).

## What is true of the data

- A goal or a red card carries no team side: the contract's field table did not ask for one.
- ESPN's soccer pre-game leaders repeat a category ("goals" and "goalsLeaders", the same content). Served as sent.
- College football events carry no `details` list, so `scoring` is null there and its group `unavailable`.

## Integration state (Rule 65)

- **Contract:** `GET /v2/gio?sport=&date=&event=`, fields above; cache behaviour unchanged.
- **Consumers:** field-laboratory `scripts/gio-lib.mjs` mirrors them. field-tonight ignores them. jubilant-bassoon `prototype.html` reads none of them.
- **Deploy and live read:** not yet, at the time of this commit. Blocked by: the deploy. To read:
  `curl -s 'https://field-relay-nba.jeffunglesbee.workers.dev/v2/gio?sport=scochamp&date=2026-12-23&event=espn:401878501' | node -e 'const g=JSON.parse(require("fs").readFileSync(0,"utf8")); console.assert(g.status&&g.status.detail,"status"); console.log(JSON.stringify({status:g.status,situation:g.situation,scoring:g.scoring,scoreboard:g.scoreboard,leaders:g.competitors.home.teamLeaders,groups:[g.provenance.groups.status,g.provenance.groups.situation,g.provenance.groups.scoring]}))'`

## The deploy was blocked (added after the push)

- Deploy runs 51364360553 (the preview fix, `bbc7d5331`) and 51369687709 (`cbf2a7945`) failed on step 184, "a staged claim names a verifier that exists and runs". No step after it ran, so the Worker was not updated. The same gate was the one failure of Repo guards 51369687719.
- Cause: `0ee67956a` (the dead-hours recap) committed a live claim in `docs/CC-CMD-2026-07-16-dead-hours-bypass.md` with no verifier.
- Fix (`1cac5a810`): check 22 of `scripts/verify-staged-items.mjs` is that claim's verifier, and the claim now carries its tag. `scripts/mutate-staged-verdicts-dead-hours-recap.mjs`: 29 of 29 caught. The seven other verdict suites caught every mutation with the check count at 22. No Worker code changed.
- Gate sweep on `1cac5a810`, every `run` step of both workflows except the 38 that call outside this container: 236 distinct step scripts, 225 exit 0 with four running at once. Of the 11 others, 10 are in the post-deploy `verify` job and need a secret or the network (the confidence-gate one of the 10 passes under the runner's shell flags), and one long probe suite in the `deploy` job hit the 15-minute cap, then exited 0 run alone.
