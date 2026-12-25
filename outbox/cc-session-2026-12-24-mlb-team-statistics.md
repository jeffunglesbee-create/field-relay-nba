# CC session — 2026-12-24 — baseball team figures in `/v2/gio`: basics first, advanced marked

- Owner: "#2. Basics first, advanced metrics available but hidden at first", then "After the live check, start the baseball statistics". This settles the open question of step 6 of field-laboratory `docs/GIO-GAMELINE-FIELD-CONTRACT-2026-12-22.md` (which of 171 figures to serve). Reading taken: the relay serves both sets and marks the advanced ones; pages hide those behind a tap.
- Read: 40 finished MLB games of 2026-04-10, 07-02, 09-15 and 10-27 (80 team box scores, ESPN summary `boxscore.teams`). Every team box score had the groups batting (59 figures), pitching (77), fielding (35) and records (none). Many are constant for a single game (ratings, WAR, games played) or never filled (fielding chances, fielding percentage, range factor).
- Served: 21 basic (batting 11, pitching 9, fielding errors) and up to 38 advanced (batting 17, pitching 17, fielding 4), by name, in `src/gio-v1.js`. Each entry: `{name, label, value, group, advanced}`; `label` is ESPN's `displayName`.
- Checked against a second source, 80 of 80: runs against the score; hits and errors against the scoreboard; pitching hits, runs, walks, strikeouts and home runs against the other side's batting; total bases, average, slugging, on-base, ERA, WHIP, strikeouts per nine against arithmetic.
- Left out because they did not hold up: ground balls plus fly balls differs from at bats less strikeouts in 23 of 80; runs created and the pitching balls-in-play average do not match their usual formulas (27 and 54 of 80 differ).
- ESPN sends 0 for a ratio with nothing to divide by (25 of 25 sides with no home run had `atBatsPerHomeRun` 0.0; 4 of 4 sides with no walk had strikeout-to-walk 0.0), so a ratio is served only when its divisor is above zero.
- Tests: the trimmed `mlb final` sample re-captured in full, a second real game added (401816943, one side walked nobody). `TS5`, `TS8` to `TS11` failed before the change. `check-gio-v1` passes; 226 of 226 deliberate breaks caught.
- Size: about 11 KB more per baseball response.
- Not verified: no baseball game in play (off-season until spring), and nothing yet on the deployed relay.
- Every `deploy.yml` and `guards.yml` step that can run off GitHub: 227 distinct step scripts, 226 exit 0 in the four-way run; the 227th (the college basketball step) passed alone, in 1,500 s, over the run's 900 s limit. 49 steps that call Cloudflare, the live relay or a push were not run.
- Consumers, built locally in the same pass: `prototype.html` (jubilant-bassoon `266f4761`), the field-tonight Dossier, and the laboratory's second copy of the assembler with its parity check. Each has its own outbox record.

## Deployed and read, 2026-12-25 (owner: "Yes to all, for all")

Order: both pages first, then the relay (deploy run 51709847841, success). World Series Game 4, ESPN 401908045, a final of 2026-10-27:

| where | read | result |
|---|---|---|
| relay `/v2/gio` against ESPN's summary | 59 figures a side, 21 basic then 38 advanced | 118 of 118 equal in label and value |
| the app page, public site | the Team Box Score table | 21 basic and 38 advanced equal the relay; advanced closed until tapped |
| field-tonight, public site | the Dossier block | 21 basic and 38 advanced equal the relay; advanced closed until tapped; probe run 51716053557 PASS |

Before the relay deploy the same game served `statistics: null`. Not verified: a game in play, and any second game.
