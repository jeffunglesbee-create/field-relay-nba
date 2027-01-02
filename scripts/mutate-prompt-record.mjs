#!/usr/bin/env node
// Mutation harness for scripts/check-prompt-record.mjs (CLAUDE.md Rule 90). A check that has only ever passed has proven
// nothing: each mutant here is a broken copy of ONE of the three source files the check reads (src/prompt-record.js,
// src/journalism-quality.js, src/index.js), written to a temp directory -- the tracked files are never written -- and run
// through the check with --src; it must turn the check red. The harness distrusts itself first: every anchor must occur
// exactly once in its file, every mutant must differ from the file, and the unmodified copy and a comment-only copy of each
// file must pass with at least MIN_ASSERTIONS assertions. NOT CAUGHT, or an anchor that is not unique, is a failure of the
// harness, not a pass.
//
// SCOPE: writePromptRecord|readPromptRecords|verifyPreGameLines|splitPrompt|promptSite
// SCOPE-EXCLUDES: scripts/check-prompt-record.mjs scripts/check-brief-row-date.mjs scripts/mutate-brief-row-date.mjs scripts/check-final-recap-record.mjs scripts/mutate-final-recap-record.mjs scripts/check-gio-editorial-live.mjs scripts/check-stored-recap.mjs
// (The population is the files that define or call the record's functions, plus the module the split reads its static blocks
// from. The one omission from FILES is the check this harness mutates against: it is the instrument. The other two excluded
// files, added 2026-12-20, only NAME the `promptSite` labels of the five game-brief enqueue sites to pin which of them send
// `gameDay`; they call none of the record's functions, and the word is the whole of their overlap with this scope. The two added
// 2026-12-21, scripts/check-final-recap-record.mjs and its harness, name `promptSite` as the final-recap record's `site`: the same.
// The one added 2026-12-29, scripts/check-gio-editorial-live.mjs, reads `promptSite` off queued messages to tell its three writers apart.
// The one added 2027-01-02, scripts/check-stored-recap.mjs, reads `promptSite` off queued messages to count the World Cup writer's jobs: the same.)
//
// NOT MUTATED, with the reason:
//   - the final `reconstructPrompt(body, ...) !== full` guard in splitPrompt: it defends against two static blocks that
//     overlap, or a token built by concatenation, and no real prompt triggers either. Removing it changes nothing a real
//     prompt can show. That is a gap, said here and not left to look like coverage.
//   - the wording of any comment, the order of columns in the DDL, and the indexes' names beyond their count.
//   - `source: job.source ?? 'cron'` against `source: job.source || 'cron'`: the two agree on every value the queue carries.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const MIN_ASSERTIONS = 400;
const dir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(dir, '..');
const CHECK = path.join(dir, 'check-prompt-record.mjs');
const FILES = ['src/prompt-record.js', 'src/journalism-quality.js', 'src/index.js'];
const NAMES = FILES.map(f => path.basename(f));
const source = Object.fromEntries(FILES.map(f => [path.basename(f), fs.readFileSync(path.join(root, f), 'utf8')]));

