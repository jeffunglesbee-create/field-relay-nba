// Seed the dead-pair ledger from the one fill that has already run.
//
// The 2026-09-19 fill bought ten pairs for 200 credits and four of them
// returned nothing usable. Its log records every outcome; nothing else does.
// Without this, the ledger starts empty and those four sort straight back to
// the top of the next plan.
//
// WHAT THIS DELIBERATELY DOES NOT CLAIM
//
// A ledger row is only true of the code that measured it, and the matcher
// fingerprint of that run is not recoverable. This clone is SHALLOW (87
// commits, grafted), so `git log -- src/odds-name-match.js` shows the file as
// created on 2026-09-20 by an automated commit — a graft artifact, not a
// history. There is no way from here to establish whether the matcher changed
// between that fill and now.
//
// So every seeded row carries `matcher_fp: seeded-from-log-20260919`, a value
// that can never equal a real hash. The consequence is exact and intended:
//
//   - a `no-events` row (a fact about the VENDOR's data) excludes immediately,
//     because it does not depend on our code at all;
//   - a `none-in-window`, `pool-exhausted` or `priced-zero` row does NOT
//     exclude. It is recorded as history and re-measured.
//
// None of the 2026-09-19 four is `no-events`, so THIS SEED SAVES NO CREDITS
// TODAY. Claiming otherwise would be asserting the matcher is unchanged, which
// is the untested premise this whole file exists to avoid. What it buys is
// that the first APPLY run after it writes real fingerprints, and from then on
// the exclusion is sound.
//
// THE SECOND JOB (2026-12-03, docs/CC-CMD-2026-12-03-fill-rebuys-pairs-that-cannot-pay.md)
//
// `--no-market` fills the ledger's `no_market` column from fill logs: for each pair, the
// games that were MATCHED to an event carrying no h2h market in any bookmaker. That count
// is what stops a bought pair from being bought again for games that cannot pay, and it is
// a fact about the vendor's data, so unlike the class it survives a matcher change. It does
// NOT touch a row's class or fingerprints, and it only updates a row whose measured numbers
// equal the log's (events, in_window, priced, wanted), so a pair that was bought again since
// cannot be overwritten with an older run's count.
//
// WHERE THE COUNT COMES FROM. A log line from 2026-12-03 on prints it (`, N no h2h`). The
// older lines do not, so it is derived as matched - priced, where matched is `by name + by
// elimination`. That is only the no-market count if nothing else left a matched game
// unpriced, so each log is held to its own balance first: `events matched but unpriced`
// must read 0 and the per-pair counts must sum to the run's `matched but no h2h market`
// line. A log that does not balance is refused, whole, and nothing is written from it.
import { readFileSync } from 'node:fs';
import { classifyPair, migrateLedger } from './lib/dead-pairs.cjs';

const LOG = process.argv.find(a => a.startsWith('--log='))?.split('=')[1]
  || 'outbox/targeted-odds-fill-20260919T032609Z.log';
// --log takes one path, or with --no-market a comma-separated list of them.
const LOGS = LOG.split(',').map(x => x.trim()).filter(Boolean);
const APPLY = process.argv.includes('--apply');
const NO_MARKET_MODE = process.argv.includes('--no-market');
const RELAY = process.env.RELAY_BASE || 'https://field-relay-nba.jeffunglesbee.workers.dev';
const GATE = process.env.RELAY_SHARED_SECRET;
const SEED_FP = 'seeded-from-log-20260919';
const REQUEST_SHAPE = 'us|h2h,totals|12';

// Three shapes of the same line, all parsed:
//   2026-09-19 on:   `  2026-08-22 nfl   272 event(s), 0 in window -> 0 by name + 0 by elimination, 0/10 priced`
//   2026-09-23 on:   `... by elimination (0 refused: ...; kickoff judged on 37 of 37 pairs), 32/40 priced -> partial`
//   2026-12-03 on:   `... , 32/40 priced, 5 no h2h -> partial`
// The class and the no-h2h count are optional because older logs do not carry them. A parser that
// returned [] on the first change of format would read as "no dead pairs", which is why the
// self-test below pins all three against committed logs.
const LINE = /^\s{2}(\d{4}-\d{2}-\d{2})\s+(\S.*?)\s{2,}(\d+)\s+event\(s\),\s+(\d+)\s+in window\s+->\s+(\d+) by name \+ (\d+) by elimination.*?,\s+(\d+)\/(\d+)\s+priced(?:,\s+(\d+)\s+no h2h)?(?:\s+->\s+[\w-]+)?\s*$/;
// `  2026-05-01 nfl: vendor returned 0 events (billed 20)`
const EMPTY = /^\s{2}(\d{4}-\d{2}-\d{2})\s+(\S.*?):\s+vendor returned 0 events/;

