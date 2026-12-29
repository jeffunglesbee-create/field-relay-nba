# CC-CMD: Layer 2d-score — Score Contradiction Check
**Date:** 2026-06-24  
**Repo:** field-relay-nba  
**Rule 87:** Self-completing. All probes, edits, verification, and outbox manifest run inside this session.

---

## CONTEXT

The Colombia 1-0 Congo DR brief scored 258/300 but contained "2-3 result" — a
score that contradicts the actual result in the prompt. Layer 2d (stat
verification) only checks for **omissions**: stats from the prompt that are
missing from the text. It does not check for **contradictions**: scores in the
text that conflict with the known result. Layer 2d-score closes that gap.

Root cause confirmed: the brief opens with "Colombia's 1-0 win" (correct) so
2d passed — "1-0" was present in the text. The "2-3" appeared later as a
hallucinated stat. Score contradiction = different check than omission.

---

## PROBE BLOCK — read before writing anything

1. Read `src/journalism-quality.js`. Find the `runQualityChain` function.
   Locate the `// 2d: stat verification` block (around line 640). Confirm:
   - It ends with `layers_fired.push('2d')`
   - The next block is `// 2e: cross-sport hallucination`
   - There is NO `2d-score` block between them yet

2. Confirm `runQualityChain` receives `opts` and that `opts.game` is
   destructured or accessible. Check the function signature and how `game`
   is accessed inside the function (e.g., `const { sport, game, matchupNote,
   scoreThreshold, maxRetries } = opts` or direct `opts.game`).

3. Confirm `opts.game` shape: `{ home, away, homeScore, awayScore }`.
   Check one existing call site (e.g., the queue consumer at line ~11138)
   to confirm `homeScore`/`awayScore` field names (not `home_score`).

---

## TASK 1 — Add `2d-score` block to `runQualityChain`

Find the exact boundary between `2d` and `2e`. It will look like:

```javascript
    if (retried && retried.length > 30) { text = retried.trim(); retries++; layers_fired.push('2d'); }
  }

  // 2e: cross-sport hallucination
```

Insert the new `2d-score` block in that gap:

```javascript
    if (retried && retried.length > 30) { text = retried.trim(); retries++; layers_fired.push('2d'); }
  }

  // 2d-score: score contradiction — verifies no score in the text contradicts
  // opts.game's known result. Distinct from 2d (which catches omissions):
  // 2d fires when a stat from the prompt is absent; 2d-score fires when a
  // DIFFERENT score appears in the text. Both orientations (home-away and
  // away-home) are valid. Requires opts.game with homeScore + awayScore.
  // Active for any relay-scored brief where the game object is known
  // (WC queue consumer, MLB brief, Night Owl, Stakes Brief, J2 Series).
  if (game?.homeScore !== undefined && game?.awayScore !== undefined
      && retries < maxRetries) {
    const hs = game.homeScore, as_ = game.awayScore;
    const valid = new Set([
      `${hs}-${as_}`, `${as_}-${hs}`,   // hyphen
      `${hs}\u2013${as_}`, `${as_}\u2013${hs}`, // en-dash
    ]);
    const scoreMatches = [...text.matchAll(/\b(\d{1,2})[\u2013-](\d{1,2})\b/g)];
    const contradictions = scoreMatches
      .map(m => `${m[1]}-${m[2]}`)
      .filter(s => !valid.has(s) && !valid.has(s.split('-').reverse().join('-')));
    if (contradictions.length) {
      const correct = `${hs}-${as_}`;
      const retryPrompt = prompt +
        `\n\nSCORE CONTRADICTION: Your draft contains "${contradictions[0]}" but ` +
        `the actual result is ${game.home ?? 'home team'} ${correct} ` +
        `${game.away ?? 'away team'}. Remove all incorrect scores. Use only ` +
        `the real result in your rewrite.`;
      const retried = await callProxy(retryPrompt);
      if (retried && retried.length > 30) {
        text = retried.trim(); retries++; layers_fired.push('2d-score');
      }
    }
  }

  // 2e: cross-sport hallucination
```

**Notes for CC:**
- Use `as_` (with underscore) to avoid the reserved word `as` in JavaScript.
- The `\u2013` is the en-dash character — write it as a unicode escape in the
  source, or as the literal `–` character, whichever is already consistent with
  the surrounding code style in this file.
- If `game` is accessed via `opts.game` rather than a destructured `game`
  variable, use `opts.game?.homeScore` etc. to match the existing pattern.
  Read the actual destructuring at the top of `runQualityChain` to confirm.

---

## TASK 2 — `node --check` verification

```
node --check src/journalism-quality.js
```

Must pass with no errors.

Also grep:
```
grep "2d-score" src/journalism-quality.js
```
Must return exactly 2 matches: the comment and the `layers_fired.push('2d-score')` line.

