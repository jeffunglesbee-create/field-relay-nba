# Session 2026-12-23: goals and red cards name their team; shootout kicks are not goals (relay)

**Asked:** owner approved the scope in field-laboratory `docs/GIO-GAMELINE-FIELD-CONTRACT-2026-12-22.md`, section 6g ("Yes push all").

## Changed

- `src/game-facts.js`: each goal and red card carries `side` (`home`/`away`) and `teamAbbr`, from the team id ESPN puts on the entry. Entries with `shootout` true are not goals.
- `src/game-line.js`: the line names the team after the player; an own goal reads `(OG, for <team>)`, because the entry's team is the one the goal counts for.
- `CONTRACTS.md`: both fields and the shootout rule (the client's copy is the same text).

This changes prompt text: the game line is what the slate brief prompt is built from.

## Proven locally

- Pinned lines: the goal and red card segments of 8 real matches were rewritten by a second reader that first reproduced each old segment; one shootout match added. They failed (9 of 9) on the old code and pass (70 of 70) on the new. 49 of 49 breaks caught.
- `check-gio-v1.mjs` passes with a new row F18; 207 of 207 breaks caught.
- The live soccer verifier's self-test and its 194 breaks pass.

## Not yet proven

The deployed route and line. Verify after the deploy:

```
curl -s 'https://field-relay-nba.jeffunglesbee.workers.dev/v2/gio?sport=efltrophy&date=2026-12-22&event=espn:401936575' | node -e 'const g=JSON.parse(require("fs").readFileSync(0,"utf8"));const G=g.scoring.goals;console.assert(G.length===4,"match goals only",G.length);console.assert(G.every(x=>x.side==="home"||x.side==="away"),"every goal has a side")'
```
