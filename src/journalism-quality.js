// ═══════════════════════════════════════════════════════════════════════════
// FIELD Journalism Quality Module — JQ v3 (Jun 8 2026, 300-point scale)
// ═══════════════════════════════════════════════════════════════════════════
// Ports the full client-side journalism quality chain to the relay so that
// the live-browser path (J3 brief, J5 Night Owl, J2 series, MLB brief, Stakes
// brief) flows through the relay's quality gate before reaching the user.
//
// Patent posture: relay enforces journalism quality structurally, not via
// prompt-only guidance. Per ADR-002, this is editorial QUALITY enforcement
// (Boolean rule application: "contains banned phrase Y/N"), not editorial
// INTELLIGENCE (interest level computation). Rule enforcement is acceptable.
//
// All functions are pure — no DOM, no localStorage, no Web Crypto. Safe to
// run in the Cloudflare Worker runtime with 30ms CPU budget.
// ═══════════════════════════════════════════════════════════════════════════

// ── Layer 1: BANNED_PHRASES (mirrors browser FIELD_PROSE_STYLE) ─────────────
// ── Scoring eras ────────────────────────────────────────────────────────────
// CC-CMD-2026-08-13-jq-density-unit-fix TASK 3.
//
// Every entry here marks a change to `scoreProse` that makes scores on either
// side of it NON-COMPARABLE. This table exists because the previous such
// change did not record one, and the cost was measurable: two calibration
// rechecks (2026-07-16, 2026-07-17) burned themselves out asking "is the
// quality trend real" when the mlb_game mean fell 203.2 → 135.4 across the
// 6aed3bb boundary. Rescoring the corpus under one rubric later showed the
// two eras differ by 0.9 points on a 300-point scale — the entire 68-point
// drop was the formula. A rolling window that spans a boundary is comparing
// two different instruments and cannot tell you about the prose.
//
// Consumed by /quality/report, so anyone reading an alert sees the boundaries
// their window may straddle. Add an entry BEFORE deploying any scoreProse
// change that moves scores.
export const SCORING_ERAS = [
  {
    era: 2,
    from: '2026-07-16T01:36:49Z',
    deploy: '6aed3bb',
    change: 'Dim 1 redefined per-sentence; Dim 4 clamped to [0,1] (was unbounded). AMENDED 2026-08-24: this entry recorded one of 6aed3bb\'s two changes. The commit\'s own subject line names the other -- "replace 3b\'s numeric retry-accept gate with a qualitative voice judge" -- which deleted `const THRESHOLD = opts.scoreThreshold || 240` and the `score < THRESHOLD` retry trigger. That was right; the composite it gated scored this file\'s labeled anti-exemplar 214 and its real Exemplar A 136. But it orphaned ten call sites still passing scoreThreshold, plus getQualityTarget and loadQualityCalibration upstream of them, and nothing noticed for 39 days: measured 2026-08-24, a floor of 999 accepted a score of 126 with zero retries. AN ERA ENTRY MUST RECORD WHAT A COMMIT DID TO THE RETRY PATH, not only to the score, because a scoring change and a gating change are both changes to what quality means. Removed in 3536aca along with the guard that would have caught it, scripts/check-opts-keys-are-read.mjs.',
    measuredEffect: 'mlb_game stored mean 203.2 -> 135.4 (n=325 pre / 267 post); rescored delta +0.9',
    recordedRetroactively: true,
  },
  {
    era: 3,
    from: '2026-08-13T03:20:00Z',
    deploy: 'CC-CMD-2026-08-13-jq-density-unit-fix',
    change: "Dim 4 ratio unit: (properNouns+numbers)/sent -> numbers/sent, matching the FIELD_PROSE_STYLE rule it cites",
    measuredEffect: 'Dim 4 floored 91.2% -> 7.9% of briefs; mean contribution 0.35 -> 9.89 of 16 pts (n=592)',
    recordedRetroactively: false,
  },
  {
    era: 4,
    from: '2026-08-23T15:00:00Z',
    deploy: 'CC-CMD-2026-08-20-brief-data-quality ask 6b',
    change: 'SCALE reweighted toward the dimensions that separate finished prose from in-progress prose: arc 45->55, ctx 25->32, temporal 20->25, funded by voice 30->20, density 16->10, matchup 30->24. Nominal total unchanged at 300.',
    // Measured on the SAME 190 rows before and after, so this is a before/after
    // on identical prose rather than two samples that could differ for their own
    // reasons. scoreProse's total is linear in the per-dimension fractions, so
    // both weightings were evaluated from one scoring pass.
    measuredEffect: 'RECORDED AS 6.4 -> 11.5 pts; THE LIVE EFFECT IS 4.5 pts at 1.8x the standard error, which the script itself calls INDISTINGUISHABLE from noise (n=80/class, 2026-08-24, outbox/rescore-quality-6b-20260824T051526Z.json). The 11.5 was a candidate weighting evaluated arithmetically as sum(dim_k * SCALE_k), and scoreProse does not read SCALE for dims 6-10, so it simulated an instrument that was never deployed. Proof in one file: the 04:58 manifest reports current gap 4.5 from scoreProse and 8.6 from the same-named candidate; after SCALE was corrected the 05:15 manifest reports 4.5 for both. Only density 16->10 was ever applied, density being a dim 1-5. Reweighting ceiling is 38.2 against the real scale (was quoted 41.6 against the declared one).',
    recordedRetroactively: false,
    // Added 2026-08-24, and it corrects this entry rather than superseding it.
    //
    // Five of the six weights this era changed were never read by the scorer.
    // The `change` string above says "arc 45->55, ctx 25->32, temporal 20->25,
    // funded by voice 30->20, density 16->10, matchup 30->24" -- and every
    // from-value is the code's real ceiling, which is the tell: the era wrote
    // new numbers into a table scoreProse does not consult for dims 6-10.
    // `density 16->10` is the one that landed, because density is a dim 1-5 and
    // those ARE multiplied by SCALE.
    //
    // The measured effect above stands: it came from rescoring 190 real rows,
    // not from the constants. What was wrong is the attribution -- the gap moved
    // 6.4 -> 11.5 on the strength of the dims 1-5 changes alone.
    //
    // NO SCORE MOVED when SCALE was corrected on 2026-08-24, for the same reason
    // the reweighting did not move one: nothing reads those five. So this is a
    // correction to the record and NOT a new era. An era boundary fragments
    // /quality/report's calibration window, and there is no instrument change
    // here to justify one.
    //
    // The reweighting ceiling of 41.6 quoted above was computed against the
    // declared weights, so its arithmetic needs redoing against the real scale
    // before it is cited again. The bound is real; the number is not yet.
    correctedOn: '2026-08-24T04:00:00Z',
    correction: 'SCALE dims 6-10 were documentation, not weights: arc 55->45, ctx 32->25, temporal 25->20, voice 20->30, matchup 24->30, restoring the values the code actually reaches. Declared total 300->294. No score changes -- scoreProse reads SCALE only for dims 1-5. Guarded from here by scripts/check-scale-matches-implementation.mjs.',
  },
  {
    era: 5,
    from: '2026-08-24T05:45:00Z',
    deploy: 'CC-CMD-2026-08-23-finality-dimension',
    change: 'Dim 11 added: finality agreement, 20 points, the first dimension that reads game state. Funded entirely from the two proxies it replaces -- arc 45->33 (literals 10/10/10/15 -> 8/8/8/9), ctx 25->17 (8/8/9 -> 6/6/5). Nominal total unchanged at 294. Scores prose-vs-fact AGREEMENT both ways: a recap reading as final on a finished game and a brief hedging about a live one both score 20; either mismatch scores 0; self-contradicting prose scores 0 under its own verdict; unknown finality and no-finality-reading abstain at 10.',
    // THE JUSTIFICATION IS A MEASUREMENT OF THE OLD INSTRUMENT, not a projection
    // of the new one. Era 4's recorded effect was the latter and described a
    // weighting scoreProse never applied; this states what the rubric could not
    // do, measured on real rows, before anything changed.
    measuredEffect: 'BEFORE -> AFTER, same script, same 128 fact-stratified rows, artifacts outbox/rescore-quality-6b-20260824T053829Z.json and -20260824T121117Z.json. THE HEADLINE: the LIVE_LANG prose gap collapsed from -14.1 at 4.4x the standard error to -0.2 at 0.1x (rescored.gap_rescored in both manifests). CORRECTED 2026-08-24: this first read "-11.1 at 4.1x" for the BEFORE. That number is not from the before-run at all -- it is candidates.current in the AFTER run, and that block was itself broken: scripts/rescore-quality-6b.mjs mapped DIM_TO_SCALE.matchupDepth -> "matchup" with no entry for finality, so after era 5 added Dim 11 the candidate reconstruction silently omitted 20 of 294 points and (dims[k] || 0) * (W[k] ?? 0) coerced the missing names to zero. So the published before/after compared two different instruments inside one run, one of them measuring a rubric that excluded the very dimension the era added. The figures above use gap_rescored on both runs, which agreed with the candidate block before era 5 (-14.0 vs -14.1) and diverged by 10.9 after it -- that divergence is how the defect was found. THE CONCLUSION IS UNCHANGED AND THE EFFECT IS LARGER than was published. Before era 5 the rubric paid briefs using in-progress language 14.1 points MORE than briefs reading as final, significantly; it now pays them the same. That is the correction era 4 set out to make and did not, because era 4 changed a table the scorer does not read for dims 6-10. Dim 11 charges 10-20 points on exactly the rows that were benefiting -- 28 of 128 briefs hedge about games that had already finished, against 1 that calls a live game final. SECONDARY, and largely definitional since Dim 11 defines the groups: agrees-vs-disagrees separation -4.0 (0.9x) -> +15.7 (3.6x). It is 15.7 rather than 20 because the arc 45->33 and ctx 25->17 refund costs 4.3 points back, which is the funding showing up rather than being asserted. Dim 11 scores non-zero on both sides of the fact (6.9 on finalized rows, 10.0 on live), the test Dim 10 failed silently for two months at zero on 190 of 190. CAVEAT ON THE FIRST ATTEMPT: run 20260824T062958Z showed no movement because the rescore script passed opts.game without finalizedAt, so the dimension abstained on all 128 rows; both paths now cross-check per row (path_disagreement, 0 in the run cited) and the workflow fails rather than publishing totals scored by an abstaining dimension.',
    recordedRetroactively: false,
  },
  // ── THE ADMISSION BAR FOR A JOURNALISM INPUT ────────────────────────────
  // docs/CC-CMD-2026-10-10-bsd-hook-admission-and-per-league-rates.md, Task 3.
  //
  // Written here because era 6 below is where this rubric learned it. Dim 10
  // was re-pointed off `matchupNote` precisely because a populated note would
  // have made the dimension WORSE — the note is injected into the prompt, so
  // counting its words in the prose pays points for parroting an input.
  // `marginAgreement` reads a RELATION between two numbers instead, and that
  // is the property that made it work.
  //
  // WHAT PROMPTED THE BAR. On 2026-10-10 a vendor field census killed three
  // fields that a census of field NAMES had recommended as editorial hooks:
  //
  //   attendance              null on 193 of 193 rows
  //   round_name              empty string on 193 of 193
  //   previous_leg_event_id   null on 193 of 193
  //
  // Schema presence had been read as data presence. The three properties below
  // are the generalisation, and a field must have ALL THREE:
  //
  //   1. MEASURED PRESENCE, with a denominator, from a census of DATA and not
  //      of schema. "The key exists" and "the field is populated" are different
  //      claims and the first does not imply the second.
  //
  //   2. A RELATION, NOT A VALUE. Something the model must compute from two or
  //      more facts rather than copy out of its prompt. This is the one that
  //      disqualifies `attendance` EVEN WHEN POPULATED: it is a number to
  //      parrot. That is the durable reason to drop it, independent of it being
  //      null — and it is why "find a replacement field" is the wrong question.
  //
  //   3. CHECKABLE AFTER THE FACT against the row, so a scorer can disagree
  //      with the prose rather than take its word.
  //
  // `head_to_head` against the final score passes all three and is the same
  // shape as `marginAgreement`. A pooled presence rate is not sufficient for
  // property 1: see the per-league table in the document above, where one
  // competition at 0% can hide inside a healthy-looking 79.8%.
  {
    era: 6,
    from: '2026-08-24T13:10:00Z',
    deploy: 'CC-CMD-2026-08-23-matchup-note-starvation',
    change: 'Dim 10 re-pointed from matchupNote ECHO to margin agreement. Same 30 points, no scatter, total unchanged at 294. SCALE key renamed matchup -> margin, deliberately: a weight-preserving semantic change is invisible to the era fingerprint, and renaming is what makes this era detectable at all. Sport-free thresholds: tight = went to extra time or decided by <=1; lopsided = margin >=3 AND loser <=60% of winner; everything between abstains.',
    measuredEffect: 'BEFORE: Dim 10 scored zero on 128 of 128 re-scored rows, 30 of 294 points dark. Not for want of running -- regular_season_games.note is populated on 37 of 1322 finalized games, and 30 of those 37 are golf leaderboard strings ("Wyndham Clark -17") for a sport that has no matchup at all, so the headline 2.8% is 0.54% (7/1292) once the sport that cannot use the column is set aside. Of those 7, five are broadcast carriage ("Sunday Night Baseball on NBC/Peacock", "Local RSN blacked out") and two are real editorial hooks. POPULATING IT WOULD HAVE MADE THE DIMENSION WORSE: the note is injected into the prompt, so counting note words in the prose pays 30 points for parroting an input, which is the behaviour check-prompt-example-leak.mjs exists to catch one file over. Margin agreement reads a RELATION between two numbers that is present on ~100% of finalized rows and cannot be copied from the prompt. AFTER, and it took three runs to get an honest one. Run 16 met the stated done condition -- marginAgreement nonzero on 128 of 128 rows against the 0 of 190 matchupDepth managed -- and that number was worth almost nothing: 124 of the 128 were ABSTAINS at the midpoint, so the done condition I wrote was satisfiable by a dimension that separates nothing (Rule 89, against my own spec). Run 17 added the census that can tell those apart: 4 rows judged, 3.1%, 0 disagreements, separation UNDERPOWERED. Reachability 0% -> 100%, judgement 0% -> 3.1%. Run 18 carried the PROSE of six abstaining briefs rather than the count, because "no-clear-reading" has two causes with different fixes and the old Dim 10 spent two months fixed the wrong way. Five of six said it outright -- "break the deadlock", "scoreless stalemate", "scoreless draw", "dominated" -- in words the regex did not hold. Blind regex, not silent prose, and the misses had one shape: one-run, one-possession, walk-off, extra innings. The thresholds were made sport-free and the VOCABULARY was left American, on a corpus that is mostly European soccer. Run 19, after widening it: judged 4 -> 17 (3.1% -> 13.3%), no-clear-reading 47 -> 34, and the dimension caught its first real defect, one row calling a tight game a rout. Separation is still UNDERPOWERED at n=1 on the disagree side and is reported as such rather than claimed. GENUINE RESIDUAL, both measured: 34 rows whose prose still makes no closeness claim, and 56 with no result to judge -- 32 with no game row at all and 24 with a game row whose home_score is null, which is a data gap in regular_season_games, not the dimension declining. REPEATED: run 20 (outbox/rescore-quality-6b-20260824T151659Z.json) returned a byte-identical census on the same build -- 16 agrees, 34 no-clear-reading, 21 no-honest-verdict, 56 unknown-result, 1 calls-a-tight-game-a-rout -- so the 17 is the instrument, not a sampling accident. nonzero_rows_per_dim.marginAgreement reads 127 of 128 there rather than 128, and the missing row is the defect: a dimension that can only ever return nonzero cannot penalise anything. Manifests: before outbox/rescore-quality-6b-20260824T125155Z.json, after outbox/rescore-quality-6b-20260824T142137Z.json and outbox/rescore-quality-6b-20260824T151659Z.json (both: census_agrees true, totals_add_up true, path_disagreement 0).',
    recordedRetroactively: false,
  },
  // An INPUT change, not an instrument change: scoreProse, SCALE and the nominal
  // total are untouched, which is why scripts/check-scoring-era-recorded.mjs's
  // SCALE fingerprint did not move. It is an era anyway, because the rule this
  // table exists to keep is about scores, not about the formula: a stored total
  // on one side of this line abstained on Dim 11 and on the other side does not,
  // so a window that spans it compares two different things. `from` is the
  // commit time; `briefs.scoring_version` is the authority for the era a row was
  // scored under, but only as far as its writer keeps it current: until ask A0c
  // the three upserts that stamp on insert (kv_sweep, kv_repair, the game-brief
  // consumer) rewrote quality_score on conflict and left the stamp alone, so a
  // row first written under era 6 and rewritten under era 7 carried an era-7
  // score under an era-6 stamp. eraForDate is only the fallback for rows
  // without a stamp.
  {
    era: 7,
    from: '2026-12-17T13:30:00Z',
    deploy: 'CC-CMD-2026-08-23-finality-dimension follow-up 2026-12-17, ask A0',
    change: "Dim 11's fact supplied on the queue consumer's game-brief path: opts.game.finalizedAt is now forwarded from job.isFinal (gameFromBriefJob), where it was never passed and the dimension abstained at 10 of 20 on every row it scored. scoreProse, SCALE and the nominal total (294) are unchanged. What is served and retried is unchanged too: no retry, accept or rewrite decision reads the score (6aed3bb, era 2), and runQualityChain returned the same text, retries, layers_fired and proxy calls with the key absent, null and true (probe 2026-12-17, scores 173 / 163 / 183, every other field identical).",
    measuredEffect: "PER ROW: Dim 11 moves from 10 (abstain) to 20 when the prose agrees with the fact, 10 when it reads neither way, 0 when it disagrees or contradicts itself, so a stored total moves by +10, 0 or -10 on rows whose job carries isFinal. THE POPULATION IT REACHES (D1 field-archive, source 'cron', date >= 2026-12-10, read 2026-12-17): 332 game_live rows (mean 186.0) and 234 game_recap rows (mean 182.4), all stamped era 6; game_recap also holds jobs that sent no isFinal, so the share with a fact set cannot be recovered from the table. Of the five type 'game-brief' enqueue sites in src/index.js only the 15-minute cycle sends isFinal; the other four (WC26, NHL result, golf, game-complete) still abstain. NOT MEASURED: the shift in the stored mean over this path's own rows. The nearest measurement is era 5's, on 128 fact-stratified rows with the fact supplied: Dim 11 averaged 6.9 on finalized rows and 10.0 on live ones, about -3.1 and 0.0 against the abstaining 10 -- a different population, cited for the order of magnitude and not as this change's effect. One real text, the Suns brief of 2026-12-17 (finality CC-CMD follow-up, F1): 196 abstaining, 186 as not final, 206 as final.",
    recordedRetroactively: false,
  },
  // An INPUT change again, and the second half of the same ask: era 7 supplied
  // Dim 11's fact on the one enqueue site that already sent job.isFinal (the
  // 15-minute cycle); this supplies it on three that built `RESULT:` prompts for
  // finished games and sent nothing. SCALE, scoreProse and the 294 total are
  // untouched. Rows from these paths gain the same +10 / 0 / -10, so a window
  // that spans this line mixes rows that abstained with rows that did not.
  {
    era: 8,
    from: '2026-12-17T16:28:00Z',
    deploy: 'CC-CMD-2026-08-23-finality-dimension follow-up 2026-12-17, ask A0b',
    change: "Dim 11's fact supplied from three more enqueue sites: the WC26 result, the NHL result and /journalism/game-complete jobs now carry isFinal: true, so gameFromBriefJob hands Dim 11 finalizedAt: true on rows those paths write, where the dimension abstained at 10 of 20. scoreProse, SCALE and the nominal total (294) are unchanged. What is served, retried and rewritten is unchanged: gameBriefTypeForFinality maps an unsent flag and true to the same game_recap, so no brief_type moves, and no retry, accept or rewrite decision reads the score (6aed3bb, era 2). The golf site (no two sides) and the jobId route still send no isFinal and still abstain.",
    measuredEffect: "PER ROW: as era 7, a stored total moves by +10 when the prose reads final, 0 when it reads neither way and -10 when it reads hedged or contradicts itself, on rows whose job came from these three paths. THE POPULATION IT REACHES (D1 field-archive, read 2026-12-17 at about 16:20Z): /journalism/game-complete rows (source 'completion-trigger', all game_recap) number 69 over all time (NHL 38, WNBA 24 across two sport labels, NBA 7), 8 of them since 2026-12-10 (dated 2026-12-12 to 2026-12-14, mean 199.4); WC26 result rows (id game_%_wc26_%) number 83, dated 2026-06-24 to 2026-11-24, mean 202.6, source 'cron'. The NHL result site's rows cannot be counted: they are source 'cron' game_recap rows with the same ids the 15-minute cycle writes for a final NHL game (930 NHL game_recap rows, mean 170.3, from both senders), so the share this path contributes is unknown. NOT MEASURED: the shift in the stored mean on any of the three paths, and no row has been rescored with isFinal true. The nearest measurements are era 5's (128 fact-stratified rows, Dim 11 averaging 6.9 on finalized rows and 10.0 on live ones against the abstaining 10) and era 7's single text, cited for the order of magnitude only.",
    recordedRetroactively: false,
  },
  // An INSTRUMENT change in Dim 11's reading only: SCALE, scoreProse's arithmetic
  // and the 294 total are untouched (check-scoring-era-recorded.mjs's SCALE
  // fingerprint did not move). Eras 7 and 8 changed whether Dim 11 is HANDED its
  // fact; this changes how it READS the prose against that fact, so the same text
  // scores differently on either side of this line. `from` is the commit time;
  // `briefs.scoring_version` is the authority for the era a row was scored under.
  {
    era: 9,
    from: '2026-12-17T20:48:00Z',
    deploy: 'CC-CMD-2026-08-23-finality-dimension follow-up 2026-12-17, ask A2',
    change: "Dim 11's lexicon closed from stored rows. (1) Six forms now read a game as finished: a score then a result noun (\"a 115-107 victory\", \"a 5–3 win\", \"a 1-1 draw\", en dash included), win or victory over/against, `past <Team>` (\"carried Oklahoma City past Toronto 116-110\"), `drew N-N`, \"N-th-minute winner\" and \"through four quarters\". (2) `through 90 minutes` and `through 120 minutes` no longer read as a clock hedge: they are the length of a completed football match, and are not read as finished either (a stored FA Cup row has a game headed for a shootout after \"3-3 through 120 minutes\"). (3) `scoreless` in a result sense (\"played to a scoreless draw\", \"broke the scoreless tie\", \"held Pitt scoreless in the fourth quarter\", \"holding Lyon scoreless\") no longer reads as a hedge; `remain(s) scoreless` and a bare `scoreless` elsewhere still do. scoreProse, SCALE and the nominal total (294) are unchanged, and no retry, accept or rewrite decision reads the score (6aed3bb, era 2), so what is served is unchanged. Searched for and NOT added because no stored row shows them: an en dash in `won N-N` / `wins N-N` (0 rows) and an em-dash score (0 rows).",
    measuredEffect: "READINGS, the same stored texts under the old and the new lexicon (D1 field-archive, read-only, 2026-12-17; counted by SQL LIKE flags on a normalised text, NOT by the shipped regexes, so these are approximations, and the checks run the real function on verbatim stored sentences). game_recap, n=5463 (the game is finished): neither->final 1634, hedged->final 22, mixed->final 57, hedged->neither 47, hedged->mixed 40, unchanged 3663. game_live, n=4582: neither->final 546, hedged->final 9, mixed->final 21, hedged->neither 38, hedged->mixed 6, unchanged 3962. PER ROW under a finished fact: neither->final is +10, hedged or mixed->final is +20; on the 5463 recap rows Dim 11 averages about 12.8 of 20 under the old lexicon and about 16.2 under the new, about +3.4 on the 294 total if every one is scored as finished. WHAT MOVED THE HEDGE: a bare `scoreless` was the ONLY hedge cue on 127 recap and 77 live rows (result senses: 83 recap, 43 live; `scoreless draw/stalemate/tie` with no past verb 21 and 16, left as they were; live-state forms 6 and 8; unclassified 17 and 10); `through 90|120 minutes` appears in 45 recap rows (41 read hedged) and 29 live rows (24). `through four quarters`: 14 rows, 10 games, 9 describe the finished game and 1 is forward-looking (\"maintain it through four quarters\", cfb_401858244). NOT MEASURED, and it is the first question for the new final forms: whether the 576 game_live rows that move to final were live at their last write, because a game_live row's text follows its latest write and its type is not the fact; a 13-row spot check of the rows the score-led and win-over forms move (1 in 23 of that pool, no other lexicon cue in the row) found all 13 describing their own game as finished and none citing an earlier game, which is a sample and not a rate. Not added, with the reason: `defeat` as a verb (\"to defeat X\" is forward-looking), `blanked`/`shut out`/`dismantled` (14 of 623 live-cue rows would become self-contradicting, and `shutout` is also a noun in live text), a bare `draw`/`drew` (96 live rows). No row has been rescored by the shipped code, and the effect on any stored mean is not measured.",
    recordedRetroactively: false,
  },
  // An INSTRUMENT change in Dim 11's reading, again: SCALE, scoreProse's arithmetic and the 294 total are untouched
  // (check-scoring-era-recorded.mjs's SCALE fingerprint did not move). Era 9 changed WHICH words read a game as
  // finished; this changes WHERE a phrase is read, per sport class, so the same text scores differently on either
  // side of this line. `from` is the commit time; `briefs.scoring_version` is the authority for a row's era.
  {
    era: 10,
    from: '2026-12-19T22:30:00Z',
    deploy: 'CC-CMD-2026-08-23-finality-dimension follow-up 2026-12-17, ask A1 option (b); CC-CMD-2026-12-19-sport-vocabulary-ledger task 2',
    change: "Dim 11's FINAL reading is taken, for a text whose sport is known, from the text with the class's FINISH_TABLE phrases removed (finishReading): soccer-holds-a-draw (a present-tense hold/holds/holding taking a level score, \"holds a 1-1 draw\", \"holds Blackpool to a 1-1 draw\": the score a live match stands at), football-finished-a-split-record (`finished` followed in the same clause by a home, road, away or conference-play record: a record of some of the games), hockey-past-a-team-with-the-clock (`past <Team> N-N` followed at once by \"in the third period\" or \"through 20 minutes\"/\"through one\": the score and the clock a live game stands at). Only the phrase is removed; every other word in the sentence still reads, the hedge reading is taken from the whole text, and a sport with no row (baseball, basketball, golf, tennis, an unclassified or missing label) keeps today's reading, with `finish.status` saying `no row`. scoreProse passes opts.sport to finalityAgreement, and the A1 live check (liveBriefHits, finalityEvidence, liveRetryPrompt) passes the chain's sport, so the one reading serves the score and the refusal. scoreProse, SCALE and the nominal total (294) are unchanged. Not built, so a later session does not add it from memory: the earlier-game marker (\"a 5-1 rout at Lecce this season\", L-017; \"a 0-0 draw this series\", L-018).",
    measuredEffect: "READINGS, verbatim stored sentences through the real function (scripts/check-finish-table.mjs, 11 stored sentences of the 2026-12-19 read): a live game's text moves from calls-a-live-game-final to no-clear-reading on 7 of them (a Dim 11 move of 0 -> 10 of 20 when the game is live) and from contradicts-itself to agrees on 3 (the hedge in the same text now reads alone, 0 -> 20); one stored sentence is unchanged by the row that fires on it; and the same texts under a FINISHED game's reading move from agrees to no-clear-reading (-10, 7 of 11) or from contradicts-itself to hedges-a-finished-game (0 -> 0, 3 of 11). So the table costs recall on a finished game whose prose uses the phrase in its live sense, which the stored texts show for a handful of rows whose type is recap and whose text is live. STOCK EXPOSURE (D1 field-archive, read-only, 2026-12-19, SQL on the first occurrence of each phrase in each row, APPROXIMATE, not the shipped regexes): soccer, 17 labels, 1461 game_live + 1800 game_recap rows: `hold*` before `N-N draw` in 3 game_live and 1 game_recap rows, all read as live-state sentences; football (CFB, NFL), 1192 game_live + 803 game_recap rows: `finished` with a home/road/conference record in 1 game_recap row (it also says `beat Navy 27-24`, so its reading does not move); hockey (NHL), 640 game_live + 1001 game_recap rows: `past` + score + a clock in 4 game_live rows, 3 of which the shipped pattern matches, and 0 game_recap rows. The whole-season form (`finished its regular season at 10-2`) is NOT a row because the stock holds 50 such rows (9 game_live, 41 game_recap) that read as finished games beside their result. NOT MEASURED: how many stored rows move under the shipped regexes (a runner read over every row is task 4 of the ledger CC-CMD), the shift in the stored mean on any class, and whether a recap of a finished game ever uses present-tense \"hold X to a 1-1 draw\" (none is stored). PRODUCTION: of the 84 live checks read on 2026-12-19, two were refused or retried on exactly these phrases (live-check record 13, EFL League Two, refused; record 82, CFB, retried and accepted).",
    recordedRetroactively: false,
  },
];