export function parseLog(text) {
  const rows = [];
  for (const raw of String(text).split('\n')) {
    let m = LINE.exec(raw);
    if (m) {
      const stage1 = +m[5], stage2 = +m[6], priced = +m[7];
      const matched = stage1 + stage2;
      // Printed from 2026-12-03; before that, matched minus priced (see the header for when that is sound).
      const explicit = m[9] !== undefined;
      const derived = matched - priced;
      const noMarket = explicit ? +m[9] : (derived >= 0 ? derived : null);
      const o = { events: +m[3], inWindow: +m[4], priced, wanted: +m[8], noMarket };
      rows.push({ date: m[1], sport: m[2].trim().toLowerCase(), ...o, matched, noMarketSource: explicit ? 'printed' : 'derived',
                  backfillable: true, klass: classifyPair(o) });
      continue;
    }
    m = EMPTY.exec(raw);
    if (m) {
      // The log does not say how many games were wanted, so this row can classify and cannot be matched to a ledger row.
      const o = { events: 0, inWindow: 0, priced: 0, wanted: 1, noMarket: 0 };
      rows.push({ date: m[1], sport: m[2].trim().toLowerCase(), ...o, matched: 0, noMarketSource: 'none', backfillable: false, klass: 'no-events' });
    }
  }
  return rows;
}

/**
 * Is matched-minus-priced the no-market count for THIS log? Only if the run's own counters
 * say so. Both must read, and both must agree:
 *   `events matched but unpriced : 0`   nothing else left a matched game unpriced
 *   `matched but no h2h market   : N`   and the per-pair counts sum to N
 * Anything else (a counter missing, a priceless event, a sum that is off) means the per-pair
 * numbers are not the no-market counts, and writing them would put a guess in a fact's column.
 */
export function noMarketBalance(text, rows) {
  const unpriced = /events matched but unpriced\s*:\s*(\d+)/.exec(String(text));
  const total = /matched but no h2h market\s*:\s*(\d+)/.exec(String(text));
  if (!unpriced || !total) return { ok: false, why: 'the log does not print both balance counters (events matched but unpriced; matched but no h2h market)' };
  if (+unpriced[1] !== 0) return { ok: false, why: `${unpriced[1]} matched event(s) were priceless, so matched minus priced is not the no-market count` };
  const mine = rows.filter(r => r.backfillable);
  if (mine.some(r => r.noMarket === null)) return { ok: false, why: 'a pair priced more games than it matched, so its count cannot be derived' };
  const sum = mine.reduce((n, r) => n + r.noMarket, 0);
  if (sum !== +total[1]) return { ok: false, why: `the per-pair counts sum to ${sum} but the run counted ${total[1]}` };
  return { ok: true, total: sum };
}

// THE WRITE, AND THE READ THAT DECIDES IT. The update names every number the log measured, so it
// can only land on the row that run produced, and only while the column is still unmeasured.
export const noMarketProbe = (r) => ({
  sql: 'SELECT no_market FROM odds_fill_dead_pairs WHERE sport = ? AND date = ? AND events = ? AND in_window = ? AND priced = ? AND wanted = ?',
  params: [r.sport, r.date, r.events, r.inWindow, r.priced, r.wanted],
});
export const noMarketUpdate = (r) => ({
  sql: 'UPDATE odds_fill_dead_pairs SET no_market = ? WHERE sport = ? AND date = ? AND events = ? AND in_window = ? AND priced = ? AND wanted = ? AND no_market IS NULL',
  params: [r.noMarket, r.sport, r.date, r.events, r.inWindow, r.priced, r.wanted],
});

/** What the ledger holds for one log row: no-row (bought again since, or never recorded),
 *  needs-update, already (equal), or conflict (a different count is recorded). */
export function backfillState(found, derived) {
  if (!Array.isArray(found) || found.length === 0) return 'no-row';
  if (found.length > 1) return 'conflict';
  const v = found[0] ? found[0].no_market : undefined;
  if (v === null || v === undefined) return 'needs-update';
  return v === derived ? 'already' : 'conflict';
}

