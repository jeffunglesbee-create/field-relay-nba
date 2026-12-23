#!/usr/bin/env node
// The verdict logic of scripts/verify-staged-items.mjs, as pure functions.
//
// WHY IT MOVED OUT OF THAT FILE
//
// Those four checks are the executors everything else points at. field-laboratory
// registers staged items against them by id; this repo's CC-CMDs cite them as
// done conditions. And not one of them had ever been demonstrated to fail.
//
// Four probes in this project were found vacuous during August, and every one
// shared exactly that property — never shown to fail on a known-bad input:
//
//   an n=2 "CONFIRMED" reaching an outbox;
//   a 5.4-point gap reported on n=16 and reversed at n=95;
//   a brief-contamination predicate that could never observe a cessation;
//   a staged-claim scanner that found zero claims because it matched an
//   invented convention instead of the observed one.
//
// Each was caught by a person noticing, days apart, and patched alone. The
// property is mechanical, so the guard is mechanical: every verdict here
// declares `mustFailOn` — a payload it must NOT call PASS — and
// staged-verdicts-check.mjs runs it.
//
// The verdicts were inline ternaries inside four `add({...})` blocks. They are
// COPIED, not rewritten: same branches, same order, same strings. A verdict that
// changed while being extracted would break the thing it is meant to protect,
// and the extraction would be the last place anyone looked.
//
// verify-staged-items.mjs imports these, so there is one copy of each decision.
// Two copies free to disagree is the divergence CONTRACTS.md exists to prevent.

/// Check 1 — closing_odds.captured_at must be after opening_odds.captured_at.
import { RECAP_DEAD_HOURS_MIN_AGE_MIN } from '../src/yesterday-recap.js'

export const closingAfterOpening = ({ rows, sequenced }) =>
  rows === 0 ? 'PENDING — no game has been priced since the fix'
  : sequenced === rows ? 'PASS'
  : sequenced === 0 ? 'FAIL — every pair is still non-sequenced'
  : `PARTIAL — ${sequenced}/${rows} sequenced`
// Every pair non-sequenced is the pre-fix condition: one snapshot in two columns.
closingAfterOpening.mustFailOn = { rows: 8, sequenced: 0 }

/// Check 2 — soccer opening coverage above the measured pre-fix baseline.
export const soccerOpeningCoverage = ({ measurable, tooFew, improved, regressed, minGames }) =>
  !measurable.length
    ? `PENDING — no sport has reached ${minGames} played fixtures since the aliases landed`
      + (tooFew.length ? `; below floor: ${tooFew.map(r => `${r.sport} n=${r.games}`).join(', ')}` : '')
  : regressed.length ? `FAIL — coverage fell for ${regressed.map(r => r.sport).join(', ')}`
  : improved.length ? `PASS — improved for ${improved.map(r => r.sport).join(', ')}`
  : 'PENDING — fixtures exist but none carry a baseline sport yet'
// Coverage BELOW the pre-fix baseline. The whole point of the alias work.
soccerOpeningCoverage.mustFailOn = {
  measurable: [{ sport: 'EPL', games: 5, pct: 10, baseline_pct: 23.1 }],
  tooFew: [], improved: [],
  regressed: [{ sport: 'EPL', games: 5, pct: 10, baseline_pct: 23.1 }],
  minGames: 4,
}

/// Check 3 — EPL briefs are event-grounded and free of prompt-example literals.
export const eplBriefEventGrounded = ({ briefRows, leaking, postLeakFix, grounded, historicalLeaks, liveNote }) =>
  !briefRows ? 'PENDING — no EPL brief written since the deploy'
  : leaking.length ? `FAIL — ${leaking.length}/${postLeakFix} post-fix recap(s) carry a prompt-example literal: `
      + [...new Set(leaking.flatMap(b => b.leaked_literals))].join(', ') + liveNote
  : !grounded ? 'FAIL — every new EPL brief is still the season template'
  : !postLeakFix ? `PARTIAL — ${grounded}/${briefRows} not the season template; `
      + `leak-freedom UNPROVEN: no EPL RECAP written since the 2f fix deployed`
      + (historicalLeaks ? ` (${historicalLeaks} pre-fix recap(s) did leak)` : '') + liveNote
  : `PASS — ${grounded}/${briefRows} not the season template, and no prompt-example `
      + `literal in any of the ${postLeakFix} recap(s) written since the 2f fix` + liveNote
// A post-fix recap still carrying a leaked literal.
eplBriefEventGrounded.mustFailOn = {
  briefRows: 4, postLeakFix: 4, grounded: 4, historicalLeaks: 0, liveNote: '',
  leaking: [{ leaked_literals: ['107.7'] }],
}

/// Check 4 — a game_recap names someone who actually scored in that game.
export const recapNamesScoringPlay = ({ recapRows, testable, named }) =>
  !recapRows ? 'PENDING — no game_recap in the six sports GENERATED since the recap path began assembling context'
  : !testable ? `PENDING — ${recapRows} generated recap(s), none testable (no ESPN scoring plays or no usable event id)`
  : !named ? `FAIL — 0/${testable} recap(s) name anyone who scored in the game they describe`
  : named < testable ? `PARTIAL — ${named}/${testable} recap(s) name a real scorer; see the rest in evidence`
  : `PASS — ${named}/${named} recap(s) name someone who actually scored`
// Testable recaps exist and none names a scorer: the block is not reaching the
// prompt, which is exactly the condition the check was built to surface.
recapNamesScoringPlay.mustFailOn = { recapRows: 6, testable: 6, named: 0 }

/// Check 5 — the hourly cleanup cron actually deletes expired thread notes.
///
/// Found by scripts/staged-verifier-check.mjs on its FIRST run against docs/:
/// `cc-session-2026-07-20-game-thread-relay.md` carried "**STAGED** — fires at
/// next :30 mark post-deploy" and had carried it for 34 days. The cron has run
/// roughly 816 times since. Nobody looked, because nothing was going to.
///
/// Exactly failure A — the unblock is a future event and nothing re-evaluates
/// whether it happened — which is the same shape that left closing-odds two days
/// past its own PASS. The difference is that this one sat for a month.
///
/// A grace window, because "expired" and "not yet swept" are different things:
/// the cron fires at :30, so a row that expired four minutes ago is not
/// evidence of anything. Only rows expired longer than the cron's own interval
/// can testify.
export const threadNotesCleanup = ({ total, expiredBeyondGrace }) =>
  total === 0 ? 'PENDING — no thread notes in the table, so the sweep has nothing to prove'
  : expiredBeyondGrace === 0 ? 'PASS'
  : `FAIL — ${expiredBeyondGrace} note(s) expired more than an hour ago and are still present; the :30 sweep is not running or is throwing`
// Rows long past expiry and still there: the cron never fired, or it throws.
threadNotesCleanup.mustFailOn = { total: 40, expiredBeyondGrace: 37 }

/// Has the D1 write provenance instrumentation named the second writer?
///
/// FOUR STATES, and the middle two are the point. The CC-CMD's own decision
/// table says a window that contains no dash-scheme INSERT is "NOT OBSERVED —
/// neither a pass nor a failure", so this must never return FAIL for it: the
/// second writer may simply not have written during the window, and calling
/// that a regression would train everyone to ignore the probe.
///
/// The CONTROL is what separates "nothing wrote" from "the instrument is
/// broken", and it is the only condition here that can fail. A run with no
/// control entry has measured nothing at all, and reporting that as "no second
/// writer found" would be the loudest possible false negative.
///
/// `gameDaysInWindow` is required rather than assumed: the two observed writes
/// landed the day after a game, so a window containing no such day proves
/// nothing and must not be counted as evidence of absence.
///
/// `controlAttempted` IS REQUIRED, AND ADDING IT IS THE FIX FOR A PERMANENT RED.
///
/// The control is written by `d1-write-provenance-verify.yml`, which is
/// DISPATCH-ONLY. This verdict runs weekly on a schedule. So `controlEntries`
/// was 0 on every scheduled run unless a human happened to dispatch the control
/// inside the same 48h window, and the run returned FAIL — for three weeks, on
/// runs 32, 33 and 34.
///
/// That is exactly the "can never pass, so everyone ignores it" defect the
/// paragraph above says this verdict checker exists to catch, happening to this
/// verdict. A missing control is only evidence of a silent instrument if a
/// control was actually written; otherwise the run has not tested liveness at
/// all, and "not tested" is not "broken".
///
/// The true positive is unchanged and still the only failure: attempt a control
/// and find no entry, and the instrument is silent. What is removed is a red
/// that no scheduled run could ever avoid.
///
/// Not fixed by scheduling the control instead: it issues 90 synthetic writes
/// into live D1 per run, and standing D1 mutations in this repo are authorised
/// case by case, not wired to a cron by the session that noticed the red.
export const d1WriteProvenance = ({ everEntries, controlEntries, dashEntries, windowHours, gameDaysInWindow, controlAttempted }) => {
  for (const [k, v] of Object.entries({ everEntries, controlEntries, dashEntries, windowHours, gameDaysInWindow }))
    if (typeof v !== 'number') throw new TypeError(`d1WriteProvenance: ${k} is required`)
  if (typeof controlAttempted !== 'boolean')
    throw new TypeError('d1WriteProvenance: controlAttempted is required')
  // NEVER WROTE is not WENT SILENT, and collapsing them would make this
  // permanently red until the instrumentation ships — which is precisely the
  // "can never pass, so everyone ignores it" defect the verdict checker exists
  // to catch. The dataset held 0 d1-write entries when this was written.
  if (everEntries === 0)
    return 'PENDING — the provenance instrumentation has never written an entry; it is not deployed yet'
  if (controlEntries === 0)
    return controlAttempted
      ? 'FAIL — a control was written in this window and no entry appeared; the instrument is silent'
      : `PENDING — no control was written in this ${windowHours}h window, so the instrument's`
        + ' liveness was not tested. Dispatch d1-write-provenance-verify to test it'
  if (dashEntries > 0)
    return `PASS — ${dashEntries} dash-scheme INSERT(s) recorded with provenance; the caller is named`
  if (gameDaysInWindow === 0)
    return `PENDING — ${windowHours}h window contains no day-after-game, and both observed writes landed on one; nothing to observe yet`
  return `PENDING — NOT OBSERVED: ${windowHours}h window over ${gameDaysInWindow} qualifying day(s), control present, no dash-scheme INSERT. Extend the window; do not close`
}
// The control missing is the ONE condition that is a failure: the instrument is
// silent, and a silent instrument reporting "no second writer" is the false
// negative this whole item exists to avoid.
d1WriteProvenance.mustFailOn = { everEntries: 12, controlEntries: 0, dashEntries: 0, windowHours: 48, gameDaysInWindow: 2, controlAttempted: true }

