# Session 2026-12-22 — `GET /nfl/live/plays`, the compact live NFL plays route (relay)

Repo: field-relay-nba. Owner's order, 2026-12-22: "Push to relay main" (the change is the route below; nothing else was authorized). Consumer: field-playground `prototypes/nfl-live-frankenstein-3d`. Covering CC-CMD: none existed for this route; the work is a prerequisite of the playground prototype, built on the owner's order above. Follow-up CC-CMD: `docs/CC-CMD-2026-12-22-nfl-epa-plays-duplicate-drive.md`.

## HEAD progression

`3c6a7080` (origin/main when work started; the checkout was on a `claude/*` branch 95 commits behind, so `main` was checked out and fast-forwarded) → `f512c216` (an unrelated bot commit, rebased onto) → **`c2b8a5ce`** `feat: GET /nfl/live/plays ...` → this docs commit. Branch: `main` throughout (`git branch --show-current` = main).

## Why

A claude.ai artifact cannot fetch another host (sandbox CSP); its only door to the relay is the FIELD Handoff connector's `probe_relay_route`, which cuts every reply at 12 KB. ESPN's NFL summary is 595 to 662 KB (measured 2026-12-22, 612 KB mid-game, 662 KB final), with the plays after the cut. This route serves the header and the newest plays only, trimmed under 11,000 bytes.

## What was built (one commit, `c2b8a5ce`)

- `src/nfl-live-plays.js` (new): `livePlaysFrom(summary, event, last, nowMs)`. A play ESPN lists in two drives is served once.
- `src/index.js`: the route (400 for a non-numeric `event` or a non-numeric `last`; an out-of-range `last` is clamped to 1..20, measured: `last=0` and `last=21` answer 200), `relayFetch` with `ESPN_SUMMARY_TTL` (25 s) like `/espn-summary`; `'/nfl/live/plays'` added to `probe_relay_route`'s `ALLOWED_EXACT`.
- `src/route-provenance.js` regenerated (197 routes), `CONTRACTS.md` section added (the jubilant-bassoon copy needs a sync only if a client reads the route; none does).
- `scripts/check-nfl-live-plays.mjs` (10 checks with denominators on 15 real plays from the game, 7 mutants, each anchor asserted unique and applied) and a `deploy.yml` step that runs both.
- RELAY-IS-DUMB: play-by-play facts only (type, text, down and distance, spots, ESPN's yardage and named participants), pull only, no value judgement, nothing stored.

## Defects of mine found on the way, fixed before the push

- The first version served the drive in progress twice (ESPN lists it in both `drives.previous` and `drives.current`): found because a 20-play fixture had 6 duplicate ids. Fixed with a dedupe, a check and a mutant (the mutant makes a check throw, and the harness now counts a throw as caught instead of crashing).
- A fixture assertion hard-coded a score from an earlier snapshot; it derives from the fixture now.
- My own parallel gate sweep (8 mutation scripts at once in one tree) produced 17 false reds, a dirty tree, and a stray `src/.mutant-m2-29243.js` that made `check-empty-catches` read 113 against its baseline of 112. All 17 were re-run serially, on pristine `origin/main` and on my tree: 17 of 17 green on both. The stray file (left by a mutation script my own timeout had killed) was found by diffing the guard's flagged list against `origin/main`'s, and removed; the real command then printed `bare holds at the baseline of 112`.

## Verified (artifacts)

| claim | artifact |
|---|---|
| the deploy gate passes with the route in | deploy run 50975221735 on `c2b8a5ce`: `deploy` 222 of 222 steps success (including "The compact live NFL plays reply"), `verify` 19 of 19 |
| the deployed route answers | `GET /nfl/live/plays?event=401873139&last=12` → 200, 6,128 bytes, `x-field-proxy: relay-nfl-live-plays`, `cache-control: public, max-age=25`, 12 distinct plays, last id `4018731394535` equals ESPN's last play id; `event=abc` → 400; `last=abc` → 400; `last=0` and `last=21` → 200 (clamped) |
| the connector sees it whole | `probe_relay_route("/nfl/live/plays?event=401873139&last=12")` through the FIELD Handoff tool: `status` 200, `bodyBytes` 6128, body not truncated, envelope `{target,status,contentType,bodyBytes,body}` with `body` a JSON string |
| local gates | the 365 `node scripts/...` commands of `deploy.yml`, run before the push: 3 need `RELAY_SHARED_SECRET` (CI only; green in the CI run above); `check-handoff-current` is red on `origin/main` itself (HANDOFF.md names `05f5ed0`, which exists on other branches only; not mine, not touched); everything else green, `mutate-cbbd-proxy` 433 of 433 caught |

## NOT verified

- **A game in progress, through the deployed route.** The game ended (NE 23, KC 20, `STATUS_FINAL`) before the push finished deploying (a deploy takes about 40 minutes). Every in-progress shape (the drive listed twice, names on the newest play) was exercised by running `livePlaysFrom` on real ESPN summaries captured at 03:54Z and 04:12Z, not through the deployed route. STAGED: unblocked by the next live NFL game; verify with `curl -s "$RELAY/nfl/live/plays?event=<id>&last=12" | node -e 'const d=JSON.parse(require("fs").readFileSync(0,"utf8"));console.assert(d.state==="in"&&new Set(d.plays.map(p=>p.id)).size===d.plays.length&&Buffer.byteLength(JSON.stringify(d))<11000)'`.
- **Participants.** ESPN attaches `participants` to the newest play only, and only while the game is in progress (measured 2026-12-22: 1 of 174, 0 of 188, 1 of 184 plays mid-game; 0 of 198 plays after the game). A poll slower than the play rate loses the names of plays it did not see as newest.
- The `/nfl/epa/plays` duplicate (156 plays, 155 distinct, mid-game) is not touched (Rule 69); filed as `docs/CC-CMD-2026-12-22-nfl-epa-plays-duplicate-drive.md`.

## Open

None carried forward without a CC-CMD: the live in-progress check is STAGED above with its command; the `/nfl/epa/plays` duplicate has its CC-CMD.