/** Did the backfill do its job? Same lesson as seedVerdict: writing nothing is not success, and
 *  a partial write reads as a complete one. `conflict` fails whatever else happened. */
export function backfillVerdict(c, total) {
  const vals = [c && c.updated, c && c.already, c && c.noRow, c && c.conflict, total];
  if (vals.some(v => typeof v !== 'number' || !Number.isFinite(v) || v < 0)) return 'unreadable';
  if (total === 0) return 'nothing-to-backfill';
  if (c.conflict > 0) return 'conflict';
  if (c.noRow === total) return 'no-rows-matched';
  if (c.updated + c.already < total) return 'partial';
  return 'ok';
}

/** The row the INSERT path writes. It carries no_market: `INSERT OR REPLACE` replaces the whole
 *  row, so leaving the column out would set it back to NULL on every re-run and undo the backfill. */
export const seedInsert = (r, fp, measuredAt) => ({
  sql: `INSERT OR REPLACE INTO odds_fill_dead_pairs
           (sport, date, klass, events, in_window, priced, wanted,
            params_fp, matcher_fp, credits_spent, measured_at, no_market)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
  params: [r.sport, r.date, r.klass, r.events, r.inWindow, r.priced, r.wanted, REQUEST_SHAPE, fp, 20, measuredAt, r.noMarket],
});

/**
 * Did the seed do its job? Extracted so it is testable, because the first
 * apply-mode run wrote ZERO of ten rows against a 401 and still exited 0 — the
 * workflow went green over a seed that seeded nothing. A partial write is a
 * failure too: a ledger missing rows vetoes fewer purchases than it should and
 * looks identical to one that is complete.
 */
export function seedVerdict(wrote, total) {
  if (typeof wrote !== 'number' || typeof total !== 'number' || total < 0 || wrote < 0) return 'unreadable';
  if (total === 0) return 'nothing-to-seed';
  if (wrote === 0) return 'wrote-nothing';
  if (wrote < total) return 'partial';
  return 'ok';
}

// THE REGEX IS THE RISKY PART. It returns [] on any format drift, and [] reads
// as "no dead pairs" — the absence collapse, in the one place where it would
// silently restore the 20-credits-forever behaviour this ledger exists to end.
// The refusal below catches a total failure; this self-test catches a PARTIAL
// one, where some lines still parse and the census quietly changes.
// ONE CALL TO THE RELAY'S /d1/execute. The route's success shape is FLAT: `{ success: true, results: [rows], meta }`.
// Anything else throws with the HTTP status, a body that is not JSON included: accepting two shapes would be a fallback,
// and swallowing the parse failure with a catch that returns null would read an HTML error page as "no rows".
async function d1Raw(sql, params = []) {
  const res = await fetch(`${RELAY}/d1/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-FIELD-Relay': GATE },
    body: JSON.stringify({ sql, params }),
  });
  const text = await res.text();
  let body;
  try { body = JSON.parse(text); }
  catch (e) { throw new Error(`d1 HTTP ${res.status}: the answer is not JSON (${text.slice(0, 120)})`); }
  if (!res.ok || !body || body.success !== true || !Array.isArray(body.results)) {
    throw new Error(`d1 HTTP ${res.status}: ${JSON.stringify(body).slice(0, 240)}`);
  }
  return body.results;
}

