# ESPN string-form probe, and the afternoon's ESPN record (2026-12-05)

Session doc (Rule 67). Covers: the status-2 record of ADR-005, the ESPN-reading probe run on the owner's word "ESPN may go", and what was and was not measured.

## What the owner said, and how it was read

- 20:11Z, status: "status 2, headers later, which was an auto complete suggestion from claude" (whole). Recorded in `outbox/ADR-005-espn-unofficial-api-tolerance-2026-12-05.md`, Status; Drive copy `1cr9QopwFAjtOrtyVeOF6lnOzk4eGZJ0H`, 22,077 bytes, equal to the repo file at the time; superseded after Task 6 was recorded by `1JcM5klrYBzpbn0ZBjDU-KK9PGILh3Fl4` (22,940 bytes), and after the delegation sentence was corrected by `1ih3CALZMH0GdkRFTD32Y_5yZy1JKm16E` (23,237 bytes), and after the earlier-reading label was added by `1GUJmgxyCSMoKoiqralRk615hj6b62GLZ` (23,568 bytes), which is the current copy.
- 20:39Z: "older adr-005 files removed, ESPN may go" (whole). Read as permission for ESPN-reading runs; the words name no run. Checked in Drive at 20:42Z: the four older ADR-005 copies and the SUPERSEDED draft are no longer in the main folder (parent folder changed to `1MOug44aTMM2gJLI0hj_pMjW0ZMzQ7wPe`); they are NOT trashed. The current copy stayed in place. If the owner meant "remove ESPN" rather than "ESPN-reading runs may go", nothing toward removal was done.

## The probe

`scripts/espn-string-form-probe.mjs`, run through `.github/workflows/espn-string-form-probe.yml` (dispatch only). Question: does an ESPN player-name string reach `_stripPlayerSoccer` decomposed, or abbreviated with a non-ASCII initial? Source of those strings in production: ESPN's scoreboard `competitions[0].details[].athletesInvolved[].displayName`, the matchEvents builder in `src/index.js`.

| run | requests | answered 200 | what it was |
|---|---|---|---|
| 47566995478 | 10 | 0 | a 10-day `dates=START-END` range; all HTTP 400; the probe went red, as designed |
| 47567106060 | 4 | 2 | a diagnostic to one league: the range form is refused (400), a single date is answered (200), `limit=300` is not the cause |
| 47567251995 | 70 | 70 | 10 leagues x 7 single dates: 505 names, 76 of 80 events; did not count accented names |
| 47567393059 | 70 | 70 | the same, with that count added |

154 ESPN requests in all, 142 of them answered 200. An honest User-Agent (`field-relay-espn-string-probe/1.0`), no espn.com `Origin` or `Referer`.

**Result of the last run (47567393059), dates 2026-11-29 to 2026-12-05:**

| measure | count | of |
|---|---|---|
| player-name strings read | 507 (412 distinct) | 78 of 80 events, 10 leagues x 7 days |
| contain a non-ASCII character | 82 | 507 |
| not in NFC form (decomposed) | **0** | 507 (0 of the 82 accented) |
| contain a combining mark | 0 | 507 |
| abbreviated (a leading initial such as "A.") | **0** | 507 |
| abbreviated with a non-ASCII initial | **0** | 507 |

Three leagues (`uefa.champions`, `uefa.europa`, `uefa.europa.conf`) had 0 events in the window, so the UEFA competitions are not in the sample.

## What this does and does not show

- It shows that in 507 names (82 accented) from ESPN's soccer scoreboard on 2026-11-29 to 2026-12-05, none was decomposed and none was abbreviated. ESPN's `displayName` there is a full name.
- It does NOT show that ESPN cannot send such a string: one week, 7 of the 10 leagues in play, one endpoint.
- It did NOT read the fallback branch that production uses when `matchEvents` is absent (it reads ESPN's summary instead, `src/index.js` after the `matchEvents` branch), nor any UEFA event.
- Production is unchanged. `_stripPlayerSoccer` still does not normalise and still strips ASCII initials only; nothing observed here asks for a change. The one decomposed string seen earlier was a BSD string (`D. Fernández`, BSD id 751), which production does not pass to that function.

## How the probe was checked (Rule 90)

Its offline self-test has 14 assertions (the message of commit `b5c95c48` says 14; it had 13, and the non-ASCII one was added after). Six mutants were written, each anchor asserted unique and applied, and each was caught by the assertion meant for it with no crash: the NFC comparison forced false, the non-ASCII-initial rule narrowed to ASCII, the ASCII-initial rule widened, the details array dropped, the gzip check removed, and the non-ASCII test forced false. A first attempt at the mutants was invalid: the script crashed on load (the repo is `"type": "module"`, so `require` was undefined) and the mutants "failed" for that reason; the script was converted to an ES module and the mutants were re-run, checking each caught for its own reason.

## Not done, and why

- The 17 unmatched crosscheck names whose cause is unknown, and the ø/ł fold question: both need ESPN athlete records, not scoreboard strings. Not read.
- Macià (5143) and Purić (5154): unconfirmed; they were not in the crosscheck sample.
- Task 6 (the header practice): the owner said "later", then, after this probe work, answered "#1." (choice 1 of 3, leave it as is); recorded in ADR-005's Status. No code changed.
- The Status line's sentence in ADR-005 that scope and triggers were set under the owner's delegation: corrected 2026-12-05 on the owner's word "the delegation sentence" (the reply to Claude's offer to fix it). ADR-005 now says the owner's words name the status line and the wider reading was Claude's.
