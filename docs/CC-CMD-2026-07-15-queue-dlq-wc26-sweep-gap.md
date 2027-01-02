# Claude Code Command — JOURNALISM_QUEUE failure visibility + WC26 finals sweep gap

**Date:** 2026-07-15
**Repo:** jeffunglesbee-create/field-relay-nba (sole)
**Branch:** main — commit directly, do not create a feature branch or PR.

git remote get-url origin | grep -q field-relay-nba || { echo "WRONG REPO — this CC-CMD targets field-relay-nba"; exit 1; }; git pull; git log --oneline -5.

Write findings to outbox/queue-dlq-wc26-sweep-gap-2026-07-15.md. Commit the outbox manifest with `[skip ci]` in the message.

## CONTEXT

Session `wc26-archive-audit-brief-backfill-2026-07-15.md` (commit `e41178b`) found and manually repaired 8 WC26 finals with no brief, then documented two structural gaps behind that outage without fixing them — this CC-CMD closes both. **Re-probe all line numbers below against current HEAD before writing any code — the source has moved since this doc was written and CLAUDE.md's own line references are already known-stale in places (e.g. it currently cites `handleJournalismCycle` at line 5504; live grep on 2026-07-15 found it at line 6144).**

**Gap 1 — no failure visibility on the `game-brief` queue route.** `wrangler.toml` lines 149-157 define `JOURNALISM_QUEUE` with `max_retries = 3` and no `dead_letter_queue` config. Inside the queue consumer (`async queue(batch, env, ctx)`, `src/index.js` line 14835), the `job.type === 'game-brief'` branch (starts line 14842) catches its own failure at line 14997 and does: `if (msg.attempts >= 3) { msg.ack(); } else { msg.retry(); }` — on final failure the message is just acked and silently dropped, zero forensic trail. Contrast with the *other* route in the same `queue()` handler, the `jobId` branch (starts line 15004): on final failure (line 15066) it writes a `{status:'failed', error, failedAt}` marker to `FIELD_JOURNALISM` KV before acking, so `/journalism/result/:jobId` can report it. The `game-brief` route has no equivalent KV key to poll, so a failed WC26 (or any sport's) game-brief job is invisible until someone manually audits `briefs` against the game tables, as happened this session.

**Gap 2 — WC26 brief generation has no fallback for games nobody re-requests.** Traced live (confirmed via grep on 2026-07-15): `writeWCResult(db, game, env, ctx)` (`src/index.js` line 2037) is called from exactly 2 sites, both at lines 3693/3695, both inside `if (env.WC2026_DB) { const finals = games.filter(g => g.state === 'final'); ... }` nested inside the `/v2/games?sport=wc26` ESPN-adapter route. This means a WC26 game only ever gets a brief job enqueued when some client happens to request `/v2/games?sport=wc26&date=X` for the date it went final. `handleJournalismCycle` (`src/index.js` line 6144, cron every 15 min per `wrangler.toml`) never calls `writeWCResult` and has no WC26-specific finals sweep — confirmed via grep, `writeWCResult` and `handleJournalismCycle` appear in entirely separate call graphs. If no client ever requests a given date after the games there go final (plausible for older tournament dates once client traffic moves on to the current slate), those games silently never get a brief, indefinitely — exactly what happened to the 8 games repaired manually this session.

**Constraints from CLAUDE.md — read before writing code:**
- Do NOT change cron frequencies. Any sweep fix must run inside an *existing* cron-fired function (`handleJournalismCycle`, fires every 15 min) — do not add a new `scheduled()` trigger or cron entry.
- Do NOT modify `wrangler.toml` bindings without explicit approval. A true dead-letter queue requires adding a `dead_letter_queue` key to the `[[queues.consumers]]` block (`wrangler.toml` lines 153-157) and provisioning the DLQ resource via the Cloudflare API/dashboard — that is a `wrangler.toml` binding change and is **out of scope for this CC-CMD without a separate, explicit approval step**. TASK 1a below is scoped to the code-only fix (a KV failure marker, mirroring the `jobId` route's existing pattern) specifically to stay inside that constraint; do not touch `wrangler.toml`.
- Rule 78 (API-COST-A): a periodic sweep must not redundantly re-enqueue games that already have a brief. It must check real coverage (a D1 query against `briefs`, accounting for the `espn:`-prefix quirk documented in the audit session — `briefs.game_id` may be stored as either bare `{eventId}` or `espn:{eventId}` depending on which write path produced it) before enqueueing anything.
- Rule 76 (FALLBACK-CAP-A): this sweep is fallback #2 for brief coverage (request-triggered `writeWCResult` is #1). Do not add a third fallback layer on top of it — if the sweep itself needs a fallback, that means the sweep's design is wrong and needs to be fixed directly, not patched with another layer.

## TASK 0 — Probe

1. Re-confirm all line numbers cited above against current HEAD (`grep -n "async function writeWCResult\|async queue(batch\|job.type === 'game-brief'\|max_retries\|dead_letter_queue\|async function handleJournalismCycle" src/index.js wrangler.toml`).
2. Confirm live whether any other queue job type besides `game-brief` and the `jobId` route exists in the `queue()` consumer, and whether any of them share the same silent-drop gap as `game-brief` — TASK 1a's fix should cover all of them if the same pattern recurs, not just `game-brief`.
3. Confirm live (D1 query against `WC2026_DB`/`ARCHIVE_DB`) the current count of WC26 finals with no matching `briefs` row (using the `LIKE`-based match from the audit session, not exact match, to avoid the same `espn:`-prefix false negative). This is today's real baseline, not the "8" from the prior session — new finals may have completed since.
4. Check whether `handleJournalismCycle` already iterates a `LEAGUES`-style table per sport (CLAUDE.md and inline comments reference one near this function) that WC26 sweep logic could hook into, versus needing a standalone block.

## TASK 1a — Fix: failure visibility for `game-brief` queue jobs

Add a KV failure marker on final failure for the `game-brief` route, matching the existing pattern in the `jobId` route (`src/index.js` ~line 15066-15080) as closely as makes sense for this route's own key shape (likely something under `brief:game:{eventId}:failed` or a similar convention — check for an existing convention before inventing one, per Rule 62). This does not require a wrangler.toml change and does not require a new binding — it reuses `FIELD_JOURNALISM`, already bound.

Do not attempt a true Cloudflare dead-letter queue in this task — that is the explicitly out-of-scope wrangler.toml change described in CONTEXT. If the KV-marker approach turns out to be insufficient for some reason found during TASK 0, stop and report why rather than silently escalating to a wrangler.toml edit.

## TASK 1b — Fix: WC26 finals coverage sweep

Add a check inside `handleJournalismCycle` (or a function it already calls each cycle) that, for WC26 specifically: queries finalized games from `WC2026_DB` lacking a matching `briefs` row (LIKE-based match per TASK 0.3), and for each gap found, triggers the same real generation path already used by `writeWCResult` — either by calling `writeWCResult` directly with the missing game's data, or by re-deriving the minimal inputs it needs. Do not duplicate `writeWCResult`'s logic into a second implementation (Rule 62) — reuse the existing function.

Bound the sweep's blast radius explicitly: decide and document how many missing games it will backfill per 15-min cycle (e.g. all found, or a capped batch) so a large historical gap doesn't cause a single cron cycle to enqueue an unbounded number of LLM calls at once. State the reasoning for whatever cap (or no-cap) decision is made.

## TASK 2 — Verify

- `node --check src/index.js`: clean.
- TASK 1a: real forced test — simulate 3 failed attempts on a synthetic `game-brief` job (or trace the code path manually if a live simulation isn't practical) and confirm a KV marker is written before the final ack, with no change to the retry/ack behavior for attempts 1-2.
- TASK 1b: real live test — using a synthetic or currently-known-missing WC26 final (re-run TASK 0.3's query first to find one, or synthesize a test row clearly tagged as a test and delete it after), confirm one `handleJournalismCycle` cron cycle (or a manually-triggered equivalent, e.g. via whatever admin/force endpoint already exists for this cron — check before assuming one needs to be added) fills the gap without needing a `/v2/games` request for that date.
- Confirm via direct D1 query that the sweep does NOT re-enqueue any WC26 game that already has a brief (no redundant regeneration for already-covered games — this is the Rule 78 check).
- Live re-run of TASK 0.3's coverage query post-fix: confirm 0 gaps remain (or document why a residual gap is expected, e.g. a very recently-finalized game not yet due for its next sweep cycle).

## DONE CONDITION

`game-brief` queue jobs that exhaust retries leave a real, queryable failure record (not silent). WC26 games that go final are guaranteed a brief within one `handleJournalismCycle` cycle (~15 min) regardless of whether any client requests `/v2/games?sport=wc26` for that date — verified live, not assumed. No wrangler.toml changes made. No redundant regeneration of already-covered games, verified via direct query.

**Confidence scoring:**
- TASK 0 (20 pts): correct, current-HEAD line numbers; correct live count of the real current coverage gap (not reused from the prior session); correctly determines whether other job types share the same silent-drop pattern
- TASK 1a (25 pts): failure marker written on final failure only, matches an existing real convention (not invented from scratch if one already exists), zero wrangler.toml changes, zero change to attempts-1/2 retry behavior
- TASK 1b (35 pts): sweep correctly reuses `writeWCResult` (no duplicated logic), correctly bounds its own blast radius with stated reasoning, runs inside the existing 15-min cron (no new cron entry), verified live to close a real gap without redundant regeneration
- TASK 2 (20 pts): real tests for both fixes, real live coverage-gap query before and after, real confirmation of no redundant regeneration

Do not commit unless confidence >= 95. If score < 95, report verbatim and stop. Automate follow-ups. No fallbacks, only fixes.

---

## ADDED 2027-01-02: the pass had stalled. Cause, repair, and three things recorded but not built

Added to this work order because it built the pass (BUILD-ON-A). Session doc: `outbox/cc-session-2027-01-02-wc-sweep-stall.md`.

### What was read

Production, 2027-01-02 at about 06:05 UTC, by running the pass's own two reads by hand (`wc_results` in `wc2026`, recap rows in `field-archive`):

| listed as unwritten | group | match (UTC date) | recap under its own id | recap under the older id the writer keeps |
|---|---|---|---|---|
| 760454 | I | Norway 3-2 Senegal (06-23) | no | yes, `game_recap_wc26_football:1489401` |
| 760455 | J | Jordan 1-2 Algeria (06-23) | no | yes, `game_recap_wc26_football:1489400` |
| 760459 | K | Colombia 1-0 Congo DR (06-24) | no | yes, `game_recap_wc26_football:1539008` |
| 760465 | C | Scotland 0-3 Brazil (06-24) | no | yes, `game_recap_wc26_football:1489406` |
| 760466 | A | South Africa 1-0 South Korea (06-25) | no | yes, `game_recap_wc26_football:1489407` |
| 760469 | D | Paraguay 0-0 Australia (06-26) | no | none |
| 760477 | G | New Zealand 1-5 Belgium (06-27) | no | none |

Coverage of this table: all seven rows the pass listed, of 72 group matches in `wc_results`.

### Cause

Two things together.

1. The pass matched recap rows to matches on `game_id`. Five finished recaps sit under a row whose `game_id` is an api-sports id, so the pass listed their matches as unwritten at every tick. The writer (`writeWCResult`) keeps those recaps through its own list, `WC_RECAP_UNDER_OLDER_ID`, and returns without writing, so the five never left the list.
2. The pass took the three oldest listed matches and only then read the tried mark. Once the three oldest were matches of the first kind and carried the mark, all three places were held at every tick.

The two matches with no recap under any id, 760469 and 760477, are sixth and seventh by date and were never asked for.

Not read: the tried marks themselves (this session has no read path to the production KV). Which matches carry one is derived from the pass's order and from the four `prompt_records` rows of 2027-01-01 (03:01:11, 03:01:15, 03:01:17 and 03:16:12 UTC), not observed.

Why it started on 2027-01-01: the archive correction of 2026-12-31 moved 37 texts written during play out of the recap type (owner: "Mid game text is not a recap but should be kept."). Matches that had only such a text became unwritten, and the pass began on them in the next dead hours.

### Repair

Two commits on `main`, one concern each.

- `fdc398f8a`: in `pickWC26BriefGaps`, a match counts as written when the row the writer would keep exists (read from the writer's own list, with the type and source conditions the writer's restore uses), and the tried mark is read before the places are counted, as `pickNextBackfillDate` does for its dates. The caller no longer reads the mark and still writes it after each attempt.
- `efbc46af6`: the writer's instruction gives the brief's length in words ("two or three sentences"), not as a figure.

Kept as this work order set them: three matches a tick, inside the existing cron, no new binding, no second safety net on top of the pass (Rule 76: the pass itself was repaired), and no request for a match that already has a recap (Rule 78: the five older rows now count).

Checks: `scripts/check-stored-recap.mjs` runs the real scheduled handler over SQLite with the seven result rows above and the nine older row ids, 114 of 114 (29 rows new; 12 of them were red on the source as it was). `scripts/mutate-stored-recap.mjs`, 48 of 48 on-purpose breaks caught (11 new). Not covered by either: the live deploy, the real KV, a real model's answer.

### The four recaps the pass wrote on 2027-01-01

`game_recap_wc26_espn:760441`, `:760443`, `:760445` and `:760452` were written six months after their matches. Read against `wc_results` and ESPN's match summaries:

- Each states table facts that are true of the final table and false after that match (for example Mexico on nine points after their second match; Morocco level on points with Brazil before Brazil had played a second match).
- Three of the four carry a 2-3 figure (a scoreline, a goal difference, a record) that the prompt did not hold. The prompt's only 2-3 was the instruction's "2-3 sentence": once in each prompt body, in no static block (`prompt_records` and `prompt_blocks`, read 2027-01-02). This is an association, not a proven cause: the line has read that way since 2026-06-13 and no World Cup match recap stored before carries a 2-3.
- The goals, minutes and the sending-off they name agree with ESPN (760441 Romo 50'; 760443 Galarza 2', Almirón sent off 45'+3'; 760445 Saibari 2'; 760452 Salah 67', left foot, for 1-2).
- The club named beside each player is not in the prompt and was not checked against anything. Nothing here says any of them is wrong.

A before-and-after for the four texts, deletions only plus one capital letter, is in `outbox/recap-corrections-2027-01-02-wc-late-recaps.json` (the format `scripts/apply-recap-shot-corrections.mjs` reads; the file is also the saved copy). **Not applied.** It is a stored-text change and waits for the owner's yes. (Applied 2027-01-02; see "Stored texts" below.)

### Recorded, not built

Each with the condition that would make it worth building. None of them is waiting on anything today: after 760469 and 760477 there is no open group match.

1. **The table shown to the writer is the table of the day the pass runs.** The prompt labels it "after this result". True when the recap is written right after the match, false for a late write. Build when: a group recap has to be written after a later match of its group is stored. For 760469 and 760477 the label is true, because both are final-matchday matches and the other match of each group that day is stored. A build would compute the table as of the match from `wc_results`; my estimate is about 1.5 hours.
2. **The day the pass gives a recap row.** The pass sends the match's UTC date at 00:00 UTC as the start, and the row's day is the ET day of that instant, which is the UTC date minus one. Right for a match that kicked off in the ET evening, a day early for one that kicked off earlier in the ET day: the row of 760445 is dated 2026-06-18 and the match was played on 2026-06-19 ET (kickoff 22:00 UTC). For the two open matches the rule gives the right day (760469 kicked off 2026-06-26 02:00 UTC, 760477 2026-06-27 03:00 UTC). A one-row date move for 760445 is in `outbox/column-corrections-2027-01-02-wc-late-recap-day.json`. **Not applied**; it waits for the owner's yes.
3. **The prompt's `Date:` line is the UTC date, and recaps quote it.** 760441 says "on 06-19" of a match played on the evening of 06-18 ET, and 760443 says "on 06-20" of a match played on 06-19 ET. 29 of the 161 World Cup match recaps in the archive carry a month-day token (counted 2027-01-02); which of the other 27 are a day late was not checked.

Also seen and left alone: the same "2-3 sentence" form in the NHL, generic, golf-round and pre-game writers. Two of those lines are pinned by other checks and none of their stored texts was read for this.

### Done condition of this addition

After the two commits are deployed, at the first tick in the dead hours (03:00 to 09:59 UTC):

1. `SELECT id, date, word_count, created_at FROM briefs WHERE id IN ('game_recap_wc26_espn:760469','game_recap_wc26_espn:760477')` in `field-archive` returns two rows, or `SELECT brief_id, recorded_at FROM prompt_records WHERE site = 'wc-result' AND recorded_at > '2027-01-02 06:00:00'` shows the two requests and the chain refused the text. Either way each new text is read against ESPN and `wc_results` before it is called right.
2. The pass's list, computed as in "What was read", is empty.

**Not met yet when this was written:** the commits were local. **Met on 2027-01-02, read 08:16 to 08:29 UTC:** next heading.

### The done-read of this addition (2027-01-02): met

The three commits went to `main` at 07:31 UTC inside the merge `849e6ae30`. Deploy run 53266552390 published the Worker at 08:13:28 UTC and ended green at 08:14:04 UTC (250 of 250 steps; its verify job green at 08:14:33 UTC). Guards run 53266552418 on the same commit ended green at 08:25 UTC (130 of 130 steps). The first tick after the deploy was 08:15 UTC.

**1. Both rows exist.** Read from `field-archive` at 08:17 UTC with the first query above:

| id | row day | words | written (UTC) |
|---|---|---|---|
| `game_recap_wc26_espn:760469` | 2026-06-25 | 90 | 2027-01-02 08:16:05 |
| `game_recap_wc26_espn:760477` | 2026-06-26 | 96 | 2027-01-02 08:16:08 |

`prompt_records` holds one `wc-result` row for each (08:16:06 and 08:16:09 UTC), two proxy calls each. Both row days are the ET day of the kickoff (02:00 UTC on 06-26, 03:00 UTC on 06-27), as point 2 of "Recorded, not built" said they would be.

**2. Each text read against ESPN's summary and `wc_results`** (ESPN read at 08:17 UTC; all six matches of each group read from `wc_results`; each request's prompt read from `prompt_records`):

| match | statement in the recap | read |
|---|---|---|
| 760469 Paraguay 0-0 Australia | a scoreless draw | right: full time, 0-0 |
| | Irvine and Gómez booked | right: yellow cards at 46' and 77' |
| | "a 2-1 record for the United States at the top" of "the final group standings" | right: two wins and one defeat, six points, first |
| | Australia and Paraguay "locked on four points" | right: each has one win, one draw and one defeat |
| | "on 06-26" | the UTC date; the match kicked off at 22:00 ET on 06-25 |
| 760477 New Zealand 1-5 Belgium | Trossard scored twice | right: 28' and 50' |
| | Just's "84th-minute strike" | right |
| | De Bruyne and Saelemaekers scored | right: 66' and 90'+4' |
| | "the 2-1 halftime lead" | **false**: Belgium led 1-0 at half-time (ESPN's period scores) |
| | Belgium "top of Group G" on "five points"; New Zealand "without a win" | right: Belgium and Egypt have five points each and Belgium's goal difference is +4 to Egypt's +2; New Zealand drew one and lost two |
| | "this 06-27 clash" | the UTC date; the match kicked off at 23:00 ET on 06-26 |

Not checked: the six clubs named in brackets.

**3. The pass's list is empty.** Computed at 08:19 UTC as in "What was read", from the pass's own two reads and its read of the older rows: `wc_results` holds 72 group matches; 67 have a recap row whose `game_id` carries their ESPN number; the other five (760454, 760455, 760459, 760465, 760466) each have the older row the writer keeps, and all nine rows named in `WC_RECAP_UNDER_OLDER_ID` exist. The pass has nothing left to ask for.

**What the read adds.**

- Neither new text carries a "2-3" figure. Three of the four texts written under the old instruction did. Two texts is a small count; the link between the instruction and the figure stays a measured association.
- "2-1" is in five of the six late texts, and only 760469's is true. The prompt of 760477 holds no "2-1" and no half-time score in its own part (`prompt_records.body`). The voice block both prompts open with (`prompt_blocks` id `4ad1566fe2b632d9`, 7,687 characters, first recorded 2027-01-01 03:01 UTC) holds a worked example that reads "to make it 2-1, which is how it stayed". Read once, an association and no more: no cause is claimed and the block was not changed. Every writer opens with that block, so a change to it is a decision of its own.
- The prompt's `Date:` line still gives the UTC date (point 3 of "Recorded, not built"), and both new texts quote it. The pass has no match left to write, so nothing was built for it.

**Stored texts.** `outbox/recap-corrections-2027-01-02-wc-late-recaps.json` now holds six rows: the four of "The four recaps the pass wrote on 2027-01-01", unchanged byte for byte, and these two. 760469 loses " on 06-26" (90 words to 88). 760477 loses "06-27 " and "2-1 " (96 to 94), which leaves "the halftime lead had already signaled a long afternoon", true of a side 1-0 up. Deletions only. **Not applied**; it waits for the owner's yes, as does the one-row date move.

**Stored texts, applied (added 2027-01-02, 12:42 UTC).** Owner, 2027-01-02, answering my question that named these two changes: "All approved". The six recap corrections were written at 12:24:50 UTC (check run 53296917580, apply run 53296992885, `after: {"done": 6}`) and the row day of 760445 at 12:25:08 UTC (check run 53296917263, apply run 53296992737, `rows_changed: 1`). Read back through `GET /context/date/<day>` at 12:26:54 UTC: 6 of 6 served texts hash to the plan's new text, and 760445 is served under 2026-06-19. Undo: the same workflows with `mode=restore`. Record: `outbox/cc-session-2027-01-02-approved-corrections-applied.md`.
