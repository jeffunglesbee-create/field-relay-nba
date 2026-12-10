#!/usr/bin/env node
// WHY by_site_sum EXCEEDS used, measured INSIDE a running day.
//
// On 2026-09-17 the attribution watch read a closed day: used 3799,
// by_site_sum 4196, gap -397 against a tolerance of 190. One closed-day
// reading gives a number and no mechanism — it cannot say WHEN in the day the
// two counters parted, and a cause guessed from a total is a cause guessed.
//
// FOUR CANDIDATES, AND READING THE SOURCE KILLED TWO OF THEM:
//
//   midnight skew      REFUTED. _dailyKey and _siteKey both key on
//                      new Date().toISOString().slice(0,10) — the same UTC day.
//   ceiling saturation REFUTED. checkAndIncrementDailyOdds returns false BEFORE
//                      both writes, so a saturated day freezes the daily key and
//                      the site keys together. Saturation cannot open a gap.
//   a lost site write  WRONG SIGN. _bumpSite swallows its own failure, which
//                      makes by_site_sum SMALLER than used, not larger.
//   clamp asymmetry    SURVIVES, and this probe exists to refute it.
//
// TWO SURVIVORS, NOT ONE. The second was found on 2026-09-18 while writing the
// "few lines" that were going to fix the first, and it is the better of the two.
//
// LOST UPDATES ON THE HOTTEST KEY. Every counter here is get-then-put on KV,
// non-atomic, which reconcileOddsCredit's own comment already says out loud.
// Concurrent isolates therefore lose updates — and they do not lose them
// evenly. odds:daily:<date> is written on EVERY permitted call. Each of the ten
// odds:site:* keys is written on the fraction of calls that names it, and one
// consumer takes 62-88% of traffic, so the remaining nine are colder still. The
// hot key loses proportionally more writes than the sum of the cold ones, and
// the daily total drifts BELOW by_site_sum — which is the sign observed, and
// 3799 against 4196 is a 9.5% shortfall on the busiest key in the system. The
// magnitude is UNMEASURED; only the direction follows from the code.
//
// The two are told apart by whether the gap grows on refunds or on volume, and
// the verdicts below already separate exactly that. `gap-grows-while-spending`
// is the lost-update signature, NOT an unexplained result.
//
// THE FIRST SURVIVOR, STATED SO IT CAN BE KILLED. reconcileOddsCredit refunds an
// over-estimate by adding a NEGATIVE delta in two different shapes:
//
//   _bumpSite        Math.max(0, cur + units)   clamped PER SITE
//   the daily loop   Math.max(0, cur + delta)   clamped on the TOTAL
//
// A refund aimed at a site already sitting at 0 is clamped away and the site
// keeps 0; the same refund reaches the daily total, which is nowhere near 0 and
// takes it in full. The day's sites then hold more than the day's total. Five
// of the ten sites read 0 on 2026-09-17, and the pairing watch measured the
// ledger moving BACKWARDS by 76 in the same interval — consistent, which is
// not the same as proven.
//
// THE DISCRIMINATING OBSERVATION, which no total can show: an interval where
// `used` FALLS while the gap GROWS, with the named sites that were pinned at 0
// through it. That is the clamp, caught in the act. If the series accumulates
// gap in intervals where `used` only ever rises, the clamp is NOT the cause and
// this file's surviving candidate is dead too.
//
// A THIRD EXPLANATION, NAMED 2026-12-10. A charge that degrades OPEN (the D1 batch throws, the guard lets the call through rather than block it) is counted by
// the route in `degraded_open` and is the one thing that opens a gap with no clamp and no lost update behind it: on 2026-12-07 the gap grew by exactly the 6
// credits that count grew by, and this watch went red naming a KV lost-update on a day whose store was D1. The watch now sets the interval's growth in that
// count against the interval's growth in the gap BEFORE it judges (docs/CC-CMD-2026-10-23-odds-guard-accounting-edges.md item 2, the owner's "net it").
// What is covered reads `explained-by-degrade-open` and exits 0; what is not covered is judged exactly as before. The count is a CEILING on what
// degrade-open can explain, never a prediction of it (2026-12-09 witnessed 26 credits and the gap stayed 0), so a drift no larger than the witness is
// invisible while it is being netted, and the log says so beside the verdict.
//
// READ-ONLY. One GET of /budget/odds per run. No credits: the route reads KV
// counters and never reaches the vendor.
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { total } from './lib/summary-invariants.mjs';

const RELAY  = process.env.RELAY_BASE || 'https://field-relay-nba.jeffunglesbee.workers.dev';
const SERIES = 'outbox/odds-site-drift-series.json';
const KEEP   = 60;

/** by_site_sum - used, or null when the sum is unknown.
 *  NOT 0 when the sum is null: an unreadable site makes the gap UNKNOWN, and
 *  Number(null) === 0 would report perfect agreement (Rule 99). */
export function gapOf(s) {
  if (!s || s.by_site_sum === null || s.by_site_sum === undefined) return null;
  if (typeof s.used !== 'number') return null;
  return s.by_site_sum - s.used;
}

/** Credits the route says it let through with NO charge today, or null when that is UNKNOWN.
 *  `degraded_open` is `{ events, credits, last }`, zero as `{ events: 0, credits: 0, last: null }`, and `null` when the counter could not be read
 *  (peekDailyOdds, src/budget-helpers.js). A sample from a build that predates the field has no such key at all. Absent, null, a non-object and a `credits`
 *  that is not a finite non-negative number are all UNKNOWN, and unknown is never 0: reading it as 0 would make an unreadable counter look like a quiet day
 *  (Rule 99), and reading it as a number would let an unreadable one forgive a gap. */
export function witnessedCredits(s) {
  const w = s && s.degraded_open;
  if (!w || typeof w !== 'object') return null;
  const c = w.credits;
  return (typeof c === 'number' && Number.isFinite(c) && c >= 0) ? c : null;
}

/** Credits witnessed BETWEEN two samples, or null when that is not a measurement: either end unknown, or the count went BACKWARDS.
 *  The count is cumulative for the UTC day, so only its growth belongs to an interval. It is a get-then-put on KV, so a lost update can leave a later read
 *  below an earlier one; a figure that fell is not a count of what happened in the interval, and netting it would subtract a number nobody observed. */
export function witnessGrowth(prev, curr) {
  const a = witnessedCredits(prev), b = witnessedCredits(curr);
  if (a === null || b === null || b < a) return null;
  return b - a;
}

/** Movement between two samples OF THE SAME UTC DAY.
 *  Refuses across days: odds:daily:* and odds:site:* are per-day keys, so a
 *  pair spanning midnight compares two populations and every delta is noise.
 *  That mistake has already been made once in this repo, on this same watch
 *  family, which is why it is a hard refusal and not a caveat. */
