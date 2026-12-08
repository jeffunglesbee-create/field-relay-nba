#!/usr/bin/env node
// Rule 90 for the daily-vs-vendor watch.
//
// This one guards a claim about MONEY, so its mutations are aimed at the ways a
// breach could be made to read as health. V5 is the one to keep: swapping the
// tolerance denominator makes the allowance shrink exactly as the counter
// under-reports, so the worse the defect the easier the check passes — a
// failure mode that looks like a stricter check.
//
// Each asserts its anchor is unique and applied before reporting; NOT CAUGHT
// with nothing mutated is worse than no test.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';

const WATCH = 'scripts/watch-odds-daily-vs-vendor.mjs';
// The lib the watch imports its CI sources from. A mutation names its file; the default is the watch.
const LIB   = 'scripts/lib/ci-spend.mjs';
// The module whose table the lib reads (the fill's spend log: DDL, INSERT, row builder). Its side of the contract is pinned by the self-test, so it is mutated here too.
// It was scripts/targeted-odds-fill.mjs and the table odds_fill_dead_pairs until 2026-12-06; see docs/CC-CMD-2026-12-06-rebuy-erases-earlier-spend-from-the-watches.md.
const PRODUCER = 'scripts/lib/fill-spend.mjs';
const SELF  = [WATCH, '--self-test'];
// The whole run against a stub relay (the wiring the pure functions cannot show): a mutation is caught if EITHER goes red.
const RUN   = ['scripts/check-odds-daily-vs-vendor-run.mjs', WATCH];
// OPTIONAL, ON PURPOSE. This harness runs in odds-daily-vs-vendor.yml BEFORE the measurement, where a red harness skips the day's reading and splits the
// next vendor window, so it must not depend on a local HTTP server and a temp directory. guards.yml (on every push) passes --with-run and runs
// everything; without it the mutants that only the run check can see (`run: true`) are skipped, and the output says how many.
const WITH_RUN = process.argv.includes('--with-run');

for (const f of [WATCH, LIB, PRODUCER]) {
  if (spawnSync('git', ['diff', '--quiet', '--', f]).status !== 0) {
    console.log(`FAIL — ${f} has unstaged changes; restore would lose them.`);
    process.exit(1);
  }
}
if (spawnSync('node', SELF, { stdio: 'ignore' }).status !== 0) {
  console.log(`FAIL — ${WATCH} --self-test is already red on clean source.`);
  process.exit(1);
}
if (WITH_RUN && spawnSync('node', RUN, { stdio: 'ignore' }).status !== 0) {
  console.log(`FAIL — ${RUN[0]} is already red on clean source.`);
  process.exit(1);
}
console.log(`baseline: ${WATCH} --self-test${WITH_RUN ? ` and ${RUN[0]}` : ''} pass on clean source\n`);

// The one line that refuses a window by its length (the owner's `redesign` of 2026-12-08: 20 to 40 h, inclusive). Several mutants edit it, so it is named once and
// each mutant's anchor is asserted unique like every other.
const WINDOW_REFUSAL = "  if (hours < MIN_WINDOW_H || hours > MAX_WINDOW_H) return { state: 'window-drift', hours: Math.round(hours * 10) / 10 };";