/// Check 7 — is the odds budget guard charging through D1 yet?
///
/// Task 1 of CC-CMD-2026-09-18 shipped `ensureOddsBudgetTables` with no caller:
/// Task 2 is its caller. That is a STAGED claim, and on 2026-09-19 it was filed
/// with the marker but WITHOUT a verifier id — which took deploy.yml red at
/// "a staged claim names a verifier that exists and runs" and left the relay
/// undeployed through two commits. The checker was right; the claim had no owner.
///
/// PENDING IS THE HONEST FIRST STATE. The tables are created lazily on first
/// use, so before Task 2 lands there is no table and no row, and that is not a
/// failure — it is the staged condition still holding. `closingAfterOpening` and
/// `threadNotesCleanup` both take the same shape, for the same reason.
///
/// WHY `charged` AND NOT JUST `tables`: a CREATE TABLE that ran once proves the
/// DDL executed, not that the guard routes through it. The guard could ship,
/// throw on every call, degrade open, and leave a table with zero rows — which
/// looks identical to "Task 2 has not landed". Only a row with used > 0 on a day
/// with traffic distinguishes them, so the day's own KV counter comes in as
/// `kvUsed` and a day where BOTH are zero stays PENDING rather than passing.
export const oddsBudgetCharging = ({ tablesExist, dayRows, charged, kvUsed }) =>
  !tablesExist ? 'PENDING — odds_budget does not exist yet; Task 2 creates it on first use'
  : dayRows === 0 && Number(kvUsed) === 0 ? 'PENDING — no odds spend today, so neither counter can testify'
  : dayRows === 0 ? `FAIL — KV charged ${kvUsed} today and odds_budget has no row for it; the guard is not routing through D1`
  : charged === 0 ? 'FAIL — a row exists for today but used is 0 while KV moved; the batch is running and not charging'
  : 'PASS'
// The defect this exists to catch: the tables are there, the day had real spend,
// and D1 recorded none of it — the guard shipped and is not charging through it.
oddsBudgetCharging.mustFailOn = { tablesExist: true, dayRows: 0, charged: 0, kvUsed: 1014 }

/// Check 8 — has the vendor watch printed its window-aligned verdict on a scheduled run since Task 1?
///
/// docs/CC-CMD-2026-10-13-vendor-residual-window.md, done condition 3. Task 1 (46a929f) made the verdict the vendor's spend minus the ledger's over the SAME two readings, printed the
/// UTC-day figure as a labelled diagnostic, and made a window it cannot measure fail the run. The sandbox cannot reach the relay and dispatching the workflow would split the window,
/// so the proof is the first scheduled run that reaches a verdict, which this reads from the log that run commits. It was filed as a STAGED claim with no executor, which took
/// deploy.yml red at "a staged claim names a verifier that exists and runs": the checker was right again.
///
/// A REFUSAL IS NOT A FAILURE AND NOT A PASS. month-boundary, no-data, counter-reset, window-drift and the new ledger-unreadable, ci-unreadable and ledger-went-backwards are the
/// watch's honest answers; none of them is the done condition, so each is PENDING with its reason. FAIL is a log that reached a verdict without the lines Task 1 added, or a
/// series row without a numeric D1 ledger: the change did not do what it claims.
/** The committed logs check 8 reads, from the names in outbox/: the watch's own filename shape, dated 2026-11-02 or later, oldest first. Pure, so the checker drives it with real and broken names. */
export const vendorWatchLogFiles = (names) => names
  .filter((f) => /^odds-daily-vs-vendor-\d{4}-\d{2}-\d{2}T\d{4}\.log$/.test(f) && f.slice('odds-daily-vs-vendor-'.length, 'odds-daily-vs-vendor-'.length + 10) >= '2026-11-02')
  .sort()
/** The states the watch ends a run in. REFUSALS are honest answers that make no comparison; JUDGED are the three verdicts of a window it measured. A log in neither (no verdict line at all
 *  because the run died on an HTTP error or an unusable reading, or a state this list does not know) is NOT judged and is NOT a regression: it is PENDING, with the reason named. */
export const VENDOR_WATCH_REFUSALS = ['month-boundary', 'no-data', 'counter-reset', 'window-drift', 'ledger-unreadable', 'ci-unreadable', 'ledger-went-backwards']
export const VENDOR_WATCH_JUDGED = ['tracks-the-bill', 'counter-under-counts', 'we-overcharge-ourselves']
/** The payload of check 8 from the committed files. `logs` is [{ f: filename, t: text }] from vendorWatchLogFiles, `series` the parsed series file. Pure, so the checker can drive it with the
 *  real 2026-11-01 refusal log and with logs it breaks on purpose. The FIRST judged log decides (a log is judged if it carries the window line or one of the three judged verdicts); with none,
 *  the newest log speaks. The series row checked is the one THAT RUN stored, found by the `utc=` stamp in the log's header, which the watch also writes as the row's `at`: not the last row,
 *  which a later run replaces. */
export const vendorWatchPayload = (logs, series) => {
  const none = { logsSince: 0, judgedLogs: 0, refusal: '', verdictLines: 0, hasWindowLine: false, hasDiagnosticLines: false, hasKnownCi: false, seriesRow: 'n/a', seriesNumeric: false, seriesSourceD1: false }
  if (!logs.length) return none
  const read = (t) => {
    const v = t.split('\n').filter((l) => /^\s*verdict:/.test(l))
    return { lines: v.length, state: v.length ? v[0].replace(/^\s*verdict:\s*/, '').trim().split(/\s+/)[0] : '' }
  }
  const judgedOf = ({ t }) => t.includes('residual (window-aligned)') || VENDOR_WATCH_JUDGED.includes(read(t).state)
  const judgedLogs = logs.filter(judgedOf)
  const decided = judgedLogs[0] || logs[logs.length - 1]
  const t = decided.t
  const { lines, state } = read(t)
  const isJudged = judgedLogs.length > 0
  const utc = (t.match(/^=== .*\butc=(\S+)/m) || [])[1] || ''
  const rows = Array.isArray(series) ? series.filter((r) => r && typeof r === 'object') : []
  const row = isJudged && utc ? rows.find((r) => r.at === utc) : null
  const seriesRow = !isJudged ? 'n/a' : row ? 'found' : (utc && rows.length && utc < String(rows[0].at)) ? 'aged-out' : 'missing'
  return {
    logsSince: logs.length, judgedLogs: judgedLogs.length, log: decided.f, state, verdictLines: lines,
    refusal: isJudged ? '' : (VENDOR_WATCH_REFUSALS.includes(state) ? state : state ? `unrecognised:${state}` : 'no-verdict'),
    hasWindowLine: t.includes('residual (window-aligned)'), hasDiagnosticLines: t.includes('NOT the verdict') && t.includes('residual against that'), hasKnownCi: t.includes('known CI spend'),
    seriesRow, seriesNumeric: !!row && typeof row.ledger_month_used === 'number', seriesSourceD1: !!row && row.ledger_source === 'd1',
  }
}
export const vendorWatchWindowAligned = ({ logsSince, refusal, verdictLines, hasWindowLine, hasDiagnosticLines, hasKnownCi, seriesRow, seriesNumeric, seriesSourceD1 }) =>
  logsSince === 0 ? 'PENDING — no odds-daily-vs-vendor log dated 2026-11-02 or later: the first scheduled run after Task 1 has not committed one'
  : refusal ? `PENDING — no log has judged the window yet; the newest says ${refusal === 'no-verdict' ? 'nothing (it has no verdict line: the run failed before judging, on a relay error or an unusable reading)' : refusal}; that is the watch's honest answer or a transient failure, neither the done condition nor a regression`
  : verdictLines !== 1 ? `FAIL — the judged log carries ${verdictLines} verdict lines, expected exactly 1`
  : !hasWindowLine ? 'FAIL — the judged log reached a verdict without a "residual (window-aligned)" line: the watch is not judging the window'
  : !hasDiagnosticLines ? 'FAIL — the judged log has no labelled UTC-day diagnostic ("NOT the verdict" and "residual against that")'
  : !hasKnownCi ? 'FAIL — the judged log has no "known CI spend" line, the operand the residual subtracts'
  : seriesRow === 'aged-out' ? 'PENDING — the judged run\'s series row has aged out of the 90 rows the watch keeps, so its stored baseline can no longer be read'
  : seriesRow !== 'found' ? 'FAIL — the judged run stored no series row (none has the log\'s utc stamp as its at): the next window has no baseline'
  : !seriesNumeric ? 'FAIL — the judged run\'s series row has no numeric ledger_month_used, so the next window has no baseline'
  : !seriesSourceD1 ? "FAIL — the judged run's series row has a ledger_source that is not 'd1': a KV fallback was stored as a baseline"
  : 'PASS'
// The defect this exists to catch: a run reached a verdict and the window-aligned line is not in it.
vendorWatchWindowAligned.mustFailOn = { logsSince: 1, refusal: '', verdictLines: 1, hasWindowLine: false, hasDiagnosticLines: true, hasKnownCi: true, seriesRow: 'found', seriesNumeric: true, seriesSourceD1: true }