export function deltas(prev, curr) {
  if (!prev || !curr) return null;
  if (prev.date !== curr.date) return { crossDay: true, from: prev.date, to: curr.date };
  // A MIXED INTERVAL IS REFUSED, NOT MERGED, for the same reason a cross-day one
  // is: the two ends measure different mechanisms. Before Task 2 the counters
  // were two racing KV keys; after it they are one D1 transaction. An interval
  // straddling the cutover compares a KV gap to a D1 gap and the difference
  // between them is the deploy, not the system.
  if ((prev.source || 'kv') !== (curr.source || 'kv')) {
    return { mixedStore: true, from: prev.source || 'kv', to: curr.source || 'kv' };
  }
  const a = prev.by_site || {}, b = curr.by_site || {};
  const siteDeltas = {}, pinnedAtZero = [];
  for (const k of Object.keys(b)) {
    const pv = a[k], cv = b[k];
    if (typeof pv !== 'number' || typeof cv !== 'number') { siteDeltas[k] = null; continue; }
    siteDeltas[k] = cv - pv;
    if (pv === 0 && cv === 0) pinnedAtZero.push(k);
  }
  const g0 = gapOf(prev), g1 = gapOf(curr);
  const gapDelta = (g0 === null || g1 === null) ? null : g1 - g0;
  // NETTING (2026-12-10). `explained` is the part of THIS interval's gap growth that the growth in the witnessed degrade-open credits can account for. It is
  // taken only where the gap GREW, it never exceeds either figure, and it is 0 whenever the witness is unknown: a ceiling, applied one way.
  const degradeGrowth = witnessGrowth(prev, curr);
  const explained = (gapDelta !== null && gapDelta > 0 && degradeGrowth !== null) ? Math.min(gapDelta, degradeGrowth) : 0;
  return {
    crossDay: false,
    usedDelta: curr.used - prev.used,
    gapDelta,
    siteDeltas,
    pinnedAtZero,
    degradeGrowth,
    explained,
  };
}

/** The clamp caught in the act, or not caught.
 *  Fires only on the exact shape the hypothesis predicts: the daily total took
 *  a refund (usedDelta < 0) while the gap grew (gapDelta > 0). Anything else —
 *  a gap that grows while spend rises — is NOT this mechanism and says so.
 *
 *  THE WITNESSED DEGRADE-OPEN CREDITS ARE SET AGAINST THE GROWTH FIRST (2026-12-10). `left` is what they did not cover. When nothing is left the interval reads
 *  `explained-by-degrade-open`, and that is judged BEFORE the clamp: a refund-shaped interval whose whole growth is witnessed is the documented degrade-open
 *  edge (a charge that was never added, refunded in full by a reconcile that worked), and calling it the clamp would name the wrong mechanism. A gap larger
 *  than the witness keeps its old verdict, with `grew` still the whole growth and `left` the unexplained part. */
export function clampWitness(d) {
  if (!d || d.crossDay) return { verdict: 'no-comparison' };
  if (d.gapDelta === null) return { verdict: 'gap-unknown' };
  if (d.gapDelta <= 0) return { verdict: 'gap-did-not-grow' };
  const explained = d.explained > 0 ? d.explained : 0;   // credits attributed by deltas(); none unless it attributed some
  const left = d.gapDelta - explained;
  if (left <= 0) return { verdict: 'explained-by-degrade-open', grew: d.gapDelta, explained, left: 0, usedDelta: d.usedDelta };
  if (d.usedDelta < 0) {
    return { verdict: 'clamp-witnessed', refund: d.usedDelta, grew: d.gapDelta, explained, left, suspects: d.pinnedAtZero };
  }
  return { verdict: 'gap-grew-while-spending', grew: d.gapDelta, explained, left, usedDelta: d.usedDelta };
}

/** What the whole series says, which is the only thing worth reporting.
 *  `inconclusive` is a real answer here and is never dressed up as health: a
 *  series with no growing-gap interval has not exonerated the clamp, it has
 *  only failed to catch it yet. */
/** WHAT A GREEN MEANS, and it is not what it meant when this file was written.
 *
 *  Built 2026-09-18 to answer: do odds:daily:* and the sum of odds:site:* drift
 *  apart? Two KV keys, written by different code paths at different frequencies,
 *  read-modify-write and non-atomic. A green meant "they happen to agree."
 *
 *  Task 2 (2026-09-19) made both of them one transaction over one row set. They
 *  now agree BY CONSTRUCTION, so a green can no longer mean what it meant — it
 *  is not evidence about the counters, it is a restatement of the schema.
 *
 *  THE PROBE IS NOT RETIRED, BECAUSE ITS GREEN NOW ANSWERS A DIFFERENT QUESTION
 *  AND IT IS ONE NOTHING ELSE HERE CAN ANSWER. Divergence in D1 means the batch
 *  was not one transaction — which is Cloudflare's guarantee, taken on trust,
 *  and the single unverified premise under Task 2. The local mutations run
 *  against node:sqlite are sequential and prove the statements correct GIVEN a
 *  transaction; they say nothing about whether D1 supplies one under concurrent
 *  isolates. This probe is the only instrument that can catch that.
 *
 *  So the output states which claim it is making, rather than leaving the reader
 *  to infer a 2026-09-18 meaning from a 2026-09-20 run. */
export function claimOf(source) {
  return source === 'd1'
    ? 'batch() is one transaction — the counters cannot disagree unless it is not'
    : 'the two KV counters happen to agree — the pre-Task-2 question';
}

export function driftVerdict(pairs) {
  // mixedStore joins crossDay as a REFUSAL, not a datum. Adding the field
  // without adding it here would have left a straddling interval counted, and
  // its gap difference is the deploy rather than the system.
  const usable = pairs.filter(p => p && !p.crossDay && !p.mixedStore);
  if (!usable.length) return { state: 'no-data', intervals: 0 };
  const w = usable.map(clampWitness);
  const clamp = w.filter(x => x.verdict === 'clamp-witnessed');
  const spend = w.filter(x => x.verdict === 'gap-grew-while-spending');
  const named = w.filter(x => x.verdict === 'explained-by-degrade-open');
  // THE NETTING, as two sums over every interval whose gap grew: what the witness covered and what it did not. total(), not reduce(a + (x || 0)), so a
  // missing figure is counted as skipped and never as a confident zero.
  const grew = [...clamp, ...spend, ...named];
  const covered = total(grew, 'explained').sum;
  const unexplained = total(grew, 'left').sum;
  // An interval the witness left something over decides the series; a covered one never outranks it. Priority: clamp, spend, explained, inconclusive.
  if (clamp.length) return { state: 'clamp-witnessed', intervals: usable.length, hits: clamp.length, other: spend.length, covered, unexplained };
  if (spend.length) return { state: 'gap-grows-while-spending', intervals: usable.length, hits: spend.length, covered, unexplained };
  if (named.length) return { state: 'explained-by-degrade-open', intervals: usable.length, hits: named.length, covered, unexplained };
  return { state: 'inconclusive', intervals: usable.length };
}