const M = (file, name, anchor, replacement) => ({ file, name, anchor, replacement });
const A = (file, name, append) => ({ file, name, anchor: null, append });
const PRF = 'prompt-record.js', JQ = 'journalism-quality.js', IX = 'index.js';
const MUTANTS = [
  // ---- the split is lossless and small (prompt-record.js) ----
  M(PRF, 'no static block is ever split out', 'if (at < 0) continue;', 'continue;'),
  M(PRF, 'the token syntax changes, so the body cannot be read back', "const BLOCK_OPEN = '{{block:';", "const BLOCK_OPEN = '{{blk:';"),
  M(PRF, 'a block id is twelve hex characters, not sixteen', '(await sha256Hex(text)).slice(0, 16)', '(await sha256Hex(text)).slice(0, 12)'),
  M(PRF, 'a replacement eats the character after the block', 'body.slice(at + c.text.length);', 'body.slice(at + c.text.length + 1);'),
  M(PRF, 'a block id hashes only the first fifty characters (two variants share an id)', '(await sha256Hex(text)).slice(0, 16)', '(await sha256Hex(text.slice(0, 50))).slice(0, 16)'),
  M(PRF, 'the stored sha is the sha of the body', 'return { sha, chars: full.length, body, blocks, split: true };', 'return { sha: await sha256Hex(body), chars: full.length, body, blocks, split: true };'),
  M(PRF, 'the stored length is the length of the body', 'chars: full.length, body, blocks, split: true', 'chars: body.length, body, blocks, split: true'),
  M(PRF, 'a prompt that already holds the token syntax is split anyway', 'if (full.includes(BLOCK_OPEN)) return whole;', 'if (false) return whole;'),
  M(PRF, 'the candidates are not ordered longest first', '.sort((a, b) => b.text.length - a.text.length);', '.sort(() => 0);'),
  M(PRF, 'tennis has no label in the candidate list', "'EPL', 'TENNIS', 'GOLF', 'CBB', null]", "'EPL', 'GOLF', 'CBB', null]"),
  M(PRF, 'the all-rules and keep-everything variants have no label', "'GOLF', 'CBB', null];", "'GOLF', 'CBB'];"),
  M(PRF, 'the style rules are not a candidate', 'const p = proseStyleFor(label);    if (p) byText.set(p, \'style\');', 'const p = proseStyleFor(label);'),
  // ---- the categories ----
  M(PRF, 'the voice flag is always on', "has_voice_register: blocks.some(b => b.kind === 'voice') ? 1 : 0,", 'has_voice_register: 1,'),
  M(PRF, 'the voice flag is always off', "has_voice_register: blocks.some(b => b.kind === 'voice') ? 1 : 0,", 'has_voice_register: 0,'),
  M(PRF, 'the style flag is always off', "has_style_rules: blocks.some(b => b.kind === 'style') ? 1 : 0,", 'has_style_rules: 0,'),
  M(PRF, 'every prompt counts as a debrief prompt', "export const DEBRIEF_MARK = 'DEBRIEF CONTEXT';", "export const DEBRIEF_MARK = '';"),
  M(PRF, 'the Pre-game marker loses its line break, so a sentence counts', "export const PRE_GAME_MARK = '\\n Pre-game: ';", "export const PRE_GAME_MARK = 'Pre-game: ';"),
  // ---- the table is insert-only, and writes what it names ----
  M(PRF, 'the block INSERT is no longer OR IGNORE', 'INSERT OR IGNORE INTO prompt_blocks (id, kind, chars, text) VALUES (?, ?, ?, ?)', 'INSERT INTO prompt_blocks (id, kind, chars, text) VALUES (?, ?, ?, ?)'),
  M(PRF, 'the record INSERT becomes an upsert', 'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;', 'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET body = excluded.body`;'),
  M(PRF, 'the record INSERT is OR IGNORE', 'export const PROMPT_RECORD_INSERT = `INSERT INTO prompt_records', 'export const PROMPT_RECORD_INSERT = `INSERT OR IGNORE INTO prompt_records'),
  M(PRF, 'the record INSERT loses a placeholder', 'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;', 'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;'),
  A(PRF, 'a function that updates a record', '\nexport const _x = `UPDATE prompt_records SET body = \'\'`;\n'),
  A(PRF, 'a function that deletes records', '\nexport const _y = `DELETE FROM prompt_records`;\n'),
  A(PRF, 'a second record INSERT', '\nexport const _z = `INSERT INTO prompt_records (date) VALUES (?)`;\n'),
  A(PRF, 'a third index (another row written per record)', '\nexport const _i = `CREATE INDEX IF NOT EXISTS idx_prompt_records_site ON prompt_records (site, id)`;\nPROMPT_RECORD_DDL.push(_i);\n'),
  M(PRF, 'the first two binds are swapped', 'rec.date, rec.briefId, rec.gameId ?? null,', 'rec.briefId, rec.date, rec.gameId ?? null,'),
  M(PRF, 'site and source are swapped', 'rec.site ?? null, rec.source ?? null,', 'rec.source ?? null, rec.site ?? null,'),
  M(PRF, 'an unknown cost is stored as zero, not NULL', 'rec.proxyCalls ?? null, rec.elapsedMs ?? null,', 'rec.proxyCalls ?? 0, rec.elapsedMs ?? 0,'),
  M(PRF, 'a block is stored truncated', 'bind(b.id, b.kind, b.text.length, b.text)', 'bind(b.id, b.kind, b.text.length, b.text.slice(0, 100))'),
  M(PRF, 'the block list is not stored', 'JSON.stringify(s.blocks.map(b => b.id)),\n      cat.has_voice_register', "'[]',\n      cat.has_voice_register"),
  // ---- the cost: faster, cheaper ----
  M(PRF, 'every write sends its blocks again', 'const fresh = s.blocks.filter(b => !seen.has(b.id));', 'const fresh = s.blocks;'),
  M(PRF, 'a written block is never remembered', 'for (const b of fresh) seen.add(b.id);', ''),
  M(PRF, 'the tables are created on every write', '  _ready.add(env.ARCHIVE_DB);\n', ''),
  M(PRF, 'the blocks and the record are two transactions', 'await db.batch([\n    ...fresh.map(b => db.prepare(PROMPT_BLOCK_INSERT).bind(b.id, b.kind, b.text.length, b.text)),\n    db.prepare(PROMPT_RECORD_INSERT).bind(', 'await db.batch(fresh.map(b => db.prepare(PROMPT_BLOCK_INSERT).bind(b.id, b.kind, b.text.length, b.text)));\n  await db.batch([\n    db.prepare(PROMPT_RECORD_INSERT).bind('),
  M(PRF, 'an empty prompt is recorded', "if (typeof rec.prompt !== 'string' || rec.prompt.length === 0) return null;", ''),
  M(PRF, 'a write with no ARCHIVE_DB throws', 'export async function writePromptRecord(env, rec) {\n  if (!env.ARCHIVE_DB) return null;', 'export async function writePromptRecord(env, rec) {'),
  // ---- the read prints its denominator ----
  M(PRF, 'the rows come back newest first', 'ORDER BY id ASC LIMIT ? OFFSET ?', 'ORDER BY id DESC LIMIT ? OFFSET ?'),
  M(PRF, 'the last page says there is more', 'hasMore: off + results.length < total', 'hasMore: off + results.length <= total'),
  M(PRF, 'the date filter is ignored', "if (date) { clauses.push('date = ?'); binds.push(date); }", ''),
  M(PRF, 'the sport filter is ignored', "if (sport) { clauses.push('sport = ?'); binds.push(sport); }", ''),
  M(PRF, 'the site filter is ignored', "if (site) { clauses.push('site = ?'); binds.push(site); }", ''),
  M(PRF, 'the brief_type filter is ignored', "if (briefType) { clauses.push('brief_type = ?'); binds.push(briefType); }", ''),
  M(PRF, 'the game_id filter is ignored', "if (gameId) { clauses.push('game_id = ?'); binds.push(gameId); }", ''),
  M(PRF, 'a bad date is accepted', 'if (date != null && !DATE_RE.test(date)) return bad(', 'if (false) return bad('),
  M(PRF, 'a bad site is accepted', 'if (site != null && !PROMPT_SITES.includes(site)) return bad(', 'if (false) return bad('),
  M(PRF, 'a bad brief_type is accepted', 'if (briefType != null && !PROMPT_BRIEF_TYPES.includes(briefType)) return bad(', 'if (false) return bad('),
  M(PRF, 'a bad verify is accepted', 'if (verify != null && !VERIFIES.includes(verify)) return bad(', 'if (false) return bad('),
  M(PRF, 'verify without a date is accepted', 'if (verify != null && date == null) return bad(', 'if (false) return bad('),
  M(PRF, 'a full page may hold 500 rows', 'const cap = wantFull ? 50 : 200;', 'const cap = wantFull ? 500 : 200;'),
  M(PRF, 'a plain page may hold 2000 rows', 'const cap = wantFull ? 50 : 200;', 'const cap = wantFull ? 50 : 2000;'),
  M(PRF, 'a limit of zero is zero rows', 'Math.max(1, Math.min(cap,', 'Math.max(0, Math.min(cap,'),
  M(PRF, 'a negative offset is kept', 'Math.max(0, Number.isFinite(Number(offset))', 'Math.max(-9, Number.isFinite(Number(offset))'),
  M(PRF, 'the per-site proxy average is a sum', 'ROUND(AVG(proxy_calls), 2) AS avg_proxy_calls', 'ROUND(SUM(proxy_calls), 2) AS avg_proxy_calls'),
  M(PRF, 'the known-cost count counts every row', 'COUNT(proxy_calls) AS proxy_calls_known', 'COUNT(*) AS proxy_calls_known'),
  M(PRF, 'the voice total is always zero', 'COALESCE(SUM(has_voice_register), 0) AS with_voice_register,', '0 AS with_voice_register,'),
  M(PRF, 'the per-site breakdown is unordered by size', 'GROUP BY site ORDER BY rows DESC, site', 'GROUP BY site ORDER BY site'),
  M(PRF, 'full=1 returns the body, not the prompt', 'if (wantFull) out.prompt = reconstructPrompt(body, blockText);', 'if (wantFull) out.prompt = body;'),
  M(PRF, 'the read stops saying what it does not record', 'Not recorded: the retry prompts themselves,', 'Not recorded: the retries themselves,'),
  M(PRF, 'the read no longer creates the tables', '  await ensurePromptRecordTables(env);\n  const cap', '  const cap'),
  // ---- the verification ----
  M(PRF, 'verify compares the oldest pre_game row', 'ORDER BY p.created_at DESC LIMIT 1) AS pre_game_text', 'ORDER BY p.created_at ASC LIMIT 1) AS pre_game_text'),
  M(PRF, 'verify takes a relabelled row for a pre_game row', "AND p.brief_type = 'pre_game'\n", '\n'),
  M(PRF, 'verify compares an app row', "AND COALESCE(p.source, '') <> 'client' ", ''),
  M(PRF, "verify looks for the game by game_id only, not findPreGameBrief's id LIKE", "(p.game_id = r.game_id OR p.id LIKE '%' || r.game_id || '%')", '(p.game_id = r.game_id)'),
  M(PRF, 'verify counts a differing line as a match', 'String(x.body).includes(`${PRE_GAME_MARK}${x.pre_game_text}`) ?', '!String(x.body).includes(`${PRE_GAME_MARK}${x.pre_game_text}`) ?'),
  M(PRF, 'verify never reports a row with no line', "else if (!x.has_pre_game_line) verdict = 'row-but-no-line';", "else if (false) verdict = 'row-but-no-line';"),
  M(PRF, 'verify checks prompts that carry no debrief block', 'AND r.has_debrief_block = 1 ORDER BY r.id', 'ORDER BY r.id'),
  M(PRF, "verify checks every day, not the day asked", 'WHERE r.date = ? AND r.has_debrief_block = 1', 'WHERE ? IS NOT NULL AND r.has_debrief_block = 1'),
  M(PRF, 'verify is ok whatever it found', "ok: counts['line-differs-from-row'] === 0 && counts['row-but-no-line'] === 0,", 'ok: true,'),
  M(PRF, 'verify swaps the two no-current-row verdicts', "x.has_pre_game_line ? 'line-without-current-row' : 'no-row-no-line'", "x.has_pre_game_line ? 'no-row-no-line' : 'line-without-current-row'"),
  M(PRF, 'verify lists the clean games as examples', "if (verdict !== 'line-matches-row' && verdict !== 'no-row-no-line' && examples.length < 20)", 'if (examples.length < 20)'),
  // ---- the sport classes the split must know (journalism-quality.js) ----
  M(JQ, 'a voice segment names a sport class the candidate labels do not reach', "  { sport: 'golf', lines: [", "  { sport: 'cricket', lines: ['', '— Exemplar Z (cricket).'] },\n  { sport: 'golf', lines: ["),
  // ---- the wiring (index.js) ----
  M(IX, 'the World Cup site stops tagging its job', "                promptSite: 'wc-result',   // src/prompt-record.js PROMPT_SITES: which prompt builder made this job\n", ''),
  M(IX, 'the NHL site stops tagging its job', "                                    promptSite:  'nhl-final',\n", ''),
  M(IX, 'the golf site stops tagging its job', "              promptSite: 'golf-round',\n", ''),
  M(IX, 'the cron site stops tagging its job', "              promptSite: 'cron-game',\n", ''),
  M(IX, 'the completion route stops tagging its job', "                        promptSite:  'game-complete',\n", ''),
  M(IX, 'the cron site is tagged with an id no list knows', "promptSite: 'cron-game',", "promptSite: 'cron',"),
  M(IX, 'the NHL site shares the World Cup site id', "promptSite:  'nhl-final',", "promptSite:  'wc-result',"),
  M(IX, 'the consumer stops counting proxy calls', '              _proxyCalls++;\n', ''),
  M(IX, 'the consumer counts a call after the fetch', '              _proxyCalls++;\n              const r = await fetch(PROXY_URL, {', '              const r = await fetch(PROXY_URL, {'),
  M(IX, 'the clock never starts', 'const _jobT0 = Date.now();', 'const _jobT0 = 0;'),
  M(IX, 'the counter is not declared where the closure can reach it', 'let _proxyCalls = 0;', 'var _proxyCalls = 0;'),
  M(IX, 'the record is not awaited, so a rejection escapes its try', 'await writePromptRecord(env, {', 'writePromptRecord(env, {'),
  M(IX, 'the record is given the job prompt, without the bracket impact', 'prompt: jobPrompt,\n                    briefId:', 'prompt: job.prompt,\n                    briefId:'),
  M(IX, "the record names another row than the briefs INSERT's", 'const _promptBriefId = `${_jobBriefType}_', 'const _promptBriefId = `'),
  M(IX, 'the record is given a different id than the one named for it', 'briefId: _promptBriefId,', "briefId: String(job.eventId),"),
  M(IX, "the record's site is a constant", 'site: job.promptSite ?? null,', "site: 'cron-game',"),
  M(IX, "the record's source is a constant", "source: job.source ?? 'cron',\n                    gameHash", "source: 'cron',\n                    gameHash"),
  M(IX, 'the record carries no game hash', 'gameHash: job.gameHash || null,\n                    proxyCalls', 'proxyCalls'),
  M(IX, 'the record carries no proxy count', 'proxyCalls: _proxyCalls,', 'proxyCalls: null,'),
  M(IX, 'the record carries no elapsed time', 'elapsedMs: Date.now() - _jobT0,', 'elapsedMs: null,'),
  M(IX, 'a failed record is rethrown into the delivery', 'console.error("[JOURNALISM-QUEUE] prompt record failed:", e.message);', 'console.error("[JOURNALISM-QUEUE] prompt record failed:", e.message); throw e;'),
  M(IX, 'a failure writes the briefs telemetry key', "'journalism:last-prompt-record-error'", "'journalism:last-archive-write-error'"),
  M(IX, 'the route is renamed', "'/quality/prompt-records' && request.method === 'GET'", "'/quality/prompt-record' && request.method === 'GET'"),
  M(IX, "the route ignores the module's status", '{ status: pr.status, headers', '{ status: 200, headers'),
  M(IX, 'a failed read answers 200', "pr = { status: 503, body: { ok: false, error: 'query_failed'", "pr = { status: 200, body: { ok: false, error: 'query_failed'"),
  M(IX, 'a failed read is not caught', '            } catch (e) {\n                // A failed D1 read is a 503, never an empty success (Rule 99; CONTRACTS.md "A failed D1 read is a 503").\n                pr = {', '            } finally {\n                // A failed D1 read is a 503, never an empty success (Rule 99; CONTRACTS.md "A failed D1 read is a 503").\n                pr = {'),
  M(IX, 'the route drops the verify filter', "gameId: sp.get('game_id'), full: sp.get('full'), verify: sp.get('verify'),", "gameId: sp.get('game_id'), full: sp.get('full'),"),
  M(IX, 'the import of the writer is dropped', "import { writePromptRecord, readPromptRecords } from './prompt-record.js';", "import { readPromptRecords } from './prompt-record.js';"),
  A(IX, 'another writer of the table appears in index.js', '\nconst _w = `INSERT INTO prompt_records (date) VALUES (?)`;\n'),
];