const MUTATIONS = [
  { name: 'V1 the month boundary is treated as spend',
    anchor: "  if (pm !== cm) return { state: 'month-boundary', from: pm, to: cm };",
    replace: '  if (false) return { state: 0 };',
    catches: 'the vendor reset reads as a huge negative day and the month rolls in as a finding' },

  { name: 'V2 a reset off the 1st slips through',
    anchor: "  if (delta < -RESET_FLOOR) return { state: 'counter-reset', delta };",
    replace: "  if (delta < -1e12) return { state: 'counter-reset', delta };",
    catches: 'a billing cycle that does not land on the 1st is differenced as if it were spend' },

  { name: 'V3a a no-header row that lost its credits is summed as 0 (the original defect)',
    anchor: "    if (!Number.isFinite(r.credits_kept) || !Number.isFinite(r.n)) return null;",
    replace: "    r = { ...r, credits_kept: Number(r.credits_kept) || 0, n: Number(r.n) || 0 };",
    catches: 'the unreconciled-estimate line reads a smaller number, or 0, for a tally it could not read' },

  { name: 'V3b a null row in the tally is skipped',
    anchor: "    if (!r || typeof r !== 'object') return null;",
    replace: "    if (!r || typeof r !== 'object') continue;",
    catches: 'a row that was lost reads as a row that was not there' },

  { name: 'V3 no baseline becomes a zero-spend day',
    anchor: "  if (!prev) return { state: 'no-data' };",
    replace: "  if (!prev) return { state: 'ok', vendorDay: 0 };",
    catches: 'the first ever run reports the vendor billed nothing (Rule 99)' },

  { name: 'V4 known CI spend stops being subtracted',
    anchor: '  const residual = vendorDayCredits - ourDay - (Number(knownCI) || 0);',
    replace: '  const residual = vendorDayCredits - ourDay;',
    catches: 'every backfill day reports a breach, and a real one becomes indistinguishable' },

  { name: 'V5 the tolerance follows OUR number instead of the vendor',
    anchor: '  const tol = toleranceFor(vendorDayCredits);',
    replace: '  const tol = toleranceFor(ourDay);',
    catches: 'the allowance shrinks as our counter under-reports, so the worse the defect the easier it passes' },

  { name: 'V6 over-charging is reported as under-counting',
    anchor: "  return { state: 'we-overcharge-ourselves', residual, tol };",
    replace: "  return { state: 'counter-under-counts', residual, tol };",
    catches: 'wasted headroom and a budget breach are opposite defects with opposite fixes' },

  { name: 'V7 ?date= being ignored stops mattering',
    anchor: "  if (d.date !== wantDay) return { ok: false, why: `asked for ${wantDay}, got ${JSON.stringify(d.date)} — ?date= was not honoured` };",
    replace: '  if (false) return { ok: false, why: 0 };',
    catches: "today's partial total is compared against yesterday's vendor delta — the whole measurement, wrong" },

  { name: 'V8 a still-running day is accepted',
    anchor: "  if (d.is_today === true) return { ok: false, why: `${wantDay} is still running; a day must be CLOSED before its total means anything` };",
    replace: '  if (false) return { ok: false, why: 0 };',
    catches: 'a partial day against a full vendor delta manufactures a shortfall every single run' },

  // Re-anchored 2026-09-19: the line this named was replaced when the vendor
  // turned out to send a string. The harness caught its own staleness and
  // refused to report a verdict — anchor matched 0 times, NOTHING MUTATED —
  // which is the corollary working. V9 now breaks the CALLER's refusal and V11
  // breaks the helper's; both paths can drop an absent reading on their own.
  { name: 'V9 an absent vendor figure is accepted by the caller',
    anchor: "  if (v === null) return { ok: false, why: `provider.requests_used is ${JSON.stringify(body?.provider?.requests_used)} — absent or unparseable; null is NOT zero (Rule 99)` };",
    replace: '  if (false) return { ok: false, why: 0 };',
    catches: 'a day the vendor did not report reads as a day the vendor billed nothing' },

  // THE WINDOW RULE, re-aimed 2026-12-08 BEFORE the push, with the owner's `redesign` (22-26 h became 20-40 h; MIN_WINDOW_H, MAX_WINDOW_H, DAY_BAND_H, nearADay).
  // V10 is what it always was: every refusal of a window's length removed. V10a-V10g are the ways the new bounds can be wrong by one edit; D1-D5, R1, R2 and C1
  // are the ways the diagnostic and the log text can lie about a window that is not a day.
  { name: 'V10 a window of any length is differenced',
    anchor: WINDOW_REFUSAL,
    replace: '  if (false) return { state: 0 };',
    catches: 'a reading 1.8 h after its baseline and one 41 h after it both become findings' },

  { name: 'V10a the floor is back at 22 h',
    anchor: 'export const MIN_WINDOW_H = 20;',
    replace: 'export const MIN_WINDOW_H = 22;',
    catches: 'a window of 20 to 22 h, which the first scheduled reading after the change is expected to be, is refused again' },

  { name: 'V10b the ceiling is back at 26 h',
    anchor: 'export const MAX_WINDOW_H = 40;',
    replace: 'export const MAX_WINDOW_H = 26;',
    catches: 'a window of 26 to 40 h, the gaps of 26.9 to 31.9 h measured in December, is refused again' },

  { name: 'V10c the floor is exclusive',
    anchor: WINDOW_REFUSAL,
    replace: WINDOW_REFUSAL.replace('hours < MIN_WINDOW_H', 'hours <= MIN_WINDOW_H'),
    catches: 'a window of exactly 20 h is refused, and the bound is not the one the owner chose' },

  { name: 'V10d the ceiling is exclusive',
    anchor: WINDOW_REFUSAL,
    replace: WINDOW_REFUSAL.replace('hours > MAX_WINDOW_H', 'hours >= MAX_WINDOW_H'),
    catches: 'a window of exactly 40 h is refused' },

  { name: 'V10e only the floor is checked',
    anchor: WINDOW_REFUSAL,
    replace: WINDOW_REFUSAL.replace(' || hours > MAX_WINDOW_H', ''),
    catches: 'a window of any length over 40 h is differenced, so a skipped day books itself as a shortfall' },

  { name: 'V10f only the ceiling is checked',
    anchor: WINDOW_REFUSAL,
    replace: WINDOW_REFUSAL.replace('hours < MIN_WINDOW_H || ', ''),
    catches: 'two readings minutes apart are differenced, which is the 1.8 h window of 2026-12-08' },

  { name: 'V10g the bounds are compared on whole hours',
    anchor: WINDOW_REFUSAL,
    replace: WINDOW_REFUSAL.replace('hours < MIN_WINDOW_H || hours > MAX_WINDOW_H', 'Math.round(hours) < MIN_WINDOW_H || Math.round(hours) > MAX_WINDOW_H'),
    catches: 'a window of 19.6 h rounds to 20 and is judged, one second under the floor included' },

  { name: 'D1 the UTC-day diagnostic is printed beside any window',
    anchor: '  if (nearADay(j.vd.hours)) {',
    replace: '  if (true) {',
    catches: 'a 26.9 h or 31.9 h window carries a figure that measures a different 24 hours' },

  { name: 'D2 the diagnostic band is the whole judged window',
    anchor: 'export const DAY_BAND_H = [22, 26];',
    replace: 'export const DAY_BAND_H = [20, 40];',
    catches: 'the same defect as D1, one constant away' },

  { name: 'D3 the diagnostic is never printed',
    anchor: 'export const nearADay = (hours) => Number.isFinite(hours) && hours >= DAY_BAND_H[0] && hours <= DAY_BAND_H[1];',
    replace: 'export const nearADay = (hours) => false;',
    catches: 'a 24 h window loses its labelled diagnostic' },

  { name: 'D4 the omission of the diagnostic is silent',
    anchor: "    L.push(`  diagnostic, NOT the verdict : not printed — the window is ${j.vd.hours} h and the UTC day's counter covers 24, so the two are not comparable`);\n",
    replace: '',
    catches: 'a left-out figure reads as a missing one (Rule 99)' },

  { name: 'D5 the netted UTC-day residual is printed beside any window', run: true,
    anchor: '  if (nearADay(vd.hours)) {',
    replace: '  if (true) {',
    catches: 'the no-header block brings the left-out UTC-day residual back into a 31.9 h log' },

  { name: 'R1 a refused window does not say how many hours', run: true,
    anchor: "${vd.state === 'window-drift' ? `  ${vd.hours} h` : ''}",
    replace: '',
    catches: 'a refusal reads as the 1.8 h window or the 41 h one with no way to tell' },

  { name: 'R2 the refusal sentence is the old one', run: true,
    anchor: "`the two readings are ${vd.hours} h apart and a window is judged between ${MIN_WINDOW_H} and ${MAX_WINDOW_H} h`",
    replace: "'the vendor counter did not run continuously across the window'",
    catches: 'the log gives a reason that is not the reason' },

  { name: 'C1 the coverage line claims one closed day for any window', run: true,
    anchor: "say(`\\nCOVERAGE: ONE window of ${vd.hours} h, read for the closed day ${YESTERDAY}; ${series.length} reading(s) on file. knownCI is a`);",
    replace: "say(`\\nCOVERAGE: ONE closed day (${YESTERDAY}), ${series.length} reading(s) on file. knownCI is a`);",
    catches: 'a 31.9 h window is described as a day' },

  { name: 'V11 the vendor string is coerced without the absence guard',
    anchor: "  if (v === null || v === undefined || String(v).trim() === '') return null;",
    replace: '  if (false) return null;',
    catches: "Number(null) is 0, so a day the vendor never reported reads as a day it billed nothing" },

  { name: 'V12 a numeric string is rejected again',
    anchor: '  const n = Number(v);\n  return Number.isFinite(n) ? n : null;',
    replace: "  return typeof v === 'number' ? v : null;",
    catches: 'the exact 2026-09-19 failure — the vendor sends "76945" and every real reading is refused' },
  { name: 'V13 a null tally reads as nothing unreconciled',
    anchor: '  if (!Array.isArray(reconcileRows)) return null;',
    replace: '  if (!Array.isArray(reconcileRows)) return { credits: 0, calls: 0, sites: [] };',
    catches: 'an unreadable tally reports 0 unreconciled credits, so a residual that is entirely a kept estimate reads as entirely unexplained (Rule 99)' },

  { name: 'V14 reconciled rows counted as unreconciled',
    anchor: "    if (r.state !== 'no-header') continue;",
    replace: '    if (false) continue;',
    catches: 'every settled call is added to the named overcharge, which would make the residual look fully explained on any day' },

  // ── Task 1 of CC-CMD-2026-10-13-vendor-residual-window: the verdict is the window-aligned residual ──
  { name: 'W1 the verdict is computed against the UTC-day counter again',
    anchor: '  const window = residualVerdict(vd.vendorDay, lw.ledgerWindow, knownCI);',
    replace: '  const window = residualVerdict(vd.vendorDay, curr.day_used, knownCI);',
    catches: 'the offset is back in the verdict: the 10-12 pair reads -616 for -190 and the 10-23 pair reads the breach for health' },

  { name: 'W2 the ledger window is the later reading, not a difference of two',
    anchor: "  return { state: 'ok', ledgerWindow: delta };",
    replace: "  return { state: 'ok', ledgerWindow: c };",
    catches: 'a month-to-date total is differenced against one day of vendor spend' },

  { name: 'W3 an unreadable ledger is coerced instead of refused',
    anchor: "  if (typeof p !== 'number' || typeof c !== 'number' || !Number.isFinite(p) || !Number.isFinite(c)) {",
    replace: '  if (false) {',
    catches: 'null becomes 0 and an unmeasured window reads as a window we recorded nothing in (Rule 99)' },

  { name: 'W4 a ledger that fell inside the month is accepted',
    anchor: "  if (delta < 0) return { state: 'ledger-went-backwards', delta };\n",
    replace: '',
    catches: 'a bad reading is differenced as negative spend and the residual inflates by exactly that much' },

  { name: 'W5 judgeDay lets the ledger path past a vendor refusal',
    anchor: "  if (vd.state !== 'ok') return { state: vd.state, vd };",
    replace: "  if (false) return { state: vd.state, vd };",
    catches: 'the window path becomes a way round month-boundary, window-drift and no-data' },

  { name: 'W6 the verdict state is taken from the UTC-day diagnostic',
    anchor: '  return { state: window.state, vd, lw, window, utcDay };',
    replace: '  return { state: utcDay.state, vd, lw, window, utcDay };',
    catches: 'the printed residual is the window one while the state and the exit code are the old ones' },

  { name: 'W7 the UTC-day diagnostic is dropped from the log',
    anchor: "  L.push(`  residual against that       : ${j.utcDay.residual}   tolerance ${j.utcDay.tol}`);\n",
    replace: '',
    catches: 'the change cannot be seen without reading the code, which is done condition 3' },

  { name: 'W8 the diagnostic is no longer labelled as not the verdict',
    anchor: "  L.push(`  diagnostic, NOT the verdict : the UTC day's counter covers a different 24 hours than the window`);\n",
    replace: '',
    catches: 'two residuals on the page and nothing saying which one decides' },

  { name: 'W9 the window residual is no longer labelled as the verdict',
    anchor: '   <- the verdict`);',
    replace: '`);',
    catches: 'the same, from the other side' },

  { name: 'W10 the ledger the verdict differences against is not named',
    anchor: '(monthly.used at those two readings)`);',
    replace: '`);',
    catches: 'a reader cannot tell what the residual is a residual against' },

  { name: 'W11 the window ledger line is dropped from the log',
    anchor: "  L.push(`  our ledger, same window     : ${j.lw.ledgerWindow}   (monthly.used at those two readings)`);\n",
    replace: '',
    catches: 'the verdict cannot be checked by hand from the log' },

  // The wiring: only the run against the stub relay can see these.
  { name: 'W12 an unreadable ledger no longer fails the run',
    anchor: "if (j.state === 'ledger-unreadable' || j.state === 'ledger-went-backwards' || j.state === 'ci-unreadable') {",
    replace: 'if (false) {',
    catches: 'the run goes on with no ledger delta (and crashes or, worse, prints a residual) instead of failing with its reason', run: true },

  { name: 'W13 the run decides on the UTC-day residual',
    anchor: 'const v = j.window;',
    replace: 'const v = j.utcDay;',
    catches: 'the pure verdict is the window one and the run still exits on the old one', run: true },

  { name: 'W14 the judged day is never printed',
    anchor: 'for (const l of judgementLines(j, reading, { ...ci, fill: ciFill })) say(l);\n',
    replace: '',
    catches: 'the log has a verdict line and none of the figures behind it', run: true },

  { name: 'W15 the no-header estimate is netted against the window verdict',
    anchor: '  const after = j.utcDay.residual + nh.credits;',
    replace: '  const after = j.window.residual + nh.credits;',
    catches: 'a UTC-day tally is subtracted from a window figure: the same two-windows error, one line down', run: true },

  { name: 'W16 the month boundary exits non-zero',
    anchor: "  say(`\\nOK: reading stored. A verdict needs two readings inside one vendor billing month.`);\n  flush();\n  process.exit(0);",
    replace: "  say(`\\nOK: reading stored. A verdict needs two readings inside one vendor billing month.`);\n  flush();\n  process.exit(1);",
    catches: 'a refusal that expires turns the run red every month rollover', run: true },
  // ── review of Task 1 (2026-11-01): the ledger's source, the CI rows as a reading, the window tolerance, the operand lines, the series ──
  { name: 'X1 a ledger served from KV is accepted as the D1 ledger',
    anchor: "m.source === 'd1' && ",
    replace: '',
    catches: 'the KV correction counter (tens, against a month total of tens of thousands) becomes the baseline and corrupts two verdicts' },

  { name: 'X2 the ledger source is not kept beside a null ledger',
    anchor: "    ledger_source: m && typeof m === 'object' && typeof m.source === 'string' ? m.source : null,\n",
    replace: '',
    catches: 'a null ledger with no reason in the series, a mystery for the next reader' },

  { name: 'X3 a D1 answer that says success:false is read as rows',
    anchor: "  if (body.success !== true) return { ok: false, why: `success is ${JSON.stringify(body.success)}${body.error ? ` (${String(body.error).slice(0, 80)})` : ''}` };\n",
    replace: '',
    catches: 'an error body with no results array is not caught here, and one with one is read as CI spend' },

  { name: 'X4 the HTTP status of the D1 answer is ignored',
    anchor: "  if (!(Number.isInteger(status) && status >= 200 && status < 300)) return { ok: false, why: `HTTP ${status}` };\n",
    replace: '',
    catches: 'a 401 or 500 whose body happens to parse is read as an answer' },

  { name: 'X5 unread CI spend is defaulted to 0 in the verdict',
    anchor: "  if (typeof knownCI !== 'number' || !Number.isFinite(knownCI)) return { state: 'ci-unreadable', vd, lw };\n",
    replace: '',
    catches: 'the 10-12 pair with its CI rows unread reads tracks-the-bill with a residual of 10' },

  { name: 'X6 the run passes unread CI as 0',
    anchor: 'const j = judgeDay(prev, reading, ci === null ? null : ci.credits);',
    replace: 'const j = judgeDay(prev, reading, ci === null ? 0 : ci.credits);',
    catches: 'the pure function is strict and the run defaults anyway: a 500 from D1 turns a finding green', run: true },

  { name: 'X7 the D1 read does not send the relay secret',
    anchor: "headers: { 'Content-Type': 'application/json', 'X-FIELD-Relay': GATE },",
    replace: "headers: { 'Content-Type': 'application/json' },",
    catches: 'every live run gets a 401 and, before this change, silently read CI spend as 0', run: true },

  { name: 'X8 the CI window has no upper bound',
    anchor: 'if (ciWhy === null) ci = ciSpendInInterval(allRows, prev.at, reading.at);',
    replace: "if (ciWhy === null) ci = ciSpendInInterval(allRows, prev.at, '9999-01-01T00:00:00Z');",
    catches: 'CI spend after this reading is subtracted from this window', run: true },

  { name: 'X9 the CI window has no lower bound',
    anchor: 'if (ciWhy === null) ci = ciSpendInInterval(allRows, prev.at, reading.at);',
    replace: "if (ciWhy === null) ci = ciSpendInInterval(allRows, '2000-01-01T00:00:00Z', reading.at);",
    catches: 'the SQL returns the whole UTC day of the previous reading, so CI spend before the window is subtracted', run: true },

  { name: 'X10 the watch asks for today instead of yesterday',
    anchor: 'const YESTERDAY = new Date(Date.now() - 86400000).toISOString().slice(0, 10);',
    replace: 'const YESTERDAY = new Date(Date.now()).toISOString().slice(0, 10);',
    catches: 'a day still running is compared against a closed window', run: true },

  { name: 'X11 the watch asks for the day before yesterday',
    anchor: 'const YESTERDAY = new Date(Date.now() - 86400000).toISOString().slice(0, 10);',
    replace: 'const YESTERDAY = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);',
    catches: 'the diagnostic and the stored reading carry the wrong day', run: true },

  { name: 'X12 the reading is not written to the series',
    anchor: "writeFileSync(SERIES, JSON.stringify(series.slice(-90), null, 2) + '\\n');\n",
    replace: '',
    catches: 'the next run has no baseline and every window after this one is no-data', run: true },

  { name: 'X13 the reading is stored without its ledger',
    anchor: 'series.push(reading);',
    replace: 'series.push({ ...reading, ledger_month_used: null });',
    catches: 'the next window has no ledger baseline and fails ledger-unreadable on every healthy run', run: true },

  { name: 'X14 the series keeps only the last row',
    anchor: 'series.slice(-90)',
    replace: 'series.slice(-1)',
    catches: 'the history every other watch reads is truncated to one row', run: true },

  { name: 'X15 the window tolerance follows the ledger instead of the vendor',
    anchor: '  const window = residualVerdict(vd.vendorDay, lw.ledgerWindow, knownCI);',
    replace: '  const window = (() => { const r = residualVerdict(vd.vendorDay, lw.ledgerWindow, knownCI); return { ...r, tol: toleranceFor(lw.ledgerWindow) }; })();',
    catches: 'the allowance shrinks as the ledger under-reports, so the worse the defect the easier it passes' },

  { name: 'X16 the vendor window line is dropped from the log',
    anchor: "  L.push(`  vendor billed in the window : ${j.vd.vendorDay}   (${j.vd.hours} h between the two readings)`);\n",
    replace: '',
    catches: 'the first operand of the verdict cannot be read off the log' },

  { name: 'X17 the known CI line is dropped from the log',
    anchor: "  L.push(`  known CI spend              : ${ci.credits}   (${ci.runs} run(s), ${ci.undated} undated)`);\n",
    replace: '',
    catches: 'the subtracted operand cannot be read off the log' },

  { name: 'X18 the daily counter line is dropped from the log',
    anchor: "  L.push(`  our daily counter (UTC day) : ${curr.day_used}`);\n",
    replace: '',
    catches: 'the diagnostic residual is printed with no operand' },

  { name: 'X19 the monthly ledger reading is not printed',
    anchor: "say(`  our monthly ledger now : ${reading.ledger_month_used}`);\n",
    replace: '',
    catches: 'the stored ledger value is not in the log', run: true },

  { name: 'X20 a fall of up to 99 in the ledger is tolerated',
    anchor: "  if (delta < 0) return { state: 'ledger-went-backwards', delta };",
    replace: "  if (delta < -99) return { state: 'ledger-went-backwards', delta };",
    catches: 'a small bad reading is differenced as negative spend' },

  { name: 'X21 a non-finite ledger is accepted',
    anchor: " || !Number.isFinite(p) || !Number.isFinite(c)) {",
    replace: ") {",
    catches: 'NaN and Infinity pass the number check' },

  // THE CI SOURCES (added 2026-12-03, after the fill the watch would have called a breach). Each one is a way for a runner script's spend to go back to
  // reading as UNEXPLAINED, or for an unreadable source to read as a quiet day. F1-F4 are in the lib; F5-F11 are in the watch's live half and are
  // visible only to the whole-run check (`run: true`), because the self-test never calls the relay.
  { name: 'F1 the targeted fill is dropped from the CI sources', file: LIB,
    anchor: "  { name: 'targeted-odds-fill',\n    sql: `SELECT spent_at AS completed_at, credits AS credits_used FROM ${SPEND_TABLE} WHERE spent_at >= ?` },\n",
    replace: '',
    catches: 'every approved fill is a 180-credit breach again, and the pairing watch says a guard has stopped guarding' },

  { name: 'F2 the fill\'s credits are not aliased to credits_used', file: LIB,
    anchor: 'credits AS credits_used FROM ${SPEND_TABLE}',
    replace: 'credits FROM ${SPEND_TABLE}',
    catches: 'the rows come back with no credits_used: undated, subtracted as nothing' },

  { name: 'F3 the fill\'s timestamp is not aliased to completed_at', file: LIB,
    anchor: 'SELECT spent_at AS completed_at,',
    replace: 'SELECT spent_at,',
    catches: 'the rows come back with no completed_at: undated, subtracted as nothing' },

  { name: 'F4 the watch reads a column the fill does not write as its credits', file: LIB,
    anchor: 'credits AS credits_used',
    replace: 'id AS credits_used',
    catches: 'a table that exists and a column that is the wrong one: a number that is not the spend' },

  { name: 'F14 the producer renames the credits column the watch reads', file: PRODUCER,
    anchor: 'credits INTEGER NOT NULL, spent_at TEXT NOT NULL,',
    replace: 'credits_billed INTEGER NOT NULL, spent_at TEXT NOT NULL,',
    catches: 'the watch subtracts a column that no longer exists: a quiet day, and 180 credits UNEXPLAINED' },

  { name: 'F15 the producer stops writing the timestamp when it records a pair', file: PRODUCER,
    // Re-anchored 2026-12-06, locally and BEFORE the push: the watches stopped reading the ledger's INSERT (which a re-buy replaces) and read the
    // spend log's, so this names the lib's INSERT. The two earlier re-anchors (2026-12-03 and 12-04) were for the ledger's column list, which is
    // still pinned by scripts/mutate-dead-pairs.mjs (W2, W3).
    anchor: '(sport, date, credits, spent_at, source)\n       VALUES (?,?,?,?,?)',
    replace: '(sport, date, credits, source)\n       VALUES (?,?,?,?)',
    catches: 'a column that is created and never written reads as no spend, with the table looking healthy' },

  { name: 'F5 a CI source that cannot be read is skipped', run: true,
    anchor: '      if (!c.ok) { ciWhy = c.why; break; }',
    replace: '      if (!c.ok) { continue; }',
    catches: "the fill's table failing reads as no fill, and the residual moves by the whole fill" },

  { name: 'F6 only the first CI source is read', run: true,
    anchor: '    for (const src of CI_SPEND_SOURCES) {',
    replace: '    for (const src of CI_SPEND_SOURCES.slice(0, 1)) {',
    catches: 'the fill is in the list and never asked for' },

  { name: 'F7 the fill\'s share is not passed to the log', run: true,
    anchor: '{ ...ci, fill: ciFill }',
    replace: '{ ...ci }',
    catches: 'the total is subtracted and the log never says from which table' },

  { name: 'F9 the fill line prints on every day', 
    anchor: '  if (ci.fill && ci.fill.runs > 0) L.push(',
    replace: '  if (ci.fill) L.push(',
    catches: 'a day with no fill reads as a day with a fill of 0 pairs' },

  { name: 'F10 the lower bound is not bound', run: true,
    anchor: '        body: JSON.stringify({ sql: src.sql, params: [prev.at.slice(0, 10)] }),',
    replace: '        body: JSON.stringify({ sql: src.sql, params: [] }),',
    catches: 'D1 refuses a statement whose ? count differs from its params, and the watch cannot read any CI row' },

  { name: 'F12 the fill\'s share has no upper bound', run: true,
    anchor: "ciFill = ciSpendInInterval(c.rows, prev.at, reading.at);",
    replace: "ciFill = ciSpendInInterval(c.rows, prev.at, '9999-01-01T00:00:00Z');",
    catches: 'the log credits the fill with a row stamped after this reading' },

  { name: 'F13 the fill\'s share has no lower bound', run: true,
    anchor: "ciFill = ciSpendInInterval(c.rows, prev.at, reading.at);",
    replace: "ciFill = ciSpendInInterval(c.rows, '2000-01-01T00:00:00Z', reading.at);",
    catches: 'the log credits the fill with a row from before this window' },

  { name: 'F11 the fill\'s share is the whole total', run: true,
    anchor: "      if (src.name === 'targeted-odds-fill') ciFill = ciSpendInInterval(c.rows, prev.at, reading.at);",
    replace: "      if (src.name === 'targeted-odds-fill') ciFill = ciSpendInInterval(allRows, prev.at, reading.at);",
    catches: 'the log credits the fill with the backfill\'s spend' },
];


