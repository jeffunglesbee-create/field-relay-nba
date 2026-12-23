#!/usr/bin/env node
// Every staged-item verdict must prove it can fail.
//
// scripts/verify-staged-items.mjs is the executor field-laboratory registers
// its staged items against, and the one this repo's CC-CMDs cite as their done
// condition. Until 2026-08-23 not one of its four verdicts had ever been
// demonstrated to fail: they ran daily, printed PASS or PENDING, and nothing
// established that a genuine regression would make them say otherwise.
//
// That is not hypothetical here. Four probes in this project were found vacuous
// during August, and all four shared exactly one property — never shown to fail:
//
//   an n=2 "CONFIRMED" reaching an outbox;
//   a 5.4-point gap reported on n=16 that reversed at n=95;
//   a brief-contamination predicate that could never observe a cessation;
//   a staged-claim scanner that found zero claims because it matched an
//   invented convention instead of the observed one.
//
// So this asserts, for each verdict, that a KNOWN-BAD payload does not produce
// PASS. A verdict that passes its own negative control is vacuous, and every
// green it has printed was uninformative.
//
// A MISSING mustFailOn IS ITSELF A FAILURE. Optional would make it the field
// nobody fills in, which is how Rule 89's "specify an artifact" became prose.

import { VERDICTS, UEFA_HISTORY_WINDOWS, CFB_NOTE_LABELLED_DAYS, LATE_DEFICIT_SPORTS, squiggleContactSet, squiggleContactStateOf, aflapiContactSet, aflapiContactStateOf, vendorWatchPayload, vendorWatchLogFiles, VENDOR_WATCH_REFUSALS, VENDOR_WATCH_JUDGED, cflAbortRepeatPayload, cflAbortArtifactFiles,
  NBA_LIVE_U0_MIN_IN_PLAY, NBA_LIVE_U2_MIN_SHARE, NBA_LIVE_LOGS_FROM, nbaLiveLogFiles, parseNbaLiveLog, nbaLivePayload,
  nbaOncourtThresholds, nbaOncourtTerminal, nbaOncourtRetirable, summarizeServedPage, countRetiredNames, NBA_RETIRED_NAMES, NBA_SERVED_MIN_BYTES, NBA_ONCOURT_RETIRABLE } from './staged-verdicts.mjs'
import { readFileSync as _readFileSync, readdirSync as _readdirSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import http from 'node:http'
import { gzipSync } from 'node:zlib'

let pass = 0, fail = 0
const check = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`  ok   ${name}`) }
  else { fail++; console.log(`  FAIL ${name}${detail ? '\n       ' + detail : ''}`) }
}

console.log('staged verdicts are falsifiable')

for (const [id, verdict] of Object.entries(VERDICTS)) {
  const has = Object.prototype.hasOwnProperty.call(verdict, 'mustFailOn')
  check(`${id}: declares a negative control`, has,
    'no mustFailOn — this verdict has never been shown to fail, so a PASS proves nothing')
  if (!has) continue
  let out
  try { out = verdict(verdict.mustFailOn) } catch (e) { out = `THREW: ${e.message}` }
  // FAIL, NOT MERELY "NOT PASS".
  //
  // This asserted `!out.startsWith('PASS')`, which PENDING satisfies. So a
  // verdict whose negative control returns PENDING — one that can never fail at
  // all — passed this check cleanly. Caught 2026-09-07 while changing
  // d1_write_provenance: flipping its mustFailOn to a payload that returns
  // PENDING left this checker green, and the mutation went NOT CAUGHT.
  //
  // That is this file's own stated defect, one level up. "A verdict that passes
  // its own negative control is vacuous" is the header; a verdict that
  // ABSTAINS on its own negative control is equally vacuous, and only one of
  // the two was being tested for.
  check(`${id}: FAILS its negative control`,
    typeof out === 'string' && out.startsWith('FAIL'),
    `returned ${JSON.stringify(out)} — a negative control must produce FAIL, not `
    + `PASS and not PENDING. PENDING means this verdict cannot be made to fail at all.`)
}

// A verdict must also be able to say PASS at all. One that can never pass is
// the mirror defect, and it is the one the brief-contamination predicate had:
// permanently red, so nobody could ever act on it.
const CAN_PASS = {
  closing_after_opening: { rows: 8, sequenced: 8 },
  soccer_opening_coverage: {
    measurable: [{ sport: 'EPL', games: 5, pct: 80, baseline_pct: 23.1 }],
    tooFew: [], regressed: [],
    improved: [{ sport: 'EPL', games: 5, pct: 80, baseline_pct: 23.1 }],
    minGames: 4,
  },
  epl_brief_event_grounded: {
    briefRows: 4, postLeakFix: 4, grounded: 4, historicalLeaks: 0, liveNote: '', leaking: [],
  },
  recap_names_a_scoring_play: { recapRows: 6, testable: 6, named: 6 },
  deploy_commit_results: { found: true, deployConclusion: 'success', stepConclusion: 'success', pushed: true, errorLines: 0 },
  thread_notes_cleanup: { total: 40, expiredBeyondGrace: 0 },
  odds_budget_charging: { tablesExist: true, dayRows: 1, charged: 1014, kvUsed: 1014 },
  vendor_watch_window_aligned: { logsSince: 1, judgedLogs: 1, refusal: '', verdictLines: 1, hasWindowLine: true, hasDiagnosticLines: true, hasKnownCi: true, seriesRow: 'found', seriesNumeric: true, seriesSourceD1: true },
  cfl_abort_repeat_loses_nothing: { artifacts: 2, repeats: 1, file: 'cfl-abort-experiment-20261110T120000Z.json', verdict: 'abort-loses-nothing', effective: 5, calls: 5, byDelta: 0, hitDelta: 5 },
  afl_round_in_season: { gamesInWindow: 6, expectedRound: 18, discoveredRound: 18 },
  afl_finals_tip_in_season: { finalsInWindow: 3, reference: 'found', expectedHome: 68.6, served: '68.60' },
  afl_regular_tip_in_season: { gamesInWindow: 6, reference: 'found', expectedHome: 62.49, served: '62.49' },
  squiggle_contact_set: { state: 'set', httpStatus: 200 },
  aflapi_contact_set: { state: 'set', httpStatus: 200 },
  uefa_history_written: { windows: [{ key: 'ucl_history', scored: 186 }, { key: 'uel_history', scored: 186 }, { key: 'uecl_history', scored: 150 }, { key: 'uecl_may_nov', scored: 57 }] },
  cfb_seeder_note: { sinceRows: 58, labelledRows: 5, labelledWithNote: 5 },
  late_deficit_served_live: { led: 2, ledNoStats: 2, ledNoStatsMissing: 0, lateDeficit: 2 },
  nba_oncourt_thresholds: { logsOnFile: 2, logsUsable: 2, incomplete: [], malformed: [], readings: 14, read: 14, inPlay: 14, logsAllReadable: true, teamReadings: 28, active5: 28, replayMatch: 28 },
  fifa_rankings_resolve: { http: 200, ok: true, rank: 1 },
  dead_hours_recap_catchup: { finals: 2, held: 0, inWindow: 2, late: 0, unjudged: 0 },
  nhl_gio_live_shape: { artifacts: 3, liveGames: 2, readable: 2, liveFile: 'fixture-nhl-gio-native-20261216T010000Z.json', guardNamesIt: true },
  d1_write_provenance: { everEntries: 9, controlEntries: 3, dashEntries: 1, windowHours: 48, gameDaysInWindow: 2, controlAttempted: true },
}
// EVERY REGISTERED VERDICT NEEDS A CLEAN PAYLOAD, not just the ones someone
// remembered. This loop iterated CAN_PASS rather than VERDICTS, so a verdict
// added without an entry here was silently exempt from the one check that says
// it can ever go green — the same shape as a `mustFailOn` nobody wrote, which
// the block above already refuses to allow.
for (const id of Object.keys(VERDICTS))
  check(`${id}: declares a clean payload`, Object.prototype.hasOwnProperty.call(CAN_PASS, id),
    'without one, "can this verdict ever say PASS" is never asked of it')
for (const [id, payload] of Object.entries(CAN_PASS)) {
  const out = typeof VERDICTS[id] === 'function' ? VERDICTS[id](payload) : 'NOT REGISTERED'
  check(`${id}: CAN reach PASS on a clean payload`, String(out).startsWith('PASS'),
    `returned ${JSON.stringify(out)} — a verdict that can never pass is permanently red and gets ignored`)
}

// ── vendor_watch_window_aligned: the file-reading half, driven with the REAL refusal log of 2026-11-01, the REAL log that has no verdict line (2026-09-19), and logs broken on purpose ──
// The verdict function above is pure; the payload builder is what reads text, and a parser that cannot tell a refusal from a verdict, or a verdict from one that lost its
// window line, would pass every payload the function is given. The refusal log is the one the watch really committed on 2026-11-01 (month-boundary); the judged log is the
// watch's own output format, lines copied from its self-test (scripts/watch-odds-daily-vs-vendor.mjs).
{
  const verdict = VERDICTS.vendor_watch_window_aligned
  const real = _readFileSync('outbox/odds-daily-vs-vendor-2026-11-01T0554.log', 'utf8')
  const noVerdict = _readFileSync('outbox/odds-daily-vs-vendor-2026-09-19T0220.log', 'utf8')
  const AT = '2026-11-02T05:40:00.000Z'
  const JUDGED = [`=== odds daily vs vendor  day=2026-11-01  utc=${AT} ===`, '  known CI spend              : 200   (1 run(s), 0 undated)',
    '  residual (window-aligned)   : -190   tolerance 169   <- the verdict', "  diagnostic, NOT the verdict : the UTC day's counter covers a different 24 hours than the window",
    '  residual against that       : -616   tolerance 169', '', '  verdict: we-overcharge-ourselves'].join('\n')
  const SERIES = [{ at: AT, ledger_month_used: 90, ledger_source: 'd1' }]
  const run = (logs, series = SERIES) => String(verdict(vendorWatchPayload(logs, series)))
  const L = (t, f = 'odds-daily-vs-vendor-2026-11-02T0540.log') => [{ f, t }]
  const ok = (name, got, want) => check(`vendor_watch_window_aligned: ${name}`, got === want, `got ${JSON.stringify(got)}`)
  const pend = (name, got, re) => check(`vendor_watch_window_aligned: ${name}`, re.test(got), `got ${JSON.stringify(got)}`)
  ok('no log since 2026-11-02 is PENDING', run([]).startsWith('PENDING'), true)
  pend('the REAL month-boundary refusal log is PENDING, with its reason', run(L(real)), /^PENDING.*month-boundary/)
  pend('the REAL log with no verdict line (a relay error) is PENDING, not FAIL', run(L(noVerdict)), /^PENDING.*no verdict line/)
  pend('a verdict this parser does not know is PENDING and names it', run(L('  verdict: unreadable')), /^PENDING.*unrecognised:unreadable/)
  // Every refusal state the watch can end in is PENDING with its own name: a state missing from the list would turn a transient refusal into a red run. The lists below are WRITTEN OUT,
  // not read from the module under test (a loop over the module's own list loses a dropped state along with its test), and each state is shown to be one the watch really emits.
  const WATCH_STATES = { refusals: ['month-boundary', 'no-data', 'counter-reset', 'window-drift', 'ledger-unreadable', 'ci-unreadable', 'ledger-went-backwards'], judged: ['tracks-the-bill', 'counter-under-counts', 'we-overcharge-ourselves'] }
  const watchSrc = _readFileSync('scripts/watch-odds-daily-vs-vendor.mjs', 'utf8')
  for (const state of [...WATCH_STATES.refusals, ...WATCH_STATES.judged]) ok(`"${state}" is a state the watch really emits (a quoted literal in its source)`, watchSrc.includes(`'${state}'`), true)
  ok('the module\'s refusal list is exactly the watch\'s refusal states', JSON.stringify([...VENDOR_WATCH_REFUSALS].sort()), JSON.stringify([...WATCH_STATES.refusals].sort()))
  ok('the module\'s judged list is exactly the watch\'s judged states', JSON.stringify([...VENDOR_WATCH_JUDGED].sort()), JSON.stringify([...WATCH_STATES.judged].sort()))
  for (const state of WATCH_STATES.refusals) pend(`the refusal "${state}" is PENDING and names itself`, run(L(`  verdict: ${state}`)), new RegExp(`^PENDING.*the newest says ${state};`))
  // Every judged verdict, with its lines, is PASS: the done condition is that the watch judged, not what it concluded.
  for (const state of WATCH_STATES.judged) ok(`a judged log ending "${state}" is PASS`, run(L(JUDGED.replace('we-overcharge-ourselves', state))), 'PASS')
  for (const state of WATCH_STATES.judged) ok(`a judged verdict "${state}" WITHOUT the window line is FAIL (a verdict without the lines Task 1 added)`, run(L(JUDGED.replace('residual (window-aligned)', 'residual').replace('we-overcharge-ourselves', state))).startsWith('FAIL'), true)
  ok('the FIRST judged log decides over a later refusal', run([...L(JUDGED, 'odds-daily-vs-vendor-2026-11-02T0540.log'), ...L(real, 'odds-daily-vs-vendor-2026-11-03T0540.log')]), 'PASS')
  ok('the FIRST judged log decides over a LATER judged log that is broken', run([...L(JUDGED, 'odds-daily-vs-vendor-2026-11-02T0540.log'), ...L(JUDGED.replace('known CI spend', 'ci'), 'odds-daily-vs-vendor-2026-11-03T0540.log')]), 'PASS')
  ok('a refusal before the first judged log does not decide', run([...L(real, 'odds-daily-vs-vendor-2026-11-02T0539.log'), ...L(JUDGED, 'odds-daily-vs-vendor-2026-11-03T0540.log')], SERIES), 'PASS')
  ok('a judged log WITHOUT the labelled diagnostic (the "NOT the verdict" half) is FAIL', run(L(JUDGED.replace('NOT the verdict', 'a number'))).startsWith('FAIL'), true)
  ok('a judged log WITHOUT the labelled diagnostic (the "residual against that" half) is FAIL', run(L(JUDGED.replace('residual against that', 'a second number'))).startsWith('FAIL'), true)
  ok('a judged log WITHOUT known CI spend is FAIL', run(L(JUDGED.replace('known CI spend', 'ci'))).startsWith('FAIL'), true)
  ok('two verdict lines are FAIL', run(L(JUDGED + '\n  verdict: tracks-the-bill')).startsWith('FAIL'), true)
  ok('a KV ledger stored by the judged run is FAIL', run(L(JUDGED), [{ at: AT, ledger_month_used: 90, ledger_source: 'kv-d1-unreadable' }]).startsWith('FAIL'), true)
  ok('a null ledger stored by the judged run is FAIL', run(L(JUDGED), [{ at: AT, ledger_month_used: null, ledger_source: 'd1' }]).startsWith('FAIL'), true)
  // The series half joins the judged run's OWN row, by the utc stamp in its header; a later run replaces the LAST row and must not change a verdict already reached.
  ok('a LATER run storing a KV ledger does not change the judged run\'s PASS', run(L(JUDGED), [...SERIES, { at: '2026-11-03T05:40:00.000Z', ledger_month_used: null, ledger_source: 'kv-d1-unreadable' }]), 'PASS')
  ok('a series with no row for the judged run is FAIL', run(L(JUDGED), [{ at: '2026-11-02T05:39:00.000Z', ledger_month_used: 90, ledger_source: 'd1' }]).startsWith('FAIL'), true)
  ok('a series whose oldest row is newer than the judged run (it aged out) is PENDING, not FAIL', run(L(JUDGED), [{ at: '2027-02-01T05:40:00.000Z', ledger_month_used: 90, ledger_source: 'd1' }]).startsWith('PENDING'), true)
  ok('a judged log with no utc stamp has no row to join and is FAIL', run(L(JUDGED.replace(/utc=\S+/, 'utc='))).startsWith('FAIL'), true)
  ok('a series file that is not an array is FAIL for a judged run, not a crash', run(L(JUDGED), {}).startsWith('FAIL'), true)
  const p = vendorWatchPayload([...L(real, 'a.log'), ...L(JUDGED, 'b.log'), ...L(JUDGED, 'c.log')], SERIES)
  ok('the coverage is the number of JUDGED logs and the log that decided, not every log', JSON.stringify([p.logsSince, p.judgedLogs, p.log]), JSON.stringify([3, 2, 'b.log']))
  // Which committed files check 8 reads: the watch's own name shape, dated 2026-11-02 or later, oldest first; everything else is not a log.
  const names = ['odds-daily-vs-vendor-2026-11-03T0540.log', 'odds-daily-vs-vendor-2026-11-01T0554.log', 'odds-daily-vs-vendor-series.json', 'odds-daily-vs-vendor-2026-11-02T0540.log.bak', 'xodds-daily-vs-vendor-2026-11-05T0540.log', 'odds-daily-vs-vendor-2026-11-02T0540.log', 'odds-daily-vs-vendor-2026-12-01T0000.log', 'odds-daily-vs-vendor-2026-11-02T054.log']
  ok('log-file selection: right shape, dated 2026-11-02 or later, sorted', JSON.stringify(vendorWatchLogFiles(names)), JSON.stringify(['odds-daily-vs-vendor-2026-11-02T0540.log', 'odds-daily-vs-vendor-2026-11-03T0540.log', 'odds-daily-vs-vendor-2026-12-01T0000.log']))
  ok('log-file selection: the real committed 2026-11-01 log is not "since 2026-11-02"', vendorWatchLogFiles(['odds-daily-vs-vendor-2026-11-01T0554.log']).length, 0)
}

