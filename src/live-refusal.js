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
// Until 2026-12-19 there was no route over this table and it was read with SQL on ARCHIVE_DB (the D1 console,
// the Cloudflare MCP connector). GET /quality/live-checks (`readLiveCheckRecords` below) is now the one read
// route: read-only, the rows plus the per-sport counts under the SAME filter, so the denominator prints with
// every answer (Rule 91). The module still writes with exactly one statement, the INSERT. It is exercised through the
// shipped functions by `scripts/check-live-refusal-a1.mjs` (the write) and `scripts/check-live-checks-feed.mjs` (the read).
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

export const LIVE_CHECK_COVERS =
  'One row per live-brief check: every game-brief queue job that the queue consumer sent for a game its job said was NOT over (isFinal false), after the chain ran. ' +
  "A finished game, and a job that sent no isFinal, is not checked and has no row. 'clean' means the first draft passed; 'retried-accepted' means it failed once and the retry passed; " +
  "'refused' means the retry failed too and the briefs write was skipped. draft_text and candidate_text are kept only on a hit. " +
  'A verdict is evidence, not a ruling: the texts stay so any row can be re-read, and first_verdict names which reading fired.';

const _dateOk = d => /^\d{4}-\d{2}-\d{2}$/.test(d);
const _lim = v => Math.max(1, Math.min(200, Number.isFinite(Number(v)) && v != null ? Math.trunc(Number(v)) : 50));
const _off = v => Math.max(0, Number.isFinite(Number(v)) && v != null ? Math.trunc(Number(v)) : 0);

/**
 * GET /quality/live-checks: rows plus the counts under the same filter, so the denominator prints with the answer.
 * Read-only. `by_sport` is the cross-tabulation the daily per-label record in field-laboratory reads: one entry per
 * sport label as stored (null stays null, it is not folded into another label), each with its rows, the distinct
 * briefs behind them and its counts by outcome and by first verdict.
 */
export async function readLiveCheckRecords(env, { date, sport, outcome, limit, offset } = {}) {
  if (date != null && !_dateOk(date)) return { status: 400, body: { ok: false, error: 'date must be YYYY-MM-DD' } };
  if (outcome != null && !LIVE_CHECK_OUTCOMES.includes(outcome)) return { status: 400, body: { ok: false, error: `outcome must be one of ${LIVE_CHECK_OUTCOMES.join(', ')}` } };
  await ensureLiveCheckTable(env);
  const lim = _lim(limit);
  const off = _off(offset);
  const clauses = ['1=1']; const binds = [];
  if (date) { clauses.push('date = ?'); binds.push(date); }
  if (sport) { clauses.push('sport = ?'); binds.push(sport); }
  if (outcome) { clauses.push('outcome = ?'); binds.push(outcome); }
  const where = clauses.join(' AND ');
  const cross = await env.ARCHIVE_DB.prepare(
    `SELECT sport, outcome, first_verdict, COUNT(*) AS n
     FROM live_check_records WHERE ${where}
     GROUP BY sport, outcome, first_verdict ORDER BY sport, outcome, first_verdict`).bind(...binds).all();
  const briefs = await env.ARCHIVE_DB.prepare(
    `SELECT sport, COUNT(DISTINCT brief_id) AS briefs
     FROM live_check_records WHERE ${where} GROUP BY sport`).bind(...binds).all();
  const briefsOf = new Map(briefs.results.map(r => [r.sport, r.briefs]));
  const by = new Map();
  const totals = { rows: 0, clean: 0, 'retried-accepted': 0, refused: 0 };
  for (const r of cross.results) {
    if (!by.has(r.sport)) by.set(r.sport, { sport: r.sport, rows: 0, briefs: briefsOf.get(r.sport) ?? 0, outcomes: { clean: 0, 'retried-accepted': 0, refused: 0 }, first_verdicts: {} });
    const e = by.get(r.sport);
    e.rows += r.n; e.outcomes[r.outcome] = (e.outcomes[r.outcome] ?? 0) + r.n; e.first_verdicts[r.first_verdict] = (e.first_verdicts[r.first_verdict] ?? 0) + r.n;
    totals.rows += r.n; totals[r.outcome] = (totals[r.outcome] ?? 0) + r.n;
  }
  const rows = await env.ARCHIVE_DB.prepare(
    `SELECT id, recorded_at, date, brief_id, game_id, sport, job_id, cycle_id, game_hash, outcome, first_verdict,
            first_hits, final_hits, banned, draft_text, candidate_text
     FROM live_check_records WHERE ${where} ORDER BY id ASC LIMIT ? OFFSET ?`).bind(...binds, lim, off).all();
  const results = rows.results.map(({ first_hits, final_hits, banned, ...row }) => ({
    ...row, first_hits: JSON.parse(first_hits), final_hits: JSON.parse(final_hits), banned: JSON.parse(banned),
  }));
  const total = totals.rows;
  return { status: 200, body: {
    ok: true, covers: LIVE_CHECK_COVERS,
    filter: { date: date ?? null, sport: sport ?? null, outcome: outcome ?? null },
    coverage: { rows: total, briefs: [...briefsOf.values()].reduce((a, b) => a + b, 0), clean: totals.clean, retried_accepted: totals['retried-accepted'], refused: totals.refused },
    by_sport: [...by.values()],
    total, count: results.length, offset: off, hasMore: off + results.length < total, results,
  } };
}