/** The sample, or the reason there isn't one.
 *  /budget/odds WRAPS the counters in a `daily` block — reading the route's
 *  top level yields a sample of undefineds. The first live run of this watch
 *  did exactly that, recorded it, and exited OK: `no-data` is a legitimate
 *  verdict for a day's first reading, so a garbage sample was indistinguishable
 *  from a quiet one. A read that did not produce numbers is now FATAL, because
 *  a series quietly filling with undefined is worse than a series with a hole.
 *  (The working consumer, watch-odds-attribution-gap.mjs:152, reads body.daily
 *  — this was in the repo the whole time and was not looked at.) */
export function sampleFrom(body, at = new Date().toISOString()) {
  const d = body && body.daily;
  if (!d || typeof d !== 'object') return { ok: false, why: 'no `daily` block in the response' };
  if (typeof d.date !== 'string') return { ok: false, why: `daily.date is ${JSON.stringify(d.date)}, not a string` };
  if (typeof d.used !== 'number') return { ok: false, why: `daily.used is ${JSON.stringify(d.used)}, not a number` };
  if (!d.by_site || typeof d.by_site !== 'object') return { ok: false, why: 'daily.by_site is missing' };
  return { ok: true, sample: {
    at, date: d.date, used: d.used, by_site: d.by_site, by_site_sum: d.by_site_sum,
    unreadable_sites: d.unreadable_sites, degraded_open: d.degraded_open,
    // WHICH STORE ANSWERED. Added 2026-09-19 when Task 2 moved the guard into a
    // D1 transaction. The probe's QUESTION did not change and neither did its
    // arithmetic, but what a green MEANS did — see `claimOf` below. Older
    // samples predate the field and read as 'kv', which is what they were.
    source: typeof d.source === 'string' ? d.source : 'kv',
    // WHEN THE GUARD STARTED REFUSING, not whether the budget is spent. Added
    // 2026-09-23. This watch samples every ~3h, so it is the only instrument
    // that can say how LONG a capped day stayed capped — on 2026-09-19 `used`
    // was 3800 at 19:39 and still 3800 at 22:32, and nothing recorded that
    // those hours were refusals rather than a quiet evening.
    //
    // Three states preserved from the route (Rule 99): an ISO string, `true`
    // (vetoed, hour unknown), or null. Older samples predate the field and read
    // as undefined, which is a fourth thing — never measured — and is left
    // undefined rather than coerced to null.
    ceiling_reached_at: d.ceiling_reached_at,
    // WHAT RECONCILE DECIDED TODAY, added 2026-10-08. An array of
    // (site, state, cache, n, credits_kept) cells, or null when the tally could
    // not be read — never [] on a failure, which the route already guarantees
    // and this preserves rather than normalising away. Older samples predate
    // the field and read as undefined: never measured, a fourth state.
    reconcile: d.reconcile,
  } };
}

/** The ceiling line's words, as a pure function of the veto marker and the
 *  day's samples, so the self-test can hold it to what it claims.
 *
 *  `odds:daily:<date>:warned` is written on the FIRST vetoed charge of a day
 *  and never again (budget-helpers.js ~343, one warn per day per isolate), so
 *  it dates ONE refusal. It does not mean the rest of the day was refused: a
 *  charge small enough to still fit under the cap lands after it.
 *
 *  This line used to read "every odds fetch since then was refused", and on
 *  2026-10-07 that was false in the direction that makes an incident sound
 *  worse than it is — a veto was recorded at 01:16:29Z while this watch's own
 *  series read used 3712 at 02:53 and 3799 at 18:00, so 87 credits landed
 *  after it. The refutation was in the table printed four lines below the
 *  claim.
 *
 *  Post-veto spend is a LOWER BOUND and is labelled as one: it sums only the
 *  intervals with BOTH ends after the veto. The stretch between the veto and
 *  the first sample after it is unobserved, and on 2026-10-07 that stretch is
 *  97 minutes — the veto landed at 01:16 and the day's first sample is 02:53.
 *  Differencing against the latest `used` instead would need a sample at or
 *  before the veto, which a day whose sampling starts later simply does not
 *  have; with no qualifying interval this says UNKNOWN rather than zero,
 *  because nothing to difference is not a measurement of no spend (Rule 99).
 *
 *  This shape was itself a correction: the first version differenced the
 *  latest `used` against the last sample at or before the veto, and on the
 *  real 2026-10-07 series that returned UNKNOWN for a day with 87 observable
 *  post-veto credits. The self-test caught it by disagreeing with the fixture
 *  taken from the committed series. */
export function ceilingLine(ceilingReachedAt, sameDay, latestUsed) {
  const c = ceilingReachedAt;
  if (c === undefined) return 'NOT REPORTED — this build predates /budget/odds carrying it';
  if (c === null) return 'no veto recorded today';
  if (c === true) return 'REACHED, hour unknown (a key written before the field existed)';
  const usable = (sameDay || []).filter((x) => x && typeof x.at === 'string'
                                                && typeof x.used === 'number');
  let since = null;
  for (let i = 1; i < usable.length; i++) {
    if (usable[i - 1].at > c) since = (since ?? 0) + (usable[i].used - usable[i - 1].used);
  }
  return `REACHED at ${c} — one charge refused then; ` + (
    since === null ? 'spend since is UNOBSERVED (no interval on file lies wholly after it)'
    : since > 0 ? `at least ${since} credit(s) landed after it, so smaller charges still fit`
    : since < 0 ? `the total has FALLEN by ${-since} over the intervals after it — a refund, not a refusal`
    : 'no interval after it shows any spend');
}

/** The degrade-open line's words, as a pure function of the stored field, so the self-test can hold it to what it claims. Four states and three of them are
 *  not each other: never measured (an older build), unreadable (the route could not read the counter), and measured zero. */
export function degradeLine(w) {
  if (w === undefined) return 'NOT REPORTED — this build predates /budget/odds carrying it';
  const c = witnessedCredits({ degraded_open: w });
  if (c === null) return 'UNREADABLE — the degrade counter could not be read, which is not "none witnessed"';
  if (c === 0 && !(w.events > 0)) return 'none witnessed today';
  return `${typeof w.events === 'number' ? w.events : '?'} event(s), ${c} credit(s) charged to nothing, last ${w.last || 'unknown'}`;
}

/** The note beside an interval in the table: what the witnessed degrade-open credits did to THIS interval, or '' when they did nothing and there is nothing
 *  to say. An interval the netting could not read says so only where it would have mattered (the gap grew). */
