// WHICH SPORT-DATE PAIRS ARE KNOWN TO BUY NOTHING, AND UNDER WHAT CODE.
//
// WHY THIS EXISTS
//
// The 2026-09-19 fill spent 200 credits on ten pairs. Six priced 99-100%.
// Four did not, and the reasons were NOT the same (from the run's own log,
// outbox/targeted-odds-fill-20260919T032609Z.log):
//
//   2026-08-22 nfl      272 event(s),  0 in window ->  0/10 priced
//   2026-08-28 nfl      272 event(s),  0 in window ->  0/10 priced
//   2026-05-24 la liga    1 event(s),  1 in window ->  1/10 priced
//   2026-09-12 cfb       95 event(s), 80 in window ->  0/13 priced
//
// Nothing records any of that. The plan is rebuilt from games with no
// odds_history row and sorted by game count, so all four sort straight back to
// the top and the next fill re-buys them at 20 credits each.
//
// THE PART THAT MAKES THIS DANGEROUS TO BUILD CARELESSLY. Those four are dead
// for three different reasons, and only one of them is a property of the
// vendor's data:
//
//   no-events        the vendor has nothing for that sport-date at all.
//                    A function of the REQUEST (regions, markets, hour).
//   none-in-window   events came back, none inside the date window.
//                    A function of the window rule: `slateWindow` and the helper
//                    it calls, `nextDay`. NOT of the rest of the matcher (below).
//   pool-exhausted   every in-window event was already used; the games still
//                    wanted have no event left to match.
//   priced-zero      events in window, names matched, nothing priced.
//                    A function of the matcher and the price reader.
//
// A ledger that excluded all four permanently would make `priced-zero` pairs
// unreachable forever, so the matcher classes expire when the matcher changes.
//
// CORRECTED 2026-12-03, because this file used to say of the 2026-09-12 cfb pair
// (12 events matched by name, none priced) that "that is a bug in our reading, not
// an absence in their data". It was the other way round. The run that bought it
// had already read EVERY bookmaker for an h2h market (6249bf9a, 2026-09-19T02:41Z,
// is an ancestor of that run's head 634ff045), and its balance line read
// `events matched but unpriced : 0`, so the 12 had no h2h market anywhere: a fact
// about the vendor's data and the request's markets. Two fetches of that pair a
// day apart returned the same 95 events, 80 in window.
//
// THREE MORE FACTS FOLLOW FROM THAT, AND THEY ARE WHAT THIS FILE NOW HOLDS:
//
//   no-market        every game still wanted was MATCHED to an event that carries no
//                    h2h market in any bookmaker. A label only: what it excludes is
//                    worked out from the recorded count (`no_market`) and the games
//                    lacking a row NOW, so a game added to the date afterwards is
//                    never covered by a measurement that did not include it.
//   partial          some priced, some not. A MATCHER class: the same historical
//                    snapshot, read by the same matcher, returns the same events, so
//                    a re-buy is dead until src/odds-name-match.js or the request
//                    changes. The fingerprints below already say when.
//   the weight       a pair is worth the games that COULD still pay: the games
//                    lacking a row, less the games the vendor is known to have no h2h
//                    market for. Games with no market stay "lacking a row" for ever,
//                    so ranking by rows kept 2026-09-19 cfb (15 lacking, 13 of them
//                    no-market) and 2026-09-12 cfb (13, 12) at the top of every plan.
//
// SO EVERY ROW RECORDS THE CODE IT WAS MEASURED UNDER. A matcher-dependent
// exclusion expires by itself the moment src/odds-name-match.js changes. No
// constant to bump, no human to remember: the ledger says what it was true of,
// and stops applying when that stops being the code.
//
// ADDED 2026-12-04 (docs/CC-CMD-2026-12-03-ledger-fingerprint-covers-more-than-the-measurement-depends-on.md,
// option B, the owner's choice): A ROW EXPIRES WITH THE CODE ITS CLASS DEPENDS ON,
// NOT WITH THE FILE THAT CODE LIVES IN. The matcher fingerprint hashes the whole file,
// and the file changed four times after 2026-09-19 in functions `none-in-window`
// never touches, so the two NFL preseason pairs (0 events in window, ten games each)
// were bought again for edits that could not have changed their result. They are the
// window class now: they carry a fingerprint of the two functions between the payload
// and the count, and a change anywhere else in the file leaves them alone.
//
// THE WINDOW FINGERPRINT REFUSES RATHER THAN GUESSES. The CC-CMD as filed named
// `slateWindow` alone, and reading the function showed a call to `nextDay`: the
// premise "this result depends only on X" was true of the wrong X. So the extraction
// is by name from the source, fails if a function is absent, duplicated or not
// closed, and fails if a function it covers mentions another top-level binding of the
// file that it does not cover. A fingerprint of too little would hide a change; every
// one of those is the way to build it.
'use strict';

