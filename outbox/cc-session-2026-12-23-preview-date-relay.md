# CC session 2026-12-23: preview rows are dated by the game's Eastern day (relay)

Owner: "Yes, fix it locally", answering "Do you want me to fix the preview dating in the relay on this machine only,
and show you the change before anything is pushed?" **Nothing pushed. Nothing deployed. No D1 write.**

HEAD at start: `2a2329f8d`. The local commit carrying this file is the only commit.

## Cause

Both preview (`pre_game`) writers in `handleJournalismCycle` dated the row with a UTC slice of the scoreboard start.
A 7 pm Eastern winter tip is 00:00Z the next day. The 2026-12-20 date fix covers the queue consumer only; these two
writers insert the row themselves.

## Change

- `src/index.js`: the urgent and batched writers use `fieldDayOfInstant(ev.date || now)`, the archive's own rule.
- `scripts/check-brief-row-date.mjs`: new section 4. It reads each writer's date expression out of `src/index.js`,
  runs it on five start times and a missing start, and checks both insert bindings.
- `scripts/mutate-brief-row-date.mjs`: four new breaks. Both scripts already run in `deploy.yml` and `guards.yml`.
- `CONTRACTS.md`, relay and client copy: one bullet under `briefs.date`.

## Checked

- Check before the change: 7 of 141 assertions failed. Six were date cases; the seventh was my own pattern, which
  did not allow for the comment lines between the two bound values. After: 141 of 141.
- Mutations: 51 of 51 caught.
- ESPN scoreboards read 2026-12-23: NBA, 15 of 15 events move from 12-24 to 12-23. NFL current week, 5 of 16 move
  one day earlier. NHL had no events that day.
- Deploy and guard commands: 377 plain script calls read out of `deploy.yml` and `guards.yml`. First run: 24 did not
  exit 0, most because the trial copy held uncommitted edits and four file-editing suites shared it. Re-run on
  committed copies: 21 exit 0. The other 3 need a credential this machine does not have
  (`distribute-relay-secret.sh` an OIDC token; `check-queue-partition.mjs --live` and
  `check-sport-canonicaliser.mjs --live` the relay secret). The 157 commands that read documents were run again on
  the final text: all exit 0. **Not covered:** 45 script files the two workflows name only in other forms
  (shell variables, pipes, Python), and the CI runner itself.
- The first run also reached `distribute-relay-secret.sh`, which writes a secret to two other repositories. It
  stopped at its token guard and sent nothing. A local sweep must skip it.

## Correction

I first said nothing reads preview rows by date. `GET /context/date/<day>` returns every brief filed under a day, so
it has been serving late previews on the day after their game.

## Stored rows, not changed

`field-archive`, SELECT only: of 1,294 cron `pre_game` rows matched to an archive game by row id, 813 are dated one
day after the game row, 479 on it, 2 otherwise. Late rows run from 2026-07-19 to 2026-12-24. Repair is a D1 write
that needs its own order. `ON CONFLICT(id) DO NOTHING` keeps a stored date, so previews already written for 12-23
games stay dated 12-24 after a deploy.

## Not verified in production

The live cron has not produced a row with this code. After a push and a finished deploy, once a slate with a late
start has had new previews written:

    WITH g AS (SELECT id, date FROM regular_season_games UNION SELECT id, date FROM postseason_games)
    SELECT COUNT(*) AS written, SUM(b.date = g.date) AS on_game_day
    FROM briefs b JOIN g ON b.id = 'pre_game_' || g.id
    WHERE b.brief_type = 'pre_game' AND b.source = 'cron' AND b.created_at > '<deploy finished, UTC, YYYY-MM-DD HH:MM:SS>';

Expected: `written` above 0 and `on_game_day` equal to `written`. A difference of 2 in 1,294 was already there
before this change, so read any mismatch rather than counting it as this defect.

## Found, not fixed

The "do we already have a preview?" check searches `game_id` for the archive row id; rows are stored under the ESPN
event id. `docs/CC-CMD-2026-12-23-preview-exists-check.md`.

## Verified in production (2026-12-24 10:20Z)

This answers "Not verified in production" above. The query there, with `created_at > '2026-12-23 17:30:00'` (after deploy run 51384775585), SELECT only: `written` 3, `on_game_day` 3. The rows are `pre_game_CFB_2026-12-24_e401874415` and `e401874416` and `pre_game_NFL_2026-12-24_e401873140`, written at 10:00Z and filed 2026-12-24. Two of the three start after 00:00Z (00:00Z and 01:15Z on 12-25), so the old UTC slice would have filed them on 12-25. Three rows is a small sample, and no NBA or NHL preview is among them.

