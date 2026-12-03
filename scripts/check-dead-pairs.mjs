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
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const MOD = process.env.DEAD_PAIRS_MODULE || './lib/dead-pairs.cjs';
const FILL = process.env.DEAD_PAIRS_FILL || 'scripts/targeted-odds-fill.mjs';
const lib = createRequire(import.meta.url)(MOD);
const { classifyPair, stillDead, excludeDead, pairKey, kindOf, heaviestFirst, yieldCurve, migrateLedger, LEDGER_ADD_NO_MARKET } = lib;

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
const NOW = { params_fp: 'us|h2h,totals|12', matcher_fp: 'aaa111' };
const row = (klass, p = NOW.params_fp, m = NOW.matcher_fp) => ({ klass, params_fp: p, matcher_fp: m });

eq('a vendor-empty pair stays dead', stillDead(row('no-events'), NOW), true);
eq('...and stays dead even when the matcher changes — their data is not our code',
  stillDead(row('no-events', NOW.params_fp, 'DIFFERENT'), NOW), true);
eq('...but not when the REQUEST changes: different markets is a different question',
  stillDead(row('no-events', 'us|h2h|12'), NOW), false);

eq('A MATCHER-DEPENDENT EXCLUSION EXPIRES WHEN THE MATCHER CHANGES',
  stillDead(row('priced-zero', NOW.params_fp, 'DIFFERENT'), NOW), false);
eq('...and so does none-in-window, because the window rule lives in matchSlate',
  stillDead(row('none-in-window', NOW.params_fp, 'DIFFERENT'), NOW), false);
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
eq('A NEW MATCHER RESTORES THE MATCHER-DEPENDENT PAIRS',
  excludeDead(PLAN, LEDGER, { ...NOW, matcher_fp: 'bbb222' }, 20).kept.length, 3);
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

// ── THE MIGRATION: a column added to a table that already exists ────────────
// A create-if-missing statement leaves a table that is already there exactly as it was, so a
// ledger made before this column needs an ALTER. SQLite has no ADD COLUMN IF NOT EXISTS;
// the idempotent form is to run it and accept ONE named error. Any other error is a
// failure, and it fails the run before a ledger read that would mislead.
const calls = [];
const execOk = async (sql) => { calls.push(sql); return []; };
const execDup = async (sql) => { calls.push(sql); throw new Error('d1 HTTP 500: {"ok":false,"error":"D1_ERROR: duplicate column name: no_market: SQLITE_ERROR"}'); };
const execBad = async (sql) => { calls.push(sql); throw new Error('d1 HTTP 403: {"ok":false,"error":"table not allowed","table":"odds_fill_dead_pairs"}'); };
eq('an old table gets the column', await migrateLedger(execOk), { added: true });
eq('...with exactly one statement, the one the lib exports', calls, [LEDGER_ADD_NO_MARKET]);
eq('...which adds a nullable no_market INTEGER and touches nothing else',
  /^ALTER TABLE odds_fill_dead_pairs ADD COLUMN no_market INTEGER$/.test(LEDGER_ADD_NO_MARKET), true);
eq('a table that already has it is fine', await migrateLedger(execDup), { added: false });
eq('ANY OTHER FAILURE IS A FAILURE (a 403 must not read as "already migrated")',
  await migrateLedger(execBad).then(() => 'returned', (e) => /table not allowed/.test(e.message) ? 'rethrown' : 'other'), 'rethrown');

// ── THE WIRING, which nothing above calls ───────────────────────────────────
// The fill's live half is module-top-level code that talks to D1 and the vendor, so
// none of the tests above run it. These read the REAL script and pin the lines that
// connect the tested functions to the run. They are regexes because this file does
// not contain the text it searches for, and each one is a line a mutant removes
// (scripts/mutate-dead-pairs.mjs, the W mutants).
const SRC = readFileSync(FILL, 'utf8');
const pin = (label, re) => eq(label, re.test(SRC), true);
pin('THE FILL: the ledger read asks for no_market',
  /SELECT sport, date, klass, params_fp, matcher_fp, events, in_window, priced, wanted, no_market\s+FROM odds_fill_dead_pairs/);
pin('THE FILL: the table is created with the column, then migrated',
  /no_market INTEGER,\s+PRIMARY KEY \(sport, date\)\)`, \[\], \{ write: true \}\);\s*(?:\/\/[^\n]*\n\s*)*await migrateLedger\(/);
const INS = /INSERT OR REPLACE INTO odds_fill_dead_pairs\s*\(([^)]*)\)\s*VALUES \(([^)]*)\)/.exec(SRC);
eq('THE FILL: a pair\'s outcome is recorded with the column, and with one placeholder per column',
  !!INS && /\bno_market\b/.test(INS[1]) && INS[1].split(',').map(x => x.trim()).filter(Boolean).length === INS[2].split(',').length, true);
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
console.log('plus nine pins on the lines of scripts/targeted-odds-fill.mjs that call them. It does NOT run that');
console.log('script, so the D1 reads and writes, the vendor call and the migration against the real table are');
console.log('proved by a dispatched dry run, and it cannot know whether a pair the vendor once had nothing for');
console.log('will stay that way.');
process.exit(bad ? 1 : 0);