const { createHash } = require('node:crypto');

/**
 * ONE MAPPING, NOT TWO SETS. This was a VENDOR_CLASSES set and a
 * MATCHER_CLASSES set, and a class could sit in both — in which case the
 * matcher expiry silently won and the vendor membership did nothing. The
 * mutation harness found it: moving `priced-zero` into the vendor set changed
 * no behaviour at all, because it stayed in the matcher set as well, so the
 * mutation was dead and the property it aimed at was untested.
 *
 * 'vendor'  — a fact about THEIR data. Survives any change to our code.
 * 'matcher' — a fact about OUR reading. Expires when src/odds-name-match.js
 *             changes, which is what makes this ledger safe to write at all.
 * 'window'  — a fact about which events fall on the slate's dates. Expires when
 *             the code that decides that changes (nextDay, slateWindow) and
 *             not before: a rename in the name matcher cannot move it.
 */
const CLASS_KIND = {
  'no-events':        'vendor',
  'vendor-exhausted': 'vendor',
  'none-in-window':   'window',
  'pool-exhausted':   'matcher',
  'priced-zero':      'matcher',
  // The leftovers of a bought pair are what this snapshot, read this way, cannot
  // give. Not in the set: `no-market`, which is a label (see the header).
  'partial':          'matcher',
};

const kindOf = (klass) => CLASS_KIND[klass] || null;
const VENDOR_CLASSES = new Set(Object.keys(CLASS_KIND).filter(k => CLASS_KIND[k] === 'vendor'));
const MATCHER_CLASSES = new Set(Object.keys(CLASS_KIND).filter(k => CLASS_KIND[k] === 'matcher'));
const WINDOW_CLASSES = new Set(Object.keys(CLASS_KIND).filter(k => CLASS_KIND[k] === 'window'));
const DEAD_CLASSES = new Set(Object.keys(CLASS_KIND));

const pairKey = (sport, date) => `${String(date)}\t${String(sport).toLowerCase()}`;

/**
 * THE HOUR EACH SPORT IS ASKED FOR (docs/CC-CMD-2026-12-10-fill-asks-afl-after-its-games-start.md).
 *
 * The vendor's historical endpoint answers with the snapshot at or before the timestamp asked, and the fill asked for noon UTC for every sport. An AFL
 * date's games start between 03:15Z and about 11:30Z, so at noon the list held only the games still running and the next day's: on 2026-05-16 it priced
 * 1 of that day's 3 games, and at 00:00Z the same date listed 3 of 3 with h2h from 2 books (outbox/afl-probe-2026-12-10.json, 20 credits).
 *
 * The hour is part of the request shape, which is the ledger's `params_fp`, so a row measured at noon stops forbidding the moment its sport is asked at
 * another hour, and only that sport's rows are re-opened: this table is the whole of what moves.
 *
 * A TABLE WITH A DEFAULT, NOT A FALLBACK CHAIN: a sport is asked at the hour the table names, else at noon, and nothing else is consulted. The key is the
 * archive's lower-case label and the lookup lower-cases its input, so 'AFL' cannot reach the default by case alone. It reads OWN properties only, so a
 * label that every object has ('constructor') is not an entry.
 */