// ── cfl_abort_repeat_loses_nothing: the file-reading half, driven with the REAL first artifact (2026-11-01, lossy, made before the fix) and with repeats broken on purpose ──
{
  const verdict = VERDICTS.cfl_abort_repeat_loses_nothing
  const real = JSON.parse(_readFileSync('outbox/cfl-abort-experiment-20261101T135557Z.json', 'utf8'))
  const REPEAT = { verdict: 'abort-loses-nothing', aborted_effective: 5, aborted_calls: 5, latency_samples_ms: [120, 110, 130], deltas: { aborted_phase: { by_site: 0, kept: 0, n: 5, hit: 5 } } }
  const run = (arts) => String(verdict(cflAbortRepeatPayload(arts)))
  const A = (a, f = 'cfl-abort-experiment-20261110T120000Z.json') => [{ f, a }]
  const ok = (name, got, want) => check(`cfl_abort_repeat_loses_nothing: ${name}`, got === want, `got ${JSON.stringify(got)}`)
  const pend = (name, got, re) => check(`cfl_abort_repeat_loses_nothing: ${name}`, re.test(got), `got ${JSON.stringify(got)}`)
  pend('no artifact at all is PENDING (waiting on the owner\'s approval)', run([]), /^PENDING.*fresh approval/)
  ok('the REAL first artifact (lossy, before the fix, no latency samples) is not a repeat: its verdict is not read as the fix failing', run(A(real, 'cfl-abort-experiment-20261101T135557Z.json')).startsWith('PENDING'), true)
  ok('a repeat that returns abort-loses-nothing with every call cut is PASS', run(A(REPEAT)), 'PASS')
  ok('...and with exactly the minimum of 3 cut calls', run(A({ ...REPEAT, aborted_effective: 3 })), 'PASS')
  ok('a repeat with fewer than 3 cut calls claiming abort-loses-nothing is FAIL', run(A({ ...REPEAT, aborted_effective: 2 })).startsWith('FAIL'), true)
  for (const v of ['abort-loses-refund-and-tally', 'abort-loses-refund-keeps-tally']) pend(`a repeat that returns ${v} is FAIL and says so (the fix does not hold)`, run(A({ ...REPEAT, verdict: v, deltas: { aborted_phase: { by_site: 6, kept: 0, n: 5, hit: 3 } } })), new RegExp(`^FAIL.*returned ${v}`))
  pend('an inconclusive repeat is PENDING, naming its verdict', run(A({ ...REPEAT, verdict: 'inconclusive:abort-not-effective' })), /^PENDING.*inconclusive:abort-not-effective/)
  ok('a verdict that contradicts its own deltas (by_site moved) is FAIL', run(A({ ...REPEAT, deltas: { aborted_phase: { by_site: 6, hit: 5 } } })).startsWith('FAIL'), true)
  ok('a verdict that contradicts its own deltas (tallies short) is FAIL', run(A({ ...REPEAT, deltas: { aborted_phase: { by_site: 0, hit: 4 } } })).startsWith('FAIL'), true)
  ok('a repeat with no deltas at all is FAIL, not a pass on absence', run(A({ ...REPEAT, deltas: undefined })).startsWith('FAIL'), true)
  ok('a repeat with no verdict string is FAIL', run(A({ ...REPEAT, verdict: undefined })).startsWith('FAIL'), true)
  ok('the NEWEST repeat decides: a lossy one after a passing one is FAIL', run([...A(REPEAT, 'cfl-abort-experiment-20261110T120000Z.json'), ...A({ ...REPEAT, verdict: 'abort-loses-refund-and-tally', deltas: { aborted_phase: { by_site: 6, hit: 4 } } }, 'cfl-abort-experiment-20261111T120000Z.json')]).startsWith('FAIL'), true)
  ok('...and a passing one after a lossy one is PASS', run([...A({ ...REPEAT, verdict: 'abort-loses-refund-and-tally', deltas: { aborted_phase: { by_site: 6, hit: 4 } } }, 'cfl-abort-experiment-20261110T120000Z.json'), ...A(REPEAT, 'cfl-abort-experiment-20261111T120000Z.json')]), 'PASS')
  const p = cflAbortRepeatPayload([...A(real, 'cfl-abort-experiment-20261101T135557Z.json'), ...A(REPEAT)])
  ok('the coverage is the number of repeats and the artifact that decided, not every artifact', JSON.stringify([p.artifacts, p.repeats, p.file]), JSON.stringify([2, 1, 'cfl-abort-experiment-20261110T120000Z.json']))
  ok('artifact selection: the experiment\'s own filename shape, sorted', JSON.stringify(cflAbortArtifactFiles(['cfl-abort-experiment-20261110T120000Z.json', 'cfl-abort-experiment-20261101T135557Z.json', 'cfl-abort-local-workerd-20261101.txt', 'cfl-abort-experiment-20261101T135557Z.json.bak', 'cfl-abort-experiment-2026.json'])), JSON.stringify(['cfl-abort-experiment-20261101T135557Z.json', 'cfl-abort-experiment-20261110T120000Z.json']))
}

// ── afl_finals_tip_in_season and afl_regular_tip_in_season: the branches the generic mustFailOn / CAN_PASS pair cannot see ──
// `Math.abs(Number(served) - expectedHome) > 0.005` is false for NaN, so a relay that served no number (a renamed or dropped field, a non-numeric value) PASSED. Each case below
// is a payload a real regression could produce, and the verdict must say FAIL or PENDING, never PASS.
for (const [id, countKey] of [['afl_finals_tip_in_season', 'finalsInWindow'], ['afl_regular_tip_in_season', 'gamesInWindow']]) {
  const v = VERDICTS[id]
  const base = { [countKey]: 3, reference: 'found', expectedHome: 68.6, served: '68.60' }
  const say = (o) => String(v({ ...base, ...o }))
  check(`${id}: the tip served as a string or a number, equal to the reference, is PASS`, say({}).startsWith('PASS') && say({ served: 68.6 }).startsWith('PASS'), say({}))
  for (const [what, served] of [['undefined (the field is gone)', undefined], ['NaN', NaN], ['text', 'abc'], ['an object', {}], ['an empty string', ''], ['blanks', '  ']])
    check(`${id}: a served value that is ${what} is FAIL, not PASS`, say({ served }).startsWith('FAIL'), say({ served }))
  check(`${id}: null served (the relay gave no tip) is FAIL`, say({ served: null }).startsWith('FAIL'), say({ served: null }))
  check(`${id}: a served tip that differs from the reference by more than 0.005 is FAIL, 0.004 is PASS`, say({ served: '68.61' }).startsWith('FAIL') && say({ served: '68.604' }).startsWith('PASS'), `${say({ served: '68.61' })} / ${say({ served: '68.604' })}`)
  for (const [what, o] of [['no game of the kind in the window', { [countKey]: 0 }], ['no reference found', { reference: 'none' }], ['a reference with no number', { expectedHome: null }], ['a reference that is NaN', { expectedHome: NaN }], ['the relay serving no journalism context', { served: 'absent' }]])
    check(`${id}: ${what} is PENDING, not PASS or FAIL`, say(o).startsWith('PENDING'), say(o))
}

// ── squiggle_contact_set: each state the relay can report, the header's mapping, and the executor block itself ──
{
  const v = VERDICTS.squiggle_contact_set
  for (const [state, want] of [['invalid', 'FAIL'], ['unrecognised', 'FAIL'], ['unset', 'PENDING'], [undefined, 'PENDING'], [null, 'PENDING']])
    check(`squiggle_contact_set: a state of ${JSON.stringify(state)} is ${want}`, String(v({ state, httpStatus: 200 })).startsWith(want), String(v({ state, httpStatus: 200 })))
  for (const [httpStatus, want] of [[200, 'PASS'], [403, 'FAIL'], [502, 'PENDING'], [503, 'PENDING'], [429, 'PENDING'], [404, 'PENDING'], [undefined, 'PENDING']])
    check(`squiggle_contact_set: a set contact whose own read answered ${httpStatus === undefined ? 'no status' : httpStatus} is ${want}`, String(v({ state: 'set', httpStatus })).startsWith(want), String(v({ state: 'set', httpStatus })))
  check('squiggle_contact_set: an unset contact with a 403 stays PENDING (the owner\'s step is not done: that is the news)', String(v({ state: 'unset', httpStatus: 403 })).startsWith('PENDING'), String(v({ state: 'unset', httpStatus: 403 })))
  check('squiggle_contact_set: nothing it says could carry an address (it never receives one)', !/[\w.+-]+@[\w-]+\.[\w.-]+/.test(['set', 'invalid', 'unrecognised', 'unset', null].map(state => v({ state })).join('\n')), '')
  // The header is mapped to a word before anything sees it: a present value outside the three words is 'unrecognised' (a broken contract), a missing one is null (not reported).
  const hdr = (value) => new Headers(value === undefined ? {} : { 'X-FIELD-Squiggle-Contact': value })
  for (const [raw, want] of [['set', 'set'], ['unset', 'unset'], ['invalid', 'invalid'], ['  set  ', 'set'], ['Set', 'unrecognised'], ['SET', 'unrecognised'], ['set, set', 'unrecognised'], ['', 'unrecognised'], ['true', 'unrecognised'], ['ops@example.invalid', 'unrecognised'], [undefined, null]])
    check(`squiggle_contact_set: the header ${JSON.stringify(raw)} reads as ${JSON.stringify(want)}`, squiggleContactStateOf(hdr(raw)) === want, JSON.stringify(squiggleContactStateOf(hdr(raw))))
  check('squiggle_contact_set: an address in the header is a FAIL that does not print it', (() => { const s = String(v({ state: squiggleContactStateOf(hdr('ops@example.invalid')) })); return s.startsWith('FAIL') && !s.includes('example.invalid') })(), '')
  // THE EXECUTOR: the real block of scripts/verify-staged-items.mjs run against a stubbed relay, because nothing else runs it before the daily workflow does. A wrong header name, a lost
  // import or a hard-coded state would otherwise leave every other gate green and show only in the first live run.
  const src = _readFileSync('scripts/verify-staged-items.mjs', 'utf8')
  const i0 = src.indexOf('// ── Check 14'), j0 = src.indexOf('// ── Check 15')
  check('squiggle_contact_set: the executor block is found', i0 > 0 && j0 > i0, `markers ${i0} ${j0}`)
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor
  const runBlock = async (respond) => {
    const checks = [], urls = []
    const realFetch = globalThis.fetch
    globalThis.fetch = async (u) => { urls.push(String(u)); return respond(String(u)) }
    try { await (new AsyncFunction('add', 'RELAY', 'UA', 'squiggleContactSet', 'squiggleContactStateOf', src.slice(i0, j0)))(c => checks.push(c), 'https://relay.invalid', 'ua', squiggleContactSet, squiggleContactStateOf) }
    finally { globalThis.fetch = realFetch }
    return { c: checks[0], n: checks.length, urls }
  }
  const resp = (value, status = 200) => async () => new Response('{}', { status, headers: value === undefined ? {} : { 'X-FIELD-Squiggle-Contact': value } })
  for (const [name, respond, status, state, rows] of [['set', resp('set'), 'PASS', 'set', 1], ['invalid', resp('invalid'), 'FAIL', 'invalid', 1], ['unset', resp('unset'), 'PENDING', 'unset', 1],
      ['no header', resp(undefined), 'PENDING', null, 0], ['a 403 that still reports set', resp('set', 403), 'FAIL', 'set', 1], ['a 502 that reports set', resp('set', 502), 'PENDING', 'set', 1], ['an address in the header', resp('ops@example.invalid'), 'FAIL', 'unrecognised', 1]]) {
    const { c, n } = await runBlock(respond)
    check(`squiggle_contact_set executor: ${name} -> ${status}, state ${JSON.stringify(state)}, ${rows} row(s), one check added`, n === 1 && c.id === 'squiggle_contact_set' && String(c.status).startsWith(status) && c.contact_state === state && c.qualifying_rows === rows, JSON.stringify(c))
  }
  const leak = await runBlock(resp('ops@example.invalid'))
  check('squiggle_contact_set executor: nothing it records (manifest row, status, coverage) carries an address from the header', !JSON.stringify(leak.c).includes('example.invalid'), JSON.stringify(leak.c))
  const down = await runBlock(async () => { throw new TypeError('network down') })
  check('squiggle_contact_set executor: a network failure is PENDING "could not read" with no rows', down.c.id === 'squiggle_contact_set' && /^PENDING — could not read: network down/.test(down.c.status) && down.c.qualifying_rows === 0, JSON.stringify(down.c))
  check('squiggle_contact_set executor: it reads the relay\'s /squiggle?q=teams, once', JSON.stringify((await runBlock(resp('set'))).urls) === JSON.stringify(['https://relay.invalid/squiggle?q=teams']), '')
}
// ── aflapi_contact_set: each state the relay can report, the header's mapping, and the executor block itself (the same four things as squiggle_contact_set above) ──
{
  const v = VERDICTS.aflapi_contact_set
  for (const [state, want] of [['invalid', 'FAIL'], ['unrecognised', 'FAIL'], ['unset', 'PENDING'], [undefined, 'PENDING'], [null, 'PENDING']])
    check(`aflapi_contact_set: a state of ${JSON.stringify(state)} is ${want}`, String(v({ state, httpStatus: 200 })).startsWith(want), String(v({ state, httpStatus: 200 })))
  for (const [httpStatus, want] of [[200, 'PASS'], [403, 'PENDING'], [502, 'PENDING'], [404, 'PENDING'], [undefined, 'PENDING']])
    check(`aflapi_contact_set: a set contact whose read answered ${httpStatus === undefined ? 'no status' : httpStatus} is ${want} (only a served board can pass)`, String(v({ state: 'set', httpStatus })).startsWith(want), String(v({ state: 'set', httpStatus })))
  check('aflapi_contact_set: an unset contact stays PENDING whatever the status (the owner\'s step is not done: that is the news)', [200, 403, 502].every(httpStatus => String(v({ state: 'unset', httpStatus })).startsWith('PENDING')), '')
  check('aflapi_contact_set: nothing it says could carry an address (it never receives one)', !/[\w.+-]+@[\w-]+\.[\w.-]+/.test(['set', 'invalid', 'unrecognised', 'unset', null].map(state => v({ state, httpStatus: 200 })).join('\n')), '')
  const hdr = (value) => new Headers(value === undefined ? {} : { 'X-FIELD-Aflapi-Contact': value })
  for (const [raw, want] of [['set', 'set'], ['unset', 'unset'], ['invalid', 'invalid'], ['  set  ', 'set'], ['Set', 'unrecognised'], ['SET', 'unrecognised'], ['set, set', 'unrecognised'], ['', 'unrecognised'], ['true', 'unrecognised'], ['ops@example.invalid', 'unrecognised'], [undefined, null]])
    check(`aflapi_contact_set: the header ${JSON.stringify(raw)} reads as ${JSON.stringify(want)}`, aflapiContactStateOf(hdr(raw)) === want, JSON.stringify(aflapiContactStateOf(hdr(raw))))
  check('aflapi_contact_set: an address in the header is a FAIL that does not print it', (() => { const s = String(v({ state: aflapiContactStateOf(hdr('ops@example.invalid')), httpStatus: 200 })); return s.startsWith('FAIL') && !s.includes('example.invalid') })(), '')
  check('aflapi_contact_set: the Squiggle header is not read as the aflapi one', aflapiContactStateOf(new Headers({ 'X-FIELD-Squiggle-Contact': 'set' })) === null, '')
  // THE EXECUTOR: the real block of scripts/verify-staged-items.mjs run against a stubbed relay (a wrong header name, a lost import or a hard-coded state would otherwise show only in the first live run).
  const src = _readFileSync('scripts/verify-staged-items.mjs', 'utf8')
  const i0 = src.indexOf('// ── Check 15'), j0 = src.indexOf('// ── Check 16')
  check('aflapi_contact_set: the executor block is found', i0 > 0 && j0 > i0, `markers ${i0} ${j0}`)
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor
  const runBlock = async (respond) => {
    const checks = [], urls = []
    const realFetch = globalThis.fetch
    globalThis.fetch = async (u) => { urls.push(String(u)); return respond(String(u)) }
    try { await (new AsyncFunction('add', 'RELAY', 'UA', 'aflapiContactSet', 'aflapiContactStateOf', src.slice(i0, j0)))(c => checks.push(c), 'https://relay.invalid', 'ua', aflapiContactSet, aflapiContactStateOf) }
    finally { globalThis.fetch = realFetch }
    return { c: checks[0], n: checks.length, urls }
  }
  const resp = (value, status = 200) => async () => new Response('{}', { status, headers: value === undefined ? {} : { 'X-FIELD-Aflapi-Contact': value } })
  for (const [name, respond, status, state, rows] of [['set', resp('set'), 'PASS', 'set', 1], ['invalid', resp('invalid'), 'FAIL', 'invalid', 1], ['unset', resp('unset'), 'PENDING', 'unset', 1],
      ['no header', resp(undefined), 'PENDING', null, 0], ['a 502 that reports set', resp('set', 502), 'PENDING', 'set', 1], ['an address in the header', resp('ops@example.invalid'), 'FAIL', 'unrecognised', 1]]) {
    const { c, n } = await runBlock(respond)
    check(`aflapi_contact_set executor: ${name} -> ${status}, state ${JSON.stringify(state)}, ${rows} row(s), one check added`, n === 1 && c.id === 'aflapi_contact_set' && String(c.status).startsWith(status) && c.contact_state === state && c.qualifying_rows === rows, JSON.stringify(c))
  }
  const leak = await runBlock(resp('ops@example.invalid'))
  check('aflapi_contact_set executor: nothing it records (manifest row, status, coverage) carries an address from the header', !JSON.stringify(leak.c).includes('example.invalid'), JSON.stringify(leak.c))
  const down = await runBlock(async () => { throw new TypeError('network down') })
  check('aflapi_contact_set executor: a network failure is PENDING "could not read" with no rows', down.c.id === 'aflapi_contact_set' && /^PENDING — could not read: network down/.test(down.c.status) && down.c.qualifying_rows === 0, JSON.stringify(down.c))
  check('aflapi_contact_set executor: it reads the relay\'s AFLW board on a fixed 2026 day, once', JSON.stringify((await runBlock(resp('set'))).urls) === JSON.stringify(['https://relay.invalid/v2/games?sport=aflw&date=2026-08-09']), '')
}