---

## TASK 3 — Unit-level proof

Add an inline proof immediately after the block as a comment — do not add
a runtime test, just document the expected behavior for the next reader:

```javascript
  // PROOF (Colombia 1-0 Congo DR brief, Jun 24 2026):
  // Text contained "2-3 result". valid = {"1-0","0-1","1–0","0–1"}.
  // "2-3" ∉ valid → contradiction fired → retry with SCORE CONTRADICTION.
  // Without this layer: 2d passed (text had "1-0" in opening line),
  // 258/300 score shipped with fabricated score mid-brief.
```

Place this comment directly after the closing `}` of the 2d-score block,
before the `// 2e:` line.

---

## TASK 4 — Commit + deploy

```
fix: Layer 2d-score — score contradiction check in runQualityChain

Catches briefs that state the correct score in one sentence but contradict
it elsewhere with a hallucinated result. Distinct from Layer 2d (missing
stats): 2d catches omissions, 2d-score catches contradictions.

Fires only when opts.game carries homeScore + awayScore (set by WC queue
consumer and client brief callers after JQ game-context fix). Validates
both hyphen and en-dash score forms; accepts both home-away and away-home
orientations as valid.

Root cause: Colombia 1-0 Congo DR brief (Jun 24) scored 258/300 but
contained "2-3 result". Opening line had correct "1-0" so 2d passed.
2d-score would have caught the contradiction and retried.
```

Push. Deploy must succeed.

---

## TASK 5 — Outbox manifest

Write `outbox/cc-layer-2d-score-2026-06-24.md` with:
- What Layer 2d does vs what 2d-score adds (omission vs contradiction)
- The Colombia brief as the root-cause example
- Where in the chain it fires (between 2d and 2e)
- The `valid` set logic (both orientations, both dash types)
- Why `as_` not `as` (reserved word)
- When it's active (requires opts.game.homeScore/awayScore)
- Commit hash + deploy status
- grep output confirming 2 matches for `2d-score`

Commit `[skip ci]` and push.

---

## DONE CONDITIONS

- [ ] `2d-score` block present between `2d` and `2e` in `runQualityChain`
- [ ] `layers_fired.push('2d-score')` present
- [ ] `node --check src/journalism-quality.js` passes
- [ ] grep `2d-score` → exactly 2 matches (comment + layers_fired)
- [ ] PROOF comment present after the block
- [ ] Deploy green
- [ ] Outbox manifest committed [skip ci]

---

## FINDING 2026-12-29: the score pattern cannot see a three-digit score

Found while measuring a real backfill brief (`outbox/gio-editorial-real-backfill-2-2026-12-29.md`). The pattern in this layer, `/\b(\d{1,2})[\u2013-](\d{1,2})\b/g`, allows one or two digits on each side. Run on four strings: it matches "94-84" and "28-13", and returns nothing for "113-92" and "115-106". An NBA final is three digits on at least one side in most games, so for basketball this layer neither confirms the game's own score nor flags a wrong one, and a prior brief quoted with a three-digit score is invisible to it. Soccer, hockey and baseball scores are unaffected.

Not fixed here, and not filed as a new CC-CMD: widening the pattern changes what 2d-score retries on across every sport that calls the chain, and the retry spends a proxy call. It needs its own commit with a before-and-after count over stored briefs (how many briefs a three-digit pattern would have flagged), a mutation that fails the check on purpose, and the owner's go. Until then the claim in `docs/CC-CMD-2026-12-28-gio-editorial-wiring.md` that a quoted prior score is retried holds for scores of one or two digits only.


---

## DESIGN CHANGE 2026-12-29 (owner: "Build option 2. Design change approved"), as built

**Owner orders, in order.** (1) "Build option 2. Design change approved": read three-digit scores, and flag a hyphenated pair only when it is a claim about THIS game's final score, not any `N-N`. (2) On the bare-zero filter: "We want correct scores however it gets done" (a side that scored nothing is a score; `2-0` and `0-0` are read). (3) On what to do with a sentence that still has a wrong final after the one retry: "Re: re-write sentence with wrong score. We want correct scores; however it gets done". Session doc: `outbox/cc-session-2026-12-29-score-layer.md`.

**The rule** (`src/journalism-quality.js`, section "2d-score: which hyphenated pairs are claims about THIS game's final score"). A pair `\b(\d{1,3})[–-](\d{1,3})\b` that is not the game's own score (either order) is flagged when (1) it is not one of the 17 NAMED non-final shapes (`SCORE_NON_FINAL`: three-part `4-3-2`, parenthesised, season span, record after / before / to, team record, penalties or aggregate, series, period score, lead or run, running score, deficit, comparison, date, stat line) and (2) a result word (`SCORE_RESULT_WORDS`, 96 entries: win, beat, defeat, loss, "closed out", "held off", "full time" and others) is within 4 words of it in the same sentence, or "final" stands beside it, or the pair is a headline score line ("Colchester 2–1 Port Vale | EFL League Two"). A side that is a bare `0` is a score; a token starting `0` followed by a digit (`06`, `05`) is a date half. A sentence ends at a stop (closing quotes, brackets and markdown stars may follow it) before a capital, a digit, an opening quote or a star, or at a line break; `St.`, `Mt.`, `U.S.`, `C.J.` and the other abbreviations and initials do not end one.

