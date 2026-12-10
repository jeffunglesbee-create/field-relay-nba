// Rule 90 for the dead-pair ledger. It decides what NOT to buy, so the two
// ways of being wrong are both expensive: re-buying a pair that cannot pay
// (20 credits each time, forever) and permanently locking out a pair that a
// matcher fix would recover.
//
// REWRITTEN 2026-12-03 (docs/CC-CMD-2026-12-03-fill-rebuys-pairs-that-cannot-pay.md).
// What changed, and why each changed assertion is a decision and not drift:
//   - every attempt now carries `noMarket`, the games matched to an event that has
//     no h2h market in ANY bookmaker. It is required, like the other four counts.
//   - `partial` is a MATCHER class. The old test said a partial pair is never
//     excluded "because it still has games to buy"; the leftovers of a partial pair
//     are exactly what the same snapshot, read by the same matcher, returns again.
//   - 2026-09-03 cfb is `no-market`, not `partial`: its 3 unpriced games were all
//     matched and none had an h2h market (its run's own counter, 15 = 12 + 3).
//   - a pair is weighed by the games that COULD still pay, not by the games that
//     lack a row.
//   - the fill script's wiring is pinned at the bottom: the pure functions are
//     tested above, and nothing else calls the live half.
// And 2026-12-04 (docs/CC-CMD-2026-12-03-ledger-fingerprint-covers-more-than-the-measurement-depends-on.md,
// option B, chosen by the owner): `none-in-window` is a WINDOW class. It expires when the code that defines the
// window changes (nextDay and slateWindow, fingerprinted by name), not when anything else in the matcher file does,
// and a row that was never stamped with that fingerprint excludes nothing.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const MOD = process.env.DEAD_PAIRS_MODULE || './lib/dead-pairs.cjs';
const FILL = process.env.DEAD_PAIRS_FILL || 'scripts/targeted-odds-fill.mjs';
const lib = createRequire(import.meta.url)(MOD);
const { classifyPair, stillDead, excludeDead, pairKey, kindOf, heaviestFirst, yieldCurve, migrateLedger, LEDGER_ADD_NO_MARKET, LEDGER_ADD_WINDOW_FP, windowFingerprint, WINDOW_FUNCTIONS,
  weigh, QUERY_HOUR, queryHourFor, requestShapeFor } = lib;

let bad = 0, n = 0;
const eq = (label, got, want) => { n++;
  if (JSON.stringify(got) === JSON.stringify(want)) console.log(`ok    ${label}`);
  else { bad++; console.log(`FAIL  ${label}\n        got  ${JSON.stringify(got)}\n        want ${JSON.stringify(want)}`); } };
const throws = (f) => { try { f(); return 'returned'; } catch (e) { return e instanceof TypeError ? 'TypeError' : 'other'; } };

// ── THE NINETEEN REAL PAIRS ─────────────────────────────────────────────────
// Not invented fixtures. Each line was bought for 20 credits. The first ten are
// from outbox/targeted-odds-fill-20260919T032609Z.log, the last nine from
// outbox/targeted-odds-fill-20261203T204853Z.log (CFB) and ...T204943Z.log (NFL).
// `noMarket` is matched minus priced, which is the no-market count only because
// each log prints `events matched but unpriced : 0`; the sums below check it
// against the number each run counted for itself.
const LIVE = [
  ['2026-09-05 cfb',     { events: 158, inWindow: 71, priced: 67, wanted: 68, noMarket: 0  }, 'partial'],
  ['2026-08-08 efl cup', { events: 31,  inWindow: 30, priced: 29, wanted: 29, noMarket: 0  }, 'complete'],
  ['2026-08-25 efl cup', { events: 23,  inWindow: 21, priced: 17, wanted: 17, noMarket: 0  }, 'complete'],
  ['2026-09-12 cfb',     { events: 95,  inWindow: 80, priced: 0,  wanted: 13, noMarket: 12 }, 'priced-zero'],
  ['2026-09-13 nfl',     { events: 212, inWindow: 13, priced: 13, wanted: 13, noMarket: 0  }, 'complete'],
  ['2026-09-03 cfb',     { events: 156, inWindow: 14, priced: 8,  wanted: 11, noMarket: 3  }, 'no-market'],
  ['2026-05-24 la liga', { events: 1,   inWindow: 1,  priced: 1,  wanted: 10, noMarket: 0  }, 'vendor-exhausted'],
  ['2026-08-22 nfl',     { events: 272, inWindow: 0,  priced: 0,  wanted: 10, noMarket: 0  }, 'none-in-window'],
  ['2026-08-28 nfl',     { events: 272, inWindow: 0,  priced: 0,  wanted: 10, noMarket: 0  }, 'none-in-window'],
  ['2026-08-29 cfb',     { events: 111, inWindow: 8,  priced: 8,  wanted: 8,  noMarket: 0  }, 'complete'],
  ['2026-09-26 cfb',     { events: 79,  inWindow: 65, priced: 32, wanted: 40, noMarket: 5  }, 'partial'],
  ['2026-09-19 cfb',     { events: 87,  inWindow: 71, priced: 23, wanted: 38, noMarket: 13 }, 'partial'],
  ['2026-10-03 cfb',     { events: 66,  inWindow: 54, priced: 31, wanted: 33, noMarket: 2  }, 'no-market'],
  ['2026-10-10 cfb',     { events: 62,  inWindow: 46, priced: 30, wanted: 31, noMarket: 1  }, 'no-market'],
  ['2026-10-17 cfb',     { events: 72,  inWindow: 52, priced: 28, wanted: 30, noMarket: 2  }, 'no-market'],
  ['2026-10-24 cfb',     { events: 63,  inWindow: 44, priced: 26, wanted: 26, noMarket: 0  }, 'complete'],
  ['2026-09-20 nfl',     { events: 29,  inWindow: 14, priced: 13, wanted: 13, noMarket: 0  }, 'complete'],
  ['2026-10-11 nfl',     { events: 26,  inWindow: 13, priced: 12, wanted: 12, noMarket: 0  }, 'complete'],
  ['2026-09-27 nfl',     { events: 29,  inWindow: 14, priced: 11, wanted: 11, noMarket: 0  }, 'complete'],
];
for (const [name, o, want] of LIVE) eq(`${name} -> ${want}`, classifyPair(o), want);

// THE FIXTURES AGREE WITH THE RUNS THAT PRODUCED THEM. Matched-minus-priced is only
// the no-market count if nothing else left a matched game unpriced, so the sums are
// held against the counter each run printed for itself: 15, 23 and 0.
const sumNm = (from, to) => LIVE.slice(from, to).reduce((a, [, o]) => a + o.noMarket, 0);
eq('the 2026-09-19 fixtures sum to that run\'s own no-h2h counter (15)', sumNm(0, 10), 15);
eq('the 2026-12-03 CFB fixtures sum to that run\'s own counter (23)', sumNm(10, 16), 23);
eq('the 2026-12-03 NFL fixtures sum to that run\'s own counter (0)', sumNm(16, 19), 0);