if (process.argv.includes('--self-test')) {
  const L0919 = 'outbox/targeted-odds-fill-20260919T032609Z.log';
  const LCFB = 'outbox/targeted-odds-fill-20261203T204853Z.log';
  const LNFL = 'outbox/targeted-odds-fill-20261203T204943Z.log';
  const t0919 = readFileSync(L0919, 'utf8'), tCfb = readFileSync(LCFB, 'utf8'), tNfl = readFileSync(LNFL, 'utf8');
  const rows = parseLog(t0919);
  const census = (rs) => { const c = {}; for (const r of rs) c[r.klass] = (c[r.klass] || 0) + 1; return c; };
  // 2026-12-03: 2026-09-03 cfb is no-market, not partial. Its 3 unpriced games were all matched and none
  // had an h2h market (that run's own counter: 15 = 12 + 3), so no reading of ours is left to improve.
  const want = { partial: 1, complete: 4, 'priced-zero': 1, 'no-market': 1, 'vendor-exhausted': 1, 'none-in-window': 2 };
  let bad = 0;
  const eq = (l, g, w) => {
    if (JSON.stringify(g) === JSON.stringify(w)) console.log(`ok    ${l}`);
    else { bad++; console.log(`FAIL  ${l}\n        got  ${JSON.stringify(g)}\n        want ${JSON.stringify(w)}`); }
  };
  eq('the committed fill log parses to all ten pairs', rows.length, 10);
  eq('and to the class census the log itself shows',
    Object.fromEntries(Object.keys(want).map(k => [k, census(rows)[k] || 0])), want);
  eq('the two NFL pairs that returned 272 events and nothing in window',
    rows.filter(r => r.klass === 'none-in-window').map(r => `${r.date} ${r.sport}`),
    ['2026-08-22 nfl', '2026-08-28 nfl']);
  eq('the CFB pair whose 80 in-window events priced nothing is NOT filed with them',
    rows.find(r => r.date === '2026-09-12').klass, 'priced-zero');
  eq('a log with no outcome lines parses to nothing, never to a silent success',
    parseLog('=== header ===\nmode: DRY RUN\n').length, 0);

  // ── THE NO-MARKET COUNT, from all three shapes of the line ───────────────
  eq('2026-09-19 log, derived: matched minus priced, pair by pair, in log order',
    rows.map(r => r.noMarket), [0, 0, 0, 12, 0, 3, 0, 0, 0, 0]);
  eq('...and matched counts BOTH stages (2026-09-03 cfb matched 10 by name + 1 by elimination)',
    rows.find(r => r.date === '2026-09-03').matched, 11);
  eq('...from a log whose own counters balance: 15 no-market games, none of them priceless',
    noMarketBalance(t0919, rows), { ok: true, total: 15 });
  const cfb = parseLog(tCfb), nfl = parseLog(tNfl);
  eq('2026-12-03 CFB log parses to six pairs', cfb.length, 6);
  eq('...with the class census the ledger rows carry', census(cfb), { partial: 2, 'no-market': 3, complete: 1 });
  eq('...and a count per pair that sums to the 23 that run printed', [cfb.map(r => r.noMarket), noMarketBalance(tCfb, cfb)], [[5, 13, 2, 1, 2, 0], { ok: true, total: 23 }]);
  eq('2026-12-03 NFL log: three complete pairs, no no-market game', [census(nfl), noMarketBalance(tNfl, nfl)], [{ complete: 3 }, { ok: true, total: 0 }]);
  // A line printed after this change carries the count itself, and the printed count wins over the derived one.
  const NEW = '  2026-09-26 cfb                    79 event(s), 65 in window -> 33 by name + 4 by elimination (0 refused: x; kickoff judged on 37 of 37 pairs), 32/40 priced, 4 no h2h -> partial';
  eq('a line with `, N no h2h` uses it (and says so), not matched minus priced',
    ((r) => [r.noMarket, r.noMarketSource, r.klass])(parseLog(NEW)[0]), [4, 'printed', 'partial']);
  eq('...a line without it derives it (and says so)',
    ((r) => [r.noMarket, r.noMarketSource])(cfb[0]), [5, 'derived']);
  eq('a vendor-empty line classifies and cannot be matched to a ledger row (the log never says how many games were wanted)',
    ((r) => [r.klass, r.backfillable])(parseLog('  2026-05-01 nfl: vendor returned 0 events (billed 20) -> no-events')[0]), ['no-events', false]);

  // A LOG THAT DOES NOT BALANCE IS REFUSED WHOLE. Matched minus priced is only the no-market count if nothing
  // else left a matched game unpriced, and the run says whether that is so.
  const BAL = (unp, nm) => `  events matched but unpriced      : ${unp} (no row written)\n  matched but no h2h market        : ${nm} (no row written)\n`;
  const ONE = parseLog('  2026-09-12 cfb                    95 event(s), 80 in window -> 12 by name + 0 by elimination, 0/13 priced');
  eq('a priceless matched event breaks the derivation', noMarketBalance(BAL(2, 12), ONE).ok, false);
  eq('...a sum that is off breaks it', noMarketBalance(BAL(0, 11), ONE).ok, false);
  eq('...a missing counter breaks it', noMarketBalance('no counters here', ONE).ok, false);
  eq('...a pair that priced more than it matched cannot be derived',
    noMarketBalance(BAL(0, 0), parseLog('  2026-09-12 cfb                    95 event(s), 80 in window -> 3 by name + 0 by elimination, 5/13 priced')).ok, false);
  eq('...and the balanced case is the only one that passes', noMarketBalance(BAL(0, 12), ONE), { ok: true, total: 12 });

  // THE STATEMENTS. The update can only land on the row this log produced, and only while the column is unmeasured.
  const R = rows.find(r => r.date === '2026-09-12');
  const U = noMarketUpdate(R), Q = noMarketProbe(R);
  eq('the update names every number the log measured and only touches an unmeasured column',
    ['sport = ?', 'date = ?', 'events = ?', 'in_window = ?', 'priced = ?', 'wanted = ?', 'no_market IS NULL'].every(c => U.sql.includes(c)), true);
  eq('...with one placeholder per parameter, in the order the SQL reads them',
    [(U.sql.match(/\?/g) || []).length, U.params], [7, [12, 'cfb', '2026-09-12', 95, 80, 0, 13]]);
  eq('the probe asks for the same row and nothing else',
    [(Q.sql.match(/\?/g) || []).length, Q.params, /^SELECT no_market FROM odds_fill_dead_pairs WHERE/.test(Q.sql)], [6, ['cfb', '2026-09-12', 95, 80, 0, 13], true]);
  const I = seedInsert(R, SEED_FP, '2026-09-19T03:26:09Z');
  eq('THE INSERT PATH WRITES no_market TOO: INSERT OR REPLACE replaces the whole row, so leaving it out would reset the backfill to NULL',
    [/\bno_market\b/.test(I.sql), (I.sql.match(/\?/g) || []).length, I.params.length, I.params[I.params.length - 1]], [true, 12, 12, 12]);

  // WHAT THE LEDGER ALREADY HOLDS, AND WHETHER THE RUN DID ITS JOB.
  eq('no row for these numbers: bought again since, or never recorded', backfillState([], 12), 'no-row');
  eq('a row whose column is null needs the update', backfillState([{ no_market: null }], 12), 'needs-update');
  eq('...an equal value is already done', backfillState([{ no_market: 12 }], 12), 'already');
  eq('...a different value is a CONFLICT, never overwritten', backfillState([{ no_market: 11 }], 12), 'conflict');
  eq('...two rows for one pair cannot be (the key is sport and date) and is refused', backfillState([{ no_market: null }, { no_market: null }], 12), 'conflict');
  eq('a backfill that updated everything is ok', backfillVerdict({ updated: 10, already: 0, noRow: 0, conflict: 0 }, 10), 'ok');
  eq('...and so is one that found it already done', backfillVerdict({ updated: 0, already: 10, noRow: 0, conflict: 0 }, 10), 'ok');
  eq('...a conflict fails whatever else happened', backfillVerdict({ updated: 9, already: 0, noRow: 0, conflict: 1 }, 10), 'conflict');
  eq('...no row matched anywhere is a wrong log, not a success', backfillVerdict({ updated: 0, already: 0, noRow: 10, conflict: 0 }, 10), 'no-rows-matched');
  eq('...some rows missing is partial: a ledger missing rows vetoes fewer purchases and reads as complete', backfillVerdict({ updated: 7, already: 0, noRow: 3, conflict: 0 }, 10), 'partial');
  eq('...an empty log is neither', backfillVerdict({ updated: 0, already: 0, noRow: 0, conflict: 0 }, 0), 'nothing-to-backfill');
  eq('...a non-numeric count is unreadable, not a pass', backfillVerdict({ updated: null, already: 0, noRow: 0, conflict: 0 }, 10), 'unreadable');

  // WRITING NOTHING IS NOT SUCCESS. The first apply-mode run 401'd all ten rows
  // and exited 0; the workflow went green over a seed that seeded nothing.
  eq('writing none of ten is a failure', seedVerdict(0, 10), 'wrote-nothing');
  eq('writing some of ten is also a failure — a partial ledger reads as complete',
    seedVerdict(7, 10), 'partial');
  eq('writing all ten is the only success', seedVerdict(10, 10), 'ok');
  eq('an empty log is neither success nor failure', seedVerdict(0, 0), 'nothing-to-seed');
  eq('a non-numeric count is unreadable, not a pass', seedVerdict(null, 10), 'unreadable');
  console.log(`\nCOVERAGE: parseLog against THREE committed fill logs (10 + 6 + 3 pair lines), the statements as built, and`);
  console.log('the state and verdict tables. It does NOT cover the D1 reads and writes, which need the relay secret and run in CI.');
  process.exit(bad ? 1 : 0);
}