const QUERY_HOUR = Object.freeze({ afl: '00' });
const DEFAULT_QUERY_HOUR = '12';
function queryHourFor(sport) {
  const key = String(sport == null ? '' : sport).toLowerCase();
  return Object.prototype.hasOwnProperty.call(QUERY_HOUR, key) ? QUERY_HOUR[key] : DEFAULT_QUERY_HOUR;
}
/** regions | markets | query hour: the ledger's params_fp, and the question a call asks. Built FROM the hour so the two cannot be edited apart. */
const requestShapeFor = (sport) => `us|h2h,totals|${queryHourFor(sport)}`;

/**
 * The request shape THIS sport is judged against: its own when the run supplies `params_for` (the fill does), else the run's one `params_fp`. A
 * `params_for` that answers with anything but a non-empty string is a defect and is refused: read as "a different shape", it would make every row a
 * different question and every known-dead pair would be bought again.
 */
function paramsOf(now, sport) {
  if (typeof now.params_for !== 'function') return now.params_fp;
  const shape = now.params_for(sport);
  if (typeof shape !== 'string' || shape === '') {
    throw new TypeError(`params_for(${JSON.stringify(sport)}) returned ${JSON.stringify(shape)}, not a request shape: every row would read as a different question and every dead pair would be bought again`);
  }
  return shape;
}

/**
 * What a completed attempt on one pair means.
 * @param {{events:number, inWindow:number, priced:number, wanted:number, noMarket:number}} o
 *   noMarket: games matched to an event with no h2h market in any bookmaker.
 *   REQUIRED, like the others: a missing count read as 0 would file a pair whose
 *   leftovers are all no-market as `partial`, which is how it was re-bought.
 * @returns {string} one of: complete, partial, priced-zero, pool-exhausted,
 *                   none-in-window, no-market, no-events, vendor-exhausted, unknown
 *
 * ORDER MATTERS and is from narrowest to widest. `complete` first because a
 * pair that got everything is not dead by any of the routes below.
 */
function classifyPair(o) {
  if (!o || typeof o !== 'object') return 'unknown';
  const { events, inWindow, priced, wanted, noMarket } = o;
  for (const v of [events, inWindow, priced, wanted, noMarket]) {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return 'unknown';
  }
  if (wanted === 0) return 'unknown';           // nothing was being asked for
  if (priced >= wanted) return 'complete';
  if (events === 0) return 'no-events';
  // THE VENDOR CANNOT SUPPLY THE REMAINDER, however well we read it. This is a
  // counting fact, not a matching one: 2026-05-24 la liga returned ONE event
  // against ten wanted games, priced that one, and left nine that no matcher
  // can reach because there is nothing to reach. Re-buying returns the same
  // single event, already priced, for another 20 credits.
  //
  // `events` is the WHOLE snapshot the historical endpoint returned, which is
  // wider than our date — 2026-08-22 nfl got 272 events with none in window. So
  // using it as the ceiling is conservative in the safe direction: if even that
  // inflated count cannot cover the remainder, the in-window count certainly
  // cannot. A pair is only called vendor-exhausted when the inequality holds
  // against the generous number.
  if (events < wanted - priced) return 'vendor-exhausted';
  // EVERY GAME STILL WANTED WAS MATCHED, AND THE VENDOR HAS NO H2H MARKET FOR ANY OF
  // THEM. Nothing about our reading is left to improve. It sits after the counting
  // fact above (one event cannot cover three games however it is labelled) and
  // before the matcher classes, which all say "our reading failed".
  if (noMarket >= wanted - priced) return 'no-market';
  if (inWindow === 0) return 'none-in-window';
  if (priced === 0) return 'priced-zero';
  // Some priced, some not. Dead only if the in-window pool is used up: an
  // unused in-window event is a game a better matcher could still reach.
  if (inWindow <= priced) return 'pool-exhausted';
  return 'partial';
}