// THE DISTINCTION THE WHOLE FILE TURNS ON. 2026-09-12 cfb had 80 events in
// window and priced none: its 12 matched games had no h2h market in any
// bookmaker (the 2026-09-19 reader already tried every book; commit 6249bf9a is
// an ancestor of that run), and the 13th had no event. The old comment on this
// pair read "a bug in our reading, not an absence in their data". It was the
// other way round, and the weight below is what acts on it.
eq('priced-zero is NOT the same class as none-in-window',
  classifyPair({ events: 95, inWindow: 80, priced: 0, wanted: 13, noMarket: 12 }) !== classifyPair({ events: 272, inWindow: 0, priced: 0, wanted: 10, noMarket: 0 }), true);

// An unused in-window event is a game a better matcher could still reach, so
// the pool is only exhausted when none are left over.
eq('leftover in-window events mean the pool is NOT exhausted',
  classifyPair({ events: 50, inWindow: 9, priced: 5, wanted: 8, noMarket: 0 }), 'partial');
eq('...and no leftovers means it is',
  classifyPair({ events: 50, inWindow: 5, priced: 5, wanted: 8, noMarket: 0 }), 'pool-exhausted');

// A COUNTING FACT, NOT A MATCHING ONE. 2026-05-24 la liga returned ONE event
// against ten wanted games. No matcher reaches the other nine, because there is
// nothing to reach — so this is a VENDOR class and survives a matcher change,
// unlike pool-exhausted which is about which in-window events we used.
eq('the vendor returning fewer events than the remainder is vendor-exhausted',
  classifyPair({ events: 1, inWindow: 1, priced: 1, wanted: 10, noMarket: 0 }), 'vendor-exhausted');
eq('...and it is a VENDOR class, so a matcher fix does not revive it',
  kindOf('vendor-exhausted'), 'vendor');
eq('a vendor-exhausted exclusion survives a new matcher',
  stillDead({ klass: 'vendor-exhausted', params_fp: 'us|h2h,totals|12', matcher_fp: 'OLD' },
            { params_fp: 'us|h2h,totals|12', matcher_fp: 'NEW' }), true);
// The generous ceiling: `events` is the whole snapshot, wider than our date.
// 2026-08-22 nfl returned 272 events with none in window — plenty of events,
// so it is NOT vendor-exhausted and stays matcher-dependent.
eq('plenty of events but none in window is NOT vendor-exhausted',
  classifyPair({ events: 272, inWindow: 0, priced: 0, wanted: 10, noMarket: 0 }), 'none-in-window');
eq('exactly enough events is not exhaustion either',
  classifyPair({ events: 5, inWindow: 0, priced: 0, wanted: 5, noMarket: 0 }), 'none-in-window');
// THE CEILING IS AGAINST THE REMAINDER, NOT THE WHOLE ASK. Nine events, ten
// games wanted, eight already priced: only two are left to find and nine
// events remain available, so nothing is exhausted. Comparing events against
// `wanted` instead of `wanted - priced` calls this unfillable and retires a
// pair that still has reachable games — and no real pair in the fill log
// separates the two readings, so this fixture exists to.
eq('the ceiling is measured against what is LEFT, not against the whole ask',
  classifyPair({ events: 9, inWindow: 9, priced: 8, wanted: 10, noMarket: 0 }), 'partial');
eq('a vendor with nothing at all is no-events, not none-in-window',
  classifyPair({ events: 0, inWindow: 0, priced: 0, wanted: 4, noMarket: 0 }), 'no-events');
eq('a pair that got everything is complete even if it overshoots',
  classifyPair({ events: 9, inWindow: 9, priced: 9, wanted: 8, noMarket: 0 }), 'complete');

// ── no-market: the games the vendor matched and has no h2h market for ───────
eq('every game still wanted is matched and has no h2h market: no-market (priced + noMarket = wanted)',
  classifyPair({ events: 66, inWindow: 54, priced: 31, wanted: 33, noMarket: 2 }), 'no-market');
eq('...one fewer no-market game leaves a game that is neither priced nor accounted for: partial',
  classifyPair({ events: 66, inWindow: 54, priced: 31, wanted: 33, noMarket: 1 }), 'partial');
eq('...nothing priced and every wanted game no-market is still no-market',
  classifyPair({ events: 95, inWindow: 80, priced: 0, wanted: 12, noMarket: 12 }), 'no-market');
eq('...but one unmatched game on top of twelve no-market ones is priced-zero (the real 2026-09-12 pair)',
  classifyPair({ events: 95, inWindow: 80, priced: 0, wanted: 13, noMarket: 12 }), 'priced-zero');
eq('the vendor ceiling still comes first: one event cannot cover three games however it is labelled',
  classifyPair({ events: 1, inWindow: 1, priced: 0, wanted: 3, noMarket: 1 }), 'vendor-exhausted');
eq('no-market is a LABEL, not a dead kind: what it excludes is decided by the recorded count and the games now lacking a row',
  kindOf('no-market'), null);
eq('...so a no-market row on its own excludes nothing',
  stillDead({ klass: 'no-market', params_fp: 'us|h2h,totals|12', matcher_fp: 'x' }, { params_fp: 'us|h2h,totals|12', matcher_fp: 'x' }), false);

// Refusals. An unreadable attempt must not become a dead pair (Rule 99):
// excluding on garbage would spend nothing and buy nothing, silently.
for (const [label, o] of [
  ['a missing field', { events: 1, inWindow: 1, priced: 1, noMarket: 0 }],
  ['a missing noMarket', { events: 66, inWindow: 54, priced: 31, wanted: 33 }],
  ['a negative count', { events: -1, inWindow: 0, priced: 0, wanted: 3, noMarket: 0 }],
  ['a negative noMarket', { events: 66, inWindow: 54, priced: 31, wanted: 33, noMarket: -1 }],
  ['a non-numeric count', { events: '272', inWindow: 0, priced: 0, wanted: 10, noMarket: 0 }],
  ['a non-numeric noMarket', { events: 66, inWindow: 54, priced: 31, wanted: 33, noMarket: '2' }],
  ['a null noMarket', { events: 66, inWindow: 54, priced: 31, wanted: 33, noMarket: null }],
  ['nothing at all', null],
  ['a pair wanting no games', { events: 5, inWindow: 5, priced: 0, wanted: 0, noMarket: 0 }],
]) eq(`${label} is unknown, never a dead class`, classifyPair(o), 'unknown');

// ── stillDead: the expiry that makes this safe to build ────────────────────
const NOW = { params_fp: 'us|h2h,totals|12', matcher_fp: 'aaa111', window_fp: 'www111' };
const row = (klass, p = NOW.params_fp, m = NOW.matcher_fp, w = NOW.window_fp) => ({ klass, params_fp: p, matcher_fp: m, window_fp: w });

eq('a vendor-empty pair stays dead', stillDead(row('no-events'), NOW), true);
eq('...and stays dead even when the matcher changes — their data is not our code',
  stillDead(row('no-events', NOW.params_fp, 'DIFFERENT'), NOW), true);
eq('...but not when the REQUEST changes: different markets is a different question',
  stillDead(row('no-events', 'us|h2h|12'), NOW), false);

eq('A MATCHER-DEPENDENT EXCLUSION EXPIRES WHEN THE MATCHER CHANGES',
  stillDead(row('priced-zero', NOW.params_fp, 'DIFFERENT'), NOW), false);
eq('...and pool-exhausted', stillDead(row('pool-exhausted', NOW.params_fp, 'DIFFERENT'), NOW), false);
eq('an unchanged matcher keeps them dead', stillDead(row('priced-zero'), NOW), true);