// ── --no-market: fill the column from fill logs ───────────────────────────────
if (process.argv[1] && process.argv[1].endsWith('seed-dead-pairs.mjs') && NO_MARKET_MODE) {
  console.log(`=== backfill odds_fill_dead_pairs.no_market from ${LOGS.length} log(s) ===`);
  console.log(`mode: ${APPLY ? '*** APPLY — writes to D1 ***' : 'DRY RUN (checks each log against its own counters, reads the ledger when a secret is set, writes nothing)'}\n`);
  const work = [];
  let refused = 0;
  for (const path of LOGS) {
    const text = readFileSync(path, 'utf8');
    const parsed = parseLog(text);
    const mine = parsed.filter(r => r.backfillable);
    const bal = noMarketBalance(text, parsed);
    console.log(`  ${path}: ${mine.length} pair line(s); ${bal.ok ? `balances (${bal.total} no-market game(s))` : `REFUSED — ${bal.why}`}`);
    if (!mine.length || !bal.ok) { refused++; continue; }
    for (const r of mine) work.push({ ...r, log: path });
  }
  if (refused) {
    console.log(`\nFAIL — ${refused} log(s) refused. Nothing is written from a log that does not balance: its per-pair numbers`);
    console.log(`are not the no-market counts, and a guess in this column ranks pairs as if it were a measurement.`);
    process.exit(1);
  }

  if (!GATE) {
    if (APPLY) { console.log('\nREFUSING: RELAY_SHARED_SECRET is unset. An unset secret must 401, not look set.'); process.exit(1); }
    console.log('\n  (no RELAY_SHARED_SECRET: the ledger is not read, so the states below are derived counts only)');
    for (const r of work) console.log(`  ${r.date}  ${String(r.sport).padEnd(10)} no_market ${String(r.noMarket).padStart(3)}  (${r.noMarketSource})  ${r.klass}`);
    console.log('\nDRY RUN — nothing written. Re-run with --apply.');
    process.exit(0);
  }

  if (APPLY) {
    const m = await migrateLedger((sql) => d1Raw(sql));
    console.log(`\n  ledger column no_market: ${m.added ? 'ADDED now' : 'already present'}`);
  }
  const counts = { updated: 0, already: 0, noRow: 0, conflict: 0 };
  console.log('');
  for (const r of work) {
    const probe = noMarketProbe(r);
    let state;
    try {
      state = backfillState(await d1Raw(probe.sql, probe.params), r.noMarket);
    } catch (e) {
      // A dry run runs before the column exists. That is a state to report, not an error to swallow: any OTHER failure stops the run.
      if (!APPLY && /no such column: no_market/i.test(String(e.message))) state = 'column-missing';
      else throw e;
    }
    let shown = state;
    if (state === 'needs-update' && APPLY) {
      const up = noMarketUpdate(r);
      await d1Raw(up.sql, up.params);
      // THE WRITE IS NOT TRUSTED UNTIL IT IS READ BACK.
      const again = backfillState(await d1Raw(probe.sql, probe.params), r.noMarket);
      shown = again === 'already' ? 'updated' : `NOT READ BACK (${again})`;
      if (again === 'already') counts.updated++; else counts.conflict++;
    } else if (state === 'already') counts.already++;
    else if (state === 'no-row') counts.noRow++;
    else if (state === 'conflict') counts.conflict++;
    console.log(`  ${r.date}  ${String(r.sport).padEnd(10)} no_market ${String(r.noMarket).padStart(3)}  (${r.noMarketSource})  ${shown}`);
  }
  console.log(`\n  ${work.length} row(s): ${counts.updated} updated, ${counts.already} already set, ${counts.noRow} with no matching ledger row, ${counts.conflict} in conflict`);
  if (!APPLY) { console.log('\nDRY RUN — nothing written. Re-run with --apply.'); process.exit(0); }
  const v = backfillVerdict(counts, work.length);
  console.log(`\n  verdict: ${v}`);
  if (v !== 'ok') {
    console.error(`FAIL — the backfill did not leave every row set (${v}). A pair whose count is missing is ranked as if every game could pay.`);
    process.exit(1);
  }
  process.exit(0);
}

