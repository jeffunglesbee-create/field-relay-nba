# Session 2026-12-30 (UTC) — League One and Two shot data, five unplayed MLS rows, two identity work orders

Owner: "All please", to four offers. The fourth, the app's drawn-match write-ups, is recorded in jubilant-bassoon
`outbox/cc-session-2026-12-29-draw-writeups.md`.

## Commits (relay main)
- `a1e691dd1` feat: join EFL League One and League Two games to BSD events
- `a53d07c38` docs: copy of five unplayed MLS playoff rows before deleting them
- `d1de93898` docs: close the two 2026-09-13 identity work orders
- `aa94bdf92` docs: the contract names every soccer label the BSD join covers (same text in the app, `222030e0`)

## 1. League One and Two
- Probe, 02:24Z: BSD held all 12 + 12 matches of 2026-12-29 with shot maps and incidents, and red cards in exactly the 9 matches ESPN lists.
- Change: `BSD_SOCCER_SPORTS` 14 → 16 labels; one alias (`Tranmere Rovers` → `Tranmere`) took the replayed join from 46 to 48 of 48.
- Checks: `check-bsd-efllower-join.mjs` 48 of 48 joined; `check-bsd-uefa-join.mjs` passes; `mutate-bsd-uefa-join.mjs` 134 of 134 caught; four resolver mutation harnesses pass.
- Deploy run 52663622669: success, 03:08Z.
- Join run 52668574366: 24 of 24 pending rows, 0 ambiguous, 0 unmatched (`outbox/probe-bsd-join-today-2026-12-30T03-09-27-037Z.json`).
- Public field-tonight page, slate of 2026-12-29: "What changed" shows on 9 of 9 sending-off matches, card minutes as ESPN lists them, 0 page errors.
- Not turned on: `V2_LEAGUES` `bsdLeagueId` stays `null` for both, so the BSD endgame capture stays off (the code comment there gives the reason) and `/v2/gio` does not
  read BSD for them.

## 2. Five MLS playoff rows
- Third games of best-of-three series, dated 2026-12-02. Each series had ended 2-0 on 11-27/28. ESPN answers 404 for all five event ids and its 12-02 scoreboard does not
  list them (`scripts/espn-core-mirror.mjs` notes it listed them as "Canceled" on 12-02).
- Copy: `outbox/mls-unplayed-game3-copy-2026-12-30.json`, pushed before the delete.
- Deleted from `regular_season_games`: 7,704 → 7,699 rows (MLS 336 → 331); five `change_log` rows, source `unplayed_fixture_cleanup`.
- `/context/date/2026-12-02` no longer serves the games.
- The five `briefs` rows (`game_live_mls_401933716`, `…717`, `…718`, `…720`, `…736`) each gave a 0-0 score to a game that was never played. Deleted on the owner's yes
  ("Yes, delete the five write-ups"): all 14 columns were first added to the copy and compared with D1 (commit `6c782fa4a`); `briefs` 20,276 → 20,271; five `change_log`
  rows (`brief_deleted`); `/context/date/2026-12-02` no longer serves them, and the two played matches of that date keep their six write-ups.
- Open: the slate write-up loop (`handleJournalismCycle`, log tag `GAME-BRIEF-ENQUEUE`) has no check for a called-off event. For a synthetic ESPN `STATUS_CANCELED` event,
  `buildGameLine` returns `Dallas 0 v Portland 0 · Canceled · MLS` and the event has a queueable hash, so the same kind of text can be written again. No code changed.

## 3. Identity work orders
- `CC-CMD-2026-09-13-alias-table-silent-overwrite` and `-team-key-sport-blind`: closed; each has a "CLOSED 2026-12-30" section.
- Census record: `outbox/identity-substitution-census-20261230.json`. `MISSING_BUDGET` 331 → 329.