/// Check 9 — has the repeat of Task 2b, after the registration fix, shown that an abandoned CFL call keeps its refund and its tally?
///
/// docs/CC-CMD-2026-10-13-vendor-residual-window.md, done condition 4. Task 3 registered the whole /cfl/odds-probs call with ctx.waitUntil; whether the edge keeps it running after a
/// client disconnect is shown only by running scripts/cfl-abort-experiment.mjs again, with the owner's fresh approval of up to 12 Odds API credits, after the deploy. The run commits
/// its artifact. A REPEAT is an artifact the calibrated schedule made, which records `latency_samples_ms`; the first run (2026-11-01, `abort-loses-refund-and-tally`) predates the
/// fix and the schedule and is not one. With no repeat the item is PENDING (waiting on the owner's approval). The NEWEST repeat decides, because it reflects the current code.
/// INCONCLUSIVE is PENDING, with its reason. A lossy verdict is FAIL: the claim "the fix holds" is refuted. (Dispatch only after the deploy run is green: a repeat against the
/// unfixed Worker would be lossy and would read as a regression.)
export const cflAbortArtifactFiles = (names) => names.filter((f) => /^cfl-abort-experiment-\d{8}T\d{6}Z\.json$/.test(f)).sort()
/** `arts` is [{ f: filename, a: parsed artifact }] from cflAbortArtifactFiles, oldest first. Pure. */
export const cflAbortRepeatPayload = (arts) => {
  const repeats = arts.filter(({ a }) => a && typeof a === 'object' && Array.isArray(a.latency_samples_ms))
  if (!repeats.length) return { artifacts: arts.length, repeats: 0, file: '', verdict: '', effective: null, calls: null, byDelta: null, hitDelta: null }
  const { f, a } = repeats[repeats.length - 1]
  const ph = (a.deltas && a.deltas.aborted_phase) || {}
  return {
    artifacts: arts.length, repeats: repeats.length, file: f, verdict: typeof a.verdict === 'string' ? a.verdict : '',
    effective: typeof a.aborted_effective === 'number' ? a.aborted_effective : null, calls: typeof a.aborted_calls === 'number' ? a.aborted_calls : null,
    byDelta: typeof ph.by_site === 'number' ? ph.by_site : null, hitDelta: typeof ph.hit === 'number' ? ph.hit : null,
  }
}
export const cflAbortRepeatLosesNothing = ({ repeats, verdict, effective, calls, byDelta, hitDelta }) =>
  repeats === 0 ? "PENDING — no repeat of the CFL abort experiment since the fix (an artifact that records latency_samples_ms): it needs the owner's fresh approval of up to 12 Odds API credits"
  : !verdict ? 'FAIL — the newest repeat has no verdict string'
  : verdict.startsWith('inconclusive') ? `PENDING — the newest repeat was ${verdict}, which says nothing about the fix; it needs another run`
  : verdict !== 'abort-loses-nothing' ? `FAIL — the newest repeat returned ${verdict}: a client that abandons /cfl/odds-probs still loses its refund or its tally with the fix deployed`
  : !(typeof effective === 'number' && effective >= 3) ? `FAIL — the newest repeat says abort-loses-nothing with ${effective} cut calls; the verdict needs at least 3`
  : (byDelta !== 0 || hitDelta === null || hitDelta !== calls) ? `FAIL — the newest repeat says abort-loses-nothing but its aborted phase moved by_site ${byDelta} and tallied ${hitDelta} of ${calls}: the artifact contradicts its verdict`
  : 'PASS'
// The defect this exists to catch: the repeat came back lossy, so the registration did not keep the call alive on this route.
cflAbortRepeatLosesNothing.mustFailOn = { repeats: 1, verdict: 'abort-loses-refund-and-tally', effective: 5, calls: 5, byDelta: 6, hitDelta: 0 }

/// Did the fixed `Commit results` step of deploy.yml's `verify` job work on a real deploy?
/// docs/CC-CMD-2026-09-14-git-state-swallow-sweep.md, the STAGED item "the fixed `Commit results`
/// step on a real deploy" (fixed 2026-11-19, `1bb8b9b`). `found` is false until a Deploy run created
/// after the fix has a `verify` job that actually RAN: a run stopped at a deploy gate skips `verify`
/// and tests nothing, so it is PENDING, never FAIL.
export const deployCommitResults = ({ found, deployConclusion, stepConclusion, pushed, errorLines }) =>
  !found ? 'PENDING — no Deploy run since the fix has reached its verify job'
  : (deployConclusion === 'success' && stepConclusion === 'success' && pushed && errorLines === 0) ? 'PASS'
  : `FAIL — deploy ${deployConclusion}, Commit results ${stepConclusion}, ${pushed ? 'pushed' : 'no "Pushed verification note" line'}, ${errorLines} error line(s) in the step`
// The defect it exists to catch: the step ran and failed, or claimed nothing and errored.
deployCommitResults.mustFailOn = { found: true, deployConclusion: 'failure', stepConclusion: 'failure', pushed: false, errorLines: 1 }

/// Check 11 — AFL round discovery finds the round on a real in-season slate.
///
/// docs/CC-CMD-2026-11-24-afl-round-discovery-sends-a-date-range.md. The fix was proven from a runner against real ESPN on PAST
/// dates under a pinned clock (afl-round-live-check.yml, run 45489913728); AFL has no fixtures until 2027, so the one thing
/// that proof cannot say is that discovery works on the slate in front of it. This says it, on the first day it can.
///
/// THE REFERENCE IS NOT THE CODE UNDER TEST. `expectedRound` comes from the relay's /v2/games adapter, which reads each ESPN
/// event's own week.number by a different code path than _discoverAFLRound does; deriving it with the resolver's own reads would
/// verify the copy. PENDING is the honest state off-season: a window with no game carrying a round has nothing to prove, and
/// calling it FAIL would be a red nobody could clear (the defect this file's header exists to prevent). Only a game that the
/// relay reports with a round, for which the resolver finds no round or a different one, is a regression. Round 0 (the Opening
/// Round) is a round, so null is tested strictly.
export const aflRoundInSeason = ({ gamesInWindow, expectedRound, discoveredRound }) =>
  gamesInWindow === 0 ? 'PENDING — no AFL game with a round in the ten-day window the resolver reads (off-season until 2027); nothing to read'
  : discoveredRound === null ? `FAIL — the relay reports a round-${expectedRound} game in the window and the resolver found no round for its home club`
  : discoveredRound !== expectedRound ? `FAIL — the resolver found round ${discoveredRound}; the relay's own adapter reports round ${expectedRound} for the same game`
  : `PASS — ${gamesInWindow} game(s) in the window; the resolver found round ${discoveredRound}, the one the relay's adapter reports`
// Games exist in the window and the resolver finds nothing: the defect the CC-CMD was written for.
aflRoundInSeason.mustFailOn = { gamesInWindow: 6, expectedRound: 18, discoveredRound: null }

/// Checks 12 and 13 — the relay serves an AFL game its OWN Squiggle tip: a FINAL (12) and a REGULAR-SEASON game (13).
///
/// docs/CC-CMD-2026-11-24-afl-finals-round-and-journalism-club-match.md, Part C (finals) and docs/CC-CMD-2026-11-24-afl-squiggle-reads-and-the-round-label.md, Item 5
/// (the regular season in 2027). Both were proven on the finished 2026 season (the 2026-09-05 Adelaide v Western Bulldogs final: the relay used to serve March's 47.29
/// for it; its own tip is 68.60); neither has happened since, and a Squiggle numbering that moves in 2027 (its docs: the season starts at round 1 from 2027) would
/// put every regular tip one round off. These say it, on the first day a game of that kind is in the window.
///
/// THE REFERENCE IS NOT THE CODE UNDER TEST. The relay joins a final to Squiggle by its two clubs and its Melbourne kickoff DAY (src/afl-squiggle.js) and a regular game
/// through ESPN's week read as Squiggle's round. The reference here joins by Squiggle's own games list, the EXACT kickoff instant (ESPN's event.date against Squiggle's
/// unixtime) and the clubs, then reads that game's tip with `?q=tips;game=ID`: another path to the same row. The join KEY and the READ are independent; the club identity
/// (sameAFLClub, the team ids behind squiggleConfidenceFor) is shared with the relay, so a defect in the identity itself would not show here (scripts/check-afl-*.mjs
/// assert it against all 18 clubs). PENDING is the honest state when there is nothing to
/// compare: no game of that kind in the window, no Squiggle tip for ESPN's game yet, or a relay with no journalism context (gated on KALI_AFL_TOKEN). Only a served tip that
/// is missing or differs from the reference is a regression.
const aflGameTip = (noun, when) => (counts) => {
  const { reference, expectedHome, served } = counts;
  const n = counts[noun === 'final' ? 'finalsInWindow' : 'gamesInWindow'];
  // Number(undefined), Number('abc') and Number({}) are NaN, and `NaN > 0.005` is false: a comparison alone would PASS a relay that serves no number at all. Number(null) and
  // Number('') are 0, which would be a tip of nothing: only a number, or a non-empty string of one, is a tip.
  const asNumber = x => (typeof x === 'number' || (typeof x === 'string' && x.trim() !== '')) ? Number(x) : NaN
  const servedN = asNumber(served)
  return n === 0 ? `PENDING — no AFL ${noun} in the ten-day window the relay reads (${when}); nothing to read`
  : reference !== 'found' || !Number.isFinite(expectedHome) ? `PENDING — Squiggle has no usable tip for ESPN's ${noun} yet (or the reference could not join it); nothing to compare`
  : served === 'absent' ? `PENDING — the relay serves no journalism context for the ${noun} (it is gated on KALI_AFL_TOKEN)`
  : served === null ? `FAIL — Squiggle has a tip for the ${noun} (the home club at ${expectedHome}) and the relay served none`
  : !Number.isFinite(servedN) ? `FAIL — the relay served ${JSON.stringify(served) ?? 'no homeConfidence'} for the ${noun}'s home club, which is not a number; Squiggle's own tip for that game is ${expectedHome}`
  : Math.abs(servedN - expectedHome) > 0.005 ? `FAIL — the relay served ${served} for the ${noun}'s home club; Squiggle's own tip for that game is ${expectedHome}`
  : `PASS — ${n} ${noun}(s) in the window; the relay served ${served} for the first, the tip Squiggle gives that game`
}
export const aflFinalsTip = aflGameTip('final', 'the finals are in August and September')
// A final in the window, Squiggle's tip for it known, and the relay serving another game's tip (the March one, the defect this was written for).
aflFinalsTip.mustFailOn = { finalsInWindow: 3, reference: 'found', expectedHome: 68.6, served: 47.29 }
export const aflRegularTip = aflGameTip('regular-season game', 'the season is March to August')
// A regular game in the window and the relay serving the tip of another round (a numbering that moved).
aflRegularTip.mustFailOn = { gamesInWindow: 6, reference: 'found', expectedHome: 62.49, served: 71.48 }

