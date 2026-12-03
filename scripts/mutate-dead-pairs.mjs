// Rule 90 for scripts/check-dead-pairs.mjs.
//
// This module decides what NOT to buy. Both ways of being wrong cost: re-buying
// a pair that cannot pay is 20 credits every run forever, and locking out a
// pair a matcher fix would recover is a game that never gets priced. So the
// expiry rules matter as much as the classification, and M4-M6 exist for them.
//
// Mutants are placed BESIDE the original and deleted on exit, and a POSITIVE
// CONTROL runs an unmutated copy at the mutant location first.
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve, dirname } from 'node:path';

const SRC = 'scripts/lib/dead-pairs.cjs';
// THREE TARGETS (2026-12-03). The classifier is the lib; the fill script is pinned by regexes in the check, so a
// mutant of it is a copy the check is pointed at (DEAD_PAIRS_FILL); the seed script has its own self-test, so a
// mutant of it is a copy that is run. Nothing is ever mutated in place.
const TARGETS = {
  lib:  { path: SRC,                            ext: 'cjs' },
  fill: { path: 'scripts/targeted-odds-fill.mjs', ext: 'mjs' },
  seed: { path: 'scripts/seed-dead-pairs.mjs',    ext: 'mjs' },
};
const originals = Object.fromEntries(Object.entries(TARGETS).map(([k, t]) => [k, readFileSync(t.path, 'utf8')]));
const original = originals.lib;
const born = [];
// A copy sits BESIDE its original so the relative imports of the seed copy resolve.
const place = (text, tag, target = 'lib') => {
  const t = TARGETS[target];
  const p = join(dirname(t.path), `.mutant-${tag}-${Math.random().toString(36).slice(2, 8)}.${t.ext}`);
  writeFileSync(p, text); born.push(p); return resolve(p);
};
process.on('exit', () => { for (const p of born) { try { unlinkSync(p); } catch (_e) {} } });