export function intervalNote(p) {
  if (!p || p.crossDay || p.mixedStore) return '';
  const g = p.degradeGrowth;
  const saw = typeof g === 'number' && g > 0;
  if (p.gapDelta === null) return saw ? `degrade-open +${g} witnessed (the gap is unknown, so nothing to cover)` : '';
  if (p.gapDelta <= 0) return saw ? `degrade-open +${g} witnessed (the gap did not grow, so nothing to cover)` : '';
  if (g === null) return 'degrade-open: not netted (unknown at one end, or the count went backwards)';
  if (g === 0) return '';
  return `degrade-open +${g} witnessed: covers ${p.explained} of the ${p.gapDelta} gap growth`;
}

if (process.argv.includes('--self-test')) {
  let bad = 0, ran = 0;
  const one = (label, got, want, why) => { ran++; return JSON.stringify(got) === JSON.stringify(want)
    ? console.log(`  PASS  ${label} -> ${JSON.stringify(got)}  (${why})`)
    : (bad++, console.log(`  FAIL  ${label}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}  (${why})`)); };

  const S = (date, used, sites) => ({ date, used, by_site: sites, by_site_sum: Object.values(sites).reduce((a, v) => a + v, 0) });

  one('the gap is sum minus used', gapOf(S('d', 3799, { a: 4196 })), 397, 'the 2026-09-17 shape, sign included');
  one('an unreadable sum is UNKNOWN', gapOf({ date: 'd', used: 10, by_site_sum: null }), null,
      'Number(null) would be 0 and report perfect agreement (Rule 99)');
  one('a missing used is UNKNOWN', gapOf({ date: 'd', by_site_sum: 10 }), null, 'same reason, other operand');
  // THE SIGN IS THE WHOLE DIAGNOSIS, so it needs a fixture on each side. With
  // only the positive case above, Math.abs() passes every assertion while
  // merging two defects that have opposite causes and opposite fixes.
  one('a gap the other way', gapOf(S('d', 100, { a: 60 })), -40,
      'sites UNDER the total is a lost site write; sites OVER it is the clamp — never the same finding');

  // Added 2026-09-19 with the Task 2 cutover. A mixed interval compares a KV gap
  // to a D1 gap; the difference between them is the deploy.
  const withSrc = (s, d, u, sites) => ({ ...S(d, u, sites), source: s });
  one('A MIXED-STORE INTERVAL IS REFUSED',
      deltas(withSrc('kv', '2026-09-19', 10, { a: 10 }), withSrc('d1', '2026-09-19', 20, { a: 20 })).mixedStore, true,
      'the two ends measure different mechanisms, so their difference is the deploy');
  one('...and it is excluded from the verdict, not merely flagged',
      driftVerdict([deltas(withSrc('kv', '2026-09-19', 10, { a: 10 }), withSrc('d1', '2026-09-19', 20, { a: 20 }))]).intervals, 0,
      'a refusal that still counts is not a refusal');
  one('same store still compares', deltas(withSrc('d1', '2026-09-19', 10, { a: 10 }), withSrc('d1', '2026-09-19', 20, { a: 20 })).mixedStore, undefined,
      'the refusal must not swallow every interval');
  one('a green on D1 claims transaction integrity', claimOf('d1').includes('transaction'), true,
      'what a green means changed when Task 2 made both counters one write');
  one('a green on KV claims the OLD thing', claimOf('kv').includes('KV counters'), true,
      'an old sample must not be read as evidence about the batch');
  one('two days never compare', deltas(S('2026-09-17', 10, { a: 10 }), S('2026-09-18', 1, { a: 1 })).crossDay, true,
      'per-day keys — a midnight pair compares two populations and invents a delta');

  const p = S('d', 100, { alpha: 100, beta: 0 });
  const c = S('d', 60,  { alpha: 100, beta: 0 });   // refund hit the total, sites pinned
  const d = deltas(p, c);
  one('a refund that missed the sites', [d.usedDelta, d.gapDelta, d.pinnedAtZero], [-40, 40, ['beta']],
      'the daily key took -40 and the sites did not follow it down');
  one('THE DISCRIMINATING CASE', clampWitness(d).verdict, 'clamp-witnessed',
      'used fell while the gap grew — the only shape the clamp hypothesis predicts');

  // A site that STARTS at 0 and then spends is not pinned, and saying it is
  // would name it a clamp suspect on the one interval where it demonstrably
  // moved. Without gamma here, dropping the second half of the condition
  // changes nothing observable.
  const moved = deltas(S('d', 100, { alpha: 100, beta: 0, gamma: 0 }),
                       S('d', 60,  { alpha: 100, beta: 0, gamma: 5 }));
  one('a site that started spending is not pinned', moved.pinnedAtZero, ['beta'],
      'gamma went 0 -> 5 in this very interval; only beta never moved');

  const rise = deltas(S('d', 100, { alpha: 100, beta: 0 }), S('d', 150, { alpha: 200, beta: 0 }));
  one('a gap that grew on RISING spend', clampWitness(rise).verdict, 'gap-grew-while-spending',
      'refutes the clamp for this interval rather than counting as evidence for it');

  const flat = deltas(S('d', 100, { alpha: 100 }), S('d', 150, { alpha: 150 }));
  one('counters moving together', clampWitness(flat).verdict, 'gap-did-not-grow', 'the healthy interval');

  one('no intervals is no data', driftVerdict([]).state, 'no-data', 'absent is not clean (Rule 99)');
  one('a quiet series is INCONCLUSIVE', driftVerdict([flat, flat]).state, 'inconclusive',
      'failing to catch the clamp is not exonerating it, and must not read as green');
  one('one hit names the series', driftVerdict([flat, d, rise]).state, 'clamp-witnessed',
      'a single witnessed interval settles the mechanism; the rest is volume');

  const ENV = { daily: { date: '2026-09-18', used: 10, by_site: { a: 10 }, by_site_sum: 10 } };
  one('the counters live under `daily`', sampleFrom(ENV, 't').sample.used, 10,
      'the route wraps them; reading the top level gave a sample of undefineds on the first live run');
  one('a top-level read is REFUSED', sampleFrom({ date: 'd', used: 10, by_site: {} }).ok, false,
      'the exact 2026-09-18 15:48 defect — it recorded undefined and exited OK');
  one('undefined used is not a sample', sampleFrom({ daily: { date: 'd', by_site: {} } }).ok, false,
      'a series filling with undefined is worse than a series with a hole');
  one('a missing by_site is not a sample', sampleFrom({ daily: { date: 'd', used: 1 } }).ok, false,
      'every interval would then compare nothing to nothing and read as quiet');

  // THE CEILING FIELD, FOUR STATES. undefined is not null here: a sample from a
  // build that predates the route field was never measured, while null means
  // the route looked and found no veto. Collapsing them would turn every old
  // sample into evidence that nothing was refused that day.
  {
    const B = (extra) => ({ daily: { date: 'd', used: 1, by_site: {}, by_site_sum: 0, ...extra } });
    const c = (extra) => sampleFrom(B(extra), 'T').sample.ceiling_reached_at;
    one('an ISO veto time is carried through', c({ ceiling_reached_at: '2026-09-19T18:42:00.000Z' }),
        '2026-09-19T18:42:00.000Z', 'the hour refusals began is the whole point of the field');
    one('true is carried through as true', c({ ceiling_reached_at: true }), true,
        'vetoed with the hour unknown — a key written before the field existed');
    one('null stays null', c({ ceiling_reached_at: null }), null, 'the route looked and found no veto');
    one('a build that never reported it stays undefined', c({}), undefined,
        'never measured is not the same as measured-and-clean (Rule 99)');
  }

  // THE RECONCILE TALLY, added 2026-10-08. Four states, and three of them are
  // not each other: never measured, unreadable, and no decisions. Collapsing
  // any pair of those is how a blank table would read as a clean one.
  {
    // Its own B: the one above is block-scoped, and borrowing it threw a
    // ReferenceError that crashed the suite where a named FAIL belonged.
    const B2 = (extra) => ({ daily: { date: 'd', used: 1, by_site: {}, by_site_sum: 0, ...extra } });
    const rec = (extra) => sampleFrom(B2(extra), 'T').sample.reconcile;
    one('an array of cells is carried through',
        rec({ reconcile: [{ site: 's', state: 'no-header', cache: 'none', n: 2, credits_kept: 8 }] }).length, 1,
        'the cells are what name a kept estimate');
    one('null stays null', rec({ reconcile: null }), null,
        'the tally could not be read, which is not "no decisions" (Rule 99)');
    one('an empty array stays empty, not null', rec({ reconcile: [] }), [],
        'no decisions today is a reading, and must not be coerced to unreadable');
    one('a build that never reported it stays undefined', rec({}), undefined,
        'never measured is a fourth state');
  }

  // THE CEILING LINE'S WORDS. It said "every odds fetch since then was refused"
  // for any veto marker, and the marker is written once per day on the FIRST
  // refusal, so the sentence was an assertion the field cannot support. These
  // fixtures are the 2026-10-07 shape and its three neighbours.
  {
    const day = (at, used) => ({ date: '2026-10-07', at, used });
    const oct7 = [day('2026-10-07T02:53:00.000Z', 3712), day('2026-10-07T09:25:00.000Z', 3796),
                  day('2026-10-07T18:00:00.000Z', 3799)];
    one('spend after the veto is MEASURED, and labelled a lower bound',
        ceilingLine('2026-10-07T01:16:29.508Z', oct7, 3799),
        'REACHED at 2026-10-07T01:16:29.508Z — one charge refused then; at least 87 credit(s) landed after it, so smaller charges still fit',
        'the real 2026-10-07 series: the old line called this a total refusal for the whole day');
    one('a veto after every sample is UNOBSERVED, never "nothing"',
        ceilingLine('2026-10-07T23:58:00.000Z', oct7, 3799),
        'REACHED at 2026-10-07T23:58:00.000Z — one charge refused then; spend since is UNOBSERVED (no interval on file lies wholly after it)',
        'a 23:58 veto cannot be followed by an interval, and silence is not a zero (Rule 99)');
    one('one sample after the veto is still no interval',
        ceilingLine('2026-10-07T01:16:29.508Z', [day('2026-10-07T02:53:00.000Z', 3712)], 3712),
        'REACHED at 2026-10-07T01:16:29.508Z — one charge refused then; spend since is UNOBSERVED (no interval on file lies wholly after it)',
        'an interval needs two ends here exactly as it does in the table below');
    one('a total that FELL after the veto is named a refund',
        ceilingLine('2026-10-07T01:16:29.508Z',
          [day('2026-10-07T02:53:00.000Z', 3712), day('2026-10-07T09:25:00.000Z', 3700)], 3700),
        'REACHED at 2026-10-07T01:16:29.508Z — one charge refused then; the total has FALLEN by 12 over the intervals after it — a refund, not a refusal',
        'this watch exists to catch refunds; the line must not read one as spend');
    one('an interval straddling the veto is not counted',
        ceilingLine('2026-10-07T03:00:00.000Z',
          [day('2026-10-07T02:53:00.000Z', 3712), day('2026-10-07T09:25:00.000Z', 3796)], 3796),
        'REACHED at 2026-10-07T03:00:00.000Z — one charge refused then; spend since is UNOBSERVED (no interval on file lies wholly after it)',
        'its left end precedes the veto, so its spend is partly pre-veto and cannot be attributed');
    one('no veto still reads as no veto', ceilingLine(null, oct7, 3799), 'no veto recorded today',
        'the three non-ISO states are unchanged by this');
  }

  // THE NETTING, 2026-12-10 (the owner's "net it", CC-CMD 2026-10-23 item 2). The fixtures are the real pair of 2026-12-07 (the 04:49Z and 17:40Z samples in
  // outbox/odds-site-drift-series.json: used 66 -> 78, by-site 66 -> 84, the route's witness 0 -> 6 credits) and its neighbours. Every pin that says "nets
  // nothing" is worth more than the ones that net: a netting that can only forgive is a watch that cannot fail.
  {
    const DAY = '2026-12-07', LAST = '2026-12-07T06:16:40.791Z', LAST9 = '2026-12-09T08:26:30.427Z';
    const W = (events, credits, last = null) => ({ events, credits, last });
    // dg === undefined leaves the field OUT (a sample from a build that predates it); null is the route saying it could not read the counter.
    const SD = (used, sites, dg) => ({ ...S(DAY, used, { a: sites }), ...(dg === undefined ? {} : { degraded_open: dg }) });
    const lens = (w) => [w.grew, w.explained, w.left];

    const real = deltas(SD(66, 66, W(0, 0)), SD(78, 84, W(1, 6, LAST)));
    one('the real 2026-12-07 pair: used, gap, witness growth, explained', [real.usedDelta, real.gapDelta, real.degradeGrowth, real.explained], [12, 6, 6, 6],
        'the gap grew by exactly the 6 credits the route witnessed as degrade-open between the two samples');
    one('...is NAMED, not called the lost update it was called', clampWitness(real).verdict, 'explained-by-degrade-open',
        'run 47881603033 went red on this pair with a KV lost-update story on a day whose store was D1');
    one('...and nothing is left over', lens(clampWitness(real)), [6, 6, 0], 'grew 6, explained 6, left 0');

    const big = deltas(SD(66, 66, W(0, 0)), SD(78, 88, W(1, 6, LAST)));
    one('a gap LARGER than the witness (10 against 6)', [big.gapDelta, big.explained], [10, 6], 'the witness covers what it covers and no more');
    one('...keeps the old verdict', clampWitness(big).verdict, 'gap-grew-while-spending', 'a partial cover is not a cover: the 4 left are judged as before');
    one('...and says how much is left', lens(clampWitness(big)), [10, 6, 4], 'grew 10, explained 6, left 4');

    const none = deltas(SD(66, 66, W(0, 0)), SD(78, 84, W(0, 0)));
    one('a measured zero witness nets nothing', [none.degradeGrowth, none.explained, clampWitness(none).verdict], [0, 0, 'gap-grew-while-spending'],
        'the same +6 gap with no degrade-open is the old red, unchanged');

    const old = deltas(SD(66, 66), SD(78, 84, W(1, 6, LAST)));
    one('an UNKNOWN earlier end (a sample that predates the field) nets nothing', [old.degradeGrowth, old.explained, clampWitness(old).verdict],
        [null, 0, 'gap-grew-while-spending'], 'unknown is not 0, and an unknown never forgives a gap');
    const unreadable = deltas(SD(66, 66, W(0, 0)), SD(78, 84, null));
    one('an UNREADABLE later end (the route said null) nets nothing', [unreadable.degradeGrowth, unreadable.explained], [null, 0],
        'a counter nobody could read is not a witness');
    const back = deltas(SD(66, 66, W(1, 6, LAST)), SD(78, 84, W(1, 3, LAST)));
    one('a witness that went BACKWARDS nets nothing', [back.degradeGrowth, back.explained], [null, 0],
        'a KV lost update can leave a later read below an earlier one; a figure that fell is not a count of what happened');
    const steady = deltas(SD(70, 76, W(1, 6, LAST)), SD(80, 96, W(1, 6, LAST)));
    one('the SAME witness at both ends nets nothing', [steady.degradeGrowth, steady.explained, lens(clampWitness(steady))], [0, 0, [10, 0, 10]],
        'the count is cumulative for the day: the 6 that explained the morning do not explain the afternoon');

    const huge = deltas(SD(12, 12, W(0, 0)), SD(18, 21, W(5, 26, LAST9)));
    one('a witness LARGER than the gap growth (26 against 3)', [huge.gapDelta, huge.degradeGrowth, huge.explained], [3, 26, 3],
        'explained never exceeds the gap it explains');
    one('...covers it whole', [clampWitness(huge).verdict, lens(clampWitness(huge))], ['explained-by-degrade-open', [3, 3, 0]], 'left 0');
    const quiet = deltas(SD(12, 12, W(0, 0)), SD(18, 18, W(5, 26, LAST9)));
    one('the 2026-12-09 shape: 26 credits witnessed and the gap did NOT grow', [quiet.gapDelta, quiet.degradeGrowth, quiet.explained, clampWitness(quiet).verdict],
        [0, 26, 0, 'gap-did-not-grow'], 'the witness is a ceiling, not a prediction: it explains nothing where there is nothing to explain');
    const shrank = deltas(SD(12, 12, W(0, 0)), SD(18, 15, W(5, 26, LAST9)));
    one('a gap that SHRANK with a witness still nets nothing', [shrank.gapDelta, shrank.explained, clampWitness(shrank).verdict], [-3, 0, 'gap-did-not-grow'],
        'netting is applied one way only; it never turns a shrinking gap into an explained one');

    const rf = deltas(SD(100, 100, W(0, 0)), SD(94, 100, W(1, 6, LAST)));
    one('a REFUND shape the witness covers (used -6, gap +6, witness +6)', [rf.usedDelta, rf.gapDelta, rf.explained, clampWitness(rf).verdict],
        [-6, 6, 6, 'explained-by-degrade-open'], 'the documented degrade-open edge: a never-charged estimate refunded in full, judged before the clamp');
    const rfNone = deltas(SD(100, 100, W(0, 0)), SD(94, 100, W(0, 0)));
    one('...with NO witness it is still the clamp', [clampWitness(rfNone).verdict, lens(clampWitness(rfNone))], ['clamp-witnessed', [6, 0, 6]],
        'the netting must not retire the one mechanism this watch exists to catch');
    const rfPart = deltas(SD(100, 100, W(0, 0)), SD(94, 104, W(1, 6, LAST)));
    one('...and PARTLY covered it is still the clamp, with the rest named', [clampWitness(rfPart).verdict, lens(clampWitness(rfPart))],
        ['clamp-witnessed', [10, 6, 4]], 'a refund shape the witness cannot cover whole stays the clamp');

    const unk = deltas({ ...SD(66, 66, W(0, 0)), by_site_sum: null }, SD(78, 84, W(1, 6, LAST)));
    one('an UNKNOWN gap is never netted', [unk.gapDelta, unk.explained, clampWitness(unk).verdict], [null, 0, 'gap-unknown'],
        'there is no growth to set the witness against');
    const xday = deltas(S('2026-12-06', 10, { a: 10 }), SD(78, 84, W(1, 6, LAST)));
    one('a refused pair carries no witness fields', [xday.explained, clampWitness(xday).verdict], [undefined, 'no-comparison'],
        'the cross-day refusal returns before any of this is computed');

    one('the series verdict names the netting', (({ state, hits, covered, unexplained }) => [state, hits, covered, unexplained])(driftVerdict([real])),
        ['explained-by-degrade-open', 1, 6, 0], 'one interval, 6 covered, nothing left');
    one('...and a quiet interval beside it does not unname it', driftVerdict([real, quiet]).state, 'explained-by-degrade-open',
        'inconclusive intervals do not outrank a named one');
    one('...an interval the witness did not cover decides the series', (({ state, hits, covered, unexplained }) => [state, hits, covered, unexplained])(driftVerdict([real, steady])),
        ['gap-grows-while-spending', 1, 6, 10], 'a covered interval never outranks an uncovered one; covered 6 and unexplained 10 are the two sums');
    one('...a refund the witness did not cover outranks both', [driftVerdict([real, rfNone, steady]).state, driftVerdict([real, rfNone, steady]).hits],
        ['clamp-witnessed', 1], 'clamp, then spend, then explained');
    one('...a partial cover reports both halves', (({ state, covered, unexplained }) => [state, covered, unexplained])(driftVerdict([big])),
        ['gap-grows-while-spending', 6, 4], 'the FAIL text prints these two figures');
    one('...a measured zero covers nothing', (({ state, covered, unexplained }) => [state, covered, unexplained])(driftVerdict([none])),
        ['gap-grows-while-spending', 0, 6], 'covered 0, unexplained 6');
    one('...a witness with no gap growth is inconclusive, not named', driftVerdict([quiet]).state, 'inconclusive',
        'the 2026-12-09 shape stays the quiet one');

    one('witnessedCredits reads only a finite non-negative count',
        [undefined, null, {}, { credits: '6' }, { credits: NaN }, { credits: -1 }, { credits: Infinity }, { credits: 0 }, { credits: 6 }]
          .map((x) => witnessedCredits({ degraded_open: x })), [null, null, null, null, null, null, null, 0, 6],
        'absent, unreadable, malformed and out-of-range are all UNKNOWN; only a real count is a number');
    one('witnessedCredits of a sample with no sample is unknown', witnessedCredits(undefined), null, 'no sample is no reading');

    one('the degrade-open line, never measured', degradeLine(undefined).slice(0, 12), 'NOT REPORTED', 'an older build is a fourth state, not a zero');
    one('the degrade-open line, unreadable', degradeLine(null).slice(0, 10), 'UNREADABLE', 'null is the route saying it could not read the counter, which is not "none"');
    one('the degrade-open line, malformed', degradeLine({ events: 1, credits: '6' }).slice(0, 10), 'UNREADABLE', 'a credits that is not a count is not read as one');
    one('the degrade-open line, measured zero', degradeLine(W(0, 0)), 'none witnessed today', 'a measured zero is good news, and is the only thing that says so');
    one('the degrade-open line, witnessed', degradeLine(W(1, 6, LAST)), `1 event(s), 6 credit(s) charged to nothing, last ${LAST}`,
        'the 2026-12-07 reading, figures verbatim');
    one('the interval note, covered', intervalNote(real), 'degrade-open +6 witnessed: covers 6 of the 6 gap growth', 'what the table prints beside a named interval');
    one('...partly covered', intervalNote(big), 'degrade-open +6 witnessed: covers 6 of the 10 gap growth', 'the covered part and the whole growth, both');
    one('...nothing witnessed is silent', intervalNote(none), '', 'a note on every interval would bury the ones that matter');
    one('...an unknown end says it was not netted', intervalNote(old).slice(0, 24), 'degrade-open: not netted', 'otherwise a red with an unread witness looks like a red with a zero one');
    one('...a witness with no growth to cover', intervalNote(quiet), 'degrade-open +26 witnessed (the gap did not grow, so nothing to cover)',
        'the 2026-12-09 shape, said in words');
    one('...a refused pair has no note', intervalNote(xday), '', 'nothing was compared');
    one('...a mixed-store pair has no note either', intervalNote(deltas(withSrc('kv', DAY, 10, { a: 10 }), withSrc('d1', DAY, 20, { a: 20 }))), '',
        'the cutover refusal carries no gap or witness fields, and a note built from them would print undefined');

    const B3 = (extra) => ({ daily: { date: 'd', used: 1, by_site: {}, by_site_sum: 0, ...extra } });
    one('the sample carries the witness through', sampleFrom(B3({ degraded_open: W(1, 6, LAST) }), 'T').sample.degraded_open, W(1, 6, LAST),
        'the netting reads what the route served; a sample that drops it nets nothing for ever after');
    one('...null stays null', sampleFrom(B3({ degraded_open: null }), 'T').sample.degraded_open, null, 'the route could not read the counter');
    one('...a build that never reported it stays undefined', sampleFrom(B3({}), 'T').sample.degraded_open, undefined, 'never measured is a fourth state');
  }

  // Derived. It read `27/27` after assertions were added to it, which is the
  // same defect twice over in this repo: a count that cannot move is not a
  // count. `one()` is the only thing that asserts here, so it is the only
  // thing that may say how many.
  console.log(bad ? `\n${bad} FAILED of ${ran}` : `\nself-test: ${ran}/${ran}`);
  console.log(`COVERAGE: ${ran} assertion(s) over ten pure predicates and ENUMERATED samples,`);
  console.log(`the ceiling line and the degrade-open netting among them. It does NOT reach`);
  console.log(`/budget/odds, and it cannot see a refund that landed between two samples`);
  console.log(`and was undone before the next one — the sampling interval is the floor on`);
  console.log(`what is observable.`);
  process.exit(bad ? 1 : 0);
}