/** Two fingerprints agree only if both EXIST. An unstamped row (a column added after the
 *  row was written, so null) and a run that has no fingerprint to compare with are not the
 *  same thing as a match, and `undefined === undefined` must never make them one. */
const sameStamp = (a, b) => typeof a === 'string' && a !== '' && a === b;

/**
 * Does this ledger row still forbid spending, given the code running now?
 * @param {{sport?:string, klass:string, params_fp:string, matcher_fp:string, window_fp?:string|null}} row
 * @param {{params_fp:string, params_for?:(sport:string)=>string, matcher_fp:string, window_fp?:string}} now
 */
function stillDead(row, now) {
  if (!row || !now) return false;
  const kind = kindOf(row.klass);
  if (kind === null) return false;
  // The request shape governs every class: a different regions/markets/hour is
  // a different question, and the old answer does not apply to it. Each sport is
  // judged against the shape IT is asked under, so a sport whose hour changed
  // re-opens its own rows and nobody else's.
  if (row.params_fp !== paramsOf(now, row.sport)) return false;
  // Matcher-dependent classes additionally expire when the matcher changes.
  if (kind === 'matcher' && row.matcher_fp !== now.matcher_fp) return false;
  // A window row is dead only against a window fingerprint it was STAMPED with, and
  // only while the window code is the code that was stamped. It does not read
  // matcher_fp at all: that is the point of the class.
  if (kind === 'window' && !sameStamp(row.window_fp, now.window_fp)) return false;
  return true;
}

/** The count of no-market games a ledger row recorded, validated. NULL or absent is
 *  NOT MEASURED, and a measurement that was not taken claims nothing; anything else
 *  that is not a whole number >= 0 is refused, because a count that cannot be read
 *  must not become a number that ranks a pair (Rule 99). */
function recordedNoMarket(row) {
  const v = row ? row.no_market : undefined;
  if (v === null || v === undefined) return null;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 0) {
    throw new TypeError(`ledger row ${row.sport} ${row.date}: no_market is ${JSON.stringify(v)}, not a whole number >= 0`);
  }
  return v;
}

/**
 * What a pair could still pay for: the games lacking a row, less the games the vendor
 * is KNOWN to have no h2h market for. The count is a fact about the vendor's data under
 * the request that measured it, so it applies only while the request shape is the same
 * and never expires with the matcher. It cannot go below 0.
 */
function weigh(pair, row, now) {
  const lacking = pair.games.length;
  const nm = recordedNoMarket(row);
  if (nm === null || !now || row.params_fp !== paramsOf(now, row.sport)) return lacking;
  return Math.max(0, lacking - nm);
}

/**
 * Does a dead-by-kind row still speak for this pair? A `partial` row says "the
 * leftovers of THESE games are what this snapshot cannot give". If more games lack a
 * row now than the measurement left behind, some were added after it, were never
 * among the games it measured, and their events (if any) sit unmatched in the pool.
 */
function covers(row, pair) {
  if (row.klass !== 'partial') return true;
  return pair.games.length <= row.wanted - row.priced;
}

/**
 * Split a plan into what is worth buying and what is already known to be dead.
 * Every kept pair carries `weight` (see weigh); a pair whose weight is 0 is skipped
 * under the label `no-market`, because every game it still has is one the vendor has
 * no h2h market for.
 * @returns {{kept: any[], skipped: {key,sport,date,klass,credits}[], creditsSaved:number}}
 */
function excludeDead(pairs, ledger, now, perCallCost) {
  if (!Array.isArray(pairs)) return { kept: [], skipped: [], creditsSaved: 0 };
  const by = new Map();
  for (const row of (Array.isArray(ledger) ? ledger : [])) {
    if (row && row.sport != null && row.date != null) by.set(pairKey(row.sport, row.date), row);
  }
  const cost = Number(perCallCost) || 0;
  const kept = [], skipped = [];
  for (const p of pairs) {
    const key = pairKey(p.sport, p.date);
    const row = by.get(key);
    // Read before the dead check, so a row with an unreadable count fails the plan
    // whether or not its class would have excluded the pair.
    const weight = weigh(p, row, now);
    if (row && stillDead(row, now) && covers(row, p)) {
      skipped.push({ key, sport: p.sport, date: p.date, klass: row.klass, credits: cost });
    } else if (weight <= 0) {
      skipped.push({ key, sport: p.sport, date: p.date, klass: 'no-market', credits: cost });
    } else kept.push({ ...p, weight });
  }
  return { kept, skipped, creditsSaved: skipped.length * cost };
}

