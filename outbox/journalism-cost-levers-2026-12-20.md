# Journalism cost levers — the full-slate read (Task 2 and 3 of `docs/CC-CMD-2026-12-19-journalism-cost-levers.md`)

**Read at:** 2026-12-20 06:00Z to 06:30Z, the armed read `trig_016Co9XcwBzEZ8cLCWRJ6bEA`. **Method (Rule 73):** `SELECT` only on `field-archive` (`cc49101c-0569-4d41-8e7a-be139cde4f26`) through the Cloudflare connector, plus `GET /quality/prompt-records` on the production relay. Nothing was written to production and no production file was changed. **Conditions:** Saturday 2026-12-19 evening ET through the early hours of Sunday: NBA, NHL, CFB, NFL, EFL and the four big soccer leagues, live and final games.

**Coverage (Rule 91), printed with every table below:** the record covers only the FIRST-PASS prompt of a `game-brief` job whose `briefs` row was stored. It does not hold retry prompts, judge prompts, refused live briefs, hash-skipped jobs, other job types, or the integrity-repair writer. `prompt_chars` is therefore the first-pass input only; `proxy_calls` counts every call the job made (first pass, retries, judge); `elapsed_ms` is the job's wall time. **n = 403 records, 94 briefs, 87 games, 2026-12-19 21:39:15 to 2026-12-20 05:48:13.** Sites with rows: `cron-game` 369, `nhl-final` 33, `game-complete` 1. Sites with 0 rows: `wc-result`, `golf-round`.

## Result

The largest measured lever is not on the original list. **181 of 403 records (44.9%) re-sent a prompt byte-identical (same `prompt_sha`) to the previous write of the same brief.** They used 525 of 1,230 proxy calls (42.7%), 1,136,935 of 2,486,643 first-pass prompt characters (45.7%) and 591,924 of 1,449,874 ms of job time (40.8%). Of the 309 records that have a previous write at all, 181 (58.6%) are identical to it. For the cron's finished-game recaps it is 164 of 164.

## Lever 6 (new): a finished game is regenerated from an identical prompt every time its one-hour dedup entry expires

| Where | Records | Has a previous write | Identical prompt to it | Calls on those | First-pass chars on those | Job ms on those |
|---|---|---|---|---|---|---|
| `cron-game`, `game_recap` | 223 | 164 | **164** | 469 | 1,014,123 | 519,727 |
| `nhl-final`, `game_recap` | 33 | 16 | 15 | 50 | 111,390 | 65,547 |
| `cron-game`, `game_live` | 146 | 129 | 2 | 6 | 11,422 | 6,650 |
| `game-complete`, `game_recap` | 1 | 0 | n/a | 0 | 0 | 0 |
| all | 403 | 309 | 181 | 525 | 1,136,935 | 591,924 |

Same `game_hash` as the previous write (a looser test, 198 records, 579 calls, 1,237,233 chars, 652,662 ms) includes 17 live records whose hash repeated but whose prompt text differed, so the identical-prompt figures above are the ones to read.

**Mechanism, from the source and then tested against the records (Rule 100):**
- The cron enqueue (`src/index.js` ~L10181) and the queue consumer (~L23554) each skip a job only when KV `brief:game:<id>` still holds a `contextHash` equal to the new `gameHash`.
- That entry is written with `expirationTtl: 3600` (~L23673). After an hour it is gone, the next cron tick sees no entry, and the finished game, still on the ESPN board, is generated again from the same data.
- The prediction that follows is that no same-prompt repeat arrives sooner than 3,600 s. Measured: **0 of 183 cron-site repeats (164 recap + 19 live, same-hash test) are under 3,600 s; minimum 3,622 s, maximum 4,589 s.** The premise survived the one query that could refute it. It is consistent with the TTL; the KV entries themselves were not read, so expiry is inferred, not observed.
- 50 of the 77 recap briefs were written exactly 4 times, 18 once, the rest 2 to 7 times (`SELECT writes, COUNT(*)` grouped by brief). One example (`game_recap_bundesliga_401884692`) was written at 22:31:51, 23:32:35, 00:47:32 and 02:01:47 with the same `game_hash` `2876027c` and 6,180 prompt characters each time.

