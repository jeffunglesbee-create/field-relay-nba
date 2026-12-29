# Session 2026-12-29: layer 2d-score reads final-score claims only, and cuts a sentence that still claims a wrong one

**Owner orders:** "Build option 2. Design change approved" (read three digits; flag a pair only when it claims THIS game's final score); "We want correct scores however it gets done" (a bare-zero side is a score); "Re: re-write sentence with wrong score. We want correct scores; however it gets done" (a sentence that still carries a wrong final after the retry is dealt with).
**CC-CMD:** `docs/CC-CMD-2026-06-24-layer-2d-score.md`, section "DESIGN CHANGE 2026-12-29, as built" (BUILD-ON-A: added to it, no new CC-CMD). The design, the premises with the command that tested each, the numbers and the list of what still flags are there; this record does not repeat them.
**Head at start:** `2cd5cf9b` (the lineups lane; origin/main at `e44e59c3` after the merge). **Branch:** commits go to `main` and to the session branch.

## 1. What was built

- `src/journalism-quality.js`: section "2d-score: which hyphenated pairs are claims about THIS game's final score": the pair reader (three digits, hyphen or en-dash), `SCORE_RESULT_WORDS` (96), `SCORE_NON_FINAL` (17 named shapes), the headline score line, the sentence splitter (`scoreSentenceSpans`), `scoreContradictions`, `cutScoreContradictions` and the chain's last step `2d-score-cut`. The retry stays one retry; the cut costs no proxy call.
- **A cut, not a digit rewrite.** The owner allowed both. A rewrite of the digits turns a sentence that names the wrong winner into one that names the wrong winner with the right score, and turns a pair the rule misread into a false statement. A cut sentence is missing, never false. The price: 11 of 16,931 stored sentences (0.065%), 3 of them an earlier game's score.
- `scripts/check-score-claims.mjs`: 15 rows, **165 of 165 mutants caught**; run by `deploy.yml` and `guards.yml` under `if: always()`. `outbox/score-claims-replay-2026-12-29.mjs` (`.out` regenerated against the final module) and `outbox/score-claims-census-2026-12-29.mjs` (`.log`).
- `src/gio-journalism.js`: a comment-only correction (the Voice line's comment said the layer retried any `N-N`).

## 2. The second offline review, and what it changed

Ten agents (workflow wf_ee3747e0-e7b), told to work offline on copies: blind labellers for 729 bare-zero-side pairs, three code attackers, one attacker of the check. Their findings were measured, not taken on trust:

| finding | action |
|---|---|
| `76ers`/`49ers` team names read as a final; "to finish 12-10"; "finishing 2-3 with a solo home run" | fixed, with an S4 example and a mutant each |
| the period exemption swallowed "in 11 innings", "in extra innings", "an extra-inning 7-6 victory", "its third straight 105-99 win", "across the four quarters" (the guard was bypassed by an optional "the") | fixed (`SCORE_WHOLE_GAME` and two guards), five S5 lookalikes, six mutants |
| "and lead the Premier League" read as a lead noun | fixed, S5 lookalike, mutant |
| sentence ends hidden behind `loss.)` and `105-95.**`; initials `C.J.`; a sentence that opens with a star | fixed (closers, star, `^[A-Z](?:\.[A-Z])*$`), the span takes the closers, S6 and S12 examples, mutants M9g to M9j and M10d |
| the headline rule needed ASCII team names | loosened (ampersand, digit-led, particles), 3 S6 examples, 3 mutants |
| the cut counted an echoed header towards its floor and removed the blank line `stripEchoedHeader` needs | fixed: the header is kept, the floor counts prose after it; S12 and a mutant |
| a refused cut left no trace | `layers_fired` gets `2d-score-cut-refused`; S12 and a mutant |
| a non-string text threw | returned as it was; S12 and a mutant |
| eight safe result words | measured with `cand.mjs`, one process per word: +9 own pairs read, 0 of 6,359 others flagged; added; S6 and a mutant |
| an own-score sentence guard | built and **reverted**: it broke S1's original contract and saved 1 brief in 5,602 |
| 582 of 767 single-edit mutants survived the check | the check went from 14 rows and 105 mutants to 15 rows and 165: S15 pins every result word, noun, abbreviation, quote character and closer; the retry prompt and guards, the floor, the gap rule and the cut's place in the chain are pinned in S8 and S12; S13 pins the string forms of a score; S11 reads the workflow step as a step; S14 takes the best of three runs; the harness removes its copies when an anchor fails |

Two things the review's own checks showed that the rule could not fix: the capital-letter initials rule makes the table entries `u.s`, `d.c`, `l.a`, `n.y`, `n.j`, `u.k` redundant in capitals (the first run of the new mutants caught `D.C.` and `V.` surviving for that reason); S15 and S6 pin them in lowercase, where only the table reads them.

## 3. Measured, with the denominator (Rule 91)

`node outbox/score-claims-replay-2026-12-29.mjs corpus.jsonl` (5,602 of 6,689 post-game briefs joined to a final; 1,087 not joined; `game_live` excluded):

- the old rule fires on 2,583 briefs (46.1%); the new one on 11 (0.20%);
- own pairs read as a final-score claim: 4,710 of 5,108 (92.2%), a recall proxy;
- non-own pairs flagged: 11 of 6,359; the cut acts on 11 of 5,602 briefs and removes 11 of 16,931 sentences; refused 0; briefs still holding a wrong final after the cut 0 (must be 0);
- the 11 read by hand: 8 contradictions with the stored final, 3 earlier games' scores (two NBA "107-106", one MLB "15-1 loss Tuesday").

Blind labels (729 bare-zero-side pairs, labelled without seeing the rule): of 5 wrong finals, 0 kept out; of 178 correct finals, 162 read (91%); 1 non-claim flagged.

## 4. Verified here, and what is not

| claim | verified by | at |
|---|---|---|
| the check holds | `node scripts/check-score-claims.mjs`: 15 of 15 rows | 2026-12-29 |
| every row can fail | `node scripts/check-score-claims.mjs --mutate`: 165 of 165 caught (the first run caught 161 and named four faults, each fixed: two equivalent mutants made redundant by the initials rule, one mutant whose anchor produced a syntax error, one that outran its timeout under the best-of-three timing) | 2026-12-29 |
| the cut leaves no wrong final | the replay's must-be-zero line: 0 | 2026-12-29 |
| pathological inputs stay cheap | `perf.mjs`: 14 pathological inputs, the slowest 332 ms (200 KB of "1-2"), and S14 | 2026-12-29 |
| the deploy and guard workflows run it | S11 reads the step; the full `deploy.yml` sweep on the final tree is recorded in the commit that lands this | see section 5 |

**Not verified:** anything on the live relay. `layers_fired` is not stored, so neither the retry rate nor the cut rate can be read after the deploy; the first live brief that carries `2d-score-cut` leaves no stored trace. The deploy itself is confirmed by `/deploy/verify` (section 5). Recall on real wrong claims is measured only by the proxy above and by the review's constructed forms (about 96%, its own measure, not re-run).

**Residuals, with the unblock criterion for each** (none is deferred work: each is a limit of the rule that the record states):

- A refused cut ships a wrong score (a brief that is one wrong sentence): 0 of 5,602 stored briefs. Unblocked when something reads `layers_fired`; the marker exists now.
- Comma-form scorelines are never read (56 of 5,636 briefs by the review's count); a wrong winner with the right digits is never flagged; a pair more than 4 words from its result word is not read. Each needs the owner's go (a wider reading changes what the retry spends proxy calls on).

## 5. Landing

(filled in at the commit: the sweep's step count, the push, the deploy run, the `/deploy/verify` output.)
