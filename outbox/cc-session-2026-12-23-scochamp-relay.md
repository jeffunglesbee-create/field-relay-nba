# Scottish Championship, served from ESPN on demand (relay, 2026-12-23)

Owner: "Yes, scope adding Scottish Championship through ESPN, because we'll need a live fixture sooner than Saturday and that is our option." No league the relay covered plays on 2026-12-23, 24 or 25 (ESPN scoreboards of the 19 covered soccer keys, read 2026-12-23). ESPN lists Arbroath v Inverness Caledonian Thistle at 19:30 UTC on 2026-12-23.

BSD does not carry the competition: its league list read 2026-12-23 (run 51236621840) holds 119 football competitions, the only Scottish one being the Premiership, and 0 of 9 Championship fixtures on 12-19, 12-23 and 12-26 were in its events.

## Change

Key `scochamp`, ESPN `sco.2`, no BSD id, display name "Scottish Championship". Also named in: the backfill's `classifySport`, the morning report's soccer family and its oracle, and `src/game-line.js`'s soccer list (no check covered that one: without it the game line prints the away side first with "@"). Archiving is undecided (`src/seed-manifest.js`), so the cron writes no rows and no briefs.

## Checks

Before the record text was added, the same code passed the `deploy.yml` and `guards.yml` script commands except four that fail the same way on `main` for want of secrets.

## Integration state (Rule 65)

- Contract: `GET /v2/games?sport=scochamp&date=` and `GET /v2/gio?sport=scochamp&date=&event=`, same shapes as the other soccer leagues. `CONTRACTS.md` names no league list, so it does not change.
- Consumer: none on a page. jubilant-bassoon `prototype.html` fetches a fixed sport list without it; field-tonight has no case for it. The consumer is the live read for GIO step 2b.
- Run locally through the whole Worker against real ESPN: both routes served the 12-23 fixture and a 12-19 final.
- **VERIFIED live:** Deploy run 51250346358 succeeded at 05:37 UTC, 2026-12-23. Read on the deployed relay: 12-23 lists Arbroath v Inverness Caledonian Thistle and Ayr United v Greenock Morton; `/v2/gio` for event 401878501 (before kickoff) carries records, venue, 6 leaders and a DraftKings line; the 12-19 final 401878506 reads too. Not yet read: a match in play (kickoff 19:30 UTC).
- Not yet known: what ESPN sends for this competition while a match is in play.
- Not included: live push (`ambient-do.js`, `game-do.js`), as for the other lower leagues; odds polling; archive rows and briefs.