/** Heaviest first, by weight. Ties keep the plan's order; the input is not reordered.
 *  A pair with no finite weight is refused: sorting NaN is how a plan reorders itself
 *  without anyone being told. */
function heaviestFirst(pairs) {
  for (const p of pairs) {
    if (!p || typeof p.weight !== 'number' || !Number.isFinite(p.weight)) throw new TypeError('heaviestFirst needs pairs from excludeDead: each carries a finite weight');
  }
  return [...pairs].sort((a, b) => b.weight - a.weight);
}

/**
 * Cumulative games reachable by buying the heaviest N pairs, in weight. Every call
 * costs the same, so the ratio of payable games to calls is the only lever.
 * @returns {{total:number, rows:{pairs,credits,games,pct}[], heaviest:any|null, oneGame:number}}
 */
function yieldCurve(pairs, perCallCost, steps = [1, 5, 10, 20, 40, 80]) {
  const heavy = heaviestFirst(pairs);
  const total = heavy.reduce((n, p) => n + p.weight, 0);
  const rows = [];
  for (const n of [...new Set([...steps, heavy.length])]) {
    if (n > heavy.length || n < 1) continue;
    const games = heavy.slice(0, n).reduce((a, p) => a + p.weight, 0);
    rows.push({ pairs: n, credits: n * perCallCost, games, pct: total ? Math.round(games / total * 100) : 0 });
  }
  return { total, rows, heaviest: heavy[0] || null, oneGame: heavy.filter(p => p.weight === 1).length };
}

/**
 * THE FUNCTIONS OF src/odds-name-match.js THAT DECIDE WHAT `none-in-window` SAYS.
 * The class says no event in the snapshot commences on the slate's date or the next.
 * `matchSlate` counts that as `slateWindow(all, isoDate).length` (poolSize), and
 * `slateWindow` calls `nextDay`. Nothing else stands between the payload and the
 * count (probed 2026-12-04: src/odds-name-match.js:327 and :427; the fill passes
 * `slate.poolSize` and `events.length` to classifyPair unchanged).
 * A named list, not a pattern: adding a function here changes the fingerprint, so
 * every window row revives, which is the right response to a changed dependency set.
 */
const WINDOW_FUNCTIONS = ['nextDay', 'slateWindow'];

/**
 * A fingerprint of the window code, read from the matcher's source by name.
 * Twelve hex characters of a sha256 over the covered functions' source text, in the
 * order of WINDOW_FUNCTIONS, each from its declaration line to the closing brace at
 * the left margin. The doc comment above a function is outside it; a comment inside
 * one is inside it, so rewording one revives the rows (the safe direction: it can
 * only cause a pair to be offered again, never one to be hidden).
 *
 * REFUSES, and says why, when:
 *   - the source is not a non-empty string;
 *   - a covered function is absent, or declared more than once (which would hash
 *     whichever came first);
 *   - a covered function does not open its block on its declaration line, or has no
 *     closing brace at the left margin (which would hash the wrong span);
 *   - a covered function mentions another top-level binding of the file that is not
 *     covered. That is how `nextDay` was nearly missed: the premise "depends only on
 *     slateWindow" is a claim about a call graph, so the graph is checked.
 * Never returns the hash of nothing.
 * @param {string} src the text of src/odds-name-match.js
 * @returns {string}
 */