const out = [];
const say = (l = '') => { out.push(l); console.log(l); };
const err = (l = '') => { out.push(l); console.error(l); };

say(`=== odds site drift  utc=${new Date().toISOString()} ===\n`);

const res = await fetch(`${RELAY}/budget/odds`, { headers: { Accept: 'application/json' } });
if (!res.ok) { err(`FAIL: /budget/odds returned HTTP ${res.status}`); process.exit(1); }
const parsed = sampleFrom(await res.json());
if (!parsed.ok) {
  err(`FAIL: /budget/odds did not yield a sample — ${parsed.why}.`);
  err(`      Recording it anyway is how a garbage reading passes as a quiet one.`);
  process.exit(1);
}
const sample = parsed.sample;

let series = [];
if (existsSync(SERIES)) { try { series = JSON.parse(readFileSync(SERIES, 'utf8')); } catch (_) { series = []; } }
// The 15:48 run committed one sample of undefineds before the shape was fixed.
// Dropping it on load beats a migration: any entry that is not a usable reading
// cannot take part in an interval anyway, and leaving it in the artifact makes
// a reader count samples that were never measurements.
const junk = series.length;
series = series.filter(x => x && typeof x.date === 'string' && typeof x.used === 'number');
if (junk !== series.length) say(`  dropped ${junk - series.length} unusable sample(s) already on file\n`);
series.push(sample);
series = series.slice(-KEEP);
writeFileSync(SERIES, JSON.stringify(series, null, 2) + '\n');

