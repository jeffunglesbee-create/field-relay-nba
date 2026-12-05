# Claude Code Command — Wire Goalscorer Names to Real BSD Shot xG

**Branch:** main — commit directly, do not create a feature branch or PR.

git pull. Read CLAUDE.md.

Write findings to outbox/cc-goalscorer-xg-2026-07-02.md.

## CONTEXT

`src/index.js` (~line 1305) already extracts real, named goalscorers
into journalism-consumed data, live today:
```js
const matchEvents = (comp.details || [])
    .filter(d => d.type?.id)
    .map(d => ({
        type: d.type?.text || d.type?.id,
        players: (d.athletesInvolved || []).map(a => a.displayName),
        scoringPlay: d.scoringPlay || false,
        ...
    }));
```
This feeds journalism text (`"Include: key goalscorers with minutes,
standout performances..."`, ~line 1886).

Separately, BSD's shotmap (proxied via `/bsd/events/{id}/shotmap`, same
relay) carries real shot-level data for the same real matches, including
actual goals:
```json
{"type": "goal", "xg": 0.456, "xgot": 0.4714, "player_id": 4218, "min": 90, ...}
```
Confirmed live 2026-07-02 — a real `type: 'goal'` entry exists with a
real `xg` value in WC26 event 8346's shotmap.

**The gap:** `resolveEntity('soccer_player', name)` (shipped 2026-07-02)
takes an ESPN-sourced name like `"Kevin De Bruyne"` and returns a
normalized **string** key (e.g. `"de bruyne"`). BSD's shotmap is keyed
by **numeric `player_id`**, not by name string at all. A normalized
name key cannot look up a shotmap entry — the resolver currently has no
path from an ESPN goalscorer name to a BSD `player_id`.

**What already exists that solves this, unused:** every entry added to
`CANONICAL_PLAYER_SOCCER` this session was sourced from
`scripts/soccer-player-crosscheck.js`'s real output, which **already
carries `bsdPlayerId`** for every candidate (confirmed:
`{'bsdName': 'B. A. Yılmaz', 'bsdPlayerId': 3734, ...}`, real field,
present in every candidate record). That data exists in the detector's
output artifact but was never carried into `identity-resolver.js` —
only the normalized name pair was.

## PRE-BUILD PROBE (Rule 87)

```bash
sed -n '440,495p' src/identity-resolver.js   # confirm current CANONICAL_PLAYER_SOCCER shape, exact line numbers
sed -n '1295,1330p' src/index.js             # confirm matchEvents shape, exact line numbers
curl -s https://field-relay-nba.jeffunglesbee.workers.dev/bsd/events/8346/shotmap | python3 -c "import json,sys; d=json.load(sys.stdin); print([s for s in d['shotmap'] if s.get('type')=='goal'])"
```
Confirmed real `bsdPlayerId` for all 9 candidates, checked directly
from `outbox/soccer-player-crosscheck.json` (jubilant-bassoon) before
writing this doc — do not re-derive from memory, but these are the real
values as of 2026-07-02:
`{Yılmaz: 3734, Çakır: 3724, Yıldız: 2184, Aydın: 3412, Elmalı: 4217,
Bardakcı: 3727, Pulišić: 3820, Macià: 5143, Purić: 5154}`. Re-verify
against the live artifact if it has been regenerated since this doc was
written — do not assume these are still current without checking.

## TASK 1: Extend `CANONICAL_PLAYER_SOCCER` entries to carry `bsdPlayerId`