/// Check 14 — the owner's Worker secret SQUIGGLE_CONTACT reaches Squiggle's User-Agent (docs/CC-CMD-2026-11-24-afl-squiggle-reads-and-the-round-label.md, Item 4).
/// Squiggle requires a contact address in the User-Agent and a GitHub runner without one was refused (HTTP 403, 2026-11-25). The owner decided on 2026-11-26 that the relay sends one;
/// it is a secret the owner sets, so the relay reports its STATE, as one word and never the address, in the X-FIELD-Squiggle-Contact header of every /squiggle answer. The reference is
/// the relay's own report of what it will send, not a read of Squiggle, which cannot show the header it received. PENDING is the honest state while the owner's step is not done
/// (`unset`), or while the relay has not been deployed with the header; only a secret that is SET but is not one plain address (`invalid`: the relay then sends none) is a failure.
/// The state comes from squiggleContactStateOf, never the raw header: a header that is present but is not one of the three words is a broken contract, FAIL, and is never printed.
/// What `set` covers: the relay's /squiggle route's own report. The finals read, the round read and the resolver's two reads build their headers from the same squiggleHeaders(env)
/// (scripts/check-afl-*.mjs assert each), so they are not observed here.
export const SQUIGGLE_CONTACT_HEADER = 'x-field-squiggle-contact'
export const squiggleContactStateOf = (headers) => {
  const v = headers.get(SQUIGGLE_CONTACT_HEADER)
  return v === null ? null : ['set', 'unset', 'invalid'].includes(v.trim()) ? v.trim() : 'unrecognised'
}
/// `set` is judged together with the HTTP status of the read that carried the report: Squiggle answering 403 to the relay's own read after the owner's step is the signal that the
/// contact did not help (Item 4's untested premise) and is a FAIL; any other non-200 is PENDING (a transient upstream error says nothing about the contact).
export const squiggleContactSet = ({ state, httpStatus }) =>
  state === 'set' && httpStatus === 403 ? 'FAIL — the relay sends the owner\'s contact address but Squiggle answered HTTP 403 to its own read: the contact did not buy access, so Item 4\'s premise that it would is refuted; see Squiggle\'s requirements and changelog 1.13.0'
  : state === 'set' && httpStatus !== 200 ? `PENDING — the relay sends the owner\'s contact address but its read of Squiggle answered ${httpStatus === undefined ? 'no status' : `HTTP ${httpStatus}`}: nothing to judge about the contact`
  : state === 'set' ? 'PASS — the relay sends the owner\'s contact address in its Squiggle User-Agent (SQUIGGLE_CONTACT is set and is one plain address) and Squiggle answered 200; this is the /squiggle route\'s report, the other Squiggle reads use the same headers by construction'
  : state === 'invalid' ? 'FAIL — SQUIGGLE_CONTACT is set but is not one plain email address (printable ASCII, a local part, one @, a dotted domain, at most 254 characters; no spaces, quotes, brackets, commas, semicolons or backslashes): the relay sends no contact; set the secret again'
  : state === 'unrecognised' ? 'FAIL — the relay reported a contact state this verifier does not know (the header is not set, unset or invalid): the contract between src/index.js and this check is broken; the value is not printed'
  : state === 'unset' ? 'PENDING — the owner has not set the Worker secret SQUIGGLE_CONTACT: the relay sends no contact address, which Squiggle requires (Item 4)'
  : 'PENDING — the relay did not report its contact state (not deployed with the header yet, or the route could not be read); nothing to judge'
// A secret that is set but malformed: the relay sends no contact and the owner thinks it does.
squiggleContactSet.mustFailOn = { state: 'invalid' }

/// Check 15 — the owner's Worker secret AFLAPI_CONTACT reaches the aflapi User-Agent (docs/CC-CMD-2026-11-22-aflw-live-source.md, Task 6b, owner-approved 2026-11-27).
/// The relay says what it will send, as one word, in the X-FIELD-Aflapi-Contact header of a served /v2/games?sport=aflw board (the 200 with games and the 200 'no season' note; not the 502, not the off
/// answer: CONTRACTS.md), and never the address. PENDING is the honest state while the owner's step is not done (`unset`), while the relay is not deployed with the header, and when the read carried no
/// word (an aflapi refusal, or the feed switched off): there is nothing to judge about the contact. Only a secret that is SET but is not one plain address (`invalid`: the relay then sends none) is a
/// failure, and so is a header that is present but is not one of the three words (a broken contract; the value is never printed). Unlike Squiggle's there is no status to judge `set` against: the AFL
/// states no requirement for a contact address, and nothing here claims the address buys access.
/// What `set` covers: the route's report. The two reads of one board, and the archive step's reads, build their headers from the same aflapiHeaders(env) (scripts/check-v2-games-aflw.mjs A17 and
/// scripts/check-aflw-archive-seed.mjs S12 assert each), so they are not observed here.
export const AFLAPI_CONTACT_HEADER = 'x-field-aflapi-contact'
export const aflapiContactStateOf = (headers) => {
  const v = headers.get(AFLAPI_CONTACT_HEADER)
  return v === null ? null : ['set', 'unset', 'invalid'].includes(v.trim()) ? v.trim() : 'unrecognised'
}
export const aflapiContactSet = ({ state, httpStatus }) =>
  state === 'set' && httpStatus === 200 ? 'PASS — the relay sends the owner\'s contact address in its aflapi User-Agent (AFLAPI_CONTACT is set and is one plain address); this is the AFLW board route\'s report, the archive step uses the same headers by construction'
  : state === 'set' ? `PENDING — the relay reports a contact address but the read answered ${httpStatus === undefined ? 'no status' : `HTTP ${httpStatus}`}, not a served board: nothing to judge`
  : state === 'invalid' ? 'FAIL — AFLAPI_CONTACT is set but is not one plain email address (printable ASCII, a local part, one @, a dotted domain, at most 254 characters; no spaces, quotes, brackets, commas, semicolons or backslashes): the relay sends none and the owner thinks it does'
  : state === 'unrecognised' ? 'FAIL — the relay reported a contact state this verifier does not know (the header is not set, unset or invalid): the contract between src/index.js and this check is broken; the value is not printed'
  : state === 'unset' ? 'PENDING — the owner has not set the Worker secret AFLAPI_CONTACT: the relay identifies itself to aflapi as FIELD/1.0 with no contact address (the approved item, not a requirement)'
  : 'PENDING — the relay did not report its contact state (not deployed with the header yet, the feed switched off, or the route could not be read); nothing to judge'
// A secret that is set but malformed: the relay sends no contact and the owner thinks it does.
aflapiContactSet.mustFailOn = { state: 'invalid' }