say(`  this reading   : ${sample.date}  used ${sample.used}  by_site_sum ${sample.by_site_sum}  gap ${gapOf(sample)}`);
// THE CEILING LINE. `used === ceiling` says the budget is spent; this says the
// guard turned ONE charge away, and when — the marker is written once a day.
// A day that lands on the cap at 23:58 refused nothing; 2026-09-19 was already
// at 3800 by 19:39 and still 3800 at 22:32, which the post-veto delta now
// states as a measurement instead of the line asserting it. See ceilingLine.
const sameDay = series.filter(s => s.date === sample.date);
say(`  ceiling        : ${ceilingLine(sample.ceiling_reached_at, sameDay, sample.used)}`);
say(`  unreadable     : ${(sample.unreadable_sites || []).join(', ') || 'none'}`);
// THE WITNESS, printed beside the verdict it can change. A charge that degraded open is counted here and nowhere in the two counters this watch compares,
// so it is the only reading that can explain a gap with no clamp and no lost update behind it. See witnessedCredits for the four states.
say(`  degrade-open   : ${degradeLine(sample.degraded_open)}`);
// WHAT RECONCILE KEPT. This is the half of the spend question `used` cannot
// answer: `used` is what the counter charged, and credits_kept is how much of
// that the provider never asked for and reconcile did not hand back. On
// 2026-10-07 by_site getWCPregameLambdas read 2536 against a provider that
// billed 514 and nothing recorded which reconcile branch had fired.
//
// REPORTED, NOT JUDGED. There is no threshold here yet — the first days of this
// table are the baseline, and a gate written before its own baseline is a
// number invented to be met.
{
  const r = sample.reconcile;
  if (r === undefined) say(`  reconcile      : NOT REPORTED — this build predates /budget/odds carrying it`);
  else if (r === null) say(`  reconcile      : UNREADABLE — the tally could not be read, which is not "no decisions"`);
  else if (!r.length) say(`  reconcile      : no decisions recorded for ${sample.date}`);
  else {
    // total(), not `reduce(a + (Number(x) || 0))`. The second form turns a
    // missing field into a confident zero, and check-aggregate-launders-unknowns
    // caught exactly that in these two lines before they ever ran against real
    // rows — the same coercion that once published briefs_counted: 0 over 48
    // nulls. total() sums only numbers and says how many it skipped.
    const kept = total(r, 'credits_kept');
    const calls = total(r, 'n');
    say(`  reconcile      : ${calls.sum} call(s) over ${r.length} cell(s), credits_kept`
      + ` ${kept.sum} of used ${sample.used}`
      + (kept.skipped || calls.skipped
          ? `   NOT SUMMED: ${kept.skipped} kept and ${calls.skipped} n were non-numeric`
          : ''));
    say(`    site                        state         cache        n   kept`);
    for (const x of r.slice(0, 8)) {
      say(`    ${String(x.site).slice(0, 26).padEnd(28)}${String(x.state).padEnd(14)}`
        + `${String(x.cache).padEnd(11)}${String(x.n).padStart(5)}${String(x.credits_kept).padStart(7)}`);
    }
    if (r.length > 8) say(`    ... and ${r.length - 8} more cell(s), ranked by kept`);
  }
}
say(`  samples on file: ${series.length}  (keeping the last ${KEEP})\n`);

