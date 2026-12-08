#!/usr/bin/env node
// Is our record of spend right? The only odds question with money attached.
//
// Three watches already compare our counters to EACH OTHER —
// odds-attribution-gap and odds-site-drift (odds:daily:* vs the sum of
// odds:site:*) and odds-pairing-rate (the monthly ledger vs the vendor, over
// irregular intervals). None of them establishes which counter is RIGHT, and on
// 2026-09-19 the site-vs-daily gap was measured going BOTH ways (+397, +324,
// then -16), so at least one of them is wrong some of the time. by_site, which
// two of those watches cover, has no code consumer in either repo and cannot
// overspend anything.
//
// The vendor's bill is the only authority. The open claim this exists to settle:
//
//   If odds:daily:* under-counts, real spend exceeded 3800 on every day that
//   "closed at the cap" — and 2026-09-15 and 09-16 both read exactly 3800/3800.
//
// NOT THE STANDING OFFSET. The ~19,700 provider-vs-ledger cumulative difference
// is a level across an unknown history and explains nothing. This is a DELTA
// over ONE vendor window (between two readings of this watch) against our
// monthly ledger over the same window, with the closed UTC day's counter printed
// beside it as a diagnostic.
//
// WHY A NEW SCHEDULE RATHER THAN THE EXISTING SERIES. The pairing watch's
// readings land wherever the runner fires, and the measured scheduled-run delay
// here is 104-405 minutes, so no two of them bound a UTC day. This runs once at
// 00:10 and reads YESTERDAY by explicit date — the same delay-immunity the
// attribution watch already carries.
//
// THE VERDICT IS THE WINDOW-ALIGNED RESIDUAL (docs/CC-CMD-2026-10-13-vendor-residual-window.md,
// Task 1). The vendor side is a difference between two READING instants, and the
// UTC day's counter covers a different 24 hours: on 2026-10-12 the vendor window
// ran 05:48Z to 06:42Z the next day, and about 510 of that day's 3,799 credits
// landed before it opened. So the verdict differences the vendor over the window
// against `monthly.used` (the ledger) over the SAME two readings, which every
// series row already carries, and the UTC-day counter stays as a labelled
// diagnostic. "Same two readings" is exact to about a minute: the vendor figure is
// the header of a response the relay's edge may have cached for up to 60 s, while
// the ledger is read live in the same request, and that is far inside the tolerance.
// The ledger is not the counter the CEILING reads (odds:daily:*); scripts/watch-odds-daily-vs-monthly.mjs
// is the watch that says whether those two agree. On the committed series, 2026-10-23 read `counter-under-counts`
// (+75) against the UTC day and exactly 0 against the window: that "breach" was
// the offset.
//
// READ-ONLY AND FREE: /budget/odds returns a CACHED vendor response header; it
// issues no vendor call. One D1 SELECT per CI source (the backfill's table and the
// targeted fill's; scripts/lib/ci-spend.mjs). No credits.
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { ciSpendInInterval, CI_SPEND_SOURCES } from './lib/ci-spend.mjs';
import { SPEND_TABLE, SPEND_DDL, SPEND_INSERT } from './lib/fill-spend.mjs';

const RELAY  = process.env.RELAY_BASE || 'https://field-relay-nba.jeffunglesbee.workers.dev';
const GATE   = process.env.RELAY_SHARED_SECRET;
const SERIES = 'outbox/odds-daily-vs-vendor-series.json';

export const TOLERANCE_FLOOR = 50;
export const TOLERANCE_PCT   = 0.05;
export const RESET_FLOOR     = 1000;

// THE WINDOW A READING IS JUDGED OVER, in hours, inclusive at both ends: the owner's `redesign` of 2026-12-08 (docs/CC-CMD-2026-09-19-daily-vs-vendor.md, Note
// 2026-12-05, way 2). It was 22 to 26. Over 60 scheduled readings the gap between two ran 22.1 to 31.9 h and the newest 12 left 22 to 26 h five times, so that rule
// refused a verdict on days this watch had measured perfectly well, and it was kept alive by hand dispatches that moved the baseline (Note 2026-12-08). Under 20 h
// two readings are too close to measure anything (a scheduled reading 1.8 h after a dispatched one); over 40 h a window is too coarse to place a breach in time and
// a day may have been skipped.
export const MIN_WINDOW_H = 20;
export const MAX_WINDOW_H = 40;
// THE UTC-DAY DIAGNOSTIC IS PRINTED ONLY NEAR ONE DAY. It is the closed UTC day's counter, which covers 24 hours, so it is comparable to the window only when the
// window is about a day; beside any other length it would put a number on the page that measures a different span.
export const DAY_BAND_H = [22, 26];
export const nearADay = (hours) => Number.isFinite(hours) && hours >= DAY_BAND_H[0] && hours <= DAY_BAND_H[1];

/** max(50, 5% of the vendor's day). Matches the pairing watch rather than
 *  inventing a second standard for the same kind of judgement. */
export function toleranceFor(vendorDay) {
  return Math.max(TOLERANCE_FLOOR, Math.round(TOLERANCE_PCT * Math.abs(Number(vendorDay) || 0)));
}

/** The reading, or the reason there isn't one.
 *  Task 0a of the CC-CMD, made permanent: the three numbers live at
 *  budget.provider.requests_used, budget.monthly.used and budget.daily.used,
 *  and `day` must be the date we ASKED for. A route that silently ignored
 *  ?date= would otherwise hand back today and be compared against yesterday. */