// THE DECISION THIS CC-CMD TURNED OVER. A partial pair used to be "never excluded,
// it still has games to buy". Its games are the ones the same historical snapshot,
// read by the same matcher, left behind: two fetches of 2026-09-12 cfb a day apart
// (2026-09-18T17:32Z and 2026-09-19T03:26Z) both returned 95 events, 80 in window.
// A re-buy returns the same events, so it is dead until the matcher or the request
// changes, and the fingerprints already say when.
eq('a partial pair is a MATCHER class', kindOf('partial'), 'matcher');
eq('a partial pair is dead while the matcher and the request are unchanged', stillDead(row('partial'), NOW), true);
eq('...and a new matcher revives it: the leftovers are the ones a better reading could reach',
  stillDead(row('partial', NOW.params_fp, 'DIFFERENT'), NOW), false);
eq('...and so does a different request shape', stillDead(row('partial', 'us|h2h|12'), NOW), false);
eq('a complete pair is never excluded — it has nothing left', stillDead(row('complete'), NOW), false);
eq('nor an unknown one', stillDead(row('unknown'), NOW), false);
eq('a missing row excludes nothing', stillDead(null, NOW), false);
eq('a missing fingerprint excludes nothing', stillDead(row('no-events'), null), false);

// ── excludeDead ────────────────────────────────────────────────────────────
const mk = (sport, date, lacking) => ({ k: `${sport}|${date}`, sport, date, games: Array.from({ length: lacking }, (_, i) => i + 1) });
const PLAN = [
  { sport: 'nfl', date: '2026-08-22', games: [1,2,3,4,5,6,7,8,9,10] },
  { sport: 'cfb', date: '2026-09-12', games: [1,2,3,4,5,6,7,8,9,10,11,12,13] },
  { sport: 'cfb', date: '2026-09-05', games: [1] },
];
const LEDGER = [
  { sport: 'nfl', date: '2026-08-22', klass: 'none-in-window', ...NOW },
  { sport: 'cfb', date: '2026-09-12', klass: 'priced-zero',    ...NOW },
  { sport: 'cfb', date: '2026-09-05', klass: 'complete',       ...NOW },
];
eq('both dead pairs are dropped and the live one kept',
  excludeDead(PLAN, LEDGER, NOW, 20).kept.map(p => `${p.date} ${p.sport}`), ['2026-09-05 cfb']);
eq('the saving is reported in credits, not in pairs',
  excludeDead(PLAN, LEDGER, NOW, 20).creditsSaved, 40);
eq('each skip names its class, so a reader can tell a vendor gap from our bug',
  excludeDead(PLAN, LEDGER, NOW, 20).skipped.map(s => s.klass), ['none-in-window', 'priced-zero']);
eq('A NEW MATCHER RESTORES THE MATCHER-DEPENDENT PAIR, BUT NOT THE WINDOW ONE',
  excludeDead(PLAN, LEDGER, { ...NOW, matcher_fp: 'bbb222' }, 20).kept.map(p => `${p.date} ${p.sport}`), ['2026-09-12 cfb', '2026-09-05 cfb']);
eq('A NEW WINDOW RULE RESTORES THE WINDOW PAIR, BUT NOT THE MATCHER-DEPENDENT ONE',
  excludeDead(PLAN, LEDGER, { ...NOW, window_fp: 'www222' }, 20).kept.map(p => `${p.date} ${p.sport}`), ['2026-08-22 nfl', '2026-09-05 cfb']);
eq('an empty ledger excludes nothing', excludeDead(PLAN, [], NOW, 20).kept.length, 3);
eq('a missing ledger excludes nothing', excludeDead(PLAN, null, NOW, 20).kept.length, 3);
eq('sport matching ignores case, since the plan lowercases and the log does not',
  excludeDead([{ sport: 'NFL', date: '2026-08-22', games: [1] }], LEDGER, NOW, 20).kept.length, 0);
eq('the key pairs date and sport, not one of them',
  pairKey('nfl', '2026-08-22') === pairKey('nfl', '2026-08-28'), false);

// ── THE WEIGHT: what could still pay, not what lacks a row ──────────────────
// The next heaviest-first plan after the 2026-12-03 fill opened with 2026-09-19 cfb
// (15 games lacking a row, 13 of them no-market) and 2026-09-12 cfb (13, 12): 40
// credits for at most 3 games. A game the vendor has no h2h market for stays
// "lacking a row" for ever, so counting rows kept those pairs at the top.
const SEED = { params_fp: NOW.params_fp, matcher_fp: 'seeded-from-log-20260919' };
const rowAt = (sport, date, klass, fp, wanted, priced, noMarket) => ({ sport, date, klass, ...fp, events: 99, in_window: 99, priced, wanted, no_market: noMarket });
const W_PLAN = [
  mk('cfb', '2026-09-12', 13), mk('cfb', '2026-09-19', 15), mk('cfb', '2026-09-03', 3), mk('cfb', '2026-09-05', 1), mk('nfl', '2026-10-11', 12),
];
const W_LEDGER = [
  rowAt('cfb', '2026-09-12', 'priced-zero', SEED, 13, 0, 12),    // matcher sentinel: not dead, but 12 of its 13 are no-market
  rowAt('cfb', '2026-09-19', 'partial',     NOW,  38, 23, 13),   // measured under today's matcher: dead, 13 of 15 no-market
  rowAt('cfb', '2026-09-03', 'no-market',   SEED, 11, 8, 3),     // all 3 leftovers no-market: weight 0
  rowAt('cfb', '2026-09-05', 'partial',     SEED, 68, 67, 0),    // one unmatched game, nothing known no-market
];
const WR = excludeDead(W_PLAN, W_LEDGER, NOW, 20);
eq('THE REAL SHAPE: 2026-09-12 cfb weighs 1 (13 lacking, 12 no-market), not 13',
  WR.kept.filter(p => p.date === '2026-09-12').map(p => p.weight), [1]);
eq('a pair with no no-market games weighs what lacks a row', WR.kept.filter(p => p.sport === 'nfl').map(p => p.weight), [12]);
eq('a pair whose every remaining game is known no-market is excluded, under the label no-market',
  WR.skipped.filter(s => s.date === '2026-09-03').map(s => s.klass), ['no-market']);
eq('a partial pair measured under the matcher now running is excluded by its class',
  WR.skipped.filter(s => s.date === '2026-09-19').map(s => s.klass), ['partial']);
eq('...so the plan keeps exactly three pairs, in plan order',
  WR.kept.map(p => `${p.date} ${p.sport} ${p.weight}`), ['2026-09-12 cfb 1', '2026-09-05 cfb 1', '2026-10-11 nfl 12']);
eq('...and reports both skips in credits', WR.creditsSaved, 40);
eq('A NEW MATCHER REVIVES THE PARTIAL PAIR, AT ITS REAL WEIGHT: 15 lacking, 13 no-market is 2',
  excludeDead(W_PLAN, W_LEDGER, { ...NOW, matcher_fp: 'bbb222' }, 20).kept.filter(p => p.date === '2026-09-19').map(p => p.weight), [2]);
eq('...while the no-market count survives it, because it is the vendor\'s fact: 2026-09-03 stays out',
  excludeDead(W_PLAN, W_LEDGER, { ...NOW, matcher_fp: 'bbb222' }, 20).skipped.map(s => s.date), ['2026-09-03']);