**What the chain does with it.** One retry, as before (the prompt names the wrong score and the real result). Then, as the last change made to the text, `2d-score-cut` cuts every sentence that still claims a wrong final (`cutScoreContradictions`; result fields `score_cut`, and `layers_fired` gets `2d-score-cut`). It costs no proxy call and needs no retry slot. If what is left would be shorter than `SCORE_CUT_FLOOR` (30 characters of prose after an echoed `FIELD GAME BRIEF` header, which is kept as it is), the draft stays and `layers_fired` gets `2d-score-cut-refused`: the brief is then the one wrong sentence, and it ships with that marker as the only trace.

**Why a cut and not a digit rewrite.** The owner's "however it gets done" allowed both. A rewrite of the digits would turn a sentence that names the wrong winner ("Orlando won 105-95" against a 113-92 Bucks win) into one that names the wrong winner with the right score, and would turn a pair the rule misread (a record, an earlier game) into a false statement about this game. A cut sentence is missing, never false. The price is a true sentence lost when the rule misreads a pair: 11 of 16,931 stored sentences (0.065%), 3 of them an earlier game's score (below).

### Premises, and the one command that tried to refute each (Rule 100)

| premise | command that tested it | result |
|---|---|---|
| the old rule over-fires because most `N-N` in prose are not final scores | `node outbox/score-claims-replay-2026-12-29.mjs <corpus>` (the BEFORE column replicates the old inline rule over stored text) | the old rule fires on 2,583 of 5,602 stored post-game briefs that join to a final (46.1%); the new one on 11 (0.20%). This is STORED text, the output after any retry; production firing is not recorded anywhere (`layers_fired` is not stored), so how many retries this saves is not known. |
| a result word near the pair separates a claim from a non-claim | the replay's "own pairs read as a claim" line: each game's OWN score is a known true final-score claim | 4,710 of 5,108 own pairs (92.2%). A recall PROXY: it assumes a wrong final is written in the shapes a right one is. |
| a blind reader agrees with the rule on bare-zero pairs | 729 bare-zero-side pairs labelled by independent readers who did not see the rule's verdict, then joined to it (workflow wf_ee3747e0-e7b; the label file lives in the building session's scratch and is not committed, so the table's counts are this record's only copy) | of 5 labelled wrong finals, 0 were kept out; of 178 labelled correct finals, 162 were read (91%); 1 pair labelled a non-claim was flagged. |
| window of 4 words | prototype at 3, 4 and 5 | 3: 91.4% recognised, 15 flagged; 4: 92.3%, 9 flagged; 5: 93.7%, 34 flagged. 4 kept. |
| an own-score sentence guard (do not cut a sentence that also carries the real final) removes false cuts | built, run through the check | it saved 1 brief of 5,602 (the MLB "edged the Braves 7-6 … rebounding from a 15-1 loss Tuesday") and broke S1's original contract ("the right score beside a wrong one must still leave the wrong one"). **Reverted**: a wrong score shipping is the worse error. |
| more result words read more own pairs without new false flags | `node cand.mjs <word>` in a fresh process per word, own-read gained and non-own newly flagged, over the same 6,359 non-own pairs | added `outlasting, stunned, throttled, thrashing, shocker, dominating, handed, settled`: +9 own pairs, 0 new flags. Measured and NOT added: `ended` (+4 own, 2 new flags: "ended the year at 4-8"), `edge`, `level`, and `outscored`/`outscoring` (+16/+17 own, 5/2 new flags: by the arithmetic of the cut, false cuts would outnumber the misses it fixes). |

### What still flags, read by hand (11 pairs in 11 briefs)

8 contradictions against the stored final: five Stanley Cup Final briefs that say "Carolina's 3-0 shutout" about games that finished 4-2, 3-5, 5-4, 4-3 and 4-5; CFB final 34-17 "defeating Sacramento State 17-17"; NBA final 121-113 "this 116-110 finish"; a World Cup brief with a "1-1 draw … with 5 minutes remaining" in a 3-2 final. 3 are earlier games' scores, cut as a true sentence lost: "107-106 comeback in Game 4" and "to win 107-106" (two NBA briefs) and "a 15-1 loss Tuesday". The cut leaves 0 briefs holding a wrong final (the replay's must-be-zero line).

