# CC-CMD-2026-12-01: a game's `note` from ESPN's competition notes (NBA Cup)

**Status:** BUILT 2026-12-01, deployed by the push to main that carries it; Tasks 1-5 below. Origin: field-tonight Scout Gate D (`Scout.gateTournamentStakes`) answers `Unanswerable` for an NBA game with no `note`, because `/context/date` serves `note` and the archive never wrote it.

## BUILD-ON-A: existing CC-CMDs searched by content (not by title) before filing

Searched `docs/` and `outbox/` of field-relay-nba for: `NBA Cup`, `notes[0]`, `comp.notes`, `game.note`, `\bnote\b` on the archive write, `phase`. Found, read, and NOT contradicted:
- `CC-CMD-2026-06-30-round-label-relay.md` (and `outbox/cc-round-label-relay-2026-06-30.md`): `round` from `comp.notes?.[0]?.headline` for a different adapter (soccer round labels). Different field, different path; its pattern is the one reused here.
- `outbox/cc-gap-sweep-relay-2026-07-03.md` F2: for WC26 knockouts `comp.notes[0].headline` is advancement text, not a round label. **This is why the new note is NBA-only** (a column read as a tournament marker must not be filled with that).
- The `phase` column (`ev.season?.slug || comp?.notes?.[0]?.headline`): the slug wins, and for the NBA it is always "regular-season", so `phase` never carried the Cup. `phase` is left as it is.
No open CC-CMD covers an archive `note` for any league, and none holds or rules against it.

## Probe block (Rule 68/87): every shape read from live ESPN, 2026-12-01, from a runner (the sandbox cannot reach ESPN)

`outbox/nba-cup-note-probe-20261201T1402.json` (workflow `nba-cup-note-probe.yml`, run 46662850495):
- 2026 season: `dates=20261030, 20261106, 20261113, 20261120, 20261127` every event has `competitions[0].notes = [{type:"event", headline:"NBA Cup - Group Play"}]`; `20261130` (not a Cup date) has `notes: []`.
- The 2025 Cup dates: "NBA Cup - Group Play", "NBA Cup - Quarterfinals", "NBA Cup - Semifinals", and the final's headline is **"NBA Cup Championship"** (no hyphen). A match on `NBA Cup` as a substring (what Gate D does, case-insensitively) holds for all of them; a match on `NBA Cup -` would miss the final.
- The event's own `season` is `{type:2, slug:"regular-season"}` on Cup and non-Cup dates alike: the slug cannot tell them apart.
- Archive today (D1 `ARCHIVE_DB`, read 2026-12-01): NBA rows since 2026-10-01: 382, `note` set on 0; `phase` is null on 354 and "regular-season" on 28.

## Tasks (each is done inside this session)

1. **`src/competition-note.js`** (pure): `competitionNote(label, comp)` = the trimmed headline of `comp.notes[0]` for the NBA, else null. DONE.
2. **Both ESPN walks** (the live board's `gameMeta`, yesterday's finals) compute `note: competitionNote(label, comp)`, and **all three `/archive/game` bodies** send `note: gm.note || null`. The route's INSERT already writes `note` and its upsert is `COALESCE(excluded.note, note)`. DONE.
3. **`scripts/check-competition-note.mjs`** (+ `--mutate`, 8 of 8 mutations caught) registered in `deploy.yml` before the deploy. DONE.
4. **Backfill** of the NBA rows already in the archive (the seed skips rows that exist, so they would never get a note): read ESPN's scoreboard for each NBA date in the archive on a runner, write the (event id, headline) pairs to `outbox/`, apply `UPDATE regular_season_games SET note = ? WHERE sport = 'NBA' AND espn_event_id = ? AND note IS NULL` (bound parameters) to exactly those rows. See the outbox manifest for the count.
5. **Outbox manifest**: commit, deploy run id, the D1 count and the `/context/date` read below.

## Done condition (a probe output, not "deployed")

```
SELECT COUNT(*) FROM regular_season_games WHERE sport='NBA' AND note LIKE 'NBA Cup%'    -- > 0 after Task 4
GET /context/date/2026-11-27 (a Group Play date)  ->  games.regular[*].note = "NBA Cup - Group Play" for the Cup games of that date
```
and field-tonight's Gate D then answers `Qualifies` for such a game (its Suite row `Gate D: an NBA game with a Cup note qualifies`, already committed there).

## Update 2026-12-03 (BUILD-ON-A; `docs/CC-CMD-2026-12-03-cross-sport-relay-plan.md` item 5)

The field-tonight plan asks for `note` on `/context/date` for CFB and CBB as well. This file made the note NBA-only because WC26 knockout notes are advancement text. For CFB and CBB nothing has been probed, so `college-notes-probe.yml` was added (`scripts/college-notes-probe.mjs`, dispatch only): ESPN's CFB scoreboard on conference-championship, playoff and bowl dates and controls, its CBB scoreboard on multi-team-event, NCAA-tournament and control dates, with per-date coverage printed. A league gets a note only if its tournament dates show a tournament-specific headline and its controls show none. CBB rows live in `cbb_games`, so its write path is `seedCbbArchive`, not this file's NBA walk.