eq('A DIFFERENT REQUEST SHAPE DISCARDS THE COUNT: no h2h market under h2h,totals says nothing about another set of markets',
  excludeDead(W_PLAN, W_LEDGER, { params_fp: 'us|h2h|12', matcher_fp: 'aaa111' }, 20).kept.map(p => p.weight), [13, 15, 3, 1, 12]);
eq('a row that was never measured for no-market (null) subtracts nothing — unknown is not zero known no-market, it is nothing claimed',
  excludeDead([mk('cfb', '2026-09-12', 13)], [{ ...rowAt('cfb', '2026-09-12', 'priced-zero', SEED, 13, 0, null) }], NOW, 20).kept.map(p => p.weight), [13]);
eq('...and a row without the column at all reads the same',
  excludeDead([mk('cfb', '2026-09-12', 13)], [{ sport: 'cfb', date: '2026-09-12', klass: 'priced-zero', ...SEED }], NOW, 20).kept.map(p => p.weight), [13]);
eq('the weight never goes negative: 3 games lacking, 12 recorded no-market is excluded, not -9',
  excludeDead([mk('cfb', '2026-09-12', 3)], [rowAt('cfb', '2026-09-12', 'priced-zero', SEED, 13, 0, 12)], NOW, 20).skipped.map(s => s.klass), ['no-market']);
// Rule 99. A count that cannot be read must not become a number that ranks a pair.
for (const [label, v] of [['a string', '12'], ['a negative', -1], ['a fraction', 1.5], ['NaN', NaN], ['Infinity', Infinity], ['an object', {}]]) {
  eq(`${label} in no_market is refused, not ranked`,
    throws(() => excludeDead([mk('cfb', '2026-09-12', 13)], [rowAt('cfb', '2026-09-12', 'priced-zero', SEED, 13, 0, v)], NOW, 20)), 'TypeError');
}
eq('a row that its CLASS would exclude is validated all the same: garbage in no_market fails the plan whether or not it would have ranked',
  throws(() => excludeDead([mk('cfb', '2026-09-19', 15)], [rowAt('cfb', '2026-09-19', 'partial', NOW, 38, 23, '13')], NOW, 20)), 'TypeError');
// A MEASUREMENT SPEAKS FOR THE GAMES IT MEASURED. A partial row says "the leftovers of
// these 38 games are what this snapshot cannot give". A game added to the date afterwards
// was not among them, and its event, if there is one, sits unmatched in the pool.
eq('MORE GAMES LACK A ROW NOW THAN THE MEASUREMENT LEFT BEHIND: the partial row does not cover them, the pair is kept',
  excludeDead([mk('cfb', '2026-09-19', 20)], [rowAt('cfb', '2026-09-19', 'partial', NOW, 38, 23, 13)], NOW, 20).kept.map(p => p.weight), [7]);
eq('...exactly as many as it left behind is still covered', excludeDead([mk('cfb', '2026-09-19', 15)], [rowAt('cfb', '2026-09-19', 'partial', NOW, 38, 23, 13)], NOW, 20).kept.length, 0);
eq('...and fewer is covered too (some were priced by another path)', excludeDead([mk('cfb', '2026-09-19', 9)], [rowAt('cfb', '2026-09-19', 'partial', NOW, 38, 23, 13)], NOW, 20).kept.length, 0);

// ── ordering and the yield curve use the weight ─────────────────────────────
const wp = (weight, games = weight) => ({ weight, games: Array.from({ length: games }, (_, i) => i) });
eq('heaviest first means heaviest by WEIGHT, not by games lacking a row',
  heaviestFirst([wp(1, 13), wp(15), wp(13)]).map(p => p.weight), [15, 13, 1]);
eq('...ties keep the plan\'s order', heaviestFirst([{ ...wp(5), id: 'a' }, { ...wp(5), id: 'b' }, wp(9)]).map(p => p.id ?? 'x'), ['x', 'a', 'b']);
eq('...and it does not reorder its input', (() => { const a = [wp(1), wp(9)]; heaviestFirst(a); return a.map(p => p.weight); })(), [1, 9]);
eq('a pair with no weight is refused: sorting NaN is how a plan quietly reorders itself',
  throws(() => heaviestFirst([{ games: [1] }, wp(2)])), 'TypeError');
const YC = yieldCurve([wp(40), wp(38), wp(33), wp(31), wp(30), wp(26), wp(1), wp(1)], 20);
eq('the curve totals the weights', YC.total, 200);
eq('...and reads off the cumulative games each step reaches',
  YC.rows.map(r => `${r.pairs}:${r.credits}:${r.games}:${r.pct}`), ['1:20:40:20', '5:100:172:86', '8:160:200:100']);
eq('...names the heaviest pair and counts the one-game pairs', [YC.heaviest.weight, YC.oneGame], [40, 2]);
eq('the curve uses the weight, so a 20-row pair that holds one payable game is a one-game pair',
  yieldCurve([wp(1, 20), wp(7)], 20).oneGame, 1);
// The curve above had weight == games lacking a row, so it could not tell the two apart (mutants N15 and N16 said NOT
// CAUGHT). Here a 20-row pair holds one payable game, and the total and the cumulative column must follow the weight.
const YC2 = yieldCurve([wp(1, 20), wp(7)], 20);
eq('the curve totals what could pay, not what lacks a row', YC2.total, 8);
eq('...and reaches it by weight: heaviest by weight first, 7 of 8 and then all of it',
  YC2.rows.map(r => `${r.pairs}:${r.games}:${r.pct}`), ['1:7:88', '2:8:100']);
eq('a plan whose length is one of the steps does not print that step twice',
  yieldCurve([wp(3), wp(2), wp(1), wp(1), wp(1)], 20).rows.map(r => r.pairs), [1, 5]);
eq('an empty plan has no heaviest pair and no division by zero',
  (() => { const y = yieldCurve([], 20); return [y.total, y.rows.length, y.heaviest]; })(), [0, 0, null]);

// ── THE WINDOW CLASS (option B of docs/CC-CMD-2026-12-03-ledger-fingerprint-covers-more-than-the-measurement-depends-on.md) ──
// `none-in-window` says no event in the snapshot commences on the slate's date or the next. The only code between the payload
// and that count is `slateWindow` and the helper it calls, `nextDay`, so that is all the measurement depends on. The ledger used
// to fingerprint the whole matcher file, which changed four times after 2026-09-19 in functions this result never touches, and
// the two NFL preseason pairs were re-bought for it. The CC-CMD named `slateWindow` alone; reading the function shows the call to
// `nextDay`, so the fingerprint covers both and refuses to compute if a function they call is not covered.
eq('none-in-window is a WINDOW class', kindOf('none-in-window'), 'window');
eq('the other matcher classes are unchanged', ['pool-exhausted', 'priced-zero', 'partial'].map(kindOf), ['matcher', 'matcher', 'matcher']);
eq('a stamped window row is dead while the request and the window code are unchanged', stillDead(row('none-in-window'), NOW), true);
eq('...and survives ANY change to the rest of the matcher: that is what the class is for',
  stillDead(row('none-in-window', NOW.params_fp, 'DIFFERENT'), NOW), true);