let bad = 0; const problems = [];
const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mutate-prompt-record-')));
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));
fs.writeFileSync(path.join(TMP, 'package.json'), '{"type":"module"}\n');
function runWith(files) {
  for (const f of NAMES) fs.writeFileSync(path.join(TMP, f), files[f] ?? source[f]);
  const r = spawnSync(process.execPath, ['--no-warnings', CHECK, '--src', TMP, '--fail-fast'], { cwd: root, encoding: 'utf8', timeout: 120000 });
  return { status: r.status, out: `${r.stdout}${r.stderr}`, timedOut: r.error !== undefined && r.error.code === 'ETIMEDOUT' };
}

// controls: the unmodified copy passes with enough assertions; a comment appended to each file in turn still passes
const clean = runWith({});
const cm = /^ok (\d+) assertions/m.exec(clean.out);
console.log(`positive control: the unmutated copy ${clean.status === 0 && cm ? `passes (${cm[1]} assertions)` : 'FAILED'}`);
if (clean.status !== 0 || cm === null || Number(cm[1]) < MIN_ASSERTIONS) { bad++; problems.push(`CONTROL (UNMUTATED) the unmodified copy did not pass with at least ${MIN_ASSERTIONS} assertions: ${clean.out.slice(0, 300)}`); }
for (const f of NAMES) {
  const r = runWith({ [f]: `${source[f]}\n// harmless\n` });
  if (r.status !== 0) { bad++; problems.push(`CONTROL a comment-only change to ${f} turned the check red: ${r.out.slice(0, 200)}`); }
}

