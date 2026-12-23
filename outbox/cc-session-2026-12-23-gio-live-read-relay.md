# Session 2026-12-23: live reads of `/v2/gio` after steps 2b and 3 (relay)

**Deploys:** run 51384775585 (`7d9124602`, step 2b) and run 51412434805 (`8efb339df`, step 3), both success.

## Read on the deployed route against ESPN

| read (UTC) | game | result |
|---|---|---|
| 19:34 | NFL `espn:401873133`, CFB `espn:401874297` (finished) | period scores the same as ESPN, source `espn_scoreboard` |
| 19:34 | `scochamp` Arbroath v Inverness `espn:401878501`, 4' | in play, 0-0, 8 of 8 compared blocks equal; `situation` unavailable (ESPN sends none) |
| 19:45 | the same, 15' | 0-0, no goal or card; leaders, records, odds, venue served |
| 20:57 | `scochamp` Ayr United v Greenock Morton `espn:401878500`, 55' | red card G. Gillespie 20' the same; score and clock the same |
| 21:11 | Arbroath v Inverness, 85' | Inverness goal, L. Stewart 84', penalty, the same; score and clock the same. Inverness shot leader read C. Macleod 1 at 21:11:15 and L. Stewart 2 (ESPN's) at 21:11:28 |

**Limit:** soccer is the only sport shape read while in play.

## Found, not fixed

- Scored shootout kicks are served as goals, and `buildGameLine` names them (`efltrophy` `espn:401936575`: 2-2, 9 goal entries). No goal or card names its team. Both are scoped in the laboratory's `docs/GIO-GAMELINE-FIELD-CONTRACT-2026-12-22.md`, section 6g, waiting on the owner.