eq('...and expires when the window code changes', stillDead(row('none-in-window', NOW.params_fp, NOW.matcher_fp, 'www222'), NOW), false);
eq('...and when the request shape changes', stillDead(row('none-in-window', 'us|h2h|12'), NOW), false);
// (`row()` defaults its fourth argument, so passing undefined would hand back a STAMPED row: build the absent case without the key.)
const bare = (klass) => ({ klass, params_fp: NOW.params_fp, matcher_fp: NOW.matcher_fp });
eq('A ROW THAT WAS NEVER STAMPED EXCLUDES NOTHING: absent, null and empty are not a fingerprint that matches',
  [bare('none-in-window'), { ...bare('none-in-window'), window_fp: null }, { ...bare('none-in-window'), window_fp: '' }].map(r => stillDead(r, NOW)), [false, false, false]);
eq('...and the same row, stamped, is dead: so the three above are not false for some other reason',
  stillDead({ ...bare('none-in-window'), window_fp: NOW.window_fp }, NOW), true);
eq('...and no current fingerprint to compare with excludes nothing either, even against a stamped row',
  stillDead(row('none-in-window'), { params_fp: NOW.params_fp, matcher_fp: NOW.matcher_fp }), false);
eq('two missing fingerprints are not a match', stillDead({ klass: 'none-in-window', params_fp: NOW.params_fp, matcher_fp: 'x' }, { params_fp: NOW.params_fp, matcher_fp: 'x' }), false);
eq('...and neither are two empty ones, which are equal and mean nothing',
  stillDead({ ...bare('none-in-window'), window_fp: '' }, { ...NOW, window_fp: '' }), false);

// THE FINGERPRINT, on a small source the test owns.
const SRC_W = (extra = '', slate = "  return events.filter(e => e);", next = "  return 'x';") => `// header
export function other() {
  return 1;
}

function nextDay(iso) {
  const t = Date.parse(\`\${iso}T00:00:00Z\`);
${next}
}
${extra}
/** a doc comment above the function */
export function slateWindow(events, isoDate) {
  const d2 = nextDay(isoDate);
  if (!isoDate || !d2) return events;
${slate}
}

export function matchSlate() {
  return slateWindow([], 'x');
}
`;
// A fingerprint, or what the refusal said. A test that calls windowFingerprint bare turns a broken one into a crash with no assertion
// named; these turn it into a failure that says which assertion and why (scripts/mutate-dead-pairs.mjs prints the first red of every mutant).
const fpOf = (src) => { try { return windowFingerprint(src); } catch (e) { return `REFUSED: ${e.message}`; } };
const isFp = (src) => { const x = fpOf(src); return /^[0-9a-f]{12}$/.test(x) ? 'a fingerprint' : x; };
// Both are real fingerprints, and they differ / agree. Two refusals that happen to say the same thing are neither.
const moves = (a, b) => isFp(a) === 'a fingerprint' && isFp(b) === 'a fingerprint' && fpOf(a) !== fpOf(b);
const stays = (a, b) => isFp(a) === 'a fingerprint' && isFp(b) === 'a fingerprint' && fpOf(a) === fpOf(b);
const FW = fpOf(SRC_W());
eq('the fingerprint is twelve hex characters', isFp(SRC_W()), 'a fingerprint');
eq('...the same source gives the same one', fpOf(SRC_W()), FW);
eq('...an edit anywhere ELSE in the file does not move it (another function, a comment, the caller)',
  [stays(SRC_W(), SRC_W().replace('return 1;', 'return 2;')), stays(SRC_W(), SRC_W().replace('a doc comment', 'a different doc comment')), stays(SRC_W(), SRC_W().replace("slateWindow([], 'x')", "slateWindow([1], 'x')"))], [true, true, true]);
eq('...an edit to slateWindow moves it', moves(SRC_W(), SRC_W('', "  return events.filter(e => !e);")), true);
eq('...an edit to the helper it calls moves it too (the case the CC-CMD as filed would have missed)', moves(SRC_W(), SRC_W('', undefined, "  return 'y';")), true);
eq('which functions it covers is a named list, not a pattern', WINDOW_FUNCTIONS, ['nextDay', 'slateWindow']);
// What a refusal said. A TypeError from calling something that does not exist is NOT one of windowFingerprint's refusals and must
// not pass as one: that is how a test of "it refuses" goes green against a function that was never written.
const refusal = (f) => { try { f(); return 'returned'; } catch (e) { return e && e.name === 'Error' && /^window fingerprint: /.test(e.message) ? e.message.slice('window fingerprint: '.length) : `other: ${e && e.name}`; } };
eq('A FUNCTION IT COVERS BEING ABSENT IS A REFUSAL, never an empty hash',
  refusal(() => windowFingerprint(SRC_W().replace('function nextDay(iso) {', 'function nextDayX(iso) {'))), 'function nextDay not found');
eq('...and so is a source that is not text at all',
  [refusal(() => windowFingerprint('')), refusal(() => windowFingerprint(null)), refusal(() => windowFingerprint(undefined)), refusal(() => windowFingerprint(42))],
  Array(4).fill('the source is not a non-empty string'));
eq('...and so is a declaration that appears twice, which would hash whichever came first',
  refusal(() => windowFingerprint(SRC_W() + '\nfunction nextDay(iso) {\n  return 1;\n}\n')), 'function nextDay is declared 2 times');
const UNCLOSED = SRC_W().split('\n\nexport function matchSlate')[0].replace(/\n\}$/, '\n  }');
eq('...and a function with no closing brace at the left margin, where hashing to the end of the file would be the alternative',
  [UNCLOSED.endsWith('\n  }'), refusal(() => windowFingerprint(UNCLOSED))], [true, 'function slateWindow has no closing brace at the left margin']);
eq('...and a function whose block does not open on its declaration line, which could not be told from a one-line function',
  refusal(() => windowFingerprint(SRC_W().replace('function nextDay(iso) {', 'function nextDay(iso)\n{'))), 'function nextDay does not open its block on its declaration line');
eq('A COVERED FUNCTION CALLING A FUNCTION OF THE FILE THAT IT DOES NOT COVER IS A REFUSAL: this is how nextDay was nearly missed',
  refusal(() => windowFingerprint(SRC_W().replace('const d2 = nextDay(isoDate);', 'const d2 = shiftDay(isoDate);') + '\nfunction shiftDay(d) {\n  return d;\n}\n')),
  'slateWindow mentions shiftDay, a top-level binding of this file that the fingerprint does not cover');
eq('...and so is a mention of a top-level constant, which is as much a dependency as a function',
  refusal(() => windowFingerprint(SRC_W().replace("  return 'x';", "  return LIMIT;") + '\nconst LIMIT = 3;\n')),
  'nextDay mentions LIMIT, a top-level binding of this file that the fingerprint does not cover');
eq('...while a call to something that is not a binding of the file (a builtin, a method) is not one',
  isFp(SRC_W('', "  return [...new Set(events)].filter(e => String(e).slice(0, 3));")), 'a fingerprint');
eq('...nor is a property that happens to share a binding\'s name',
  isFp(SRC_W('', "  return events.filter(e => e.matchSlate);")), 'a fingerprint');
eq('...nor a name in a comment, which is not a call',
  isFp(SRC_W('', "  return events; // matchSlate counts what this returns")), 'a fingerprint');
