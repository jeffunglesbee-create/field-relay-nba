# CC session 2026-12-29 — a finished hockey card serves its own final recap

Base: `638734a05`. One commit. Owner approved the fix on 2026-12-29 (relayed by the coordinating session).

## Cause
An NHL game has two numbers. The card (the archive row) holds ESPN's; the recap written from the NHL slate is filed under the NHL's (`nhl:2026020604`), often dated the day after. The page
(field-tonight `briefsByGame`) joins by ESPN's number and, on a finished game, takes the first `game_recap`, else the first brief that joins. So the card showed the `game_live` text.

## Change
`src/nhl-final-recap.js`, called by `GET /context/date/<day>`: a finished NHL card with no joinable recap gets the `game_recap` of the day or the next day filed under its own number, else under
the NHL number that the NHL's score board of that day gives it (both clubs, one row, final, same score). The served row's `game_id` becomes the card's; `stored_game_id` keeps the filed one.
Nothing is written to D1. Contract: `CONTRACTS.md`.

## Replay (production `/context/date` payloads of 2026-09-19 to 12-30 read 17:33Z, the NHL's boards, GET only; run through the changed worker with D1 and the NHL stubbed from them)
690 finished hockey cards, 09-19 to 12-28. Card shows: before 343 `game_recap`, 337 `game_live`, 10 `game_brief`; after 690 `game_recap`. 347 cards change. 0 still show in-game text.
The recaps now shown: 248 under the NHL number dated the day after, 89 under the NHL number dated that day, 10 under ESPN's number dated the day after. No change on any other card.
The 10 `game_brief` cards showed an after-the-game backfill text, not in-game text; they change because the card rule prefers a recap.

## Checked, all 347 changed cards
- The card row agrees with ESPN's own summary of its id (clubs, score, final, Eastern date): 347/347.
- The NHL's landing page of the filed number agrees with that ESPN summary: 337/337.
- Recap text: names at least one club 347/347, both 337/347, states the final score 292/347. The 62 without both or without the score each name players of that game (ESPN box score).
- 27 of the cards have another meeting of the same clubs within 3 days: 25 texts state their own score, 2 state none, none states only the other's.

## Check
`scripts/check-nhl-final-recap.mjs` (fixture `outbox/fixture-nhl-final-recap-2026-12-29.json`): 65 assertions; `--mutate` 23 of 23 caught. On the unchanged worker it fails. In `deploy.yml` and `guards.yml`.

## Not verified
The deployed Worker (nothing was pushed); the score-board read from the Worker at run time; a captured playoff day (the postseason path is a moved regular-season row).

## Open
- jubilant-bassoon's `CONTRACTS.md` needs a straight copy, or `contracts-identity-check.yml` goes red on the push.
- STAGED until deployed: the curl in the `CONTRACTS.md` section.
- `HANDOFF.md` should reference this document.