if (process.argv[1] && process.argv[1].endsWith('seed-dead-pairs.mjs')) {
  const rows = parseLog(readFileSync(LOG, 'utf8'));
  console.log(`=== seed dead-pair ledger from ${LOG} ===`);
  console.log(`mode: ${APPLY ? '*** APPLY — writes to D1 ***' : 'DRY RUN (parses and classifies, writes nothing)'}\n`);
  if (!rows.length) {
    console.log('REFUSING: the log parsed to zero rows. Either the format changed or the');
    console.log('wrong file was given; writing nothing is the only safe reading of that.');
    process.exit(1);
  }
  const byClass = {};
  for (const r of rows) {
    byClass[r.klass] = (byClass[r.klass] || 0) + 1;
    console.log(`  ${r.date}  ${String(r.sport).padEnd(22)} `
      + `${String(r.events).padStart(3)} ev, ${String(r.inWindow).padStart(3)} in window, `
      + `${r.priced}/${r.wanted} priced  ->  ${r.klass}`);
  }
  console.log(`\n  ${rows.length} pair(s): ${Object.entries(byClass).map(([k, v]) => `${k} ${v}`).join(' · ')}`);

  // COVERAGE IN THE OUTPUT (Rule 91). The count that matters is not how many
  // rows were written but how many of them will actually stop a purchase.
  // VENDOR CLASSES ONLY. A matcher-class row seeded from this log carries a
  // sentinel fingerprint and cannot exclude; a vendor-class one does not depend
  // on our code at all, so it excludes immediately and correctly.
  const excluding = rows.filter(r => ['no-events', 'vendor-exhausted'].includes(r.klass)).length;
  console.log(`  rows that will exclude a purchase today       : ${excluding}`);
  console.log(`  rows recorded but NOT excluding (matcher fp unknown): `
    + rows.filter(r => ['none-in-window', 'pool-exhausted', 'priced-zero', 'partial'].includes(r.klass)).length);
  console.log(`  rows whose remaining games are all no-market (excluded by weight from the recorded count): `
    + rows.filter(r => r.klass === 'no-market').length);
  console.log(`  credits this seed saves today                 : ${excluding * 20}`);

  if (!APPLY) { console.log('\nDRY RUN — nothing written. Re-run with --apply.'); process.exit(0); }
  if (!GATE) { console.log('\nREFUSING: RELAY_SHARED_SECRET is unset. An unset secret must 401, not look set.'); process.exit(1); }

  // The INSERT below names no_market, so a ledger made before the column needs it first.
  const mig = await migrateLedger((sql) => d1Raw(sql));
  console.log(`  ledger column no_market: ${mig.added ? 'ADDED now' : 'already present'}`);
  let wrote = 0;
  for (const r of rows) {
    const q = seedInsert(r, SEED_FP, '2026-09-19T03:26:09Z');
    const res = await fetch(`${RELAY}/d1/execute`, {
      method: 'POST',
      // X-FIELD-Relay, copied from the d1() helper in targeted-odds-fill.mjs
      // rather than remembered. The first version sent 'x-field-gate' and the
      // route 401'd all ten rows — the convention was three lines from code
      // being edited in the same session (Rule 62).
      headers: { 'Content-Type': 'application/json', 'X-FIELD-Relay': GATE },
      body: JSON.stringify({ sql: q.sql, params: q.params }),
    });
    if (!res.ok) { console.log(`  ! ${r.date} ${r.sport}: HTTP ${res.status}`); continue; }
    wrote++;
  }
  console.log(`\n  ${wrote} of ${rows.length} row(s) written with matcher_fp=${SEED_FP}.`);
  console.log(`  That fingerprint can never equal a real hash, so every matcher-class row`);
  console.log(`  above is history rather than a veto, exactly as intended.`);

  const v = seedVerdict(wrote, rows.length);
  console.log(`\n  verdict: ${v}`);
  if (v !== 'ok') {
    console.error(`FAIL — the seed wrote ${wrote} of ${rows.length}. A ledger missing rows`);
    console.error(`vetoes fewer purchases than it should and is indistinguishable from a`);
    console.error(`complete one. Nothing downstream can tell.`);
    process.exit(1);
  }
}