eq('a comment INSIDE a covered function moves the fingerprint: the safe direction, a pair offered again and never one hidden',
  moves(SRC_W('', "  return events; // a comment"), SRC_W('', "  return events; // a different comment")), true);

// THE REAL FILE. Nothing here pins its fingerprint: an edit to the window code is meant to change it, and to revive the window rows.
const MATCHER_SRC = readFileSync(process.env.DEAD_PAIRS_MATCHER || 'src/odds-name-match.js', 'utf8');
eq('the real matcher file fingerprints cleanly: both functions found once, and nothing they call is left uncovered',
  isFp(MATCHER_SRC), 'a fingerprint');
eq('...and an edit to a function the window code does not call leaves it alone',
  stays(MATCHER_SRC, MATCHER_SRC.replace('export function teamTokens(name) {', 'export function teamTokens(name) {\n  void 0;')), true);
// An edit to the window code on the REAL file moves the fingerprint: a test that only showed non-window edits leave it alone would pass
// against a fingerprint of nothing. `edit` refuses an anchor that is not unique, because a replace that changed nothing would pass these by default.
const edit = (from, to) => { if (MATCHER_SRC.split(from).length !== 2) throw new Error(`edit anchor ${JSON.stringify(from)} is not unique in the matcher source`); return MATCHER_SRC.replace(from, to); };
eq('...and an edit to nextDay on the real file moves it', moves(MATCHER_SRC, edit('t + 86400000', 't + 86400001')), true);
eq('...and so does an edit to slateWindow', moves(MATCHER_SRC, edit('return list.filter(e => ok.has(', 'return list.filter(e => !ok.has(')), true);
// THE PREMISE THE CLASS RESTS ON, as a check that fails the day it stops being true (Rule 100): the `in_window` the ledger stores
// is `slateWindow(all, isoDate).length` and nothing else. If matchSlate ever filtered the pool further, or the fill fed the
// classifier something other than the pool's size, a `none-in-window` row would depend on code the fingerprint does not cover.
const once = (re, text = MATCHER_SRC) => (text.match(new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g')) || []).length;
eq('THE POOL IS slateWindow(all, isoDate), declared once', once(/\bconst pool = slateWindow\(all, isoDate\);/), 1);
eq('...and the size reported is that pool\'s, once', once(/\bpoolSize: pool\.length,/), 1);
eq('...and nothing resizes the pool between the two', once(/\bpool\.(?:push|splice|pop|shift|unshift|fill|copyWithin)\(|\bpool\.length\s*=[^=]|(?<!\bconst )\bpool\s*=[^=]/), 0);

// ── THE MIGRATION: columns added to a table that already exists ──────────────
// A create-if-missing statement leaves a table that is already there exactly as it was, so a
// ledger made before this column needs an ALTER. SQLite has no ADD COLUMN IF NOT EXISTS;
// the idempotent form is to run it and accept ONE named error. Any other error is a
// failure, and it fails the run before a ledger read that would mislead.
const calls = [];
const dupMsg = (col) => `d1 HTTP 500: {"ok":false,"error":"D1_ERROR: duplicate column name: ${col}: SQLITE_ERROR"}`;
const execOk = async (sql) => { calls.push(sql); return []; };
const execDupAll = async (sql) => { calls.push(sql); throw new Error(dupMsg(/ADD COLUMN (\w+)/.exec(sql)[1])); };
const execBad = async (sql) => { calls.push(sql); throw new Error('d1 HTTP 403: {"ok":false,"error":"table not allowed","table":"odds_fill_dead_pairs"}'); };
// the first column is there already, the second is not
const execFirstThere = async (sql) => { if (/no_market/.test(sql)) throw new Error(dupMsg('no_market')); };
// the first is added, then the second fails for a reason that is not "already there"
const execSecondFails = async (sql) => { if (/window_fp/.test(sql)) throw new Error('d1 HTTP 500: {"ok":false,"error":"D1_ERROR: database is locked"}'); };
// each duplicate error names ITS column: a duplicate for one must not excuse the other
const execWrongDup = async (sql) => { throw new Error(dupMsg('no_market')); };
eq('an old table gets both columns, each by its own statement, in this order', await migrateLedger(execOk), { added: ['no_market', 'window_fp'] });
eq('...and exactly those two statements ran', calls, [LEDGER_ADD_NO_MARKET, LEDGER_ADD_WINDOW_FP]);
eq('...which add nullable columns and touch nothing else',
  [/^ALTER TABLE odds_fill_dead_pairs ADD COLUMN no_market INTEGER$/.test(LEDGER_ADD_NO_MARKET), /^ALTER TABLE odds_fill_dead_pairs ADD COLUMN window_fp TEXT$/.test(LEDGER_ADD_WINDOW_FP)], [true, true]);
eq('a table that has both is fine and says nothing was added', await migrateLedger(execDupAll), { added: [] });
eq('a table that has the first and not the second gets the second', await migrateLedger(execFirstThere), { added: ['window_fp'] });
eq('ANY OTHER FAILURE IS A FAILURE (a 403 must not read as "already migrated")',
  await migrateLedger(execBad).then(() => 'returned', (e) => /table not allowed/.test(e.message) ? 'rethrown' : 'other'), 'rethrown');
eq('...including one on the SECOND column after the first succeeded',
  await migrateLedger(execSecondFails).then(() => 'returned', (e) => /database is locked/.test(e.message) ? 'rethrown' : 'other'), 'rethrown');
eq('...and a duplicate-column error for the OTHER column does not excuse this one',
  await migrateLedger(execWrongDup).then(() => 'returned', (e) => /no_market/.test(e.message) ? 'rethrown' : 'other'), 'rethrown');

// ── THE QUERY HOUR, PER SPORT ───────────────────────────────────────────────
// docs/CC-CMD-2026-12-10-fill-asks-afl-after-its-games-start.md. The fill asked the vendor for noon UTC for every sport. An AFL date's games start between
// 03:15Z and about 11:30Z, so at noon the vendor's list held the games still running and the next day's: the 2026-05-16 fixture priced 1 of its 3 games at
// noon and 3 of 3 at 00:00Z (outbox/afl-probe-2026-12-10.json). The hour is part of the request shape, which is the ledger's params_fp, so a row measured at
// noon stops forbidding once its sport is asked at another hour, and only that sport's rows are re-opened.
//
// Every call goes through a guard, so that a lib without the names yet FAILS an assertion with a stated reason instead of crashing the check: a mutant
// caught by a crash proves less than one caught by the assertion written for it.
const NOON = 'us|h2h,totals|12', MIDNIGHT = 'us|h2h,totals|00';
const have = (f) => typeof f === 'function';
const hourOf = (s) => have(queryHourFor) ? queryHourFor(s) : '(the lib has no queryHourFor)';
const shapeOf = (s) => have(requestShapeFor) ? requestShapeFor(s) : '(the lib has no requestShapeFor)';
const tableOf = (f) => (typeof QUERY_HOUR === 'object' && QUERY_HOUR) ? f(QUERY_HOUR) : '(the lib has no QUERY_HOUR)';
const OTHERS = ['la liga', 'ligue 1', 'bundesliga', 'serie a', 'cfl', 'cfb', 'nfl', 'ufl', 'ipl', 'uefa champions league', 'efl cup'];
eq('AFL is asked at 00:00Z, before the first bounce of any day', hourOf('afl'), '00');
eq('...whatever the case its label arrives in', [hourOf('AFL'), hourOf('Afl')], ['00', '00']);
eq('every other reachable sport is asked at noon, as before', OTHERS.map(hourOf), OTHERS.map(() => '12'));
eq('no sport, or one nobody named, is asked at noon: the default is the old behaviour', [hourOf(undefined), hourOf(null), hourOf(''), hourOf('curling')], ['12', '12', '12', '12']);
eq('a label that is a property of every object is not a table entry', [hourOf('constructor'), hourOf('__proto__'), hourOf('toString')], ['12', '12', '12']);
eq('the request shape carries the hour', [shapeOf('afl'), shapeOf('nfl'), shapeOf(null)], [MIDNIGHT, NOON, NOON]);
eq('...built from it, never beside it', ['afl', 'nfl', 'cfb'].map((s) => shapeOf(s).endsWith(`|${hourOf(s)}`)), [true, true, true]);
eq('the table names AFL and nothing else', tableOf((t) => Object.keys(t)), ['afl']);
eq('...cannot be edited at run time', tableOf((t) => Object.isFrozen(t)), true);
eq('...and holds two-digit UTC hours only', tableOf((t) => Object.values(t).every((h) => /^([01]\d|2[0-3])$/.test(h))), true);

// The run compares each pair against the shape of ITS sport. `params_for` is how a run says so; a run without it is judged against its one shape, as before.
const NOW_PS = { params_fp: NOON, params_for: have(requestShapeFor) ? requestShapeFor : undefined, matcher_fp: 'aaa111', window_fp: 'www111' };
const NOW_ONE = { params_fp: NOON, matcher_fp: 'aaa111', window_fp: 'www111' };
const SR = (sport, klass, params) => ({ sport, klass, params_fp: params, matcher_fp: 'aaa111', window_fp: 'www111' });
eq('AFL: a row measured at noon no longer forbids a 00:00Z request', stillDead(SR('afl', 'vendor-exhausted', NOON), NOW_PS), false);
eq('...a row measured at 00:00Z does', stillDead(SR('afl', 'vendor-exhausted', MIDNIGHT), NOW_PS), true);
eq('...another sport measured at noon still forbids: its question did not change', stillDead(SR('la liga', 'vendor-exhausted', NOON), NOW_PS), true);
eq('...and another sport stamped with the AFL hour does not: that was not its question', stillDead(SR('la liga', 'vendor-exhausted', MIDNIGHT), NOW_PS), false);
eq('a run with one shape judges every sport against it, as before',
  [stillDead(SR('afl', 'vendor-exhausted', NOON), NOW_ONE), stillDead(SR('afl', 'vendor-exhausted', MIDNIGHT), NOW_ONE)], [true, false]);
eq('a params_for that answers nothing is refused, not read as "every row is a different question" (which would re-buy every dead pair)',
  [undefined, '', 12].map((bad) => throws(() => stillDead(SR('afl', 'vendor-exhausted', NOON), { ...NOW_PS, params_for: () => bad }))), ['TypeError', 'TypeError', 'TypeError']);

const AFLP = { sport: 'afl', date: '2026-05-16', games: [{ id: 1 }, { id: 2 }, { id: 3 }] };
const AFLR = (params) => ({ sport: 'afl', date: '2026-05-16', klass: 'partial', params_fp: params, matcher_fp: 'aaa111', no_market: 1 });
eq('a no-market count measured at noon does not discount an AFL pair asked at 00:00Z', have(weigh) ? weigh(AFLP, AFLR(NOON), NOW_PS) : '(the lib has no weigh)', 3);
eq('...one measured at 00:00Z does', have(weigh) ? weigh(AFLP, AFLR(MIDNIGHT), NOW_PS) : '(the lib has no weigh)', 2);
eq('...and a run with one shape weighs as before', have(weigh) ? weigh(AFLP, AFLR(NOON), NOW_ONE) : '(the lib has no weigh)', 2);

// THE PLAN, end to end. Ledger rows are the real kinds (outbox/targeted-odds-fill-20261210T211341Z.log): AFL vendor-exhausted and none-in-window, la liga
// vendor-exhausted, cfb no-market, nfl none-in-window, every one stamped with the noon shape the whole ledger holds today.
const PAIR = (sport, date, n) => ({ sport, date, games: Array.from({ length: n }, (_, i) => ({ id: `${sport}${date}${i}` })) });
const LED = [
  { ...SR('afl', 'vendor-exhausted', NOON), date: '2026-05-09' },
  { ...SR('afl', 'none-in-window', NOON), date: '2026-05-10' },
  { ...SR('afl', 'no-market', NOON), date: '2026-05-14', no_market: 2 },
  { ...SR('la liga', 'vendor-exhausted', NOON), date: '2026-05-24' },
  { ...SR('cfb', 'no-market', NOON), date: '2026-09-03', no_market: 3 },
  { ...SR('nfl', 'none-in-window', NOON), date: '2026-08-13' },
];
const AFL_PLAN = [PAIR('afl', '2026-05-09', 2), PAIR('afl', '2026-05-10', 1), PAIR('afl', '2026-05-14', 2), PAIR('la liga', '2026-05-24', 9),
              PAIR('cfb', '2026-09-03', 3), PAIR('nfl', '2026-08-13', 10), PAIR('ipl', '2026-05-11', 1)];
const names = (xs) => xs.map((x) => `${x.sport} ${x.date}`);
const exPS = excludeDead(AFL_PLAN, LED, NOW_PS, 20), exOne = excludeDead(AFL_PLAN, LED, NOW_ONE, 20);
eq('THE PLAN: under per-sport shapes the three AFL pairs re-enter and the other known-dead pairs stay out',
  [names(exPS.kept), names(exPS.skipped)], [['afl 2026-05-09', 'afl 2026-05-10', 'afl 2026-05-14', 'ipl 2026-05-11'], ['la liga 2026-05-24', 'cfb 2026-09-03', 'nfl 2026-08-13']]);
eq('...which is the whole difference from a run with one shape, where all six dead pairs stay out', [names(exOne.kept), exOne.skipped.length], [['ipl 2026-05-11'], 6]);
eq('...and an AFL pair re-enters at its full weight: the no-market count was measured under another question',
  exPS.kept.find((p) => p.date === '2026-05-14')?.weight, 2);
const OTHER_PLAN = AFL_PLAN.filter((p) => p.sport !== 'afl'), OTHER_LED = LED.filter((r) => r.sport !== 'afl');
eq('THE PLAN FOR EVERY OTHER SPORT IS BYTE-IDENTICAL to a run with one shape: the table changes nothing for a sport it does not name',
  JSON.stringify(excludeDead(OTHER_PLAN, OTHER_LED, NOW_PS, 20)) === JSON.stringify(excludeDead(OTHER_PLAN, OTHER_LED, NOW_ONE, 20)), true);

// ── THE WIRING, which nothing above calls ───────────────────────────────────
// The fill's live half is module-top-level code that talks to D1 and the vendor, so
// none of the tests above run it. These read the REAL script and pin the lines that
// connect the tested functions to the run. They are regexes because this file does
// not contain the text it searches for, and each one is a line a mutant removes
// (scripts/mutate-dead-pairs.mjs, the W mutants).
const SRC = readFileSync(FILL, 'utf8');
let pins = 0;
const pin = (label, re) => { pins++; eq(label, re.test(SRC), true); };
// ...and the other half of that premise: what the fill hands the classifier as `inWindow` is the pool's size, or 0 for a payload with no events.
eq('THE FILL FEEDS THE CLASSIFIER THE POOL SIZE AND NOTHING ELSE AS inWindow (or 0, with no events at all)',
  [...SRC.matchAll(/\binWindow: ([^,}\s]+)/g)].map(m => m[1]).sort(), ['0', 'slate.poolSize', 'slate.poolSize']);
eq('...and `events` is the payload\'s own length', [...SRC.matchAll(/\bevents: ([^,}\s]+)/g)].map(m => m[1]).sort(), ['0', 'events.length', 'events.length']);
pin('THE FILL: the ledger read asks for no_market',
  /SELECT sport, date, klass, params_fp, matcher_fp, events, in_window, priced, wanted, no_market, window_fp\s+FROM odds_fill_dead_pairs/);
pin('THE FILL: the table is created with the column, then migrated',
  /no_market INTEGER, window_fp TEXT,\s+PRIMARY KEY \(sport, date\)\)`, \[\], \{ write: true \}\);\s*(?:\/\/[^\n]*\n\s*)*await migrateLedger\(/);
const INS = /INSERT OR REPLACE INTO odds_fill_dead_pairs\s*\(([^)]*)\)\s*VALUES \(([^)]*)\)/.exec(SRC);
eq('THE FILL: a pair\'s outcome is recorded with both columns, and with one placeholder per column',
  !!INS && /\bno_market\b/.test(INS[1]) && /\bwindow_fp\b/.test(INS[1]) && INS[1].split(',').map(x => x.trim()).filter(Boolean).length === INS[2].split(',').length, true);
pin('THE FILL: ...and the values written are the pair\'s count and the window fingerprint of THIS run, last',
  /new Date\(\)\.toISOString\(\), o\.noMarket, FP_NOW\.window_fp\]/);
pin('THE FILL: the matcher is read ONCE, as text', /const MATCHER_SRC = readFileSync\(new URL\('\.\.\/src\/odds-name-match\.js', import\.meta\.url\), 'utf8'\);/);
pin('THE FILL: ...the whole-file fingerprint is a hash of that text', /const MATCHER_FP = createHash\('sha256'\)\.update\(MATCHER_SRC\)\.digest\('hex'\)\.slice\(0, 12\);/);
pin('THE FILL: ...and the window fingerprint is computed from the SAME text, by the lib', /const WINDOW_FP = windowFingerprint\(MATCHER_SRC\);/);
pin('THE FILL: ...and the run compares each pair against the shape of its own sport',
  /const FP_NOW = \{ params_fp: REQUEST_SHAPE, params_for: requestShapeFor, matcher_fp: MATCHER_FP, window_fp: WINDOW_FP \};/);
pin('THE FILL: the vendor is asked for the hour the table gives THIS pair\'s sport', /&date=\$\{p\.date\}T\$\{queryHourFor\(p\.sport\)\}:00:00Z/);
eq('...and no request is hard-coded to noon any more', /T12:00:00Z/.test(SRC), false);
pin('THE FILL: the ledger row records the shape of THIS pair\'s sport, the one that was asked', /FP_NOW\.params_for\(p\.sport\), FP_NOW\.matcher_fp, PER_CALL_COST/);
pin('THE FILL: the table and its functions are the lib\'s, not a second copy', /import \{[^}]*\bqueryHourFor\b[^}]*\brequestShapeFor\b[^}]*\} from '\.\/lib\/dead-pairs\.cjs';/);
eq('...and the default shape is derived from them, not a second literal that could drift from the table', /const REQUEST_SHAPE = 'us/.test(SRC), false);
pin('THE FILL: a pair asked at another hour says so, and one asked at the default says nothing',
  /const askedAt = \(p\) => queryHourFor\(p\.sport\) === queryHourFor\(null\) \? '' : `  \(asked at \$\{queryHourFor\(p\.sport\)\}:00Z\)`;/);
pin('THE FILL: ...in the plan', /no h2h market\)`\)\s*\+ askedAt\(p\)\);/);
pin('THE FILL: ...in the result of a pair that returned events', /-> \$\{klass\}\$\{askedAt\(p\)\}`\);/);
pin('THE FILL: ...in the result of a pair that returned none', /billed \$\{PER_CALL_COST\}\) -> \$\{k\}\$\{askedAt\(p\)\}`\);/);
pin('THE FILL: the log says which hours the run asked for, once, at the top', /query hour \(UTC\): \$\{Object\.entries\(QUERY_HOUR\)\.map\(\(\[s, h\]\) => `\$\{s\} \$\{h\}:00`\)\.join\(', '\)\}; every other sport \$\{queryHourFor\(null\)\}:00/);
pin('THE FILL: the closing line names the shapes this run wrote, not one constant', /params \$\{\[\.\.\.new Set\(plan\.map\(p => FP_NOW\.params_for\(p\.sport\)\)\)\]\.join\(' and '\)\}, matcher/);
const FP_BLOCK = (/const MATCHER_SRC[\s\S]*?const FP_NOW[^\n]*/.exec(SRC) || [''])[0].replace(/\/\/[^\n]*/g, '');
eq('THE FILL: nothing between the read and the comparison catches a failure of it', [FP_BLOCK.length > 0, /\b(?:try|catch)\b/.test(FP_BLOCK)], [true, false]);
eq('THE FILL: ...and the sentinel that used to stand in for an unreadable matcher is gone', /return 'unreadable'/.test(SRC), false);
pin('THE FILL: a game with no h2h market is counted for ITS PAIR, beside the run\'s total',
  /if \(!h2h\) \{ noH2hMarket\+\+; pairNoMarket\+\+; continue; \}/);
