// The targeted fill's SPEND LOG: one row per vendor call it billed, appended and never replaced.
//
// WHY A LOG, NOT THE LEDGER (docs/CC-CMD-2026-12-06-rebuy-erases-earlier-spend-from-the-watches.md).
// The dead-pair ledger (odds_fill_dead_pairs) is the fill's STATE: one row per sport-date, the latest
// measurement, written with INSERT OR REPLACE. Both odds watches also subtracted it as the fill's
// SPEND (credits_spent by measured_at), and a state table cannot be a spend record: a pair bought a
// second time replaces its row, so the first purchase leaves the record. Measured 2026-12-06 around run
// 47592362067, 15 pairs re-bought for 300 credits: SUM(credits_spent) read 4,260 before and 4,260 after.
// A window holding both purchases then under-counts known CI spend by 300, which the daily-vs-vendor
// watch reads as counter-under-counts, the breach it exists to catch, and it would be false.
//
// A spend is an EVENT, so it is a row of its own. Nothing here updates or deletes one.
//
// THE SQL HAS NO COMMENTS AND NO "FROM"/"INTO"/"UPDATE"/"TABLE" IN ANY WORD BUT ITS OWN. The relay's
// /d1/execute guard takes the first word after one of those as the table name, and a comment reading "far
// from the" was once read as table "the" and refused with a 403 (scripts/targeted-odds-fill.mjs, the note
// above the games query).

export const SPEND_TABLE = 'odds_fill_spend';

// `source` says where a row came from: 'targeted-odds-fill' for a call the fill just made, or
// 'log:<file>' for a row rebuilt from an apply log by scripts/backfill-fill-spend.mjs.
export const SPEND_DDL = `CREATE TABLE IF NOT EXISTS odds_fill_spend (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     sport TEXT NOT NULL, date TEXT NOT NULL,
     credits INTEGER NOT NULL, spent_at TEXT NOT NULL,
     source TEXT NOT NULL)`;

export const SPEND_INSERT = `INSERT INTO odds_fill_spend (sport, date, credits, spent_at, source)
       VALUES (?,?,?,?,?)`;

/**
 * The bound parameters of SPEND_INSERT, refused when any of them is not what a spend row is. A row
 * written with a wrong value is worse than a row not written: it ranks a window's explanation by a
 * number nobody measured. Refuses (throws) rather than coercing.
 * @param {string} sport    lower-cased, as the ledger and the plan hold it
 * @param {string} date     the sport-date the call asked the vendor about, YYYY-MM-DD
 * @param {number} credits  a whole number of credits, greater than 0
 * @param {string} spentAt  an ISO instant: when the vendor's answer came back
 * @param {string} source
 * @returns {[string, string, number, string, string]}
 */
export function spendParams(sport, date, credits, spentAt, source) {
  if (typeof sport !== 'string' || !sport.trim()) throw new TypeError(`spend row: sport is ${JSON.stringify(sport)}`);
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new TypeError(`spend row: date is ${JSON.stringify(date)}, not YYYY-MM-DD`);
  if (typeof credits !== 'number' || !Number.isInteger(credits) || credits <= 0) throw new TypeError(`spend row: credits is ${JSON.stringify(credits)}, not a whole number above 0`);
  if (typeof spentAt !== 'string' || !Number.isFinite(Date.parse(spentAt))) throw new TypeError(`spend row: spent_at is ${JSON.stringify(spentAt)}, not an instant`);
  if (typeof source !== 'string' || !source.trim()) throw new TypeError(`spend row: source is ${JSON.stringify(source)}`);
  return [sport.trim().toLowerCase(), date, credits, spentAt, source];
}