**The column a durable check would read holds the same hash:** for the latest record of each of the 59 `cron-game` recap briefs, `briefs.context_hash` equals the record's `game_hash` (59 of 59 joined, 59 of 59 equal; `SELECT COUNT(*), SUM(p.game_hash = b.context_hash) FROM prompt_records p LEFT JOIN briefs b ON b.id = p.brief_id WHERE p.id IN (SELECT MAX(id) ... GROUP BY brief_id)`).

**Quality side: not measured.** The stored brief is overwritten on every regeneration and `briefs` keeps only the last text and score, so whether a later sample beat the earlier one cannot be read. Nothing here shows the repeats improved a brief. Nothing here shows they did not.

**Owner decision:** whether a finished game whose hash is unchanged since the last stored brief should be skipped for good (a durable check against `briefs.context_hash`, which already holds the hash, instead of a one-hour KV entry). If every identical repeat were skipped, the slate would have made 525 fewer calls of 1,230 (an upper bound: it assumes no skipped repeat was the first good brief after a refusal; no cron-site repeat was under 3,600 s, so no refusal-retry pattern shows here).

## Lever 1: the voice judge's rubric (14,161 characters per judged draft)

- Re-measured at HEAD: `_buildVoiceJudgePrompt` returns 14,811 characters for a 650-character draft and 15,811 for a 1,650-character one, so judge input = **14,161 + draft length**.
- Stored drafts are short: mean 339 characters over the 94 latest briefs (n = 94, 90 of them joined to a `briefs` row written within 60 s of the record), so a judge call is about 14,500 characters against a mean first-pass prompt of 6,170 (n = 403).
- **The done condition's formula, `judge_chars / (judge_chars + prompt_chars)` with both terms from the records, cannot be filled from the records.** They hold no `judge_chars` and no `layers_fired`; a two-call brief is either first pass plus judge, or first pass plus one retry with no judge (the judge is skipped once any earlier layer fires, `src/journalism-quality.js` L2273), and the record cannot say which.
- Bounds that can be stated: if the second call of each two-call record (n = 68 of 403, 16.9%) is the judge, its share of that brief's input is 14,501 / (14,501 + 6,170) = **70.2%**. Over the whole slate the judge's share of all input characters is **between 0 and about 53%** (53.4% if every record was judged exactly once and every other extra call was a retry of the full prompt; the arithmetic is 403 × 14,501 = 5,843,903 judge characters against 2,486,643 first-pass plus 2,616,080 retry).
- **Closing that range needs Task 1 (`layers_fired`).** The quality side (the judge's fail rate, `quality_score` under a shorter rubric) is not in the record and was not measured.

## Lever 2: retries re-send the full prompt

Calls per record (n = 403): 2 calls 68, 3 calls 250, 4 calls 81, 5 calls 4; mean 3.05. 827 calls beyond the first pass; how many are retries and how many are judges is the same unanswered split as lever 1.

## Lever 3: regenerations per game

| Brief type | Briefs | Records | Writes per brief (mean) | Max |
|---|---|---|---|---|
| `game_live` | 17 | 146 | 8.59 | 12 |
| `game_recap` | 77 | 257 | 3.34 | 7 |

Live games regenerate on a changed state (`computeLiveGameHash`), 129 of 146 live records have a previous write and only 2 of those carry an identical prompt, so most live regenerations are for a changed prompt. Whether 12 writes in an evening is the right freshness is the owner's call. NHL games carry two `briefs` ids (the consumer's `nhl:` form and the completion path's), so 94 briefs cover 87 games.

## Lever 4: the static share of each prompt

Approximate, from mean body length (the stored `body` still holds its `{{block:<id>}}` placeholders, so the body is slightly over-counted and the static share slightly under-counted): `game_live` 5,818 characters of which 648 is body, so 88.9% static (n = 146); `game_recap` 6,371 of which 1,054 is body, 83.5% static (n = 257). `cron-game` rows carry style rules and no voice register (369 of 369); `nhl-final` carries the register (33 of 33); the one `game-complete` record carries both and is 12,360 characters, about twice any other site's mean (n = 1; why was not read).

## Lever 5: which model answers

Still not recorded. Needs `answering_model` (Task 1).

## Per-site cost (n and mean, first pass)

| Site / sport / type | n | Mean prompt chars | Mean calls | Mean ms |
|---|---|---|---|---|
| cron-game NHL game_live | 62 | 5,778 | 3.42 | 3,947 |
| cron-game EFL Championship game_recap | 44 | 6,209 | 2.66 | 2,933 |
| cron-game EFL League One game_recap | 44 | 6,180 | 2.80 | 3,067 |
| cron-game EFL League Two game_recap | 40 | 6,158 | 2.98 | 3,385 |
| cron-game NBA game_live | 40 | 6,206 | 3.23 | 4,163 |
| nhl-final NHL game_recap | 33 | 7,432 | 3.36 | 4,558 |
| cron-game CFB game_live | 29 | 5,544 | 3.10 | 3,499 |
| 9 smaller groups (Bundesliga, EPL, La Liga, NFL live, NHL recap, Serie A, CFB recap, NBA recap, NFL recap) | 110 | 5,480 to 6,665 | 2.50 to 4.08 | 2,934 to 4,696 |
| game-complete NHL game_recap | 1 | 12,360 | 3.00 | 2,872 |

## Verified in the same read (Rule 89 artifacts)

- `GET /quality/prompt-records?date=<d>&verify=pre-game-line`: 2026-12-19 `checked: 105`, `line-matches-row: 105`, every other verdict 0, `ok: true`; 2026-12-20 `checked: 118`, `line-matches-row: 118`, every other verdict 0, `ok: true`. The debrief `Pre-game:` line is the pre-game brief's text in 223 of 223 recorded debrief prompts. The earlier read was 1 of 1.
- The `game-complete` site now has a row (`game_recap_nhl_2026020569`, 2026-12-19 23:16:53): `full=1` returns 12,360 characters, SHA-256 equals the stored `prompt_sha`, 0 `{{block:` placeholders. Verified at n = 1. `wc-result` and `golf-round` still have 0 rows and stay STAGED.

## What the owner decides

1. **Lever 6, the durable skip for an unchanged finished game** (largest measured: 42.7% of calls). Rule 5 and the quality gates are untouched by it; the open question is whether a regeneration of an unchanged final ever earns its cost.
2. **Task 1, `layers_fired`, `answering_model` and token counts on `prompt_records`** (a column added to a production table). Without it, levers 1, 2 and 5 cannot be split from each other.
3. **Lever 3, a minimum interval between live regenerations** (a freshness decision).
4. **Lever 4, the voice register at the cron site** (the cron prompt carries style rules and no register; what the register buys is unmeasured).
5. The judge itself stays as ruled (`CC-CMD-2026-07-16-journalism-quality-gate-redesign.md`, `CC-CMD-2026-07-17-structured-voice-judge.md`); this read proposes nothing that removes it.

## Not measured

The judge's fail rate; `quality_score` before and after any lever; retry and judge calls separately; the answering model; token counts and any price (no price is in this document; the 2026-07-16 comparison's figures are over 14 days old and unverified); whether regenerated text differs from the text it replaced; why the `game-complete` prompt is 12,360 characters.

## Reproduce

```
SELECT brief_type, site, COUNT(*) records, SUM(prev_sha = prompt_sha) same_prompt_as_previous, SUM(CASE WHEN prev_sha = prompt_sha THEN proxy_calls ELSE 0 END) calls_same_prompt FROM (SELECT *, LAG(prompt_sha) OVER (PARTITION BY brief_id ORDER BY recorded_at) prev_sha FROM prompt_records) GROUP BY brief_type, site;
-- gap test: WITH g AS (SELECT game_hash, LAG(game_hash) OVER (PARTITION BY brief_id ORDER BY recorded_at) prev_hash, CAST(strftime('%s', recorded_at) AS INTEGER) - CAST(strftime('%s', LAG(recorded_at) OVER (PARTITION BY brief_id ORDER BY recorded_at)) AS INTEGER) gap_s, site FROM prompt_records) SELECT site, COUNT(*), MIN(gap_s), MAX(gap_s), SUM(gap_s < 3600) FROM g WHERE prev_hash = game_hash GROUP BY site;
curl -s "https://field-relay-nba.jeffunglesbee.workers.dev/quality/prompt-records?date=2026-12-20&verify=pre-game-line&limit=1"
```
