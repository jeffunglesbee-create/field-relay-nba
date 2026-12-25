# 2026-12-25 — /v2/gio leftovers: leader labels, yellow cards, shootout totals, BSD goals and cards, and a probe for fetch times

Owner: "1-4 please": (1) a fetch time on the provenance groups; (2) the app page's "Stat Leaders" read from the relay; (3) shootout scores, yellow cards, and goals with ESPN off; (4) two unchecked items.

## Commits (local; nothing pushed or deployed)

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

## STAGED: the new fields have not been read from the deployed relay

- **Staged:** `leaders[].label`, `scoring.yellowCards`, `competitors.*.shootoutScore`, BSD goals and cards.
- **Blocked by:** not pushed.
- **Unblocked when:** the owner approves the push and `deploy.yml` passes.
- **Verify:** dispatch `v2-gio-soccer-live-verify.yml`; it reads finished matches with ESPN switched off, where goals and cards must name `bsd`. For the label: `curl "https://field-relay-nba.jeffunglesbee.workers.dev/v2/gio?sport=<sport>&date=<date>&event=<ESPN id>"` and read `leaders[].label`.
- **No shootout can be promised a live read:** the captured one is Coppa Italia (ESPN event 401912251), and the relay's source holds no key for that competition.

The app page's half (jubilant-bassoon `f27ba4bf`, `64466ca1`) goes out after the relay.

## Fetch times (leftover 1)

Unmeasured: whether a response served from the edge cache keeps ESPN's `date` or `age`, and whether a second identical read is served from the cache. The probe answers both. It has not run: it needs a push and one dispatch. It deploys `field-probe-fetch-time` (no existing Worker has that name), reads, deletes it, and commits `outbox/probe-fetch-time-<stamp>.json`. Nothing is built on the answer yet.

## Leftover 4

- The brief writer's new wording is unread in production: `/quality/prompt-records?site=cron-game` held 441 prompts (12-23 to 12-25), 11 with a `Goals:` or `Red cards:` line, all written before the team-naming change (`88f14ee2b`) went out.
- Whether the GIO's extra scoreboard read is served from the cache the slate fills: not measured; the probe above covers it.

## The first deploy run refused the probe (run 51802225912)

`scripts/absence-collapse-ratchet.sh` failed: the probe's Worker had `searchParams.get('dates') || ''`, a new site of the kind the ratchet counts. The probe was added after the local sweep of `deploy.yml` steps and that sweep was not run again. The fallback is removed (an absent value reads as null, which the input test refuses); the ratchet passes. `scripts/` is not a deploy trigger path, so the deploy is dispatched by hand on the fixed commit.

`CONTRACTS.md identity check` run 51802225815 failed on the same push: the app repository's copy was not pushed yet. It matched the relay's before this push, and the unpushed app commit matches it now.