/// Check 16 — the 524-row UEFA history write (docs/CC-CMD-2026-10-27-bsd-event-id-on-game-rows.md, Addendum 2026-11-27 part 3: the staged write, blocked on the owner's word).
///
/// WHY FOUR DATE WINDOWS AND NOT THE ALL-TIME LABEL TOTALS. The claim's own Verify line gives all-time totals (279, 279 and 225 rows). Those are a snapshot of 2026-11-27: the cron
/// archives each UEFA matchday as it finishes (the archive holds 14, 9 and 5 distinct dates for the three labels, read 2026-11-27T19:24Z), so the next matchday raises every total and an
/// equality test on them would turn FAIL on a write that went perfectly. Every window below ends on or before 2026-11-25, so the cron never adds to one; only this write does.
/// Each `expected` is the number of COMPLETED events ESPN lists for that label and window, read by the dry runs of 2026-11-27 (`archive-league-history-backfill.yml`, `dry_run` true:
/// 186, 186 and 150 for 2025-09-01 to 2026-04-30 with 0 archived; 57 for the Conference League 2026-05-01 to 2026-11-25 with 55 archived, so the 2 May rows are still to write): the
/// number the claim says `alreadyArchived` must reach. `scored` is COUNT(home_score), because the backfill itself calls an archived row with no score not archived.
/// THE REFERENCE IS NOT THE CODE UNDER TEST. `expected` is ESPN's list, read through the backfill's scoreboard path; `scored` is a D1 count of the archive. They share nothing.
/// PENDING is the honest state while the owner has not said to write (the history windows hold nothing): the claim is blocked on that word, so a red there would be a red nobody could clear.
/// A count ABOVE ESPN's is the one regression: the backfill never writes an archived event twice, so more rows than completed events means a duplicate or a mislabelled row.
export const UEFA_HISTORY_WINDOWS = [
  { key: 'ucl_history',  label: 'UEFA Champions League',         from: '2025-09-01', to: '2026-04-30', expected: 186 },
  { key: 'uel_history',  label: 'UEFA Europa League',            from: '2025-09-01', to: '2026-04-30', expected: 186 },
  { key: 'uecl_history', label: 'UEFA Europa Conference League', from: '2025-09-01', to: '2026-04-30', expected: 150 },
  { key: 'uecl_may_nov', label: 'UEFA Europa Conference League', from: '2026-05-01', to: '2026-11-25', expected: 57 },
]
export const uefaHistoryWritten = ({ windows }) => {
  const known = UEFA_HISTORY_WINDOWS
  const byKey = Object.fromEntries((Array.isArray(windows) ? windows : []).map((w) => [w?.key, w]))
  const bad = known.filter((k) => !Number.isInteger(byKey[k.key]?.scored) || byKey[k.key].scored < 0)
  if (!Array.isArray(windows) || windows.length !== known.length || bad.length)
    return `FAIL — the four archive windows were not all counted (${bad.length ? `missing or not a count: ${bad.map((k) => k.key).join(', ')}` : `${Array.isArray(windows) ? windows.length : 'no'} windows handed over, ${known.length} expected`}): the contract between verify-staged-items.mjs and this verdict is broken, so nothing is judged`
  const rows = known.map((k) => ({ ...k, scored: byKey[k.key].scored }))
  const line = rows.map((r) => `${r.key} ${r.scored}/${r.expected}`).join(', ')
  const over = rows.filter((r) => r.scored > r.expected)
  const history = rows.filter((r) => r.key.endsWith('_history'))
  const histHave = history.reduce((s, r) => s + r.scored, 0), histTotal = history.reduce((s, r) => s + r.expected, 0)
  const have = rows.reduce((s, r) => s + r.scored, 0), total = rows.reduce((s, r) => s + r.expected, 0)
  return over.length ? `FAIL — more scored archive rows than ESPN lists completed events in ${over.map((r) => r.key).join(', ')} (${line}): the backfill never writes an archived event twice, so a row is duplicated or mislabelled; investigate before anything more is written (Rule 77)`
  : rows.every((r) => r.scored === r.expected) ? `PASS — all four windows hold the completed matches ESPN lists (${line}): ${have} rows`
  : histHave === 0 ? `PENDING — the ${histTotal}-row UEFA history write has not run: ${histHave} of ${histTotal} archived (${line}); it waits on the owner's word for a production write (CC-CMD 2026-10-27-bsd-event-id-on-game-rows, Addendum 2026-11-27 part 3)`
  : `PARTIAL — ${have} of ${total} scored rows archived (${line}); the rest of the write is still to run`
}
// A history window holding one more row than ESPN lists: the duplicate the claim's own concurrency note exists to prevent.
uefaHistoryWritten.mustFailOn = { windows: [{ key: 'ucl_history', scored: 187 }, { key: 'uel_history', scored: 186 }, { key: 'uecl_history', scored: 150 }, { key: 'uecl_may_nov', scored: 57 }] }

/// Check 17 — the seeder walk writes ESPN's competition note for a NEW CFB row (docs/CC-CMD-2026-12-03-cross-sport-relay-plan.md, item 5, the STAGED residual).
//
// WHY THE DAYS ARE A LIST AND NOT "ANY CFB ROW". A regular-season Saturday carries no note in ESPN's data, so a CFB row without a note proves nothing: counting it as a failure would be red on
// the first ordinary Saturday, and counting it as nothing would make this verdict unable to fail. The verdict is therefore judged only on days ESPN LABELLED when read.
// THE DAYS ARE THE MEASUREMENT, with their verification context (Rule 73): read 2026-12-03 by a runner (run 47161471564, outbox/college-notes-probe-20261203T1722.json), ESPN's CFB scoreboard for
// 2026-12-05 carried a note on 5 of 5 events (the five conference championships), 2026-12-12 on 1 of 2 (the Cricket Celebration Bowl), 2026-12-19 on 3 of 3 (the CFP first round); the three
// regular-season controls (2025-11-15, 2026-10-03, 2026-11-28) carried none. The seeder creates a CFB day's rows at its 10:00 UTC walk on that day, and ESPN already carried the notes on
// scheduled events when read, so a row the seeder creates for one of these days should carry its note.
// Pinned in scripts/staged-verdicts-check.mjs, so a date that drifted is red.
export const CFB_NOTE_LABELLED_DAYS = ['2026-12-05', '2026-12-12', '2026-12-19']
export const cfbSeederNote = ({ sinceRows, labelledRows, labelledWithNote }) => {
  const counts = [sinceRows, labelledRows, labelledWithNote]
  if (!counts.every((n) => Number.isInteger(n) && n >= 0) || labelledRows > sinceRows || labelledWithNote > labelledRows)
    return `FAIL — the three CFB counts were not read as counts (sinceRows ${sinceRows}, labelledRows ${labelledRows}, labelledWithNote ${labelledWithNote}; they must be whole numbers with labelledWithNote <= labelledRows <= sinceRows), so nothing is judged`
  const days = CFB_NOTE_LABELLED_DAYS.join(', ')
  return labelledRows > 0 && labelledWithNote === 0 ? `FAIL — the seeder created ${labelledRows} CFB row(s) for ${days} (days ESPN labelled when read on 2026-12-03) and none carries a note: the seeder path does not write competitionNote('CFB', comp)`
  : labelledWithNote > 0 ? `PASS — ${labelledWithNote} of ${labelledRows} CFB row(s) the seeder created since the deploy, on days ESPN labelled, carry a note (${sinceRows} CFB row(s) created in all)`
  : sinceRows === 0 ? `PENDING — no CFB row has been created since the deploy; the first labelled day is ${CFB_NOTE_LABELLED_DAYS[0]}`
  : `PENDING — ${sinceRows} CFB row(s) created since the deploy, none on a labelled day (${days}); an ordinary Saturday carries no note in ESPN's data, so nothing is proved`
}
// Rows created for the labelled days and not one carries a note: the state the claim exists to catch.
cfbSeederNote.mustFailOn = { sinceRows: 5, labelledRows: 5, labelledWithNote: 0 }

/// Check 18 — the relay serves `_crunch: "late_deficit"` on a live soccer game that leads after minute 60 (docs/CC-CMD-2026-10-14-push-cron-gambit-path.md, Task 3).
// WHY THIS EXISTS: late_deficit left the push by owner ruling on 2026-12-07 and stays on the pulled `_crunch` (src/index.js, the live-WP block of handleV2Games). The relay half was
// verified from code and from the deployed bundle, and the pulled value was NOT observed: when it was checked, 4 soccer keys held no game. A claim that waits for a live game and names no
// executor is the orphan the staged-claim gate refuses, so this is its executor.
// THE SPORT KEYS are the four the claim checked (each answered 200 with a `games` array on 2026-12-07). They are pinned in scripts/staged-verdicts-check.mjs.
export const LATE_DEFICIT_SPORTS = ['epl', 'mls', 'eflchamp', 'ucl']
// The payload is four counts over the live games that LEAD after minute 60 (state live, situation.elapsed > 60, the two scores unequal):
//   led              all of them
//   ledNoStats       those whose situation.hasStats is false (no shots data, so the win-probability model has only the pregame prior and the score)
//   ledNoStatsMissing  of those, the ones carrying NO `_crunch` at all
//   lateDeficit      those carrying `_crunch === 'late_deficit'`
// A miss is a led game with no shots data and no `_crunch`. The claim says a miss is explained only by the trailing side being a wide pregame favourite, so it is FAIL and is investigated;
// it is not waved through here. PASS needs the value itself observed, not just any crunch: a led game whose only condition is man_advantage or added_time proves nothing about late_deficit.
export const lateDeficitServed = ({ led, ledNoStats, ledNoStatsMissing, lateDeficit }) => {
  const counts = [led, ledNoStats, ledNoStatsMissing, lateDeficit]
  if (counts.some((n) => !Number.isSafeInteger(n) || n < 0) || ledNoStats > led || ledNoStatsMissing > ledNoStats || lateDeficit > led)
    return `FAIL — the four late_deficit counts were not read as counts (led ${led}, ledNoStats ${ledNoStats}, ledNoStatsMissing ${ledNoStatsMissing}, lateDeficit ${lateDeficit}; they must be whole numbers, ledNoStats <= led, ledNoStatsMissing <= ledNoStats, lateDeficit <= led), so nothing is judged`
  return ledNoStatsMissing > 0 ? `FAIL — ${ledNoStatsMissing} of ${ledNoStats} live game(s) leading after minute 60 with no shots data carry no _crunch at all; a miss is explained only by the trailing side being a wide pregame favourite, so open the games named in evidence`
  : lateDeficit > 0 ? `PASS — ${lateDeficit} of ${led} live game(s) leading after minute 60 carry _crunch "late_deficit"`
  : led === 0 ? `PENDING — no game on ${LATE_DEFICIT_SPORTS.join(', ')} is live after minute 60 with a lead`
  : `PENDING — ${led} live game(s) lead after minute 60 and every one carries another crunch condition; none carries late_deficit, so nothing is proved about it`
}
// A led live game with no shots data and no _crunch: the state the claim exists to catch.
lateDeficitServed.mustFailOn = { led: 2, ledNoStats: 2, ledNoStatsMissing: 2, lateDeficit: 0 }