let caught = 0, run = 0;
for (const mu of MUTANTS) {
  let mutated;
  const text = source[mu.file];
  if (mu.anchor === null) {
    mutated = text + mu.append;
  } else {
    const count = text.split(mu.anchor).length - 1;
    if (count !== 1) { console.error(`ANCHOR for "${mu.name}" occurs ${count} times in ${mu.file}, not once`); process.exit(2); }
    const at = text.indexOf(mu.anchor);
    mutated = text.slice(0, at) + mu.replacement + text.slice(at + mu.anchor.length);
  }
  if (mutated === text) { console.error(`mutant "${mu.name}" did not change ${mu.file}`); process.exit(2); }
  run++;
  const r = runWith({ [mu.file]: mutated });
  const failed = (/^FAIL\s+(.*)$/m.exec(r.out) || [])[1] || (r.timedOut ? 'TIMED OUT' : (/Error[^\n]*/.exec(r.out) || [''])[0]);
  if (r.status !== 0 && !r.timedOut) { caught++; console.log(`CAUGHT   [${mu.file}] ${mu.name}\n           by: ${failed.slice(0, 110)}`); }
  else { bad++; problems.push(`NOT CAUGHT [${mu.file}] ${mu.name}`); console.log(`NOT CAUGHT [${mu.file}] ${mu.name}`); }
}
console.log(`\n${caught} of ${run} mutations caught.`);
console.log(`controls ${bad === 0 ? 'ok' : 'see below'}; ${MIN_ASSERTIONS} assertions required of the clean copy`);
if (bad) { console.log(problems.join('\n')); process.exit(1); }