pin('THE FILL: the pair\'s own count, not the run\'s, is what is recorded',
  /priced: hit, wanted: p\.games\.length, noMarket: pairNoMarket \}\)\s*\n\s*: classifyPair\(\{ events: events\.length, inWindow: slate\.poolSize, priced: hit, wanted: p\.games\.length, noMarket: pairNoMarket \}\)/);
pin('THE FILL: a pair the vendor returned nothing for records a no-market count of 0',
  /priced: 0, wanted: p\.games\.length, noMarket: 0 \}\)/);
pin('THE FILL: the plan is cut heaviest-by-weight first', /heaviestFirst\(filtered\)\.slice\(0, MAX_PAIRS\)/);
pin('THE FILL: ...and no sort by games lacking a row remains', { test: (s) => !/b\.games\.length - a\.games\.length/.test(s) });
pin('THE FILL: the yield curve is the weighed one', /yieldCurve\(filtered, PER_CALL_COST\)/);

console.log(`\n${n - bad} of ${n} passed.`);
console.log('COVERAGE: classifyPair, stillDead, excludeDead, heaviestFirst, yieldCurve and migrateLedger — 1 file —');
console.log(`plus ${pins} pins on the lines of scripts/targeted-odds-fill.mjs that call them. It does NOT run that`);
console.log('script, so the D1 reads and writes, the vendor call and the migration against the real table are');
console.log('proved by a dispatched dry run, and it cannot know whether a pair the vendor once had nothing for');
console.log('will stay that way.');
process.exit(bad ? 1 : 0);
