# Session doc: the NHL capture workflow loses its schedule (2026-12-18)

**Order, verbatim (2026-12-18).** "1. Yes. 2. Yes. 3. All three", the reply to three questions. The second: "Want me to remove the two cron lines from `.github/workflows/nhl-gio-fixture-capture.yml` and push that to `main` in field-relay-nba?" The first (push `cd9d300`) is done as `c7977e8`. The third is the field-tonight port, not this repository.

HEAD progression: `c7977e8` (the A2 read record, pushed) to the commit that carries this file.

## Premise corrected before editing (Rule 100)

The trigger and the question both said "two cron lines". There is one cron expression, `'15 1,3 * 10-12,1-6 *'` (workflow line 16, read 2026-12-18), which fires at 01:15 and at 03:15 UTC from October to June. The "two" are the two times, not two lines. What was removed is that one expression and its `schedule:` key.

## Why it can go

`nhl_gio_live_shape` (check 21) reads PASS with `guard_names_it` true in `outbox/staged-verification-20261217T122147Z.json` (probed 2026-12-17T12:21:47Z), `decided_by` `fixture-nhl-gio-native-20261217T014827Z.json`, one game in play, captured by run 49953633676 at 2026-12-17T01:48:28Z. The check judges the capture files on disk, not the live NHL, so it cannot revert unless the capture is deleted. The workflow's own header said the cron could be removed once the check read PASS. The newest manifest on `main` is yesterday's; today's 06:00Z run had not landed when read (scheduled runs of that workflow have started 3.5 to 6.5 hours after their slot), and it does not matter here.

## What depended on the cron lines (Rule 39), and what changed

| consumer | what it assumed | change |
|---|---|---|
| `.github/workflows/nhl-gio-fixture-capture.yml` | the `schedule:` block | removed; the header's SCHEDULE paragraph now says REMOVED 2026-12-18 and why; `workflow_dispatch` stays |
| `scripts/staged-verdicts.mjs` (the PASS text of `nhlGioLiveShape`) | said the cron lines "can be removed" | says the schedule was removed on 2026-12-18 and the workflow is dispatch-only |
| `scripts/staged-verdicts-check.mjs` (two rows) | the PASS text said "can be removed"; the workflow MUST carry the cron and `--when-live` | the PASS text says the schedule is gone; the workflow carries no `schedule:` key and keeps `workflow_dispatch:` |
| `scripts/mutate-staged-verdicts-nhl-live-shape.mjs` V13, V14 | V13 removed the old wording; V14 rewrote the cron, whose anchor is gone | V13 removes the new wording; V14 puts a schedule back (`on:` plus `workflow_dispatch:` replaced with the same and a `schedule:` block), anchor unique and applied |

Not touched: the `--when-live` branch in the workflow (`flag=""; [ "${GITHUB_EVENT_NAME}" = "schedule" ] && flag="--when-live"`). It fires only for a `schedule` event, so a dispatch no longer reaches it. It is now unreachable from the workflow. `scripts/nhl-gio-fixture-capture.mjs` keeps the flag and its own tests. Removing the branch is its own change with its own check (TOUCH-ONLY, Rule 69); it is named here and not done. The historical records that describe the schedule (`HANDOFF.md` line 224, `outbox/cc-session-2026-12-15-gio-source-resilience-phase2.md`) stay as recorded.

## Checks, and what they showed

| check | result |
|---|---|
| `python3 yaml.safe_load` on the workflow | parses; `on` has only `workflow_dispatch` |
| `node --check` on the three scripts | ok |
| `node scripts/staged-verdicts-check.mjs` | 600 passed; the two rewritten rows print `ok` |
| `node scripts/mutate-staged-verdicts-nhl-live-shape.mjs` | **26 of 26 mutations caught (26 applied)**, V13 and V14 among them; the tree hash (`git diff --cached`, `git diff`, `git status`) was identical before and after (`bff625b863b8f1e0`) |

## Not verified

1. That GitHub stops creating `schedule` runs of the workflow. The cause is the file; the evidence will be no `schedule`-event run of `nhl-gio-fixture-capture.yml` after the push. Probe: `gh api repos/jeffunglesbee-create/field-relay-nba/actions/workflows/nhl-gio-fixture-capture.yml/runs?event=schedule&per_page=3`, expect no run created after the push. Unblocked at the next 01:15Z, 2026-12-19.
2. That the next `staged-verification` run prints the new PASS text for check 21. Probe: the newest `outbox/staged-verification-*.json`, `nhl_gio_live_shape` status starting `PASS` and containing `its schedule was removed on 2026-12-18`.
3. The runner's `guards.yml` on this push (these three scripts run there and in `deploy.yml`, which a scripts-only push does not trigger).
