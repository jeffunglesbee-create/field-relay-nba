# 2026-12-25 — /v2/gio leftovers: leader labels, yellow cards, shootout totals, BSD goals and cards, and a probe for fetch times

Owner: "1-4 please": (1) a fetch time on the provenance groups; (2) the app page's "Stat Leaders" read from the relay; (3) shootout scores, yellow cards, and goals with ESPN off; (4) two unchecked items.

## Commits (pushed and deployed)

| commit | what |
|---|---|
| `dfa7b9fb8` | `leaders[].label`, the words to show beside `category` |
| `2ee2e86a1` | `scoring.yellowCards`, `competitors.*.shootoutScore`, BSD goals, cards and shootout when the scoreboard gave none; verifier updated; two real captures |
| `3dfd303a8` | `scripts/probe-fetch-time.mjs` and its dispatch-only workflow |

Contract: `CONTRACTS.md`, copied to jubilant-bassoon (identical).

## Read back

| what | result |
|---|---|
| `check-gio-v1` | PASS, 242 of 242 breaks (the label commit alone: PASS, 228 of 228) |
| soccer live verifier `--self-test`, and its breaks | PASS; 210 of 210 |
| empty catches, with the workflow's arguments | holds at the baseline of 112 |
| `deploy.yml` script steps run here (379 entries) | non-zero only: three that need `RELAY_SHARED_SECRET`, one that needs arguments (above), three break scripts cut off by the sweep's time limit |
| those three without the limit | 26 of 26, 433 of 433, 99 of 99 |
| `guards.yml`-only check, mutate and self-test steps (69) | one break script cut off; rerun in a copy, 82 of 82 |

The cut-off break script left `scripts/watch-odds-daily-vs-vendor.mjs` with one line broken. Restored before anything was staged.

## Deployed, and what was read back (12-25)

| what | result |
|---|---|
| `deploy.yml` run 51807000530 on `9ec5ae0c4` | success: 226 of 226 steps, `verify` 19 of 19 |
| `Repo guards` run 51807002573 | success, 102 of 102 |
| direct reads of `/v2/gio` after the deploy (EPL, La Liga, Serie A 12-20; NBA 12-23; NHL 12-22; NFL 12-20) | every leader has a `label`; `scoring.yellowCards` carries player, clock, side, team; `shootoutScore` null |
| app page (jubilant-bassoon `23106cea`), deploy gate run 51813894272 | success; `prototype-gio-check`, smoke and live verify, contract identity all success; served page length equals the new file |

`v2-gio-soccer-live-verify.yml` run 51813103500 **failed and verified nothing**: it reads finished matches of five leagues on the three days before today, and there were none (all 15 slates empty; ESPN's scoreboard shows 0 events on 12-22, 12-23 and 12-24 for all five).

## STAGED: still unread on the deployed relay

- **Staged:** BSD goals and cards with ESPN's scoreboard off.
- **Read 2026-12-26, no longer staged:** `competitors.*.shootoutScore`, on two past MLS playoff matches through the deployed `/v2/gio`: event 401933721 (2026-11-28) 3 and 5, event 401933555 (2026-11-19) 2 and 4, each equal to ESPN's scoreboard; goals served 4 for a 2-2 match and 2 for a 1-1 match, so no shootout kick is among them.
- **Blocked by:** no finished match in the check's window.
- **Unblocked when:** matches of 12-26 are finished.
- **Verify:** dispatch `v2-gio-soccer-live-verify.yml` on 12-27 or later.

## Fetch times (leftover 1): measured, built, deployed

Probe run 51807002989 (`outbox/probe-fetch-time-20261225T152715Z.json`): Cloudflare rewrites `date` on a cached answer and keeps `age`, so the fetch time is `date` less `age` (fetched 15:27:26; a later cache hit read date 15:27:46 with age 20). The temporary Worker was deleted.

`c91510b58` (pushed in `366f8f8d2`): `provenance.groups.<group>.fetchedAt` on scoreboard, team, status, situation, scoring and probables; null when the group names no source. CONTRACTS.md, rows FT1 to FT4 and a `fetch_times` check in the live verifier.

| what | result |
|---|---|
| `check-gio-v1` | PASS, 251 of 251 breaks |
| live verifier `--self-test`, and its breaks | PASS; 216 of 216 |
| `deploy.yml` and `guards.yml` check scripts, in clones at `c91510b58` | 228 of 237 exit 0; 9 stopped for secrets this sandbox lacks (`RELAY_SHARED_SECRET`, `RELAY_GH_PAT`); 38 outward steps not run |

The app's contract copy is `0f862afd`, the laboratory mirror `09e077fd`, both pushed.

| after the push | result |
|---|---|
| `deploy.yml` run 51817273704 | success: 226 of 226 steps, `verify` 19 of 19 |
| `Repo guards` run 51817273698 | success, 102 of 102 |
| `CONTRACTS.md identity check` | run 51817273706 failed (the app's copy was not there yet); run 51817782509 on the next head passed |
| live `/v2/gio` (EPL 12-20) | `fetchedAt` on the four groups that name a source, null on `situation` and `probables`, which name none |
| the same object read five times, 8 s apart | on a cached answer the fetch time held while `assembledAt` moved on |

The time has one-second precision (`age` is a whole number), so two reads of one cached answer can differ by a second. A reader must not take a changed `fetchedAt` as proof of a new fetch.

## Leftover 4

- The extra scoreboard read reuses the cache the slate fills. Read in the deployed relay: after `/v2/games`, then 12 s later `/v2/gio`, the scoreboard group was 12 to 14 s old (EPL 12-05, La Liga 12-06, Serie A 12-06); with no slate read first it was 0 to 1 s old (Bundesliga 12-05, EPL 12-13). Past dates only, read from one location.
- The brief writer's new wording is still unread in production: `/quality/prompt-records?site=cron-game` held 441 prompts (12-23 to 12-25), 11 with a `Goals:` or `Red cards:` line, all written before the team-naming change (`88f14ee2b`) went out. A read-only check is scheduled for 12-26 23:40Z.

## The first deploy run refused the probe (run 51802225912)

`scripts/absence-collapse-ratchet.sh` failed: the probe's Worker had `searchParams.get('dates') || ''`, a new site of the kind the ratchet counts. The probe was added after the local sweep of `deploy.yml` steps and that sweep was not run again. The fallback is removed (an absent value reads as null, which the input test refuses); the ratchet passes. `scripts/` is not a deploy trigger path, so the deploy is dispatched by hand on the fixed commit.

`CONTRACTS.md identity check` run 51802225815 failed on the same push: the app repository's copy was not pushed yet. It matched the relay's before this push, and the unpushed app commit matches it now.