// Which scoring era a brief's stored score belongs to, from its `date`.
//
// Exists so `/quality/report` can calibrate WITHIN an era instead of across a
// mixture of them. Without it, a 30-day percentile window spanning a boundary
// is a percentile over two different instruments — the condition that made a
// pure formula change read as a 68-point collapse in prose quality.
//
// `ambiguous` is set when the brief's date IS the boundary date: era `from`
// timestamps carry a time of day but `briefs.date` does not, so same-day rows
// cannot be attributed. They are excluded from era-scoped calibration rather
// than guessed — a handful of rows is not worth a wrong bucket.
//
// This derives the era from a DATE, which is correct only while scores are
// written at generation time. A backfill that rescores old text under a new
// formula would break that assumption, which is why `briefs.scoring_version`
// exists as the authoritative record; this function is the fallback for rows
// written before that column did.
export function eraForDate(dateStr) {
  const d = String(dateStr || '').slice(0, 10);
  if (!d) return { era: null, ambiguous: false };
  let era = 1, ambiguous = false;
  for (const e of SCORING_ERAS) {
    const from = e.from.slice(0, 10);
    if (d > from) era = e.era;
    else if (d === from) { era = e.era; ambiguous = true; }
  }
  return { era, ambiguous };
}

export const CURRENT_SCORING_ERA = SCORING_ERAS[SCORING_ERAS.length - 1].era;

export const BANNED_PHRASES = [
  'punch their ticket','the stage is set','make a statement',
  'facing a must-win','looking to bounce back','all eyes on',
  'put the league on notice','a tale of two halves','rise to the occasion',
  'leave it all on the floor','leave it all on the field','leave it all on the court',
  'backs against the wall','do-or-die','prove the doubters wrong',
  'send a message','weather the storm','turn the page',
  'take care of business','control their own destiny','gut check',
  'step up when it matters','laying it on the line','battle-tested',
  'high-octane','red-hot','ice-cold','pulling away',
  "in the driver's seat",'with their season on the line',
  'cement their legacy','the chess match continues',
  'salvage pride','insurmountable deficit','clinical execution',
  'dictated the tempo','decisive series deficit','statement series clincher',
  'ruthless sweep','the team to beat','perimeter scoring',
  'offensive production required','exploit defensive lapses',
  'gritty performance','gritty win','fired on all cylinders',
  'on the brink','must-win situation','at this point in the season',
  'when it counts','dig deep','put this one away','get back on track',
  'on a mission','statement win','pivotal moment','defining moment',
  'all the marbles','one game at a time',
  // P0.2 additions (June 4 2026): clunky wire-copy patterns seen in Morning Report
  'secured a victory','secured a win','secured the win','secured the victory',
  'capitalized on scoring opportunities','capitalize on scoring',
  'finalize a','finalize the',
  'overcome the','to overcome','managed to overcome',
  'result moved','result moves',
  'continued their','extended their','maintained their momentum',
  // 2026-08-23. jubilant-bassoon's CLAUDE.md carries a section headed "Banned
  // Journalism Phrases": "Never generate content containing: stunned, shocked,
  // thriller, instant classic, for the ages, must-watch, can't-miss."
  //
  // Not one of the seven was in this list. A live brief through
  // /journalism/generate opened "Hull City stunned Manchester United 2-0", and
  // hasCliche() returned [] on it — the governing document banned the word and
  // the code had never been told.
  //
  // 'must-watch' was in SPARINGLY_PHRASES, which permits one use per brief. A
  // phrase cannot be both banned outright and allowed once; the document is
  // the authority on FIELD's voice, so it moves here and leaves there.
  'stunned','shocked','thriller','instant classic','for the ages',
  'must-watch',"can't-miss",
];

export const SPARINGLY_PHRASES = [
  'crucial','critical','pivotal','key',
  'dominant','dominance','impressive','outstanding',
  // 'must-watch' removed 2026-08-23 — CLAUDE.md bans it outright, so it cannot
  // also live here on a once-per-brief allowance. See BANNED_PHRASES above.
  'storyline','narrative',
  'momentum','statement game','statement',
  'big-time','clutch','electric','exciting',
  'under the radar','overlooked',
  'deep dive','breakdown',
  'defensive struggles','defensive issues','however',
];

// ── Layer 2: cliché detection ───────────────────────────────────────────────
export function hasCliche(text) {
  if (!text) return [];
  const lower = text.toLowerCase();
  return BANNED_PHRASES.filter(p => lower.includes(p));
}

export function countSparingly(text) {
  if (!text) return [];
  const lower = text.toLowerCase();
  return SPARINGLY_PHRASES
    .map(p => {
      let count = 0, idx = 0;
      while ((idx = lower.indexOf(p, idx)) !== -1) { count++; idx += p.length; }
      return { phrase: p, count };
    })
    .filter(r => r.count >= 2);
}

// ── Layer 2b: sport vocabulary contamination ────────────────────────────────
// Cross-sport vocabulary contamination = factual error, not style issue.
// Same retry architecture as cliché check.
export const SPORT_VOCAB_VIOLATIONS = {
  baseball: {
    forbidden: [
      'one-possession','possession game','one possession',
      'quarter','quarters','first quarter','fourth quarter','halftime','half time',
      'field goal','field goal percentage','field goals',
      'three-point','three-pointer','three pointer','free throw',
      'transition game','fast break','assist','assists','rebound','rebounds',
      'down the stretch','in the paint',
      'basket','baskets','touchdown','first down','red zone','turnover on downs',
      'offsides','penalty kick','extra time','nil',
      'ball movement','offensive rhythm','interior scoring'
    ],
    sport: 'baseball',
    units: 'runs (not points)',
    extra_period: 'extra innings (not overtime, not OT, not quarters)'
  },
  hockey: {
    forbidden: [
      'quarter','quarters','halftime','half time',
      'field goal','three-point','free throw','rebound','assist',
      'touchdown','first down','red zone',
      'inning','innings','at-bat','strikeout','strikeouts','home run','home runs',
      'offsides','penalty kick','extra time','nil',
      'in the paint','down the stretch'
    ],
    sport: 'hockey',
    units: 'goals (not points, runs, or scores)',
    extra_period: 'overtime (3rd OT, 4th OT, etc.) — never extra innings or quarters'
  },
  basketball: {
    forbidden: [
      'inning','innings','at-bat','strikeout','home run','home runs',
      'touchdown','first down','red zone','field goal percentage of a kicker',
      'offsides','penalty kick','nil','goal kick',
      'period','periods' // hockey term
    ],
    sport: 'basketball',
    units: 'points',
    extra_period: 'overtime (OT, 2OT, 3OT, etc.)'
  },
  football: { // NFL
    forbidden: [
      'inning','innings','at-bat','strikeout','home run',
      'three-pointer','free throw','rebound','assist',
      'offsides','penalty kick','nil','extra time',
      'period','periods'
    ],
    sport: 'football (American)',
    units: 'points',
    extra_period: 'overtime'
  },
  // TENNIS added 2026-08-24 alongside Exemplar K. The forbidden list is the
  // union of the other five sports' own units -- a tennis match has no innings,
  // quarters, periods or downs, and crucially NO CLOCK, so "with a minute left"
  // and "late in the fourth" are impossible rather than merely wrong. `overtime`
  // is the sharp one: a tied set goes to a TIEBREAK, and a deciding set may go
  // on indefinitely where no tiebreak is played.
  tennis: {
    forbidden: [
      'inning','innings','at-bat','strikeout','home run',
      'quarter','quarters','first quarter','fourth quarter',
      'three-pointer','free throw','rebound','in the paint',
      'touchdown','first down','red zone',
      'period','periods','overtime','stoppage time','extra innings',
      'halftime','power play','penalty kill','clean sheet',
    ],
    sport: 'tennis',
    units: 'games and sets (a point is not a unit of score you report on its own)',
    extra_period: 'a tiebreak (never overtime, extra time, extra innings or a fifth quarter). There is no clock: nothing happens "late in the fourth" or "with a minute left".',
  },
  soccer: {
    forbidden: [
      'inning','innings','at-bat','strikeout','home run',
      'quarter','quarters','halftime quarter','first quarter','fourth quarter',
      'three-pointer','free throw','rebound','assists per game',
      'touchdown','first down','red zone',
      'in the paint','one-possession','transition game','fast break',
      'period','periods'
    ],
    sport: 'soccer',
    units: 'goals (not points)',
    extra_period: 'extra time / stoppage time (not overtime, OT, or extra innings)'
  }
};

// ── Ask A1, option (b): the per-sport finish table ──────────────────────────────────────────────────────────
// CC-CMD-2026-12-19-sport-vocabulary-ledger task 2; owner ruling 2026-12-19, "A1, b please". A word the finality
// lexicon reads as "this game is over" (`finished`, `N-N draw`, `past <Team> N-N`) can report something else in the
// SAME sentence: the score a live game stands at now, a season record, an earlier game. Each row below names ONE
// such phrase in ONE sport class, with the kind of thing it reports, and removes only that phrase from the text
// the FINAL reading is taken from. The hedge reading is taken from the whole text, as before, and every other
// word in the sentence still reads as it did: a row hides a phrase, never a sentence.
//
// RULES (the ledger's, docs/CC-CMD-2026-12-19-sport-vocabulary-ledger.md in field-laboratory):
//   - A sport class with no row here keeps today's reading, and the result says `no row` (so an unclassified or
//     unmodelled sport cannot look classified). A caller that passes no sport at all gets today's reading and no
//     `finish` key.
//   - A phrase is matched in its sentence (no pattern crosses . ! ? ; , or a newline), never as a bare word.
//   - A row exists only where a stored sentence was read; `ledger` names them (L-nnn). The count of sentences is
//     the evidence, and it is printed beside the result by scripts/check-finish-table.mjs (Rule 91).
//   - Keys are detectSportClass's classes, not a new spelling of sport.
//   - Reading changes a stored Dim 11 score, so this table has its own SCORING_ERAS entry (era 10).
// NOT BUILT, with the reason, so a later session does not add it from memory: the earlier-game marker
// ("a 5-1 rout at Lecce this season", "a 0-0 draw this series"; L-017, L-018). Its pattern is generic and the
// stock holds many sentences that put `this season` near a score about the game being written, so its effect on
// finished games cannot be counted by SQL; it needs the runner read in task 4.
export const FINISH_TABLE = {
  soccer: [
    {
      id: 'soccer-holds-a-draw',
      kind: 'live-score',
      // A present-tense `hold(s)/holding` taking a level score ("holds a 1-1 draw", "holds Blackpool to a 1-1
      // draw") names the score a live match stands at. Past tense ("held X to a 1-1 draw") and "hold on for a
      // 1-1 draw" do not match: `held` is not `hold`, and the team group takes capitalised words only.
      ledger: ['L-001', 'L-009', 'L-010', 'L-011', 'L-012'],
      re: /\b[Hh]old(?:s|ing)?\s+(?:[A-Z][\w.'’-]*(?:\s+[A-Z][\w.'’-]*){0,2}\s+to\s+)?(?:a|an|the)\s+\d+\s*[-–]\s*\d+\s+draw\b/g,
    },
  ],
  football: [
    {
      id: 'football-finished-a-split-record',
      kind: 'record',
      // `finished` followed, in the same clause, by a record that covers only some of the games (home, road,
      // away, conference play) cannot say the game being written is over. `finished the game|contest|match` is
      // NOT matched (a stored live-slot row says "Chattanooga finished the game at 7-5 this season": the game is
      // over there). Whole-season forms ("finished its regular season at 10-2") are NOT matched: in a finished game they sit beside the result, and the stock
      // holds 50 rows of them (9 game_live, 41 game_recap; SQL on the
      // first `finished` in each row, read 2026-12-19).
      ledger: ['L-003', 'L-013', 'L-019'],
      re: /\bfinished\b(?!\s+(?:the|this)\s+(?:game|contest|match)\b)[^.!?;,\n]{0,40}?\b(?:(?:home|road|away)\s+record|in\s+(?:conference|league|division)\s+play)\b/gi,
    },
  ],
  hockey: [
    {
      id: 'hockey-past-a-team-with-the-clock',
      kind: 'live-score',
      // `past <Team> N-N` followed at once by the period or the clock the score stands at ("past Boston 5-3 in the
      // third period", "past Vegas 1-0 through 20 minutes", "past Colorado 1-0 through one"). The same form
      // with no clock ("past Toronto 4-3 tonight", "past Montreal 4-3 in overtime") is a result and stays one.
      ledger: ['L-014', 'L-016'],
      re: /\bpast\b[^.!?;,\n]{1,40}?\s\d+\s*[-–]\s*\d+\s+(?:in\s+the\s+(?:first|second|third)\s+period|through\s+(?:one|two|\d+\s+minutes))\b/gi,
    },
  ],
};

/**
 * The text the FINAL reading is taken from, for one sport. Pure.
 * @returns {{text:string, class:string|null, status:'row'|'no row', applied:string[]}}
 *   `no row` = the sport's class has no entry in FINISH_TABLE (or the sport is unclassified): the text comes back
 *   untouched. `row` = the class has entries; `applied` lists the ones that matched in this text.
 */
export function finishReading(text, sport) {
  const t = String(text || '');
  const cls = detectSportClass(sport);
  const rows = cls ? FINISH_TABLE[cls] : null;
  if (!rows) return { text: t, class: cls, status: 'no row', applied: [] };
  const applied = [];
  let out = t;
  for (const row of rows) {
    out = out.replace(row.re, () => { if (!applied.includes(row.id)) applied.push(row.id); return ' '; });
  }
  return { text: out, class: cls, status: 'row', applied };
}

export function detectSportClass(sport) {
  const s = (sport||'').toLowerCase();
  if (s.includes('baseball') || s.includes('mlb')) return 'baseball';
  if (s.includes('hockey') || s.includes('nhl')) return 'hockey';
  if (s.includes('basketball') || s.includes('nba') || s.includes('wnba') || s.includes('ncaa-mb')) return 'basketball';
  // `efl` added 2026-08-29. EFL Cup and EFL Trophy are seeded competitions and
  // classified to NULL from the day they were added: 'efl cup' contains none of
  // the tokens above -- notably NOT 'epl', which differs by one transposed
  // letter and is the reason nobody spotted it by eye. Both took the
  // keep-everything fallback and received basketball, hockey, tennis and golf
  // exemplars in every brief, exactly as CFL did before 2026-08-24.
  // `fa cup` and `facup` added 2026-11-06 on the same ground as `efl`: 'FA Cup' contains none of the other tokens, so the
  // label would have taken the keep-everything fallback (scripts/check-seeded-labels-classify.mjs went red on it).
  if (s.includes('soccer') || s.includes('epl') || s.includes('efl') || s.includes('fa cup') || s.includes('facup') || s.includes('premier') || s.includes('mls') || s.includes('uefa') || s.includes('ucl') || s.includes('serie') || s.includes('liga') || s.includes('bundesliga') || s.includes('ligue') || s.includes('wc26') || s.includes('wc') || /world.cup|fifa/i.test(s)) return 'soccer';
  // CFL added 2026-08-24 with Exemplar I. It was unclassified, so it took the
  // keep-everything fallback and received basketball and hockey exemplars in
  // every brief. Canadian football is not American football, but it is far
  // closer to it than to either of those -- the same call basketball already
  // makes for NBA and WNBA.
  // `cfb` added 2026-08-29, the day after the label was seeded and the day its
  // first briefs were written. It is AMERICAN football and shares Exemplar I
  // (NFL) rather than getting its own, for the reason the CFL line above gives
  // and more strongly: CFL is Canadian football borrowing an American exemplar,
  // CFB is the same code of football.
  //
  // An exemplar governs REGISTER -- connective prose, numbers subordinated into
  // claims -- not subject matter. CFB's real differences from the NFL (polls,
  // conference races, 130 teams, blowout margins) are content, and content is
  // scoped by SPORT_VOCAB_VIOLATIONS and the prose-style rules, not by adding a
  // second voice exemplar. A CFB-specific voice exemplar would also be a SCALE
  // change requiring its own scoring era; nothing measured says one is needed.
  //
  // 'College Football' already matched via 'football'. 'CFB' is what the
  // archive actually serves -- see field-relay-nba c52f496, which declared that
  // label before any row landed -- and it matched nothing.
  if (s.includes('nfl') || s.includes('football') || s.includes('cfl') || s.includes('cfb')) return 'football';
  // Added 2026-08-24 so a golf rule can be scoped TO golf. Knock-ons checked:
  // checkSportVocab returns [] for a class with no SPORT_VOCAB_VIOLATIONS entry.
  // voiceRegisterFor is UNCHANGED by this: golf has no voice segment, so it took
  // the keep-everything fallback before this branch existed and still does. See
  // that function's own comment for why narrowing it is not the right fix.
  if (s.includes('golf') || s.includes('pga')) return 'golf';
  // Tennis. `atp` and `wta` are the relay's own keys (_SPORT_NORMALIZE maps
  // 'atp tour' and 'wta tour'), and assembleContext promotes atp -> wta when the
  // league signals women's tennis -- both reach here as separate labels, so both
  // are matched. Added WITH Exemplar K, not before it: a class with no exemplar
  // takes voiceRegisterFor's keep-everything fallback, which is how golf came to
  // receive basketball and hockey exemplars while looking classified.
  if (s.includes('tennis') || s.includes('atp') || s.includes('wta')) return 'tennis';
  return null;
}

export function checkSportVocab(text, sport) {
  if (!text || !sport) return [];
  const cls = detectSportClass(sport);
  if (!cls) return [];
  const vocab = SPORT_VOCAB_VIOLATIONS[cls];
  if (!vocab) return [];
  const lower = text.toLowerCase();
  return vocab.forbidden.filter(term => lower.includes(term));
}

// ── Layer 2c: generic lead sentence detection ───────────────────────────────
export const LEAD_SENTENCE_RE = /^The [A-Z][a-z]+ (are|have|will|look|need|must|face|enter|hope|want|seek|open|host|visit|travel|return|aim|play|sit|stand|hold|lead|trail|take|make|get)\b/;

export function hasGenericLead(text) {
  if (!text) return null;
  const firstSentence = text.trim().split(/[.!?]/)[0];
  return LEAD_SENTENCE_RE.test(firstSentence.trim()) ? firstSentence.trim() : null;
}