const pairs = [];
for (let i = 1; i < sameDay.length; i++) pairs.push(deltas(sameDay[i - 1], sameDay[i]));

if (!pairs.length) {
  say(`  only ${sameDay.length} sample(s) for ${sample.date} — an interval needs two.`);
} else {
  say(`  INTERVALS for ${sample.date}`);
  say(`  from      to        usedD    gapD   verdict`);
  for (let i = 0; i < pairs.length; i++) {
    const w = clampWitness(pairs[i]);
    const a = sameDay[i].at.slice(11, 16), b = sameDay[i + 1].at.slice(11, 16);
    const note = intervalNote(pairs[i]);
    say(`  ${a}     ${b}   ${String(pairs[i].usedDelta).padStart(6)}  ${String(pairs[i].gapDelta).padStart(6)}   ${w.verdict}`
      + (w.suspects ? `  pinned: ${w.suspects.join(', ')}` : '')
      + (note ? `  ${note}` : ''));
  }
}

const v = driftVerdict(pairs);
say(`\n  verdict: ${v.state}  over ${v.intervals} interval(s) of ${sameDay.length} same-day sample(s)`);

// WHAT THIS VERDICT CLAIMS, printed where the verdict is read rather than left
// to a reader inferring the 2026-09-18 meaning from a later run (Rule 91).
{
  const stores = [...new Set(sameDay.map(s => s.source || 'kv'))];
  const mixed = pairs.filter(p => p && p.mixedStore).length;
  say(`\n  store    : ${stores.join(' + ')}`);
  say(`  a green here means: ${stores.length === 1 ? claimOf(stores[0]) : 'NOTHING SINGLE — this day straddles the Task 2 cutover'}`);
  // The claim above is about a day whose counters agree. A netted green is a day on which they did not, so it says what it is instead of borrowing it.
  if (v.state === 'explained-by-degrade-open') {
    say(`  this run's green: the counters DID part by ${v.covered} credit(s); the witnessed degrade-open credits cover all of it, so it is no evidence about the batch either way`);
  }
  if (mixed) say(`  refused  : ${mixed} interval(s) straddling the KV -> D1 cutover, not merged`);
}

