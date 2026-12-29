// The prompt record: one INSERT-only row per briefs write by the game-brief queue consumer, holding the prompt that
// produced the text. CC-CMD-2026-12-17-debrief-pre-game-line-takes-newest-brief-of-any-type, owner 2026-12-19: "build the
// prompt records", stored, categorized and verified.
//
// WHY. Until this table, no instrument exposed a built recap prompt, so "the Pre-game line carries the pre_game row" was
// UNVERIFIED in production, and "which sites send the voice register" could not be answered from data: briefs.source is
// 'cron' for four different enqueue sites. The queue message is gone once it is acked, and briefs.context_hash is the
// cron's live-state hash (computeLiveGameHash), not the prompt's.
//
// FASTER AND CHEAPER, by construction (owner 2026-12-19: "the options that lead to faster, cheaper journalism"):
//  - The static blocks (voiceRegisterFor and proseStyleFor, about 12k of a 13k game-complete prompt) are stored ONCE,
//    keyed by the first 16 hex of the SHA-256 of their text, and a record keeps the prompt with each block replaced by
//    {{block:<id>}}. The prompt is reconstructible byte for byte; a prompt that cannot be rebuilt exactly is stored whole.
//  - One D1 batch per record (blocks and record together, atomic), the tables created in one batch once per binding, a
//    block's text sent to D1 at most once per isolate, two indexes only (each index is another row written).
//  - Each record keeps what the brief cost to make: prompt_chars, proxy_calls (how many times the consumer called the
//    proxy: the first pass, every quality-chain retry, the voice judge) and elapsed_ms. Those three are the handle on
//    where tokens and seconds go, per site.
//
// WHAT IT COVERS (also printed by the read route): the FIRST-PASS prompt the consumer sent for a job whose brief was
// stored. NOT covered: the retry prompts the quality chain builds from it (proxy_calls counts them, their text is not
// kept), a live brief the finality gate refused (no briefs write), a job skipped as unchanged by gameHash (no
// generation), and every non-game-brief queue job.
//
// INSERT-ONLY. No UPDATE, DELETE, REPLACE or ON CONFLICT anywhere in this file, by design and by check. The one
// OR IGNORE is the content-addressed block: an id that already exists holds the same bytes, so ignoring the conflict
// drops nothing.
import { voiceRegisterFor, proseStyleFor } from './journalism-quality.js';

/** One id per game-brief enqueue site in src/index.js; the job carries it as `promptSite`. */
export const PROMPT_SITES = ['wc-result', 'nhl-final', 'golf-round', 'cron-game', 'game-complete'];
/** What gameBriefTypeForFinality can return for this consumer's writes. */
export const PROMPT_BRIEF_TYPES = ['game_recap', 'game_live'];
export const VERIFIES = ['pre-game-line'];
export const DEBRIEF_MARK = 'DEBRIEF CONTEXT';
/** The line both prompt builders print for a game's pre_game brief: ` Pre-game: ${text}`, after the header line. */
export const PRE_GAME_MARK = '\n Pre-game: ';
const BLOCK_OPEN = '{{block:';
const BLOCK_RE = /\{\{block:([0-9a-f]{16})\}\}/g;