// ── Layer 2d: stat verification ─────────────────────────────────────────────
// Extracts stats from the prompt context block ("Leaders: Brunson 28pts ...")
// and verifies they appear in the generated text.
export function extractStatsFromContext(prompt) {
  if (!prompt) return [];
  // Match numeric+unit patterns: "29.0 PPG", "107.7 DRTG", "+17%", "3.7 BPG"
  const stats = new Set();
  const patterns = [
    /\b\d{1,3}(?:\.\d{1,2})?\s*(?:PPG|APG|RPG|BPG|SPG|MPG)\b/g,
    /\b\d{1,3}(?:\.\d{1,2})?\s*(?:ERA|WHIP|OPS|WAR)\b/gi,
    /\b\d{1,3}(?:\.\d{1,2})?\s*(?:DRTG|ORTG|PACE)\b/g,
    /\b\d{1,3}(?:\.\d{1,2})?%\b/g, // percentages
    /\b\d{1,3}-\d{1,3}\b/g, // series records like 3-2
    /\b\d{1,3}\s+(?:points|goals|runs|hits|shots)\b/gi,
  ];
  // The GIO editorial block is background, not this game's data: it carries archive dates and earlier games' scores, and tells
  // the writer never to repeat a prior score. Demanding them here put them in the recap (2026-12-29).
  const data = String(prompt).replace(/\[GIO ARCHIVE EDITORIAL BRIEF[\s\S]*?\[END GIO ARCHIVE EDITORIAL BRIEF\]/g, ' ');
  for (const p of patterns) {
    const matches = data.match(p) || [];
    matches.forEach(m => stats.add(m.trim()));
  }
  return [...stats];
}

export function missingStats(prompt, text) {
  if (!prompt || !text) return [];
  const required = extractStatsFromContext(prompt);
  if (!required.length) return [];
  const lower = text.toLowerCase();
  return required.filter(s => !lower.includes(s.toLowerCase()));
}

// ── Layer 2e: cross-sport hallucination (May 31 2026) ───────────────────────
// Trophy-first detection. See journalism-quality.js inline docs and
// index.html Layer 2e block for full architecture notes.
export const LEAGUE_TROPHIES = {
  nba:  ['nba finals','nba championship','wcf','ecf','western conference finals','eastern conference finals',"larry o'brien"],
  nhl:  ['stanley cup','stanley cup final','stanley cup finals'],
  mlb:  ['world series','alcs','nlcs','al championship series','nl championship series','american league championship','national league championship',"commissioner's trophy"],
  nfl:  ['super bowl','afc championship','nfc championship','afc title game','nfc title game','vince lombardi','lombardi trophy'],
  mls:  ['mls cup','mls cup final'],
  epl:  ['premier league title','premier league trophy','prem title'],
  ucl:  ['champions league final','ucl final','europa league final','conference league final'],
  wnba: ['wnba finals','wnba championship'],
  afl:  ['afl grand final','afl premiership'],
  wc:   ['world cup final','world cup title']
};
export const LEAGUE_TEAMS = {
  nba:  ['spurs','knicks','lakers','celtics','warriors','nuggets','heat','bucks','thunder','sixers','76ers','mavs','mavericks','nets','pacers','bulls','cavs','clippers','suns','grizzlies','rockets','jazz','timberwolves','trail blazers','magic','hawks','wizards','raptors','san antonio','oklahoma city','new york knicks','golden state'],
  nhl:  ['hurricanes','golden knights','penguins','oilers','panthers','bruins','flyers','lightning','capitals','islanders','devils','blackhawks','red wings','sabres','maple leafs','canadiens','senators','jets','blues','wild','avalanche','stars','predators','sharks','kraken','blue jackets'],
  mlb:  ['yankees','dodgers','red sox','astros','phillies','braves','mariners','blue jays','guardians','tigers','twins','royals','white sox','angels','athletics','padres','giants','rockies','diamondbacks','dbacks','cubs','cardinals','brewers','pirates','reds','marlins','mets','nationals'],
  nfl:  ['chiefs','patriots','cowboys','eagles','49ers','niners','ravens','bills','dolphins','jets','steelers','browns','bengals','colts','jaguars','texans','titans','broncos','raiders','chargers','vikings','packers','bears','lions','falcons','saints','buccaneers','bucs','commanders','seahawks'],
  mls:  ['inter miami','lafc','la galaxy','seattle sounders','portland timbers','atlanta united','nycfc'],
  wnba: ['liberty','aces','indiana fever','phoenix mercury','connecticut sun','seattle storm','lynx','dallas wings','washington mystics','atlanta dream','chicago sky'],
  afl:  ['collingwood','sydney swans','greater western sydney','geelong cats','melbourne demons','richmond tigers','hawthorn hawks','essendon bombers','carlton blues','western bulldogs','adelaide crows','port adelaide','brisbane lions','gold coast suns']
};
export const CROSS_LINK_VERBS = /\b(face|faces|facing|faced|advance(?:s|d)?\s+to(?:\s+face)?|play(?:s|ed|ing)?(?:\s+against)?|meet(?:s|ing)?|matchup\s+(?:with|against)|winner\s+of|opponent\s+(?:will\s+be|is)|takes?\s+on|squares?\s+off\s+(?:with|against))\b/i;

export function hasCrossSportHallucination(text) {
  if (!text) return [];
  const sentences = text.split(/(?<=[.!?])\s+/).filter(s => s.length > 10);
  const flagged = [];
  for (const sentence of sentences) {
    if (!CROSS_LINK_VERBS.test(sentence)) continue;
    const lower = sentence.toLowerCase();
    const trophyLeagues = new Set();
    const teamLeagues   = new Set();
    const signals = [];
    for (const [league, trophies] of Object.entries(LEAGUE_TROPHIES)) {
      for (const t of trophies) {
        if (lower.includes(t)) {
          trophyLeagues.add(league);
          signals.push(`${league}:trophy:${t}`);
          break;
        }
      }
    }
    if (trophyLeagues.size > 0) {
      for (const [league, teams] of Object.entries(LEAGUE_TEAMS)) {
        for (const t of teams) {
          const match = t.includes(' ')
            ? lower.includes(t)
            : new RegExp('\\b' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b').test(lower);
          if (match) {
            teamLeagues.add(league);
            signals.push(`${league}:team:${t}`);
            break;
          }
        }
      }
    }
    const distinctTrophyLeagues = [...trophyLeagues];
    const distinctTeamLeagues   = [...teamLeagues];
    let isCross = false;
    if (distinctTrophyLeagues.length >= 2) isCross = true;
    for (const tl of distinctTeamLeagues) {
      for (const trl of distinctTrophyLeagues) {
        if (tl !== trl) { isCross = true; break; }
      }
      if (isCross) break;
    }
    if (isCross) {
      const allLeagues = [...new Set([...distinctTrophyLeagues, ...distinctTeamLeagues])];
      flagged.push({ sentence: sentence.trim(), leagues: allLeagues, signals });
    }
  }
  return flagged;
}

// ── Layer 3: prose scoring (JQ v3 — Jun 8 2026) ─────────────────────────────
// Mirrors browser scoreProse() — same dimensions, same weights, one SCALE table.
// Worker runtime: no localStorage, no DOM, and no game object on a slate brief.
//
// NO CEILING IS WRITTEN HERE, AND THAT IS THE POINT. Every total is DERIVED
// further down this file from SCALE and SLATE_CAPS — NOMINAL_TOTAL,
// REACHABLE_CEILING, FOUR_FIFTHS_REACHABLE, and the _GAME pair. Read them
// there, or call them. Do not carry a copy.
//
// WHAT THIS COMMENT SAID UNTIL 2026-09-20, kept because the way it failed is
// the reason the rule above exists:
//
//     "0-300 scale … same 300-point ceiling, same 10 dimensions"
//     "Dims 7/10 return N/A, ceiling reduces to 245"
//     "Ceiling breakdown: 150(base) + … + 30(matchup=N/A→0) = 245"
//
// Four separate things in that were false when it was corrected:
//
//   - The total is 294, and per the SCALE block it always was: the 300 was a
//     label rather than a sum.
//   - SCALE carries ELEVEN weights, not ten.
//   - Dim 7 (ctx) still contributes 0 with no game, but `margin` and
//     `finality` ABSTAIN AT THE MIDPOINT rather than returning N/A. Neither is
//     unreachable, so the reachable total is well above 245.
//   - `matchup` has not named a dimension since the era-6 rename to `margin`.
//     That rename is the defect recorded further down under "ERA 6 REOPENED
//     THIS": two filters matched NOTHING and REACHABLE_CEILING moved 245 -> 277
//     silently.
//
// THE COMMENT DIRECTLY BELOW THIS ONE PREDICTED THIS EXACT FAILURE. It says the
// breakdown "used to live only in that comment, so 245 was a number a reader had
// to trust and a maintainer had to remember to update" — and then derives it.
// The derivation shipped. This paragraph, six lines above it, did not, and went
// on publishing 245.
//
// It was not only read by people. field-laboratory/src/Ceiling.fs transcribed
// this text in good faith (`Max = 245<point>`), CEILING-PROOF.md quotes it, and
// that repo's docs-check.mjs then compared the document against the
// transcription — a copy against a copy — and passed. One stale comment, three
// artefacts downstream, and a green check over all of it.
//
// ── The two scales, DERIVED (CC-CMD-2026-08-15-quality-bar-scale ask 3) ─────
// The breakdown above used to live only in that comment, so 245 was a number
// a reader had to trust and a maintainer had to remember to update. Summing the
// caps actually in play makes it move on its own when a dimension is added,
// disabled, or starts returning N/A.
//
// Why both numbers must be reported together (asks 1 and 2): 55 of the 300
// points are unreachable BY CONSTRUCTION in this runtime — Dim 7 (context) and
// Dim 10 (matchup) have no game object to score against and return N/A→0. So a
// flat 240 bar is 80% of the nominal rubric but 97.96% of what a brief here can
// actually earn, and "below_240_pct: 100" reads as an editorial catastrophe when
// it is an arithmetic certainty. Four-fifths of the REACHABLE scale is 196.
// REWEIGHTED 2026-08-23 (era 4, ask 6b of CC-CMD-2026-08-20-brief-data-quality).
// Previous: spec 30, statDepth 38, variety 30, density 16, fresh 36,
//           arc 45, ctx 25, temporal 20, voice 30, matchup 30.
//
// The ask: weight event grounding and finality above fluency, so that a recap
// of a game still in progress scores materially below a real one. Measured
// baseline, n=95 per class re-scored under one rubric
// (scripts/rescore-quality-6b.mjs): in-progress 175.2, reads-as-final 181.7 —
// a 6.5-point gap on a 300-point scale, at 2.8x the standard error.
//
// WHICH DIMENSIONS COULD DO THE WORK, measured rather than assumed. Separation
// between the two classes, normalised, final minus in-progress:
//
//   arcScore          +0.146    resolution language: a finished game resolves
//   contextAnchoring  +0.144    a recap names the final score
//   temporalScore     +0.111
//   voiceScore        -0.134    runs BACKWARDS
//   density           -0.120    runs BACKWARDS
//   variety, freshness, specificity, statDepth, matchupDepth   ~0
//
// So only three dimensions separate finished prose from in-progress prose, and
// two actively work against it — weight on voice and density was NARROWING the
// gap this ask exists to widen. Everything else is inert on this question, which
// is why the change is concentrated rather than spread across the table.
//
// The nominal total stays 300 on purpose. Every threshold in the codebase (240,
// 196, 110) reads against it, and a change that moved the total would shift all
// of them at once while wearing this change's name.
//
// Predicted effect, computed on the same rows before shipping: gap 6.4 -> 11.5,
// at 4.2x the standard error. Verified after deploy — see the era 4 entry.
//
// NOT the last word, and deliberately so. No dimension here reads game state;
// arc and ctx are proxies that correlate with finality. Putting the ENTIRE scale
// on the three forward dimensions was measured at gap 41.6, which is the ceiling
// of reweighting — and it destroys every other purpose the rubric serves. A
// dimension that reads finalized_at directly is not bounded that way, and is
// filed as CC-CMD-2026-08-23-finality-dimension rather than smuggled in here.
// TWO HALVES, AND ONLY ONE OF THEM IS AN INPUT. Corrected 2026-08-24.
//
// Dims 1-5 are multiplied by their weight in `base` (via the local W), so for
// those five the declared number IS the ceiling, by construction.
//
// Dims 6-10 are summed RAW. Their ceilings are literals inside their own
// computations, and `grep -n "SCALE\." src/journalism-quality.js` returns
// exactly one hit -- the W above. Nothing read arc, ctx, temporal, voice or
// matchup. They were documentation, and they had drifted from the code in both
// directions: arc 55 vs 45, ctx 32 vs 25, temporal 25 vs 20, voice 20 vs 30,
// matchup 24 vs 30.
//
// They are now the real ceilings. NOTHING ABOUT SCORING CHANGES -- these five
// were never consulted, so writing the true numbers here moves no score and no
// threshold. What changes is that the table stops lying, and
// scripts/check-scale-matches-implementation.mjs fails the deploy if it starts
// again: it reads each ceiling out of the expression that produces it and
// requires the declared weight to equal it.
//
// The declared total is therefore 294, not 300 -- and 294 is what every score
// ever computed was already on. `Math.min(300, ...)` in scoreProse has never
// bound and cannot: base <= 144 (specificity is a mean of per-sentence values
// each <= 1.0; statDepth, density are Math.min(1, ...); variety is
// uniqueW.size / words.length; freshness is 0-100 applied as /100 * 36) plus
// dims 6-10 <= 150. The 300 was a label, never the total.
export const SCALE = {
  // Dim 1-5, APPLIED in `base` (mirrors the local W in scoreProse)
  spec: 30, statDepth: 38, variety: 30, density: 10, fresh: 36,
  // Dim 6-10, RAW ceilings read out of the code that produces them
  arc: 33,        // era 5: was 45, funded Dim 11
  ctx: 17,        // era 5: was 25, funded Dim 11
  temporal: 20,   // Math.round((anchored / statSentences) * 20)
  voice: 30,      // Math.min(30, ...) in all four sport branches
  margin: 30,     // MARGIN_MAX — era 6: was `matchup`, an echo test with 0.54% data
  finality: 20,   // FINALITY_MAX — the 12 + 8 the two proxies released
};
// Dimensions with no input — and WHICH dimensions those are depends on the
// CALL SITE, not on the runtime. The original comment here, and the 2026-08-16
// session doc built on it, said Dims 7 and 10 "have no game object in the
// Worker runtime" and called 55 points unreachable BY CONSTRUCTION. Measured
// 2026-08-23 (scripts/rescore-quality-6b.mjs, n=190 real game_recap rows,
// outbox/rescore-quality-6b-2026-08-23T1447*.json), that is true for one brief
// shape and false for the other:
//
//   Dim 7 (ctx)     scored ABOVE ZERO on 181 of 190 game briefs. It is
//                   reachable. Eight of the ten runQualityChain call sites in
//                   src/index.js pass `game`, and scoreProse is called with it.
//   Dim 10 (matchup) scored zero on 190 of 190 — but NOT because it cannot run.
//                   Zero of those rows carried a matchupNote, because
//                   regular_season_games.note is populated on 36 of 1284
//                   finalized games (2.8%). Data starvation, not construction.
//                   The two have different fixes, which is why they are named
//                   differently here.
//
// So a slate brief, which covers many games and legitimately has no single
// `game` object, loses both. A game brief loses only Dim 10, and only until the
// note column is fed. Reporting one global 245 made a 97.96%-of-reachable
// argument about the 240 bar using the wrong denominator for the very rows the
// 0-of-523 finding was drawn from.
const _STOP_WORDS_RE = /^(their|about|would|could|which|should|after|before|against|during|while|other|first|since|still|being|where|these|those|there|every|until|under|again|from|with|this|that|have|will|they|been|were|what|when|into|than|then|also|each|over|more|most|such|both|some|only|very|just|like|well|even|back|game|team|play|year|time|week)$/i;

// Option (e) (CC-CMD-2026-12-03-datamuse-blocks-the-worker-egress): synchronous
// sports-cliche and lexical-freshness lexicon replacing external Datamuse calls.
export const TIER2_SPORTS_CLICHES = [
  ...SPARINGLY_PHRASES,
  'left it all on the', 'answered the bell', 'sent a message',
  'weather the storm', 'turn the page', 'fired on all cylinders',
  'bounced back', 'took care of business', 'down to the wire',
  'never looked back', 'clinical finish', 'sparked a rally',
  'brick wall', 'gutsy', 'gritty', 'set the tone',
  'steal the show', 'back against the wall', 'put on a clinic',
  'on the ropes', 'turned the tide', 'came up short', 'left no doubt',
];

export const TIER3_RECAP_FILLER = [
  'remains to be seen', 'time will tell', 'at the end of the day',
  'making a strong case', 'in a matchup that', 'both sides will look to',
  'when all is said and done', 'only time will tell',
];

export function computeSportsFreshness(words, text = '') {
  const contentWords = words.filter(w => w.length > 4 && !_STOP_WORDS_RE.test(w) && /^[a-z]/i.test(w));
  if (!contentWords.length) return 83;
  const lower = (text || words.join(' ')).toLowerCase();
  let penalty = 0;
  for (const phrase of TIER2_SPORTS_CLICHES) {
    let count = 0, idx = 0;
    while ((idx = lower.indexOf(phrase, idx)) !== -1) { count++; idx += phrase.length; }
    if (count === 1) penalty += 10;
    else if (count >= 2) penalty += 15;
  }
  for (const phrase of TIER3_RECAP_FILLER) {
    if (lower.includes(phrase)) penalty += 12;
  }
  const uniqueContent = new Set(contentWords.map(w => w.toLowerCase())).size;
  const ttr = uniqueContent / contentWords.length;
  if (ttr < 0.75) penalty += (0.75 - ttr) * 60;
  return Math.max(0, Math.min(100, Math.round(100 - penalty)));
}

async function _datamuseFreshness(words, text = '') {
  return computeSportsFreshness(words, text);
}

// Dim 8: Temporal Precision (0-20) — port from browser computeTemporalPrecision
function _temporalPrecision(text) {
  const sentences = text.split(/[.!?]+/).map(s => s.trim()).filter(Boolean);
  const STAT_RE = /\d+\.?\d*\s*(ppg|apg|rpg|pts?|points?|rebounds?|assists?|goals?|saves?|era|ops|mph|yards?|rbi|%|\+\/\-)/i;
  const TEMPORAL_RE = /\b(this series|this season|this postseason|in game \d|game \d|in \d{4}|since \d{4}|last \d+ games?|per game|on the year|this year|career|tonight|in the playoffs?|in these playoffs?)\b/i;
  let statSentences = 0, anchored = 0;
  for (const s of sentences) {
    if (STAT_RE.test(s)) { statSentences++; if (TEMPORAL_RE.test(s)) anchored++; }
  }
  if (statSentences === 0) return 10; // neutral
  return Math.round((anchored / statSentences) * 20);
}

// Dim 9: Voice Consistency (0-30) — port from browser computeVoiceConsistency
function _voiceConsistency(text, sport) {
  const tl = text.toLowerCase();
  const s = (sport || '').toLowerCase();
  let score = 15;
  if (s.includes('nba') || s.includes('basketball')) {
    const pos = [/quarter/i,/\bq[1-4]\b/i,/half-court/i,/\bpace\b/i,/\bspacing\b/i,/pick.and.roll/i].filter(r=>r.test(tl)).length;
    const neg = [/inning/i,/\bperiod\b/i,/\bpower play/i].filter(r=>r.test(tl)).length;
    score = Math.min(30, Math.max(0, 15 + pos * 4 - neg * 8));
  } else if (s.includes('nhl') || s.includes('hockey')) {
    const pos = [/\bperiod\b/i,/power play/i,/\bpp\b/i,/\bpk\b/i,/\bsave/i,/\bgoalie/i].filter(r=>r.test(tl)).length;
    const neg = [/inning/i,/quarter/i,/\byards\b/i].filter(r=>r.test(tl)).length;
    score = Math.min(30, Math.max(0, 15 + pos * 3 - neg * 8));
  } else if (s.includes('mlb') || s.includes('baseball')) {
    const pos = [/inning/i,/\bera\b/i,/\bwhip\b/i,/bullpen/i,/rotation/i].filter(r=>r.test(tl)).length;
    const neg = [/quarter/i,/\bperiod\b/i,/power play/i].filter(r=>r.test(tl)).length;
    score = Math.min(30, Math.max(0, 15 + pos * 3 - neg * 8));
  } else if (s.includes('soccer') || s.includes('mls') || s.includes('wc26') || s.includes('fifa')) {
    const pos = [/\bmatch\b/i,/possession/i,/\bminute\b/i,/\bhalf\b/i,/\bpressing\b/i].filter(r=>r.test(tl)).length;
    const neg = [/quarter/i,/inning/i].filter(r=>r.test(tl)).length;
    score = Math.min(30, Math.max(0, 15 + pos * 4 - neg * 5));
  }
  return score;
}

export async function scoreProse(text, opts = {}) {
  // opts.sport — string for voice consistency scoring
  if (!text) return 0;
  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length) return 0;
  const sentences = text.split(/[.!?]+/).map(s => s.trim()).filter(s => s.length > 3);
  const nSent = Math.max(1, sentences.length);
  const sentStarts = new Set(sentences.map(s => s.split(/\s+/)[0]));

  // Dim 1: Specificity (0→30) — CC-CMD-2026-07-16-journalism-quality-gate-redesign:
  // was a flat (nouns+numbers)/words ratio, which rewards telegraphic listing
  // (dropping connective/analytical prose) over specificity woven into real
  // sentences. Reproduced live: the file's own labeled ANTI-exemplar ("Stanley
  // Cup Final Game 1 begins tonight... 39-26-17 Golden Knights face the
  // (quoted as it read before 2026-08-23; the live anti-exemplar now carries ##
  // placeholders instead of these figures, which does not change the SHAPE this
  // rationale is about)
  // 53-22-7 Hurricanes...") scored 4x higher on this exact dimension (0.55 vs
  // 0.13) than FIELD_VOICE_REGISTER's own real Exemplar A, because listing
  // facts with minimal connective tissue maximizes a flat ratio. Redefined
  // per-sentence: a sentence carrying exactly 1 name-or-number is the ideal
  // (matches FIELD_PROSE_STYLE's own "ONE-NUMBER-PER-SENTENCE RATIO" rule —
  // "a brief with 4 numbers in 12 sentences breathes"), 2 is acceptable, 0 or
  // 3+ score lower — rewards prose rhythm, not raw density.
  // `properNouns` was declared here and used ONLY by Dim 4's ratio. That ratio
  // now uses numbers alone (see Dim 4 below, 2026-08-13), leaving this dead,
  // so it is removed rather than left to read as though something still
  // consumes it (Rule 63). Dim 1 is unaffected — its `factsPerSentence` counts
  // nouns per sentence with its own inline filter, not this array.
  const numbersAll  = words.filter(w => /\d/.test(w));
  const factsPerSentence = sentences.map(s => {
    const sw = s.split(/\s+/).filter(Boolean);
    const first = sw[0];
    const nouns = sw.filter(w => /^[A-Z]/.test(w) && w !== first && w.length > 1).length;
    const nums  = sw.filter(w => /\d/.test(w)).length;
    return nouns + nums;
  });
  const specificity = factsPerSentence.length
    ? factsPerSentence.reduce((sum, f) => {
        if (f === 1) return sum + 1.0;
        if (f === 2) return sum + 0.6;
        if (f === 0) return sum + 0.3;
        return sum + Math.max(0, 0.3 - (f - 3) * 0.1); // 3+ facts/sentence tapers toward 0 — "a box score with verbs"
      }, 0) / factsPerSentence.length
    : 0;

  // Dim 2: StatDepth (0→38) — was blind to FIELD's own preferred numbers-in-
  // prose grammar (FIELD_VOICE_REGISTER's appositive/prepositional/
  // parenthetical patterns: "Wembanyama at 23.2 and 9", "Brunson grinding out
  // 26 a night", "SAS -2.5" carry no unit suffix and matched zero stat
  // patterns — reproduced live, Exemplar A scored 0/1 statDepth despite being
  // full of real stats). Now counts any numeric token — already computed
  // above as numbersAll — scaled relative to sentence count (~1 stat per 2
  // sentences = full credit, matching the "breathes" ratio already stated in
  // FIELD_PROSE_STYLE) instead of a flat, length-blind ceiling of 4 raw
  // unit-suffixed matches.
  const statDepth = Math.min(1, numbersAll.length / Math.max(2, nSent * 0.5));

  // Dim 3: Variety (0→30)
  const uniqueW = new Set(words.map(w => w.toLowerCase().replace(/[^a-z]/g,'')).filter(w=>w.length>2));
  const variety = uniqueW.size / words.length;

  // Dim 4: Density (0→16) — CC-CMD-2026-07-16-journalism-quality-gate-redesign:
  // this was a raw, UNCLAMPED (properNouns+numbers)/nSent ratio multiplied
  // directly into `base` below — silently blowing through this dimension's
  // own documented 16-point ceiling (see file header comment) for any text
  // averaging more than 1 fact/sentence, with NO upper bound. Reproduced
  // live: the anti-exemplar (4.6 facts/sentence) contributed 74 raw points
  // here — nearly 5x its stated ceiling — while Exemplar A (1.9/sentence,
  // much closer to ideal) contributed only 30. The more wire-copy-stacked
  // the text, the more this dimension over-rewarded it, unbounded. Now peaks
  // at the ideal (~1 fact/sentence, per FIELD_PROSE_STYLE's own rule) and
  // tapers for both under- and over-stacked text, clamped to [0,1] before
  // its weight is applied.
  //
  // UNIT CORRECTED 2026-08-13 (CC-CMD-2026-08-13-jq-density-unit-fix). This
  // ratio was `(properNouns.length + numbersAll.length) / nSent`, but the rule
  // it cites — FIELD_PROSE_STYLE's ONE-NUMBER-PER-SENTENCE — governs NUMBERS:
  //   "Each sentence gets AT MOST ONE number. If a sentence has three, you
  //    have written a box score with verbs."
  // Sports prose is obligately proper-noun-dense. "Baltimore Orioles pitcher
  // Brandon Young faces a lineup" carries three proper nouns and ZERO numbers
  // — perfect compliance with the rule — and the old ratio scored it 3.0,
  // which this taper maps to 0.
  //
  // Measured over the real mlb_game corpus, n=592 pulled from D1
  // (scripts/jq-density-census.mjs, outbox/jq-density-census-2026-08-13*.json):
  //
  //   mean (PN+NUM)/sent   4.43   corpus MINIMUM 1.75 — no brief is near the
  //                               curve's peak of 1.0, and it hits 0 at 3.0
  //   mean numbers/sent    1.76   the quantity the rule actually governs
  //   Dim 4 as shipped     0.35 pts of 16, FLOORED for 91.2% of briefs
  //   Dim 4 numbers-only   9.89 pts of 16, floored for 7.9%
  //
  // So the dimension was not measuring the corpus: it returned the same value
  // for nine briefs in ten, because the quantity the rule governs is the
  // MINORITY term (numbers ≈ 40% of PN+NUM). The 7.9% that still floor under
  // the corrected unit are exactly the briefs at >=3 numbers/sentence — the
  // ones the rule names as "a box score with verbs".
  //
  // Taper shape deliberately unchanged this pass, per the CC-CMD. The known
  // internal contradiction — 6aed3bb's own comment calls Exemplar A "1.9/
  // sentence, much closer to ideal" while shipping a curve peaking at 1.0 that
  // docks it 45% — is real, independent of this unit bug, and left for its own
  // change so the two effects stay separable.
  //
  // Proper-noun crowding is deliberately NOT folded back in as a compensating
  // term. It is a real readability property but a DIFFERENT one, and a
  // combined metric is precisely what produced this bug.
  const rawDensity = numbersAll.length / nSent;
  const density = Math.max(0, Math.min(1, 1 - Math.abs(rawDensity - 1) * 0.5));

  // Dim 5: Freshness via synchronous sports-cliche & lexical-freshness scorer (0→36)
  const freshness = await _datamuseFreshness(words, text);

  // Derived from the single SCALE table above — same numbers, one source. Two
  // parallel copies would drift, which is the failure ask 3 of
  // CC-CMD-2026-08-15-quality-bar-scale exists to prevent: a ceiling that no
  // longer matches the weights actually in play.
  const W = { spec: SCALE.spec, statDepth: SCALE.statDepth, variety: SCALE.variety,
              density: SCALE.density, fresh: SCALE.fresh };
  const base = Math.round(
    specificity * W.spec +
    statDepth   * W.statDepth +
    variety     * W.variety +
    density     * W.density +
    freshness   * (W.fresh / 100)
  );

  // Dim 6: Narrative Arc (0-45) — Stakes(10)+Tension(10)+Resolution(10)+Bonus(15)
  const first = sentences[0] || '';
  const last  = sentences[sentences.length-1] || '';
  const stakes = /\b\d-\d\b/.test(first) ||
    /\b(finals|championship|eliminated|advance|clinch|series|title|cup|playoffs)\b/i.test(first) ||
    /\b(first since|since \d{4}|\d+ years?|hasn.t.*since)\b/i.test(first);
  const tension = sentences.some(s => {
    const sw = s.split(/\s+/);
    const hasPlayer = sw.some(w => /^[A-Z][a-z]{2,}/.test(w) && !sentStarts.has(w) && w.length > 3);
    const hasStat   = /\d/.test(s) && (/\d+\.\d/.test(s) || /\d+%/.test(s) ||
      /\b(pts?|points?|rebounds?|assists?|goals?|ppg|apg|rpg|saves?)\b/i.test(s));
    return hasPlayer && hasStat;
  });
  const resolution = /\b(watch|look for|decide|determine|force|need|must|whether|tonight|expect|key|swing)\b/i.test(last) ||
    /\bif\b/i.test(last) || /\?/.test(last) ||
    sentences.length >= 2 && /\b(will|could|may|might)\b/i.test(last);
  const bonus = stakes && tension && resolution;
  const arcScore = (stakes?8:0) + (tension?8:0) + (resolution?8:0) + (bonus?9:0);

  // Dim 7: Context Anchoring (0→25) — brief anchors to the actual matchup.
  // Awards points when team names and final score appear in prose.
  // Data source: opts.game = { home, away, homeScore, awayScore }
  let dim7 = 0;
  if (opts.game) {
    const { home, away, homeScore, awayScore } = opts.game;
    const tl = text.toLowerCase();
    const homeTerm = (home || '').toLowerCase().split(/\s+/).filter(Boolean).pop() || '';
    const awayTerm = (away || '').toLowerCase().split(/\s+/).filter(Boolean).pop() || '';
    if (homeTerm.length > 2 && tl.includes(homeTerm)) dim7 += 6;
    if (awayTerm.length > 2 && tl.includes(awayTerm)) dim7 += 6;
    const hs = homeScore != null ? String(homeScore) : '';
    const as_ = awayScore != null ? String(awayScore) : '';
    if ((hs && text.includes(hs)) || (as_ && text.includes(as_))) dim7 += 5;
  }

  // Dim 8: Temporal Precision (0-20)
  const temporalScore = _temporalPrecision(text);
  // Dim 9: Voice Consistency (0-30)
  const voiceScore = _voiceConsistency(text, opts.sport || '');

  // Dim 10: Margin Agreement (0→30) — era 6. Was matchupNote echo; see
  // marginAgreement's own header for why an echo test could not be fixed by
  // populating the column. Reads the RESULT, which is on every finalized row.
  const dim10r = marginAgreement(text, opts.game && Number.isFinite(opts.game.homeScore)
    ? { homeScore: opts.game.homeScore, awayScore: opts.game.awayScore,
        wentToOt: !!opts.game.wentToOt }
    : null);
  const dim10 = dim10r.score;

  // Dim 11: Finality Agreement (0→20) — does the prose agree with whether the
  // game was actually over? The ONLY dimension that reads game state; arc and
  // ctx are proxies for it, and reweighting proxies is bounded at 38.2 against
  // this scale while zeroing every other purpose the rubric serves.
  //
  // Funded from the two proxies it replaces, so the nominal total is unchanged
  // at 294: arc 45->33, ctx 25->17. That funding is the honest answer to "is
  // this just re-buying arc and ctx under a new name" — it is measurable, and
  // the answer is no: over 128 real rows the current rubric separated correct
  // from incorrect finality readings by -4.0 at 0.9x the standard error, which
  // is to say not at all.
  //
  // Data source: opts.game.finalizedAt. Absent -> the dimension abstains at the
  // midpoint and says so, rather than scoring zero. Dim 10 scored zero on 190 of
  // 190 rows for two months and passed every aggregate test while doing nothing.
  const dim11 = finalityAgreement(text,
    opts.game ? (opts.game.finalizedAt ? true : (opts.game.finalizedAt === null ? false : null)) : null,
    opts.sport);

  // Full 294-point ceiling — all 11 dimensions active.
  const total = Math.min(294, Math.max(0,
    base + arcScore + temporalScore + voiceScore + dim7 + dim10 + dim11.score
  ));
  if (opts.breakdown) {
    // Each dim normalized to its own ceiling as a 0-1 fraction, for
    // comparing otherwise-incomparable dimensions (e.g. density's raw
    // ratio vs arcScore's 0-45 points) to find the weakest ones. Clamped
    // defensively to [0,1] -- density and specificity have no inline cap
    // in their own computation above (unlike statDepth/dim7/dim10/
    // voiceScore/temporalScore, which are already hard-capped) and
    // freshness is a 0-100 scale, not 0-1 (see _datamuseFreshness) --
    // dividing by 100 here mirrors the same scaling already applied in
    // `base`'s freshness * (W.fresh/100) term. This block is purely
    // additive: does not change `total`'s computation above it.
    return {
      total,
      dims: {
        specificity:      Math.min(1, Math.max(0, specificity)),
        statDepth:        Math.min(1, Math.max(0, statDepth)),
        variety:          Math.min(1, Math.max(0, variety)),
        density:          Math.min(1, Math.max(0, density)),
        freshness:        Math.min(1, Math.max(0, freshness / 100)),
        arcScore:         Math.min(1, Math.max(0, arcScore / 33)),
        contextAnchoring: Math.min(1, Math.max(0, dim7 / 17)),
        temporalScore:    Math.min(1, Math.max(0, temporalScore / 20)),
        voiceScore:       Math.min(1, Math.max(0, voiceScore / 30)),
        marginAgreement:  Math.min(1, Math.max(0, dim10 / MARGIN_MAX)),
        finality:         Math.min(1, Math.max(0, dim11.score / FINALITY_MAX)),
      },
      // The verdict travels with the score. A 0.5 on this dimension is an
      // abstention, a 0 is a contradiction, and an aggregate that cannot tell
      // them apart is describing two different failures as one number.
      finality_verdict: dim11.verdict,
      margin_verdict: dim10r.verdict,
      margin_fact: dim10r.fact,
    };
  }
  return total;
}

// ── Dim 11 candidate: finality agreement ────────────────────────────────────
//
// STAGED — consumed by scripts/rescore-quality-6b.mjs, which projects its effect
// on real rows before it is wired into scoreProse. Not yet part of any score.
// CC-CMD-2026-08-23-finality-dimension.
//
// WHY IT EXISTS. Nothing in scoreProse reads game state. arc and ctx correlate
// with finality — a finished game produces resolution language, and a recap
// names the final score — but a well-written preview produces resolution
// language too, and an in-progress brief quoting a current score satisfies ctx's
// score test. Reweighting proxies has a bound, measured at 38.2 against the real
// scale, and reaching it zeroes every other dimension. Reading the fact does not
// have that bound.
//
// ONE IMPLEMENTATION, TWO CONSUMERS, ON PURPOSE. Era 4's recorded effect was a
// candidate simulation that scoreProse never applied, because the projection and
// the scorer each had their own copy of the weights. The projection imports THIS
// function; when it ships, scoreProse will call the same one. They cannot
// diverge because there is nothing to diverge from.
//
// IT SCORES AGREEMENT, NOT FINALITY. A brief reading as final on a game that is
// not final is the defect the parent ask named. A brief hedging — "at halftime",
// "through 40 minutes" — about a game that finished hours ago is the same defect
// mirrored, and is equally wrong. Both score zero. A correctly hedged brief on a
// live game scores full marks, which is the whole point and is also why the
// LIVE_LANG prose-only split cannot measure this dimension: under that split,
// rewarding correct hedging looks like a regression.
export const MARGIN_MAX = 30;

// Dim 10, re-pointed in era 6. It used to score how many words from
// `matchupNote` reappeared in the prose -- an ECHO test, not a depth test. The
// note is injected into the prompt, so the dimension paid 30 points for
// repeating an input back out, while `check-prompt-example-leak.mjs` two files
// over exists to catch prose reproducing injected strings. Dim 10 sat on the
// permitted side of that line by technicality rather than design.
//
// It also had no data: 7 of 1292 finalized non-golf games carry a note (0.54%),
// and the 30 golf rows that inflated the headline to 2.8% hold leaderboard
// positions like "Wyndham Clark -17" for a sport with no matchup at all.
// Populating the column would have made the dimension WORSE -- a fully covered
// echo test measures how obediently the generator parrots a hand-written hook.
//
// Margin agreement is the same 2x2 as Dim 11 against a fact that is on every
// finalized row and cannot be copied out of the prompt, because it is a
// RELATION between two numbers rather than a string.
//
// SPORT-FREE ON PURPOSE. A one-run MLB game and a one-point NBA game are not
// comparable in absolute margin, so nothing here is tuned per sport:
//   tight    - went to extra time, or decided by <= 1
//   lopsided - the loser finished at <= 60% of the winner's score, which is
//              one-sided in every sport this relay carries (8-3, 120-70, 35-10)
//   ordinary - everything between, where no honest verdict exists, so it abstains
// ── THE THRESHOLDS WERE MADE SPORT-FREE. THE VOCABULARY WAS NOT. ───────────
//
// Era 6 shipped with 4 of 128 rows judged and 47 `no-clear-reading` on rows
// where a real verdict existed. The manifest was made to carry the actual prose
// of six of them rather than leave the cause to inference
// (outbox/rescore-quality-6b-20260824T141752Z.json), because the two candidate
// causes have different fixes and the old Dim 10 spent two months fixed the
// wrong way. Five of the six say it outright, in words neither regex held:
//
//   "Neither side managed to break the deadlock"          0-0, fact tight
//   "a scoreless stalemate ... finished 0-0"              0-0, fact tight
//   "This scoreless draw leaves the aggregate tied at 0"  0-0, fact tight
//   "Brentford dominated ... shutting out Spurs 3-0"      3-0, fact lopsided
//   "the visitors dominate possession"                    3-0, fact lopsided
//
// So: blind regex, not silent prose. And the pattern in the misses is one thing
// -- one-run, one-possession, walk-off, extra innings. The list was written for
// American sports and the corpus is mostly European soccer, where a tight game
// is a deadlock, a stalemate or a goalless draw. Half of "sport-free" got done.
//
// TWO DELIBERATE EXCLUSIONS, both about not manufacturing a contradiction:
//
// `level`, `tied` and bare `draw` describe an IN-GAME state as often as a final
// margin ("level at halftime before Arsenal ran away with it"). Reading that as
// a closeness claim on a game that finished 4-1 makes it `mixed`, which scores
// zero -- so a correctly narrated blowout would be penalised for describing its
// own first half. Finality can treat mixed as a contradiction because "at
// halftime" and "held on to win" genuinely cannot both be true of one brief.
// A margin that changed during the game is not a contradiction, it is a game.
//
// `emphatic` was tried and dropped. It modifies the manner of a single goal as
// often as the size of a win, so "an emphatic late winner sealed it 1-0" read as
// BOTH close and lopsided and scored 0 as a self-contradiction -- accurate prose
// punished for being accurate. Same conservative call as soccer 2-0 counting as
// ordinary: when a word is ambiguous the dimension abstains rather than guesses.
//
// `dominated possession` is a possession claim, not a margin claim. A 1-0 win
// where one side dominated possession is a TIGHT game described accurately, and
// scoring it `calls-a-tight-game-a-rout` would punish the truth. Excluded by
// lookahead rather than by dropping `dominate`, which is the ordinary English
// word for winning big and appears in the sample above doing exactly that.
const _READS_CLOSE   = /\b(narrow(ly)?|nail-?biter|one-run|one-score|one-possession|one-goal|overtime|extra innings|extra time|walk-?off|penalty shoot-?out|edged|held on|held off|hung on|survived|late winner|down to the wire|clinched it late|deadlock|stalemate|scoreless draw|goalless|all square|shared the spoils|slender)\b/i;
const _READS_LOPSIDED = /\b(rout(ed)?|blowout|cruised|breezed|comfortabl[ey]|dominant(ly)?|ran away|ran riot|never in doubt|coasted|thrashed|hammered|romp(ed)?|one-sided|outclassed|brushed aside|swept aside|demolished|overwhelmed|whitewash(ed)?)\b|\bdominat(?:e|ed|es|ing|ion)\b(?!\s+(?:possession|the ball|territory|midfield|play))/i;

/**
 * @param {string} text
 * @param {{homeScore:number, awayScore:number, wentToOt:boolean}|null} result
 * @returns {{score:number, fact:string, reading:string, verdict:string}}
 */
export function marginAgreement(text, result) {
  const t = String(text || '');
  const close = _READS_CLOSE.test(t);
  const wide  = _READS_LOPSIDED.test(t);
  const reading = close && wide ? 'mixed' : close ? 'close' : wide ? 'lopsided' : 'neither';

  const hs = result?.homeScore, as = result?.awayScore;
  const known = Number.isFinite(hs) && Number.isFinite(as);
  if (!known) return { score: MARGIN_MAX / 2, fact: 'unknown', reading, verdict: 'unknown-result' };

  const hi = Math.max(hs, as), lo = Math.min(hs, as), diff = hi - lo;
  // BOTH signals, because neither works alone across these sports. Ratio alone
  // called 5-3 lopsided (3/5 = 0.6) when it is an ordinary baseball game; margin
  // alone would call NBA 120-110 a rout. Requiring diff >= 3 AND the loser at or
  // under 60% of the winner holds up on the real shapes: 8-3 (0.38, 5), 120-70
  // (0.58, 50), 35-10 (0.29, 25), 3-0 soccer (0.00, 3) are all lopsided; 5-3
  // (0.60, 2) and 2-0 soccer (0.00, 2) are not. Conservative on purpose -- an
  // ordinary game abstains, and abstaining is not a failure.
  const fact = (result.wentToOt || diff <= 1)          ? 'tight'
             : (diff >= 3 && hi > 0 && lo / hi <= 0.6) ? 'lopsided'
             : 'ordinary';

  // Same precedent as Dim 11: prose that says both cannot be corrected by
  // learning the fact, because the contradiction is already inside it.
  if (reading === 'mixed')
    return { score: 0, fact, reading, verdict: 'contradicts-itself' };
  if (fact === 'ordinary' || reading === 'neither')
    return { score: MARGIN_MAX / 2, fact, reading,
             verdict: fact === 'ordinary' ? 'no-honest-verdict' : 'no-clear-reading' };

  const agrees = (fact === 'tight' && reading === 'close')
              || (fact === 'lopsided' && reading === 'lopsided');
  return { score: agrees ? MARGIN_MAX : 0, fact, reading,
           verdict: agrees ? 'agrees'
                  : (fact === 'tight' ? 'calls-a-tight-game-a-rout' : 'calls-a-rout-close') };
}

export const FINALITY_MAX = 20;

// Observed in real briefs. The hedge list is the same vocabulary as
// rescore-quality-6b's LIVE_LANG predicate, which was derived from live rows
// rather than imagined, plus the innings/break forms that predicate misses.
// `through 90 minutes` and `through 120 minutes` are not a clock reading: they are
// the length of a completed football match (ask A2, rows in the era 9 entry), so
// they are excluded here. They are NOT read as finished either: a stored FA Cup row
// says "head to a shootout after finishing 3-3 through 120 minutes of play", a game
// still being played. Abstaining is the dimension's own answer to prose it cannot read.
const _READS_HEDGED = /\b(scoreless|at halftime|at the half|at the break|through (?!(?:90|120) minutes\b)\d+ (?:minutes|innings)|(?:first|second)-half action|minutes into|innings into|currently|so far this (?:half|game)|remains? (?:tied|scoreless))\b/i;
const _READS_FINAL  = /\b(final score|finished|held on|held off|closed out|survived|sealed|clinched|advanced|beat|defeated|edged|downed|swept|fell to|lost to|won \d+-\d+|wins? \d+-\d+)\b/i;

// ── Ask A2: the lexicon, closed from the corpus ─────────────────────────────
// CC-CMD-2026-08-23-finality-dimension, follow-up 2026-12-17. Every form below
// was read off stored `briefs` rows (field-archive, game_recap n=5463 and
// game_live n=4582, read 2026-12-17); the rows, the counts and what they do NOT
// show are in the era 9 entry and in outbox/cc-session-2026-12-17-finality-lexicon-a2-relay.md.
// A form with no stored row is not here: an en-dash in `won N-N` and an em-dash
// score were each searched for and matched 0 rows, so neither was added.
//
// `scoreless` describing what a side DID ("held Pitt scoreless", "played to a
// scoreless draw", "broke the scoreless tie") reports a result, not the state of
// the game now, so it is masked before the hedge test. The sentence is masked,
// not the word list: a bare `scoreless` stays a hedge everywhere else, and
// `remain(s) scoreless` is tested on the unmasked text so a causative verb earlier
// in the sentence cannot hide it.
const _SCORELESS_AS_RESULT = /\b(?:played to a|finished in a|ended in a|broke a|broke the|break the|breaking the)\s+scoreless\b|\b(?:held|holding|holds?|kept|keeps?|keeping|leaving|leaves|left)\b[^.!?\n]{0,40}?\bscoreless\b/gi;
const _REMAINS_SCORELESS = /\bremains? scoreless\b/i;

// Forms that read a game as finished and that the stored rows show. `past <team>`
// is case-sensitive on purpose (a team is capitalised; "the past", "past three
// games" are not), and weekday and month names are excluded.
const _FINAL_FORMS = [
  ['score-led result', /\b\d+\s*[-–]\s*\d+\s+(?:(?:road|home)\s+)?(?:win|victory|loss|defeat|draw|rout)\b/i],
  ['win over', /\b(?:win|victory)\s+(?:over|against)\b/i],
  ['past a team', /\bpast\s+(?!(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|January|February|March|April|May|June|July|August|September|October|November|December)\b)[A-Z]/],
  ['drew a score', /\bdrew\s+\d+\s*[-–]\s*\d+\b/i],
  ['minute winner', /\b\d+(?:st|nd|rd|th)-minute winner\b/i],
  ['through four quarters', /\bthrough four quarters\b/i],
];

/**
 * @param {string} text
 * @param {true|false|null} isFinal  true = game finalized, false = not, null = unknown
 * @param {string|null} [sport]  the sport label; given, the class's FINISH_TABLE phrases are removed from the FINAL reading
 * @returns {{score:number, reading:string, verdict:string, finish?:{class:string|null, status:string, applied:string[]}}}
 *
 * `null` scores the midpoint and says so. A slate brief covers many games and
 * has no single finality; scoring it zero would repeat Dim 10's failure, where a
 * dimension that was zero on 190 of 190 rows passed every aggregate test for two
 * months while doing nothing.
 */
export function finalityAgreement(text, isFinal, sport) {
  const t = String(text || '');
  // Ask A1 option (b): when the caller names a sport (a label, or null/'' for "none known"), the FINAL reading is
  // taken from the text with that class's FINISH_TABLE phrases removed. A caller that passes NO sport (the
  // argument is undefined) gets exactly the reading it always had and no `finish` key.
  const fin = sport === undefined ? null : finishReading(t, sport);
  const forFinal = fin ? fin.text : t;
  const hedged = _READS_HEDGED.test(t.replace(_SCORELESS_AS_RESULT, (m) => m.replace(/scoreless/i, 'blanked')))
              || _REMAINS_SCORELESS.test(t);
  const final_ = _READS_FINAL.test(forFinal) || _FINAL_FORMS.some(([, re]) => re.test(forFinal));
  const reading = hedged && final_ ? 'mixed' : hedged ? 'hedged' : final_ ? 'final' : 'neither';
  const out = (r) => (fin ? { ...r, finish: { class: fin.class, status: fin.status, applied: fin.applied } } : r);

  if (isFinal === null || isFinal === undefined)
    return out({ score: FINALITY_MAX / 2, reading, verdict: 'unknown-finality' });

  // `mixed` scores ZERO, not the midpoint. Changed 2026-08-24 after the live
  // corpus produced four of them: briefs carrying BOTH hedging and resolution
  // language -- "at halftime" and "held on to win" in the same prose.
  //
  // That is worse than committing to the wrong answer, not more ambiguous than
  // it. A brief that reads as final on a live game is corrected the moment you
  // know the fact; a brief that says both cannot be corrected by any fact,
  // because it already contains its own contradiction. Scoring it the same as
  // prose that simply says nothing about finality rewards self-contradiction for
  // hedging its bets.
  //
  // Its own verdict, not folded into no-clear-reading: the two have different
  // fixes. `neither` wants richer prose; `contradicts-itself` wants a rewrite.
  if (reading === 'mixed')
    return out({ score: 0, reading, verdict: 'contradicts-itself' });
  if (reading === 'neither')
    return out({ score: FINALITY_MAX / 2, reading, verdict: 'no-clear-reading' });

  const agrees = isFinal ? reading === 'final' : reading === 'hedged';
  return out({ score: agrees ? FINALITY_MAX : 0, reading,
           verdict: agrees ? 'agrees' : (isFinal ? 'hedges-a-finished-game' : 'calls-a-live-game-final') });
}

// ── Ask A9 of CC-CMD-2026-08-23-finality-dimension (field-laboratory docs/): arithmetic a brief's own claims must pass
// against the facts the prompt carried. No model call, no score: a deterministic reading of two things a stored brief
// has said, each against the text the model was given.
//
//   1. A QUARTER CLAIM (finding G5). "ahead 117-114 through three quarters" names a score and a number of quarters.
//      The prompt's game-data line carries the quarter scores (`Q1-Q4: 32-35, 30-33, 28-23, 24-26`, away first, one
//      pair per quarter, the last pair of a live game the quarter in progress), so the score after N quarters is the
//      sum of the first N pairs. A score bound to the phrase that is neither that pair nor its reverse is a hit
//      (`quarter-claim-mismatch`). WIRED: liveBriefHits (src/journalism-quality.js) reads it for a live game.
//   2. A RECORD CLAIM (findings G3, G4, premise P5). "improved to 12-15", "fell to 14-13 overall": a record moved
//      to by a result. P5 (2026-12-20) found the context's record at final is the POST-game record, so the record
//      a recap claims must be one the context already holds, not the context's plus the result. A claimed record the
//      context does not hold is a hit (`record-claim-not-in-context`). WIRED 2026-12-21 (owner: "Option 1"): runQualityChain reads it
//      for a FINAL game (opts.checkFinalRecord), takes one retry, and never refuses; see recordClaimHits and recordRetryPrompt.
//
// WHAT THIS IS NOT. It is not a reading of every number in a brief: a quarter claim with no score bound to it is not
// judged, and neither is a claim about a quarter still in progress. Each abstention is a status on the claim, so a
// reader of the result sees how many claims were judged beside how many hit (Rule 91).
//
// Everything here is pure: strings in, plain objects out. It lives in this file, not its own, because every check that
// mutates this file copies it to a temporary directory and a relative import would not resolve there.

export const QUARTER_HIT = 'quarter-claim-mismatch';
export const RECORD_HIT = 'record-claim-not-in-context';

const NUMBER_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };

// The words a `Status:` line uses for a finished game, by sport class (owner, 2026-12-28: "Full time/final score acceptable for
// soccer. Final score/game over for other sports"; plain "Final" is what those sports' prompts say). A sport with no row of its
// own takes the default. Rows: lab docs/CC-CMD-2026-12-19-sport-vocabulary-ledger.md.
const FINISHED_STATUS = {
  soccer: /\b(?:full time|final score)\b/i,
  default: /\b(?:final|game over)\b/i,
};

// ── the prompt's game-data line ──────────────────────────────────────────────────────────────────────────────

/**
 * What the prompt's `Game data:` line and `Status:` line carry that A9 reads.
 *   periods: `Q1-Qn: a-b, a-b, ...` (basketball quarters), away first, null when absent or malformed
 *   state:   'final' | 'halftime' | 'live' | 'pre' | null, from the `Status:` line; the words for final are FINISHED_STATUS's
 *   teams:   { away, home } each { name, records: ['14-12', '4-10', ...] } from `Name (W-L season, W-L road) score @ ...`,
 *            or for soccer from `Home (W-D-L season) score v Away (...)`, home first (src/game-line.js)
 * @param {string} prompt
 * @param {string} [sport] the job's sport label; without one the prompt is read as a sport with no row of its own
 * @returns {{periods: ({unit:'Q', away:number[], home:number[]}|null), state: (string|null), teams: ({away:object, home:object}|null)}|null}
 *          null when the prompt carries no `Game data:` line
 */
export function parsePromptContext(prompt, sport) {
  const cls = detectSportClass(sport);
  const p = String(prompt || '');
  const gd = /^Game data: (.*)$/m.exec(p);
  if (!gd) return null;
  const line = gd[1];

  let periods = null;
  const q = /\bQ1-Q(\d+): (\d+-\d+(?:, \d+-\d+)*)/.exec(line);
  if (q) {
    const pairs = q[2].split(', ').map((s) => s.split('-').map(Number));
    if (pairs.length === Number(q[1])) periods = { unit: 'Q', away: pairs.map((x) => x[0]), home: pairs.map((x) => x[1]) };
  }

  let state = null;
  const st = /^Status: ([^.\n]*)/m.exec(p);
  if (st) {
    if ((FINISHED_STATUS[cls] || FINISHED_STATUS.default).test(st[1])) state = 'final';
    else if (/\bhalftime\b/i.test(st[1])) state = 'halftime';
    else if (/\bscheduled\b/i.test(st[1])) state = 'pre';
    else state = 'live';
  }

  let teams = null;
  const t = /^(.+?) \(([^)]*)\)(?: \d+)? (@|v) (.+?) \(([^)]*)\)(?: \d+)?(?= ·|$)/.exec(line);
  if (t && (t[3] === '@' || cls === 'soccer')) {
    const recs = (s) => [...s.matchAll(/(\d+-\d+(?:-\d+)?) (?:season|home|road|conf)\b/g)].map((m) => m[1]);
    const first = { name: t[1], records: recs(t[2]) }, second = { name: t[4], records: recs(t[5]) };
    teams = t[3] === 'v' ? { away: second, home: first } : { away: first, home: second };
  }
  return { periods, state, teams, ...(cls === 'soccer' ? { soccer: true } : {}) };
}

// ── 1. the quarter claim ─────────────────────────────────────────────────────────────────────────────────────

// "through three quarters", "after two quarters", "through the first two quarters". Only the plural is read: "through
// the third quarter" can mean through its start, through its end or during it, and no stored row decides which.
const QUARTER_PHRASE = /\b(?:through|after)\s+(?:the\s+)?(?:first\s+)?(one|two|three|four|five|six|[1-6])\s+quarters\b/gi;
const SCORE_PAIR = /(?<![\d.:-])(\d{1,3})-(\d{1,3})(?![\d:-])/g;
// A W-L record looks like a score. These follow or precede a record, not a score.
const RECORD_AFTER = /^\s*(?:overall\b|season\b|record\b|at home\b|home\b|on the road\b|road\b|away\b|in conference\b|conf\b)/i;
const RECORD_BEFORE = /(?:record of|improved to|improves to|fell to|falls to|moved to|moves to|dropped to|drops to|now|sits at|sitting at)\s+$/i;
// What ends the clause a phrase and its score share. A score on the far side of one of these is another claim's.
const CLAUSE_BREAK = /[;—–]|(?:,|\s)\s*(?:as|while|but|though|although|despite|whereas|before|which|who|with|and)\b/i;
const NEAR = 48;       // characters between a score and its phrase, within one clause
const NEAR_LEAD = 80;  // when the phrase opens the sentence, the score may follow the clause that names the teams