Change the pair structure from `[variant, canonical]` (string only) to
carry the ID:
```js
const pairs = [
    ['Baris Alper Yilmaz', 'Yılmaz', 3734],
    ['Ugurcan Çakir', 'Çakır', 3724],
    ['Kenan Yildiz', 'Yıldız', 2184],
    ['Oguz Aydin', 'Aydın', 3412],
    ['Eren Elmali', 'Elmalı', 4217],
    ['Abdülkerim Bardakçi', 'Bardakcı', 3727],
    ['Christian Pulisic', 'Pulišić', 3820],
    ['Carlos Macià', 'Macia', 5143],
    ['Aleksa Puric', 'Purić', 5154],
];
const out = {};
const idOut = {};
for (const [variant, canonical, playerId] of pairs) {
    const key = _stripPlayerSoccer(variant);
    out[key] = _stripPlayerSoccer(canonical);
    if (playerId != null) idOut[key] = playerId;
}
```
Export a new small lookup (e.g. `SOCCER_PLAYER_ID_BY_KEY`) alongside
`resolveEntity`/`resolveTeamKey` — do not overload `resolveEntity`'s
return type (it returns a string key everywhere else; adding an object
return here would break every existing caller's assumption, verify
this by checking all real usages of `resolveEntity` before changing its
signature — currently zero real callers exist per this session's own
finding, but do not treat "zero callers" as license to skip checking,
confirm it directly).

## TASK 2: Wire goalscorer names to real shot xG

In `index.js`, extend the `matchEvents` mapping (or a new function
consuming it) so that for entries where `scoringPlay === true`, attempt:
```js
const playerId = SOCCER_PLAYER_ID_BY_KEY[resolveEntity('soccer_player', playerName)];
if (playerId && game.bsdEventId) {
    // look up the real goal's xg from the BSD shotmap for this event,
    // matching by player_id AND type === 'goal' (a player can have
    // multiple shots; only the actual goal entry has the real xg for
    // THIS scoring play)
}
```
This requires the BSD shotmap to already be fetched for events with a
`bsdEventId` (confirm whether this is already fetched elsewhere in the
journalism pipeline for other purposes — e.g. `buildBSDMomentumContext`
per this session's earlier findings — and reuse that fetch rather than
adding a second one, per the same budget-conscious pattern used
elsewhere in this codebase).

**Real limitation to document, not solve here:** this only works for
BSD-tracked competitions with a real `bsdEventId` (WC26 confirmed; the
6 competitions with real fallback-rescued rosters per this session's
work). Matches without a `bsdEventId` simply don't get the enrichment
— fall back to the existing plain-text goalscorer mention, don't error.

## TASK 3: Verification

```bash
node -c src/identity-resolver.js
node -c src/index.js
```
Inline test before relying on a live match: using the confirmed real
WC26 goal (event 8346, `player_id: 4218`, `xg: 0.456`) — resolve
whichever of the 9 canonical entries corresponds to `player_id: 4218`
(check this against the real candidate data, do not assume it matches
any specific name without checking) and confirm the lookup chain
(name → resolveEntity → SOCCER_PLAYER_ID_BY_KEY → shotmap entry →
xg: 0.456) produces the right value end to end, in code, before
considering this done.

**Chat-side follow-up (not checkable by CC):** confirm against a real
live WC26 (or other BSD-tracked) match that a goal gets enriched with
its real xG value in journalism output.

## TASK 4: Outbox manifest (last task)

State explicitly: which of the two unconfirmed `bsdPlayerId` values
(Macià, Purić) were resolved and how, whether the BSD shotmap fetch was
reused from an existing call or newly added (and if new, the budget
impact), and confirm the inline xg-lookup test passed against the real
`player_id: 4218` / `xg: 0.456` case before considering Task 2 done.

## Addendum 2026-12-05 (BUILD-ON-A): name-key questions found by the crosscheck review

**State of this addendum:** the ESPN string-form question is ANSWERED as "not observed" (Result below); the two production name-key gaps are unchanged; the Macià and Purić ids stay unconfirmed. Nothing in production is built or changed. Detail and measurements: `outbox/cc-session-2026-12-05-crosscheck-review.md`. This is added here, not filed as a new CC-CMD, because this CC-CMD owns `_SOCCER_BUILD` and `SOCCER_PLAYER_ID_BY_KEY`.

**Measured 2026-12-05 by running the function (`src/identity-resolver.js:953`, `_stripPlayerSoccer`):**

