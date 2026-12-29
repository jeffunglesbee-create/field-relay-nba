# CC-CMD — faster, cheaper journalism: measure the levers from the prompt record, then rank them (nothing changes in production until the owner rules)

**Status:** PARTIAL — Tasks 2 and 3 done 2026-12-20 (`outbox/journalism-cost-levers-2026-12-20.md`, n = 403 records; it found lever 6, identical-prompt regeneration after the one-hour dedup entry expires: 181 of 403 records, 525 of 1,230 proxy calls); Task 1 waits for the owner; task 4 was ruled 2026-12-27 and is built, its done condition STAGED until a full day after the deploy. Filed 2026-12-19 from the owner's "Analysis: we'll want the options that lead to faster, cheaper journalism" and the clarification "The faster and cheaper refers to the journalism production not the backend build". The instrument exists (`f84f0b6a`, deployed 2026-12-19 21:37Z; `GET /quality/prompt-records`); the first read is n = 6 and ranks nothing. Task 1 needs an owner decision (a column added to a production table). Tasks 2 and 3 ran on the full slate of 2026-12-19 evening (the read armed for 2026-12-20 06:00Z). BUILD-ON-A: searched `docs/CC-CMD-*.md` by content (`voice judge`, `voiceRegisterFor`, `proxy call`, `journalism cost`); the CC-CMDs that own the judge and the pricing are named in "Rulings that stand" and nothing here undoes them.

## Why this is a CC-CMD (Rule 87.4)

The session that built the prompt record could say what the records contain and could not rank levers from six rows. The ranking is work, so it is filed rather than left as a remark. Session doc: `outbox/cc-session-2026-12-19-prompt-records.md`.

## Probe block (run first, Rule 87.1)

```
cd /home/user/field-relay-nba && git log --oneline -5
grep -an "callProxy(" src/journalism-quality.js | wc -l
grep -an "layers_fired.length === 0 && retries < maxRetries" src/journalism-quality.js
node --no-warnings -e 'import("./src/journalism-quality.js").then(m=>{const j=m._buildVoiceJudgePrompt("x".repeat(650));console.log(j.length)})'
curl -s "https://field-relay-nba.jeffunglesbee.workers.dev/quality/prompt-records?date=$(date -u +%F)&limit=1" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);console.log(JSON.stringify(j.coverage),JSON.stringify(j.by_site))})'
```

## What was measured (Rule 73: date, method, conditions)

- **The voice judge prompt is 14,811 characters for a 650-character draft; the rubric alone is 14,161.** `_buildVoiceJudgePrompt` imported from `src/journalism-quality.js` at `3d400b59`, 2026-12-19, a 650-character placeholder draft. The generation prompts recorded so far are 5,557 to 7,449 characters.
- **The judge runs on every first pass that no earlier layer retried**, and a retry never re-judges: `if (layers_fired.length === 0 && retries < maxRetries)` (`src/journalism-quality.js`, the 3b block; the comment above it says the judge "adds a mandatory extra call" and that re-judging would cost "a third call for minimal gain"). A clean brief therefore costs at least two proxy calls.
- **Every retry re-sends the whole prompt** with a correction appended (`prompt + "\n\nCRITICAL CORRECTION..."` and the other retry builders; the judge-fail retry is `[prompt, '', '── VOICE CORRECTION ──', ...]`), so the static voice and style blocks travel again on each retry.
- **First production records (`field-archive`, `prompt_records`, 2026-12-19 21:39:15Z to 21:46:35Z, n = 6, conditions: Saturday late afternoon, six consumer writes):**
  - proxy calls per brief: 2 (1 brief), 3 (3), 4 (2); mean 3.17. Elapsed 3,066 to 4,658 ms; mean 3,991 ms.
  - prompt size 5,557 to 7,449 characters, of which 82.3% to 91.3% is static block text (`prompt_blocks`): 4,941 to 6,799 characters. The game-specific body is 642 to 1,122 characters.
  - by site: `cron-game` 4 rows, mean 5,769 characters, 3.5 calls, 3,903 ms, 0 carry the voice register; `nhl-final` 2 rows, mean 7,448 characters, 2.5 calls, 4,168 ms, 2 carry it.
  - storage: the 6 records are 37,971 characters whole and are held as 4,421 characters of body plus 21,966 characters in 4 shared blocks.