const run = (modulePath, extraEnv = {}) => {
  try {
    execFileSync(process.execPath, ['scripts/check-dead-pairs.mjs'],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, DEAD_PAIRS_MODULE: modulePath, ...extraEnv } });
    return true;
  } catch { return false; }
};
const runSeed = (path) => {
  try { execFileSync(process.execPath, [path, '--self-test'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); return true; }
  catch { return false; }
};
// A mutant is caught when the check that owns its target goes red.
const runTarget = (target, path) => target === 'lib' ? run(path)
  : target === 'fill' ? run(resolve(SRC), { DEAD_PAIRS_FILL: path })
  : runSeed(path);

if (!run(resolve(SRC))) { console.log('FAIL — the self-test is already red on clean source.'); process.exit(1); }
if (!run(place(original, 'control'))) {
  console.log('FAIL — an UNMUTATED copy at the mutant location is red, so no verdict below would mean anything.');
  process.exit(1);
}
for (const t of ['fill', 'seed']) {
  if (!runTarget(t, resolve(TARGETS[t].path))) { console.log(`FAIL — the check is already red on clean ${t} source.`); process.exit(1); }
  if (!runTarget(t, place(originals[t], 'control', t))) {
    console.log(`FAIL — an UNMUTATED copy of the ${t} script at the mutant location is red, so no ${t} verdict below would mean anything.`);
    process.exit(1);
  }
}
console.log('baseline: the self-test passes on current source and on an unmutated copy at the mutant location, for the lib, the fill script and the seed script\n');

const MUTATIONS = [
  ['D1 priced-zero is filed as a vendor gap',
   "  'priced-zero':      'matcher',",
   "  'priced-zero':      'vendor',",
   'THE ONE THAT LOSES GAMES SILENTLY: 2026-09-12 cfb had 80 events in window and priced none — our reading failed, their data did not. As a vendor class it would survive every matcher fix and never be bought again. The first version of this mutation ADDED the class to a second set while leaving it in the first, changed nothing, and read as NOT CAUGHT — which is how the two-set shape was found and replaced with one mapping'],

  ['D11 vendor-exhausted is demoted to a matcher class',
   "  'vendor-exhausted': 'vendor',",
   "  'vendor-exhausted': 'matcher',",
   'THE ONE ROW THAT SAVES CREDITS TODAY: 2026-05-24 la liga returned ONE event against ten wanted games. That is a counting fact about their data, not our reading, so it must survive a matcher change — as a matcher class the seeded row would expire on the first matcher edit and the pair would be re-bought'],

  ['D12 the vendor ceiling is dropped, so an unfillable pair is re-bought forever',
   '  if (events < wanted - priced) return \'vendor-exhausted\';',
   '  if (false) return \'vendor-exhausted\';',
   'la liga falls through to pool-exhausted, a matcher class, and stops excluding anything the moment src/odds-name-match.js changes'],

  ['D13 the ceiling is compared against the wrong remainder',
   '  if (events < wanted - priced) return \'vendor-exhausted\';',
   '  if (events < wanted) return \'vendor-exhausted\';',
   'a pair that priced most of its games off a small slate would be called unfillable while events remain — the generous-ceiling argument only holds against the REMAINDER'],

  ['D2 the pool counts as exhausted while in-window events are still unused',
   '  if (inWindow <= priced) return \'pool-exhausted\';',
   '  if (inWindow >= priced) return \'pool-exhausted\';',
   'every partial pair would be declared dead, including 2026-09-05 cfb which is one game short of complete'],

  ['D3 a vendor with nothing is reported as a window problem',
   '  if (events === 0) return \'no-events\';',
   '  if (events === 0) return \'none-in-window\';',
   'the two expire differently — an empty vendor stays empty when our matcher changes, a window miss does not — so merging them makes the expiry wrong in one direction or the other'],

  ['D4 THE EXPIRY IS DROPPED: a matcher-dependent exclusion becomes permanent',
   "  if (kind === 'matcher' && row.matcher_fp !== now.matcher_fp) return false;",
   '  if (false) return false;',
   'this is the whole reason the ledger records the code it was measured under. Without it, fixing the matcher leaves the pairs it would have recovered locked out forever, with nothing saying why'],

  ['D5 a different request shape reuses the old answer',
   '  if (row.params_fp !== now.params_fp) return false;',
   '  if (false) return false;',
   'a run with different regions or markets is asking a different question; answering it from the old one skips pairs that were never tested under the new parameters'],

  ['D6 a partial pair is treated as dead',
   '  if (kind === null) return false;',
   '  if (false) return false;',
   'complete and unknown rows would exclude their own pairs, so a finished pair is listed as dead'],

  ['D7 an unreadable attempt becomes a dead pair',
   "    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return 'unknown';",
   "    if (false) return 'unknown';",
   'a malformed row would classify by arithmetic on strings and undefined, and a pair could be excluded on a measurement that never happened (Rule 99)'],

  ['D8 the ledger key drops the date',
   'const pairKey = (sport, date) => `${String(date)}\\t${String(sport).toLowerCase()}`;',
   'const pairKey = (sport, date) => `${String(sport).toLowerCase()}`;',
   'one dead NFL date would exclude every NFL date, and the plan would lose whole sports at a time'],

  ['D9 the key stops normalising case',
   'const pairKey = (sport, date) => `${String(date)}\\t${String(sport).toLowerCase()}`;',
   'const pairKey = (sport, date) => `${String(date)}\\t${String(sport)}`;',
   'the plan lowercases its sport and the log does not, so the ledger would silently never match and every exclusion would be a no-op that still reads as working'],

  ['D10 completion is decided by equality instead of sufficiency',
   '  if (priced >= wanted) return \'complete\';',
   '  if (priced === wanted) return \'complete\';',
   'a pair that priced more than it wanted falls through to the dead branches and gets excluded for having done too well'],

  // ── THE NO-MARKET WORK (2026-12-03, docs/CC-CMD-2026-12-03-fill-rebuys-pairs-that-cannot-pay.md) ────────────────────
  // N*: the classifier, the weight, the ordering, the curve and the migration, in the lib. W*: the lines of the fill script
  // that call them, which the check pins as text. S*: the seed script's own self-test. Every one is a way for a pair that
  // cannot pay to go back to the top of a plan, or for a count that cannot be read to rank one.
  ['N1 the no-market rule is dropped',
   "  if (noMarket >= wanted - priced) return 'no-market';",
   "  if (false) return 'no-market';",
   'a pair whose every remaining game has no h2h market is filed as partial or priced-zero, and is bought again'],
  ['N2 the no-market boundary is off by one',
   "  if (noMarket >= wanted - priced) return 'no-market';",
   "  if (noMarket > wanted - priced) return 'no-market';",
   'priced + noMarket = wanted, the exact shape of 2026-10-03, 10-10 and 10-17 cfb, stops being recognised'],
  ['N3 the vendor ceiling is skipped when any game is no-market',
   "  if (events < wanted - priced) return 'vendor-exhausted';",
   "  if (noMarket === 0 && events < wanted - priced) return 'vendor-exhausted';",
   'one event cannot cover three games however it is labelled; the ceiling is a counting fact and must come first'],
  ['N4 partial is no longer a dead class',
   "  'partial':          'matcher',\n",
   '',
   'the leftovers of a bought pair go back in every plan: the same snapshot and the same matcher return the same events'],
  ['N5 partial is filed as a vendor class',
   "  'partial':          'matcher',",
   "  'partial':          'vendor',",
   'a matcher fix could never revive a pair whose leftovers are the matcher\'s own misses'],
  ['N6 the weight forgets to subtract the no-market games',
   '  return Math.max(0, lacking - nm);',
   '  return lacking;',
   '2026-09-12 cfb weighs 13 again and the next plan opens with it'],
  ['N7 the no-market count is applied across a different request shape',
   '  if (nm === null || !now || row.params_fp !== now.params_fp) return lacking;',
   '  if (nm === null || !now) return lacking;',
   'no h2h market under h2h,totals says nothing about a request for other markets'],
  ['N8 a pair whose weight is zero is kept',
   '    } else if (weight <= 0) {',
   '    } else if (false) {',
   '2026-09-03 cfb, every remaining game no-market, is bought for 20 credits and prices nothing'],
  ['N9 a no_market that cannot be read is accepted',
   "  if (typeof v !== 'number' || !Number.isInteger(v) || v < 0) {",
   '  if (false) {',
   'a string, a negative or a fraction is coerced into a number that ranks a pair (Rule 99)'],
  ['N10 a partial row speaks for games it never measured',
   '  return pair.games.length <= row.wanted - row.priced;',
   '  return true;',
   'a game added to the date after the measurement is excluded by a row that was never about it'],
  ['N11 a row that its class excludes is not validated',
   '    const weight = weigh(p, row, now);',
   '    const weight = (row && stillDead(row, now)) ? 0 : weigh(p, row, now);',
   'garbage in no_market fails the plan only when the row happens not to exclude its pair'],
  ['N12 heaviest first goes back to games lacking a row',
   '  return [...pairs].sort((a, b) => b.weight - a.weight);',
   '  return [...pairs].sort((a, b) => b.games.length - a.games.length);',
   'the order is the one that put two no-market pairs at the top of the plan'],
  ['N13 heaviest first is lightest first',
   '  return [...pairs].sort((a, b) => b.weight - a.weight);',
   '  return [...pairs].sort((a, b) => a.weight - b.weight);',
   '--max-pairs buys the worst pairs'],
  ['N14 a pair with no weight is accepted by the sort',
   "    if (!p || typeof p.weight !== 'number' || !Number.isFinite(p.weight)) throw new TypeError(",
   '    if (false) throw new TypeError(',
   'sorting NaN reorders a plan without anyone being told'],
  ['N15 the curve totals games lacking a row',
   '  const total = heavy.reduce((n, p) => n + p.weight, 0);',
   '  const total = heavy.reduce((n, p) => n + p.games.length, 0);',
   'the dry run promises games the vendor cannot price'],
  ['N16 the curve reaches games lacking a row',
   '    const games = heavy.slice(0, n).reduce((a, p) => a + p.weight, 0);',
   '    const games = heavy.slice(0, n).reduce((a, p) => a + p.games.length, 0);',
   'the cumulative column disagrees with the total beside it'],
  ['N17 a step the plan length repeats is printed twice',
   '  for (const n of [...new Set([...steps, heavy.length])]) {',
   '  for (const n of [...steps, heavy.length]) {',
   'a five-pair plan prints its five-pair row twice'],
  ['N18 the one-game count looks at rows',
   '  return { total, rows, heaviest: heavy[0] || null, oneGame: heavy.filter(p => p.weight === 1).length };',
   '  return { total, rows, heaviest: heavy[0] || null, oneGame: heavy.filter(p => p.games.length === 1).length };',
   'a 20-row pair that holds one payable game is not called the worst rate on offer'],
  ['N19 the migration swallows every error',
   "    if (/duplicate column name: no_market/i.test(String((e && e.message) || e))) return { added: false };\n    throw e;",
   '    return { added: false };',
   'a 403 or a malformed statement reads as already migrated, and the next read says "no such column"'],
  ['N20 the migration never runs',
   '    await exec(LEDGER_ADD_NO_MARKET);\n    return { added: true };',
   '    return { added: true };',
   'a ledger made before the column keeps its old shape and every write that names it fails'],
  ['N21 the migration adds the column with the wrong type',
   "ADD COLUMN no_market INTEGER';",
   "ADD COLUMN no_market TEXT';",
   'the count is stored as text and every comparison against it is wrong'],
  ['N22 noMarket is no longer a required count',
   '  for (const v of [events, inWindow, priced, wanted, noMarket]) {',
   '  for (const v of [events, inWindow, priced, wanted]) {',
   'a missing count is read as zero and a no-market pair is filed as partial (Rule 99)'],

  ['W1 the ledger read forgets no_market',
   'priced, wanted, no_market\n                       FROM odds_fill_dead_pairs',
   'priced, wanted\n                       FROM odds_fill_dead_pairs',
   'every row reads as unmeasured and no pair is weighed', 'fill'],
  ['W2 the record stops writing no_market',
   '          params_fp, matcher_fp, credits_spent, measured_at, no_market)\n       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
   '          params_fp, matcher_fp, credits_spent, measured_at)\n       VALUES (?,?,?,?,?,?,?,?,?,?,?)',
   'the count is computed and thrown away on the way to the ledger', 'fill'],
  ['W3 the record has fewer placeholders than columns',
   '       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,',
   '       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,',
   'D1 refuses the statement, the warning is a log line, and no pair is ever recorded', 'fill'],
  ['W4 the pair\'s own counter is never incremented',
   '    if (!h2h) { noH2hMarket++; pairNoMarket++; continue; }',
   '    if (!h2h) { noH2hMarket++; continue; }',
   'every pair records a no-market count of 0', 'fill'],
  ['W5 the run\'s total is recorded for a pair',
   '    ? await recordOutcome(p, { events: events.length, inWindow: slate.poolSize, priced: hit, wanted: p.games.length, noMarket: pairNoMarket })',
   '    ? await recordOutcome(p, { events: events.length, inWindow: slate.poolSize, priced: hit, wanted: p.games.length, noMarket: noH2hMarket })',
   'the second pair of a run records the first pair\'s no-market games too', 'fill'],
  ['W6 a pair the vendor returned nothing for records no count',
   'priced: 0, wanted: p.games.length, noMarket: 0 })',
   'priced: 0, wanted: p.games.length })',
   'classifyPair refuses it as unknown and the pair is never recorded as no-events', 'fill'],
  ['W7 the plan is cut by games lacking a row again',
   '  ? heaviestFirst(filtered).slice(0, MAX_PAIRS)',
   '  ? [...filtered].sort((a, b) => b.games.length - a.games.length).slice(0, MAX_PAIRS)',
   'the plan opens with the pairs the ledger knows cannot pay', 'fill'],
  ['W8 the dry run\'s curve is not the weighed one',
   '  const yc = yieldCurve(filtered, PER_CALL_COST);',
   '  const yc = yieldCurve(filtered.map(p => ({ ...p, weight: p.games.length })), PER_CALL_COST);',
   'the dry run promises games the vendor cannot price', 'fill'],
  ['W9 the migration is not run',
   'await migrateLedger((sql) => d1(sql, [], { write: true }));\n',
   '',
   'on the real table the ledger read fails with "no such column" and the run dies before it spends or plans', 'fill'],
  ['W10 the table is created without the column',
   '     no_market INTEGER,\n     PRIMARY KEY (sport, date))',
   '     PRIMARY KEY (sport, date))',
   'a fresh database has no column and every write that names it fails', 'fill'],

  ['S1 matched forgets the elimination stage',
   '      const matched = stage1 + stage2;',
   '      const matched = stage1;',
   '2026-09-03 cfb derives 2 no-market games, not 3, and the pair is filed as partial', 'seed'],
  ['S2 the per-pair counts are no longer held to the run\'s total',
   '  if (sum !== +total[1]) return { ok: false, why:',
   '  if (false) return { ok: false, why:',
   'a log whose numbers do not add up is written into the ledger', 'seed'],
  ['S3 a priceless matched event no longer refuses the log',
   '  if (+unpriced[1] !== 0) return { ok: false, why:',
   '  if (false) return { ok: false, why:',
   'matched minus priced is counted as no-market for a game that had an h2h market and no price', 'seed'],
  ['S4 a log with no counters is trusted',
   '  if (!unpriced || !total) return { ok: false, why:',
   '  if (false) return { ok: false, why:',
   'a log from before the counters existed is derived from with nothing to check it against', 'seed'],
  ['S5 the update no longer requires the column to be unmeasured',
   'AND wanted = ? AND no_market IS NULL\',',
   "AND wanted = ?',",
   'a count already recorded is overwritten by an older log\'s derivation', 'seed'],
  ['S6 the update stops naming the events count',
   "WHERE sport = ? AND date = ? AND events = ? AND in_window = ? AND priced = ? AND wanted = ? AND no_market IS NULL',",
   "WHERE sport = ? AND date = ? AND in_window = ? AND priced = ? AND wanted = ? AND no_market IS NULL',",
   'the statement no longer pins the row to the run that measured it (and its placeholders no longer match its parameters)', 'seed'],
  ['S7 the INSERT path stops writing no_market',
   '            params_fp, matcher_fp, credits_spent, measured_at, no_market)\n         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
   '            params_fp, matcher_fp, credits_spent, measured_at)\n         VALUES (?,?,?,?,?,?,?,?,?,?,?)',
   'INSERT OR REPLACE replaces the whole row, so a re-run sets every backfilled count back to NULL', 'seed'],
  ['S8 a different recorded count is called already done',
   "  return v === derived ? 'already' : 'conflict';",
   "  return 'already';",
   'two runs that disagree about a pair are reported as consistent', 'seed'],
  ['S9 rows with no ledger row no longer fail the verdict',
   "  if (c.updated + c.already < total) return 'partial';",
   "  if (false) return 'partial';",
   'a ledger missing rows vetoes fewer purchases than it should and reads as complete', 'seed'],
  ['S10 the printed count is ignored in favour of the derived one',
   '      const noMarket = explicit ? +m[9] : (derived >= 0 ? derived : null);',
   '      const noMarket = (derived >= 0 ? derived : null);',
   'a log that states its count is second-guessed by arithmetic that is only sound when nothing else is unpriced', 'seed'],
];

let caught = 0;
for (const [name, anchor, repl, why, target = 'lib'] of MUTATIONS) {
  const orig = originals[target];
  const hits = orig.split(anchor).length - 1;
  if (hits !== 1) { console.log(`FAIL       ${name}\n            anchor matched ${hits} times in the ${target} source, expected 1 — NOTHING MUTATED.`); continue; }
  const mutated = orig.replace(anchor, repl);
  if (mutated === orig) { console.log(`FAIL       ${name}\n            file unchanged — NOTHING MUTATED.`); continue; }
  const path = place(mutated, 'm', target);
  if (readFileSync(path, 'utf8') === orig) { console.log(`FAIL       ${name}\n            the written copy is identical — NOTHING MUTATED.`); continue; }
  const red = !runTarget(target, path);
  console.log(`${red ? 'CAUGHT    ' : 'NOT CAUGHT'} ${name}\n            (${why})`);
  if (red) caught++;
}

console.log(`\n${caught} of ${MUTATIONS.length} mutations caught.`);
console.log('COVERAGE: the lib (classifyPair, stillDead, excludeDead, pairKey, heaviestFirst, yieldCurve, migrateLedger),');
console.log('ten lines of the fill script pinned as text, and the seed script\'s self-test. It does NOT run the fill script or');
console.log('touch D1: the migration, the reads and writes and the vendor call are proved by a dispatched run.');
process.exit(caught === MUTATIONS.length ? 0 : 1);