say(`\nCOVERAGE: ${sameDay.length} sample(s) of the ${sample.date} UTC day, ${pairs.length} interval(s).`);
say(`Cross-midnight pairs are REFUSED, not merged, so a day's first reading yields no`);
say(`interval. A refund that lands and is undone between two samples is invisible —`);
say(`the sampling interval is the floor on what this can see.`);

// WHAT THE NETTING CLAIMS, printed where the verdict is read (Rule 91) and before the log is written, so the committed log carries it. The witnessed
// credits are a CEILING on what degrade-open can explain, never a measurement of the gap: on 2026-12-09 the route witnessed 26 credits and the gap stayed 0.
if (v.covered > 0) {
  say(`\n  NETTED   : ${v.covered} credit(s) of gap growth were set against degrade-open credits the route witnessed in the same interval(s).`);
  say(`             The witness is a ceiling, not a measurement of the gap (2026-12-09: 26 credits witnessed, gap 0), so a drift of that size would hide here.`);
  say(`             Netted only where the gap grew and both ends carry the count; an end that is absent, unreadable or above the later one nets nothing.`);
}

writeFileSync(`outbox/odds-site-drift-${new Date().toISOString().replace(/[:.]/g, '').slice(0, 15)}.log`, out.join('\n') + '\n');

if (v.state === 'clamp-witnessed') {
  err(`\nFAIL: ${v.hits} interval(s) show the daily total taking a refund while the gap GREW.`);
  err(`      That is the per-site clamp in _bumpSite discarding a refund aimed at a site`);
  err(`      already at 0, while the same refund reaches odds:daily:* in full.`);
  err(`      The fix is in budget-helpers.js, not in this watch's tolerance.`);
  if (v.covered > 0) err(`      Netted before judging: ${v.covered} credit(s) covered by witnessed degrade-open; ${v.unexplained} credit(s) of growth are unexplained.`);
  process.exit(1);
}
if (v.state === 'gap-grows-while-spending') {
  err(`\nFAIL: ${v.hits} interval(s) grew the gap while spend ROSE. That is NOT the clamp.`);
  err(`      It is the lost-update signature: odds:daily:* is get-then-put on KV and is`);
  err(`      written on every permitted call, while each odds:site:* key is written on a`);
  err(`      fraction of them, so concurrent isolates drop more writes on the hot key.`);
  err(`      The fix is an atomic counter for the daily total, not a tolerance and not`);
  err(`      the per-site clamp.`);
  if (v.covered > 0) err(`      Netted before judging: ${v.covered} credit(s) covered by witnessed degrade-open; ${v.unexplained} credit(s) of growth are unexplained.`);
  process.exit(1);
}
if (v.state === 'explained-by-degrade-open') {
  say(`\nOK: explained-by-degrade-open — ${v.covered} credit(s) of gap growth over ${v.hits} interval(s), all of it inside the degrade-open credits the route witnessed.`);
} else {
  say(`\nOK: ${v.state} — no interval has caught the counters parting yet.`);
}