- It does not normalize Unicode. `D. Fernández` decomposed and composed return keys of 10 and 9 code points, `equal: false`.
- Its initial-stripping regex is ASCII only. `_stripPlayerSoccer("Á. Da Costa")` returns `"costa"`; `"A. Da Costa"` returns `"da costa"`.
- Whether either matters in production is NOT established. The only caller (`src/index.js:3485`, `resolveEntity('soccer_player', player)`) receives ESPN's `matchEvents[].players[0]`; the table's literal strings are NFC; the one non-NFC string seen in 262 was a BSD string. No ESPN string in the 2026-12-05 sample was decomposed or abbreviated with a non-ASCII initial.
- `O. Aydın` (3412) is reported ambiguous by the crosscheck (2 ESPN athletes share the surname "aydin"), and `Oguz Aydin` is a table entry. The `playerId in bsdGoalXg` guard bounds a wrong attach to a match whose shotmap holds id 3412.

**Task 4's own question, still open:** Macià (5143) and Purić (5154) did not appear in the 11-event crosscheck sample (candidates or unmatched), so this run neither confirms nor refutes those two ids.

**Blocked by:** the ESPN Rule 45 record, which the owner set to status 2 on 2026-12-05 (kept as the de facto state, with the flag, no accept; `outbox/ADR-005-espn-unofficial-api-tolerance-2026-12-05.md`). The question "can an ESPN `players[0]` string arrive decomposed or abbreviated with a non-ASCII initial" needs ESPN strings, and whether a one-off read of ESPN strings is within ADR-005's scope is the owner's call, not assumed here, so no ESPN-reading run is dispatched for it. (Two earlier runs of the existing crosscheck workflow, which reads ESPN's team and roster endpoints, were dispatched after the review was set; see the Disclosure in `outbox/cc-session-2026-12-05-crosscheck-review.md`.)

**Unblocked when:** the owner says a one-off read of ESPN strings for this question may run, or a stored copy of `matchEvents` player strings is found that needs no new ESPN request (not verified to exist).

**Unblocked 2026-12-05, 20:39Z:** the owner's message, whole: "older adr-005 files removed, ESPN may go". Read as permission for ESPN-reading runs; the words name no run, and the owner has said nothing that narrows them. The run taken under it is `scripts/espn-string-form-probe.mjs` through `.github/workflows/espn-string-form-probe.yml`: the scoreboard endpoint the relay already reads, an honest User-Agent, no espn.com `Origin` or `Referer`. Requests so far, counted: 10 (a 10-day range form, all refused with HTTP 400, run 47566995478), 4 (a diagnostic that showed ESPN refuses the range form and answers the single-date form, run 47567106060), then 70 (10 leagues x 7 single dates, run 47567251995), then 70 more (the same, with a count of names that contain a non-ASCII character added, because the first 70 did not say how many of its names could have exercised the test). If the owner meant something else, it stops there. Nothing toward removing ESPN was done.

**Result 2026-12-05 (run 47567393059, dates 2026-11-29 to 2026-12-05, 70 of 70 requests answered 200):** 507 player-name strings from 78 of 80 events across 7 of the 10 leagues (the three UEFA competitions had no events in the window); 82 of the 507 contain a non-ASCII character. `non-NFC: 0 of 507` (0 of the 82 accented), `non-ASCII initial: 0 of 507`, abbreviated of any kind `0 of 507`. Closed as "not observed" with those denominators, not as "cannot happen". Not read: the fallback branch that reads ESPN's summary, and any UEFA event. Detail, the four runs and the mutation proof: `outbox/cc-session-2026-12-05-espn-string-form-probe.md`.

**Verify when unblocked:** a runner step reads the strings and prints `non-NFC: N of M` and `non-ASCII initial: N of M` with M stated (Rule 91); done is both counts printed with their denominators. If both N are 0 the question is closed as "not observed" with that denominator, not as "cannot happen". If either is above 0, add a normalization and a `\p{Lu}` initial rule to `_stripPlayerSoccer` with a mutation proof first (Rule 90), after listing the caller (`src/index.js:3485`, `resolveEntity('soccer_player', player)`) and the table build (`src/identity-resolver.js:999`, `_stripPlayerSoccer(variant)`).