function _vendorNum(v) {
  if (v === null || v === undefined || String(v).trim() === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function readingFrom(body, wantDay, at) {
  const d = body && body.daily;
  if (!d || typeof d !== 'object') return { ok: false, why: 'no `daily` block in the response' };
  if (d.date !== wantDay) return { ok: false, why: `asked for ${wantDay}, got ${JSON.stringify(d.date)} — ?date= was not honoured` };
  if (d.is_today === true) return { ok: false, why: `${wantDay} is still running; a day must be CLOSED before its total means anything` };
  if (typeof d.used !== 'number') return { ok: false, why: `daily.used is ${JSON.stringify(d.used)}, not a number` };
  // THE VENDOR SENDS A STRING. Measured 2026-09-19, live: "76945". The pairing
  // watch already carries a case for it — "the provider sends a STRING; it must
  // still subtract" — and that file was read the same day this one was written
  // without the fact being applied. A typeof check rejected the only shape the
  // route actually returns and the first live run failed on real data.
  //
  // So: a numeric string IS a number. null, undefined and '' are not, and they
  // are still refused rather than coerced — Number(null) is 0 and would report
  // a day the vendor never told us about as a day it billed nothing (Rule 99).
  const v = _vendorNum(body?.provider?.requests_used);
  if (v === null) return { ok: false, why: `provider.requests_used is ${JSON.stringify(body?.provider?.requests_used)} — absent or unparseable; null is NOT zero (Rule 99)` };
  // THE LEDGER IS A LEDGER ONLY WHEN THE ROUTE READ D1. peekMonthlyOdds serves
  // `source: 'kv-d1-unreadable'` with the KV counter when its D1 read throws, and
  // since the D1 cutover that KV value is a small correction counter, far below
  // the real month total. Stored as the baseline it would corrupt this window's
  // verdict AND the next one. So anything but a finite number from source 'd1' is
  // stored as null (unreadable) and the source is kept beside it as evidence.
  const m = body && body.monthly;
  const ledgerOk = !!m && typeof m === 'object' && m.source === 'd1' && typeof m.used === 'number' && Number.isFinite(m.used);
  return { ok: true, reading: {
    at, day: wantDay, day_used: d.used, ceiling: d.ceiling ?? null,
    vendor_month_used: v, ledger_month_used: ledgerOk ? m.used : null,
    ledger_source: m && typeof m === 'object' && typeof m.source === 'string' ? m.source : null,
  } };
}

/** The vendor's spend for the day between two readings.
 *  Refuses rather than smooths, in three cases that all look like a number:
 *   - no baseline        -> no-data, never 0 (Rule 99)
 *   - a month boundary   -> the vendor counter resets, so the delta is negative
 *                           and is not spend. Caught two ways, because either
 *                           signal alone can miss: a differing UTC month, and a
 *                           large negative delta (a billing cycle need not land
 *                           on the 1st).
 *   - an unreadable side -> unknown */
export function vendorDay(prev, curr) {
  if (!prev) return { state: 'no-data' };
  const p = prev.vendor_month_used, c = curr.vendor_month_used;
  if (typeof p !== 'number' || typeof c !== 'number') return { state: 'unreadable' };
  const pm = String(prev.at).slice(0, 7), cm = String(curr.at).slice(0, 7);
  if (pm !== cm) return { state: 'month-boundary', from: pm, to: cm };
  const delta = c - p;
  if (delta < -RESET_FLOOR) return { state: 'counter-reset', delta };
  // THE TWO SIDES MUST MEASURE THE SAME WINDOW, AND SINCE 2026-10-13 THEY DO.
  // This refusal was written when `ourDay` was a clean 24h UTC calendar day read
  // by explicit date, against a vendor side that is a difference between two
  // READING timestamps; scheduled runs in this repo drift by hours, so a run at
  // 00:10 followed by one at 04:30 differenced 28.3 hours of vendor spend against
  // 24 hours of ours, and the extra 4.3 hours landed in the residual as a
  // shortfall that is not one.
  //
  // Since Task 1 of docs/CC-CMD-2026-10-13-vendor-residual-window.md the verdict's
  // ledger side is taken at the SAME two readings (ledgerWindow) and so is the
  // known CI spend, so a long window no longer manufactures a shortfall; and the
  // tolerance is 5% of the window's OWN vendor spend, so it scales with the window.
  //
  // THE BOUNDS WERE WIDENED FROM 22-26 h TO 20-40 h ON 2026-12-08, by the owner
  // (`redesign`; MIN_WINDOW_H, and Note 2026-12-05 and Note 2026-12-08 in
  // docs/CC-CMD-2026-09-19-daily-vs-vendor.md). This comment used to reserve that
  // as "a separate decision" because two things still assumed about a day: the
  // UTC-day diagnostic, which is now printed only when the window is 22 to 26 h
  // (nearADay), and the tolerance, which scales with the window as above.
  //
  // A window under 20 h or over 40 h is still REFUSED rather than corrected,
  // because correcting it needs a model of when spend happens and no such model is
  // measured. A skipped day with a stated reason beats a day with a wrong number
  // in it.
  const hours = (Date.parse(curr.at) - Date.parse(prev.at)) / 3600000;
  if (!Number.isFinite(hours)) return { state: 'unreadable' };
  if (hours < MIN_WINDOW_H || hours > MAX_WINDOW_H) return { state: 'window-drift', hours: Math.round(hours * 10) / 10 };
  return { state: 'ok', vendorDay: delta, hours: Math.round(hours * 10) / 10 };
}

/** What a window says about our counter.
 *  residual = vendorDay - ourSpend - knownCI, and it is an UPPER bound: knownCI is
 *  what odds-backfill and targeted-odds-fill record about themselves
 *  (CI_SPEND_SOURCES), so any OTHER direct-vendor script is not subtracted.
 *  `ourSpend` is the ledger
 *  over the vendor's window for the verdict (judgeDay) and the closed UTC day's
 *  counter for the diagnostic. */
/**
 * The part of an overcharge that is already named, so the residual stops
 * carrying it silently (Rule 91).
 *
 * `no-header` is reconcile's state for a call whose response had no
 * x-requests-last to settle the estimate against, so the estimate stood. On
 * 2026-10-11 the only site ever in it was `ambientFetchLiveOdds`, calling
 * `/v4/sports/{sport}/odds-live` — a path the vendor 404s (run 38186065943).
 * A 404 is billed nothing and carries no usage header, so every one of those
 * credits was ours alone: 2074 on 2026-10-10 against a residual of -1967.
 *
 * NULL, NOT ZERO, when the tally cannot be read. "Nothing was unreconciled"
 * and "we could not find out" are different answers and only one of them
 * explains a residual. That covers a row as well as the array: a row that is
 * not an object, or a no-header row whose credits_kept or n is not a number,
 * makes the whole tally null. It used to be summed as 0 (`Number(x) || 0`), so
 * a row that lost its credits read as a day with fewer unreconciled estimates.
 */
export function noHeaderCredits(reconcileRows) {
  if (!Array.isArray(reconcileRows)) return null;
  let credits = 0, calls = 0;
  const sites = new Set();
  for (const r of reconcileRows) {
    if (!r || typeof r !== 'object') return null;
    if (r.state !== 'no-header') continue;
    if (!Number.isFinite(r.credits_kept) || !Number.isFinite(r.n)) return null;
    credits += r.credits_kept;
    calls += r.n;
    if (r.site) sites.add(r.site);
  }
  return { credits, calls, sites: [...sites].sort() };
}

export function residualVerdict(vendorDayCredits, ourDay, knownCI) {
  if (typeof vendorDayCredits !== 'number' || typeof ourDay !== 'number') {
    return { state: 'unreadable', residual: null };
  }
  const residual = vendorDayCredits - ourDay - (Number(knownCI) || 0);
  // The tolerance is a fraction of the VENDOR's day, never of ours. Using ours
  // makes the allowance shrink exactly as our counter under-reports, so the
  // worse the defect the easier the check is to pass.
  const tol = toleranceFor(vendorDayCredits);
  if (Math.abs(residual) <= tol) return { state: 'tracks-the-bill', residual, tol };
  if (residual > 0) return { state: 'counter-under-counts', residual, tol };
  return { state: 'we-overcharge-ourselves', residual, tol };
}

/** The CI rows out of the /d1/execute answer, or the reason there are none.
 *  The route's contract (src/index.js, POST /d1/execute): success is
 *  `{ success: true, results: [row, ...], meta }`, FLAT; failure is HTTP 401 with
 *  the text `unauthorized`, or 400/403/500 with `{ ok: false, error }`. Anything
 *  that is not exactly the success shape is unreadable. It must not become an
 *  empty list: known CI spend is SUBTRACTED, so reading "no CI rows" for "could
 *  not read the CI rows" shifts the residual by up to a whole day's backfill and,
 *  now that the residual is small, can turn a finding green (a 500 on the
 *  10-12 pair read tracks-the-bill with a residual of 10). */
export function ciRowsFrom(status, body) {
  if (!(Number.isInteger(status) && status >= 200 && status < 300)) return { ok: false, why: `HTTP ${status}` };
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, why: 'the answer is not a JSON object' };
  if (body.success !== true) return { ok: false, why: `success is ${JSON.stringify(body.success)}${body.error ? ` (${String(body.error).slice(0, 80)})` : ''}` };
  if (!Array.isArray(body.results)) return { ok: false, why: 'results is not an array' };
  return { ok: true, rows: body.results };
}

/** Our monthly ledger's spend between the SAME two readings the vendor delta
 *  uses. Taken at the reading instants, so it covers the vendor's window rather
 *  than a UTC day. Refuses, never defaults:
 *   - a missing or non-numeric side -> ledger-unreadable. `Number(null)` is 0
 *     and would read an unmeasured window as a window we recorded nothing in
 *     (Rule 99), and a numeric STRING is refused too: the route sends the ledger
 *     as a number and a string means the shape changed.
 *   - a negative delta -> ledger-went-backwards. vendorDay has already refused a
 *     month change, so inside one month the ledger only grows; a fall is a
 *     defect in a reading, not a refund. */
export function ledgerWindow(prev, curr) {
  const p = prev && prev.ledger_month_used, c = curr && curr.ledger_month_used;
  if (typeof p !== 'number' || typeof c !== 'number' || !Number.isFinite(p) || !Number.isFinite(c)) {
    return { state: 'ledger-unreadable' };
  }
  const delta = c - p;
  if (delta < 0) return { state: 'ledger-went-backwards', delta };
  return { state: 'ok', ledgerWindow: delta };
}

/** The day, judged. One function for the run and for the self-test, so what the
 *  self-test pins on the real pairs is the code that runs and not a copy of it.
 *
 *  `state` is the vendor refusal (no-data, month-boundary, counter-reset,
 *  window-drift, unreadable), a failure to measure (ledger-unreadable,
 *  ledger-went-backwards, ci-unreadable), or the verdict. The verdict, `window`, is the vendor
 *  window against the ledger over that window. `utcDay` is the same arithmetic
 *  against the closed UTC day's counter and is a DIAGNOSTIC: it measures a
 *  different 24 hours, so it never sets `state`. */
export function judgeDay(prev, curr, knownCI) {
  const vd = vendorDay(prev, curr);
  if (vd.state !== 'ok') return { state: vd.state, vd };
  const lw = ledgerWindow(prev, curr);
  if (lw.state !== 'ok') return { state: lw.state, vd, lw };
  // Known CI spend is subtracted, so it has to be KNOWN: null means the read failed,
  // and a defaulted 0 would put an unmeasured quantity into the verdict (Rule 99).
  if (typeof knownCI !== 'number' || !Number.isFinite(knownCI)) return { state: 'ci-unreadable', vd, lw };
  const window = residualVerdict(vd.vendorDay, lw.ledgerWindow, knownCI);
  const utcDay = residualVerdict(vd.vendorDay, curr.day_used, knownCI);
  return { state: window.state, vd, lw, window, utcDay };
}

/** The numbers of a judged day as log lines, both figures, each labelled for
 *  what it is. A pure function so the self-test can pin the labels: a reader of
 *  the log must be able to tell which residual is the verdict. */
export function judgementLines(j, curr, ci) {
  const L = [];
  L.push(`  vendor billed in the window : ${j.vd.vendorDay}   (${j.vd.hours} h between the two readings)`);
  L.push(`  our ledger, same window     : ${j.lw.ledgerWindow}   (monthly.used at those two readings)`);
  L.push(`  known CI spend              : ${ci.credits}   (${ci.runs} run(s), ${ci.undated} undated)`);
  if (ci.fill && ci.fill.runs > 0) L.push(`  of which targeted-odds-fill : ${ci.fill.credits}   (${ci.fill.runs} call(s), odds_fill_spend)`);
  L.push(`  residual (window-aligned)   : ${j.window.residual}   tolerance ${j.window.tol}   <- the verdict`);
  if (nearADay(j.vd.hours)) {
    L.push(`  diagnostic, NOT the verdict : the UTC day's counter covers a different 24 hours than the window`);
    L.push(`  our daily counter (UTC day) : ${curr.day_used}`);
    L.push(`  residual against that       : ${j.utcDay.residual}   tolerance ${j.utcDay.tol}`);
  } else {
    // Said, not silently dropped: absent is not zero (Rule 99), and a reader of the log must be able to tell a left-out figure from a missing one.
    L.push(`  diagnostic, NOT the verdict : not printed — the window is ${j.vd.hours} h and the UTC day's counter covers 24, so the two are not comparable`);
  }
  return L;
}

if (process.argv.includes('--self-test')) {
  let bad = 0, total = 0;
  const one = (label, got, want, why) => { total++; return JSON.stringify(got) === JSON.stringify(want)
    ? console.log(`  PASS  ${label} -> ${JSON.stringify(got)}  (${why})`)
    : (bad++, console.log(`  FAIL  ${label}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}  (${why})`)); };

  const B = (day, used, vendor, today = false) => ({
    daily: { date: day, used, is_today: today, ceiling: 3800 },
    provider: { requests_used: vendor }, monthly: { used: 1 },
  });

  one('the three numbers, one endpoint', readingFrom(B('2026-09-18', 1646, 70000), '2026-09-18', 't').reading.day_used, 1646,
      'budget.daily.used and budget.provider.requests_used, read together');
  one('a route that ignored ?date=', readingFrom(B('2026-09-19', 10, 7), '2026-09-18', 't').ok, false,
      'today silently compared against yesterday is the whole measurement, wrong');
  one('a day still running is refused', readingFrom(B('2026-09-18', 10, 7, true), '2026-09-18', 't').ok, false,
      'a partial total against a full vendor delta manufactures a shortfall');
  one('an unreadable vendor figure', readingFrom({ daily: { date: 'd', used: 1, is_today: false }, provider: {} }, 'd', 't').ok, false,
      'Number(null) is 0 and the day would read as free (Rule 99)');
  // The live shape, and the one the first run died on. The vendor returns the
  // header value as a STRING; rejecting it rejects every real reading.
  one('THE VENDOR SENDS A STRING',
      readingFrom({ daily: { date: 'd', used: 1, is_today: false }, provider: { requests_used: '76945' } }, 'd', 't').reading.vendor_month_used,
      76945, 'measured live 2026-09-19 — a typeof check refused the only shape the route returns');
  one('an empty string is still absent',
      readingFrom({ daily: { date: 'd', used: 1, is_today: false }, provider: { requests_used: '' } }, 'd', 't').ok, false,
      "Number('') is 0, which is the same collapse wearing a different type");
  one('a non-numeric string is absent',
      readingFrom({ daily: { date: 'd', used: 1, is_today: false }, provider: { requests_used: 'n/a' } }, 'd', 't').ok, false,
      'NaN must not become a vendor delta');

  const R = (at, vendor) => ({ at, vendor_month_used: vendor });
  one('no baseline is no-data', vendorDay(null, R('2026-09-19T00:10:00Z', 100)).state, 'no-data',
      'absent is not a zero-spend day');
  one('an ordinary day', vendorDay(R('2026-09-18T00:10:00Z', 68000), R('2026-09-19T00:10:00Z', 70000)).vendorDay, 2000,
      'the vendor cumulative differenced over one UTC day');
  one('THE MONTH BOUNDARY', vendorDay(R('2026-09-30T00:10:00Z', 70000), R('2026-10-01T00:10:00Z', 900)).state, 'month-boundary',
      'the vendor counter resets; the negative delta is not a refund and not spend');
  one('a reset off the 1st', vendorDay(R('2026-09-04T00:10:00Z', 70000), R('2026-09-05T00:10:00Z', 120)).state, 'counter-reset',
      'a billing cycle need not land on the 1st, so magnitude catches what the month check misses');
  // THE WINDOW IS JUDGED BETWEEN 20 AND 40 HOURS, INCLUSIVE (the owner's `redesign` of 2026-12-08; docs/CC-CMD-2026-09-19-daily-vs-vendor.md,
  // Note 2026-12-05, way 2). The runner drifts by hours here: over 60 scheduled readings the gap between two ran 22.1 to 31.9 h, and the newest 12
  // left 22 to 26 h five times. A rule that refused everything outside one day refused a verdict on those days, and was kept alive by hand
  // dispatches that moved the baseline (Note 2026-12-08).
  one('A LATE RUN IS NOW JUDGED', vendorDay(R('2026-09-18T00:10:00Z', 68000), R('2026-09-19T04:30:00Z', 70000)).state, 'ok',
      '28.3 h: the ledger side is taken at the same two readings (Task 1 of CC-CMD 2026-10-13), so the extra 4.3 h is in both operands and books no shortfall');
  one('...and its hours are reported', vendorDay(R('2026-09-18T00:10:00Z', 68000), R('2026-09-19T04:30:00Z', 70000)).hours, 28.3,
      'the reader sees the window and does not assume a day');
  one('an early run under the floor is still refused', vendorDay(R('2026-09-18T04:30:00Z', 68000), R('2026-09-19T00:10:00Z', 70000)).state, 'window-drift',
      '19.7 h, under the 20 h floor');
  // The boundaries, on exact instants: inclusive at both ends, and one second outside is refused.
  const T0 = '2026-09-18T00:00:00Z';
  const plus = (secs) => new Date(Date.parse(T0) + secs * 1000).toISOString();
  one('EXACTLY 20 h is judged', vendorDay(R(T0, 1), R(plus(20 * 3600), 2)).state, 'ok', 'the floor is inclusive');
  one('one second under 20 h is refused', vendorDay(R(T0, 1), R(plus(20 * 3600 - 1), 2)).state, 'window-drift', 'the floor');
  one('EXACTLY 40 h is judged', vendorDay(R(T0, 1), R(plus(40 * 3600), 2)).state, 'ok', 'the ceiling is inclusive');
  one('one second over 40 h is refused', vendorDay(R(T0, 1), R(plus(40 * 3600 + 1), 2)).state, 'window-drift', 'the ceiling');
  one('the 1.8 h window of 2026-12-08 is refused', vendorDay(R('2026-12-08T09:01:33.330Z', 7809), R('2026-12-08T10:51:19.918Z', 7848)).state, 'window-drift',
      'a scheduled reading 1.8 h after a dispatched one: two readings that close together measure nothing');
  one('...and the refusal says how many hours', vendorDay(R('2026-12-08T09:01:33.330Z', 7809), R('2026-12-08T10:51:19.918Z', 7848)).hours, 1.8,
      'a refused window is as visible as a judged one');
  one('THE 26.9 h WINDOW OF 2026-12-08 is judged', vendorDay(R('2026-12-07T07:56:11.023Z', 7567), R('2026-12-08T10:51:19.918Z', 7848)).state, 'ok',
      'refused before this change for being 0.9 h over; a real pair of the committed series');
  one('the window is reported when it passes', vendorDay(R('2026-09-18T00:10:00Z', 68000), R('2026-09-19T01:00:00Z', 70000)).hours, 24.8,
      'inside the band, and the reader sees how far inside rather than inferring it');

  one('the counter tracks the bill', residualVerdict(2000, 1900, 80).state, 'tracks-the-bill', 'residual 20, inside max(50, 100)');
  one('THE BREACH SHAPE', residualVerdict(3000, 1900, 80).state, 'counter-under-counts',
      'the vendor billed 3000 where our day recorded 1900 and CI explains 80');
  one('the other direction', residualVerdict(1000, 1900, 0).state, 'we-overcharge-ourselves',
      'wasted headroom, not a breach — a different finding and it must not read as one');
  one('CI is subtracted, not ignored', residualVerdict(2000, 1000, 1000).state, 'tracks-the-bill',
      'a backfill day would otherwise report a breach every time it runs');
  one('the tolerance follows the VENDOR', residualVerdict(10000, 5000, 0).tol, 500,
      '5% of ours would be 250 and would shrink exactly as our counter under-reports');
  one('an unreadable side', residualVerdict(null, 1, 0).state, 'unreadable', 'never a number derived from a missing one');

  // The named part of an overcharge. Rule 99 on the null, because "nothing was
  // unreconciled" and "we could not read the tally" do not explain a residual
  // the same way.
  const NH = (rows) => noHeaderCredits(rows);
  const row = (site, state, n, kept) => ({ site, state, cache: 'EXPIRED', n, credits_kept: kept });
  one('an absent tally is null, not zero', NH(undefined), null, 'a missing tally explains nothing');
  one('a non-array is null too', NH({ site: 'x' }), null);
  one('an empty tally is a real zero', NH([]).credits, 0, 'read and empty is an answer');
  one('only no-header rows count',
      NH([row('a', 'no-header', 10, 20), row('b', 'reconciled', 99, 300)]).credits, 20,
      'a reconciled row has already been settled and is not part of the overcharge');
  one('calls are summed beside credits', NH([row('a', 'no-header', 10, 20), row('a', 'no-header', 5, 10)]).calls, 15);
  one('the sites are named', NH([row('b', 'no-header', 1, 2), row('a', 'no-header', 1, 2)]).sites.join(','), 'a,b',
      'the reader needs which site, not only how much');
  one('a cache-hit row is not an overcharge', NH([row('a', 'cache-hit', 9, 0)]).credits, 0,
      'reconcile already refunded those in full');
  one('a no-header row with no credits_kept is null, not a zero that hides it', NH([row('a', 'no-header', 10, undefined)]), null,
      'it used to be summed as 0 (Rule 99)');
  one('a no-header row with no n is null', NH([{ site: 'a', state: 'no-header', credits_kept: 20 }]), null);
  one('a number sent as a string is not a number', NH([row('a', 'no-header', 10, '20')]), null, 'the relay serves numbers');
  one('a row that is null makes the tally null, it is not skipped', NH([row('a', 'no-header', 10, 20), null]), null);
  one('a row that is not a no-header row is not read, so a gap in it does not make the tally unreadable',
      NH([{ site: 'b', state: 'reconciled', n: 3 }, row('a', 'no-header', 2, 4)]).credits, 4);

  // THE LEDGER ON THE VENDOR'S WINDOW. Pairs below are rows of
  // outbox/odds-daily-vs-vendor-series.json, verbatim, with the known CI spend
  // that day's log printed (200, 100, 160). They are READINGS, observed on the
  // relay; the arithmetic on them is the code under test.
  const S = (at, vendor, ledger, day) => ({ at, vendor_month_used: vendor, ledger_month_used: ledger, day_used: day });
  const lw = (p, c) => ledgerWindow(p, c);
  one('the ledger over a window', lw(S('2026-10-30T05:38:37.872Z', 35587, 47298, 1184), S('2026-10-31T05:29:25.893Z', 36032, 47989, 916)).ledgerWindow, 691,
      'a DIFFERENCE of two readings, not the later one');
  one('a ledger that did not move is a real zero', lw(S('a', 1, 500, 0), S('b', 1, 500, 0)).ledgerWindow, 0, 'read and unchanged is an answer');
  one('an absent ledger is unreadable, not zero', lw(S('a', 1, null, 0), S('b', 1, 500, 0)).state, 'ledger-unreadable', 'Number(null) is 0 (Rule 99)');
  one('so is an absent ledger on the later side', lw(S('a', 1, 500, 0), { at: 'b', vendor_month_used: 1 }).state, 'ledger-unreadable', 'a field that is not there');
  one('a numeric string is not a ledger', lw(S('a', 1, '500', 0), S('b', 1, 600, 0)).state, 'ledger-unreadable',
      'the route sends a number; a string means the shape changed');
  one('no baseline is unreadable too', lw(null, S('b', 1, 600, 0)).state, 'ledger-unreadable', 'nothing to difference');
  one('a ledger that fell inside a month is refused', lw(S('a', 1, 600, 0), S('b', 1, 500, 0)).state, 'ledger-went-backwards',
      'a fall is a bad reading, not a refund, and not negative spend');

  // THE REAL PAIRS. 2026-10-12 is the one the CC-CMD names: window residual
  // 3383 - 3373 - 200 = -190, and NOT the -616 the UTC-day counter gave.
  const P1012 = [S('2026-10-12T05:48:55.608Z', 11690, 21635, 3800), S('2026-10-13T06:42:50.011Z', 15073, 25008, 3799), 200];
  const P1023 = [S('2026-10-23T04:40:34.671Z', 29224, 40742, 1521), S('2026-10-24T04:28:56.763Z', 30035, 41453, 636), 100];
  const P1030 = [S('2026-10-30T05:38:37.872Z', 35587, 47298, 1184), S('2026-10-31T05:29:25.893Z', 36032, 47989, 916), 160];
  const J = ([p, c, ci]) => judgeDay(p, c, ci);
  one('THE 10-12 PAIR: window residual is -190', J(P1012).window.residual, -190, 'vendor 3383 - ledger 3373 - CI 200, the CC-CMD\'s figure');
  one('...and NOT -616', J(P1012).window.residual === -616, false, '-616 is the UTC-day counter (3383 - 3799 - 200) and is a different 24 hours');
  one('...the UTC-day diagnostic still reads -616', J(P1012).utcDay.residual, -616, 'kept, labelled, never the verdict');
  one('10-12 verdict', J(P1012).state, 'we-overcharge-ourselves', '|-190| is above max(50, 5% of 3383) = 169');
  one('THE 10-23 PAIR reads 0 against the window', J(P1023).window.residual, 0, 'vendor 811 - ledger 711 - CI 100');
  one('...so its verdict is health, not the breach', J(P1023).state, 'tracks-the-bill',
      'the UTC-day counter said counter-under-counts (+75) on this day; that was the offset');
  one('...and the UTC-day diagnostic would have said breach', J(P1023).utcDay.state, 'counter-under-counts',
      'the old verdict, now only a diagnostic');
  one('THE 10-30 PAIR window residual', J(P1030).window.residual, -406, 'vendor 445 - ledger 691 - CI 160');
  one('...against the UTC day it read', J(P1030).utcDay.residual, -631, '445 - 916 - 160');
  one('a window breach is still a breach', judgeDay(S('2026-09-18T00:10:00Z', 100, 100, 0), S('2026-09-19T00:10:00Z', 3100, 2000, 1900), 80).state, 'counter-under-counts',
      'vendor 3000, ledger 1900, CI 80: the ledger under-counted the window');
  one('the tolerance follows the VENDOR on the window path', J(P1012).window.tol, 169, '5% of 3383, not of our 3373 or 3799');

  // The refusals pass through judgeDay unchanged: the window path must not be
  // a way round them.
  const BOUNDARY = [S('2026-10-31T05:29:25.893Z', 36032, 47989, 916), S('2026-11-01T05:54:31.202Z', 171, 189, 1018), 0];
  one('THE REAL MONTH BOUNDARY (2026-11-01) is still refused', J(BOUNDARY).state, 'month-boundary',
      'vendor 36032 -> 171; the ledger reset too, and a negative window is not spend');
  one('a long window flows through judgeDay and is judged on the window-aligned residual',
      judgeDay(S('2026-09-18T00:10:00Z', 1, 1, 0), S('2026-09-19T04:30:00Z', 9, 9, 0), 0).state, 'tracks-the-bill', '28.3 h, vendor 8 against ledger 8: the window path is not a way round the refusals, and it is not refused for length either');
  one('a window under the floor is still refused through judgeDay', judgeDay(S('2026-09-18T04:30:00Z', 1, 1, 0), S('2026-09-19T00:10:00Z', 9, 9, 0), 0).state, 'window-drift', '19.7 h');
  one('a window over the ceiling is refused through judgeDay', judgeDay(S('2026-09-18T00:10:00Z', 1, 1, 0), S('2026-09-19T17:00:00Z', 9, 9, 0), 0).state, 'window-drift', '40.8 h');
  one('no baseline is still no-data', judgeDay(null, S('2026-09-19T00:10:00Z', 9, 9, 0), 0).state, 'no-data', 'a first reading');
  one('an unreadable ledger is its own state, with no residual',
      JSON.stringify([judgeDay(S('2026-09-18T00:10:00Z', 100, null, 0), S('2026-09-19T00:10:00Z', 900, 800, 700), 0).state,
                      'window' in judgeDay(S('2026-09-18T00:10:00Z', 100, null, 0), S('2026-09-19T00:10:00Z', 900, 800, 700), 0)]),
      JSON.stringify(['ledger-unreadable', false]), 'never a verdict computed from a defaulted zero');
  one('a ledger that fell is its own state',
      judgeDay(S('2026-09-18T00:10:00Z', 100, 900, 0), S('2026-09-19T00:10:00Z', 900, 800, 700), 0).state, 'ledger-went-backwards', 'inside one month');

  // The log must show both figures and say which is the verdict.
  const lines = judgementLines(J(P1012), P1012[1], { credits: 200, runs: 1, undated: 0 });
  one('THE LOG: the window residual is labelled as the verdict',
      lines.find((l) => l.includes('residual (window-aligned)')), '  residual (window-aligned)   : -190   tolerance 169   <- the verdict', 'the line a reader acts on');
  one('THE LOG: the UTC-day figure is present and labelled a diagnostic',
      [lines.find((l) => l.includes('NOT the verdict')), lines.find((l) => l.includes('residual against that'))],
      ['  diagnostic, NOT the verdict : the UTC day\'s counter covers a different 24 hours than the window', '  residual against that       : -616   tolerance 169'],
      'both numbers, so the change is visible without reading the code');
  one('THE LOG: the ledger window and its source are named',
      lines.find((l) => l.includes('our ledger, same window')), '  our ledger, same window     : 3373   (monthly.used at those two readings)', 'what the verdict differences against');

  // THE LEDGER IS READ ONLY FROM D1. A reading whose monthly.source is not 'd1' (the route falls back to a KV correction counter,
  // far below the real month total, when its D1 read throws) stores no ledger at all, so it cannot become a baseline.
  const MB = (monthly) => ({ daily: { date: 'd', used: 1, is_today: false }, provider: { requests_used: '5' }, monthly });
  one('the ledger counts when the route read D1', readingFrom(MB({ used: 47298, source: 'd1' }), 'd', 't').reading.ledger_month_used, 47298, 'the live shape');
  one('...and not when it fell back to KV', readingFrom(MB({ used: 61, source: 'kv-d1-unreadable', kv_used: 61 }), 'd', 't').reading.ledger_month_used, null,
      'a 61 stored as the baseline would corrupt this window and the next');
  one('...the source is kept as evidence', readingFrom(MB({ used: 61, source: 'kv-d1-unreadable' }), 'd', 't').reading.ledger_source, 'kv-d1-unreadable', 'a null with no reason is a mystery');
  one('a ledger with no source is not trusted', readingFrom(MB({ used: 47298 }), 'd', 't').reading.ledger_month_used, null, 'strict: the route always says');
  one('a string ledger is not a number', readingFrom(MB({ used: '47298', source: 'd1' }), 'd', 't').reading.ledger_month_used, null, 'the shape changed');
  one('no monthly block at all', readingFrom({ daily: { date: 'd', used: 1, is_today: false }, provider: { requests_used: '5' } }, 'd', 't').reading.ledger_month_used, null, 'absent is null, not 0');

  // THE CI ROWS ARE A READING TOO. The route's real success is FLAT: { success: true, results: [rows], meta }.
  const CIR = (status, body) => ciRowsFrom(status, body);
  one('the real flat success', CIR(200, { success: true, results: [{ completed_at: 'x', credits_used: 5 }], meta: {} }).rows.length, 1, 'src/index.js, POST /d1/execute');
  one('HTTP 500 {ok:false,error} is unreadable', CIR(500, { ok: false, error: 'boom' }).ok, false, 'not an empty list');
  one('HTTP 401 unauthorized is unreadable', CIR(401, null).why, 'HTTP 401', 'a missing or wrong secret');
  one('a 200 that says success:false is unreadable and says why', CIR(200, { success: false, error: 'table not allowed' }).why, 'success is false (table not allowed)', 'the reason is kept');
  one('a 200 whose results is not an array is unreadable', CIR(200, { success: true, results: 'x' }).ok, false, 'never read as no rows');
  one('the nested shape the old stub invented is NOT accepted', CIR(200, { results: [{ results: [{ completed_at: 'x', credits_used: 5 }] }] }).ok, false,
      'the real route never sends it, and two shapes were a fallback');
  one('no status is unreadable', CIR(undefined, { success: true, results: [] }).ok, false, 'a thrown fetch');
  one('an empty result is a real zero rows', CIR(200, { success: true, results: [] }).rows.length, 0, 'read and empty is an answer');

  const P1012b = [S('2026-10-12T05:48:55.608Z', 11690, 21635, 3800), S('2026-10-13T06:42:50.011Z', 15073, 25008, 3799)];
  one('UNREAD CI is a state of its own, with no residual', JSON.stringify([judgeDay(...P1012b, null).state, 'window' in judgeDay(...P1012b, null)]), JSON.stringify(['ci-unreadable', false]),
      'the 10-12 pair with CI defaulted to 0 reads tracks-the-bill (residual 10) and that is wrong');
  one('...so is NaN and undefined', JSON.stringify([judgeDay(...P1012b, NaN).state, judgeDay(...P1012b, undefined).state]), JSON.stringify(['ci-unreadable', 'ci-unreadable']), 'never coerced');
  one('...while a real 0 is a number', judgeDay(...P1012b, 0).state, 'tracks-the-bill', 'read and zero: 3383 - 3373 - 0 = 10');
  one('a vendor refusal still comes before the CI check', judgeDay(null, P1012b[1], null).state, 'no-data', 'the order of the refusals is unchanged');

  // Boundaries the earlier cases did not reach.
  one('a ledger that fell by 1 is refused', lw(S('a', 1, 501, 0), S('b', 1, 500, 0)).state, 'ledger-went-backwards', 'not a rounding allowance');
  one('an infinite ledger is unreadable', lw(S('a', 1, 500, 0), S('b', 1, Infinity, 0)).state, 'ledger-unreadable', 'a delta of Infinity is not spend');
  one('a NaN ledger is unreadable', lw(S('a', 1, NaN, 0), S('b', 1, 600, 0)).state, 'ledger-unreadable', 'NaN comparisons are all false');
  one('THE WINDOW TOLERANCE FOLLOWS THE VENDOR, with a pair where the two differ',
      judgeDay(S('2026-09-18T00:10:00Z', 0, 0, 0), S('2026-09-19T00:10:00Z', 10000, 6000, 0), 0).window.tol, 500,
      '5% of the vendor 10000, not of the ledger 6000 (300): the allowance must not shrink as the ledger under-reports');

  // The operand lines, so the log can be checked by hand against the series.
  const L2 = judgementLines(J(P1012), P1012[1], { credits: 200, runs: 1, undated: 0 });
  one('THE LOG: the vendor window line', L2.find((l) => l.includes('vendor billed in the window')), '  vendor billed in the window : 3383   (24.9 h between the two readings)', 'the first operand');
  one('THE LOG: the known CI line', L2.find((l) => l.includes('known CI spend')), '  known CI spend              : 200   (1 run(s), 0 undated)', 'the subtracted operand');
  one('THE LOG: the daily counter line', L2.find((l) => l.includes('our daily counter (UTC day)')), '  our daily counter (UTC day) : 3799', 'the diagnostic operand');

  // A WINDOW OUTSIDE ABOUT ONE DAY IS JUDGED WITHOUT THE UTC-DAY DIAGNOSTIC. That figure is the closed UTC day's counter and covers 24 hours; printed beside a
  // 26.9 h or a 31.9 h window it would put a number on the page that measures a different span, the offset Task 1 of CC-CMD 2026-10-13 took out of the verdict.
  // The pair is the 2026-12-08 reading of the committed series: vendor 7567 -> 7848, ledger 2259 -> 2340, known CI 200 (the backfill's).
  const P1208 = [S('2026-12-07T07:56:11.023Z', 7567, 2259, 501), S('2026-12-08T10:51:19.918Z', 7848, 2340, 93), 200];
  const L3 = judgementLines(J(P1208), P1208[1], { credits: 200, runs: 1, undated: 0 });
  one('THE 26.9 h PAIR reads tracks-the-bill, residual 0', [J(P1208).state, J(P1208).window.residual], ['tracks-the-bill', 0], 'vendor 281 - ledger 81 - CI 200');
  one('THE LOG (26.9 h): the window and its hours are printed', L3.find((l) => l.includes('vendor billed in the window')),
      '  vendor billed in the window : 281   (26.9 h between the two readings)', 'a judged window outside a day says how long it was');
  one('THE LOG (26.9 h): the verdict line is unchanged', L3.find((l) => l.includes('residual (window-aligned)')),
      '  residual (window-aligned)   : 0   tolerance 50   <- the verdict', 'the line a reader acts on');
  one('THE LOG (26.9 h): the UTC-day figure is NOT printed', L3.some((l) => l.includes('residual against that') || l.includes('our daily counter (UTC day)')), false,
      'a 24-hour figure beside a 26.9 h window measures a different span');
  one('THE LOG (26.9 h): and the log says it was left out', L3.some((l) => l.includes('NOT the verdict') && l.includes('not printed')), true,
      'absent is not zero (Rule 99): a reader must be able to tell omitted from missing');

  // THE CI SOURCES (scripts/lib/ci-spend.mjs). A window's known CI spend is the sum over both runner scripts. The pins below were written after the
  // 2026-12-03 fill, which the vendor billed (+183 against a ledger that grew 3) and which only the backfill's table was subtracted for.
  one('THE CI SOURCES: both runner scripts are subtracted, in this order', CI_SPEND_SOURCES.map((x) => x.name), ['odds-backfill', 'targeted-odds-fill'],
      'the fill read as a 180-credit breach while only the first was');
  one('...each is ONE read-only statement with ONE bound parameter', CI_SPEND_SOURCES.map((x) => /^SELECT\b/.test(x.sql) && (x.sql.match(/\?/g) || []).length === 1), [true, true],
      'D1 and the stub relay both refuse a placeholder count that differs from the params');
  one('...and each returns its columns as completed_at and credits_used', CI_SPEND_SOURCES.map((x) => /\bcompleted_at\b/.test(x.sql) && /\bcredits_used\b/.test(x.sql)), [true, true],
      'one function sums rows from either, so the fill\'s spent_at and credits are aliased');
  // THE PRODUCER'S SIDE. The watch reads a table another script writes, so a rename over there would subtract nothing and look like a quiet day. The names live in
  // scripts/lib/fill-spend.mjs, which the fill imports, and scripts/check-fill-spend.mjs runs the real statements in SQLite and pins the fill's call sites. Pinned
  // here: this list and that lib agree on the table and both columns, and the table is not the ledger (one row per pair, replaced when a pair is bought again,
  // so the first purchase left the sum: docs/CC-CMD-2026-12-06-rebuy-erases-earlier-spend-from-the-watches.md).
  const fillSql = CI_SPEND_SOURCES.find((x) => x.name === 'targeted-odds-fill').sql;
  // Word boundaries and the alias, because a bare includes('credits') is also true of `credits_billed` and of `id AS credits_used`: the first draft of this
  // pin was vacuous for both, and F4 and F14 in scripts/mutate-odds-daily-vs-vendor.mjs said NOT CAUGHT.
  one('THE PRODUCER: the table and the two columns the watch reads are the ones the fill creates and writes',
      [['spent_at', 'completed_at'], ['credits', 'credits_used']].map(([n, alias]) => fillSql.includes(`FROM ${SPEND_TABLE}`)
        && new RegExp(`\\b${n} AS ${alias}\\b`).test(fillSql) && new RegExp(`\\b${n}\\b`).test(SPEND_DDL) && new RegExp(`\\b${n}\\b`).test(SPEND_INSERT)), [true, true],
      'scripts/lib/fill-spend.mjs');
  one('...and it is the spend log, never the ledger, which keeps one row per pair', fillSql.includes('odds_fill_dead_pairs'), false,
      'a re-bought pair lost its first purchase from this sum');
  // BOTH TIMESTAMP SHAPES IN ONE WINDOW: the backfill's is SQLite's `YYYY-MM-DD HH:MM:SS`, the fill's is toISOString() with milliseconds and a Z.
  one('A FILL ROW (toISOString) AND A BACKFILL ROW (SQLite) ARE BOTH PLACED IN ONE WINDOW',
      ciSpendInInterval([{ completed_at: '2026-12-03 12:21:36', credits_used: 100 }, { completed_at: '2026-12-03T20:48:59.126Z', credits_used: 20 }, { completed_at: '2026-12-03T20:49:19.047Z', credits_used: 20 }],
        '2026-12-03T00:00:00Z', '2026-12-04T00:00:00Z'), { credits: 140, runs: 3, undated: 0 }, 'neither shape is read as local time or as undated');
  one('THE LOG: the fill named beside the total', judgementLines(J(P1012), P1012[1], { credits: 200, runs: 1, undated: 0, fill: { credits: 180, runs: 9 } }).find((l) => l.includes('of which targeted-odds-fill')),
      '  of which targeted-odds-fill : 180   (9 call(s), odds_fill_spend)', 'what was subtracted, and from which table: one row per BILLED CALL, as the pairing watch says');
  one('THE LOG: a day the fill contributed nothing prints no fill line', judgementLines(J(P1012), P1012[1], { credits: 200, runs: 1, undated: 0, fill: { credits: 0, runs: 0 } }).some((l) => l.includes('targeted-odds-fill')), false,
      'a line that always prints says a fill happened');

  // THE DECISION'S NUMBERS, pinned where a one-character edit to a bound would otherwise be only a diff.
  one('THE BOUNDS ARE 20 AND 40 HOURS; THE DIAGNOSTIC BAND IS 22 TO 26', [MIN_WINDOW_H, MAX_WINDOW_H, DAY_BAND_H], [20, 40, [22, 26]],
      "the owner's `redesign` of 2026-12-08");
  one('the diagnostic band: just under, both edges, just over, and a non-number', [21.9, 22, 24, 26, 26.1, NaN, undefined].map((h) => nearADay(h)),
      [false, true, true, true, false, false, false], 'inclusive at both ends; an unreadable length is not "about a day"');

  console.log(bad ? `\n${bad} FAILED` : `\nself-test: ${total}/${total}`);
  console.log(`COVERAGE: EIGHT pure functions over ENUMERATED inputs, the window-aligned verdict on THREE real series pairs. It does NOT reach`);
  console.log(`/budget/odds, D1, or the vendor, and it cannot see spend by any script that`);
  console.log(`does not record itself — so the residual is an UPPER bound, never a level.`);
  process.exit(bad ? 1 : 0);
}

const LOG = [];
const say = (l = '') => { LOG.push(l); console.log(l); };
const err = (l = '') => { LOG.push(l); console.error(l); };
function flush() {
  const stamp = new Date().toISOString().replace(/[:.]/g, '').slice(0, 15);
  try { writeFileSync(`outbox/odds-daily-vs-vendor-${stamp}.log`, LOG.join('\n') + '\n'); }
  catch (e) { console.error(`could not write the outbox log: ${e.message}`); }
}
const die = (code) => { flush(); process.exit(code); };

const YESTERDAY = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
const NOW = new Date().toISOString();
say(`=== odds daily vs vendor  day=${YESTERDAY}  utc=${NOW} ===\n`);

const res = await fetch(`${RELAY}/budget/odds?date=${YESTERDAY}`, { headers: { Accept: 'application/json' } });
if (!res.ok) { err(`FAIL: /budget/odds?date=${YESTERDAY} returned HTTP ${res.status}`); die(1); }
const rawBudget = await res.json();
const parsed = readingFrom(rawBudget, YESTERDAY, NOW);
if (!parsed.ok) {
  err(`FAIL: no usable reading — ${parsed.why}.`);
  err(`      Recording it anyway is how a garbage reading passes as a quiet one.`);
  die(1);
}
const reading = parsed.reading;

let series = [];
if (existsSync(SERIES)) { try { series = JSON.parse(readFileSync(SERIES, 'utf8')); } catch (_) { series = []; } }
series = series.filter(x => x && typeof x.vendor_month_used === 'number' && typeof x.day_used === 'number');
const prev = series.length ? series[series.length - 1] : null;

say(`  ${YESTERDAY} our counter : ${reading.day_used} / ${reading.ceiling}`);
say(`  our monthly ledger now : ${reading.ledger_month_used}`);
say(`  vendor cumulative now  : ${reading.vendor_month_used}`);
say(`  previous reading       : ${prev ? `${prev.at}  vendor ${prev.vendor_month_used}` : 'none — this is the baseline'}`);

const vd = vendorDay(prev, reading);
// null = the CI rows were not read. NOT zero: judgeDay turns it into a failure, because known CI spend is
// subtracted and an unread quantity defaulted to 0 shifts the verdict by up to a day's backfill.
let ci = null;
let ciWhy = null;
let ciFill = null;   // the targeted fill's share of `ci`, printed beside it so the log shows what was subtracted and from where
if (vd.state === 'ok') {
  // EVERY SOURCE OR NONE. A source that cannot be read leaves ci null, which judgeDay turns into a failure: reading "the fill's table failed" as "no fill"
  // is the unread-quantity-defaulted-to-0 defect this file already refuses for the backfill, and now the fill's table is a source too.
  const allRows = [];
  try {
    for (const src of CI_SPEND_SOURCES) {
      const r = await fetch(`${RELAY}/d1/execute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-FIELD-Relay': GATE },
        body: JSON.stringify({ sql: src.sql, params: [prev.at.slice(0, 10)] }),
      });
      let b = null;
      try { b = await r.json(); } catch (_) { /* not JSON: ciRowsFrom says so */ }
      const c = ciRowsFrom(r.status, b);
      if (!c.ok) { ciWhy = c.why; break; }
      allRows.push(...c.rows);
      if (src.name === 'targeted-odds-fill') ciFill = ciSpendInInterval(c.rows, prev.at, reading.at);
    }
    if (ciWhy === null) ci = ciSpendInInterval(allRows, prev.at, reading.at);
  } catch (e) { ciWhy = e.message; }
  if (ci === null) err(`  (CI rows unreadable: ${ciWhy})`);
}

series.push(reading);
writeFileSync(SERIES, JSON.stringify(series.slice(-90), null, 2) + '\n');

if (vd.state !== 'ok') {
  // The hours ride on the verdict line after two spaces, as the month pair does: check-refusal-streak.mjs and staged-verdicts.mjs read the first word.
  say(`\n  verdict: ${vd.state}${vd.from ? `  ${vd.from} -> ${vd.to}` : ''}${vd.state === 'window-drift' ? `  ${vd.hours} h` : ''}`);
  say(`\nCOVERAGE: 1 reading recorded for ${YESTERDAY}; ${series.length} on file. No comparison`);
  say(`this run — ${vd.state === 'no-data' ? 'a first reading has no baseline'
    : vd.state === 'window-drift' ? `the two readings are ${vd.hours} h apart and a window is judged between ${MIN_WINDOW_H} and ${MAX_WINDOW_H} h`
    : 'the vendor counter did not run continuously across the window'}.`);
  say(`\nOK: reading stored. A verdict needs two readings inside one vendor billing month.`);
  flush();
  process.exit(0);
}

// THE VERDICT IS THE WINDOW. The vendor delta and the ledger delta are taken at
// the same two readings; the UTC-day counter is printed beside them as a
// diagnostic and never decides. A window that cannot be measured (no readable
// ledger on one of its two readings, a ledger that fell, CI rows that could not
// be read) is a FAILURE, not a refusal: no verdict is computed from a defaulted
// zero, and quietly falling back to the UTC-day figure would put the offset back
// into the verdict. It is a defect in a reading, so it clears when two
// consecutive readings are good (the bad one is the next run's baseline).
const j = judgeDay(prev, reading, ci === null ? null : ci.credits);
if (j.state === 'ledger-unreadable' || j.state === 'ledger-went-backwards' || j.state === 'ci-unreadable') {
  say(`\n  verdict: ${j.state}`);
  if (j.state === 'ci-unreadable') {
    err(`\nFAIL: the vendor window (${vd.vendorDay} credits over ${vd.hours} h) cannot be judged: the CI rows could not be read (${ciWhy}).`);
    err(`      Known CI spend is subtracted from the vendor's figure, so it has to be known; it is NOT treated as 0.`);
  } else {
    err(`\nFAIL: the vendor window (${vd.vendorDay} credits over ${vd.hours} h) has no usable ledger delta: ` +
        (j.state === 'ledger-unreadable'
          ? `monthly.used is missing, not a number, or not read from D1 on one of the two readings (previous ${JSON.stringify(prev.ledger_month_used)} [source ${JSON.stringify(prev.ledger_source ?? null)}], now ${JSON.stringify(reading.ledger_month_used)} [source ${JSON.stringify(reading.ledger_source)}]).`
          : `monthly.used fell by ${-j.lw.delta} inside one month (previous ${prev.ledger_month_used}, now ${reading.ledger_month_used}).`));
    err(`      No verdict is computed from a defaulted zero and the UTC-day counter is NOT substituted.`);
  }
  die(1);
}
for (const l of judgementLines(j, reading, { ...ci, fill: ciFill })) say(l);
const v = j.window;

// THE KNOWN PART OF THE OVERCHARGE, NAMED. It is reported beside the residual
// and deliberately NOT folded into it: netting it out would silently reclassify
// days, and the verdict's three states are what every other watch and document
// quotes. Rule 91 asks for the denominator to be visible, not for the
// arithmetic to be rewritten.
const nh = noHeaderCredits(rawBudget?.daily?.reconcile);
if (nh === null) {
  say(`  unreconciled estimate  : UNREADABLE — daily.reconcile is not an array, or a row of it has no numeric credits_kept or n, so none of`);
  say(`                           the day's residual can be attributed to a kept estimate`);
} else if (nh.credits === 0) {
  say(`  unreconciled estimate  : 0 — no call kept an estimate for want of a receipt`);
} else {
  // The tally is a tally of the closed UTC DAY, so it is netted against the
  // UTC-day diagnostic, not against the window-aligned verdict, and only where that
  // diagnostic is printed (a window of about one day): beside any other length the
  // netted figure would bring the left-out UTC-day residual back in.
  say(`  unreconciled estimate  : ${nh.credits} over ${nh.calls} call(s) in state no-header`);
  say(`                           from ${nh.sites.join(', ')}`);
  if (nearADay(vd.hours)) {
    const after = j.utcDay.residual + nh.credits;
    say(`  UTC-day residual after it : ${after}   (the part no named cause accounts for; a UTC-day figure)`);
  }
}

say(`\n  verdict: ${v.state}`);

say(`\nCOVERAGE: ONE window of ${vd.hours} h, read for the closed day ${YESTERDAY}; ${series.length} reading(s) on file. knownCI is a`);
say(`LOWER bound — it sums what odds-backfill (odds_backfill_progress) and targeted-odds-fill`);
say(`(odds_fill_spend, 20 per billed call) record about themselves, and a runner script that`);
say(`records nothing is not in it — so the residual above is an UPPER bound on the ledger's`);
say(`shortfall over the window, not a measurement of it.`);

if (v.state === 'counter-under-counts') {
  err(`\nFAIL: the vendor billed ${vd.vendorDay} in the window where our monthly ledger recorded ${j.lw.ledgerWindow},`);
  err(`      and ${ci.credits} of the difference is known CI spend. ${v.residual} credits reached the`);
  err(`      vendor without reaching the ledger.`);
  err(`      The CEILING reads odds:daily:*, not the ledger: its UTC-day figure is the diagnostic above`);
  err(`      (${reading.day_used} for ${YESTERDAY}, residual ${j.utcDay.residual}). Whether the two counters agree is the question`);
  err(`      of scripts/watch-odds-daily-vs-monthly.mjs; read it beside this. If the ledger under-counts across`);
  err(`      three days AND the daily counter agrees with the ledger, the ceiling has been guarding a number`);
  err(`      below the truth.`);
  die(1);
}
if (v.state === 'we-overcharge-ourselves') {
  err(`\nFAIL: our ledger recorded ${Math.abs(v.residual)} MORE than the vendor billed in the window. That is not a`);
  err(`      breach — it is headroom thrown away, most likely reconcile not refunding an`);
  err(`      over-estimate. A different defect, and it must not be read as the other one.`);
  die(1);
}
say(`\nOK: ${v.state} — residual ${v.residual} within ${v.tol}.`);
flush();
