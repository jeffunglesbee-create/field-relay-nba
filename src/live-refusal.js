// Ask A1 (CC-CMD-2026-08-23-finality-dimension): the record of what the live-brief check decided, one row per check.
//
// WHY A TABLE AT ALL. A1 skips the briefs write when a live brief still fails after its one retry, so a refusal
// leaves NO trace in `briefs` -- the previous row simply stays. Without a record of its own there is no way to
// count refusals, to see what was refused, or to tell a detector that over-refuses from one that does not
// (CLAUDE.md Rule 91: a rate needs its denominator printed beside it). The owner's standing direction for
// measurement work is "the most information without deleting or overwriting anything" (A3, 2026-12-18), so this
// is INSERT-only, never read by any served route, and keeps the draft and the retried text on every hit.
//
// One row per check, including the clean ones (no texts kept for those): the clean rows are the denominator.
// There is no route over this table. It is read with SQL on ARCHIVE_DB (the D1 console, the Cloudflare MCP
// connector, or POST /d1/execute), and by `scripts/check-live-refusal-a1.mjs` through the shipped functions.
//
// Every runtime CREATE TABLE in this repo is on ARCHIVE_DB (budget-helpers.js); this one is too.

export const LIVE_CHECK_DDL = [
  `CREATE TABLE IF NOT EXISTS live_check_records (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     recorded_at TEXT NOT NULL DEFAULT (datetime('now')),
     date TEXT NOT NULL,
     brief_id TEXT NOT NULL,
     game_id TEXT,
     sport TEXT,
     job_id TEXT,
     cycle_id TEXT,
     game_hash TEXT,
     outcome TEXT NOT NULL,
     first_verdict TEXT NOT NULL,
     first_hits TEXT NOT NULL,
     final_hits TEXT NOT NULL,
     banned TEXT NOT NULL,
     draft_text TEXT,
     candidate_text TEXT
   )`,
  `CREATE INDEX IF NOT EXISTS idx_live_check_records_date ON live_check_records (date, id)`,
  `CREATE INDEX IF NOT EXISTS idx_live_check_records_brief ON live_check_records (brief_id, id)`,
];

export const LIVE_CHECK_INSERT = `INSERT INTO live_check_records
  (date, brief_id, game_id, sport, job_id, cycle_id, game_hash, outcome, first_verdict, first_hits, final_hits, banned,
   draft_text, candidate_text)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

export const LIVE_CHECK_OUTCOMES = ['clean', 'retried-accepted', 'refused'];

/**
 * What the check decided, from the `live_check` object runQualityChain returns. Throws on a shape that
 * cannot happen (a refusal with nothing to refuse, an accepted retry with no hit) rather than record it.
 */
export function liveCheckOutcome(lc) {
  if (!lc || !Array.isArray(lc.first) || !Array.isArray(lc.final)) throw new Error('live_check has no first/final hit lists');
  if (lc.first.length === 0) {
    if (lc.refused || lc.accepted_retry || lc.retried) throw new Error('live_check reports an action with no hit');
    return 'clean';
  }
  if (lc.refused && lc.accepted_retry) throw new Error('live_check is both refused and accepted');
  if (lc.refused) return 'refused';
  if (lc.accepted_retry) return 'retried-accepted';
  throw new Error('live_check has a hit and no decision');
}

const _ready = new WeakSet();
/** Create the table and its indexes once per D1 binding. Idempotent. */
export async function ensureLiveCheckTable(env) {
  if (!env.ARCHIVE_DB || _ready.has(env.ARCHIVE_DB)) return;
  for (const ddl of LIVE_CHECK_DDL) await env.ARCHIVE_DB.prepare(ddl).run();
  _ready.add(env.ARCHIVE_DB);
}

/**
 * INSERT one record. The caller wraps this in try/catch: a record must never break brief delivery.
 * @param rec { date, briefId, gameId, sport, jobId, cycleId, gameHash, liveCheck }
 *   `liveCheck.draft` is the text the check judged first and `liveCheck.candidate` the retry; both are kept
 *   only when there was a hit.
 * @returns {string|null} the outcome, or null when there is no ARCHIVE_DB
 */
export async function writeLiveCheckRecord(env, rec) {
  if (!env.ARCHIVE_DB) return null;
  const lc = rec.liveCheck;
  const outcome = liveCheckOutcome(lc);
  const hit = outcome !== 'clean';
  await ensureLiveCheckTable(env);
  await env.ARCHIVE_DB.prepare(LIVE_CHECK_INSERT).bind(
    rec.date, rec.briefId, rec.gameId ?? null, rec.sport ?? null, rec.jobId ?? null, rec.cycleId ?? null, rec.gameHash ?? null,
    outcome, String(lc.verdict ?? ''), JSON.stringify(lc.first), JSON.stringify(lc.final), JSON.stringify(lc.banned ?? []),
    hit ? String(lc.draft ?? '') : null, hit && lc.candidate != null ? String(lc.candidate) : null,
  ).run();
  return outcome;
}