### The two offline reviews, and what each changed

Round 1 was an earlier offline review of the first build. Round 2 (wf_ee3747e0-e7b, ten agents: blind labellers, three code attackers, one attacker of the check) found, and the build fixed: a team that starts with a digit (`76ers`, `49ers`) read as a final ("the 1-3 76ers in the loss"); "to finish 12-10"; a batting line "finishing 2-3 with a solo home run"; the period exemption swallowing "7-6 in 11 innings", "in extra innings", "an extra-inning 7-6 victory", "its third straight 105-99 win" and "across the four quarters" (its guard was bypassed by an optional "the"); "and lead the Premier League" read as a lead noun; sentence ends hidden behind `loss.)` and `105-95.**`; initials with dots (`C.J.`) ending a sentence; a headline score line that needed ASCII team names; the cut counting an echoed header towards its floor and removing the blank line that lets `stripEchoedHeader` find it; a refused cut leaving no trace; a non-string text throwing. The check attacker ran 767 single-edit mutants against `check-score-claims.mjs`: 582 survived all 14 rows (59 of 81 result words, 27 of 33 nouns, 17 of 19 abbreviations, every quote character (the attacker's counts), the floor, the gap rule, the position of the cut in the chain, the retry guards, the string forms of a score, and seven edits to the workflow step that stopped it gating). The check is now 15 rows and 165 mutants (it was 14 and 105): S15 pins every table entry by a sentence that fails without it; S12 pins the floor at 29 and 30, the gap rule, the header, the order of the cut after the voice retry; S8 pins the retry prompt in full and the retry guards; S13 the string forms; S11 reads the step as a step (its keys are exactly `if` and `run`, it sits under `steps:`, the job carries no `if` or `continue-on-error`); S14 takes the best of three runs and compares how the cost GROWS on the same machine (the same 20,000 pairs in one sentence against each in its own: clean 1.6 to 1.7, a pair reading ten times its context 5.0; doubling the sentences: clean 1.9 to 2.0, a restarted span search 3.7 to 3.8), because the first deploy run showed an absolute 400 ms budget leaves that mutant standing on a quiet machine (run 52505817854, "MUTANT SURVIVED: M-P1b"; it had been caught locally only under load); the harness removes its module copies when an anchor fails.

### Not fixed, with the number where one exists

- A refused cut ships a wrong score (single-sentence briefs): 0 of 5,602 stored briefs, 0.4 to 0.5% of wrong-final briefs by the review's own estimate (not re-run). Visible as `2d-score-cut-refused`; nothing reads it yet.
- Comma-form scorelines ("Cavaliers 130, Magic 112 | …": 56 of 5,636 briefs by the review's count, 1.0%) are never read: the original layer's blind spot, unchanged. A wrong winner with the right digits is never flagged. A pair beside modifiers beyond 4 words ("beat the visiting Denver Nuggets 105-99") is not read.
- Not changed, and said so because the cut makes them matter more: layer 2d (stat verification) forces prompt figures into the text and the cut can then delete the sentence that carries one; a cut can leave an orphan list marker or an unbalanced quote; a CRLF text leaves a lone CR; a 0-0 score switches the layer on for a live brief and cuts a prior-meeting sentence (UNVERIFIED whether the source sends "0" for a game not yet started).
- The archive scoring path (`src/index.js`, the call that passes `game: _archiveGameCtx`) stores the incoming `brief_text` unchanged and the score of the chain's final text, which is cut: read from source 2026-12-29, as for any retry.

### Check and gates

`scripts/check-score-claims.mjs`: 15 rows (S1 the original "2-3 result"; S2 three-digit; S3 own score never fires; S4 one example per named shape, 28 examples for 17 names; S5 lookalikes stay claims; S6 window, sentence, abbreviation, vocabulary, headline; S7 bare zero; S8 the chain driven by a stub proxy; S9 real stored sentences; S10 the layer holds no pattern of its own; S11 both workflows run it, read as a step; S12 the cut; S13 which games switch the layer on; S14 cost; S15 the tables) and `--mutate`: **165 of 165** mutants caught, each turning red the assertion it was written for. It runs in both `deploy.yml` and `guards.yml` under `if: always()`, in about four minutes.

### Not measured, said where it is read

- 1,087 of 6,689 post-game briefs have no final score to join and are in no number above; `game_live` briefs are excluded (their score is a running one).
- Recall on real wrong claims: the proxy above, and the review's constructed wrong finals (about 96% read, its own measure, not re-run).
- The production effect: `layers_fired` is not stored, so neither the retry rate nor the cut rate can be read after the deploy. The done condition is the check, the replay and the gates, and it is met; the first live brief carrying `2d-score-cut` in its `layers_fired` is not observable from a stored row.
- Nothing was run against the live relay.