// ── uefa_history_written: the windows, each state the verdict can reach, and the executor block itself ──
{
  const v = VERDICTS.uefa_history_written
  const W = (a, b, c, d) => ({ windows: [{ key: 'ucl_history', scored: a }, { key: 'uel_history', scored: b }, { key: 'uecl_history', scored: c }, { key: 'uecl_may_nov', scored: d }] })
  // THE WINDOWS ARE THE MEASUREMENT: ESPN's completed counts from the dry runs of 2026-11-27 (186, 186, 150 for 2025-09-01 to 2026-04-30; 57 for the Conference League 2026-05-01 to 2026-11-25).
  // Pinned here so a constant that drifted (a typo, a window that moved past the cron's reach) is red, not a quiet change to what "written" means.
  check('uefa_history_written: the four windows are the ones the dry runs measured (label, dates, expected count)',
    JSON.stringify(UEFA_HISTORY_WINDOWS.map(w => [w.key, w.label, w.from, w.to, w.expected])) === JSON.stringify([
      ['ucl_history', 'UEFA Champions League', '2025-09-01', '2026-04-30', 186], ['uel_history', 'UEFA Europa League', '2025-09-01', '2026-04-30', 186],
      ['uecl_history', 'UEFA Europa Conference League', '2025-09-01', '2026-04-30', 150], ['uecl_may_nov', 'UEFA Europa Conference League', '2026-05-01', '2026-11-25', 57]]), JSON.stringify(UEFA_HISTORY_WINDOWS))
  check('uefa_history_written: no window reaches past 2026-11-25, so the cron never adds to one', UEFA_HISTORY_WINDOWS.every(w => w.to <= '2026-11-25'), '')
  check('uefa_history_written: the 522 history rows and the 524 the claim names add up (186+186+150 history; 55 of 57 May to November are archived, so 2 are to write)',
    UEFA_HISTORY_WINDOWS.filter(w => w.key.endsWith('_history')).reduce((s, w) => s + w.expected, 0) === 522 && UEFA_HISTORY_WINDOWS.find(w => w.key === 'uecl_may_nov').expected - 55 === 2, '')
  // The state read from the archive at 2026-11-27T19:24Z (outbox/archive-label-dates-2026-11-27T19-24-06-750Z.json): nothing in the history windows, 55 of 57 in the Conference May to November window.
  for (const [name, payload, want] of [
    ['the archive as read on 2026-11-27 (nothing written)', W(0, 0, 0, 55), 'PENDING'], ['all four windows empty', W(0, 0, 0, 0), 'PENDING'],
    ['one history window written, the rest not', W(186, 0, 0, 55), 'PARTIAL'], ['a history window half written', W(100, 0, 0, 55), 'PARTIAL'],
    ['all history written, the 2 May Conference rows not', W(186, 186, 150, 55), 'PARTIAL'], ['the May rows written and no history', W(0, 0, 0, 57), 'PENDING'],
    ['one row short in the first window', W(185, 186, 150, 57), 'PARTIAL'], ['one row short in the last window', W(186, 186, 150, 56), 'PARTIAL'],
    ['everything written', W(186, 186, 150, 57), 'PASS'],
    ['a duplicate in the first window', W(187, 186, 150, 57), 'FAIL'], ['a duplicate in the last window', W(186, 186, 150, 58), 'FAIL'], ['a duplicate while the rest is unwritten', W(187, 0, 0, 55), 'FAIL'],
    ['a count above the expected in one window, below in another', W(190, 100, 150, 57), 'FAIL'],
  ]) check(`uefa_history_written: ${name} is ${want}`, String(v(payload)).startsWith(want), String(v(payload)))
  const bad = [['a window missing', { windows: W(186, 186, 150, 57).windows.slice(0, 3) }], ['no windows', { windows: [] }], ['windows not an array', { windows: null }], ['an extra window', { windows: [...W(186, 186, 150, 57).windows, { key: 'x', scored: 1 }] }],
    ['a count that is NaN', W(186, 186, NaN, 57)], ['a count that is a string', W('186', 186, 150, 57)], ['a count that is negative', W(-1, 186, 150, 57)], ['a count that is null', W(186, null, 150, 57)],
    ['a count that is fractional', W(186.5, 186, 150, 57)], ['a wrong key', { windows: [{ key: 'ucl_history', scored: 186 }, { key: 'uel_history', scored: 186 }, { key: 'uecl_history', scored: 150 }, { key: 'uecl_other', scored: 57 }] }]]
  for (const [name, payload] of bad) check(`uefa_history_written: ${name} is FAIL (the contract is broken, nothing is judged), never PASS`, String(v(payload)).startsWith('FAIL'), String(v(payload)))
  check('uefa_history_written: the order the windows arrive in does not matter', String(v({ windows: W(186, 186, 150, 57).windows.reverse() })).startsWith('PASS'), '')
  check('uefa_history_written: PENDING names what it waits on (the owner\'s word) and the counts', /owner's word/.test(v(W(0, 0, 0, 55))) && /0 of 522/.test(v(W(0, 0, 0, 55))) && /uecl_may_nov 55\/57/.test(v(W(0, 0, 0, 55))), v(W(0, 0, 0, 55)))
  // THE EXECUTOR: the real block of scripts/verify-staged-items.mjs against a stubbed d1, because nothing else runs it before the daily workflow does.
  const src = _readFileSync('scripts/verify-staged-items.mjs', 'utf8')
  const i0 = src.indexOf('// ── Check 16'), j0 = src.indexOf('// ── Check 17')
  check('uefa_history_written: the executor block is found', i0 > 0 && j0 > i0, `markers ${i0} ${j0}`)
  check('uefa_history_written: the executor counts at least its 16 checks (EXPECTED_CHECKS is not below 16)', Number(/const EXPECTED_CHECKS = (\d+);/.exec(src)?.[1]) >= 16, '')
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor
  const runBlock = async (d1) => {
    const checks = []
    await (new AsyncFunction('add', 'd1', 'UEFA_HISTORY_WINDOWS', 'uefaHistoryWritten', src.slice(i0, j0)))(c => checks.push(c), d1, UEFA_HISTORY_WINDOWS, VERDICTS.uefa_history_written)
    return { c: checks[0], n: checks.length }
  }
  // A stub that answers by the window the params name, and records every statement it was sent.
  const stub = (table) => { const calls = []; const d1 = async (sql, params = []) => { calls.push({ sql, params }); const w = UEFA_HISTORY_WINDOWS.find(x => x.label === params[0] && x.from === params[1] && x.to === params[2]); const r = w ? table[w.key] : null; return r === null || r === undefined ? [] : [r] }; return { d1, calls } }
  const T = (a, b, c, d, rows = null) => ({ ucl_history: { n: rows ?? a, scored: a }, uel_history: { n: rows ?? b, scored: b }, uecl_history: { n: rows ?? c, scored: c }, uecl_may_nov: { n: rows ?? d, scored: d } })
  for (const [name, table, status, rows] of [['nothing written', T(0, 0, 0, 55), 'PENDING', 55], ['everything written', T(186, 186, 150, 57), 'PASS', 579], ['a duplicate', T(187, 186, 150, 57), 'FAIL', 580],
      ['rows with no score are not archived: 4 extra unscored rows do not break a complete write', T(186, 186, 150, 57, 190), 'PASS', 579]]) {
    const { d1 } = stub(table)
    const { c, n } = await runBlock(d1)
    check(`uefa_history_written executor: ${name} -> ${status}, ${rows} qualifying row(s), one check added`, n === 1 && c.id === 'uefa_history_written' && String(c.status).startsWith(status) && c.qualifying_rows === rows && c.windows.length === 4, JSON.stringify(c))
  }
  const sent = stub(T(0, 0, 0, 55)); await runBlock(sent.d1)
  check('uefa_history_written executor: it sends one statement per window, four in all', sent.calls.length === 4, String(sent.calls.length))
  check('uefa_history_written executor: every statement reads BOTH game tables', sent.calls.every(c => /FROM regular_season_games/.test(c.sql) && /FROM postseason_games/.test(c.sql)), sent.calls[0].sql)
  check('uefa_history_written executor: every statement counts scored rows (COUNT(home_score)) in both tables', sent.calls.every(c => (c.sql.match(/COUNT\(home_score\)/g) || []).length === 2), sent.calls[0].sql)
  check('uefa_history_written executor: the label is matched exactly (=, never LIKE) so the Qualifying labels are not counted', sent.calls.every(c => /sport = \?1/.test(c.sql) && !/LIKE/i.test(c.sql)), sent.calls[0].sql)
  check('uefa_history_written executor: the label and both dates are bound parameters, never spliced into the statement',
    sent.calls.every((c, i) => JSON.stringify(c.params) === JSON.stringify([UEFA_HISTORY_WINDOWS[i].label, UEFA_HISTORY_WINDOWS[i].from, UEFA_HISTORY_WINDOWS[i].to]) && !c.sql.includes('UEFA') && !/\d{4}-\d{2}-\d{2}/.test(c.sql)), JSON.stringify(sent.calls[0]))
  check('uefa_history_written executor: it never writes (every statement is a SELECT)', sent.calls.every(c => /^\s*SELECT /i.test(c.sql) && !/\b(INSERT|UPDATE|DELETE|DROP|ALTER|REPLACE)\b/i.test(c.sql)), sent.calls[0].sql)
  const down = await runBlock(async () => { throw new Error('HTTP 503: relay down') })
  check('uefa_history_written executor: a failed read is PENDING "could not read" with no rows', down.c.id === 'uefa_history_written' && /^PENDING — could not read: HTTP 503/.test(down.c.status) && down.c.qualifying_rows === 0, JSON.stringify(down.c))
  const empty = await runBlock(async () => [])
  check('uefa_history_written executor: a read that returns no row at all is FAIL (a count that is not a count), never PASS', String(empty.c.status).startsWith('FAIL'), JSON.stringify(empty.c))
}

// ── cfb_seeder_note: the days, each state the verdict can reach, and the executor block itself ──
{
  const v = VERDICTS.cfb_seeder_note ?? (() => 'NOT REGISTERED')
  check('cfb_seeder_note: the verdict is registered in VERDICTS, so the executor and the claim resolve to the same decision', typeof VERDICTS.cfb_seeder_note === 'function', '')
  check('cfb_seeder_note: the labelled days are the three the 2026-12-03 probe read (2026-12-05, 2026-12-12, 2026-12-19), ascending',
    JSON.stringify(CFB_NOTE_LABELLED_DAYS) === JSON.stringify(['2026-12-05', '2026-12-12', '2026-12-19']), JSON.stringify(CFB_NOTE_LABELLED_DAYS))
  const P = (s, l, w) => ({ sinceRows: s, labelledRows: l, labelledWithNote: w })
  for (const [name, payload, want] of [
    ['nothing created since the deploy', P(0, 0, 0), 'PENDING'], ['53 rows on an ordinary Saturday, none on a labelled day', P(53, 0, 0), 'PENDING'],
    ['a labelled day created with every row noted', P(58, 5, 5), 'PASS'], ['a labelled day created with 1 of 2 noted (ESPN labels one of the two on 2026-12-12)', P(5, 2, 1), 'PASS'],
    ['labelled-day rows created and none noted', P(5, 5, 0), 'FAIL'], ['an ordinary Saturday beside a labelled day with no note', P(58, 5, 0), 'FAIL'],
  ]) check(`cfb_seeder_note: ${name} is ${want}`, String(v(payload)).startsWith(want), String(v(payload)))
  const bad = [['a count that is NaN', P(5, NaN, 0)], ['a count that is a string', P('5', 5, 5)], ['a count that is negative', P(5, 5, -1)], ['a count that is null', P(5, null, 0)], ['a count that is fractional', P(5.5, 5, 5)],
    ['labelled rows above the rows created', P(3, 5, 5)], ['noted rows above the labelled rows', P(9, 5, 6)], ['no counts at all', {}]]
  for (const [name, payload] of bad) check(`cfb_seeder_note: ${name} is FAIL (nothing is judged), never PASS`, String(v(payload)).startsWith('FAIL'), String(v(payload)))
  check('cfb_seeder_note: PENDING names the first labelled day, and the ordinary-Saturday PENDING says nothing is proved', /2026-12-05/.test(v(P(0, 0, 0))) && /nothing is proved/.test(v(P(53, 0, 0))), v(P(0, 0, 0)) + ' | ' + v(P(53, 0, 0)))
  // THE EXECUTOR: the real block of scripts/verify-staged-items.mjs against a stubbed d1.
  const src = _readFileSync('scripts/verify-staged-items.mjs', 'utf8')
  const i0 = src.indexOf('// ── Check 17'), j0 = src.indexOf('// ── Check 18')
  check('cfb_seeder_note: the executor block is found', i0 > 0 && j0 > i0, `markers ${i0} ${j0}`)
  check('cfb_seeder_note: the executor says how many checks there are (22)', /const EXPECTED_CHECKS = 22;/.test(src), '')
  const baseline = /const T_CFB_NOTE_DEPLOY\s*=\s*'([^']+)'/.exec(src)?.[1]
  check('cfb_seeder_note: the baseline is the completion time of deploy run 47180009690, the first deploy carrying commit 9c7b4d1 (2026-12-03 19:31:56)', baseline === '2026-12-03 19:31:56', String(baseline))
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor
  const runBlock = async (d1) => {
    const checks = []
    await (new AsyncFunction('add', 'd1', 'CFB_NOTE_LABELLED_DAYS', 'cfbSeederNote', 'T_CFB_NOTE_DEPLOY', src.slice(i0, j0)))(c => checks.push(c), d1, CFB_NOTE_LABELLED_DAYS, VERDICTS.cfb_seeder_note, baseline)
    return { c: checks[0], n: checks.length }
  }
  const stub = (row) => { const calls = []; const d1 = async (sql, params = []) => { calls.push({ sql, params }); return row === null ? [] : [row] }; return { d1, calls } }
  const R = (s, l, w) => ({ since_rows: s, labelled_rows: l, labelled_with_note: w })
  for (const [name, row, status, rows] of [['nothing created since the deploy', R(0, 0, 0), 'PENDING', 0], ['53 rows, none on a labelled day', R(53, 0, 0), 'PENDING', 53],
      ['a labelled day, every row noted', R(58, 5, 5), 'PASS', 58], ['labelled-day rows and no note', R(5, 5, 0), 'FAIL', 5],
      ['SQLite SUM over no rows is NULL and is read as 0, not as a missing count', R(0, null, null), 'PENDING', 0]]) {
    const { d1 } = stub(row)
    const { c, n } = await runBlock(d1)
    check(`cfb_seeder_note executor: ${name} -> ${status}, ${rows} qualifying row(s), one check added`, n === 1 && c.id === 'cfb_seeder_note' && String(c.status).startsWith(status) && c.qualifying_rows === rows, JSON.stringify(c))
  }
  const sent = stub(R(0, 0, 0)); await runBlock(sent.d1)
  const call = sent.calls[0] ?? { sql: '', params: [] }
  check('cfb_seeder_note executor: exactly one statement is sent', sent.calls.length === 1, String(sent.calls.length))
  check('cfb_seeder_note executor: it reads regular_season_games and nothing else (CFB has no postseason_games row)', /FROM regular_season_games/.test(call.sql) && !/postseason_games/.test(call.sql), call.sql)
  check('cfb_seeder_note executor: the sport is matched exactly (= ?1, never LIKE) and only rows created after the baseline count (created_at > ?5)', /sport = \?1/.test(call.sql) && !/LIKE/i.test(call.sql) && /created_at > \?5/.test(call.sql), call.sql)
  check('cfb_seeder_note executor: the sport, the three days and the baseline are bound parameters, in order, and nothing is spliced into the statement',
    JSON.stringify(call.params) === JSON.stringify(['CFB', ...CFB_NOTE_LABELLED_DAYS, baseline]) && !call.sql.includes('CFB') && !/\d{4}-\d{2}-\d{2}/.test(call.sql), JSON.stringify(call))
  check('cfb_seeder_note executor: the labelled count and the noted count both test the day, and the noted count tests the note itself (not NULL, not empty)',
    (call.sql.match(/date IN \(\?2, \?3, \?4\)/g) || []).length === 2 && /note IS NOT NULL AND note <> ''/.test(call.sql), call.sql)
  check('cfb_seeder_note executor: it never writes (the statement is a SELECT)', /^\s*SELECT /i.test(call.sql) && !/\b(INSERT|UPDATE|DELETE|DROP|ALTER|REPLACE)\b/i.test(call.sql), call.sql)
  const down = await runBlock(async () => { throw new Error('HTTP 503: relay down') })
  check('cfb_seeder_note executor: a failed read is PENDING "could not read" with no rows', down.c.id === 'cfb_seeder_note' && /^PENDING — could not read: HTTP 503/.test(down.c.status) && down.c.qualifying_rows === 0, JSON.stringify(down.c))
  const empty = await runBlock(async () => [])
  check('cfb_seeder_note executor: a read that returns no row at all is FAIL (a count that is not a count), never PASS', String(empty.c.status).startsWith('FAIL'), JSON.stringify(empty.c))
}