export const PROMPT_RECORD_DDL = [
  `CREATE TABLE IF NOT EXISTS prompt_blocks (
     id TEXT PRIMARY KEY,
     kind TEXT NOT NULL,
     chars INTEGER NOT NULL,
     first_seen TEXT NOT NULL DEFAULT (datetime('now')),
     text TEXT NOT NULL
   )`,
  `CREATE TABLE IF NOT EXISTS prompt_records (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     recorded_at TEXT NOT NULL DEFAULT (datetime('now')),
     date TEXT NOT NULL,
     brief_id TEXT NOT NULL,
     game_id TEXT,
     sport TEXT,
     brief_type TEXT,
     job_id TEXT,
     cycle_id TEXT,
     site TEXT,
     source TEXT,
     game_hash TEXT,
     prompt_sha TEXT NOT NULL,
     prompt_chars INTEGER NOT NULL,
     body TEXT NOT NULL,
     block_ids TEXT NOT NULL,
     has_voice_register INTEGER NOT NULL,
     has_style_rules INTEGER NOT NULL,
     has_debrief_block INTEGER NOT NULL,
     has_pre_game_line INTEGER NOT NULL,
     proxy_calls INTEGER,
     elapsed_ms INTEGER
   )`,
  `CREATE INDEX IF NOT EXISTS idx_prompt_records_date ON prompt_records (date, id)`,
  `CREATE INDEX IF NOT EXISTS idx_prompt_records_brief ON prompt_records (brief_id, id)`,
];
export const PROMPT_BLOCK_INSERT = `INSERT OR IGNORE INTO prompt_blocks (id, kind, chars, text) VALUES (?, ?, ?, ?)`;
export const PROMPT_RECORD_INSERT = `INSERT INTO prompt_records
  (date, brief_id, game_id, sport, brief_type, job_id, cycle_id, site, source, game_hash, prompt_sha, prompt_chars, body,
   block_ids, has_voice_register, has_style_rules, has_debrief_block, has_pre_game_line, proxy_calls, elapsed_ms)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

const _ready = new WeakSet();
/** Create both tables and their indexes, in one batch, once per D1 binding. Idempotent. */
export async function ensurePromptRecordTables(env) {
  if (!env.ARCHIVE_DB || _ready.has(env.ARCHIVE_DB)) return;
  await env.ARCHIVE_DB.batch(PROMPT_RECORD_DDL.map(s => env.ARCHIVE_DB.prepare(s)));
  _ready.add(env.ARCHIVE_DB);
}

// ── the split ────────────────────────────────────────────────────────────────────────────────────────────────────
// One label per sport class voiceRegisterFor and proseStyleFor distinguish, plus the label that matches no class (the
// keep-everything fallback of voiceRegisterFor) and null (every rule). A prompt carrying a block this list does not
// produce is still stored losslessly, just whole: a gap here costs bytes, never correctness. The check asserts that
// every class named by a voice segment is represented.
export const STATIC_LABELS = ['NBA', 'NHL', 'MLB', 'NFL', 'EPL', 'TENNIS', 'GOLF', 'CBB', null];
let _candidates = null;
/** The distinct static blocks, longest first, as { text, kind }. */
export function staticCandidates() {
  if (_candidates) return _candidates;
  const byText = new Map();
  for (const label of STATIC_LABELS) {
    const v = voiceRegisterFor(label); if (v) byText.set(v, 'voice');
    const p = proseStyleFor(label);    if (p) byText.set(p, 'style');
    // A started game's style block, and the NHL regular-season forms of both (src/journalism-quality.js).
    for (const playoff of [true, false]) {
      const sv = voiceRegisterFor(label, { playoff }); if (sv) byText.set(sv, 'voice');
      const sp = proseStyleFor(label, { started: true, playoff }); if (sp) byText.set(sp, 'style');
    }
  }
  _candidates = [...byText.entries()].map(([text, kind]) => ({ text, kind })).sort((a, b) => b.text.length - a.text.length);
  return _candidates;
}

const _enc = new TextEncoder();
export async function sha256Hex(text) {
  const d = await crypto.subtle.digest('SHA-256', _enc.encode(text));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}
const _blockId = new Map();   // block text -> id, so a block is hashed once per isolate
async function blockIdOf(text) {
  let id = _blockId.get(text);
  if (!id) { id = (await sha256Hex(text)).slice(0, 16); _blockId.set(text, id); }
  return id;
}

/** body with every {{block:<id>}} replaced by that block's text; an id with no entry is left as the token. */
export function reconstructPrompt(body, blockTextById) {
  return String(body).replace(BLOCK_RE, (token, id) => blockTextById.get(id) ?? token);
}

/**
 * Split a prompt into a body and the static blocks it carries.
 * @returns {{ sha: string, chars: number, body: string, blocks: {id:string,kind:string,text:string}[], split: boolean }}
 *   `split` is false when the prompt is stored whole: it already contains the token syntax, or rebuilding it from the
 *   body and the blocks did not give back the same bytes.
 */
export async function splitPrompt(prompt) {
  const full = String(prompt ?? '');
  const sha = await sha256Hex(full);
  const whole = { sha, chars: full.length, body: full, blocks: [], split: false };
  if (full.includes(BLOCK_OPEN)) return whole;
  let body = full;
  const blocks = [];
  for (const c of staticCandidates()) {
    const at = body.indexOf(c.text);
    if (at < 0) continue;
    const id = await blockIdOf(c.text);
    body = body.slice(0, at) + `${BLOCK_OPEN}${id}}}` + body.slice(at + c.text.length);
    blocks.push({ id, kind: c.kind, text: c.text });
  }
  if (reconstructPrompt(body, new Map(blocks.map(b => [b.id, b.text]))) !== full) return whole;
  return { sha, chars: full.length, body, blocks, split: true };
}

/** The categories a record carries, read from the prompt as sent. */
export function categorize(prompt, blocks) {
  const full = String(prompt ?? '');
  return {
    has_voice_register: blocks.some(b => b.kind === 'voice') ? 1 : 0,
    has_style_rules: blocks.some(b => b.kind === 'style') ? 1 : 0,
    has_debrief_block: full.includes(DEBRIEF_MARK) ? 1 : 0,
    has_pre_game_line: full.includes(PRE_GAME_MARK) ? 1 : 0,
  };
}

// ── the write ────────────────────────────────────────────────────────────────────────────────────────────────────
const _blocksWritten = new WeakMap();   // D1 binding -> Set of block ids this isolate has already written
/**
 * Record one prompt. The caller wraps this in try/catch (a record must never break brief delivery) and calls it after the
 * briefs row is written, so `briefId` names a row that exists.
 * @param rec { prompt, briefId, date, gameId, sport, briefType, jobId, cycleId, site, source, gameHash, proxyCalls, elapsedMs }
 */
export async function writePromptRecord(env, rec) {
  if (!env.ARCHIVE_DB) return null;
  if (typeof rec.prompt !== 'string' || rec.prompt.length === 0) return null;
  const s = await splitPrompt(rec.prompt);
  const cat = categorize(rec.prompt, s.blocks);
  await ensurePromptRecordTables(env);
  const db = env.ARCHIVE_DB;
  let seen = _blocksWritten.get(db);
  if (!seen) { seen = new Set(); _blocksWritten.set(db, seen); }
  const fresh = s.blocks.filter(b => !seen.has(b.id));
  await db.batch([
    ...fresh.map(b => db.prepare(PROMPT_BLOCK_INSERT).bind(b.id, b.kind, b.text.length, b.text)),
    db.prepare(PROMPT_RECORD_INSERT).bind(
      rec.date, rec.briefId, rec.gameId ?? null, rec.sport ?? null, rec.briefType ?? null, rec.jobId ?? null, rec.cycleId ?? null,
      rec.site ?? null, rec.source ?? null, rec.gameHash ?? null, s.sha, s.chars, s.body, JSON.stringify(s.blocks.map(b => b.id)),
      cat.has_voice_register, cat.has_style_rules, cat.has_debrief_block, cat.has_pre_game_line,
      rec.proxyCalls ?? null, rec.elapsedMs ?? null,
    ),
  ]);
  for (const b of fresh) seen.add(b.id);
  return { sha: s.sha, chars: s.chars, split: s.split, blocks: s.blocks.map(b => b.id), ...cat };
}

export const PROMPT_RECORD_COVERS =
  'One row per briefs write by the game-brief queue consumer: the FIRST-PASS prompt it sent, with the static voice and style ' +
  'blocks stored once in prompt_blocks and referenced from body. proxy_calls counts every call the consumer made to the proxy ' +
  'for that job (the first pass, each quality-chain retry, the voice judge). Not recorded: the retry prompts themselves, a live ' +
  'brief the finality gate refused, a job skipped as unchanged, any other queue job type. site is null for a job queued before ' +
  'the tag existed. Rows are evidence of what was sent, not a ruling on it.';

// ── the read ─────────────────────────────────────────────────────────────────────────────────────────────────────
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
/**
 * GET /quality/prompt-records: the rows and the aggregates under the same filter, so the denominator prints with the
 * answer (Rule 91). Read-only. `full` adds the reconstructed prompt to each row (page capped at 50). `verify=pre-game-line`
 * (needs `date`) checks every debrief prompt of that day against the game's current pre_game row.
 */
export async function readPromptRecords(env, { date, sport, site, briefType, gameId, full, verify, limit, offset } = {}) {
  const bad = (error) => ({ status: 400, body: { ok: false, error } });
  if (date != null && !DATE_RE.test(date)) return bad('date must be YYYY-MM-DD');
  if (site != null && !PROMPT_SITES.includes(site)) return bad(`site must be one of ${PROMPT_SITES.join(', ')}`);
  if (briefType != null && !PROMPT_BRIEF_TYPES.includes(briefType)) return bad(`brief_type must be one of ${PROMPT_BRIEF_TYPES.join(', ')}`);
  if (verify != null && !VERIFIES.includes(verify)) return bad(`verify must be one of ${VERIFIES.join(', ')}`);
  if (verify != null && date == null) return bad('verify needs date=YYYY-MM-DD');
  const wantFull = full === '1' || full === 'true' || full === true;
  await ensurePromptRecordTables(env);
  const cap = wantFull ? 50 : 200;
  const lim = Math.max(1, Math.min(cap, Number.isFinite(Number(limit)) && limit != null ? Math.trunc(Number(limit)) : 50));
  const off = Math.max(0, Number.isFinite(Number(offset)) && offset != null ? Math.trunc(Number(offset)) : 0);
  const clauses = ['1=1']; const binds = [];
  if (date) { clauses.push('date = ?'); binds.push(date); }
  if (sport) { clauses.push('sport = ?'); binds.push(sport); }
  if (site) { clauses.push('site = ?'); binds.push(site); }
  if (briefType) { clauses.push('brief_type = ?'); binds.push(briefType); }
  if (gameId) { clauses.push('game_id = ?'); binds.push(gameId); }
  const where = clauses.join(' AND ');
  const agg = await env.ARCHIVE_DB.prepare(
    `SELECT COUNT(*) AS rows_total,
            COALESCE(SUM(has_voice_register), 0) AS with_voice_register,
            COALESCE(SUM(has_style_rules), 0) AS with_style_rules,
            COALESCE(SUM(has_debrief_block), 0) AS with_debrief_block,
            COALESCE(SUM(has_pre_game_line), 0) AS with_pre_game_line,
            COALESCE(SUM(proxy_calls), 0) AS proxy_calls,
            COUNT(proxy_calls) AS proxy_calls_known
     FROM prompt_records WHERE ${where}`).bind(...binds).first();
  const bySite = await env.ARCHIVE_DB.prepare(
    `SELECT site, COUNT(*) AS rows, CAST(ROUND(AVG(prompt_chars)) AS INTEGER) AS avg_prompt_chars,
            ROUND(AVG(proxy_calls), 2) AS avg_proxy_calls, CAST(ROUND(AVG(elapsed_ms)) AS INTEGER) AS avg_elapsed_ms,
            SUM(has_voice_register) AS with_voice_register
     FROM prompt_records WHERE ${where} GROUP BY site ORDER BY rows DESC, site`).bind(...binds).all();
  const r = await env.ARCHIVE_DB.prepare(
    `SELECT id, recorded_at, date, brief_id, game_id, sport, brief_type, job_id, cycle_id, site, source, game_hash, prompt_sha,
            prompt_chars, body, block_ids, has_voice_register, has_style_rules, has_debrief_block, has_pre_game_line,
            proxy_calls, elapsed_ms
     FROM prompt_records WHERE ${where} ORDER BY id ASC LIMIT ? OFFSET ?`).bind(...binds, lim, off).all();
  let blockText = null;
  if (wantFull) {
    const b = await env.ARCHIVE_DB.prepare('SELECT id, text FROM prompt_blocks').all();
    blockText = new Map(b.results.map(x => [x.id, x.text]));
  }
  const results = r.results.map(({ body, block_ids, ...row }) => {
    const out = { ...row, block_ids: JSON.parse(block_ids) };
    if (wantFull) out.prompt = reconstructPrompt(body, blockText);
    return out;
  });
  const total = agg?.rows_total ?? 0;
  const out = {
    ok: true, covers: PROMPT_RECORD_COVERS,
    filter: { date: date ?? null, sport: sport ?? null, site: site ?? null, brief_type: briefType ?? null, game_id: gameId ?? null },
    coverage: {
      rows: total, with_voice_register: agg?.with_voice_register ?? 0, with_style_rules: agg?.with_style_rules ?? 0,
      with_debrief_block: agg?.with_debrief_block ?? 0, with_pre_game_line: agg?.with_pre_game_line ?? 0,
      proxy_calls: agg?.proxy_calls ?? 0, proxy_calls_known: agg?.proxy_calls_known ?? 0,
    },
    by_site: bySite.results,
    total, count: results.length, offset: off, hasMore: off + results.length < total, results,
  };
  if (verify === 'pre-game-line') out.pre_game_line_check = await verifyPreGameLines(env, date);
  return { status: 200, body: out };
}

/**
 * For every recap-style prompt of one day (a debrief block in it), is the Pre-game line what findPreGameBrief would return
 * for that game now? The lookup is findPreGameBrief's predicate keyed on the record's game_id (the ESPN event id), which is
 * the id the cron site resolves to an archive id and the route receives directly; a game whose pre_game row cannot be found
 * that way shows as `line-without-current-row` or `row-but-no-line`, and `examples` names it. A verdict is evidence: a
 * pre_game row relabelled or regenerated after the prompt was built also shows here.
 */
export async function verifyPreGameLines(env, date) {
  const r = await env.ARCHIVE_DB.prepare(
    `SELECT r.id, r.brief_id, r.game_id, r.body, r.has_pre_game_line,
            (SELECT p.brief_text FROM briefs p
              WHERE (p.game_id = r.game_id OR p.id LIKE '%' || r.game_id || '%') AND COALESCE(p.source, '') <> 'client' AND p.brief_type = 'pre_game'
              ORDER BY p.created_at DESC LIMIT 1) AS pre_game_text
     FROM prompt_records r WHERE r.date = ? AND r.has_debrief_block = 1 ORDER BY r.id`).bind(date).all();
  const counts = { 'line-matches-row': 0, 'no-row-no-line': 0, 'line-differs-from-row': 0, 'row-but-no-line': 0, 'line-without-current-row': 0 };
  const examples = [];
  for (const x of r.results) {
    let verdict;
    if (x.pre_game_text == null) verdict = x.has_pre_game_line ? 'line-without-current-row' : 'no-row-no-line';
    else if (!x.has_pre_game_line) verdict = 'row-but-no-line';
    else verdict = String(x.body).includes(`${PRE_GAME_MARK}${x.pre_game_text}`) ? 'line-matches-row' : 'line-differs-from-row';
    counts[verdict]++;
    if (verdict !== 'line-matches-row' && verdict !== 'no-row-no-line' && examples.length < 20) examples.push({ id: x.id, brief_id: x.brief_id, game_id: x.game_id, verdict });
  }
  return { date, checked: r.results.length, ...counts, ok: counts['line-differs-from-row'] === 0 && counts['row-but-no-line'] === 0, examples };
}