/// Check 19 — the NBA on-court and stint-figure features: the live-probe thresholds U0 to U2 (docs/CC-CMD-2026-10-25-nba-boxscore-path-cdn-403.md, "PROBE RESULTS AND PLAN 2026-12-08", section 6).
// WHY THIS EXISTS: the two table rows of that section are STAGED and named no executor, which took Repo guards red on 0aa16d5 ("a staged claim names a verifier that exists and runs"). They wait on
// a live game, and the section declares, before any complete live reading, what that reading must show. This is the executor for those declarations, so the logs are judged by the thresholds that
// were written down first and not by whoever reads them.
// WHAT IT READS: the L1 to L5 lines of every field-laboratory outbox/nba-espn-box-probe-live-<UTC>.txt (the output of `--mode live` of outbox/nba-espn-box-probe-2026-12-08.mjs), summed over the
// logs, as the section's own command does (`grep -h -E '^L[1-5] ' outbox/nba-espn-box-probe-live-*.txt`).
// THE THRESHOLDS ARE THE SECTION'S, NOT THIS FILE'S (written 2026-12-08 about 16:00Z, before the first tip):
//   U0  enough data        L1 totals at least 10 in-play readings that are 200 and readable, and in each log L1's readable count equals its readings. Otherwise nothing is concluded.
//   U1  five on the floor  L2 equals its denominator. One miss means `active` is not shown to mark the floor in play.
//   U2  usefulness         L3 is at least 75 % of its denominator (L3 is the agreement of `active` with the replay of the Substitution plays, a second ESPN reading).
//   U3, the display rule, is a rule for the client build and not a number: it is applied when commit 2 is made.
// STATES: no finished log, or U0 not met -> PENDING (nothing is concluded and the item stays STAGED). U0 met and U1 or U2 failing -> FAIL: the section's own decision is to retire on-court and the
// stint figure in one commit, the miss read first (Rule 77). U0 to U2 all met -> PASS: commit 2 may be built under U3. A log whose L lines cannot be read as counts is FAIL (the contract between
// the probe's output and this verdict is broken); a log with no L lines at all is a run that did not finish, which is named and not counted.
// THE PRODUCER'S TEXT IS PINNED against logs the real probe wrote (scripts/fixtures/nba-live-log-*.txt, made by field-laboratory outbox/nba-live-log-fixtures-2026-12-08.mjs), not against a description of it.
export const NBA_LIVE_U0_MIN_IN_PLAY = 10
export const NBA_LIVE_U2_MIN_SHARE = [3, 4] // 75 %, as a fraction so no float is compared
// WHICH LOGS COUNT. U0 says "in each log L1's readable count equals its readings", and a committed log never goes away, so one log with a single unreadable reading would keep U0 unmet for good and
// section 6's "the next slate with a game in play is armed the same way" would arm a run that could never conclude. The floor is how a re-arm takes effect (the precedent is vendorWatchLogFiles, "dated
// 2026-11-02 or later"): the verdict judges the logs stamped at or after it, and a commit that raises it says which logs it supersedes and why. It starts at the plan's own date, so every live log counts.
export const NBA_LIVE_LOGS_FROM = '20261208T000000Z'
export const nbaLiveLogFiles = (names) => names.filter((f) => { const m = /^nba-espn-box-probe-live-(\d{8}T\d{6}Z)\.txt$/.exec(f); return !!m && m[1] >= NBA_LIVE_LOGS_FROM }).sort()
// The six lines of a finished log, verbatim from the probe's liveMain (its `## live counts` block and its final `coverage:` line), each with the groups the numbers are in.
const NBA_LIVE_LINES = {
  L1: /^L1 summary read as a box score in play: (\d+) of (\d+) readings \(200 and readable: (\d+)\)$/gm,
  L2: /^L2 five active:true per team: (\d+) of (\d+) team-readings$/gm,
  L3: /^L3 replay of Substitution plays equals active: (\d+) of (\d+) team-readings$/gm,
  L4: /^L4 per-player points equal the header score: (\d+) of (\d+) team-readings$/gm,
  L5: /^L5 no inconsistent Substitution play: (\d+) of (\d+) readable readings$/gm,
  coverage: /^coverage: (\d+) samples requested, (\d+) with at least one game in play; (\d+) summary readings, (\d+) team-readings; one runner\./gm,
}
/** One live log, as text. `{ state: 'incomplete' }` is a run that wrote no counts section (the probe writes the file after every sample and the counts only at the end): not an error. `{ state: 'malformed', why }`
 *  is a log that HAS the counts section or any of its lines and does not read as the producer writes it: a producer that changed its wording must be red here, not read as "no data". Pure. */
export const parseNbaLiveLog = (text) => {
  // No carriage-return strip, deliberately: JS multiline `^` and `$` already treat \r as a line end, so a CRLF log reads the same without one, and a strip made a log with bare \r between its lines
  // read as "unfinished" (measured 2026-12-08 on both real logs, scratchpad cr-probe.mjs: 3 of 8 variants differed, all in the strip's disfavour). The first mutation run found it dead (P15).
  const t = String(text)
  const hasHeader = /^## live counts$/m.test(t)
  const anyLine = /^(L[1-5] |coverage:)/m.test(t)
  if (!hasHeader && !anyLine) return { state: 'incomplete' }
  if (!hasHeader) return { state: 'malformed', why: 'L lines without the "## live counts" header' }
  const found = Object.fromEntries(Object.entries(NBA_LIVE_LINES).map(([k, re]) => [k, [...t.matchAll(re)]]))
  const wrong = Object.entries(found).filter(([, m]) => m.length !== 1).map(([k, m]) => `${k} x${m.length}`)
  if (wrong.length) return { state: 'malformed', why: `expected exactly one each of L1 to L5 and the coverage line, found ${wrong.join(', ')}` }
  const n = (k, i) => Number(found[k][0][i])
  const c = { inPlay: n('L1', 1), readings: n('L1', 2), read: n('L1', 3), active5: n('L2', 1), teamReadings: n('L2', 2), replayMatch: n('L3', 1), l3Of: n('L3', 2),
    ptsFresh: n('L4', 1), l4Of: n('L4', 2), orderClean: n('L5', 1), l5Of: n('L5', 2), covReadings: n('coverage', 3), covTeam: n('coverage', 4) }
  const why = []
  if (!Object.values(c).every((x) => Number.isSafeInteger(x))) why.push('a number is not a safe integer')
  if (!(c.inPlay <= c.read && c.read <= c.readings)) why.push('L1 is not in-play <= readable <= readings')
  if (c.teamReadings !== 2 * c.read) why.push('L2 denominator is not two team-readings per readable reading')
  if (c.l3Of !== c.teamReadings || c.l4Of !== c.teamReadings) why.push('L2, L3 and L4 disagree on their denominator')
  if (c.l5Of !== c.read) why.push("L5 denominator is not L1's readable count")
  if (c.active5 > c.teamReadings || c.replayMatch > c.teamReadings || c.ptsFresh > c.teamReadings || c.orderClean > c.l5Of) why.push('a numerator is above its denominator')
  if (c.covReadings !== c.readings || c.covTeam !== c.teamReadings) why.push('the coverage line disagrees with L1 or L2')
  if (why.length) return { state: 'malformed', why: why.join('; ') }
  return { state: 'ok', inPlay: c.inPlay, readings: c.readings, read: c.read, active5: c.active5, teamReadings: c.teamReadings, replayMatch: c.replayMatch }
}
/** The payload of check 19 from the committed logs. `logs` is [{ f: filename, t: text }] from nbaLiveLogFiles, oldest first. Counts are summed over the logs that finished; the others are named. Pure. */
export const nbaLivePayload = (logs) => {
  const parsed = logs.map(({ f, t }) => ({ f, ...parseNbaLiveLog(t) }))
  const ok = parsed.filter((x) => x.state === 'ok')
  const sum = (k) => ok.reduce((s, x) => s + x[k], 0)
  return {
    logsOnFile: logs.length, logsUsable: ok.length,
    incomplete: parsed.filter((x) => x.state === 'incomplete').map((x) => x.f),
    malformed: parsed.filter((x) => x.state === 'malformed').map((x) => `${x.f}: ${x.why}`),
    readings: sum('readings'), read: sum('read'), inPlay: sum('inPlay'), logsAllReadable: ok.every((x) => x.read === x.readings),
    teamReadings: sum('teamReadings'), active5: sum('active5'), replayMatch: sum('replayMatch'),
  }
}
export const nbaOncourtThresholds = (p) => {
  const counts = [p?.logsOnFile, p?.logsUsable, p?.readings, p?.read, p?.inPlay, p?.teamReadings, p?.active5, p?.replayMatch]
  if (counts.some((n) => !Number.isSafeInteger(n) || n < 0) || !Array.isArray(p.incomplete) || !Array.isArray(p.malformed) || typeof p.logsAllReadable !== 'boolean'
    || p.logsUsable > p.logsOnFile || p.inPlay > p.read || p.read > p.readings || p.teamReadings !== 2 * p.read || p.active5 > p.teamReadings || p.replayMatch > p.teamReadings)
    return `FAIL — the live-log counts were not read as counts (logsOnFile, logsUsable, readings, read, inPlay, teamReadings, active5, replayMatch = ${JSON.stringify(counts)}; they must be whole numbers with logsUsable <= logsOnFile, inPlay <= read <= readings, teamReadings = 2 x read, active5 and replayMatch <= teamReadings), so nothing is judged`
  if (p.malformed.length) return `FAIL — ${p.malformed.length} live log(s) carry lines this verdict cannot read as counts (${p.malformed.join(' | ')}): the contract between the probe's output and this verdict is broken, so nothing is judged`
  const cover = `${p.logsUsable} of ${p.logsOnFile} live log(s) finished${p.incomplete.length ? `; ${p.incomplete.length} unfinished and not counted: ${p.incomplete.join(', ')}` : ''}`
  const line = `L1 ${p.inPlay} in play of ${p.readings} readings (${p.read} readable), L2 ${p.active5} of ${p.teamReadings}, L3 ${p.replayMatch} of ${p.teamReadings}`
  if (p.logsUsable === 0) return `PENDING — U0 not met: no finished live log (${cover}); nothing is concluded and the item stays STAGED`
  if (!p.logsAllReadable) return `PENDING — U0 not met: a log has readings that were not 200 and readable (${line}; ${cover}); nothing is concluded, the item stays STAGED, and the next slate with a game in play is armed the same way`
  if (p.inPlay < NBA_LIVE_U0_MIN_IN_PLAY) return `PENDING — U0 not met: ${p.inPlay} in-play readable reading(s), ${NBA_LIVE_U0_MIN_IN_PLAY} needed (${line}; ${cover}); nothing is concluded and the item stays STAGED`
  const [num, den] = NBA_LIVE_U2_MIN_SHARE
  const u1 = p.active5 === p.teamReadings
  const u2 = p.replayMatch * den >= p.teamReadings * num
  const pct = `${Math.round((1000 * p.replayMatch) / p.teamReadings) / 10} %`
  if (!u1 || !u2) return `FAIL — U0 holds (${line}; ${cover}) and ${[!u1 && `U1 fails: ${p.teamReadings - p.active5} of ${p.teamReadings} team-readings do not have five active:true`, !u2 && `U2 fails: L3 is ${pct}, below 75 %`].filter(Boolean).join('; ')}. Section 6 decides it: read the miss first (Rule 77), then retire on-court and the stint figure in one commit that removes the staged keys, buildNBAOncourtContext and Tier 0, revises A502 and cites this line`
  return `PASS — U0 to U2 hold (${line}, ${pct}; ${cover}): on-court may be built in commit 2 under U3, the display rule; the stint figure stays an owner decision`
}
// U0 holds, and one team-reading in 28 has four active:true: U1 fails, which section 6 says retires the two features.
nbaOncourtThresholds.mustFailOn = { logsOnFile: 2, logsUsable: 2, incomplete: [], malformed: [], readings: 14, read: 14, inPlay: 14, logsAllReadable: true, teamReadings: 28, active5: 27, replayMatch: 28 }