function windowFingerprint(src) {
  const refuse = (why) => { throw new Error(`window fingerprint: ${why}`); };
  if (typeof src !== 'string' || src === '') refuse('the source is not a non-empty string');
  const lines = src.split('\n');
  const TOP = /^(?:export\s+(?:default\s+)?)?(?:async\s+)?(?:function\s*\*?\s*|const\s+|let\s+|var\s+|class\s+)([A-Za-z_$][\w$]*)/;
  const topLevel = new Set();
  for (const l of lines) { const m = TOP.exec(l); if (m) topLevel.add(m[1]); }
  const bodies = WINDOW_FUNCTIONS.map((name) => {
    const head = new RegExp(`^(?:export\\s+)?(?:async\\s+)?function\\s+${name}\\b`);
    const at = lines.reduce((acc, l, i) => (head.test(l) ? [...acc, i] : acc), []);
    if (at.length === 0) refuse(`function ${name} not found`);
    if (at.length > 1) refuse(`function ${name} is declared ${at.length} times`);
    const i = at[0];
    if (!/\{\s*$/.test(lines[i])) refuse(`function ${name} does not open its block on its declaration line`);
    const j = lines.findIndex((l, k) => k > i && l === '}');
    if (j < 0) refuse(`function ${name} has no closing brace at the left margin`);
    return lines.slice(i, j + 1).join('\n');
  });
  // What a covered function mentions, comments aside (a name in a comment is not a call).
  const code = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/[^\n]*/g, '$1');
  for (const [k, body] of bodies.entries()) {
    const text = code(body);
    for (const other of topLevel) {
      if (WINDOW_FUNCTIONS.includes(other)) continue;
      if (new RegExp(`(?<![\\w$.])${other.replace(/\$/g, '\\$')}(?![\\w$])`).test(text)) {
        refuse(`${WINDOW_FUNCTIONS[k]} mentions ${other}, a top-level binding of this file that the fingerprint does not cover`);
      }
    }
  }
  return createHash('sha256').update(bodies.join('\n')).digest('hex').slice(0, 12);
}

/**
 * THE LEDGER'S COLUMNS ADDED AFTER THE TABLE WAS CREATED. A create-if-missing statement
 * leaves a table that exists as it was, so a ledger made before `no_market` (or before
 * `window_fp`) needs an ALTER for each. SQLite has no ADD COLUMN IF NOT EXISTS; the
 * idempotent form is to run each and accept ONE named error, naming THAT column.
 * Every other error is a failure: a 403, a locked database or a malformed statement
 * must not read as "already migrated", and a duplicate-column error for a different
 * column must not excuse this one.
 * @param {(sql:string)=>Promise<any>} exec runs one write statement, throws on failure
 * @returns {Promise<{added:string[]}>} the columns this call added, in order
 */
const LEDGER_ADD_NO_MARKET = 'ALTER TABLE odds_fill_dead_pairs ADD COLUMN no_market INTEGER';
const LEDGER_ADD_WINDOW_FP = 'ALTER TABLE odds_fill_dead_pairs ADD COLUMN window_fp TEXT';
const LEDGER_MIGRATIONS = [['no_market', LEDGER_ADD_NO_MARKET], ['window_fp', LEDGER_ADD_WINDOW_FP]];
async function migrateLedger(exec) {
  const added = [];
  for (const [column, sql] of LEDGER_MIGRATIONS) {
    try {
      await exec(sql);
      added.push(column);
    } catch (e) {
      if (!new RegExp(`duplicate column name: ${column}\\b`, 'i').test(String((e && e.message) || e))) throw e;
    }
  }
  return { added };
}

module.exports = {
  classifyPair, stillDead, excludeDead, pairKey, kindOf,
  heaviestFirst, yieldCurve, migrateLedger, weigh, LEDGER_ADD_NO_MARKET, LEDGER_ADD_WINDOW_FP,
  windowFingerprint, WINDOW_FUNCTIONS,
  QUERY_HOUR, queryHourFor, requestShapeFor,
  CLASS_KIND, VENDOR_CLASSES, MATCHER_CLASSES, WINDOW_CLASSES, DEAD_CLASSES,
};