let caught = 0, skipped = 0;
for (const mut of MUTATIONS) {
  if (mut.run && !WITH_RUN) { skipped++; console.log(`SKIPPED    ${mut.name}  (only the run check can see it: pass --with-run)`); continue; }
  const FILE = mut.file || WATCH;
  const original = fs.readFileSync(FILE, 'utf8');
  const hits = original.split(mut.anchor).length - 1;
  if (hits !== 1) {
    console.log(`FAIL       ${mut.name}\n            anchor matched ${hits} times, expected 1 — NOTHING MUTATED.`);
    continue;
  }
  fs.writeFileSync(FILE, original.replace(mut.anchor, mut.replace));
  if (fs.readFileSync(FILE, 'utf8') === original) {
    console.log(`FAIL       ${mut.name}\n            file unchanged — NOTHING MUTATED.`);
    continue;
  }
  const bySelf = spawnSync('node', SELF, { stdio: 'ignore' }).status !== 0;
  const byRun = WITH_RUN && spawnSync('node', RUN, { stdio: 'ignore' }).status !== 0;
  fs.writeFileSync(FILE, original);
  const red = bySelf || byRun;
  console.log(`${red ? 'CAUGHT    ' : 'NOT CAUGHT'} ${mut.name}${red ? `  [${bySelf ? 'self-test' : ''}${bySelf && byRun ? ' + ' : ''}${byRun ? 'run check' : ''}]` : ''}\n            (${mut.catches})`);
  if (red) caught++;
}

console.log(`\n${caught} of ${MUTATIONS.length - skipped} mutations caught${skipped ? ` (${skipped} more need --with-run and were NOT run)` : ''}.`);
console.log(`COVERAGE: the pure functions (self-test)${WITH_RUN ? ' and the whole run against a STUB relay that speaks the routes\' real shapes (run check)' : '; the run check was NOT part of this run (no --with-run)'}.`);
console.log(`It does NOT exercise the real /budget/odds, the real D1 read or the committed series —`);
console.log(`sandbox egress to the relay is blocked, and dispatching the workflow splits the next`);
console.log(`vendor window, so those are verified by the next scheduled run.`);
process.exit(caught === MUTATIONS.length - skipped ? 0 : 1);