// ── Check 19's terminal state (docs/CC-CMD-2026-10-25-nba-boxscore-path-cdn-403.md, "PROBE RESULTS AND PLAN 2026-12-08", entry of 2026-12-09, task R2) ──
// WHY IT EXISTS. nbaOncourtThresholds reads the committed logs, and a log is never deleted: once U0 held and U1 failed (2026-12-09, 49 of 50), that verdict says FAIL for as long as the log exists, and
// section 6's decision on that FAIL is to retire the two features in one client commit. The retire was made (jubilant-bassoon a8ad9a8b, served as SW_VERSION 2026-12-09c); the verifier would still have read
// FAIL every day and exited 1 ("A staged item REGRESSED"), with no way to say "decided, done, and still done". The terminal state is read from the deployed page, never set by a constant:
//   - ONLY in the FAIL branch where U0 held (nbaOncourtRetirable): PENDING, a PASS (U0 to U2 hold) and the FAIL for logs that cannot be read as counts are returned as nbaOncourtThresholds returns them.
//   - the served page names none of the eight identifiers, and the response is plausibly the app's page -> "PASS — retired", with the thresholds' own finding kept in the line.
//   - the served page names any of the eight -> FAIL, with each name's count (the retire was undone, or never served).
//   - the page could not be read, or is not the app's page, or the counts are not counts -> the thresholds' FAIL stays, with the reason appended. Never PASS: a read that failed proves nothing about the page.
// THE EIGHT are spelled as the CC-CMD spells them (task R1) and as field-laboratory .github/workflows/served-page-names.yml counts them (`grep -a -o -E 'a|b|...' | wc -l`, case-sensitive). None is a substring of
// another, so counting each by itself and summing is the same total as the alternation's. "oncourt" and "stint" alone are not counted: the CC-CMD's own list is the contract.
export const NBA_RETIRED_NAMES = ['buildNBAOncourtContext', 'homeOncourt', 'awayOncourt', 'homeStintPM', 'awayStintPM', 'homeStintNet', 'awayStintNet', 'stintLabel']
// A FLOOR, NOT A SIZE CHECK. Measured 2026-12-09 on a runner (field-laboratory outbox/served-page-names-run-48251398891-2026-12-09.txt): the served page is 2146595 bytes and its pre-retire source 2778874. A
// response under a million bytes is not this page, however few of the names it holds: an error page names none of them, and a verdict that reads that as "retired" would be the vacuous PASS this file exists to prevent.
export const NBA_SERVED_MIN_BYTES = 1000000
// The status prefix nbaOncourtThresholds gives when U0 held and U1 or U2 failed (its `FAIL — U0 holds (` line). The terminal state is entered from this and nothing else.
export const NBA_ONCOURT_RETIRABLE = 'FAIL — U0 holds ('
export const nbaOncourtRetirable = (status) => String(status).startsWith(NBA_ONCOURT_RETIRABLE)
/** How many times each of the eight appears in `text`, by name. Pure; throws on anything that is not a string (a count of a body that was not read must not be a count of zero). */
export const countRetiredNames = (text) => {
  if (typeof text !== 'string') throw new TypeError('countRetiredNames reads a string')
  return Object.fromEntries(NBA_RETIRED_NAMES.map((n) => [n, text.split(n).length - 1]))
}
/** What the executor keeps of one read of the served page: the HTTP status, the bytes, whether the title is the app's, the SW_VERSION it carries (the first, as the laboratory's workflow reads it), and the eight counts.
 *  `text` must be a string; a body that was not read as text is `{ error }`, never counts of zero. Pure. */