- **Not measured:** which layer made each extra call (the record counts calls, not layers); the answering model (`briefs.model` holds the model the relay asked for, `claude-haiku-4-5-20251001` on the consumer paths, not the one that answered: the answering model is only in the proxy's `X-FIELD-Model` response header, CLAUDE.md "Journalism Model"); tokens (nothing here counts them); money. The 2026-07-16 comparison CC-CMD states per-token prices; that is older than 14 days and has not been re-verified, so no cost in money is computed anywhere in this CC-CMD.
- **Regeneration (`briefs`, since 2026-12-05, `SELECT` only, 2026-12-19):** all 611 `game_live` cron rows were rewritten at least once. `briefs` keeps one row per brief and its last `updated_at`, so the number of rewrites per game is unknown until the records have a day in them.

## The levers, each stated with what is known and what would decide it

1. **The judge's rubric (14,161 characters per judged brief).** Known: the size and that it runs on clean first passes. Open: the share of briefs it fails (the call that earns its cost) and what a shorter rubric or a sampled judge does to `quality_score`. Cost side from the record; quality side from the judge verdicts and `quality_score`.
2. **Retries re-sending the full prompt.** Known: they do. Open: how many calls are retries versus the judge (needs `layers_fired`, Task 1).
3. **Regenerations per live game.** Known: the cron's `gameHash` changes with status, period and score (`computeLiveGameHash`), so each change is a full job. Open: how many per game per evening, from the record's rows per `brief_id`. A minimum interval per game is a freshness decision, not an engineering one.
   **Read 2026-12-29** (`prompt_records`, `SELECT` only, 12-20 to 12-28; `game_live` covers pre-game text too, told apart by the `Status:`
   line of each stored prompt). In-play: 1,500 writes, 4,815 proxy calls, 3.21 calls a write, 186 to 1,052 calls a day (mean 535, median
   414). Per played game starting at or after 10:00 UTC (224 games): about 6.3 texts, about 20 calls; NBA 7.1, NHL 5.75, NFL 7.9, CFB 7.6,
   soccer 4.9. Games still in play after 02:59 UTC get no new text (the cycle's hours). Pre-game text stored under the same type: 2,144
   writes, 6,417 calls (713 a day), 1,898 of the writes with the same state hash as the one before. Replaying a minimum gap over the
   in-play writes: 30 minutes keeps 751 (268 calls a day), 60 minutes keeps 497 (177 a day). A gap rule needs the state the stored text
   was written in: the KV entry holds `isFinal:false` for both pre-game and in-play, so a time-only rule would also delay the first in-play
   text. Not measured: the slate brief's calls, failed or retried jobs, the answering model, money, and whether anyone reads these texts.
4. **The static share of each prompt** (82% to 91% so far). Known: the cron per-game prompt carries style rules and no voice register, `nhl-final` carries the register. Open: what the register buys at the cron site (earlier measurement: CBB's register is 13,628 characters against 7,687 for soccer, and no CBB recap exists in the window).
5. **Which model answers.** Open: not recorded. A provider-side cache for a stable prefix can only be judged once the answering model and the proxy's response fields are known.
6. **A finished game regenerated from an identical prompt (found by the 2026-12-20 read).** Known: the dedup entry `brief:game:<id>` is written with `expirationTtl: 3600` (`src/index.js` ~L23673) and both the cron and the consumer skip only while it lives; 181 of 403 records re-sent a prompt with the same `prompt_sha` as the previous write of that brief, 164 of 164 for the cron's recaps with a previous write, and no cron-site repeat came sooner than 3,622 s. Open: whether a later sample ever beat the one it replaced (only the last text and score are kept). A durable check against `briefs.context_hash` is an owner decision (Task 4).

## Rulings that stand (read before touching any lever)

- `docs/CC-CMD-2026-07-16-journalism-quality-gate-redesign.md` and `docs/CC-CMD-2026-07-17-structured-voice-judge.md`: the voice judge is a deliberate quality gate with a circuit breaker and no re-verdict; this CC-CMD proposes nothing that removes it. A change to it needs the owner's ruling and a measured quality side.
- `docs/CC-CMD-2026-08-23-finality-dimension.md` (field-laboratory), ask A1: the live-brief refusal retry is a quality gate; leave it.
- `docs/CC-CMD-2026-07-16-gemini-model-comparison.md`: "No production config changed as a result of this dispatch alone" is the precedent for a measurement-only CC-CMD. Same here.
- CLAUDE.md: RELAY-IS-DUMB, Rule 5 (a record write never breaks journalism), `wrangler.toml` bindings and cron frequencies are not touched.

## Tasks

1. **Owner decision, then build:** extend the record with `layers_fired` (from `runQualityChain`'s result), `answering_model` (the proxy's `X-FIELD-Model` header) and any token counts the proxy response carries. It is a column added to `prompt_records` on `field-archive` (a production DDL change on an insert-only table), so it waits for the owner's yes. Probe first: read what `callProxy` can return today without changing its type.
2. **DONE 2026-12-20: read a full slate** (after 2026-12-20 06:00Z, `recorded_at >= '2026-12-19 21:38:00'`, `field-archive`, `SELECT` only):
   ```
   SELECT site, sport, brief_type, COUNT(*) n, ROUND(AVG(prompt_chars)) chars, ROUND(AVG(proxy_calls),2) calls, ROUND(AVG(elapsed_ms)) ms FROM prompt_records GROUP BY site, sport, brief_type ORDER BY n DESC;
   SELECT proxy_calls, COUNT(*) FROM prompt_records GROUP BY proxy_calls ORDER BY proxy_calls;
   SELECT brief_id, COUNT(*) writes FROM prompt_records GROUP BY brief_id HAVING writes > 1 ORDER BY writes DESC LIMIT 20;
   ```
3. **DONE 2026-12-20: write `outbox/journalism-cost-levers-<date>.md`:** one table per lever with the measured size and its denominator, the quality side named for each, and the owner's decision list. Each figure carries its n (Rule 91). Characters and calls only unless the owner supplies a price.

4. **Owner decision, then build: skip an unchanged finished game for good.** Today both the cron enqueue (`src/index.js` ~L10181) and the consumer (~L23554) dedup on KV `brief:game:<id>`, which expires after 3,600 s, so a finished game is regenerated from an identical prompt about hourly. The fix to price is a second check against `briefs.context_hash` (the column already holds the hash) in the cron enqueue, for a final game only, kept inside Rule 5 (a failed read falls through to the current behaviour). Probe (run 2026-12-20, passed): `briefs.context_hash` equals the record's `game_hash` for the latest record of each of the 59 cron recap briefs, 59 of 59; rerun it at build time, since a mismatch means the column is not the same hash and the fix is not this one. Mutation first (Rule 90): a harness that makes the check pass on a different hash must fail. Done when a second slate's records show 0 same-prompt repeats for `game_recap` at `cron-game` (query in the artifact's "Reproduce" section), with the quality side stated: the stored text and `quality_score` of those briefs before and after. Waits for the owner's ruling on lever 6.
   **Ruled and built 2026-12-27** (owner: "fix the excess recap writing"; `outbox/cc-session-2026-12-27-recap-written-once.md`). Two things the text above did not have: (i) the hourly rewrite was also what kept a finished recap on the card, so the skip puts the stored row back in KV (`src/stored-recap.js`) and is not a bare skip; (ii) the NHL finals path (`promptSite: nhl-final`) repeated too (63 of its 64 rewrites since 2026-12-26 had the same input) and takes the same check. Probe rerun 2026-12-27: `context_hash` equals the latest `game_hash` on 64 of 64 cron recaps and 36 of 36 NHL recaps. The done condition now reads 0 same-prompt repeats for `game_recap` at `cron-game` and `nhl-final`. STAGED until deployed.
   **2026-12-28** (owner: "push without rewriting"; `outbox/cc-session-2026-12-28-recap-no-rewrite.md`): "same input" for the `nhl-final` writer now means the same facts (teams, score, three stars), not the same prompt. Its prompt hash had rewritten stored recaps after each wording change (11 stored recaps after the 2026-12-27 19:35Z deploy, which added the shot line). Rows stored before this are kept.
   **2026-12-28** (owner: "Yes to both"; `outbox/cc-session-2026-12-28-wc-writer-keeps-recap.md`): the World Cup result writer (`promptSite: wc-result`) takes the same check. It had none: every request for a finished group-stage date asked for the recap again and the queue wrote the stored row over.
   **Games not yet started, approved by the owner and built 2026-12-29**: a pre-game text is rewritten only when the writer would be given other facts than last time; rewrites of games in play are unchanged (`src/stored-pre-game.js`, `scripts/check-pre-game-once.mjs`). "Same facts" is the same prompt, the odds provider's spelling aside. This rule replayed over `prompt_records` (cron-game, `game_live`, prompts with `Status: Scheduled.`), 2026-12-20..28: 1,287 of 2,144 writes would not have been asked for (327 of them apart from the write before only in that spelling), 3,870 of 6,417 proxy calls. The first write of each game after the deploy stands (rows stored before it hold no facts hash). STAGED until deployed. Done when this returns 0 over a day of rows written after the deploy: `SELECT COUNT(*) FROM (SELECT replace(body,'Line (Draft Kings):','Line (DraftKings):')||block_ids k, LAG(replace(body,'Line (Draft Kings):','Line (DraftKings):')||block_ids) OVER (PARTITION BY brief_id ORDER BY recorded_at, id) prev FROM prompt_records WHERE site='cron-game' AND brief_type='game_live' AND instr(body,'Status: Scheduled.')>0 AND recorded_at >= '<deploy time>') WHERE k = prev`.

## Done condition (Rule 89, an artifact)

`outbox/journalism-cost-levers-<date>.md` exists, prints n for every table, names the judge's share of input characters per clean brief as `judge_chars / (judge_chars + prompt_chars)` with both terms from the records, lists the regenerations per game, and states for each lever what the owner must decide. No production file is changed by this CC-CMD until the owner rules on a lever.