function sentenceSpans(text) {
  const spans = [];
  let from = 0;
  const re = /(?<=[.!?])\s+(?=["“(]?[A-Z])|\n+/g;
  let m;
  while ((m = re.exec(text)) !== null) { spans.push([from, m.index]); from = m.index + m[0].length; }
  spans.push([from, text.length]);
  return spans;
}

/** Every "through N quarters" claim in the text, with the scores bound to it. Pure, no context needed. */
export function quarterClaims(text) {
  const t = String(text || '');
  const claims = [];
  for (const [s, e] of sentenceSpans(t)) {
    const sentence = t.slice(s, e);
    const pairs = [];
    for (const m of sentence.matchAll(SCORE_PAIR)) {
      const before = sentence.slice(0, m.index);
      const after = sentence.slice(m.index + m[0].length);
      if (RECORD_AFTER.test(after) || RECORD_BEFORE.test(before)) continue;
      pairs.push({ raw: m[0], a: Number(m[1]), b: Number(m[2]), start: m.index, end: m.index + m[0].length });
    }
    for (const ph of sentence.matchAll(QUARTER_PHRASE)) {
      const n = NUMBER_WORDS[ph[1].toLowerCase()] ?? Number(ph[1]);
      const pStart = ph.index, pEnd = ph.index + ph[0].length;
      const opens = sentence.slice(0, pStart).trim() === '';
      const bound = pairs.filter((p) => {
        if (p.end <= pStart) { const gap = sentence.slice(p.end, pStart); return gap.length <= NEAR && !CLAUSE_BREAK.test(gap); }
        if (p.start >= pEnd) {
          const gap = sentence.slice(pEnd, p.start);
          if (opens) return gap.length <= NEAR_LEAD && !/[;—–]/.test(gap);
          return gap.length <= NEAR && !CLAUSE_BREAK.test(gap);
        }
        return false;
      });
      claims.push({ phrase: ph[0], n, sentence, pairs: bound.map((p) => p.raw) });
    }
  }
  return claims;
}

/**
 * Judge each quarter claim against the quarter scores in the context.
 * status per claim: 'ok' (a bound score is the running score after N quarters, in either order), 'mismatch' (a
 * bound score exists and none is), 'no-score' (no score bound to the phrase), 'incomplete' (the context does not
 * hold N finished quarters), 'no-context' (the prompt carries no quarter scores).
 * @returns {{hits: string[], claims: object[], counts: object}} `hits` is [QUARTER_HIT] when any claim is a mismatch
 */
export function judgeQuarterClaims(text, ctx) {
  const claims = quarterClaims(text);
  const per = ctx && ctx.periods;
  // The last listed quarter of a game in progress is the one being played: only the quarters before it are finished.
  const finished = per ? (ctx.state === 'final' || ctx.state === 'halftime' ? per.away.length : per.away.length - 1) : 0;
  const sum = (a, n) => a.slice(0, n).reduce((x, y) => x + y, 0);
  const out = claims.map((c) => {
    if (!per) return { ...c, status: 'no-context' };
    if (c.n > finished) return { ...c, status: 'incomplete', finished };
    const away = sum(per.away, c.n), home = sum(per.home, c.n);
    if (!c.pairs.length) return { ...c, status: 'no-score', away, home };
    const ok = c.pairs.some((raw) => {
      const [x, y] = raw.split('-').map(Number);
      return (x === away && y === home) || (x === home && y === away);
    });
    return { ...c, status: ok ? 'ok' : 'mismatch', away, home };
  });
  const counts = { claims: out.length, ok: 0, mismatch: 0, 'no-score': 0, incomplete: 0, 'no-context': 0 };
  for (const c of out) counts[c.status]++;
  const teams = ctx && ctx.teams ? { away: ctx.teams.away.name, home: ctx.teams.home.name } : null;
  return { hits: counts.mismatch ? [QUARTER_HIT] : [], claims: out, counts, teams };
}

// ── 2. the record claim (WIRED) ─────────────────────────────────────────────────────────────────────────────

// "improved to 12-15", "fell to 14-13", "improved its home record to 13-1", "dropped to 4-6", "to move to 4-12", "improved to a
// 6-0-1 record". After "a", "an" or "the" only a three-part record, or a two-part one followed by "record", is read: "fell to a
// 2-0 defeat" is a score. A series record, a last-N record and a streak are other windows and are not read.
const RECORD_CLAIM = /\b(?:improv(?:e|ed|es|ing)|fell|fall|falls|falling|dropp(?:ed|ing)|drop|drops|moved|move|moves|moving|slipp(?:ed|ing)|slip|slips)\s+(?:its\s+|their\s+)?(?:(?:home|road|overall|season)\s+)?(?:record\s+)?to\s+(?:(?:a|an|the)\s+(?=\d{1,2}-\d{1,2}-\d|\d{1,2}-\d{1,2}\s+(?:(?:home|road|overall|season|league)\s+)?record\b))?(\d{1,2}-\d{1,2}(?:-\d{1,2})?)\b/gi;
// "holds a 3-0-3 record", "carry a 7-7-9 mark". Read for soccer only and only in three parts: a pitcher's or a goalie's record is
// written the same way. A sentence about how a side came in states the earlier record, so it is not read.
const HELD_RECORD = /\b(?:holds?|holding|has|have|owns?|carr(?:y|ies|ying)|boasts?)\s+(?:a|an)\s+(\d{1,2}-\d{1,2}-\d{1,2})\s+(?:(?:home|road|overall|season|league|conference)\s+)?(?:record|mark)\b/gi;
const EARLIER_RECORD = /\b(?:enter(?:ed|ing|s)?|before|came in|coming in|going into|prior to)\b/i;
const OTHER_WINDOW = /\b(?:series|(?:last|past|previous|prior)\s+(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty)|straight|in a row|streak|head-to-head|meetings?)\b/i;

/**
 * The record a recap says a team moved to, against the records the prompt carried. P5 (2026-12-20): at final the
 * context holds the post-game record, so a record moved to must already be one of the context's.
 * status per claim: 'ok', 'not-in-context', 'other-window' (a series, last-N or streak record), 'no-context' (no
 * records, or the game is not final).
 *
 * WIRED 2026-12-21: runQualityChain calls it for a FINAL game when the caller opts in (opts.checkFinalRecord). The owner's rulings
 * ("A9#1 no. A9#2 new table", then "Option 1"): a refused final recap may not leave the live brief served, so a hit takes ONE
 * retry and is never refused; a retry that repeats the hit leaves the first draft served as before; the decision is recorded in
 * its own table (src/final-recap-check.js). See outbox/cc-session-2026-12-20-a9-claim-arithmetic-relay.md.
 */
export function recordClaimHits(text, ctx) {
  const t = String(text || '');
  const known = ctx && ctx.state === 'final' && ctx.teams
    ? new Set([...ctx.teams.away.records, ...ctx.teams.home.records])
    : null;
  const claims = [];
  for (const [s, e] of sentenceSpans(t)) {
    const sentence = t.slice(s, e);
    const found = [...sentence.matchAll(RECORD_CLAIM)];
    if (ctx && ctx.soccer && !EARLIER_RECORD.test(sentence)) found.push(...sentence.matchAll(HELD_RECORD));
    for (const m of found) {
      let status;
      if (OTHER_WINDOW.test(sentence)) status = 'other-window';
      else if (!known || known.size === 0) status = 'no-context';
      else status = known.has(m[1]) ? 'ok' : 'not-in-context';
      claims.push({ phrase: m[0], record: m[1], sentence, status });
    }
  }
  const counts = { claims: claims.length, ok: 0, 'not-in-context': 0, 'other-window': 0, 'no-context': 0 };
  for (const c of claims) counts[c.status]++;
  return { hits: counts['not-in-context'] ? [RECORD_HIT] : [], claims, counts };
}

/**
 * The one retry the final-recap record check makes (ask A9, option 1): the prompt, then each claimed record the game data does
 * not hold, named with the records it does hold. P5 (measured 2026-12-20, and again 2026-12-21 on seven teams against ESPN's own
 * results): at final the records in the game data are the post-game ones, so the paragraph says so. Every fact in it came out of
 * the prompt itself. A check with no such claim leaves the prompt unchanged.
 */
export function recordRetryPrompt(prompt, text, check, ctx) {
  const bad = ((check && check.claims) || []).filter((c) => c.status === 'not-in-context');
  if (!bad.length) return prompt;
  const teams = ctx && ctx.teams ? [ctx.teams.away, ctx.teams.home] : [];
  const held = teams.filter((t) => t.records.length).map((t) => `${t.name} ${t.records.join(', ')}`).join('; ');
  const named = [...new Set(bad.map((c) => `"${c.phrase}"`))].join(' and ');
  return prompt + '\n\n' +
    `RECORD — CRITICAL: your draft says ${named}, which ${bad.length === 1 ? 'is' : 'are'} not ${bad.length === 1 ? 'a record' : 'records'} the game data holds. ` +
    `The records in the game data are the records AFTER this game: this game's result is already counted in them. ` +
    `The game data holds ${held || 'no records'}. State each record exactly as the game data gives it, or leave the record out; ` +
    `do not add this game's result to a record again.` +
    '\n\nRewrite the whole brief with the record corrected.';
}

// ── Ask A1: a live brief that still reads wrong after one retry is not stored ───────────────────────────────
// CC-CMD-2026-08-23-finality-dimension, follow-up 2026-12-17, ask A1 (owner ruling 2026-12-17: option 2, the
// last accepted brief stays served with its "as of" -- ask A5). Layer 2h retries a banned phrase once and then
// accepts the retried text without looking at it again (finding F3), and no layer reads finality at all (F1):
// a live brief that calls the game over is stored and served like any other.
//
// WHAT COUNTS AS A HIT, and nothing else: finalityAgreement(text, false) names `calls-a-live-game-final` or
// `contradicts-itself`, or hasCliche(text) names a banned phrase. The same two detectors the chain already owns;
// no new lexicon, no score threshold ("Cost is a hit rate times one proxy call, not a threshold").
//
// finalityEvidence reports WHICH words made the reading, for the retry prompt only. It reads the same patterns
// finalityAgreement reads and decides nothing: the verdict is finalityAgreement's, and the check asserts the two
// agree on every verbatim stored row it uses.
export function finalityEvidence(text, sport) {
  const t = String(text || '');
  const fin = sport === undefined ? null : finishReading(t, sport);
  const forFinal = fin ? fin.text : t;
  const take = (re, from, into, limit) => {
    const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
    let m;
    while ((m = g.exec(from)) !== null && into.length < limit) {
      const s = m[0].trim();
      if (s && !into.includes(s)) into.push(s);
      if (m[0].length === 0) g.lastIndex++;
    }
  };
  const final = [], hedged = [];
  take(_READS_FINAL, forFinal, final, 4);
  for (const [, re] of _FINAL_FORMS) take(re, forFinal, final, 4);
  // The hedged reading is taken from the text with "held ... scoreless" read as a result, exactly as
  // finalityAgreement reads it; "remains scoreless" is read from the text as it came.
  const asResult = t.replace(_SCORELESS_AS_RESULT, (hit) => hit.replace(/scoreless/i, 'blanked'));
  take(_READS_HEDGED, asResult, hedged, 3);
  take(_REMAINS_SCORELESS, t, hedged, 3);
  return { final, hedged };
}

/**
 * What would stop a LIVE game's brief from being stored. `hits` is empty when the text is acceptable.
 * `clean` is applied first so the text judged is the text that would be stored (the consumer passes
 * stripMarkdown, which removes an echoed prompt header, ask A6).
 * `sport` (the label the chain was given, or null) selects the class's FINISH_TABLE phrases (ask A1 option (b));
 * omitted, the reading is the word-level one. `finish` is present only when a sport was passed.
 * `ctx` (parsePromptContext(prompt), or null) lets ask A9's quarter-claim reading judge a "through N quarters" score
 * against the quarter scores the prompt carried; omitted, there is no such reading and no `claims` key.
 * @returns {{hits:string[], verdict:string, banned:string[], finish?:{class:string|null, status:string, applied:string[]}, claims?:object}}
 */
export function liveBriefHits(text, clean = (s) => s, sport, ctx) {
  const t = clean(String(text || ''));
  const agreement = finalityAgreement(t, false, sport);
  const verdict = agreement.verdict;
  const banned = hasCliche(t);
  const hits = [];
  if (verdict === 'calls-a-live-game-final' || verdict === 'contradicts-itself') hits.push(verdict);
  if (banned.length) hits.push('banned-phrase');
  const claims = ctx ? judgeQuarterClaims(t, ctx) : null;
  if (claims) hits.push(...claims.hits);
  const out = agreement.finish ? { hits, verdict, banned, finish: agreement.finish } : { hits, verdict, banned };
  if (claims) out.claims = claims;
  return out;
}

/** The one retry A1 makes: the prompt, then the verdict(s) named with the words that caused them. */
export function liveRetryPrompt(prompt, text, check, sport) {
  const ev = finalityEvidence(text, sport);
  const quote = (a) => a.map(s => `"${s}"`).join(', ');
  const parts = [];
  if (check.hits.includes('calls-a-live-game-final')) {
    parts.push(
      `LIVE GAME — CRITICAL: this game is still in progress, and your draft reads as if it is over` +
      `${ev.final.length ? ` (${quote(ev.final)})` : ''}. ` +
      `Do not describe this game as won, lost, finished or decided. A score is a current score, not a result. ` +
      `Earlier games may be named only as earlier games.`);
  }
  if (check.hits.includes('contradicts-itself')) {
    parts.push(
      `LIVE GAME — CRITICAL: your draft says the game is in progress${ev.hedged.length ? ` (${quote(ev.hedged)})` : ''} ` +
      `and also reads as finished${ev.final.length ? ` (${quote(ev.final)})` : ''}. ` +
      `This game is still in progress: remove every phrase that treats it as over.`);
  }
  if (check.hits.includes('banned-phrase')) {
    parts.push(
      `BANNED PHRASE — CRITICAL: your draft contains ${check.banned.map(c => `"${c}"`).join(', ')}. ` +
      `These are banned outright in FIELD copy, not discouraged. Rewrite the sentence they appear in ` +
      `so it says what actually happened instead. Do not substitute a synonym for the same hype — ` +
      `the fix is a concrete fact, not a quieter adjective.`);
  }
  if (check.hits.includes(QUARTER_HIT)) {
    const tm = check.claims && check.claims.teams;
    for (const c of ((check.claims && check.claims.claims) || []).filter((x) => x.status === 'mismatch').slice(0, 2)) {
      parts.push(
        `SCORE WINDOW — CRITICAL: your draft says "${c.phrase}" beside the score ${c.pairs.map((p) => `"${p}"`).join(' and ')}, ` +
        `but the quarter scores in the game data add up to ${tm ? `${tm.away} ${c.away}, ${tm.home} ${c.home}` : `${c.away}-${c.home} (away-home)`} ` +
        `after ${c.n} ${c.n === 1 ? 'quarter' : 'quarters'}. A score "through N quarters" is the running total after those ` +
        `quarters, not the score now. Use that running total for that point in the game, or call the score you gave the current score.`);
    }
  }
  return prompt + '\n\n' + parts.join('\n\n') + '\n\nRewrite the whole brief with these corrections applied.';
}

/**
 * The `game` option runQualityChain takes, built from a queued game-brief job.
 *
 * WHY THIS EXISTS (CC-CMD-2026-08-23-finality-dimension, follow-up 2026-12-17,
 * ask A0). scoreProse reads Dim 11's fact from `opts.game.finalizedAt` and from
 * nowhere else: a truthy value means the game is over, an explicit `null` means
 * it is not, and anything else -- the key absent -- makes the dimension abstain
 * at the midpoint. The queue consumer built `game` inline with no `finalizedAt`,
 * so on the path that writes the desk's per-game briefs the dimension abstained
 * on every row while the job in hand carried the answer: `job.isFinal` is ESPN's
 * own `status.type.completed`, already trusted at the enqueue site and already
 * used to classify the archive row (`game_live` / `game_recap`).
 *
 * The mapping is deliberately three-valued, because the scorer is:
 *   job.isFinal === true   -> finalizedAt: true   (game over)
 *   job.isFinal === false  -> finalizedAt: null   (game not over)
 *   anything else          -> the key is OMITTED  (unknown; the dimension abstains)
 * Four of the five enqueue sites send no `isFinal`; an old job already on the
 * queue has none either. Those must keep abstaining, so "not sent" is never
 * collapsed into "false".
 *
 * `true` is not a timestamp and is not dressed as one: the job carries ESPN's
 * flag, not a finalisation time, and the scorer reads only truthiness and null.
 * Inventing an instant to put there would be a fabricated fact.
 *
 * Changes what the chain SCORES, not what it does: no retry, accept or rewrite
 * decision reads the score (see the 6aed3bb entry in SCORING_ERAS), so the text
 * served is identical with or without this key. Recorded as era 7.
 *
 * @param {object} job  a game-brief queue job
 * @returns {object|null} the `game` option, or null when the job names no teams
 */
export function gameFromBriefJob(job) {
  if (!job || !job.home || !job.away) return null;
  const game = { home: job.home, away: job.away, homeScore: job.homeScore, awayScore: job.awayScore };
  if (job.isFinal === true) game.finalizedAt = true;
  else if (job.isFinal === false) game.finalizedAt = null;
  return game;
}

// ── Layer 1: style block (synced from FIELD_PROSE_STYLE) ────────────────────
// ── Ask A6: the echoed prompt header ────────────────────────────────────────
// CC-CMD-2026-08-23-finality-dimension, finding F7, ask A6. Some model output opens with the prompt's own
// header: a `FIELD GAME BRIEF` line (any case) and up to two lines after it (the matchup, a league or venue
// line, a status such as `Final: 1-0 | Paramount+`), then a blank line, then the prose. The string is in no
// tracked source file of the five repositories (F7), so this works on the OUTPUT and does not need its source.
//
// Read from stored `briefs` rows (field-archive, D1, 2026-12-17; the row ids are printed by
// scripts/check-echoed-header-a6.mjs): 404 rows begin with it (cron: game_live 186, game_recap 109, pre_game 105,
// completion-trigger 1; kv_capture narrative_context 3). Every one has a blank line after the header block; the
// block is 1 to 3 lines and at most 140 characters; 70 of the 404 are mixed case ("FIELD Game Brief"); the next
// character after BRIEF is a newline (363), a colon (39) or a space (2). The only rows with the phrase anywhere
// else are 4 refusals ("I cannot write this FIELD Game Brief because ..."), which are not an echoed header and
// are left alone because the match is anchored to the start.
//
// The block must END at a blank line and stay within 200 characters, so a header that runs into the prose
// with no blank line is not stripped: a shape this has not seen is left as it came, not guessed at.
const _ECHOED_HEADER = /^FIELD GAME BRIEF\b[^\n]*(?:\n[^\n]+){0,2}\n[ \t]*\n/i;
const _ECHOED_HEADER_MAX = 200;
export function stripEchoedHeader(text) {
  if (typeof text !== 'string') return text;
  const t = text.replace(/^\s+/, '');
  const m = _ECHOED_HEADER.exec(t);
  if (m === null || m[0].length > _ECHOED_HEADER_MAX) return text;
  return t.slice(m[0].length).replace(/^\s+/, '');
}

export const PROSE_STYLE_RULES = [
  '- STYLE: specificity over metaphor. "48 minutes from their first Finals since 1999" not "looking to punch their ticket."',
  '- STYLE: numbers over adjectives. "Brunson\'s 29.0 PPG this series" not "Brunson has been dominant."',
  '- TIME-PERIOD ANCHORING (mandatory): every numeric statistic must be qualified with its time period in the SAME sentence. Required for points, PPG, ERA, batting avg, RBIs, goals, goals-against, FG%, saves, shots, etc. Acceptable qualifiers: "this postseason", "this series", "this season", "last 5 games", "career", "through 30 starts", "tonight", "in May". Bare numbers like "## points", "##.# PPG", "## goals", "#-for-# with # RBIs", "## points through the season" without a clear timeframe ARE FORBIDDEN. The reader must always know what window the number is measured over. Example: write "Wembanyama\'s 28.2 PPG this postseason" not "Wembanyama\'s ## points." Write "Jung Hoo Lee\'s 5-for-6 night" not "Jung Hoo Lee went #-for-#" — the noun "night" anchors the number to one game.',
  '- ONE WINDOW PER COMPARISON (mandatory): a comparison must measure both sides over the SAME time period. "the home side\'s ## shots this match trail the away side\'s ## goals this season" is not a comparison — it sets one match against one season, and the two numbers cannot be ranked against each other. If you compare two figures in one sentence, both must carry the same window ("## shots this match to the away side\'s ## this match"). If you only have figures from different windows, write them as separate sentences and do not rank them.',
  '- STYLE: active voice. "Wembanyama blocked ## shots" not "## shots were blocked."',
  // Ask A8 (i) of docs/CC-CMD-2026-08-23-finality-dimension.md (owner, 2026-12-21). The owner's case, 2026-12-17: a brief said a team fell "despite their 6-7 home record", a record under .500
  // and worse than that team's own road record -- a concession the prompt could not have supported, because the road record was not in it. Universal (every sport attaches records to
  // concessions), and written with NO numeral and NO quoted sentence: every positive or negative exemplar in this list that carries a real figure is one the model has been measured mining.
  '- RECORDS: state a team\'s record plainly, as a fact. Do not attach a concession ("despite", "even with", "in spite of") to a record unless the Game data line gives both halves of the comparison it makes: a home record set against the same team\'s road record, or a team\'s record against its opponent\'s. A record with more losses than wins is never what a loss happened "despite". When only one half is given, state the record and stop.',
  '- STYLE: concrete over abstract. "Game 4 starts at 8pm on ESPN" not "the stage is set for a pivotal matchup."',
  '- STYLE: one metaphor max per brief — if you use one, make it original.',
  '- STYLE: write like a well-prepared friend who watched every game, not like a press release.',
  '- STYLE: if a sentence would work in any game recap for any sport, it is too generic — rewrite with details specific to THIS game.',
  // SPLIT 2026-08-24. One rule named four sports' bracket tags, so a soccer
  // prompt was told to cite [PP/PK] and shown a hockey penalty-kill figure. The
  // comment below SPORT_SCOPED_RULES flagged this as needing a split before it
  // could be scoped; this is that split. Each half keeps its own tags and its
  // own example, and only reaches the sport it belongs to.
  '- SOCCER RECORDS: a record with three parts in the Game data line is wins, then draws, then losses. State it in that order, as the line gives it.',
  '- CITE HOCKEY ANALYTICS: if [PP/PK] or [GOALIE] context appears in the game data, cite the specific figure verbatim — not a paraphrase. "93.5% penalty kill" not "elite penalty killing".',
  '- CITE BASEBALL ANALYTICS: if [PARK] or [UMPIRE] context appears in the game data, cite the specific figure verbatim rather than calling a park "hitter-friendly" or an umpire "tight".',
  '- CITE SOCCER ANALYTICS: if [POSSESSION] context appears in the game data, cite the specific figure verbatim — not a paraphrase such as "dominated the ball".',
  // AUTHORED 2026-08-24. Every figure named here is read from the block
  // buildGolfLeaderboardContext actually emits -- "[GOLF CONTEXT]", then
  // `pos. name toPar (thru N)` -- not from general golf knowledge. `E` is what
  // src/index.js renders when toPar is null (`p.toPar != null ? String(p.toPar)
  // : 'E'`), so a model treating it as missing drops a real score.
  //
  // The example uses ## rather than a real figure. Every positive exemplar in
  // this file that carries a real number is a literal the model has been
  // measured mining, and there is no reason to add a new one to a rule written
  // today.
  '- CITE GOLF ANALYTICS: if [GOLF CONTEXT] appears in the game data, cite the leaderboard verbatim — the position, the to-par score WITH its sign, and the holes completed. Write "leads at -## through ##" rather than "holds a commanding lead". "E" is even par, a real score and not a missing value. A player shown "thru" a number has NOT finished the round: never present that score as final.',
  '- CITE NBA ANALYTICS: if [SLOW GRIND], [FAST PACE], [ELITE D BOTH], [CHESS MATCH], [CLUTCH], or [GAME TYPE] appears, cite specific DRTG, pace, or clutch figures verbatim. "107.7 DRTG, best in the NBA" not "elite defense".',
  '- CITE CHAMPION: if [CHAMPION] appears in game context, reference the team as "defending champions" or "reigning NBA champions" in the first paragraph — never omit this when present.',
  '- FEATURED STAT: if a [FEATURED STAT] line appears for a game, that exact figure MUST appear in your brief for that game.',
  '- LEAD SENTENCE: never start a brief, paragraph, or sentence with "The [Team]..." — lead with the specific situation. "Wembanyama scored 34" not "The Spurs got a big performance." "Two years without a Finals appearance ends tonight" not "The Celtics are looking to make a statement."',
  '- LEAGUE BOUNDARIES (critical): each league is a self-contained competition. NBA winners advance to the NBA Finals to face another NBA team. NHL winners advance to the Stanley Cup Final to face another NHL team. MLB winners advance to the World Series to face another MLB team. NEVER describe a team in one league as advancing to face the winner of, or playing against, a team or champion in a different league. The Stanley Cup, NBA Finals, World Series, Super Bowl, MLS Cup, and Premier League title are separate trophies in separate competitions. If two playoff series in different leagues happen at the same time, write about them as parallel events — never as connected or sequential events.',
  '- BANNED PHRASES (never use): '+BANNED_PHRASES.join(', ')+'.',
  '- USE SPARINGLY (maximum once per brief): '+SPARINGLY_PHRASES.join(', ')+'. If you use any of these, use it once only — then choose a more specific word.',
  '- NEVER explain what data is missing or why you cannot write something. If context is limited, write a short factual brief from what is available. Do not produce meta-commentary about the data.',
];

// Rules that speak ONE sport's language, keyed by their leading tag. Everything
// not listed here is universal and goes to every brief.
//
// MEASURED 2026-08-22, live EPL desk: a soccer brief read "Everton maintains a
// 107.7 DRTG, best in the NBA, despite playing soccer tonight." "107.7 DRTG,
// best in the NBA" is the CITE NBA ANALYTICS example VERBATIM. The per-game
// prompts at src/index.js already carry a SPORT BOUNDARY line ("Write ONLY
// ${sportLabel} content"), and the style block sat directly beneath it citing a
// basketball rating metric by name. The instruction and the example contradicted
// each other in one prompt; the example won.
//
// CITE CHAMPION is scoped for the same reason -- its text instructs the model to
// write "reigning NBA champions".
//
// NOT scoped (deliberate, Rule 69): LEAGUE BOUNDARIES names every league, but it
// is the rule that FORBIDS mixing them -- removing it from a soccer prompt would
// delete the guardrail, not the contamination.
//
// CITE ANALYTICS was the carry-forward this comment used to name: four sports'
// bracket tags in one string. Split above 2026-08-24 into three rules, each
// scoped here.
const SPORT_SCOPED_RULES = {
  '- CITE NBA ANALYTICS:':      'basketball',
  '- CITE CHAMPION:':           'basketball',
  '- CITE HOCKEY ANALYTICS:':   'hockey',
  '- CITE BASEBALL ANALYTICS:': 'baseball',
  '- CITE SOCCER ANALYTICS:':   'soccer',
  '- SOCCER RECORDS:':          'soccer',
  '- CITE GOLF ANALYTICS:':     'golf',
};

// ── Scoping the EXAMPLE, not the rule ───────────────────────────────────────
//
// Three rules are universal in their LESSON and basketball or baseball in their
// EXAMPLE: "specificity over metaphor", "numbers over adjectives" and
// TIME-PERIOD ANCHORING. Scoping the whole rule would delete a lesson every
// sport needs in order to remove a figure only one sport should see -- the same
// mistake the comment above avoids for LEAGUE BOUNDARIES.
//
// So the example clause is scoped instead. A prompt for the matching sport gets
// the rule intact; every other sport gets the rule with the example clause
// removed. This is pure SUBTRACTION: no sport-specific exemplar is authored,
// which the parent CC-CMD rules out as content invention and a separate
// decision. A rule minus its example still teaches; a rule carrying another
// sport's figure is where "Everton maintains a 107.7 DRTG, best in the NBA"
// came from.
//
// Every `drop` string must appear verbatim in its rule. Asserted at import --
// a silent no-op here would leave the contamination in place while looking
// fixed, which is the defect class this whole session has been closing.
// EACH EXAMPLE CARRIES ITS OWN SPORT, not the rule. TIME-PERIOD ANCHORING holds
// two: Wembanyama (basketball) and Jung Hoo Lee (baseball). Scoping them together
// meant baseball lost its own correct example to remove basketball's — a rule is
// not the right unit here, and the first version of this table got that wrong.
const SPORT_SCOPED_EXAMPLES = [
  { prefix: '- STYLE: specificity over metaphor.',
    examples: [{ cls: 'basketball', text: ' "48 minutes from their first Finals since 1999" not "looking to punch their ticket."' }] },
  { prefix: '- STYLE: numbers over adjectives.',
    examples: [{ cls: 'basketball', text: ' "Brunson\'s 29.0 PPG this series" not "Brunson has been dominant."' }] },
  { prefix: '- TIME-PERIOD ANCHORING',
    examples: [
      { cls: 'basketball', text: ' Example: write "Wembanyama\'s 28.2 PPG this postseason" not "Wembanyama\'s ## points."' },
      { cls: 'baseball',   text: ' Write "Jung Hoo Lee\'s 5-for-6 night" not "Jung Hoo Lee went #-for-#" — the noun "night" anchors the number to one game.' },
    ] },
];
{
  // An example string that matches nothing removes nothing and reads as fixed.
  for (const e of SPORT_SCOPED_EXAMPLES) {
    const rule = PROSE_STYLE_RULES.find((r) => r.startsWith(e.prefix));
    if (!rule) throw new Error(`SPORT_SCOPED_EXAMPLES: no rule starts with ${e.prefix}`);
    for (const x of e.examples)
      if (!rule.includes(x.text)) throw new Error(
        `SPORT_SCOPED_EXAMPLES: ${e.prefix} does not contain its ${x.cls} example verbatim — the example moved`);
  }
}

// A GAME THAT HAS STARTED (owner, 2026-12-27: "This season good for pregame but not for in game briefs"). The rule offers
// "in this game" where it offered "this season", and says which is which. A regular-season NHL writer is not offered "this
// series" either. A game that has not started keeps the rule as it was, byte for byte.
const TIME_RULE_PREFIX = '- TIME-PERIOD ANCHORING';
const SEASON_OFFER = '"this season", ';
const SERIES_OFFER = '"this series", ';
function startedTimeRule(rule, noun, noSeries) {
  const offered = rule.replace(SEASON_OFFER, `"in this ${noun}", `);
  return `${noSeries ? offered.replace(SERIES_OFFER, '') : offered} This ${noun} has started: a number from it takes "in this ${noun}" and never "this season". Keep "this season" for a team's record or a figure the data itself calls a season figure.`;
}
{
  const rule = PROSE_STYLE_RULES.find((r) => r.startsWith(TIME_RULE_PREFIX));
  if (!rule || !rule.includes(SEASON_OFFER) || !rule.includes(SERIES_OFFER))
    throw new Error('startedTimeRule: the TIME-PERIOD rule no longer offers "this season" and "this series" verbatim');
}

/// Every string proseStyleFor can emit for a rule: the full text, and the text
/// with any combination of its scoped example clauses removed. Small by
/// construction -- no rule carries more than two scoped examples, so at most
/// four variants each -- and asserted against real proseStyleFor output by
/// scripts/prose-style-scope-check.mjs, because a variant list that drifts from
/// the emitter silently un-blinds layer 2f.
export function styleRuleVariants() {
  const out = [];
  for (const rule of PROSE_STYLE_RULES) {
    const forms = [rule];
    const e = SPORT_SCOPED_EXAMPLES.find((x) => rule.startsWith(x.prefix));
    const n = e ? e.examples.length : 0;
    for (let mask = 1; mask < (1 << n); mask++) {
      let v = rule;
      for (let i = 0; i < n; i++) if (mask & (1 << i)) v = v.replace(e.examples[i].text, '');
      forms.push(v);
    }
    out.push(...forms);
    if (rule.startsWith(TIME_RULE_PREFIX))
      for (const v of forms) for (const noun of ['game', 'match']) for (const noSeries of [false, true]) out.push(startedTimeRule(v, noun, noSeries));
  }
  // Longest first: a shortened variant is a prefix of the full one, and
  // subtracting the short form first would leave the example clause orphaned.
  return out.sort((a, b) => b.length - a.length);
}

// The style block for one sport.
//
// ABSENT sport -> every rule. That is the mixed-sport slate brief, which covers
// many games at once and legitimately needs all of them.
//
// NAMED but UNRECOGNISED sport -> universal rules only. This used to fall into
// the same branch as the slate, so golf, CFL and tennis -- none of which
// detectSportClass has a branch for -- received EVERY sport-scoped rule and
// EVERY sport-scoped example. Measured 2026-08-24: a golf prompt carried all six
// tracked figures, including "107.7 DRTG, best in the NBA", while EPL carried
// none.
//
// The fix is the default rather than a branch per sport. Adding golf, CFL and
// tennis to detectSportClass would have closed those three and left the next
// unrecognised sport maximally contaminated -- the whack-a-mole this codebase
// has spent the day replacing with guards. A sport the classifier does not know
// is now SAFE by default: it gets the universal lesson and none of anyone else's
// figures.
export function proseStyleFor(sport, { started = false, playoff } = {}) {
  const cls = detectSportClass(sport);
  const windowed = rule => (started && rule.startsWith(TIME_RULE_PREFIX)
    ? startedTimeRule(rule, cls === 'soccer' ? 'match' : 'game', cls === 'hockey' && playoff === false)
    : rule);
  // Genuinely absent: the slate brief.
  if (!sport) return PROSE_STYLE_RULES.map(windowed).join('\n');
  return PROSE_STYLE_RULES.filter(rule => {
    const tag = Object.keys(SPORT_SCOPED_RULES).find(t => rule.startsWith(t));
    return !tag || SPORT_SCOPED_RULES[tag] === cls;
  }).map(rule => {
    // Each example clause, dropped for every sport it does not belong to. A
    // basketball prompt keeps the Wembanyama example and loses the Jung Hoo Lee
    // one; a baseball prompt does the reverse; soccer keeps neither.
    const e = SPORT_SCOPED_EXAMPLES.find(x => rule.startsWith(x.prefix));
    if (!e) return rule;
    return windowed(e.examples.reduce((r, x) => x.cls === cls ? r : r.replace(x.text, ''), rule));
  }).join('\n');
}

// Ungated: every rule. Kept as the export the slate-brief call sites already use.
export const FIELD_PROSE_STYLE = PROSE_STYLE_RULES.join('\n');

// ── Layer 2f: prompt-example leakage ────────────────────────────────────────
// MEASURED 2026-08-22 on the live desk, two EPL briefs, both user-facing:
//
//   "Everton maintains a 107.7 DRTG, best in the NBA, despite playing soccer"
//   "Spurs' 3 shots this match trail Brentford's 37 goals this season"
//
// Neither number was measured. Both are VERBATIM strings from FIELD_PROSE_STYLE
// above: "107.7 DRTG, best in the NBA" is the CITE NBA ANALYTICS example, and
// "37 goals this season" is verbatim from the FIELD_VOICE_REGISTER exemplar
// below ("Pavel Dorofeyev enters with 37 goals this season") -- an NHL sentence
// reused as an EPL fact. (An earlier version of this note blamed the
// TIME-PERIOD ANCHORING rule's forbidden list, which also contains "37 goals";
// the voice exemplar is the actual source, confirmed by the detector failing to
// fire until the register was subtracted too.)
// The model mined its own instructions for numerals and presented them as fact —
// a Rule 1 (DO NOT INVENT) violation reaching the reader, and the anchoring rule
// supplied the very number it exists to forbid.
//
// Instructions alone demonstrably did not hold, so this is enforcement.
//
// THE DISCRIMINATOR MATTERS. "37 goals" is a perfectly real figure for a team
// that has scored 37 goals, and flagging it blindly would fire on legitimate
// prose. A literal is a leak only when it is (a) an example in the style block,
// (b) present in the brief, and (c) ABSENT from the game context the prompt
// carried. Condition (c) is what separates a fabricated number from a real one,
// so the style block is subtracted from the prompt before the context is
// searched.
// Entries are the NUMERIC CORE of each exemplar figure, not the full phrase it
// appears in. That is a correction, made 2026-08-22 on live evidence.
//
// The list originally held whole phrases like '37 goals this season'. A live EPL
// brief then read "contrasting their 37 goals last season" — the same fabricated
// figure, one word different, and completely invisible to an exact-string match.
// The model paraphrases the exemplar; it does not quote it. Matching the phrase
// only catches the one wording that happened to be observed first.
//
// The numeric core is safe to match this loosely ONLY because of
// promptExampleLeaks' second condition: the literal must also be ABSENT from the
// game context. A team that genuinely scored 37 goals has that figure in its
// context block, so the real case never fires. Remove the context check and this
// list becomes far too aggressive — the two are a pair, not independent.
export const PROMPT_EXAMPLE_LITERALS = [
    '107.7 DRTG',
    '29.0 PPG',
    '28.2 PPG',
    '26.0 PPG',
    '25.0 points',
    '32 points',
    '37 goals',
    '32 goals',
    '4.67 ERA',
    '5.81 ERA',
    '5.72 ERA',
    '3.28 ERA',
    '5-for-6',
    '93.5% penalty kill',
    '+17% runs at Camden Yards',
    '48 minutes',
    // The placeholder itself. Every exemplar figure in the voice register's
    // UNIVERSAL segments -- the anti-exemplar and the six numbers-in-prose
    // patterns -- is now written as ##, #.##, ##.# or ##-##-##, all of which
    // contain '##', so this single entry catches a copy of any of them.
    //
    // A placeholder is only safe if copying it is DETECTABLE, or the fix trades
    // a plausible fabrication for an invisible one. It lives in the instructions,
    // and instructions are subtracted before the context search, so 2f reports it
    // with no extra machinery. Not square brackets: [DRAMA TREND], [CHAMPION] and
    // [FEATURED STAT] are live tags the prompt tells the model to read, and a
    // placeholder shaped like one would collide with them.
    '##',
];

export function promptExampleLeaks(prompt, text) {
    if (!prompt || !text) return [];
    // Subtract EVERY block of instructions, not just the style one. This was
    // the gap that let the live defect through: FIELD_VOICE_REGISTER is a
    // separate export prepended to the same prompt, and its exemplar carries
    // "37 goals this season". Subtracting only the style block left that
    // exemplar sitting in what this function treated as game context, so the
    // leak looked like real data and 2f stayed silent. Anything that is
    // instruction rather than data must come out before the search.
    let context = String(prompt);
    // Subtract each style rule INDIVIDUALLY, not the joined block. As of
    // 2026-08-23 a per-game prompt carries proseStyleFor(sport) -- a SUBSET of
    // the rules -- so splitting on the joined FIELD_PROSE_STYLE string matches
    // nothing, leaves the instructions sitting in what this function treats as
    // game context, and every literal then looks like real data. 2f would have
    // gone silent in the same commit that reduced the leaks. Per-rule
    // subtraction is subset-proof: it holds for the full block and for any
    // gated variant of it.
    // EVERY VARIANT, not just the full text. Extended 2026-08-24: gating no
    // longer only DROPS whole rules, it also SHORTENS them -- a universal rule
    // reaches a soccer prompt with its basketball example clause removed. A
    // shortened rule is not a member of PROSE_STYLE_RULES, so subtracting the
    // full text alone missed it, the instruction stayed in what this function
    // treats as game context, and 2f went silent on '##' in the same commit that
    // extended the gating. Precisely the failure the paragraph above describes,
    // reproduced by the next change to the gating -- so the subtraction now
    // enumerates what proseStyleFor can actually emit rather than assuming a
    // gated rule is a substring of the ungated one.
    for (const rule of styleRuleVariants()) {
        if (rule) context = context.split(rule).join(' ');
    }
    // Same subset problem, same fix, for the voice register: a per-game prompt
    // now carries voiceRegisterFor(sport). Subtract segment by segment.
    for (const seg of VOICE_REGISTER_SEGMENTS) {
        const block = seg.lines.join('\n');
        if (block) context = context.split(block).join(' ');
    }
    if (FIELD_VOICE_REGISTER) context = context.split(FIELD_VOICE_REGISTER).join(' ');
    return PROMPT_EXAMPLE_LITERALS.filter(lit =>
        text.includes(lit) && !context.includes(lit));
}

// ── v4 voice register (synced from jubilant-bassoon FIELD_VOICE_EXEMPLARS) ──
// Prepended BEFORE FIELD_PROSE_STYLE in prose prompts so the LLM reads the
// framing (register, exemplars, anti-exemplar, numbers-in-prose grammar)
// before the rules block. Source: jubilant-bassoon index.html L23607-23704
// (copied verbatim; export name differs per relay-side convention).
export const VOICE_REGISTER_SEGMENTS = [
  { sport: null, lines: [
    '',
    '═══ FIELD VOICE FRAMING (READ FIRST — BEFORE THE DATA AND RULES BELOW) ═══',
    '',
    'FIELD\'s voice register:',
    '- WARM (genuine affection for the sport and respect for the reader)',
    '- WISE (knows the game beyond the box score)',
    '- UPLIFTING (the truth in sports is inherently fun — let that energy through)',
    '- CHEEKY (light irreverence, has fun with the material)',
    '- WRY (dry observational humor, notices what others miss)',
    '',
    'The institutional rigor — accuracy, independence, no fabrication — and the joy of telling the story are not in tension. They\'re intertwined. Trustworthy writing is MORE fun to read, not less. Sports are inherently interesting; a 13-inning walk-off doesn\'t need hype because the truth is already incredible. Your job isn\'t to add gravity. It\'s to let the real story through with genuine energy. A fiduciary who loves their work writes better than one who treats it as duty.',
    '',
    'CRITICAL: match this REGISTER (rhythm, posture, angle). Do NOT copy the exemplars\' phrasing, players, teams, or numbers — those are illustrative. Use the actual stats and game context provided in YOUR prompt below.',
  ] },
  { sport: 'basketball', lines: [
    '',
    '— Exemplar A (NBA Finals Game 1 setup, ~145 words):',
    'The Spurs and Knicks haven\'t met for a championship since Tim Duncan was the future. Wembanyama at 23.2 and 9 is the headline; Brunson grinding out 26 a night is the warning. New York\'s defense gives up nothing easy in the half-court, which is awkward — that\'s where San Antonio\'s offense lives. Castle off the bench at 19 is the kind of rookie postseason that gets remembered or forgotten depending on how this series ends. The line opened SAS -2.5 and drifted to -3, which tells you something about which way the early money has been moving. Expect long possessions, foul trouble that matters, and a fourth quarter where the ball ends up in two specific hands. Whether those hands are Wembanyama\'s or Brunson\'s is most of the bet.',
  ] },
  { sport: 'basketball', lines: [
    '',
    '— Exemplar B (WNBA Commissioner\'s Cup matchup, ~110 words):',
    'Commissioner\'s Cup money is real money, which makes rotation choices interesting in a way regular-season rotations usually aren\'t. Phoenix is healthier than they were two weeks ago, which matters more for a team built around continuity than one built around a single matchup advantage. Atlanta\'s bench has been outscoring opposing benches at a rate that\'s either a sustainable structural edge or a small-sample mirage; the next four games settle that question. The over has hit in seven of eight when these teams play in Phoenix. The under has hit in five of six the other direction. Make of that what you will.',
  ] },
  { sport: 'hockey', playoff: true, lines: [
    '',
    '— Exemplar C (NHL playoff matchup, ~100 words):',
    'Vegas at home in May is a different team than Vegas anywhere else. Carolina knows this and will spend the first period trying to slow the rink — dump-and-chase, kill the building. If it works, this is a 2-1 hockey game and the Hurricanes are inside Vegas\'s heads. If it doesn\'t, Vegas runs the next period at 5-on-5 and the building does the rest. Stone is questionable, which is the kind of update that lands either as "cleared, will play" an hour before puck drop or "precautionary, out" five minutes after warmups. The warmups are the tell.',
  ] },
  { sport: 'soccer', lines: [
    '',
    '— Exemplar D (Soccer / World Cup group-stage matchup, ~115 words):',
    'Mexico and the USA in group play is the kind of fixture that decides which side gets to write its own knockout-round story and which one starts doing math on goal differential. Mexico has been tactically tidy through the openers, but the USA\'s press in the middle third is the test — if Lozano can\'t get on the ball under pressure, the transitions break down before they start. A center back making decisions under pressure is a center back making the wrong one, and the wrong one is the goal. Group standings sit where one result reshapes everything: a Mexico draw and the USA is into a second-place bracket nobody wants. Expect the first half to feel deliberate, then the 60th-minute substitutions to be the actual game.',
  ] },
  { sport: 'soccer', lines: [
    '',
    '— INTERNATIONAL SOCCER CONVENTION (World Cup, Euros, Copa América, Nations League):',
    'Include club affiliation on first mention of each goalscorer or key player — the way a good broadcast does.',
    'RIGHT: "Kamada (Crystal Palace) opened from close range" / "the Bournemouth striker Ueda converted twice"',
    'WRONG: "Kamada scored" (no club context) / "Kamada of Crystal Palace scored" (too formal)',
    'One club reference per player, woven into the action — then use name only. This grounds the reader',
    'in the club form that earned each player their place in the squad, which is what a knowledgeable',
    'fan wants to know. Do not list clubs parenthetically at the end; embed them naturally in the prose.',
  ] },
  { sport: null, exemplarHeader: true, lines: [
    '',
    '— POST-MATCH EXEMPLARS (game already played — these show the output shape for completed-game briefs):',
  ] },
  { sport: 'soccer', lines: [
    '',
    '— Exemplar E (Soccer / World Cup group-stage result, ~115 words):',
    'France survive Morocco\'s equalizer and come out of Group C with three more points, but not the top spot — Mbappé (PSG) settled nerves inside 12 minutes only for Ziyech (Marseille) to punish a soft challenge at the half-hour and level it. Griezmann converted from a tight angle on 67 to make it 2-1, which is how it stayed. Qualifying second means a last-16 draw with the Group D runner-up, which France can handle, but the first half showed enough defensive structure from Morocco to suggest this isn\'t a team that just absorbs three goals and goes home quietly. They don\'t.',
  ] },
  { sport: 'basketball', lines: [
    '',
    '— Exemplar F (NBA playoff game result, ~115 words):',
    'Oklahoma City won Game 4 in the kind of fourth quarter that turns a series: 32-16 in the final 12 minutes, SGA (34 points, 8 assists) picking Murray\'s pocket on back-to-back possessions to end whatever fantasy Denver had of dragging this to Game 5. Jokić had 31 and the Nuggets led after three — this was a game that required losing; it wasn\'t handed to OKC. The Thunder\'s bench depth is the structural advantage that doesn\'t show up in the box score until it does, and Game 4 is when it did. The series is over. The bracket question is who gets to find out what OKC looks like when the ceiling matters.',
  ] },
  // ── AUTHORED 2026-08-24 ────────────────────────────────────────────────
  //
  // Exemplars A-G cover basketball, hockey and soccer. Every other sport took
  // voiceRegisterFor's "no segment for this class -> keep everything" fallback
  // and received all eight of theirs. Measured: MLB 830, NFL 32, golf 30,
  // CFL 13 -- 905 of 1322 finalized games, 68.5%, every brief.
  //
  // FIGURES ARE ## HERE, unlike A-G. Those carry real numbers (23.2, 26, 34,
  // -2.5) and those numbers are precisely the literals layer 2f was built to
  // catch the model mining. Adding three more exemplars in that style would add
  // roughly fifteen new mineable figures to fix a contamination problem. The
  // universal segments already use ## for this reason; these follow them.
  //
  // Each teaches its sport's own hazard, not just its vocabulary:
  //   baseball  a number the box score cannot explain
  //   football  the phase of the game no recap mentions
  //   golf      no matchup, and `thru` means the round is unfinished
  { sport: 'baseball', lines: ['',
    '— Exemplar H (MLB regular-season result, ~110 words):',
    "The Orioles won the kind of game that makes no highlight package and decides a division anyway. Baltimore's bullpen worked ## innings without a run, which says less about the bullpen than about a manager who trusted it in the sixth instead of waiting for the eighth. Rutschman's #-for-# night included two at-bats that ended in outs and still moved runners, and those are the ones a box score is worst at explaining. Cleveland's starter had good stuff and no command — a combination that survives four innings and rarely five. The standings move by a single game, which in August is worth more than it looks."] },
  { sport: 'football', lines: ['',
    '— Exemplar I (NFL regular-season result, ~110 words):',
    "The Bills are ##-# and the record is the least interesting thing about them. Buffalo ran ## times in the second half, which for a team built around Allen's arm is either an adjustment or an admission, and the tape says adjustment — Miami's safeties were sitting ## yards off and daring them to. The Dolphins' defense did not collapse; it got asked a question it had already answered wrong in September. Special teams decided the middle third of this game and will appear in no recap tomorrow. Buffalo travels to Kansas City next, which is where a season like this becomes something or does not."] },
  { sport: 'tennis', lines: ['',
    '— Exemplar K (ATP/WTA main-draw match result, ~110 words):',
    "Sabalenka came through in ## sets and the scoreline flatters her. She was broken twice in the opener and won it anyway, which is the sort of thing that happens when a returner reads a second serve early and keeps doing it. The second set turned on a tiebreak that lasted ## points, most of them ending at the net — neither player wanted a baseline rally by then, and neither was going to admit it. Rybakina served at ##% and lost; that number is the argument for watching a match rather than reading its stats. The draw opens up from here, which is a sentence that has ruined many players' fortnights."] },
  { sport: 'golf', lines: ['',
    '— Exemplar J (PGA Tour round in progress, ~115 words):',
    "Clark is -## through ## and the number that matters is the one he made on the ninth, where a drive into the trees turned into a par that played like a birdie. The leaderboard is bunched inside ## shots, which at this course means the wind decides it — Saturday afternoon at ## miles an hour rewrites every read on these greens. Two players sit at E, which here is not a poor round; it is a round that survived. Nobody has finished. A score with 'thru' beside it is a round still being played, not a result, and the afternoon wave has the harder half of the draw."] },
  { sport: 'hockey', playoff: true, lines: [
    '',
    '— Exemplar G (NHL playoff game result, ~110 words):',
    'Aho found the top corner 4:12 into overtime and Carolina came home from Sunrise with a 3-2 series lead that nobody in the building expected after the second intermission. Vegas had two separate third-period leads; Carolina answered both, which says something about a team that had been 0-2 in overtime this postseason. Svechnikov at plus-4 in five games is the quieter number in a series everyone is following for Aho. Game 6 is Saturday in Raleigh and the Hurricanes have been a different team at home in May — the PNC crowd is the variable Vegas can\'t account for in the analytics.',
  ] },
  { sport: null, lines: [
    '',
    '═══ ANTI-EXEMPLAR — WIRE COPY (NOT FIELD VOICE — AVOID THIS) ═══',
    '',
    'The following is the FAILURE mode — what FIELD writing must NOT be:',
    '',
    '"The championship series begins tonight at the home arena as the ##-##-## home side face the ##-##-## visitors. Their leading scorer enters with ## goals this season, while the visiting winger has ## goals this season. Elsewhere, a ##-## starter with a #.## ERA meets a ##-## starter with a #.## ERA. A ##-## veteran carries a #.## ERA against a ##-## rookie with a #.## ERA."',
    '',
    'Why this fails:',
    '- Records and stats stacked without angle',
    '- No observation, no perspective, no voice',
    '- "this season" repeated mechanically (the loosened TIME-PERIOD rule was not used)',
    '- "with X" + "has Y" + "carries X against Y" — pure parallel template',
    '- A press release could have written this. So could an automated wire feed.',
    '',
    'If the brief reads like a list of facts linked by "with" and "against," the voice has failed.',
    '',
    '═══ NUMBERS-IN-PROSE GRAMMAR (READ THIS — IT IS WHERE V1 AND V2 FAILED) ═══',
    '',
    'The anti-exemplar above is what happens when numbers get their own sentence. The fix is grammatical, not stylistic: numbers must be SUBORDINATED to a claim, never the predicate of a main clause.',
    '',
    'Six patterns that work. The wire-copy form on the left FAILS. The FIELD form on the right works because the number lives inside a noun-phrase, prepositional phrase, parenthetical, or appositive — NEVER as the predicate.',
    '',
    'PATTERN 1 — APPOSITIVE (number tucked into a description of who)',
    '  Wire copy: "Aho leads Carolina with ## points this season."',
    '  FIELD:     "Aho, an ##-point center, is the reason Carolina is here."',
    '',
    'PATTERN 2 — POSSESSIVE COMPOUND (number as adjective on a noun-phrase)',
    '  Wire copy: "Matz holds a #.## ERA this season."',
    '  FIELD:     "Matz\'s #.## ERA tells the story — bullpen night."',
    '',
    'PATTERN 3 — PREPOSITIONAL EMBED (number as object of a preposition)',
    '  Wire copy: "Eichel has ## points this season."',
    '  FIELD:     "Eichel at ## is the headline; whether Carolina can deny him space is the question."',
    '',
    'PATTERN 4 — PARENTHETICAL (number isolated as supporting evidence)',
    '  Wire copy: "Nola brings a #.## ERA to his start."',
    '  FIELD:     "Nola\'s been getting hit (#.##), but the underlying numbers say bad luck more than bad pitcher."',
    '',
    'PATTERN 5 — THRESHOLD / COLLECTIVE (multiple numbers compressed)',
    '  Wire copy: "Matz #.## vs Flaherty #.##. Nola #.## vs Vasquez #.##."',
    '  FIELD:     "Three of tonight\'s four starters are carrying ERAs north of #.## — bullpen leverage across the board."',
    '',
    'PATTERN 6 — PUNCTUATION (number as rhetorical beat)',
    '  Wire copy: "Wilson leads the Aces with ##.# PPG this season."',
    '  FIELD:     "Wilson does what Wilson does. ##.# a night. Pick your poison."',
    '',
    '═══ FORBIDDEN — THE WIRE-COPY SIGNATURE ═══',
    '',
    'The construction:',
    '  SUBJECT + [has / holds / carries / posts / leads with / brings / maintains / enters with / sits at / owns / averages] + NUMBER + [this season / in May / through May / this postseason]',
    '',
    'Whenever you find yourself reaching for that construction, STOP. The verb is the tell. "Holds a #.## ERA," "carries a #.## ERA," "enters with ## points," "averages ##.# PPG" — these are the verbs that automated wire feeds use. They make every player into a stat-holder. That is not what FIELD does.',
    '',
    'Restructure into one of the six patterns above. The number is evidence; the claim is the sentence.',
    '',
    '═══ ONE-NUMBER-PER-SENTENCE RATIO ═══',
    '',
    'Each sentence in the brief gets AT MOST ONE number. If a sentence has two, restructure or split. If a sentence has three, you have written a box score with verbs. A brief with 4 numbers in 12 sentences breathes. A brief with 15 numbers in 8 sentences is wire copy regardless of register.',
    '',
    'When you want to list multiple stats in one sentence, use Pattern 5 (Threshold / Collective): name a threshold the numbers share rather than listing them individually.',
    '',
    '═══ END NUMBERS-IN-PROSE GRAMMAR ═══',
    '',
    '═══ PRIORITY ═══',
    '',
    'Voice over completeness. Pick the 5 facts that matter most and write them with warmth and energy. The reader chose FIELD because they want someone who loves sports to tell them what actually happened — not a press release, not a data dump. The truth is the fun part. Let it be fun.',
    '',
    'When in doubt: fewer things, written with genuine affection for the sport, beats more things written like a compliance filing.',
    '',
    '═══ END FRAMING — DATA AND RULES BELOW ═══',
    '',
  ] },
];

// A brief is shown the exemplars for ITS OWN sport, not five from other ones.
//
// MEASURED 2026-08-22: five of the seven exemplars are basketball or hockey, and
// every soccer brief was handed all of them -- Wembanyama, Brunson, Aho, Vegas,
// SGA, Jokic -- immediately beneath a line reading "SPORT BOUNDARY: This is a
// EPL game. Write ONLY EPL content." The register's own preamble already says
// "Do NOT copy the exemplars' phrasing, players, teams, or numbers"; the live
// briefs show that instruction losing to the weight of the examples.
//
// Baseball and football have no exemplar of their own. Filtering strictly would
// hand them an empty register and delete the voice teaching outright, so when a
// sport matches no exemplar it keeps all of them -- the pre-2026-08-23 behavior.
// THE FALLBACK HERE IS NOT THE SAME SHAPE AS proseStyleFor's, AND THE
// DIFFERENCE IS LOAD-BEARING. Measured 2026-08-24, then reverted.
//
// A sport with no segment of its own receives ALL of them: MLB, NFL, golf and
// CFL each get the basketball, hockey and soccer exemplars. MLB is 830 of 1322
// finalized games in the archive, so the biggest sport in the system is the
// most contaminated, and that is real.
//
// The obvious fix -- "a named sport keeps the universal segments and nobody
// else's", which is exactly right for proseStyleFor -- was tried here and is
// WRONG. It left MLB and NFL with ZERO exemplars, caught by this file's own
// assertion. The two functions carry different kinds of content:
//
//   proseStyleFor    scoped items are RULES that apply to one sport only.
//                    CITE NBA ANALYTICS means nothing to MLB; dropping it costs
//                    nothing.
//   voiceRegisterFor scoped items are EXEMPLARS that teach a UNIVERSAL thing --
//                    what the FIELD voice sounds like -- through a
//                    sport-specific instance. Drop them all and the lesson goes
//                    with them; a brief with no exemplar has no model of the
//                    voice at all.
//
// So the contamination stands as a MEASURED, NAMED trade rather than being
// "fixed" into a worse state. Resolving it properly means an exemplar for each
// uncovered sport, which is content authoring and its own decision -- not a
// predicate change. Recorded in the outbox with the per-sport measurement.
/**
 * NHL game ids are season(4) + type(2) + number(4): 01 pre-season, 02 regular season, 03 playoffs (read 2026-12-27 beside the
 * score feed's own `gameType`, all three). true for a playoff game, false for another NHL game, null when the id is not one.
 */
export function nhlPlayoffById(id) {
  const m = /^(?:nhl:)?\d{4}(0[1-9])\d{4}$/.exec(String(id ?? ''));
  return m ? m[1] === '03' : null;
}

// `playoff: false` (owner, 2026-12-27: a series is mentioned only for an NHL playoff game): both hockey exemplars are playoff
// games, so a regular-season NHL writer gets neither, and then no heading for them. That writer has no exemplar at all, the
// state the note above calls worse; a regular-season exemplar is content to write and is not written here. Absent: unchanged.
export function voiceRegisterFor(sport, { playoff } = {}) {
  const cls = detectSportClass(sport);
  const scoped = VOICE_REGISTER_SEGMENTS.filter(s => s.sport !== null);
  const keep = cls && scoped.some(s => s.sport === cls)
    ? seg => seg.sport === null || seg.sport === cls
    : () => true;
  const regularHockey = cls === 'hockey' && playoff === false;
  return VOICE_REGISTER_SEGMENTS.filter(keep)
    .filter(s => !(regularHockey && (s.playoff || s.exemplarHeader)))
    .flatMap(s => s.lines).join('\n');
}

// Ungated: every segment. Byte-identical to the pre-segmentation constant, and
// locked as such by scripts/voice-register-scope-check.mjs.
export const FIELD_VOICE_REGISTER = voiceRegisterFor(null);

// ── 3b voice judge prompt builder (CC-CMD-2026-07-16-journalism-quality-
// gate-redesign) ─────────────────────────────────────────────────────────
// Replaces the old dimension-targeted regex-correction helpers (removed:
// _arcSubComponents, _voiceViolationDetail, _dimensionCorrection,
// SPORT_TERMS_LABEL, _pickWeakestDims, _buildTargetedRetryPrompt), which
// existed solely to build a retry prompt around scoreProse's weakest
// dimensions -- the exact composite-score-chasing mechanism this redesign
// removes (see CONTEXT: scoreProse's Dim4 measurably rewarded the
// wire-copy pattern FIELD_VOICE_REGISTER's own anti-exemplar forbids).
// Reuses FIELD_VOICE_REGISTER verbatim (already a joined string with the
// real exemplars and the labeled anti-exemplar) -- not duplicated here.
export function _buildVoiceJudgePrompt(draftText) {
  return FIELD_VOICE_REGISTER +
    `\n\nJudge the following draft against the real exemplars and the anti-exemplar above.\n\n` +
    `DRAFT:\n"""${draftText}"""\n\n` +
    `Does this draft read like the real FIELD exemplars (connective prose, numbers subordinated ` +
    `into claims, genuine voice) or like the anti-exemplar (wire-copy fact-stacking)?\n\n` +
    `If it passes, respond with exactly: PASS\n\n` +
    `If it fails, respond with exactly this three-line format (no extra text):\n` +
    `FAIL\n` +
    `SENTENCE: <the exact failing sentence from the draft, quoted verbatim>\n` +
    `FIX: <one concrete instruction for how to rewrite it in FIELD voice>`;
}

// ── Layer 2g: cross-window comparison ───────────────────────────────────────
// MEASURED 2026-08-22, live EPL desk: "Spurs' 3 shots this match trail
// Brentford's 37 goals this season." Both figures may be real; the sentence is
// still false, because a per-match count and a per-season count cannot be
// ranked against each other. Dim 8 (TIME-PERIOD ANCHORING) forbids a BARE
// number and is satisfied here -- both numbers carry a window. Neither window
// is wrong on its own. The defect is only visible in the comparison.
//
// The discriminator is that BOTH sides carry a figure. A sentence naming two
// windows without two numbers is ordinary prose ("won three straight this
// season and lead the table tonight") and must not fire, so a window only
// counts when a number sits within 28 characters before it, and a comparison
// term must appear BETWEEN the two numbered windows.
const XW_WINDOWS = /\b(?:this (?:match|game|half|series|season|postseason|playoffs|week|month)|tonight|today|last night|career|(?:in|through) (?:the )?(?:first|second|third|fourth) (?:half|quarter|period)|last \d+ (?:games|matches|starts)|through \d+ (?:games|starts))\b/gi;
const XW_COMPARE = /\b(?:trails?|trailing|outpaces?|outscor\w*|outshoots?|eclipses?|doubles?|compared (?:to|with)|versus|vs\.?|against|more than|fewer than|less than|ahead of|behind|better than|worse than)\b/i;
const XW_NUM = /(?:\d+(?:\.\d+)?%?|\d+-(?:for|of)-\d+|\d+-\d+)/;

export function crossWindowComparisons(text) {
  if (!text) return [];
  const out = [];
  for (const raw of String(text).split(/(?<=[.!?])\s+/)) {
    const sentence = raw.trim();
    if (!sentence) continue;
    const wins = [...sentence.matchAll(XW_WINDOWS)];
    if (wins.length < 2) continue;
    const numbered = wins.filter(w =>
      XW_NUM.test(sentence.slice(Math.max(0, w.index - 28), w.index)));
    if (numbered.length < 2) continue;
    const labels = [...new Set(numbered.map(w => w[0].toLowerCase()))];
    if (labels.length < 2) continue;
    const first = numbered[0], last = numbered[numbered.length - 1];
    const between = sentence.slice(first.index + first[0].length, last.index);
    if (!XW_COMPARE.test(between)) continue;
    out.push({ sentence, windows: labels });
  }
  return out;
}

// ── 2d-score: which hyphenated pairs are claims about THIS game's final score ─
// CC-CMD-2026-06-24-layer-2d-score.md, "DESIGN CHANGE 2026-12-29".
//
// The layer used to treat every `N-N` in a draft as a contradiction unless it
// equalled the final, so a W-L record ("improved to 8-6"), a quarter score, a
// series lead, a penalty shootout, an aggregate, a stat line or a prior game's
// score all fired a retry, and a three-digit final ("113-92") could not be
// seen at all (`\d{1,2}`). Re-run over the 5,602 stored post-game briefs that
// join to a final score, the old rule fires on 46.1% and this one on 0.25%
// (outbox/score-claims-replay-2026-12-29.out: stored text, not production
// firing, which nothing records).
//
// A pair is a final-score claim when (1) it is not one of the NAMED non-final
// shapes below and (2) a result word sits within SCORE_WINDOW words of it in
// the same sentence. Both halves were derived from those briefs, not guessed:
// the result vocabulary from the words that sit beside a brief's own final
// score, each exemption from a class of non-final pair the same data showed
// (the replay prints how many pairs each one keeps out, and how many of the
// game's own scores it costs). The rule reads the SHAPE of a sentence, not its
// meaning; what it still gets wrong is listed in the CC-CMD. A pair it flags is
// a sentence that is CUT when the retry has not removed it (cutScoreContradictions,
// the last step of runQualityChain; owner, 2026-12-29: "We want correct scores;
// however it gets done"), so a pair it misreads costs one true sentence: 14 of
// 16,765 stored sentences in the replay.
export const SCORE_WINDOW = 4;

// word -> the word that must follow it, or null when the word stands alone.
// "closed" alone is "closed as a -156 favorite"; "closed out" is a result.
export const SCORE_RESULT_WORDS = (() => {
  const m = new Map();
  for (const w of (
    'victory victories win wins won winning beat beats beating defeat defeated defeating defeats ' +
    'loss losses lost lose loses losing draw drew drawn drawing upset rout routs routed routing blowout shutout ' +
    'edged edging dominated dismantled dismantling overwhelmed overwhelming outlasted result scoreline thriller ' +
    'statement drubbing demolition demolished slugfest affair runaway clinic display laugher thumping massacre ' +
    'finish triumph comeback past fell topped downed nipped handled blanked escaped survived cruised rolled ' +
    'toppled toppling hammered thrashed eliminated blanking blanks dispatching dispatched dispatches masterclass romp exit ' +
    'outlasting stunned throttled thrashing shocker dominating handed settled'   // the last eight: each read pairs of its own game and flagged none of 6,359 others
  ).split(' ')) m.set(w, null);
  m.set('closed', 'out'); m.set('closing', 'out'); m.set('held', 'off'); m.set('holding', 'off');
  m.set('shut', 'out'); m.set('shuts', 'out'); m.set('shutting', 'out'); m.set('full', 'time');   // "shut out", "Liverpool 0-0 Leeds | Full Time"
  return m;
})();
// A result noun right after the pair ("a 4-1 Brewers victory") makes it a score
// even when the same words could also read as a record.
export const SCORE_RESULT_NOUNS = new Set(
  ('victory win loss defeat draw tie triumph thriller statement drubbing demolition slugfest affair ' +
   'runaway clinic display laugher thumping massacre finish result comeback rout blowout shutout').split(' '));

const SCORE_ABBREV = new Set(['st', 'mt', 'ft', 'jr', 'sr', 'dr', 'no', 'vs', 'v', 'u.s', 'u.k', 'a.m', 'p.m', 'd.c', 'l.a', 'n.y', 'n.j', 'inc', 'co']);
export function scoreSentenceSpans(text) {
  const spans = [];
  let start = 0, m;
  // a stop (closing quotes, brackets and markdown stars may follow it: `loss.)` `105-95.**`) then a capital, a digit, an opening quote or a markdown
  // star; or a line break, which ends a sentence whatever came before it, so a header line ("Rockets @ Bulls · Final · 107-115") is a sentence of
  // its own and a cut of it takes nothing else
  const re = /(?:([.!?])(["”’)\]*_]*)\s+(?=[A-Z0-9“"'‘*])|\n\s*)/g;
  while ((m = re.exec(text))) {
    // the letters and dots just before the boundary, at most 12 of them (the longest abbreviation is 4): a bounded walk, not a regex that rescans the whole prefix
    let k = m.index; while (k > 0 && m.index - k < 12 && /[A-Za-z.]/.test(text[k - 1])) k--;
    const prev = text.slice(k, m.index);
    if (m[1] === '.' && prev && (SCORE_ABBREV.has(prev.toLowerCase()) || /^[A-Z](?:\.[A-Z])*$/.test(prev))) continue;   // an abbreviation, or capital letters each followed by a dot (an initial: "Aaron J. Smith", "C.J. McCollum")
    spans.push({ s: start, e: m[1] ? m.index + 1 + m[2].length : m.index });
    start = m.index + m[0].length;
  }
  spans.push({ s: start, e: text.length });
  return spans;
}
const scoreWords = (s) => [...s.matchAll(/[A-Za-z][A-Za-z'’]*/g)].map(m => ({ w: m[0].toLowerCase(), i: m.index }));

// Each entry says what a pair is INSTEAD of this game's final score, tested in
// this order. c = { before, after, nb, na, noun, l, r }: the text up to SCORE_LOOK
// characters either side of the pair, nb(n)/na(n) = the n words before/after it
// (nearest last/first), noun = a result noun follows ("a 4-1 victory"), l/r = the
// pair's two numbers. `ex` is the name a check reports.
// "lead", "trailing", "up", "down" in the two words before a pair make it a running score; "took down Orlando 105-95" and "shut down Orlando 105-95" do not.
const SCORE_RUN_CUE = /^(?:lead|leads|led|leading|trail|trails|trailing|ahead|behind|up|down|deficit)$/;
const SCORE_PHRASAL = /^(?:took|take|takes|shut|knocked|brought|gunned|ran|put|got|cut|wore|wrapped|tied)$/;
const scoreRunningCue = (c) => { const w = c.nb(3); for (let i = Math.max(0, w.length - 2); i < w.length; i++) if (SCORE_RUN_CUE.test(w[i]) && !(/^(?:up|down)$/.test(w[i]) && SCORE_PHRASAL.test(w[i - 1] || ''))) return true; return false; };
// a pair beside any of these in its sentence is a score of a part of the game, not of the game ("outscored X 31-19 in the fourth quarter")
const SCORE_PART_CUE = /\b(?:quarters?|halves|half|periods?|frames?|innings?|minutes|series|legs?|overtime|Q[1-4]|[12]H)\b/i;
const SCORE_ROUND = /^(?:finals|semifinals?|quarterfinals?|round|nlds|alds|nlcs|alcs)$/;
const SCORE_Q_CUE = /\b(?:Q[1-4]|[12]Q|[12]H|[1-4]H)\b(?!\s+Stadium)/i;   // "Q2 Stadium" is Austin's ground

// a quarter or half marker within 16 characters after the pair (the venue's name is read past that, so "Q2 Stadium" is not one)
const scoreQAfter = (after) => { const m = SCORE_Q_CUE.exec(after.slice(0, 60)); return !!m && m.index <= 16; };

const SCORE_WHOLE_GAME = /^\s+(?:in|after|through|over|across)\s+(?:(?:the\s+)?(?:extra|all|both|four|entire|full)\s|(?:\d+|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)\s+(?:\w+\s+)?(?:innings?|periods?|frames?|quarters?|halves)\b)/i;
const SCORE_NON_FINAL = [
  ['three-part',      c => /^[-–]\d/.test(c.after) || /\d[-–]$/.test(c.before)],                    // 4-1-0 records, 2026-12-27, 1-800-
  ['parenthesised',   c => /\(\s*$/.test(c.before)],                                          // Wheeler (14-5, 3.00 ERA), Seattle (48-49)
  ['season-after',    c => /^\s+(?:season|campaign)(?![\w-])/i.test(c.after)],                       // a 12-20 season loss
  ['record-after',    c => !c.noun && /^\s+(?:record|overall|mark|slate|start|starts|(?:home|road|away)\s+(?:record|mark|slate)|in the (?:league|conference|division|standings)|teams?|squad|side)(?![\w-])/i.test(c.after)],
  ['record-after-weak', c => !c.noun && /^\s+(?:this season|on the road|at home|on the year|on the season|away)\b/i.test(c.after) && !c.nb(3).some(w => SCORE_RESULT_WORDS.has(w))],
  ['team-record',     c => !c.noun && /\b(?:the|their|its|over|against|vs\.?|versus|and|with|by|from|past|beat|beating|defeat|defeating|downed|topping)\s+$/i.test(c.before) && /^\s+(?:[A-Z][A-Za-z]|\d{2}ers\b)/.test(c.after) && !/^\s+(?:In|On|At|To|And|But|As|By|For|With|From|Over|After|Before|While|Against|Tonight|Today|Saturday|Sunday|Monday|Tuesday|Wednesday|Thursday|Friday)\b/.test(c.after)],   // the 7-9 Jets, over 10-25 Tempo, the 1-3 76ers
  ['record-before',   c => !c.noun && (/\b(?:improv(?:ed|ing)|mov(?:ed|ing)|fell|falling|dropp?(?:ed|ing)|slipp?(?:ed|ing)|rose|climb(?:ed|ing)|reach(?:ed|es)|even(?:ed|s)|sits?|sitting|stands?|advanc(?:ed|ing))\s+(?:their\s+record\s+)?to\s+(?:an?\s+)?$/i.test(c.before) || /\brecord\s+(?:of|at|to)\s+(?:an?\s+)?$/i.test(c.before) || /\b(?:season|campaign)\s+(?:at\s+)?$/i.test(c.before) || /\b(?:now|started|starting)\s+$/i.test(c.before) || /\bto\s+(?:finish|end)\s+(?:the\s+(?:year|season)\s+)?(?:at\s+|with\s+(?:an?\s+)?)?$/i.test(c.before))],
  ['record-to',       c => !c.noun && /\bto\s+$/i.test(c.before) && !SCORE_RESULT_WORDS.has(c.nb(2)[0])],                            // moving Seattle to 48-49
  ['penalties/aggregate', c => c.na(4).some(w => /^(?:aggregate|agg)$/.test(w)) || c.nb(3).some(w => /^(?:aggregate|agg)$/.test(w)) || /\bover\s+(?:the\s+)?(?:two|both)\s+legs?\b/i.test(c.after)
    || (!/^\s+(?:draw|tie|stalemate|deadlock)\b/i.test(c.after) && (/^\s+(?:(?:in|on|after|via|by)\s+)?(?:the\s+|a\s+|this\s+|[A-Za-z]+[’']s\s+)?penalt(?:y|ies)\b/i.test(c.after) || /\b(?:penalt(?:y|ies)\s+(?:shoot-?out\s+)?|shoot-?out\s+)(?:score\s+)?(?:of\s+|was\s+|:\s*)?$/i.test(c.before)))],   // 5-3 on penalties, a 4-2 penalty shootout victory; not "3-2 in a shootout", "12 penalties", "a 3-3 draw"
  ['series',          c => c.nb(2).includes('series') || (c.na(3).includes('series') && !scoreResultWordNear(c.nb(3))) || /^\s+Game\s+\d/i.test(c.after) || (/Game\s+\d\s*\w*\s*$/i.test(c.before.slice(-14)) && !c.noun && !scoreResultWordNear(c.nb(3))) || (!c.noun && c.nb(3).some(w => SCORE_ROUND.test(w)))],
  // not a part of the game: the whole of it ("across the four quarters"), a long one ("in 11 innings", "in extra innings", an extra-inning 7-6 victory) or a streak ("its third straight 105-99 win")
  ['period',          c => !SCORE_WHOLE_GAME.test(c.after) && !/\bextra[-\s]innings?\s+$/i.test(c.before) && !/\b(?:straight|consecutive)\s+$/i.test(c.before) && (/^\s+(?:in|during|over|across|through)\s+(?:the\s+)?(?:\w+\s+){0,2}(?:quarters?|halves|half|periods?|innings?|frames?)\b/i.test(c.after) || SCORE_Q_CUE.test(c.before.slice(-10)) || scoreQAfter(c.after) || c.nb(2).some(w => /^(?:first|second|third|fourth|1st|2nd|3rd|4th|quarter|half|period|inning|innings|halftime)$/.test(w)) || c.na(2).some(w => /^(?:quarter|half|period|inning|innings|halftime)$/.test(w)) || (c.nb(3).some(w => /^(?:quarter|half|period)$/.test(w)) && !scoreResultWordNear(c.nb(2))))],
  // a noun ("a 7-6 lead"), not the verb ("and lead the Premier League")
  ['lead/run-after',  c => { const w = c.na(2).find(w => /^(?:lead|leads|deficit|run|runs|burst|spurt|stretch|surge|streak|advantage)$/.test(w)); return !!w && !(/^leads?$/.test(w) && /\bleads?\s+(?:the|their|his|its|a|an|them|us|him|her)\b/i.test(c.after.slice(0, 50))); }],
  ['running',         c => !c.noun && (scoreRunningCue(c) || /^[^.]{0,70}\bwith\s+\d+(?::\d\d)?\s+(?:minutes?\s+)?(?:remaining|left)/i.test(c.after) || /^\s+(?:tie|tied)\b[^.]{0,30}\b(?:final minutes|late|fourth)/i.test(c.after) || /\b(?:breaking|broke|break|snapping|snapped|erasing|erased)\s+(?:an?\s+)?$/i.test(c.before))],
  ['deficit',         c => /\b(?:overcom(?:e|es|ing)|overcame|erasing|erased|erases|(?:rall(?:y|ies|ied|ying)|recover(?:s|ed|ing)?|came\s+back|comes\s+back|coming\s+back|fought\s+back|fighting\s+back)\s+from)\s+(?:an?\s+|the\s+)?$/i.test(c.before)],   // overcoming a 0-1 scoreline, rallied from a 3-0 hole
  ['comparison',      c => c.nb(2).some(w => /^(?:outrebound\w*|outshot|outshoot\w*|outhit\w*|outpac\w+|outgain\w*)$/.test(w)) || (c.nb(2).some(w => /^outscor\w+$/.test(w)) && SCORE_PART_CUE.test(c.before + ' ' + c.after))],   // outrebounded X 56-42; outscored X 31-19 in the fourth quarter ("outscored X 105-95" with no part named is a result)
  ['date',            c => /\b(?:on|since|until|through|dated|from|by)\s+$/i.test(c.before) && c.l <= 12 && c.r <= 31],      // victory on 12-27
  ['statline',        c => (/(?:\b(?:finish(?:ed|ing)?|went|going|goes|recorded|hit|hitting|batting|batted|added|contributed|with|a|an)|[A-Za-z][’']s)\s+$/i.test(c.before) && /^\s+(?:night|performance|effort|outing|day|era|hr|rbi|rbis|ba|from)\b/i.test(c.after)) || (/^\s/.test(c.after) && /^(?:(?:tonight|today)\s*)?[.,]?$/.test(c.after.trim()) && /\b(?:finished|went)\s+$/i.test(c.before) && !c.nb(4).some(w => SCORE_RESULT_WORDS.has(w)))
    || (/\b(?:finish(?:ed|ing)?|went|going)\s+$/i.test(c.before) && /^\s+with\s+(?:an?|\d+|two|three)\s+(?:(?:solo|two-run|three-run|grand\s+slam)\s+)?(?:home\s*runs?|homers?|RBIs?|hits?|doubles?|triples?|singles?|walks?|strikeouts?|steals?)\b/i.test(c.after))],   // finishing 2-3 with a solo home run
];

export const SCORE_NON_FINAL_NAMES = SCORE_NON_FINAL.map(([ex]) => ex);

const SCORE_OBJECT_PRONOUNS = new Set(['them', 'him', 'her', 'it', 'us', 'me', 'you']);   // "shut them out", "held it off"
function scoreResultWordNear(side) {
  for (let k = 0; k < side.length; k++) {
    if (!SCORE_RESULT_WORDS.has(side[k])) continue;
    const need = SCORE_RESULT_WORDS.get(side[k]);
    if (need === null || side[k + 1] === need || (SCORE_OBJECT_PRONOUNS.has(side[k + 1]) && side[k + 2] === need)) return side[k];
  }
  return null;
}

// A score line that opens its own line: "Colchester 2–1 Port Vale | EFL League Two", "Liverpool 0–0 Leeds | Full Time". Up to four capitalised words, the pair,
// up to four more, then a bar, a middle dot or the end of the line. It is a headline, and says no result word.
const SCORE_TEAM_WORD = String.raw`(?:(?:\p{Lu}|\d)[\p{L}\d.'’&/:-]*|&|de|la|le|del|der|van|von|di|da|of|the|and)`;
const SCORE_TEAM_HEAD = new RegExp(String.raw`^(?:(?:\p{Lu}|\d)[\p{L}\d.'’&/:-]*\s+)(?:${SCORE_TEAM_WORD}\s+){0,4}$`, 'u');
const SCORE_TEAM_TAIL = new RegExp(String.raw`^\s+(?:${SCORE_TEAM_WORD}\s*){1,5}(?:[|·]|$)`, 'u');
function scoreboardLine(text, lo, hi, at, len) {
  if (at - lo > 60) return false;
  return SCORE_TEAM_HEAD.test(text.slice(lo, at)) && SCORE_TEAM_TAIL.test(text.slice(at + len, Math.min(hi, at + len + 60)))
    && (hi - (at + len) <= 60 || /[|·]/.test(text.slice(at + len, Math.min(hi, at + len + 60))));
}

// "beat the Los Angeles Lakers 105-99": a result word before a run of up to four capitalised words (a team's name) that ends at the pair is
// beside the pair however long the name is. Only a plain result word counts here, not one that needs a second word ("closed out").
function scoreTeamRunHit(before) {
  const m = /([A-Za-z’']+)\s+(?:the\s+)?(?:[A-Z][A-Za-z.’'&-]*\s+){1,4}$/.exec(before.slice(-90));
  if (!m) return null;
  const w = m[1].toLowerCase();
  return SCORE_RESULT_WORDS.has(w) && SCORE_RESULT_WORDS.get(w) === null ? w : null;
}

// One pair, in its sentence. Returns { ex } when the pair is a named non-final
// shape, otherwise { claim, hit } where hit is the result word that made it one.
export function classifyScorePair(sentence, at, len, nums = {}) {
  return classifyScoreAt(sentence, 0, sentence.length, at, len, nums);
}
// The pair at [at, at+len) of `text`, in the sentence text[lo, hi). Only SCORE_LOOK characters either side are read, so the cost of one pair does not grow
// with the length of its sentence (a pair-dense 200 KB text took 39 s when every pair re-read its whole sentence).
const SCORE_LOOK = 160;
function classifyScoreAt(text, lo, hi, at, len, nums = {}) {
  const before = text.slice(Math.max(lo, at - SCORE_LOOK), at);
  const after = text.slice(at + len, Math.min(hi, at + len + SCORE_LOOK));
  const bw = scoreWords(before).map(x => x.w);
  const aw = scoreWords(after).map(x => x.w);
  const c = {
    before, after,
    nb: n => bw.slice(-n), na: n => aw.slice(0, n),
    l: nums.l, r: nums.r,
    // a result noun right after the pair ("a 4-1 victory") or one word later ("a 4-1 Brewers victory"); "the 7-9 Jets defeat the 8-8 Patriots" is a verb, so a determiner after it cancels
    noun: SCORE_RESULT_NOUNS.has(aw[0]) || (aw.length > 1 && SCORE_RESULT_NOUNS.has(aw[1]) && /^\s+[A-Za-z’']+\s/.test(after)
      && !/^\s+[A-Za-z’']+\s+[A-Za-z’']+\s+(?:the|a|an|their|its|his|her)\b/i.test(after)),
  };
  for (const [ex, test] of SCORE_NON_FINAL) if (test(c)) return { ex };
  const hit = scoreResultWordNear(bw.slice(-SCORE_WINDOW)) || scoreResultWordNear(aw.slice(0, SCORE_WINDOW)) || scoreTeamRunHit(before)
    // "final" only counts beside the pair itself ("Final · 7-3", "a 3-2 final"), not "the final minutes"
    || (bw[bw.length - 1] === 'final' || aw[0] === 'final' ? 'final' : null)
    || (scoreboardLine(text, lo, hi, at, len) ? 'scoreboard' : null);
  return { claim: !!hit, hit };
}

// A side of a pair is a score when it is a bare "0" or does not start with "0".
// "06" and "05" are the halves of a date ("06-24", "12-05"); "0" is a side that
// scored nothing ("2-0", "0-0"). The layer's original filter dropped every token
// starting with "0", so a wrong shutout score was never flagged; the owner's
// order of 2026-12-29 ("We want correct scores however it gets done") ended that.
export const scoreTokenOk = (t) => t === '0' || !t.startsWith('0');

// The game's final score as two digit strings, or null when the game does not carry a usable one. A side counts when it is a whole number of
// at most three digits, given as a number or as a numeric string; null, undefined, NaN, "" and "n/a" do not ("Bucks null-null Magic" went into a
// retry prompt when the gate was only `!== undefined`).
const scoreSide = (v) => {
  if (typeof v === 'number') return Number.isInteger(v) && v >= 0 && v <= 999 ? String(v) : null;
  if (typeof v === 'string' && /^\s*\d{1,3}\s*$/.test(v)) return String(Number(v));
  return null;
};
export function scoreOfGame(game) {
  const hs = scoreSide(game?.homeScore), as_ = scoreSide(game?.awayScore);
  return hs !== null && as_ !== null ? { hs, as: as_ } : null;
}

// The pairs in `text` that claim a final score different from game's, each with the sentence that carries it: { pair: "a-b" (en-dashes
// normalised), at, i, s, e } where i is the sentence's index in scoreSentenceSpans(text) and [s, e) its span. In text order.
export function scoreContradictionSpans(text, game) {
  const own = scoreOfGame(game);
  if (!own) return [];
  const { hs, as: as_ } = own;
  const spans = scoreSentenceSpans(text);
  const out = [];
  let si = 0;   // pairs come in text order and the spans are in text order: one pointer, not a search per pair
  for (const m of text.matchAll(/\b(\d{1,3})[–-](\d{1,3})\b/g)) {
    const l = m[1], r = m[2];
    if (!scoreTokenOk(l) || !scoreTokenOk(r)) continue;
    if ((l === hs && r === as_) || (l === as_ && r === hs)) continue;
    while (si < spans.length - 1 && m.index >= spans[si].e) si++;
    const sp = spans[si];
    const v = classifyScoreAt(text, sp.s, sp.e, m.index, m[0].length, { l: +l, r: +r });
    if (v.claim) out.push({ pair: `${l}-${r}`, at: m.index, i: si, s: sp.s, e: sp.e });
  }
  return out;
}

// The pairs alone, as "a-b" strings, in text order.
export function scoreContradictions(text, game) {
  return scoreContradictionSpans(text, game).map(x => x.pair);
}

// `text` with every sentence that still claims a wrong final score cut out (owner, 2026-12-29: "We want correct scores; however it gets done").
// A cut sentence is missing, never false: replacing its digits with the real score would turn a sentence that names the wrong winner, or a
// pair the rule misread, into a false statement. Returns { text, cut: [{ pair, sentence }], refused }; `refused` is true, and `text` is
// the input unchanged, when what is left would be shorter than SCORE_CUT_FLOOR (the floor a retry must clear to be used at all).
export const SCORE_CUT_FLOOR = 30;
export function cutScoreContradictions(full, game) {
  if (typeof full !== 'string') return { text: full, cut: [], refused: false };
  // an echoed header ("FIELD GAME BRIEF ...", the model copying the prompt) is kept as it is and does not count towards the floor
  const body = stripEchoedHeader(full), head = full.slice(0, full.length - body.length);
  const text = body;
  const hits = scoreContradictionSpans(text, game);
  if (!hits.length) return { text: full, cut: [], refused: false };
  const spans = scoreSentenceSpans(text);
  const drop = new Set(hits.map(h => h.i));
  // Between two kept sentences with cut ones between them, the gap that stays is the one with the most line breaks (a paragraph break survives a cut
  // inside the paragraph), the earliest on a tie.
  const lines = (g) => (g.match(/\n/g) || []).length;
  let out = '', gap = null;
  for (let i = 0; i < spans.length; i++) {
    if (i > 0) { const g = text.slice(spans[i - 1].e, spans[i].s); if (gap === null || lines(g) > lines(gap)) gap = g; }
    if (drop.has(i)) continue;
    out += (out ? gap : '') + text.slice(spans[i].s, spans[i].e);
    gap = null;
  }
  const cut = hits.map(h => ({ pair: h.pair, sentence: text.slice(h.s, h.e) }));
  if (out.trim().length < SCORE_CUT_FLOOR) return { text: full, cut, refused: true };
  return { text: head + out, cut, refused: false };
}

// ── Orchestrator: runs all 7 quality layers with up to 7 retry calls ────────
// Returns { text, score, retries, layers_fired, ms }
//
// callProxy is provided by the caller — must return a string (the generated
// prose) or null on failure. Signature: async (promptText) => string|null
//
// Each layer that detects a violation produces a retry prompt that explicitly
// states the violation. We never invent context — we tell the model exactly
// what was wrong and let it fix it. Max 1 retry per layer.
export async function runQualityChain(prompt, initialText, callProxy, opts = {}) {
  const t0 = Date.now();
  const layers_fired = [];
  let text = initialText;
  let retries = 0;
  const sport = opts.sport || null;
  const game        = opts.game        || null; // { home, away, homeScore, awayScore }
  const matchupNote = opts.matchupNote || null; // editorial context from game.note
  const maxRetries = opts.maxRetries || 7;

  // 2b: sport vocab
  if (sport) {
    const viol = checkSportVocab(text, sport);
    if (viol.length && retries < maxRetries) {
      const sportClass = detectSportClass(sport);
      const vocab = SPORT_VOCAB_VIOLATIONS[sportClass] || {};
      const retryPrompt = prompt + `\n\nCRITICAL CORRECTION — sport vocabulary errors detected:\n` +
        `Sport: ${vocab.sport || sport}. Score in ${vocab.units || 'correct units'}. ` +
        `Extra period = ${vocab.extra_period || 'correct term'}.\n` +
        `These terms from the wrong sport appeared in your draft and must be removed: ${viol.join(', ')}.\n` +
        `Rewrite using ONLY vocabulary appropriate for ${vocab.sport || sport}.`;
      const retried = await callProxy(retryPrompt);
      if (retried && retried.length > 30) { text = retried.trim(); retries++; layers_fired.push('2b'); }
    }
  }

  // 2c: generic lead
  const genericLead = hasGenericLead(text);
  if (genericLead && retries < maxRetries) {
    const retryPrompt = prompt + `\n\nLEAD SENTENCE CORRECTION: Your draft starts with "${genericLead.slice(0,80)}..." — this is the generic AI pattern. Rewrite the first sentence to lead with a specific fact, name, number, or situation. NOT "The [Team] ..." — instead something like "Wembanyama scored 34" or "Two years without a Finals appearance ends tonight."`;
    const retried = await callProxy(retryPrompt);
    if (retried && retried.length > 30) { text = retried.trim(); retries++; layers_fired.push('2c'); }
  }

  // 2h: banned phrases. MEASURED 2026-08-23 — a live brief through
  // /journalism/generate opened "Hull City stunned Manchester United 2-0".
  // "stunned" is the first entry in BANNED_PHRASES, the style block names every
  // banned phrase explicitly, and the brief shipped anyway.
  //
  // hasCliche() has existed here since JQ v3 and this chain never called it.
  // index.js imports it as jqHasCliche on line 70 and that import is its only
  // occurrence in the file — a detector wired to nothing, next to an
  // instruction that does not hold. That is the exact pair 2f was written for:
  // "Instructions alone demonstrably did not hold, so this is enforcement."
  //
  // Placed BEFORE the content layers on purpose. This retry rewrites prose, so
  // anything it introduces — a fabricated figure, a cross-window comparison, a
  // dropped stat — is still policed by 2f, 2g and 2d downstream. Running it
  // last would give voice the final word over accuracy.
  const cliches = hasCliche(text);
  if (cliches.length && retries < maxRetries) {
    const retryPrompt = prompt +
      `\n\nBANNED PHRASE — CRITICAL: your draft contains ${cliches.map(c => `"${c}"`).join(', ')}. ` +
      `These are banned outright in FIELD copy, not discouraged. Rewrite the sentence they appear in ` +
      `so it says what actually happened instead. Do not substitute a synonym for the same hype — ` +
      `the fix is a concrete fact, not a quieter adjective.`;
    const retried = await callProxy(retryPrompt);
    if (retried && retried.length > 30) { text = retried.trim(); retries++; layers_fired.push('2h'); }
  }

  // 2f: prompt-example leakage — a number lifted from the instructions rather
  // than from the data. Placed BEFORE stat verification: 2d pushes the model to
  // add figures, so a fabricated one must be removed first or 2d can entrench it.
  const leaked = promptExampleLeaks(prompt, text);
  if (leaked.length && retries < maxRetries) {
    const retryPrompt = prompt +
      `\n\nFABRICATED NUMBER — CRITICAL: your draft contains ${leaked.map(l => `"${l}"`).join(', ')}. ` +
      `That figure appears ONLY as an illustrative example in the style rules above; it is NOT in this game's data. ` +
      `The numbers in the style examples teach FORM, never content — never copy one into a brief. ` +
      `Rewrite using only figures present in the game context, or write the sentence without a number.`;
    const retried = await callProxy(retryPrompt);
    if (retried && retried.length > 30) { text = retried.trim(); retries++; layers_fired.push('2f'); }
  }

  // 2d: stat verification
  const missing = missingStats(prompt, text);
  if (missing.length && retries < maxRetries) {
    const retryPrompt = prompt +
      '\n\nSTAT VERIFICATION FAILURE: Your previous draft omitted these specific figures that were in the context data: ' +
      missing.join(', ') +
      '. These exact figures MUST appear verbatim in your rewrite. A brief without its own data is just filler.';
    const retried = await callProxy(retryPrompt);
    if (retried && retried.length > 30) { text = retried.trim(); retries++; layers_fired.push('2d'); }
  }

  // 2g: cross-window comparison. AFTER 2d deliberately -- 2d pushes the model
  // to ADD figures, so checking composition before it runs would let 2d
  // reintroduce the pairing. 2g's correction splits a sentence and keeps both
  // figures, so it does not undo 2d's requirement that they appear.
  const crossWindow = crossWindowComparisons(text);
  if (crossWindow.length && retries < maxRetries) {
    const first = crossWindow[0];
    const retryPrompt = prompt +
      `\n\nCROSS-WINDOW COMPARISON — CRITICAL: this sentence compares figures measured over ` +
      `different time periods: "${first.sentence}" (${first.windows.join(' vs ')}). ` +
      `Two numbers covering different spans cannot be ranked against each other, even when both ` +
      `figures are correct. Rewrite so either both figures carry the SAME window, or the two ` +
      `figures appear in separate sentences with no comparison between them.`;
    const retried = await callProxy(retryPrompt);
    if (retried && retried.length > 30) { text = retried.trim(); retries++; layers_fired.push('2g'); }
  }

  // 2d-score: score contradiction — verifies no score in the text contradicts
  // opts.game's known result. Distinct from 2d (which catches omissions):
  // 2d fires when a stat from the prompt is absent; 2d-score fires when a
  // DIFFERENT final score is CLAIMED in the text (scoreContradictions: a pair
  // beside a result word, never a record, quarter, series, shootout, aggregate,
  // lead or stat line; one to three digits). Both orientations (home-away and
  // away-home) are valid. Requires opts.game with both scores whole numbers of at
  // most three digits (scoreOfGame: null, NaN, "" and "n/a" leave the layer off).
  // Active for any relay-scored brief where the game object is known
  // (WC queue consumer, MLB brief, Night Owl, Stakes Brief, J2 Series).
  // This is ONE rewrite and its text is not read again; the last step of the chain
  // (2d-score-cut, below) cuts any sentence that still claims a wrong final.
  const ownScore = scoreOfGame(game);
  if (ownScore && retries < maxRetries) {
    const hs = ownScore.hs, as_ = ownScore.as;
    const contradictions = scoreContradictions(text, game);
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
  // PROOF (Colombia 1-0 Congo DR brief, Jun 24 2026): the text said "2-3 result"
  // against a 1-0 final. 2d passed (the text held "1-0" in its opening line), so a
  // 258/300 score shipped with a fabricated score mid-brief; this layer retries it
  // (scripts/check-score-claims.mjs S1). 2026-12-29 (owner: "Build option 2. Design
  // change approved"): a three-digit final can be seen (S2), and the records,
  // quarter scores and series leads that fired the old rule on 46.1% of stored
  // post-game briefs no longer do (S4, S5; the replay prints the rest).

  // 2e: cross-sport hallucination
  const cross = hasCrossSportHallucination(text);
  if (cross.length && retries < maxRetries) {
    const errorLines = cross.map(v =>
      `- The sentence "${v.sentence.slice(0,140)}${v.sentence.length>140?'...':''}" combines ${v.leagues.map(l=>l.toUpperCase()).join(' and ')} in a way that suggests they meet, advance against each other, or share a championship. They do not.`
    ).join('\n');
    const retryPrompt = prompt +
      `\n\nCRITICAL FACTUAL CORRECTION — cross-league hallucination detected:\n` +
      errorLines + `\n\n` +
      `Each league is independent: NBA winners face other NBA teams in the NBA Finals; NHL winners face other NHL teams in the Stanley Cup Final; MLB winners face other MLB teams in the World Series; etc. They never advance to face winners from other leagues. ` +
      `Rewrite so every sentence treats each league as self-contained. If both leagues appear, describe as PARALLEL events. Do NOT use face/advance/play/meet/winner of when bridging leagues.`;
    const retried = await callProxy(retryPrompt);
    if (retried && retried.length > 30) { text = retried.trim(); retries++; layers_fired.push('2e'); }
  }

  // 3b: qualitative voice judge (CC-CMD-2026-07-16-journalism-quality-gate-
  // redesign). Replaces the old `score < 240` numeric trigger + `newScore
  // >= score` accept-gate -- both routed through scoreProse's composite,
  // which was shown to reward wire-copy fact-stacking over real FIELD
  // voice (pre-fix: the file's own labeled anti-exemplar scored 214/300,
  // its own real Exemplar A scored 136/300 -- see outbox for the
  // reproduced test). The judge asks the same question a human editor
  // would: does this read like the real exemplars or the anti-exemplar?
  // Gated behind retries < maxRetries up front (unlike the free regex
  // checks in layers 2/2b/2c/2d/2e above, the judge call itself costs a
  // proxy call, so it isn't worth spending when no retry slot remains).
  // Circuit breaker: skip the judge if any prior layer already fired a retry.
  // A piece that needed factual/vocab correction has already been reworked —
  // the judge adds a mandatory extra call with marginal quality return on
  // already-corrected text. Only clean first-pass generations are judged.
  // Reverdict removed: the SENTENCE/FIX retry prompt is concrete enough that
  // re-judging the output would cost a third call for minimal gain.
  if (layers_fired.length === 0 && retries < maxRetries) {
    const judgeVerdict = await callProxy(_buildVoiceJudgePrompt(text));
    const judgeFailed = judgeVerdict && /^\s*FAIL/i.test(judgeVerdict.trim());
    if (judgeFailed) {
      const failMatch = judgeVerdict.match(/^FAIL\s*\nSENTENCE:\s*(.+?)\s*\nFIX:\s*(.+)/s);
      let retryPrompt;
      if (failMatch) {
        const parsedSentence = failMatch[1].trim();
        const parsedFix = failMatch[2].trim();
        retryPrompt = [
          prompt,
          '',
          '── VOICE CORRECTION ──',
          'The following sentence in your draft violates FIELD voice register:',
          `"${parsedSentence}"`,
          '',
          `Fix: ${parsedFix}`,
          '',
          'Rewrite the full brief with this correction applied.',
          'All other sentences may remain unchanged.',
        ].join('\n');
      } else {
        // judge returned unstructured FAIL — fall back to generic voice note
        const reason = judgeVerdict.replace(/^\s*FAIL:?\s*/i, '').trim() ||
          'reads like wire copy, not FIELD voice.';
        retryPrompt = prompt +
          `\n\nVOICE JUDGE FAILED: ${reason} Rewrite in FIELD's real voice — connective prose, ` +
          `numbers subordinated into claims (not listed), at most one number per sentence.`;
      }
      const retried = await callProxy(retryPrompt);
      if (retried && retried.length > 30) {
        text = retried.trim(); retries++; layers_fired.push('3b');
      }
    }
  }

  // scoreProse's composite is still computed and returned below (finalScore)
  // for calibration/analytics (/quality/report reads quality_score as an
  // opaque percentile input, confirmed -- TASK 0.2) -- descriptive only.
  // Nothing above this comment uses it to decide retry or acceptance.

  // A1: the last gate, after every rewrite above (CC-CMD-2026-08-23-finality-dimension, ask A1). A LIVE game's
  // brief is judged by the two deterministic detectors the chain already owns; a hit gets ONE retry naming
  // it, and a retry that still fails is reported as refused, for the caller to leave unwritten. Opt-in
  // (`opts.refuseLive`) and only for a game the caller says is not over (`game.finalizedAt === null`, which
  // gameFromBriefJob sets from ESPN's own completed flag): every other caller, and every finished or
  // finality-unknown game, runs exactly as before. The retry does not spend `maxRetries` (the earlier layers
  // may have used all seven) and its text is not re-read by the layers above it, like every other layer's.
  let live_check = null;
  if (opts.refuseLive === true && game && game.finalizedAt === null) {
    const clean = typeof opts.liveClean === 'function' ? opts.liveClean : (s) => s;
    const claimCtx = parsePromptContext(prompt);   // ask A9: the quarter scores the prompt carried (null when it carried none)
    const first = liveBriefHits(text, clean, sport, claimCtx);
    live_check = { first: first.hits, verdict: first.verdict, banned: first.banned, retried: false,
                   final: first.hits, refused: false, accepted_retry: false, candidate: null, draft: text };
    if (first.hits.length) {
      const retried = await callProxy(liveRetryPrompt(prompt, clean(text), first, sport));
      if (retried && retried.length > 30) {
        const candidate = retried.trim();
        const second = liveBriefHits(candidate, clean, sport, claimCtx);
        live_check.retried = true;
        live_check.final = second.hits;
        live_check.candidate = candidate;
        if (second.hits.length === 0) { text = candidate; retries++; layers_fired.push('A1'); live_check.accepted_retry = true; }
        else live_check.refused = true;
      } else {
        live_check.refused = true;   // no usable retry: the draft still fails
      }
    }
  }

  // A9 option 1 (CC-CMD-2026-08-23-finality-dimension; owner 2026-12-21: "A9#1 no. A9#2 new table", then "Option 1"): a FINAL
  // game's recap whose "improved/fell to W-L" claim names a record its prompt's game data does not hold gets ONE retry naming it.
  // A retry that clears the claim (and introduces no banned phrase) replaces the draft; a retry that does not, or that returns nothing
  // usable, leaves the draft served exactly as it was. Nothing is refused: a refused final recap would leave the live brief
  // served as the game's brief (A9#1). The decision is returned for the caller to record (src/final-recap-check.js). Opt-in
  // (`opts.checkFinalRecord`) and only for a game the caller says IS over (`game.finalizedAt === true`, which gameFromBriefJob
  // sets from ESPN's completed flag): the live gate above is A1's and the two never both run. The retry does not spend
  // `maxRetries`, and its text is not re-read by the layers above it, like every other layer's.
  let final_check = null;
  if (opts.checkFinalRecord === true && game && game.finalizedAt === true) {
    const clean = typeof opts.liveClean === 'function' ? opts.liveClean : (s) => s;
    const recCtx = parsePromptContext(prompt, sport);   // the sport says which words mean finished and whether the line reads "v"
    const first = recordClaimHits(clean(text), recCtx);
    final_check = { first: first.hits, final: first.hits, counts: first.counts,
                    claims: first.claims.map(({ phrase, record, status }) => ({ phrase, record, status })),
                    banned: [], retried: false, accepted_retry: false, kept_draft: false, candidate: null, draft: text };
    if (first.hits.length) {
      const retried = await callProxy(recordRetryPrompt(prompt, clean(text), first, recCtx));
      if (retried && retried.length > 30) {
        const candidate = retried.trim();
        const second = recordClaimHits(clean(candidate), recCtx);
        // A banned phrase the retry INTRODUCES is a reason to keep the draft; one the draft already held is not (a stored recap can
        // carry "to overcome" through every earlier layer, and a retry that fixes the record and keeps that phrase is no worse).
        const draftBanned = hasCliche(clean(text));
        const introduced = hasCliche(clean(candidate)).filter((b) => !draftBanned.includes(b));
        final_check.retried = true;
        final_check.candidate = candidate;
        final_check.banned = introduced;
        final_check.final = introduced.length ? [...second.hits, 'banned-phrase'] : second.hits;
        if (final_check.final.length === 0) { text = candidate; retries++; layers_fired.push('A9r'); final_check.accepted_retry = true; }
        else final_check.kept_draft = true;
      } else {
        final_check.kept_draft = true;   // no usable retry: the draft still carries the claim and stays served
      }
    }
  }

  // 2d-score-cut (owner, 2026-12-29: "We want correct scores; however it gets done"): the retry above is one rewrite and its text is not
  // read again, and the layers after it rewrite too, so a wrong final score can still be in `text` here (a stub proxy that answers the
  // retry with the same "105-95" against a 113-92 final shipped it, layers_fired ["2d-score"]). This is the last change made to the text:
  // every sentence that still claims a final score the game does not have is cut. It costs no proxy call, so it needs no retry slot.
  // A sentence that is the whole brief is not cut (SCORE_CUT_FLOOR); `score_cut.refused` says so and the draft stays.
  let score_cut = null;
  if (scoreOfGame(game)) {
    const cut = cutScoreContradictions(text, game);
    if (cut.cut.length) {
      score_cut = { cut: cut.cut, refused: cut.refused };
      if (!cut.refused) { text = cut.text; layers_fired.push('2d-score-cut'); }
      else layers_fired.push('2d-score-cut-refused');   // the brief is the one wrong sentence: it ships, and this says so
    }
  }

  const finalScore = await scoreProse(text, { sport, game, matchupNote });
  return {
    text,
    score: finalScore,
    retries,
    layers_fired,
    ms: Date.now() - t0,
    ...(live_check ? { live_check } : {}),
    ...(final_check ? { final_check } : {}),
    ...(score_cut ? { score_cut } : {}),
  };
}

// ── ERA 6 REOPENED THIS, AND THE NAME-LIST SHAPE DID NOT SURVIVE IT. ───────
//
// Two separate defects, both introduced by renaming SCALE.matchup -> SCALE.margin:
//
// 1. `'matchup'` stopped naming anything. Both lists filtered a key that is no
//    longer in SCALE, so both filters matched NOTHING. REACHABLE_CEILING went
//    245 -> 277 and REACHABLE_CEILING_GAME went 270 -> 294, silently, and the
//    /quality endpoint published `unreachable_points: 0` for the game shape
//    while still listing "matchup" as unreachable. A list of names is only as
//    good as the guarantee that the names resolve, and there was none.
//
// 2. Even repaired, a BINARY list is the wrong shape now. Dim 10 used to score
//    a flat zero without a note and Dim 7 a flat zero without a game, so
//    "unreachable" was a fair description. Era 5 and era 6 replaced both of the
//    game-fact dimensions with ones that ABSTAIN AT THE MIDPOINT when the fact
//    is missing: marginAgreement(text, null) is 15 of 30, and
//    finalityAgreement(text, null) is 10 of 20. Neither is unreachable and
//    neither is fully reachable. Calling them either one is wrong by 15 and 10
//    points respectively.
//
// So the cap is per-dimension, and it is DERIVED by asking the functions rather
// than declared beside them. A second declaration is precisely how SCALE's
// weights drifted from their implementation ceilings for two months.
const _NO_TEXT = 'x';
export const SLATE_CAPS = {
  // Dim 7 needs home/away terms off opts.game; with no game it contributes 0.
  // Declared, because dim7 is inline in scoreProse and cannot be called alone --
  // and therefore guarded by check-slate-caps-are-derived.mjs against a real
  // no-game scoreProse call rather than trusted.
  ctx: 0,
  // Derived. These two ARE callable, so nothing here restates them.
  margin: marginAgreement(_NO_TEXT, null).score,
  finality: finalityAgreement(_NO_TEXT, null).score,
};
// Kept for the /quality response and for anything reading "which dims does a
// slate brief lose outright" -- now derived from the caps rather than hand-kept
// in parallel with them.
export const UNREACHABLE_DIMS = Object.keys(SLATE_CAPS).filter((k) => SLATE_CAPS[k] === 0);
// Dims a slate brief can only partly reach. This is the population the old
// binary list had nowhere to put, and reporting it as either extreme is what
// made the 245 wrong in the first place.
export const CAPPED_DIMS = Object.keys(SLATE_CAPS)
  .filter((k) => SLATE_CAPS[k] > 0 && SLATE_CAPS[k] < SCALE[k]);
// A brief WITH a game reaches every dimension: ctx has its terms, and both
// agreement dims have a fact to agree with. Era 6 emptied this list by making
// Dim 10 read the result instead of a note that 99.5% of non-golf rows lack.
export const UNREACHABLE_DIMS_GAME = [];
// 294 as of 2026-08-24, and it was always 294 -- see the SCALE block for why the
// 300 was a label rather than a total. Correcting it moved no score: every
// threshold (240, 196, 110) reads against prose scored on this same scale before
// and after.
export const NOMINAL_TOTAL = Object.values(SCALE).reduce((a, b) => a + b, 0);        // 294
export const REACHABLE_CEILING = Object.entries(SCALE)                                // 252
  .reduce((a, [k, v]) => a + (k in SLATE_CAPS ? SLATE_CAPS[k] : v), 0);
// Four-fifths OF THE REACHABLE SCALE — the bar stated on the scale it is applied
// to, rather than a constant carried over from a total this runtime cannot reach.
export const FOUR_FIFTHS_REACHABLE = Math.round(REACHABLE_CEILING * 0.8);             // 202

// The same two numbers for a brief that HAS a game object — the majority shape.
// Derived identically, from the same SCALE table, so they cannot drift apart
// from it (ask 3 of CC-CMD-2026-08-15-quality-bar-scale).
export const REACHABLE_CEILING_GAME = Object.entries(SCALE)                          // 294
  .filter(([k]) => !UNREACHABLE_DIMS_GAME.includes(k))
  .reduce((a, [, v]) => a + v, 0);
export const FOUR_FIFTHS_REACHABLE_GAME = Math.round(REACHABLE_CEILING_GAME * 0.8);  // 235