export const summarizeServedPage = ({ http, bytes, text }) => {
  if (typeof text !== 'string') return { error: 'the response body was not read as text' }
  return { http, bytes, titled: /<title>FIELD/.test(text), sw: (/SW_VERSION = ['"](\d{4}-\d{2}-\d{2}[a-z]*)/.exec(text) ?? [])[1] ?? null, counts: countRetiredNames(text) }
}
export const nbaOncourtTerminal = (p, served) => {
  const base = nbaOncourtThresholds(p)
  if (!nbaOncourtRetirable(base)) return base
  // the thresholds' own finding without its instruction ("Section 6 decides it: ..."), which this state has carried out
  const held = base.replace(/^FAIL — /, '').replace(/\. Section 6 decides it:.*$/s, '')
  const unconfirmed = (why) => `${base} — and the retire is NOT confirmed: ${why}`
  if (served === null || served === undefined) return unconfirmed('the served page was not read')
  if (typeof served.error === 'string') return unconfirmed(`the served page could not be read (${served.error})`)
  if (served.http !== 200 || !Number.isSafeInteger(served.bytes) || served.bytes < NBA_SERVED_MIN_BYTES || served.titled !== true || typeof served.sw !== 'string')
    return unconfirmed(`the response is not the app's page (HTTP ${served.http}, ${served.bytes} bytes against a floor of ${NBA_SERVED_MIN_BYTES}, <title>FIELD present: ${served.titled}, SW_VERSION: ${served.sw})`)
  const counts = served.counts
  if (typeof counts !== 'object' || counts === null || NBA_RETIRED_NAMES.some((n) => !Number.isSafeInteger(counts[n]) || counts[n] < 0))
    return unconfirmed(`the eight counts were not read as counts (${JSON.stringify(counts)})`)
  const named = NBA_RETIRED_NAMES.filter((n) => counts[n] > 0)
  const seen = `HTTP ${served.http}, ${served.bytes} bytes, SW_VERSION ${served.sw}`
  if (named.length) return `FAIL — ${held}; the retire was decided and the served page still names ${named.length} of the ${NBA_RETIRED_NAMES.length} retired identifiers (${named.map((n) => `${n} x${counts[n]}`).join(', ')}; ${seen}): it was undone or never served`
  return `PASS — retired: ${held}; the served page (${seen}) names 0 of the ${NBA_RETIRED_NAMES.length} retired identifiers (${NBA_RETIRED_NAMES.join(', ')}). Covers one read of the served page from one runner, case-sensitive; NOT covered: a page held by a browser or a service worker, the client's own parse of the summary`
}
nbaOncourtTerminal.mustFailOn = nbaOncourtThresholds.mustFailOn

/// Check 20 — does the relay's `/fifa-rankings/<team>` answer with a rank again?
/// docs/CC-CMD-2026-12-11-empty-series-scores-in-scored-soccer.md, "What it does not establish": the rank-resolved comparison of stored arcs with the reconstruction is STAGED on this.
/// Read 2026-12-11: the route answered HTTP 502 `upstream 429 ... Daily request cap reached (100 requests/day)` because the table is not in KV and the vendor refuses the refetch. The unblock the
/// claim states is this route printing 200; this verdict is that sentence, run on a schedule. It judges the route's answer for ONE team (Argentina, rank 1 in the 2026-07-04 verification), and what
/// it reports is that the lookup works, not that the comparison was re-run: PASS names the re-dispatch that does that.
/// 200 with `ok: true` and an integer rank >= 1 is PASS. 429, 502 and 503 are PENDING: the vendor's cap (or a missing key) still holds, nothing is proved wrong. Anything else is FAIL: a 200 that
/// carries no rank, a 404 `team not found` for Argentina (the table answers but the name no longer resolves) or a 500 are states the comparison cannot wait out. No status at all (the route was not read) is PENDING.
export const fifaRankingsAnswers = ({ http, ok, rank }) =>
  !Number.isInteger(http) ? 'PENDING — the route was not read (no HTTP status)'
  : http === 200
    ? (ok === true && Number.isInteger(rank) && rank >= 1
        ? `PASS — /fifa-rankings/Argentina answers 200 with rank ${rank}: the vendor's cap no longer blocks the lookup. Re-dispatch probe-soccer-keyevents-coverage.yml (default arms B1,B2,B3) and read arm B3's header line "rows with a rank for both sides" (N above 0, no INCOMPLETE line).`
        : `FAIL — HTTP 200 without a rank (ok ${JSON.stringify(ok)}, rank ${JSON.stringify(rank)}): the route answers and the comparison still cannot resolve a national side`)
  : [429, 502, 503].includes(http)
    ? `PENDING — HTTP ${http}: the vendor's daily cap or a missing key still holds; the rank-resolved comparison waits`
    : `FAIL — HTTP ${http} is not a state this route waits out (404 team not found for Argentina, 500, or another status): the comparison cannot resolve a national side`
// A 200 that carries no rank. The verdict that called this PASS would announce an unblock the comparison could not use.
fifaRankingsAnswers.mustFailOn = { http: 200, ok: true, rank: null }

/// Check 21 — has the NHL's own document been read for a game IN PLAY, and does the GIO adapter read it?
///
/// docs/CC-CMD-2026-12-14-v2-gio-route.md section 9 (source resilience Phase 2). src/gio-nhl.js reads venue, broadcasts, stars, period scores and the season series from the NHL's landing
/// and right-rail documents. Every document its guard (scripts/check-gio-v1.mjs) was written against is a finished game or one not yet started: no game was in play when they were captured
/// (outbox/fixture-nhl-gio-native-20261215T181654Z.json says "states NOT captured: live"). What an in-play document holds is unread. scripts/nhl-gio-fixture-capture.mjs captures one when
/// it runs while a game is in play; this verdict judges what is on file. It is a verdict over FILES (the committed captures and the guard's own source), not over the network.
///   PENDING: no capture on file holds a game in play (gameState LIVE or CRIT), or one does and the guard has no rows over it yet (the actionable state, named).
///   FAIL: a capture holds a game in play whose landing answered 200 and the adapter reads no venue name from it: the in-play shape is not the one the adapter was built for.
///   PASS: the newest capture holding a game in play is read by the adapter and the guard names that capture's file, so its rows run on every push.
const NHL_NATIVE_FILE = /^fixture-nhl-gio-native-\d{8}T\d{6}Z\.json$/
export const nhlGioNativeFiles = (names) => names.filter((f) => NHL_NATIVE_FILE.test(f)).sort()
export const NHL_IN_PLAY = ['LIVE', 'CRIT']
/** `arts` is [{ f: filename, a: parsed capture }] oldest first (nhlGioNativeFiles); `guardText` is the source of scripts/check-gio-v1.mjs; `extract` is src/gio-nhl.js's extractNhlNative, passed in so this module imports nothing from src/. Pure. */
export const nhlGioLivePayload = (arts, guardText, extract) => {
  let liveGames = 0, readable = 0, liveFile = ''
  for (const { f, a } of arts) {
    for (const g of (a && Array.isArray(a.games) ? a.games : [])) {
      const L = g && g.landing && g.landing.status === 200 && g.landing.body && typeof g.landing.body === 'object' ? g.landing.body : null
      if (!L || !NHL_IN_PLAY.includes(L.gameState)) continue
      liveGames++
      liveFile = f
      const R = g.rightRail && g.rightRail.status === 200 && g.rightRail.body && typeof g.rightRail.body === 'object' ? g.rightRail.body : null
      const name = extract({ landing: L, rightRail: R, awayAbbr: L.awayTeam && L.awayTeam.abbrev, homeAbbr: L.homeTeam && L.homeTeam.abbrev }).venue
      if (name && typeof name.name === 'string' && name.name.length > 0) readable++
    }
  }
  return { artifacts: arts.length, liveGames, readable, liveFile, guardNamesIt: liveFile !== '' && typeof guardText === 'string' && guardText.includes(liveFile) }
}
export const nhlGioLiveShape = ({ artifacts, liveGames, readable, liveFile, guardNamesIt }) =>
  !(liveGames > 0) ? `PENDING — none of the ${artifacts} NHL capture(s) on file holds a game in play (gameState LIVE or CRIT): run nhl-gio-fixture-capture.yml while a game is in play (an NHL evening, 00:00 to 04:00 UTC)`
  : readable < liveGames ? `FAIL — ${liveFile} holds ${liveGames} game(s) in play and the adapter reads a venue name from ${readable} of them: the in-play landing document is not the shape src/gio-nhl.js was built for`
  : !guardNamesIt ? `PENDING — ${liveFile} holds ${liveGames} game(s) in play and the adapter reads all of them, but scripts/check-gio-v1.mjs does not name that file: add rows over it (the in-play shape is captured, not yet asserted)`
  : `PASS — ${liveFile} holds ${liveGames} game(s) in play, the adapter reads a venue name from ${readable}, and scripts/check-gio-v1.mjs names the file; the scheduled capture in nhl-gio-fixture-capture.yml has done its job and its schedule was removed on 2026-12-18, so the workflow is dispatch-only`
// A capture holding games in play that the adapter reads nothing from. The verdict that called this PASS (or PENDING) would hide the one finding this item exists to surface.
nhlGioLiveShape.mustFailOn = { artifacts: 2, liveGames: 2, readable: 0, liveFile: 'fixture-nhl-gio-native-20261216T010000Z.json', guardNamesIt: true }

/// Check 22 — a late NBA final no client held has its recap written before 10:00 UTC, by the dead-hours ask (docs/CC-CMD-2026-07-16-dead-hours-bypass.md, addendum 2026-12-23).
// WHY THIS EXISTS: the ask was built and could not be observed: it needs a deploy and a night with such a final. The claim was committed with no verifier and failed the staged-claim gate on the
// deploy of 2026-12-23 (run 51364360553), so this is its executor.
// WHAT IT JUDGES: NBA finals stamped finalized_at after DEAD_HOURS_RECAP_SINCE, between 03:00:00 and 09:29:59 UTC, on a day whose 10:00 UTC has passed. The dead hours end at 10:00 (src/index.js
// isLiveHours) and the ask waits RECAP_DEAD_HOURS_MIN_AGE_MIN on a 15-minute cron, so a final stamped later than 09:30 can be asked for by the 10:00 tick alone and proves nothing.
// SINCE is the first dead hours after the 2026-12-23 deploys; a final before it was asked for by the 10:00 tick only (the two of 2026-12-23 were written at 10:00:52 and 10:00:56).
// EACH FINAL IS ONE OF: held (its recap came within the minimum age: GameDO or a client held the game), inWindow (the completion trigger wrote it after that age and before 10:00), late (the
// completion trigger wrote it at or after 10:00: the miss this exists to catch), unjudged (no row, or a row another writer made later: a recap the quality chain refused is not this claim's).
export const DEAD_HOURS_RECAP_SINCE = '2026-12-24 03:00:00'
export const DEAD_HOURS_RECAP_BAND = ['03:00:00', '09:30:00']
export const deadHoursRecapPayload = (rows, nowMs) => {
  const ms = (s) => Date.parse(`${String(s).replace(' ', 'T')}Z`)
  const [from, to] = DEAD_HOURS_RECAP_BAND
  const out = { finals: 0, held: 0, inWindow: 0, late: 0, unjudged: 0, games: [] }
  for (const r of rows) {
    const stamp = String(r.finalized_at), time = stamp.slice(11)
    const final = ms(stamp), ten = ms(`${stamp.slice(0, 10)} 10:00:00`)
    if (!(stamp > DEAD_HOURS_RECAP_SINCE && time >= from && time < to && nowMs >= ten)) continue
    const made = r.created_at == null ? NaN : ms(r.created_at)
    const trigger = r.source === 'completion-trigger'
    const kind = made < final + RECAP_DEAD_HOURS_MIN_AGE_MIN * 60000 ? 'held' : trigger && made < ten ? 'inWindow' : trigger && made >= ten ? 'late' : 'unjudged'
    out.finals++
    out[kind]++
    out.games.push({ id: r.id, finalized_at: stamp, created_at: r.created_at ?? null, source: r.source ?? null, kind })
  }
  return out
}
export const deadHoursRecap = ({ finals, held, inWindow, late, unjudged }) => {
  if (![finals, held, inWindow, late, unjudged].every((n) => Number.isSafeInteger(n) && n >= 0) || held + inWindow + late + unjudged !== finals)
    return `FAIL — the dead-hours recap counts do not add up (finals ${finals}, held ${held}, inWindow ${inWindow}, late ${late}, unjudged ${unjudged}), so nothing is judged`
  return late > 0 ? `FAIL — ${late} of ${finals} late NBA final(s) had the recap written by the completion trigger at or after 10:00 UTC: the dead-hours ask did not make it`
    : inWindow > 0 ? `PASS — ${inWindow} of ${finals} late NBA final(s) had the recap written at least ${RECAP_DEAD_HOURS_MIN_AGE_MIN} minutes after the final and before 10:00 UTC`
    : finals === 0 ? `PENDING — no NBA final has been stamped 03:00-09:29 UTC since ${DEAD_HOURS_RECAP_SINCE} on a day whose 10:00 UTC has passed`
    : `PENDING — ${finals} late final(s) read: ${held} had the recap within ${RECAP_DEAD_HOURS_MIN_AGE_MIN} minutes (held) and ${unjudged} have no completion-trigger row to judge`
}
// Two late finals whose recaps both waited for the 10:00 tick: the state the claim exists to end.
deadHoursRecap.mustFailOn = { finals: 2, held: 0, inWindow: 0, late: 2, unjudged: 0 }

export const VERDICTS = {
  closing_after_opening: closingAfterOpening,
  soccer_opening_coverage: soccerOpeningCoverage,
  epl_brief_event_grounded: eplBriefEventGrounded,
  recap_names_a_scoring_play: recapNamesScoringPlay,
  thread_notes_cleanup: threadNotesCleanup,
  d1_write_provenance: d1WriteProvenance,
  odds_budget_charging: oddsBudgetCharging,
  vendor_watch_window_aligned: vendorWatchWindowAligned,
  cfl_abort_repeat_loses_nothing: cflAbortRepeatLosesNothing,
  deploy_commit_results: deployCommitResults,
  afl_round_in_season: aflRoundInSeason,
  afl_finals_tip_in_season: aflFinalsTip,
  afl_regular_tip_in_season: aflRegularTip,
  squiggle_contact_set: squiggleContactSet,
  aflapi_contact_set: aflapiContactSet,
  uefa_history_written: uefaHistoryWritten,
  cfb_seeder_note: cfbSeederNote,
  late_deficit_served_live: lateDeficitServed,
  nba_oncourt_thresholds: nbaOncourtTerminal,
  fifa_rankings_resolve: fifaRankingsAnswers,
  nhl_gio_live_shape: nhlGioLiveShape,
  dead_hours_recap_catchup: deadHoursRecap,
}
