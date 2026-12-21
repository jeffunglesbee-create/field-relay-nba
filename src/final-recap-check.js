// Ask A9, option 1 (CC-CMD-2026-08-23-finality-dimension; owner 2026-12-21: "A9#1 no. A9#2 new table", then "Option 1"):
// the record of what the final-recap record check decided, one row per final-recap job.
//
// WHY A TABLE OF ITS OWN (A9#2). The live-check table holds live-brief checks; a final recap's decision written there would change
// that table's series and the GET /quality/live-checks contract. This table is its own: INSERT-only, never read by a served
// route, and (like the live-check record) it keeps the draft and the retried text on every hit, because the owner's standing
// direction for measurement work is "the most information without deleting or overwriting anything" (A3, 2026-12-18).
//
// NOTHING IS REFUSED (A9#1). A final recap whose claimed record the prompt's game data does not hold takes one retry; a retry
// that clears the claim replaces the draft ('retried-accepted'), a retry that does not, or that returns nothing usable, leaves
// the first draft served exactly as before ('kept-draft'). So the table has no 'refused' outcome and there is no way for a row
// here to keep a brief from being stored.
//
// ONE ROW PER FINAL-RECAP JOB, including the clean ones and the ones the rule could not read: `judged` is the number of claims
// that were compared with a record the context holds (claims that match + claims that do not), so a row with judged 0 is an
// abstention (no Game data line, a status that is not Final, no record claim in the text) and the denominator of any rate
// prints beside it (CLAUDE.md Rule 91). The rule reads only a prompt that carries a `Game data:` line with the teams' records,
// which today is the cron-game site for NBA, NHL, NFL and CFB; the nhl-final, game-complete and soccer sites record judged 0.
//
// Every runtime CREATE TABLE in this repo is on ARCHIVE_DB (budget-helpers.js); this one is too. Until a consumer needs a route it
// is read with SQL on ARCHIVE_DB (the D1 console, the Cloudflare MCP connector).

export const FINAL_RECAP_DDL = [
  `CREATE TABLE IF NOT EXISTS final_recap_check_records (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     recorded_at TEXT NOT NULL DEFAULT (datetime('now')),
     date TEXT NOT NULL,
     brief_id TEXT NOT NULL,
     game_id TEXT,
     sport TEXT,
     site TEXT,
     job_id TEXT,
     cycle_id TEXT,
     game_hash TEXT,
     outcome TEXT NOT NULL,
     judged INTEGER NOT NULL,
     claims_json TEXT NOT NULL,
     first_hits TEXT NOT NULL,
     final_hits TEXT NOT NULL,
     banned TEXT NOT NULL,
     draft_text TEXT,
     candidate_text TEXT
   )`,
  `CREATE INDEX IF NOT EXISTS idx_final_recap_check_records_date ON final_recap_check_records (date, id)`,
  `CREATE INDEX IF NOT EXISTS idx_final_recap_check_records_brief ON final_recap_check_records (brief_id, id)`,
];

export const FINAL_RECAP_INSERT = `INSERT INTO final_recap_check_records
  (date, brief_id, game_id, sport, site, job_id, cycle_id, game_hash, outcome, judged, claims_json, first_hits, final_hits, banned,
   draft_text, candidate_text)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

export const FINAL_RECAP_OUTCOMES = ['clean', 'retried-accepted', 'kept-draft'];

/**
 * What the check decided, from the `final_check` object runQualityChain returns. Throws on a shape that cannot happen (an action
 * with no hit, a hit with no decision, an accepted retry that is also a kept draft) rather than record it.
 */
export function finalRecapOutcome(fc) {
  if (!fc || !Array.isArray(fc.first) || !Array.isArray(fc.final)) throw new Error('final_check has no first/final hit lists');
  if (fc.first.length === 0) {
    if (fc.retried || fc.accepted_retry || fc.kept_draft) throw new Error('final_check reports an action with no hit');
    return 'clean';
  }
  if (fc.accepted_retry && fc.kept_draft) throw new Error('final_check both accepted a retry and kept the draft');
  if (fc.kept_draft) return 'kept-draft';
  if (fc.accepted_retry) return 'retried-accepted';
  throw new Error('final_check has a hit and no decision');
}

const _ready = new WeakSet();
/** Create the table and its indexes once per D1 binding. Idempotent. */
export async function ensureFinalRecapTable(env) {
  if (!env.ARCHIVE_DB || _ready.has(env.ARCHIVE_DB)) return;
  for (const ddl of FINAL_RECAP_DDL) await env.ARCHIVE_DB.prepare(ddl).run();
  _ready.add(env.ARCHIVE_DB);
}

/**
 * INSERT one record. The caller wraps this in try/catch: a record must never break brief delivery (Rule 5).
 * @param rec { date, briefId, gameId, sport, site, jobId, cycleId, gameHash, finalCheck }
 *   `finalCheck.draft` is the text the check judged first and `finalCheck.candidate` the retry; both are kept only when there was a hit.
 *   `judged` is read from the FIRST reading's counts: the claims that matched a held record plus the claims that did not.
 * @returns {string|null} the outcome, or null when there is no ARCHIVE_DB
 */
export async function writeFinalRecapCheckRecord(env, rec) {
  if (!env.ARCHIVE_DB) return null;
  const fc = rec.finalCheck;
  const outcome = finalRecapOutcome(fc);
  const hit = outcome !== 'clean';
  const c = fc.counts || {};
  const judged = (c.ok || 0) + (c['not-in-context'] || 0);
  await ensureFinalRecapTable(env);
  await env.ARCHIVE_DB.prepare(FINAL_RECAP_INSERT).bind(
    rec.date, rec.briefId, rec.gameId ?? null, rec.sport ?? null, rec.site ?? null, rec.jobId ?? null, rec.cycleId ?? null, rec.gameHash ?? null,
    outcome, judged, JSON.stringify({ counts: fc.counts || {}, claims: fc.claims || [] }),
    JSON.stringify(fc.first), JSON.stringify(fc.final), JSON.stringify(fc.banned ?? []),
    hit ? String(fc.draft ?? '') : null, hit && fc.candidate != null ? String(fc.candidate) : null,
  ).run();
  return outcome;
}

export const FINAL_RECAP_COVERS =
  'One row per final-recap job the game-brief queue consumer ran the record check for: every job that sent isFinal true, after the chain ran. ' +
  "'clean' means the draft claimed no record the game data lacks (or the rule could not read it: see judged); 'retried-accepted' means it claimed one, the one retry " +
  "cleared it and the retry replaced the draft; 'kept-draft' means the retry did not clear it (or returned nothing usable) and the first draft is the text served. " +
  'Nothing is refused. judged counts the claims compared with a held record: a row with judged 0 is an abstention. draft_text and candidate_text are kept only on a hit.';