// ── late_deficit_served_live: the sport keys, each state the verdict can reach, and the executor block itself, driven by a stubbed relay ──
// docs/CC-CMD-2026-10-14-push-cron-gambit-path.md, Task 3. The verdict is pure; the executor decides which games count (live, past minute 60, scores unequal) and where the counts come from.
{
  const v = VERDICTS.late_deficit_served_live ?? (() => 'NOT REGISTERED')
  check('late_deficit_served_live: the verdict is registered in VERDICTS, so the executor and the claim resolve to the same decision', typeof VERDICTS.late_deficit_served_live === 'function', '')
  check('late_deficit_served_live: the sport keys are the four the claim checked (epl, mls, eflchamp, ucl), in that order',
    JSON.stringify(LATE_DEFICIT_SPORTS) === JSON.stringify(['epl', 'mls', 'eflchamp', 'ucl']), JSON.stringify(LATE_DEFICIT_SPORTS))
  const P = (led, ledNoStats, ledNoStatsMissing, lateDeficit) => ({ led, ledNoStats, ledNoStatsMissing, lateDeficit })
  for (const [name, payload, want] of [
    ['no led live game is PENDING', P(0, 0, 0, 0), 'PENDING'],
    ['a led game carrying late_deficit, no miss, is PASS', P(1, 1, 0, 1), 'PASS'],
    ['a led game carrying only another crunch condition is PENDING, nothing about late_deficit is proved', P(1, 1, 0, 0), 'PENDING'],
    ['a miss beside a hit is FAIL (a hit elsewhere does not excuse it)', P(2, 2, 1, 1), 'FAIL'],
    ['a miss alone is FAIL', P(1, 1, 1, 0), 'FAIL'],
    ['a led game with shots data and no crunch is not a miss (the claim is about games with none)', P(1, 0, 0, 0), 'PENDING'],
  ]) check(`late_deficit_served_live: ${name}`, String(v(payload)).startsWith(want), String(v(payload)))
  const bad = [['a count that is NaN', P(NaN, 0, 0, 0)], ['a negative count', P(1, 1, -1, 0)], ['a fractional count', P(1.5, 0, 0, 0)], ['a missing count', { led: 1, ledNoStats: 1, ledNoStatsMissing: 0 }],
    ['ledNoStats above led', P(1, 2, 0, 0)], ['ledNoStatsMissing above ledNoStats', P(2, 1, 2, 0)], ['lateDeficit above led', P(1, 1, 0, 2)]]
  // The message is asserted too: a contradicting payload such as ledNoStatsMissing > ledNoStats would otherwise be FAIL by the miss branch anyway, and the guard against it could be deleted unseen.
  for (const [name, payload] of bad) check(`late_deficit_served_live: ${name} is FAIL as a malformed payload (nothing is judged), never PASS`, String(v(payload)).startsWith('FAIL') && /not read as counts/.test(String(v(payload))), String(v(payload)))
  // THE EXECUTOR: the real block of scripts/verify-staged-items.mjs against a stubbed get().
  const src = _readFileSync('scripts/verify-staged-items.mjs', 'utf8')
  const i0 = src.indexOf('// ── Check 18'), j0 = src.indexOf('// ── Check 19')
  check('late_deficit_served_live: the executor block is found, after check 17 and before check 19', i0 > src.indexOf('// ── Check 17') && j0 > i0, `markers ${i0} ${j0}`)
  check('late_deficit_served_live: the executor says how many checks there are (22)', /const EXPECTED_CHECKS = 22;/.test(src), '')
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor
  const runBlock = async (get) => {
    const checks = []
    await (new AsyncFunction('add', 'get', 'LATE_DEFICIT_SPORTS', 'lateDeficitServed', src.slice(i0, j0)))(c => checks.push(c), get, LATE_DEFICIT_SPORTS, VERDICTS.late_deficit_served_live)
    return { c: checks[0], n: checks.length }
  }
  const G = (o = {}) => ({ id: 'g1', state: 'live', home: { score: 1 }, away: { score: 0 }, situation: { elapsed: 70, hasStats: false }, ...o })
  const board = (byKey) => { const paths = []; const get = async (path) => { paths.push(path); const key = /sport=([a-z]+)/.exec(path)?.[1]; return { sport: key, games: byKey[key] ?? [] } }; return { get, paths } }
  const cases = [
    ['four empty boards', {}, 'PENDING', 0],
    ['a led live game after 60 carrying late_deficit', { epl: [G({ _crunch: 'late_deficit' })] }, 'PASS', 1],
    ['the same game with no _crunch', { epl: [G()] }, 'FAIL', 1],
    ['the same game with only man_advantage', { ucl: [G({ _crunch: 'man_advantage' })] }, 'PENDING', 1],
    ['a level live game after 60 (not led)', { epl: [G({ home: { score: 1 }, away: { score: 1 } })] }, 'PENDING', 0],
    ['a led live game at exactly minute 60 (the rule is above 60)', { epl: [G({ situation: { elapsed: 60, hasStats: false } })] }, 'PENDING', 0],
    ['a led live game at minute 61', { epl: [G({ situation: { elapsed: 61, hasStats: false } })] }, 'FAIL', 1],
    ['a led game that is final', { epl: [G({ state: 'final' })] }, 'PENDING', 0],
    ['a led game that is still pregame', { epl: [G({ state: 'pre', situation: null })] }, 'PENDING', 0],
    ['a led live game whose scores are not numbers', { epl: [G({ home: { score: null }, away: { score: 0 } })] }, 'PENDING', 0],
    ['a led live game with shots data and no _crunch (outside the claim)', { mls: [G({ situation: { elapsed: 70, hasStats: true } })] }, 'PENDING', 1],
    ['a hit on eflchamp and a miss on mls', { eflchamp: [G({ id: 'a', _crunch: 'late_deficit' })], mls: [G({ id: 'b' })] }, 'FAIL', 2],
  ]
  for (const [name, byKey, status, rows] of cases) {
    const { get } = board(byKey)
    const { c, n } = await runBlock(get)
    check(`late_deficit_served_live executor: ${name} -> ${status}, ${rows} qualifying row(s), one check added`, n === 1 && c.id === 'late_deficit_served_live' && String(c.status).startsWith(status) && c.qualifying_rows === rows, JSON.stringify(c))
  }
  const seen = board({}); await runBlock(seen.get)
  check('late_deficit_served_live executor: it reads /v2/games once per sport key, in order, and nothing else',
    JSON.stringify(seen.paths) === JSON.stringify(LATE_DEFICIT_SPORTS.map(k => `/v2/games?sport=${k}`)), JSON.stringify(seen.paths))
  const ev = await runBlock(board({ epl: [G({ id: 'x9', _crunch: 'late_deficit' })] }).get)
  check('late_deficit_served_live executor: the evidence names the game, its minute, its score and its crunch',
    ev.c.led_games?.length === 1 && ev.c.led_games[0].id === 'x9' && ev.c.led_games[0].elapsed === 70 && ev.c.led_games[0].score === '1-0' && ev.c.led_games[0].crunch === 'late_deficit' && ev.c.led_games[0].sport === 'epl', JSON.stringify(ev.c.led_games))
  const down = await runBlock(async () => { throw new Error('HTTP 503 on /v2/games?sport=epl') })
  check('late_deficit_served_live executor: a failed read is PENDING "could not read" with no rows', down.c.id === 'late_deficit_served_live' && /^PENDING — could not read: HTTP 503/.test(down.c.status) && down.c.qualifying_rows === 0, JSON.stringify(down.c))
  const noArray = await runBlock(async (path) => ({ sport: 'epl', error: 'x' }))
  check('late_deficit_served_live executor: an answer with no games array is PENDING "could not read", never PASS and never an empty board', /^PENDING — could not read: .*no games array/.test(noArray.c.status), JSON.stringify(noArray.c))
}
// ── nba_oncourt_thresholds: the declared thresholds, the producer's REAL text, and the executor block itself, driven against a real directory ──
// docs/CC-CMD-2026-10-25-nba-boxscore-path-cdn-403.md, "PROBE RESULTS AND PLAN 2026-12-08", section 6: U0 to U2 were declared before any live reading. The verdict is pure; the parser is what reads the producer's text,
// and a parser written from a description of that text can match a format that does not exist (this file's own header: the staged-claim scanner that matched an invented convention). So it is driven with the two logs
// the REAL probe wrote (scripts/fixtures/nba-live-log-a-clean.txt and -b-mixed.txt), made by field-laboratory outbox/nba-live-log-fixtures-2026-12-08.mjs, which runs the probe's own `--mode live` against a local relay
// serving DESIGNED summaries (the client's real final, flipped to in play): the TEXT is the producer's, the games are not ESPN's, and nothing here is evidence for U0 to U2. Then with edits of them that break ONE
// line each, every edit asserted to apply exactly once and every expectation naming its own reason, so removing one invariant cannot be hidden by a neighbouring one.
{
  const verdictFn = VERDICTS.nba_oncourt_thresholds ?? (() => 'NOT REGISTERED')
  // A verdict that THROWS on a payload is a failed check with a line that names this verdict, not a crash of this file (a crash is BROKE to the mutation harness, not CAUGHT).
  const v = (payload) => { try { return String(verdictFn(payload)) } catch (e) { return `THREW: ${e.message}` } }
  check('nba_oncourt_thresholds: the verdict is registered in VERDICTS, so the executor and the claim resolve to the same decision', typeof VERDICTS.nba_oncourt_thresholds === 'function', '')
  check('nba_oncourt_thresholds: the thresholds are the ones section 6 declared on 2026-12-08 (U0 at least 10 in-play readings, U2 at least 3/4)',
    NBA_LIVE_U0_MIN_IN_PLAY === 10 && JSON.stringify(NBA_LIVE_U2_MIN_SHARE) === '[3,4]', `${NBA_LIVE_U0_MIN_IN_PLAY} ${JSON.stringify(NBA_LIVE_U2_MIN_SHARE)}`)
  check('nba_oncourt_thresholds: the log floor is a probe stamp at or after the plan date (2026-12-08), so no live log of the plan is skipped', /^\d{8}T\d{6}Z$/.test(NBA_LIVE_LOGS_FROM) && NBA_LIVE_LOGS_FROM >= '20261208T000000Z', NBA_LIVE_LOGS_FROM)
  const same = (x, y) => JSON.stringify(x) === JSON.stringify(y)
  const P = (o = {}) => ({ logsOnFile: 2, logsUsable: 2, incomplete: [], malformed: [], readings: 14, read: 14, inPlay: 14, logsAllReadable: true, teamReadings: 28, active5: 28, replayMatch: 28, ...o })
  const Z = { logsOnFile: 0, logsUsable: 0, readings: 0, read: 0, inPlay: 0, teamReadings: 0, active5: 0, replayMatch: 0 }
  for (const [name, payload, want, re] of [
    ['a clean pair of finished logs (14 in play, 28 of 28 with five active, 28 of 28 replays)', P(), 'PASS', null],
    ['exactly 10 in-play readings is enough (U0 is "at least 10")', P({ readings: 10, read: 10, inPlay: 10, teamReadings: 20, active5: 20, replayMatch: 20 }), 'PASS', null],
    ['9 in-play readings is not enough, and U0 gates U1: nothing is concluded even with a miss', P({ readings: 9, read: 9, inPlay: 9, teamReadings: 18, active5: 17, replayMatch: 18 }), 'PENDING', /U0 not met: 9 in-play/],
    ['U0 counts in-play readings, not readings: 14 readable of which 9 in play', P({ inPlay: 9, active5: 27 }), 'PENDING', /U0 not met: 9 in-play/],
    ['no log on file', P(Z), 'PENDING', /no finished live log/],
    ['logs on file and none finished', P({ ...Z, logsOnFile: 2, incomplete: ['a.txt', 'b.txt'] }), 'PENDING', /no finished live log.*a\.txt, b\.txt/],
    ['a log with an unreadable reading: nothing is concluded although the rest would pass', P({ readings: 15, logsAllReadable: false }), 'PENDING', /not 200 and readable/],
    ['an unreadable reading and a U1 miss: still nothing concluded (U0 gates U1)', P({ readings: 15, logsAllReadable: false, active5: 20 }), 'PENDING', /not 200 and readable/],
    ['an unfinished log beside finished passing ones does not block them, and is named', P({ logsOnFile: 3, incomplete: ['c.txt'] }), 'PASS', /1 unfinished and not counted: c\.txt/],
    ['U1: one team-reading in 28 with four active:true', P({ active5: 27 }), 'FAIL', /U1 fails: 1 of 28/],
    ['U2: exactly 75 % (21 of 28) holds', P({ replayMatch: 21 }), 'PASS', /75 %/],
    ['U2: 20 of 28 (71.4 %) fails', P({ replayMatch: 20 }), 'FAIL', /U2 fails: L3 is 71\.4 %/],
    ['U1 and U2 both failing names both', P({ active5: 26, replayMatch: 10 }), 'FAIL', /U1 fails: 2 of 28.*U2 fails/],
    ['a malformed log is FAIL even when every count is clean', P({ malformed: ['x.txt: L2 x0'] }), 'FAIL', /x\.txt: L2 x0.*contract/],
  ]) check(`nba_oncourt_thresholds: ${name} -> ${want}`, String(v(payload)).startsWith(want) && (!re || re.test(String(v(payload)))), String(v(payload)))
  const { replayMatch: _gone, ...noReplay } = P()
  for (const [name, payload] of [['a count that is NaN', P({ inPlay: NaN })], ['a negative count', P({ inPlay: -1 })], ['a fractional count', P({ readings: 14.5 })], ['a missing count', noReplay],
    ['inPlay above read', P({ inPlay: 15 })], ['read above readings', P({ readings: 13 })], ['teamReadings not twice read', P({ teamReadings: 27, active5: 27, replayMatch: 27 })],
    ['active5 above teamReadings', P({ active5: 29 })], ['replayMatch above teamReadings', P({ replayMatch: 29 })], ['logsUsable above logsOnFile', P({ logsUsable: 3 })],
    ['incomplete not a list', P({ incomplete: 'a.txt' })], ['malformed not a list', P({ malformed: null })], ['logsAllReadable not a boolean', P({ logsAllReadable: 1 })], ['no payload at all', undefined]])
    check(`nba_oncourt_thresholds: ${name} is FAIL as a payload that is not counts (nothing is judged), never PASS`, String(v(payload)).startsWith('FAIL') && /not read as counts/.test(String(v(payload))), String(v(payload)))

  // THE PRODUCER'S TEXT, from the two real logs.
  const A = _readFileSync('scripts/fixtures/nba-live-log-a-clean.txt', 'utf8')
  const B = _readFileSync('scripts/fixtures/nba-live-log-b-mixed.txt', 'utf8')
  const edit = (text, from, to) => { const k = text.split(from).length - 1; if (k !== 1) throw new Error(`fixture edit anchor matched ${k} times (expected 1): ${from}`); return text.replace(from, () => to) }
  const line = (text, start) => text.split('\n').find((l) => l.startsWith(start))
  const WANT_A = { state: 'ok', inPlay: 12, readings: 12, read: 12, active5: 24, teamReadings: 24, replayMatch: 24 }
  const WANT_B = { state: 'ok', inPlay: 4, readings: 8, read: 4, active5: 6, teamReadings: 8, replayMatch: 2 }
  check('nba_oncourt_thresholds parser: the real clean log reads as 12 in play of 12, L2 24 of 24, L3 24 of 24', same(parseNbaLiveLog(A), WANT_A), JSON.stringify(parseNbaLiveLog(A)))
  check('nba_oncourt_thresholds parser: the real mixed log reads as 4 in play of 8 readings (4 readable), L2 6 of 8, L3 2 of 8', same(parseNbaLiveLog(B), WANT_B), JSON.stringify(parseNbaLiveLog(B)))
  const cut = A.slice(0, A.indexOf('\n## live counts'))
  check('nba_oncourt_thresholds parser: the file as the probe leaves it after a sample (no counts section yet) is incomplete, not malformed', parseNbaLiveLog(cut).state === 'incomplete' && cut.length > 500, JSON.stringify(parseNbaLiveLog(cut)))
  check('nba_oncourt_thresholds parser: an empty file is incomplete', parseNbaLiveLog('').state === 'incomplete', '')
  check('nba_oncourt_thresholds parser: a CRLF copy of the real log reads the same', same(parseNbaLiveLog(A.replace(/\n/g, '\r\n')), WANT_A), JSON.stringify(parseNbaLiveLog(A.replace(/\n/g, '\r\n'))))
  // A carriage return is a line end to the regexes' multiline anchors, and it is not removed first: a log whose lines are separated by bare \r reads as the log it is (a strip would turn it into
  // "incomplete", a run that did not finish, which is named and not counted), and a \r inside a count line ends that line, so the line is not found rather than repaired.
  check('nba_oncourt_thresholds parser: a copy of the clean log with bare carriage returns between its lines reads the same (never "incomplete")', same(parseNbaLiveLog(A.replace(/\n/g, '\r')), WANT_A), JSON.stringify(parseNbaLiveLog(A.replace(/\n/g, '\r'))))
  check('nba_oncourt_thresholds parser: a copy of the mixed log with bare carriage returns between its lines reads the same', same(parseNbaLiveLog(B.replace(/\n/g, '\r')), WANT_B), JSON.stringify(parseNbaLiveLog(B.replace(/\n/g, '\r'))))
  check('nba_oncourt_thresholds parser: a carriage return inside L1 ends the line, so L1 is not found and the log is malformed, not repaired',
    (() => { const r = parseNbaLiveLog(edit(A, '12 of 12 readings', '12 of\r 12 readings')); return r.state === 'malformed' && /L1 x0/.test(String(r.why)) })(), JSON.stringify(parseNbaLiveLog(edit(A, '12 of 12 readings', '12 of\r 12 readings'))))
  const L2 = line(A, 'L2 '), L3 = line(A, 'L3 '), L4 = line(A, 'L4 '), L5 = line(A, 'L5 '), COV = line(A, 'coverage:')
  for (const [name, text, re] of [
    ['L3 worded differently (a producer that changed its text must be red, not read as "no data")', edit(A, 'L3 replay of Substitution plays equals active', 'L3 replay equals active'), /L3 x0/],
    ['L2 printed twice', edit(A, L2, `${L2}\n${L2}`), /L2 x2/],
    ['the coverage line removed', edit(A, `${COV}\n`, ''), /coverage x0/],
    ['the counts header removed and its lines kept', edit(A, '## live counts\n', ''), /without the "## live counts" header/],
    ['the coverage line saying 13 readings against L1\'s 12', edit(A, '12 summary readings', '13 summary readings'), /coverage line disagrees/],
    ['the coverage line saying 25 team-readings against L2\'s 24', edit(A, '24 team-readings; one runner', '25 team-readings; one runner'), /coverage line disagrees/],
    ['L1 readable above its readings', edit(A, '(200 and readable: 12)', '(200 and readable: 13)'), /L1 is not in-play <= readable <= readings/],
    ['L1 in play above its readable count', edit(A, 'in play: 12 of 12 readings', 'in play: 13 of 12 readings'), /L1 is not in-play <= readable <= readings/],
    ['L2, L3 and L4 all counting 25 team-readings for 12 readable readings', edit(edit(edit(edit(A, L2, L2.replace('24 of 24', '24 of 25')), L3, L3.replace('24 of 24', '24 of 25')), L4, L4.replace('24 of 24', '24 of 25')), '24 team-readings; one runner', '25 team-readings; one runner'), /L2 denominator is not two team-readings per readable reading/],
    ['L3 with a denominator unlike L2\'s', edit(A, L3, L3.replace('24 of 24', '24 of 26')), /L2, L3 and L4 disagree on their denominator/],
    ['L4 with a denominator unlike L2\'s', edit(A, L4, L4.replace('24 of 24', '24 of 26')), /L2, L3 and L4 disagree on their denominator/],
    ['L5 with a denominator that is not the readable count', edit(A, L5, L5.replace('12 of 12', '11 of 11')), /L5 denominator is not L1's readable count/],
    ['L2 numerator above its denominator', edit(A, L2, L2.replace('24 of 24', '25 of 24')), /a numerator is above its denominator/],
    ['L3 numerator above its denominator', edit(A, L3, L3.replace('24 of 24', '25 of 24')), /a numerator is above its denominator/],
    ['L4 numerator above its denominator', edit(A, L4, L4.replace('24 of 24', '25 of 24')), /a numerator is above its denominator/],
    ['L5 numerator above its denominator', edit(A, L5, L5.replace('12 of 12', '13 of 12')), /a numerator is above its denominator/],
    ['a number beyond a safe integer', edit(A, L2, L2.replace('24 of 24', '99999999999999999999 of 24')), /not a safe integer/],
  ]) { const r = parseNbaLiveLog(text); check(`nba_oncourt_thresholds parser: ${name} is malformed with its own reason`, r.state === 'malformed' && re.test(String(r.why)), JSON.stringify(r)) }

  // THE PAYLOAD from the logs, and the verdict on what the real parser reads.
  const pay = (...logs) => nbaLivePayload(logs.map(([f, t]) => ({ f, t })))
  const pA = pay(['a.txt', A]), pB = pay(['b.txt', B]), pAB = pay(['a.txt', A], ['b.txt', B])
  const row = (p) => [p.logsOnFile, p.logsUsable, p.readings, p.read, p.inPlay, p.teamReadings, p.active5, p.replayMatch, p.logsAllReadable]
  check('nba_oncourt_thresholds payload: the clean log alone sums to its own counts, every reading readable', same(row(pA), [1, 1, 12, 12, 12, 24, 24, 24, true]), JSON.stringify(row(pA)))
  check('nba_oncourt_thresholds payload: two logs are summed, and the one with unreadable readings makes logsAllReadable false', same(row(pAB), [2, 2, 20, 16, 16, 32, 30, 26, false]), JSON.stringify(row(pAB)))
  const pAC = pay(['a.txt', A], ['c.txt', cut])
  check('nba_oncourt_thresholds payload: an unfinished log is named and not counted', same(row(pAC), [2, 1, 12, 12, 12, 24, 24, 24, true]) && same(pAC.incomplete, ['c.txt']) && pAC.malformed.length === 0, JSON.stringify(pAC))
  const pAD = pay(['a.txt', A], ['d.txt', edit(A, 'L3 replay of Substitution plays equals active', 'L3 replay equals active')])
  check('nba_oncourt_thresholds payload: a malformed log is named with its file and its reason, and is not counted', same(row(pAD), [2, 1, 12, 12, 12, 24, 24, 24, true]) && pAD.malformed.length === 1 && /^d\.txt: .*L3 x0/.test(pAD.malformed[0]) && pAD.incomplete.length === 0, JSON.stringify(pAD))
  check('nba_oncourt_thresholds end to end: the real clean log alone is PASS', v(pA).startsWith('PASS') && /12 in play of 12 readings/.test(v(pA)), v(pA))
  check('nba_oncourt_thresholds end to end: the real mixed log alone is PENDING (it holds readings that were not readable)', v(pB).startsWith('PENDING') && /not 200 and readable/.test(v(pB)), v(pB))
  check('nba_oncourt_thresholds end to end: a malformed log beside the clean one is FAIL, whatever the clean one says', v(pAD).startsWith('FAIL') && /contract/.test(v(pAD)), v(pAD))
  check('nba_oncourt_thresholds end to end: the clean log with 23 of 24 team-readings at five active is FAIL on U1 (an edit of the real log, counts kept consistent)',
    (() => { const o = v(pay(['a.txt', edit(A, L2, L2.replace('24 of 24', '23 of 24'))])); return o.startsWith('FAIL') && /U1 fails: 1 of 24/.test(o) })(), '')
  check('nba_oncourt_thresholds end to end: the clean log with L3 at 18 of 24 (exactly 75 %) is PASS and at 17 of 24 (70.8 %) is FAIL on U2',
    (() => { const ok = v(pay(['a.txt', edit(A, L3, L3.replace('24 of 24', '18 of 24'))])), no = v(pay(['a.txt', edit(A, L3, L3.replace('24 of 24', '17 of 24'))])); return ok.startsWith('PASS') && no.startsWith('FAIL') && /U2 fails: L3 is 70\.8 %/.test(no) })(), '')

  // WHICH FILES. The probe's own filename shape, at or after the floor; the finals logs, the probe source and look-alikes are not logs.
  const stamp = (s) => `nba-espn-box-probe-live-${s}.txt`
  const NAMES = [stamp('20261209T024005Z'), stamp('20261209T002005Z'), stamp('20261208T000000Z'), stamp('20261207T235959Z'), 'nba-espn-box-probe-finals-20261208T154303Z.txt', 'nba-espn-box-probe-2026-12-08.mjs',
    `${stamp('20261209T002005Z')}.bak`, 'nba-espn-box-probe-live-2026120900200Z.txt', `x${stamp('20261209T002005Z')}`]
  check('nba_oncourt_thresholds files: only the probe\'s live-log shape at or after the floor, oldest first (a stamp one second before it, the finals log, the probe source and look-alikes are out)',
    same(nbaLiveLogFiles(NAMES), [stamp('20261208T000000Z'), stamp('20261209T002005Z'), stamp('20261209T024005Z')]), JSON.stringify(nbaLiveLogFiles(NAMES)))

  // THE TERMINAL STATE, pure: nbaOncourtTerminal(p, served) (task R2 of the 2026-12-09 entry of the CC-CMD). The thresholds FAIL (U0 held, U1 or U2 failed) is section 6's decision to retire, and a log is never deleted, so that FAIL
  // would read every day for good; the retire is read from the client's served page, never set by a constant. The eight names, the sizes and the real lines below are WRITTEN OUT here, not read from the module under test:
  // a loop over the module's own list loses a dropped name along with its test.
  const EIGHT = ['buildNBAOncourtContext', 'homeOncourt', 'awayOncourt', 'homeStintPM', 'awayStintPM', 'homeStintNet', 'awayStintNet', 'stintLabel']
  // THE REAL LINES: the 28 lines of the client's index.html at jubilant-bassoon 7e392f7c (the commit just before the retire) that hold any of the eight, byte-identical to `grep -a -E 'a|b|...' index.html` over that file
  // (cmp, 2026-12-09). The counts below are what field-laboratory's runner printed for that WHOLE file (served-page-names run 48251398891, control column): 4 6 6 7 7 5 5 3 = 43. The lines keep the real code's own shapes
  // (calls, object keys, a function head, a template, non-ASCII text), which a designed page does not. NOT covered by this fixture: the served build's own text (the bundle is not minified, so the names survive it,
  // scripts/build-bundle.mjs `minify: false`; the laboratory's run read 0 on the served page itself).
  const FIX = _readFileSync('scripts/fixtures/nba-oncourt-prior-source-lines.txt', 'utf8')
  const REAL_COUNTS = { buildNBAOncourtContext: 4, homeOncourt: 6, awayOncourt: 6, homeStintPM: 7, awayStintPM: 7, homeStintNet: 5, awayStintNet: 5, stintLabel: 3 }
  const ZERO = Object.fromEntries(EIGHT.map((n) => [n, 0]))
  check('nba_oncourt_thresholds terminal names: the eight identifiers are the CC-CMD\'s, in its order (written out here, not read from the module)', same(NBA_RETIRED_NAMES, EIGHT), JSON.stringify(NBA_RETIRED_NAMES))
  check('nba_oncourt_thresholds terminal names: none is inside another, so counting each and summing is the count of the alternation the runner used', EIGHT.every((a) => EIGHT.every((b) => a === b || !b.includes(a))), '')
  check('nba_oncourt_thresholds terminal counts: the 28 real lines count as the runner counted the whole file (4 6 6 7 7 5 5 3, 43 in all)', same(countRetiredNames(FIX), REAL_COUNTS) && FIX.trimEnd().split('\n').length === 28 && Object.values(countRetiredNames(FIX)).reduce((s, x) => s + x, 0) === 43, JSON.stringify(countRetiredNames(FIX)))
  check('nba_oncourt_thresholds terminal counts: a page with none of them counts zero for each, in any other case or as a bare "oncourt" or "stint" too (the CC-CMD\'s list is the contract), and so does an empty string',
    same(countRetiredNames('<title>FIELD</title> homeoncourt HOMEONCOURT oncourt stint Stint stintlabel buildNbaOncourtContext'), ZERO) && same(countRetiredNames(''), ZERO), JSON.stringify(countRetiredNames('homeoncourt')))
  check('nba_oncourt_thresholds terminal counts: every occurrence counts, inside a longer identifier too (as grep -o does), each under its own name only', same(countRetiredNames('xhomeOncourtY homeOncourt;homeOncourt'), { ...ZERO, homeOncourt: 3 }), JSON.stringify(countRetiredNames('xhomeOncourtY homeOncourt;homeOncourt')))
  check('nba_oncourt_thresholds terminal counts: a body that was not read as text is an error, never a count of zero', [undefined, null, 5, {}, ['homeOncourt'], Buffer.from('x'), { split: () => ['a', 'b'] }, new String('homeOncourt')].every((x) => { try { countRetiredNames(x); return false } catch (e) { return e instanceof TypeError } }), '')
  const sm = (text, o = {}) => summarizeServedPage({ http: 200, bytes: 2146595, text, ...o })
  const PG = (extra = '') => `<!doctype html><title>FIELD — scores</title>\nconst SW_VERSION = "2026-12-09c";\n${extra}`
  check('nba_oncourt_thresholds terminal summary: a page titled FIELD with an SW_VERSION reads as such, the status and the bytes kept as given, and the eight counted', same(sm(PG()), { http: 200, bytes: 2146595, titled: true, sw: '2026-12-09c', counts: ZERO }), JSON.stringify(sm(PG())))
  check('nba_oncourt_thresholds terminal summary: SW_VERSION is read in both quote forms and the FIRST one is kept, as the laboratory\'s workflow reads it (head -1)', sm("const SW_VERSION = '2026-12-09c';\nSW_VERSION = '2026-01-01a'").sw === '2026-12-09c' && sm('SW_VERSION = "2026-12-10"').sw === '2026-12-10', '')
  check('nba_oncourt_thresholds terminal summary: a page not titled FIELD is not titled, and a page with no SW_VERSION has sw null', sm('<title>Error 1015</title> SW_VERSION = "2026-12-09c"').titled === false && sm('<title>FIELD</title> SW_VERSIONS = "2026-12-09c"').sw === null, '')
  check('nba_oncourt_thresholds terminal summary: a body that was not read as text is { error } with nothing else, never counts of zero', (() => { const r = summarizeServedPage({ http: 200, bytes: 5, text: undefined }); return same(Object.keys(r), ['error']) && typeof r.error === 'string' })(), '')
  const PR = P({ active5: 27 }) // U0 holds (14 in play of 14) and U1 fails (27 of 28): the thresholds' own FAIL, the one state the terminal state is entered from
  const GOOD = { http: 200, bytes: 2146595, titled: true, sw: '2026-12-09c', counts: ZERO }
  const t = (p, s) => { try { return String(nbaOncourtTerminal(p, s)) } catch (e) { return `THREW: ${e.message}` } }
  const baseOf = (p) => String(nbaOncourtThresholds(p))
  check('nba_oncourt_thresholds terminal: the registered verdict IS the terminal one, so the claim and the executor decide with the same function', VERDICTS.nba_oncourt_thresholds === nbaOncourtTerminal, '')
  check('nba_oncourt_thresholds terminal: only the FAIL where U0 held (U1 or U2 failing) is the retire state; PENDING, PASS and the FAILs for logs that cannot be read as counts are not',
    nbaOncourtRetirable(baseOf(PR)) && nbaOncourtRetirable(baseOf(P({ replayMatch: 20 }))) && nbaOncourtRetirable(baseOf(P({ active5: 26, replayMatch: 10 })))
    && !nbaOncourtRetirable(baseOf(P())) && !nbaOncourtRetirable(baseOf(P({ inPlay: 9, active5: 27 }))) && !nbaOncourtRetirable(baseOf(P(Z))) && !nbaOncourtRetirable(baseOf(P({ malformed: ['x.txt: L2 x0'] }))) && !nbaOncourtRetirable(baseOf(P({ inPlay: NaN }))) && !nbaOncourtRetirable(baseOf(undefined))
    && NBA_ONCOURT_RETIRABLE === 'FAIL — U0 holds (' && baseOf(PR).startsWith(NBA_ONCOURT_RETIRABLE), baseOf(PR))
  for (const [name, p, s, want, yes, no] of [
    ['U0 held, U1 failed, and the served page names none of the eight', PR, GOOD, 'PASS — retired: U0 holds (',
      [/U1 fails: 1 of 28 team-readings do not have five active:true; the served page \(HTTP 200, 2146595 bytes, SW_VERSION 2026-12-09c\) names 0 of the 8 retired identifiers \(buildNBAOncourtContext, homeOncourt, awayOncourt, homeStintPM, awayStintPM, homeStintNet, awayStintNet, stintLabel\)\. Covers one read of the served page from one runner, case-sensitive; NOT covered: a page held by a browser or a service worker, the client's own parse of the summary$/], [/Section 6 decides it/, /NOT confirmed/, /FAIL/]],
    ['U0 held, U2 failed (L3 20 of 28), and the served page names none', P({ replayMatch: 20 }), GOOD, 'PASS — retired: U0 holds (', [/U2 fails: L3 is 71\.4 %, below 75 %; the served page/], [/U1 fails/]],
    ['U0 held, U1 and U2 both failed, and the served page names none: both are kept in the line', P({ active5: 26, replayMatch: 10 }), GOOD, 'PASS — retired: U0 holds (', [/U1 fails: 2 of 28.*U2 fails/], []],
    ['the served page names all eight, as the 28 real lines do', PR, { ...GOOD, counts: REAL_COUNTS }, 'FAIL — U0 holds (',
      [/the retire was decided and the served page still names 8 of the 8 retired identifiers \(buildNBAOncourtContext x4, homeOncourt x6, awayOncourt x6, homeStintPM x7, awayStintPM x7, homeStintNet x5, awayStintNet x5, stintLabel x3; HTTP 200, 2146595 bytes, SW_VERSION 2026-12-09c\): it was undone or never served$/], [/Section 6 decides it/, /PASS/]],
  ]) { const out = t(p, s); check(`nba_oncourt_thresholds terminal: ${name} -> ${want.split(' ')[0]}`, out.startsWith(want) && yes.every((re) => re.test(out)) && no.every((re) => !re.test(out)), out) }
  for (const n of EIGHT) {
    const out = t(PR, { ...GOOD, counts: { ...ZERO, [n]: 1 } })
    check(`nba_oncourt_thresholds terminal: the served page naming only ${n}, once, is FAIL and names it (and no other)`, out.startsWith('FAIL — U0 holds (') && out.includes(`still names 1 of the 8 retired identifiers (${n} x1; HTTP 200, 2146595 bytes, SW_VERSION 2026-12-09c)`), out)
  }
  // The states the terminal state does not touch: the thresholds' own text, character for character, whatever the page says and whether or not one was read.
  for (const [name, p] of [['a clean pair of finished logs (PASS)', P()], ['9 in play (PENDING, U0 not met)', P({ inPlay: 9, active5: 27 })], ['no finished log (PENDING)', P({ ...Z, logsOnFile: 2, incomplete: ['a.txt', 'b.txt'] })],
    ['an unreadable reading (PENDING)', P({ readings: 15, logsAllReadable: false })], ['a malformed log (FAIL, the contract between probe and verdict)', P({ malformed: ['x.txt: L2 x0'] })], ['counts that are not counts (FAIL)', P({ inPlay: NaN })], ['no payload at all', undefined]])
    for (const [pn, s] of [['a page naming none', GOOD], ['a page naming all eight', { ...GOOD, counts: REAL_COUNTS }], ['no page', undefined], ['a failed read', { error: 'terminated' }]])
      check(`nba_oncourt_thresholds terminal untouched: ${name} reads exactly as the thresholds read it, given ${pn}`, t(p, s) === baseOf(p) && !/retired|NOT confirmed/.test(t(p, s)), t(p, s))
  // When the page is not (or not demonstrably) read, the thresholds' FAIL stays, text first, and the reason follows. Never PASS, never PENDING.
  const NOTCONF = /— and the retire is NOT confirmed: /
  const bad = (counts) => ({ ...GOOD, counts })
  const { stintLabel: _s, ...ZERO_SEVEN } = ZERO
  for (const [name, s, re] of [
    ['no page given (undefined)', undefined, /the served page was not read$/], ['no page given (null)', null, /the served page was not read$/],
    ['an empty object, which is not a read', {}, /not the app's page \(HTTP undefined, undefined bytes against a floor of 1000000/], ['a read that failed', { error: 'terminated' }, /the served page could not be read \(terminated\)$/],
    ['HTTP 404 on an otherwise good page', { ...GOOD, http: 404 }, /HTTP 404, 2146595 bytes/], ['HTTP 503', { ...GOOD, http: 503 }, /HTTP 503/], ['HTTP 301', { ...GOOD, http: 301 }, /HTTP 301/],
    ['HTTP given as the string "200"', { ...GOOD, http: '200' }, /HTTP 200, 2146595 bytes/],
    ['999999 bytes, one under the floor', { ...GOOD, bytes: 999999 }, /999999 bytes against a floor of 1000000/], ['0 bytes', { ...GOOD, bytes: 0 }, /0 bytes/], ['bytes as a string', { ...GOOD, bytes: '2146595' }, /2146595 bytes/],
    ['bytes NaN', { ...GOOD, bytes: NaN }, /NaN bytes/], ['bytes missing', { ...GOOD, bytes: undefined }, /undefined bytes/], ['a page not titled FIELD', { ...GOOD, titled: false }, /<title>FIELD present: false/],
    ['titled as a truthy non-boolean', { ...GOOD, titled: 1 }, /<title>FIELD present: 1/], ['no SW_VERSION (null)', { ...GOOD, sw: null }, /SW_VERSION: null/], ['SW_VERSION as a number', { ...GOOD, sw: 20261209 }, /SW_VERSION: 20261209/],
    ['no counts', bad(undefined), /the eight counts were not read as counts/], ['counts null', bad(null), /not read as counts/], ['counts a string', bad('0'), /not read as counts/], ['counts an empty object (no name has a count)', bad({}), /not read as counts/],
    ['seven of the eight counts (stintLabel missing)', bad(ZERO_SEVEN), /not read as counts/], ['a NaN count', bad({ ...ZERO, homeOncourt: NaN }), /not read as counts/], ['a negative count', bad({ ...ZERO, homeOncourt: -1 }), /not read as counts/],
    ['a fractional count', bad({ ...ZERO, homeOncourt: 0.5 }), /not read as counts/], ['a count given as the string "0"', bad({ ...ZERO, stintLabel: '0' }), /not read as counts/], ['an infinite count', bad({ ...ZERO, awayOncourt: Infinity }), /not read as counts/], ['a count beyond a safe integer', bad({ ...ZERO, awayOncourt: 1e300 }), /not read as counts/],
  ]) { const out = t(PR, s); check(`nba_oncourt_thresholds terminal: ${name} -> the thresholds' FAIL stays with the reason, never PASS and never PENDING`, out.startsWith(baseOf(PR)) && NOTCONF.test(out) && re.test(out) && !out.includes('PASS') && !out.startsWith('PENDING'), out) }
  // Exactly one way to PASS: of the 2^5 = 32 combinations of a status, a size, a title, an SW_VERSION and a count, only the clean one is PASS, and the floor is inclusive.
  const combos = []
  for (const http of [200, 404]) for (const bytes of [999999, 1000000]) for (const titled of [true, false]) for (const sw of ['2026-12-09c', null]) for (const counts of [ZERO, { ...ZERO, stintLabel: 1 }]) combos.push({ http, bytes, titled, sw, counts })
  const passes = combos.filter((s) => t(PR, s).startsWith('PASS'))
  check('nba_oncourt_thresholds terminal: of the 32 combinations of status, size, title, SW_VERSION and counts, exactly one is PASS (200, 1000000 bytes, titled, with an SW_VERSION, zero names), and the floor is inclusive',
    combos.length === 32 && passes.length === 1 && same(passes[0], { http: 200, bytes: 1000000, titled: true, sw: '2026-12-09c', counts: ZERO }), JSON.stringify(passes))

  // THE EXECUTOR: the real block of scripts/verify-staged-items.mjs against a real directory, the way staged-verification.yml lays the laboratory out (lab/outbox/).
  const src = _readFileSync('scripts/verify-staged-items.mjs', 'utf8')
  const i0 = src.indexOf('// ── Check 19'), j0 = src.indexOf('// ── Check 20')
  check('nba_oncourt_thresholds executor: the block is found, after check 18 and before the summary', i0 > src.indexOf('// ── Check 18') && j0 > i0, `markers ${i0} ${j0}`)
  check('nba_oncourt_thresholds executor: the executor says how many checks there are (22)', /const EXPECTED_CHECKS = 22;/.test(src), '')
  check('nba_oncourt_thresholds executor: the laboratory is read from LAB_DIR, which defaults to lab (the path the workflow checks it out to)', /const LAB_DIR = process\.env\.LAB_DIR \|\| 'lab';/.test(src), '')
  check('nba_oncourt_thresholds executor: the block only reads (no write, append or remove)', i0 > 0 && !/writeFileSync|appendFileSync|rmSync|unlinkSync|renameSync/.test(src.slice(i0, j0)), '')
  // THE NAMES THE BLOCK USES MUST BE THE VERIFIER'S OWN. The block below runs with its dependencies handed in by name, so a name missing from the verifier's import line would not show in those runs: on the runner it
  // would be a ReferenceError inside the block's try, read as "PENDING — could not read". So the import line and the module constant the block uses are read from the source.
  const importLine = /import \{([^}]*)\} from '\.\/staged-verdicts\.mjs';/.exec(src)
  const imported = importLine ? importLine[1].split(',').map((x) => x.trim()).filter(Boolean) : []
  for (const nm of ['nbaOncourtThresholds', 'nbaOncourtTerminal', 'nbaOncourtRetirable', 'summarizeServedPage', 'nbaLivePayload', 'nbaLiveLogFiles', 'NBA_LIVE_LOGS_FROM'])
    check(`nba_oncourt_thresholds executor: ${nm} is imported from ./staged-verdicts.mjs by the verifier itself (the block's tests hand it in, so only the import line shows the real file has it)`, imported.includes(nm), JSON.stringify(imported))
  check('nba_oncourt_thresholds executor: UA is a module constant of the verifier (the block uses it, and the tests hand one in)', /^const UA = '/m.test(src), '')
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor
  // `UA` and `fetch` are parameters of the block's function, so the block reads whatever this file hands it and never the network (the real-HTTP row below hands it a fetch that goes to a local server). Every call
  // to `fetch` is recorded. A state that must not read the page is given a fetch that throws, and the count of calls is asserted as well, so a read that is attempted and swallowed is still seen.
  const TEST_UA = 'staged-verdicts-check/1'
  const FETCH_NEVER = async () => { throw new Error('the served page must not be read in this state') }
  const runBlock = async (dir, spy = { dirs: [], files: [] }, fetchImpl = FETCH_NEVER) => {
    const checks = []
    spy.fetches = []
    const rd = (p) => { spy.dirs.push(p); return _readdirSync(p) }
    const rf = (p, enc) => { spy.files.push(p); return _readFileSync(p, enc) }
    const ft = (url, init) => { spy.fetches.push({ url, init }); return fetchImpl(url, init) }
    await (new AsyncFunction('add', 'readdirSync', 'readFileSync', 'LAB_DIR', 'UA', 'fetch', 'nbaLiveLogFiles', 'nbaLivePayload', 'nbaOncourtThresholds', 'nbaOncourtTerminal', 'nbaOncourtRetirable', 'summarizeServedPage', 'NBA_LIVE_LOGS_FROM', src.slice(i0, j0)))(c => checks.push(c), rd, rf, dir, TEST_UA, ft, nbaLiveLogFiles, nbaLivePayload, nbaOncourtThresholds, nbaOncourtTerminal, nbaOncourtRetirable, summarizeServedPage, NBA_LIVE_LOGS_FROM)
    return { c: checks[0], n: checks.length, spy }
  }
  const lab = (files) => { const d = mkdtempSync(join(tmpdir(), 'nba-lab-')); mkdirSync(join(d, 'outbox')); for (const [f, t] of Object.entries(files)) writeFileSync(join(d, 'outbox', f), t); return d }
  const N1 = stamp('20261209T002005Z'), N2 = stamp('20261209T024005Z'), OLD = stamp('20261207T235959Z')
  const NOISE = { 'nba-espn-box-probe-finals-20261208T154303Z.txt': 'P1 HOLDS\n', 'nba-espn-box-probe-2026-12-08.mjs': '// the probe\n' }
  const dirs = []
  const mk = (files) => { const d = lab({ ...NOISE, ...files }); dirs.push(d); return d }
  try {
    for (const [name, files, status, rows, extra] of [
      ['the clean log and the mixed log, with the finals log and the probe source beside them', { [N1]: A, [N2]: B }, 'PENDING', 16, (c) => same(c.logs, [N1, N2]) && c.logsUsable === 2 && c.logs_from === NBA_LIVE_LOGS_FROM],
      ['the clean log alone', { [N1]: A }, 'PASS', 12, (c) => same(c.logs, [N1])],
      ['an empty outbox', {}, 'PENDING', 0, (c) => /no finished live log/.test(c.status) && c.logsOnFile === 0],
      ['only an unfinished log', { [N1]: cut }, 'PENDING', 0, (c) => same(c.incomplete, [N1])],
      ['a live log whose L3 line was reworded', { [N1]: edit(A, 'L3 replay of Substitution plays equals active', 'L3 replay equals active') }, 'FAIL', 0, (c) => c.malformed.length === 1],
      ['an old broken log below the floor beside the clean one: the floor skips it', { [OLD]: 'L1 garbage\n## live counts\n', [N1]: A }, 'PASS', 12, (c) => same(c.logs, [N1])],
    ]) {
      const { c, n, spy: sp } = await runBlock(mk(files))
      check(`nba_oncourt_thresholds executor: ${name} -> ${status}, ${rows} qualifying row(s), one check added, no page read`, n === 1 && c.id === 'nba_oncourt_thresholds' && String(c.status).startsWith(status) && c.qualifying_rows === rows && extra(c)
        && sp.fetches.length === 0 && c.served_page === null && c.served_url === 'https://jubilant-bassoon.jeffunglesbee.workers.dev/' && /the served page was not read \(the thresholds are not at the retire state\)/.test(c.coverage), JSON.stringify(c))
    }

    // THE TERMINAL STATE through the executor: the one state in which the page is read. RET is the real clean log with one team-reading short of five active (23 of 24): U0 holds (12 in play of 12) and U1 fails,
    // the thresholds' own FAIL. The pages are designed (a title, an SW_VERSION, a body over the floor with a three-byte character in it, so that bytes and characters differ) or are the 28 real lines; the sizes are written out.
    const RET = edit(A, L2, L2.replace('24 of 24', '23 of 24'))
    const PAGE = (names = '') => `<!doctype html><html><head><title>FIELD — scores</title></head><body><script>\nconst SW_VERSION = "2026-12-09c";\n${names}\n// ← ${'x'.repeat(1100000)}\n</script></body></html>\n`
    const BODY0 = PAGE(), BODY43 = PAGE(FIX)
    const answer = (body, status = 200) => async () => new Response(body, { status })
    // A block that THROWS (a mutated executor) is a failed row with its own line, not a crash of this file: a crash is BROKE to the mutation harness, not CAUGHT.
    const retire = async (fetchImpl) => { try { return await runBlock(mk({ [N1]: RET }), undefined, fetchImpl) } catch (e) { return { c: { id: 'nba_oncourt_thresholds', status: `THREW: ${e.message}`, qualifying_rows: -1 }, n: -1, spy: { fetches: [], dirs: [], files: [] } } } }
    const CLIENT = 'https://jubilant-bassoon.jeffunglesbee.workers.dev/'
    {
      const r = await retire(answer(BODY0)), f = r.spy.fetches[0]
      check('nba_oncourt_thresholds executor: U0 held, U1 failed and the served page names none of the eight -> PASS — retired, the page read once from the client\'s URL with the client\'s headers and a timeout, the evidence kept',
        r.n === 1 && String(r.c.status).startsWith('PASS — retired: U0 holds (') && r.spy.fetches.length === 1 && f?.url === CLIENT && r.c.served_url === CLIENT && f?.init?.headers?.['User-Agent'] === TEST_UA && f?.init?.signal instanceof AbortSignal && !f.init.signal.aborted
        && r.c.served_page?.http === 200 && r.c.served_page?.bytes === Buffer.byteLength(BODY0) && r.c.served_page?.bytes !== BODY0.length && r.c.served_page?.titled === true && r.c.served_page?.sw === '2026-12-09c' && same(r.c.served_page?.counts, ZERO)
        && r.c.qualifying_rows === 12 && r.c.id === 'nba_oncourt_thresholds' && /the served page https:\/\/jubilant-bassoon\.jeffunglesbee\.workers\.dev\/ was read once from this runner \(the thresholds are at the retire state\)/.test(r.c.coverage), JSON.stringify(r.c))
      const r2 = await retire(answer(BODY43))
      check('nba_oncourt_thresholds executor: the served page naming the eight (the 28 real lines, 43 occurrences) -> FAIL with each count, the thresholds\' finding first, and the counts kept as evidence',
        r2.n === 1 && String(r2.c.status).startsWith('FAIL — U0 holds (') && /still names 8 of the 8 retired identifiers \(buildNBAOncourtContext x4, homeOncourt x6, awayOncourt x6, homeStintPM x7, awayStintPM x7, homeStintNet x5, awayStintNet x5, stintLabel x3; HTTP 200, \d+ bytes, SW_VERSION 2026-12-09c\)/.test(r2.c.status)
        && same(r2.c.served_page?.counts, REAL_COUNTS) && r2.c.served_page?.bytes === Buffer.byteLength(BODY43), JSON.stringify(r2.c))
    }
    for (const [name, impl, re] of [
      ['the read throws (fetch failed)', async () => { throw new TypeError('fetch failed') }, /the served page could not be read \(fetch failed\)/],
      ['the read is aborted by the timeout', async () => { throw new DOMException('The operation was aborted due to timeout', 'TimeoutError') }, /could not be read \(The operation was aborted due to timeout\)/],
      ['the read throws before it returns (not async)', () => { throw new Error('synchronous refusal') }, /could not be read \(synchronous refusal\)/],
      ['the body cannot be read to its end', async () => ({ status: 200, arrayBuffer: async () => { throw new TypeError('terminated') } }), /could not be read \(terminated\)/],
      ['HTTP 503 with the right body', answer(BODY0, 503), /HTTP 503, \d+ bytes against a floor of 1000000/],
      ['HTTP 404 with the right body', answer(BODY0, 404), /HTTP 404/],
      ['a 200 that is a small error page', answer('<html><title>Error 1015</title>You are being rate limited</html>'), /not the app's page \(HTTP 200, \d+ bytes against a floor of 1000000, <title>FIELD present: false/],
      ['a 200 over the floor that is not the app (no FIELD title)', answer(BODY0.replace('<title>FIELD', '<title>Other')), /<title>FIELD present: false/],
      ['a 200 over the floor with no SW_VERSION', answer(BODY0.replace('SW_VERSION', 'SW_VERSIONS')), /SW_VERSION: null/],
      ['an empty 200', answer(''), /0 bytes against a floor/],
    ]) {
      const r = await retire(impl)
      check(`nba_oncourt_thresholds executor: U0 held and U1 failed, and ${name} -> the thresholds' FAIL stays with the reason, never PASS and never PENDING, the 12 rows kept`,
        r.n === 1 && String(r.c.status).startsWith('FAIL — U0 holds (') && /— and the retire is NOT confirmed: /.test(r.c.status) && re.test(r.c.status) && !String(r.c.status).includes('PASS') && r.c.qualifying_rows === 12 && r.spy.fetches.length === 1 && r.c.served_page != null, JSON.stringify(r.c))
    }
    // A REAL HTTP EXCHANGE: the block's own fetch call (its headers, its signal) against a local server that answers gzip-compressed, as the CDN does. What the stubs above cannot show: that the headers are the ones a real fetch
    // accepts and sends, that a compressed body is counted by its DECODED size (the figure the laboratory's curl printed for the uncompressed page), and that a multi-byte body is decoded whole.
    {
      let current = BODY0
      const seen = []
      const server = http.createServer((req, res) => { seen.push({ url: req.url, ua: req.headers['user-agent'] }); res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-encoding': 'gzip', connection: 'close' }); res.end(gzipSync(Buffer.from(current, 'utf8'))) })
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
      try {
        const via = (url, init) => fetch(`http://127.0.0.1:${server.address().port}/`, init)
        const h1 = await retire(via)
        current = BODY43
        const h2 = await retire(via)
        check('nba_oncourt_thresholds executor: over a real HTTP exchange (gzip), the client\'s own headers arrive, the bytes are the decoded body\'s, and the verdict follows the page (none of the eight -> PASS — retired; the 28 real lines -> FAIL with 43)',
          seen.length === 2 && seen.every((q) => q.ua === TEST_UA) && String(h1.c.status).startsWith('PASS — retired: U0 holds (') && h1.c.served_page?.http === 200 && h1.c.served_page?.bytes === Buffer.byteLength(BODY0)
          && String(h2.c.status).startsWith('FAIL — U0 holds (') && same(h2.c.served_page?.counts, REAL_COUNTS) && h2.c.served_page?.bytes === Buffer.byteLength(BODY43), JSON.stringify({ seen, h1: h1.c.served_page, h2: h2.c.served_page }))
      } finally { server.closeAllConnections?.(); await new Promise((resolve) => server.close(resolve)) }
    }
    const d = mk({ [N1]: A, [N2]: B }), seen = { dirs: [], files: [] }
    await runBlock(d, seen)
    check('nba_oncourt_thresholds executor: it lists <LAB_DIR>/outbox once and reads each selected log from there, in order, and nothing else',
      same(seen.dirs, [`${d}/outbox`]) && same(seen.files, [`${d}/outbox/${N1}`, `${d}/outbox/${N2}`]), JSON.stringify(seen))
    const missing = await runBlock(join(tmpdir(), 'nba-lab-does-not-exist'))
    check('nba_oncourt_thresholds executor: a laboratory that was not checked out is PENDING "could not read" with no rows and no page read, never PASS and never an empty board', missing.n === 1 && missing.c.id === 'nba_oncourt_thresholds' && /^PENDING — could not read: .*ENOENT/.test(missing.c.status) && missing.c.qualifying_rows === 0 && missing.spy.fetches.length === 0, JSON.stringify(missing.c))
  } finally { for (const d of dirs) rmSync(d, { recursive: true, force: true }) }

  // THE WORKFLOWS: the laboratory is checked out where the executor looks, before it runs; the mutation script of this verdict runs in the deploy gate.
  const wf = _readFileSync('.github/workflows/staged-verification.yml', 'utf8')
  const iCo = wf.indexOf('repository: jeffunglesbee-create/field-laboratory'), iRun = wf.indexOf('node scripts/verify-staged-items.mjs')
  const step = iCo > 0 ? wf.slice(wf.lastIndexOf('\n      - ', iCo), wf.indexOf('\n      - ', iCo) < 0 ? undefined : wf.indexOf('\n      - ', iCo)) : ''
  check('nba_oncourt_thresholds workflow: staged-verification.yml checks the laboratory out before it runs the verifier', iCo > 0 && iRun > iCo, `${iCo} ${iRun}`)
  check('nba_oncourt_thresholds workflow: that checkout lands in lab/ (the executor\'s LAB_DIR), persists no credentials, and its failure does not stop the other checks',
    /uses: actions\/checkout@v4/.test(step) && /path: lab\b/.test(step) && /persist-credentials: false/.test(step) && /continue-on-error: true/.test(step), step)
  check('nba_oncourt_thresholds workflow: deploy.yml runs this verdict\'s mutation script (a guard nobody runs catches nothing)', _readFileSync('.github/workflows/deploy.yml', 'utf8').includes('node scripts/mutate-staged-verdicts-nba-oncourt.mjs'), '')
}

// ── fifa_rankings_resolve: each state the verdict can reach, and the executor block itself ──
{
  const v = VERDICTS.fifa_rankings_resolve ?? (() => 'NOT REGISTERED')
  check('fifa_rankings_resolve: the verdict is registered in VERDICTS, so the executor and the claim resolve to the same decision', typeof VERDICTS.fifa_rankings_resolve === 'function', '')
  const P = (http, ok, rank) => ({ http, ok, rank })
  for (const [name, payload, want] of [
    ['a 200 with ok and rank 1', P(200, true, 1), 'PASS'], ['a 200 with ok and rank 211', P(200, true, 211), 'PASS'],
    ['a 502 (upstream 429, the 2026-12-11 state)', P(502, false, undefined), 'PENDING'], ['a 429', P(429, false, undefined), 'PENDING'], ['a 503 (no key)', P(503, false, undefined), 'PENDING'],
    ['no status at all', P(undefined, undefined, undefined), 'PENDING'], ['a status that is a string', P('200', true, 1), 'PENDING'], ['a status that is NaN', P(NaN, true, 1), 'PENDING'],
    ['a 200 with ok and no rank', P(200, true, undefined), 'FAIL'], ['a 200 with a rank and ok false', P(200, false, 1), 'FAIL'], ['a 200 with ok as a string', P(200, 'true', 1), 'FAIL'],
    ['a 200 with rank 0', P(200, true, 0), 'FAIL'], ['a 200 with a fractional rank', P(200, true, 1.5), 'FAIL'], ['a 200 with a string rank', P(200, true, '1'), 'FAIL'], ['a 200 with a null rank', P(200, true, null), 'FAIL'],
    ['a 404 (team not found)', P(404, false, undefined), 'FAIL'], ['a 500', P(500, false, undefined), 'FAIL'], ['a 401', P(401, false, undefined), 'FAIL'], ['a 301', P(301, undefined, undefined), 'FAIL'],
  ]) check(`fifa_rankings_resolve: ${name} is ${want}`, String(v(payload)).startsWith(want), String(v(payload)))
  check('fifa_rankings_resolve: PASS names the re-dispatch and the header line to read, PENDING names the cap',
    /probe-soccer-keyevents-coverage\.yml/.test(v(P(200, true, 1))) && /rows with a rank for both sides/.test(v(P(200, true, 1))) && /daily cap/.test(v(P(502, false, undefined))), v(P(200, true, 1)) + ' | ' + v(P(502, false, undefined)))
  // THE EXECUTOR: the real block of scripts/verify-staged-items.mjs against a stubbed fetch.
  const src = _readFileSync('scripts/verify-staged-items.mjs', 'utf8')
  const i0 = src.indexOf('// ── Check 20'), j0 = src.indexOf('// ── Check 21')
  check('fifa_rankings_resolve: the executor block is found, after check 19 and before check 21', i0 > src.indexOf('// ── Check 19') && j0 > i0, `markers ${i0} ${j0}`)
  check('fifa_rankings_resolve: the executor says how many checks there are (22)', /const EXPECTED_CHECKS = 22;/.test(src), '')
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor
  const RELAY_T = 'https://relay.test', UA_T = 'ua-test'
  const runBlock = async (fetchImpl) => {
    const checks = [], calls = []
    const fetchStub = async (url, init) => { calls.push({ url, ua: init?.headers?.['User-Agent'], signal: !!init?.signal }); return fetchImpl(url, init) }
    await (new AsyncFunction('add', 'fetch', 'RELAY', 'UA', 'fifaRankingsAnswers', src.slice(i0, j0)))(c => checks.push(c), fetchStub, RELAY_T, UA_T, VERDICTS.fifa_rankings_resolve)
    return { c: checks[0], n: checks.length, calls }
  }
  const reply = (status, body, jsonFails = false) => async () => ({ status, json: async () => { if (jsonFails) throw new Error('not json'); return body } })
  const ok = await runBlock(reply(200, { ok: true, rank: 1, points: 1877.27, team: 'Argentina', source: 'kv' }))
  check('fifa_rankings_resolve executor: a 200 with a rank is PASS, one check, reading exactly /fifa-rankings/Argentina with the client user agent and a timeout',
    ok.n === 1 && String(ok.c.status).startsWith('PASS') && ok.c.id === 'fifa_rankings_resolve' && ok.c.qualifying_rows === 1 && ok.c.source === 'kv'
    && ok.calls.length === 1 && ok.calls[0].url === `${RELAY_T}/fifa-rankings/Argentina` && ok.calls[0].ua === UA_T && ok.calls[0].signal === true, JSON.stringify({ c: ok.c, calls: ok.calls }))
  const cap = await runBlock(reply(502, { ok: false, error: 'upstream 429', upstreamBody: 'Daily request cap reached' }))
  check('fifa_rankings_resolve executor: the 2026-12-11 answer (502, upstream 429) is PENDING with no qualifying row, and the relay\'s error travels with it',
    cap.n === 1 && String(cap.c.status).startsWith('PENDING') && cap.c.qualifying_rows === 0 && cap.c.http === 502 && cap.c.upstream_error === 'upstream 429', JSON.stringify(cap.c))
  const nf = await runBlock(reply(404, { ok: false, error: 'team not found in rankings', source: 'kv', tableSize: 211 }))
  check('fifa_rankings_resolve executor: a 404 team-not-found for Argentina is FAIL, never PASS and never PENDING', nf.n === 1 && String(nf.c.status).startsWith('FAIL') && nf.c.qualifying_rows === 0, JSON.stringify(nf.c))
  const bad = await runBlock(reply(200, null, true))
  check('fifa_rankings_resolve executor: a 200 whose body is not JSON is FAIL (a 200 with no rank), never PASS', bad.n === 1 && String(bad.c.status).startsWith('FAIL') && bad.c.qualifying_rows === 0, JSON.stringify(bad.c))
  const okFalse = await runBlock(reply(200, { ok: false, rank: 1, team: 'Argentina', source: 'kv' }))
  check('fifa_rankings_resolve executor: a 200 whose body says ok false is FAIL even with a rank in it, and qualifies nothing', okFalse.n === 1 && String(okFalse.c.status).startsWith('FAIL') && okFalse.c.qualifying_rows === 0, JSON.stringify(okFalse.c))
  const noRank = await runBlock(reply(200, { ok: true, team: 'Argentina', source: 'kv' }))
  check('fifa_rankings_resolve executor: a 200 with ok and no rank is FAIL, and qualifies nothing', noRank.n === 1 && String(noRank.c.status).startsWith('FAIL') && noRank.c.qualifying_rows === 0, JSON.stringify(noRank.c))
  const thrown = await runBlock(async () => { throw new Error('connect ETIMEDOUT') })
  check('fifa_rankings_resolve executor: a fetch that throws is PENDING "could not read" with no rows, one check, never PASS',
    thrown.n === 1 && /^PENDING — could not read: connect ETIMEDOUT/.test(String(thrown.c.status)) && thrown.c.qualifying_rows === 0 && thrown.c.id === 'fifa_rankings_resolve', JSON.stringify(thrown.c))
  // THE CLAIM AND THE WORKFLOWS: the tag resolves to this id, the schedule runs the executor, and the deploy gate runs this verdict's mutation script.
  const doc = _readFileSync('docs/CC-CMD-2026-12-11-empty-series-scores-in-scored-soccer.md', 'utf8')
  check('fifa_rankings_resolve claim: the STAGED rank-resolved comparison carries the tag that resolves to this id', /\*\*STAGED\*\* \(verifier: fifa_rankings_resolve @ relay\/staged-verification\.yml\)/.test(doc), '')
  check('fifa_rankings_resolve workflow: deploy.yml runs this verdict\'s mutation script (a guard nobody runs catches nothing)', _readFileSync('.github/workflows/deploy.yml', 'utf8').includes('node scripts/mutate-staged-verdicts-fifa-rankings.mjs'), '')
}

// ── nhl_gio_live_shape: the payload builder over the REAL captures and a SYNTHETIC in-play one, each state the verdict can reach, and the executor block itself ──
// The two real captures on file (2026-12-15 18:16 and 18:19 UTC) hold no game in play, so they can only show PENDING. An in-play capture is built here from a real one by setting a game's
// gameState (SYNTHETIC, labelled in every row name), because the item exists precisely because no real one is on file yet.
{
  const v = VERDICTS.nhl_gio_live_shape ?? (() => 'NOT REGISTERED')
  check('nhl_gio_live_shape: the verdict is registered in VERDICTS, so the executor and the claim resolve to the same decision', typeof VERDICTS.nhl_gio_live_shape === 'function', '')
  const sv = await import('./staged-verdicts.mjs')
  const { extractNhlNative } = await import('../src/gio-nhl.js')
  const REAL = ['fixture-nhl-gio-native-20261215T181654Z.json', 'fixture-nhl-gio-native-20261215T181944Z.json']
  const real = REAL.map((f) => ({ f, a: JSON.parse(_readFileSync(`outbox/${f}`, 'utf8')) }))
  const LIVE_NAME = 'fixture-nhl-gio-native-20261216T010000Z.json'
  const synth = (state, mut = (g) => g) => { const a = JSON.parse(JSON.stringify(real[0].a)); a.games[0].landing.body.gameState = state; mut(a.games[0]); return { f: LIVE_NAME, a } }
  const GUARD_NO = 'check-gio-v1 source that names the 20261215T181654Z capture only'
  const GUARD_YES = `${GUARD_NO} and ${LIVE_NAME}`
  const P = (arts, guard = GUARD_NO) => sv.nhlGioLivePayload(arts, guard, extractNhlNative)
  const want = (name, payload, w) => check(`nhl_gio_live_shape: ${name} is ${w}`, String(v(payload)).startsWith(w), String(v(payload)))
  const p0 = P(real)
  check('nhl_gio_live_shape: the two real captures hold no game in play (the states they hold are OFF and FUT, read from the files)', p0.artifacts === 2 && p0.liveGames === 0 && p0.readable === 0 && p0.liveFile === '' && p0.guardNamesIt === false, JSON.stringify(p0))
  want('the real captures alone (no game in play)', p0, 'PENDING')
  check('nhl_gio_live_shape: PENDING names how to get one (the capture workflow, an NHL evening)', /nhl-gio-fixture-capture\.yml/.test(v(p0)) && /00:00 to 04:00 UTC/.test(v(p0)), v(p0))
  const live = P([...real, synth('LIVE')], GUARD_YES)
  check('nhl_gio_live_shape: SYNTHETIC LIVE game counted once, read by the adapter, named by the guard', live.liveGames === 1 && live.readable === 1 && live.liveFile === LIVE_NAME && live.guardNamesIt === true, JSON.stringify(live))
  want('SYNTHETIC LIVE game, read, named by the guard', live, 'PASS')
  want('SYNTHETIC LIVE game, read, NOT named by the guard (the shape is captured, not asserted)', P([...real, synth('LIVE')], GUARD_NO), 'PENDING')
  check('nhl_gio_live_shape: that PENDING names the file and what to do (add rows over it)', /fixture-nhl-gio-native-20261216T010000Z\.json/.test(v(P([...real, synth('LIVE')], GUARD_NO))) && /add rows/.test(v(P([...real, synth('LIVE')], GUARD_NO))), v(P([...real, synth('LIVE')], GUARD_NO)))
  want('SYNTHETIC CRIT game (the NHL\'s last-five-minutes state) counts as in play', P([...real, synth('CRIT')], GUARD_YES), 'PASS')
  check('nhl_gio_live_shape: PASS says the scheduled capture is gone (a PASS that still said to remove it would send a reader to remove it twice)', /nhl-gio-fixture-capture\.yml has done its job and its schedule was removed on 2026-12-18, so the workflow is dispatch-only/.test(v(live)), v(live))
  check('nhl_gio_live_shape: the capture workflow carries no schedule and stays dispatchable (a schedule that outlives its purpose spends runs for nothing)', !/^\s*schedule:/m.test(_readFileSync('.github/workflows/nhl-gio-fixture-capture.yml', 'utf8')) && /^\s*workflow_dispatch:/m.test(_readFileSync('.github/workflows/nhl-gio-fixture-capture.yml', 'utf8')), '')
  want('SYNTHETIC FUT game is not in play', P([...real, synth('FUT')], GUARD_YES), 'PENDING')
  want('SYNTHETIC OFF game is not in play', P([...real, synth('OFF')], GUARD_YES), 'PENDING')
  want('SYNTHETIC LIVE game whose landing answered 500 is not read (nothing to judge), not FAIL', P([...real, synth('LIVE', (g) => { g.landing.status = 500 })], GUARD_YES), 'PENDING')
  want('SYNTHETIC LIVE game whose landing carries NO venue is FAIL (the adapter reads nothing from an in-play document), never PASS', P([...real, synth('LIVE', (g) => { delete g.landing.body.venue })], GUARD_YES), 'FAIL')
  want('SYNTHETIC LIVE game whose venue is an empty string is FAIL', P([...real, synth('LIVE', (g) => { g.landing.body.venue = { default: '' } })], GUARD_YES), 'FAIL')
  want('SYNTHETIC LIVE game with no right-rail (it answered 500) is still read for its venue and PASSES: the right-rail is not what this verdict judges', P([...real, synth('LIVE', (g) => { g.rightRail.status = 500 })], GUARD_YES), 'PASS')
  want('a capture with no games array is nothing to judge, not a crash', P([...real, { f: LIVE_NAME, a: {} }], GUARD_YES), 'PENDING')
  want('a null capture is nothing to judge, not a crash', P([...real, { f: LIVE_NAME, a: null }], GUARD_YES), 'PENDING')
  check('nhl_gio_live_shape: the filename test takes the capture files and nothing else (a stray .txt, the ESPN capture, a name with no stamp)',
    JSON.stringify(sv.nhlGioNativeFiles(['fixture-nhl-gio-native-20261215T181654Z.json', 'fixture-nhl-gio-native-20261215T181654Z.txt', 'fixture-espn-nhl-summary-20261215T181945Z.json', 'fixture-nhl-gio-native-latest.json', 'fixture-nhl-gio-native-20261216T010000Z.json'])) === JSON.stringify(['fixture-nhl-gio-native-20261215T181654Z.json', LIVE_NAME]), '')
  check('nhl_gio_live_shape: the states that count as in play are exactly LIVE and CRIT', JSON.stringify(sv.NHL_IN_PLAY) === JSON.stringify(['LIVE', 'CRIT']), JSON.stringify(sv.NHL_IN_PLAY))
  // THE EXECUTOR BLOCK, run with stand-ins for the files it reads.
  const src = _readFileSync('scripts/verify-staged-items.mjs', 'utf8')
  const i0 = src.indexOf('// ── Check 21'), j0 = src.indexOf('// ── end of check 21 ──')
  check('nhl_gio_live_shape: the executor block is found, after check 20 and before the summary', i0 > src.indexOf('// ── Check 20') && j0 > i0 && j0 < src.indexOf('m.summary = '), `markers ${i0} ${j0}`)
  check('nhl_gio_live_shape: the executor says how many checks there are (22)', /const EXPECTED_CHECKS = 22;/.test(src), '')
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor
  const runBlock = async ({ names, files, guard }) => {
    const checks = [], read = [], dirs = []
    const readdirSync = (d) => { dirs.push(d); if (names instanceof Error) throw names; return names }
    const readFileSync = (path) => { read.push(path); if (path === 'scripts/check-gio-v1.mjs') return guard; const f = path.replace(/^outbox\//, ''); if (!(f in files)) throw new Error(`ENOENT ${path}`); return files[f] }
    await (new AsyncFunction('add', 'readdirSync', 'readFileSync', 'nhlGioNativeFiles', 'nhlGioLivePayload', 'nhlGioLiveShape', 'extractNhlNative', src.slice(i0, j0)))(c => checks.push(c), readdirSync, readFileSync, sv.nhlGioNativeFiles, sv.nhlGioLivePayload, VERDICTS.nhl_gio_live_shape, extractNhlNative)
    return { c: checks[0], n: checks.length, read, dirs }
  }
  const liveCap = synth('LIVE')
  const files = { [REAL[0]]: JSON.stringify(real[0].a), [REAL[1]]: JSON.stringify(real[1].a), [LIVE_NAME]: JSON.stringify(liveCap.a) }
  const none = await runBlock({ names: [...REAL, 'staged-verification-20261215T063000Z.json'], files, guard: GUARD_YES })
  check('nhl_gio_live_shape executor: the real captures alone are PENDING with no qualifying row, one check, reading outbox/ and the guard and nothing else',
    none.n === 1 && none.c.id === 'nhl_gio_live_shape' && String(none.c.status).startsWith('PENDING') && none.c.qualifying_rows === 0 && none.c.artifacts_on_file === 2 && JSON.stringify(none.dirs) === JSON.stringify(['outbox']) && none.read.every((r) => r === 'scripts/check-gio-v1.mjs' || /^outbox\/fixture-nhl-gio-native-/.test(r)), JSON.stringify(none.c))
  const pass = await runBlock({ names: [...REAL, LIVE_NAME], files, guard: GUARD_YES })
  check('nhl_gio_live_shape executor: an in-play capture the guard names is PASS, decided by that file, qualifying the one game',
    pass.n === 1 && String(pass.c.status).startsWith('PASS') && pass.c.qualifying_rows === 1 && pass.c.decided_by === LIVE_NAME && pass.c.guard_names_it === true && pass.c.readable_live_games === 1, JSON.stringify(pass.c))
  const unnamed = await runBlock({ names: [...REAL, LIVE_NAME], files, guard: GUARD_NO })
  check('nhl_gio_live_shape executor: the same capture with the guard not naming it is PENDING, never PASS', unnamed.n === 1 && String(unnamed.c.status).startsWith('PENDING') && unnamed.c.guard_names_it === false, JSON.stringify(unnamed.c))
  const noVenue = synth('LIVE', (g) => { delete g.landing.body.venue })
  const failed = await runBlock({ names: [...REAL, LIVE_NAME], files: { ...files, [LIVE_NAME]: JSON.stringify(noVenue.a) }, guard: GUARD_YES })
  check('nhl_gio_live_shape executor: an in-play capture the adapter reads nothing from is FAIL, never PASS and never PENDING', failed.n === 1 && String(failed.c.status).startsWith('FAIL'), JSON.stringify(failed.c))
  const corrupt = await runBlock({ names: [...REAL, LIVE_NAME], files: { ...files, [LIVE_NAME]: '{not json' }, guard: GUARD_YES })
  check('nhl_gio_live_shape executor: a capture that is not JSON is PENDING "could not read" with no rows, one check, never PASS', corrupt.n === 1 && /^PENDING — could not read: /.test(String(corrupt.c.status)) && corrupt.c.qualifying_rows === 0 && corrupt.c.id === 'nhl_gio_live_shape', JSON.stringify(corrupt.c))
  const noDir = await runBlock({ names: new Error('ENOENT outbox'), files, guard: GUARD_YES })
  check('nhl_gio_live_shape executor: an outbox that cannot be listed is PENDING "could not read", one check, never PASS', noDir.n === 1 && /^PENDING — could not read: ENOENT outbox/.test(String(noDir.c.status)) && noDir.c.qualifying_rows === 0, JSON.stringify(noDir.c))
  // THE CLAIM AND THE WORKFLOWS: the tag resolves to this id, the schedule runs the executor, and the deploy gate runs this verdict's mutation script.
  const doc = _readFileSync('docs/CC-CMD-2026-12-14-v2-gio-route.md', 'utf8')
  check('nhl_gio_live_shape claim: the STAGED in-play shape carries the tag that resolves to this id', /\*\*STAGED\*\* \(verifier: nhl_gio_live_shape @ relay\/staged-verification\.yml\)/.test(doc), '')
  check('nhl_gio_live_shape workflow: deploy.yml runs this verdict\'s mutation script (a guard nobody runs catches nothing)', _readFileSync('.github/workflows/deploy.yml', 'utf8').includes('node scripts/mutate-staged-verdicts-nhl-live-shape.mjs'), '')
}

// ── dead_hours_recap_catchup: which finals can testify, each state the verdict can reach, and the executor block itself ──
{
  const ID = 'dead_hours_recap_catchup'
  const sv = await import('./staged-verdicts.mjs')
  const v = VERDICTS[ID] ?? (() => 'NOT REGISTERED')
  const build = sv.deadHoursRecapPayload
  const NOW = Date.parse('2026-12-26T12:00:00Z')
  const row = (id, finalized_at, created_at, source = 'completion-trigger') => ({ id, finalized_at, created_at, source })
  const one = (r, now = NOW) => { const p = build([r], now); return p.finals === 0 ? 'out' : p.games[0].kind }
  check(`${ID}: the claim judges finals after the first dead hours that follow the deploy`, sv.DEAD_HOURS_RECAP_SINCE === '2026-12-24 03:00:00', String(sv.DEAD_HOURS_RECAP_SINCE))
  check(`${ID}: the band is 03:00 to 09:30 UTC`, JSON.stringify(sv.DEAD_HOURS_RECAP_BAND) === JSON.stringify(['03:00:00', '09:30:00']), JSON.stringify(sv.DEAD_HOURS_RECAP_BAND))
  const cases = [
    ['a recap the trigger wrote 15 minutes after a late final is inWindow', row('a', '2026-12-24 05:30:00', '2026-12-24 05:45:00'), 'inWindow'],
    ['exactly ten minutes after the final is inWindow, not held', row('b', '2026-12-24 05:30:00', '2026-12-24 05:40:00'), 'inWindow'],
    ['a second short of ten minutes is held', row('c', '2026-12-24 05:30:00', '2026-12-24 05:39:59'), 'held'],
    ['a capture a client made before the final was stamped is held', row('d', '2026-12-24 05:30:00', '2026-12-24 05:00:00', 'kv_capture'), 'held'],
    ['09:59:59 is inWindow', row('e', '2026-12-24 06:00:00', '2026-12-24 09:59:59'), 'inWindow'],
    ['10:00:00 on the dot is late', row('f', '2026-12-24 06:00:00', '2026-12-24 10:00:00'), 'late'],
    ['the 10:00 tick is late', row('g', '2026-12-24 06:15:25', '2026-12-24 10:00:56'), 'late'],
    ['a final with no recap row is unjudged', row('h', '2026-12-24 05:00:00', null, null), 'unjudged'],
    ['a row a client made after ten minutes is unjudged', row('i', '2026-12-24 05:00:00', '2026-12-24 05:30:00', 'kv_capture'), 'unjudged'],
    ['a row another writer made at 11:00 is unjudged, not late', row('j', '2026-12-24 05:00:00', '2026-12-24 11:00:00', 'cron'), 'unjudged'],
    ['a final stamped 03:00:00 on a later day is judged', row('k', '2026-12-25 03:00:00', '2026-12-25 03:15:00'), 'inWindow'],
    ['a final stamped 09:29:59 is judged', row('l', '2026-12-24 09:29:59', '2026-12-24 09:45:00'), 'inWindow'],
    ['a final stamped 09:30:00 cannot testify', row('m', '2026-12-24 09:30:00', '2026-12-24 10:00:50'), 'out'],
    ['a final stamped 02:59:59 cannot testify', row('n', '2026-12-25 02:59:59', '2026-12-25 10:00:50'), 'out'],
    ['a final from before the deploy cannot testify', row('o', '2026-12-23 06:15:25', '2026-12-23 10:00:56'), 'out'],
    ['the SINCE instant itself cannot testify', row('p', '2026-12-24 03:00:00', '2026-12-24 10:00:50'), 'out'],
  ]
  for (const [name, r, want] of cases) check(`${ID} payload: ${name}`, one(r) === want, `got ${one(r)}`)
  const open = row('q', '2026-12-24 05:00:00', '2026-12-24 05:15:00')
  check(`${ID} payload: a day whose 10:00 UTC has not passed is not judged yet`, one(open, Date.parse('2026-12-24T09:59:59Z')) === 'out' && one(open, Date.parse('2026-12-24T10:00:00Z')) === 'inWindow', `${one(open, Date.parse('2026-12-24T09:59:59Z'))} then ${one(open, Date.parse('2026-12-24T10:00:00Z'))}`)
  const mixed = build(cases.map((c) => c[1]), NOW)
  check(`${ID} payload: the counts add up to the finals judged and each game is named with its kind`,
    mixed.finals === 12 && mixed.inWindow === 5 && mixed.held === 2 && mixed.late === 2 && mixed.unjudged === 3 && mixed.games.length === 12 && mixed.games[0].id === 'a' && mixed.games[0].kind === 'inWindow', JSON.stringify({ ...mixed, games: mixed.games.length }))
  const c = (finals, held, inWindow, late, unjudged) => String(v({ finals, held, inWindow, late, unjudged }))
  check(`${ID}: one late recap is FAIL even beside one that made it`, c(2, 0, 1, 1, 0).startsWith('FAIL'), c(2, 0, 1, 1, 0))
  check(`${ID}: a recap inside the window is PASS`, c(3, 1, 1, 0, 1).startsWith('PASS'), c(3, 1, 1, 0, 1))
  check(`${ID}: no late final yet is PENDING`, c(0, 0, 0, 0, 0).startsWith('PENDING — no NBA final'), c(0, 0, 0, 0, 0))
  check(`${ID}: finals that were all held are PENDING, never PASS`, c(2, 2, 0, 0, 0).startsWith('PENDING'), c(2, 2, 0, 0, 0))
  check(`${ID}: finals with no trigger row are PENDING, never PASS`, c(1, 0, 0, 0, 1).startsWith('PENDING'), c(1, 0, 0, 0, 1))
  check(`${ID}: counts that do not add up are FAIL`, c(3, 0, 1, 0, 0).startsWith('FAIL — the dead-hours recap counts'), c(3, 0, 1, 0, 0))
  check(`${ID}: a negative count is FAIL`, c(0, -1, 1, 0, 0).startsWith('FAIL — the dead-hours recap counts'), c(0, -1, 1, 0, 0))
  check(`${ID}: a count that is not a number is FAIL`, c(NaN, 0, 0, 0, 0).startsWith('FAIL — the dead-hours recap counts'), c(NaN, 0, 0, 0, 0))
  // THE EXECUTOR BLOCK, run with stand-ins for the database and the clock.
  const src = _readFileSync('scripts/verify-staged-items.mjs', 'utf8')
  const i0 = src.indexOf('// ── Check 22'), j0 = src.indexOf('// ── end of check 22 ──')
  check(`${ID}: the executor block is found, after check 21 and before the summary`, i0 > src.indexOf('// ── end of check 21 ──') && j0 > i0 && j0 < src.indexOf('m.summary = '), `markers ${i0} ${j0}`)
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor
  const runBlock = async (rows) => {
    const checks = [], asked = []
    const d1 = async (sql, params) => { asked.push({ sql, params }); if (rows instanceof Error) throw rows; return rows }
    await (new AsyncFunction('add', 'd1', 'Date', 'DEAD_HOURS_RECAP_SINCE', 'deadHoursRecapPayload', 'deadHoursRecap', src.slice(i0, j0)))(x => checks.push(x), d1, { now: () => NOW }, sv.DEAD_HOURS_RECAP_SINCE, build, v)
    return { c: checks[0], n: checks.length, asked }
  }
  const good = await runBlock([cases[0][1], cases[2][1]])
  check(`${ID} executor: a recap inside the window is PASS, one check, one query, one qualifying row`,
    good.n === 1 && good.c.id === ID && String(good.c.status).startsWith('PASS') && good.c.qualifying_rows === 1 && good.c.inWindow === 1 && good.c.held === 1 && good.asked.length === 1, JSON.stringify(good.c))
  const sql = String(good.asked[0]?.sql)
  check(`${ID} executor: the query reads both game tables, joins the NBA recap row by id, and binds the sport and the start`,
    /FROM regular_season_games UNION ALL SELECT [a-z_, ]+ FROM postseason_games\) g/.test(sql) && /LEFT JOIN briefs b ON b\.id = 'game_recap_nba_' \|\| g\.espn_event_id/.test(sql) && /g\.sport = \?1 AND g\.finalized_at > \?2/.test(sql)
    && JSON.stringify(good.asked[0].params) === JSON.stringify(['NBA', '2026-12-24 03:00:00']), sql)
  const miss = await runBlock([cases[6][1]])
  check(`${ID} executor: a recap the 10:00 tick wrote is FAIL`, miss.n === 1 && String(miss.c.status).startsWith('FAIL') && miss.c.late === 1 && miss.c.qualifying_rows === 1 && miss.c.games[0].kind === 'late', JSON.stringify(miss.c))
  const none = await runBlock([])
  check(`${ID} executor: no rows is PENDING with no qualifying row`, none.n === 1 && String(none.c.status).startsWith('PENDING') && none.c.qualifying_rows === 0, JSON.stringify(none.c))
  const down = await runBlock(new Error('D1 down'))
  check(`${ID} executor: a database that cannot be read is PENDING "could not read", one check, never PASS`, down.n === 1 && /^PENDING — could not read: D1 down/.test(String(down.c.status)) && down.c.qualifying_rows === 0 && down.c.id === ID, JSON.stringify(down.c))
  check(`${ID}: the executor says how many checks there are (22)`, /const EXPECTED_CHECKS = 22;/.test(src), '')
  // THE CLAIM AND THE WORKFLOWS: the tag resolves to this id, and the deploy gate runs this verdict's mutation script.
  const doc = _readFileSync('docs/CC-CMD-2026-07-16-dead-hours-bypass.md', 'utf8')
  check(`${ID} claim: the STAGED dead-hours recap carries the tag that resolves to this id`, /\*\*STAGED on the deployed Worker \(Rule 74\):\*\* \(verifier: dead_hours_recap_catchup @ relay\/staged-verification\.yml\)/.test(doc), '')
  check(`${ID} workflow: deploy.yml runs this verdict's mutation script (a guard nobody runs catches nothing)`, _readFileSync('.github/workflows/deploy.yml', 'utf8').includes('node scripts/mutate-staged-verdicts-dead-hours-recap.mjs'), '')
}

console.log(fail ? `\n${fail} failed` : `\n${pass} passed`)
process.exit(fail ? 1 : 0)
