#!/usr/bin/env node
// The prompt record (CC-CMD-2026-12-17-debrief-pre-game-line-takes-newest-brief-of-any-type, owner 2026-12-19: "build the
// prompt records", stored, categorized and verified; and "the options that lead to faster, cheaper journalism") does what it
// says and only that.
//
// WHAT IT IS. For each briefs row the game-brief queue consumer writes, one INSERT-only row in prompt_records: the FIRST-PASS
// prompt (the static voice and style blocks stored once in prompt_blocks and referenced by id), the enqueue site, the
// categories (voice register present, style rules present, debrief block present, Pre-game line present) and what the brief
// cost to make (prompt_chars, proxy_calls, elapsed_ms). GET /quality/prompt-records reads it, and `verify=pre-game-line`
// checks each debrief prompt of a day against the game's pre_game row.
//
// WHAT THIS CHECKS, by running the code and not by reading it (Rule 89):
//  1. THE SPLIT IS LOSSLESS AND SMALL. For 26 sport labels (the 23 that have a recap since 2026-11-19, plus CBB, AFLW and none)
//     and the two prompt shapes that carry static blocks (the game-complete shape with both, the cron shape with the style rules
//     only), the body plus the blocks rebuilds the prompt byte for byte, and the body is a fraction of it. A prompt that already
//     holds the token syntax is stored whole. Every sport class a voice segment names has a label in the candidate list.
//  2. THE SQL, on a real engine (node:sqlite) behind a D1-shaped adapter that has batch(): the DDL, the INSERTs, the read. A
//     second write for the same brief ADDS a row and leaves the first byte for byte; a block is written once however many
//     records use it; the INSERT has as many placeholders as columns; the read prints its denominator, a per-site breakdown
//     and expands `full=1` to the exact prompt that was written; every filter and every bad input answers as documented.
//  3. THE VERIFICATION: debrief prompts built against a briefs table with pre_game rows, one of each verdict
//     (line-matches-row, no-row-no-line, line-differs-from-row, row-but-no-line, line-without-current-row).
//  4. INSERT-ONLY, by source: no UPDATE, DELETE, REPLACE or ON CONFLICT in the module, exactly one OR IGNORE (the
//     content-addressed block), and no other file names the tables.
//  5. THE WIRING, by source of src/index.js: each of the five game-brief enqueue sites carries its own promptSite id (and the
//     ids are exactly PROMPT_SITES); the consumer counts proxy calls inside callProxy, records the job's own prompt after the
//     briefs INSERT, in its own try/catch with its own telemetry key, with the same brief id expression and the same source
//     expression; the read route exists, reads through the module, and a failed read answers 503.
//
// COVERAGE, printed with the result (Rule 91). NOT covered, said here: the live queue (nothing here runs the cron or the
// consumer), the counter's value in a real run (read as source: it is incremented inside callProxy, which is called by the
// consumer once and by the quality chain for each retry and the voice judge), real sportContext text inside a prompt (the
// prompts here use the real static blocks and synthetic variable parts), and D1's own batch (node:sqlite runs the batch in
// one transaction here).
//
// Flags (used by scripts/mutate-prompt-record.mjs, which runs this against broken copies):
//   --src <dir>  directory holding prompt-record.js, journalism-quality.js and index.js (default src)   --fail-fast
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const argv = process.argv.slice(2);
const flag = n => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const FAIL_FAST = argv.includes('--fail-fast');
const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(flag('--src') || path.join(here, '..', 'src'));
const REAL_SRC = path.join(here, '..', 'src');

let total = 0, failed = 0;
const ok = (name, cond, detail = '') => {
  total++;
  if (!cond) { failed++; console.log(`FAIL ${name}${detail ? `\n       ${detail}` : ''}`); if (FAIL_FAST) process.exit(1); }
};
const eq = (name, got, want) => ok(name, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}\n       want ${JSON.stringify(want)}`);

const PR = await import(pathToFileURL(path.join(SRC, 'prompt-record.js')).href);
const JQ = await import(pathToFileURL(path.join(SRC, 'journalism-quality.js')).href);
const indexText = readFileSync(path.join(SRC, 'index.js'), 'utf8');
const prText = readFileSync(path.join(SRC, 'prompt-record.js'), 'utf8');
let writes = 0;   // every record the check writes, so the coverage line counts them rather than asserting a number
const W = (...a) => { writes++; return PR.writePromptRecord(...a); };

// ── 1. the split ──────────────────────────────────────────────────────────────────────────────────────────────────
// The 23 labels briefs.sport holds for game_recap rows dated 2026-11-19 or later (D1 field-archive, read 2026-12-19), in both
// the stored form and the upper-case form buildGameCompletePrompt uses, plus the two sports with no class and none.
const PROD_LABELS = ['NHL', 'CFB', 'EFL Championship', 'NBA', 'UEFA Europa Conference League', 'EPL', 'EFL League One', 'EFL League Two', 'NFL', 'La Liga', 'Serie A', 'Bundesliga', 'UEFA Europa League', 'UEFA Champions League', 'Ligue 1', 'FA Cup', 'MLS', 'EFL Trophy', 'PGA Tour', 'EFL Cup', 'nhl', 'mlb', 'FIFA World Cup'];
const LABELS = [...PROD_LABELS, 'CBB', 'AFLW', null];
const completeShape = label => [   // buildGameCompletePrompt's join: voice first, style last, the debrief block between
  JQ.voiceRegisterFor(label == null ? null : String(label).toUpperCase()),
  'Write a 2-3 sentence post-game brief for this result.',
  'RESULT: Away 1 at Home 2.',
  'DEBRIEF CONTEXT — use to enrich the recap, don\'t list mechanically:\n Pre-game: Home host Away.\n All sealed — this is post-game editorial, not live recommendation.',
  'SPORT BOUNDARY: This is a game. Write ONLY that content.',
  'Write the brief as a single paragraph. No headers, no bullet points.',
  JQ.proseStyleFor(label == null ? null : String(label).toUpperCase()),
].filter(Boolean).join('\n');
const cronShape = label => [       // the cron game-brief join: no voice register, the style rules, then the closing line
  `Write a FIELD Game Brief for this game.`, 'A @ B.', 'Game data: 1-2', 'Rules: 40-60 words.',
  JQ.proseStyleFor(label == null ? null : label), 'Write only from data above. No invented stats.',
].filter(Boolean).join('\n');
let shapes = 0, minVoiceBlocks = Infinity;
for (const label of LABELS) {
  for (const [shape, build] of [['game-complete', completeShape], ['cron', cronShape]]) {
    const p = build(label); shapes++;
    const s = await PR.splitPrompt(p);
    const map = new Map(s.blocks.map(b => [b.id, b.text]));
    ok(`${shape} prompt for ${label}: body plus blocks rebuilds the prompt byte for byte`, PR.reconstructPrompt(s.body, map) === p);
    ok(`${shape} prompt for ${label}: the stored sha is the sha of the whole prompt`, s.sha === (await PR.sha256Hex(p)) && s.chars === p.length);
    const kinds = s.blocks.map(b => b.kind).sort();
    eq(`${shape} prompt for ${label}: blocks are ${shape === 'cron' ? 'the style rules' : 'the voice register and the style rules'}`, kinds, shape === 'cron' ? ['style'] : ['style', 'voice']);
    ok(`${shape} prompt for ${label}: split is true and the body is smaller than the prompt`, s.split === true && s.body.length < p.length);
    if (shape === 'game-complete') ok(`game-complete prompt for ${label}: the body is under a quarter of the prompt (${s.body.length} of ${p.length})`, s.body.length * 4 < p.length);
    if (shape === 'cron') ok(`cron prompt for ${label}: the body is under half of the prompt (${s.body.length} of ${p.length})`, s.body.length * 2 < p.length);
    ok(`${shape} prompt for ${label}: the body names every block it replaced exactly once`, s.blocks.every(b => s.body.split(`{{block:${b.id}}}`).length === 2));
    ok(`${shape} prompt for ${label}: the body no longer holds a static block`, s.blocks.every(b => !s.body.includes(b.text)));
  }
}
{
  const none = 'RESULT: A 1 at B 2.\nNo static block here.';
  const s = await PR.splitPrompt(none);
  eq('a prompt with no static block is its own body with no blocks', [s.body, s.blocks.length, s.split], [none, 0, true]);
  const tok = `${completeShape('NBA')}\nsomething {{block:0123456789abcdef}} something`;
  const t = await PR.splitPrompt(tok);
  eq('a prompt that already holds the token syntax is stored whole, byte for byte', [t.body === tok, t.blocks.length, t.split], [true, 0, false]);
  const one = completeShape('NBA').replace('Write the brief', 'Write  the brief');
  eq('a prompt with one extra space OUTSIDE the static blocks still splits both blocks', (await PR.splitPrompt(one)).blocks.map(b => b.kind).sort(), ['style', 'voice']);
  const style = JQ.proseStyleFor('NBA');
  const edited = completeShape('NBA').replace(style, style.replace('STYLE', 'STYL3'));
  const e = await PR.splitPrompt(edited);
  eq('a static block edited by one character is NOT matched: the style block stays in the body, the voice block still splits', [e.blocks.map(b => b.kind), e.body.includes('STYL3'), PR.reconstructPrompt(e.body, new Map(e.blocks.map(b => [b.id, b.text]))) === edited], [['voice'], true, true]);
  eq('the empty prompt splits to an empty body', [(await PR.splitPrompt('')).body, (await PR.splitPrompt('')).chars], ['', 0]);
  eq('the block id is the first 16 hex of the SHA-256 of its text', (await PR.splitPrompt(completeShape('NBA'))).blocks.map(b => b.id === undefined ? 'x' : b.id.length), [16, 16]);
  const a = await PR.splitPrompt(completeShape('NBA')); const b = await PR.splitPrompt(completeShape('NBA'));
  eq('the same prompt splits to the same ids twice', a.blocks.map(x => x.id), b.blocks.map(x => x.id));
  eq('the voice block id is the sha prefix of the voice text', a.blocks.find(x => x.kind === 'voice').id, (await PR.sha256Hex(JQ.voiceRegisterFor('NBA'))).slice(0, 16));
}
// every class a voice segment names is represented by a label in the candidate list, and every production voice and style
// variant is one of the candidates
{
  const classes = [...new Set(JQ.VOICE_REGISTER_SEGMENTS.map(s => s.sport).filter(Boolean))].sort();
  const covered = [...new Set(PR.STATIC_LABELS.map(l => JQ.detectSportClass(l)).filter(Boolean))].sort();
  eq('every sport class a voice segment names has a label in STATIC_LABELS', covered, classes);
  const texts = new Set(PR.staticCandidates().map(c => c.text));
  const missing = [];
  for (const l of [...PROD_LABELS, ...PROD_LABELS.map(x => x.toUpperCase()), 'CBB', 'AFLW', null]) {
    if (!texts.has(JQ.voiceRegisterFor(l))) missing.push(`voice ${l}`);
    if (!texts.has(JQ.proseStyleFor(l))) missing.push(`style ${l}`);
  }
  eq('every voice and style variant a production label produces is a candidate', missing, []);
  ok('the candidates are distinct, longest first', PR.staticCandidates().every((c, i, all) => i === 0 || all[i - 1].text.length >= c.text.length) && new Set(PR.staticCandidates().map(c => c.text)).size === PR.staticCandidates().length);
}
{
  const cat = PR.categorize(completeShape('NBA'), [{ kind: 'voice' }, { kind: 'style' }]);
  eq('categories of a game-complete prompt with a Pre-game line', cat, { has_voice_register: 1, has_style_rules: 1, has_debrief_block: 1, has_pre_game_line: 1 });
  eq('categories of a cron prompt: style only, no debrief', PR.categorize(cronShape('NBA'), [{ kind: 'style' }]), { has_voice_register: 0, has_style_rules: 1, has_debrief_block: 0, has_pre_game_line: 0 });
  eq('a debrief block with no Pre-game line', PR.categorize('DEBRIEF CONTEXT — x\n Odds: opened home -150 / away +130.\n All sealed', []).has_pre_game_line, 0);
  eq('the word Pre-game inside a sentence is not the line', PR.categorize('Write a Pre-game: x', []).has_pre_game_line, 0);
}

// ── 2. the SQL, on a real engine ──────────────────────────────────────────────────────────────────────────────────
const d1 = () => {
  const db = new DatabaseSync(':memory:');
  const log = [];   // every statement run, in order: the cost properties (a block sent once, the DDL once) are read from it
  const wrap = (sql, args = []) => ({
    run: async () => { log.push(sql); const r = db.prepare(sql).run(...args); return { success: true, meta: { changes: Number(r.changes) } }; },
    all: async () => ({ results: db.prepare(sql).all(...args).map(r => ({ ...r })) }),
    first: async () => { const r = db.prepare(sql).get(...args); return r ? { ...r } : null; },
    _sql: sql, _args: args,
  });
  const out = { db, log, prepare: sql => ({ ...wrap(sql), bind: (...args) => wrap(sql, args) }) };
  out.batch = async stmts => {   // D1's batch is one transaction; so is this
    db.exec('BEGIN');
    try { const res = []; for (const s of stmts) res.push(await s.run()); db.exec('COMMIT'); return res; }
    catch (e) { db.exec('ROLLBACK'); throw e; }
  };
  return out;
};
const env = { ARCHIVE_DB: d1() };
const recOf = (over = {}) => ({
  prompt: completeShape('NHL'), briefId: 'game_recap_nhl_1', date: '2026-12-19', gameId: '1', sport: 'NHL', briefType: 'game_recap',
  jobId: 'job-1', cycleId: 'c1', site: 'game-complete', source: 'completion-trigger', gameHash: 'abc123', proxyCalls: 3, elapsedMs: 4200, ...over,
});
const w1 = await W(env, recOf());
const row1 = env.ARCHIVE_DB.db.prepare('SELECT * FROM prompt_records WHERE id = 1').get();
eq('row 1: identity columns land in the columns they name', [row1.date, row1.brief_id, row1.game_id, row1.sport, row1.brief_type, row1.job_id, row1.cycle_id], ['2026-12-19', 'game_recap_nhl_1', '1', 'NHL', 'game_recap', 'job-1', 'c1']);
eq('row 1: site, source and game hash', [row1.site, row1.source, row1.game_hash], ['game-complete', 'completion-trigger', 'abc123']);
eq('row 1: the cost fields', [row1.prompt_chars, row1.proxy_calls, row1.elapsed_ms], [completeShape('NHL').length, 3, 4200]);
eq('row 1: the sha is the sha of the whole prompt', row1.prompt_sha, await PR.sha256Hex(completeShape('NHL')));
eq('row 1: the categories', [row1.has_voice_register, row1.has_style_rules, row1.has_debrief_block, row1.has_pre_game_line], [1, 1, 1, 1]);
eq('row 1: the block ids name two blocks, and both are in prompt_blocks', [JSON.parse(row1.block_ids).length, env.ARCHIVE_DB.db.prepare('SELECT COUNT(*) AS n FROM prompt_blocks').get().n], [2, 2]);
ok('row 1: the body holds no static block text', !row1.body.includes(JQ.voiceRegisterFor('NHL')) && !row1.body.includes(JQ.proseStyleFor('NHL')));
ok('row 1: recorded_at is set by the table', /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(row1.recorded_at), String(row1.recorded_at));
eq('the write returns the sha, the chars, the split, the block ids and the categories', [w1.sha === row1.prompt_sha, w1.chars, w1.split, w1.blocks.length, w1.has_pre_game_line], [true, completeShape('NHL').length, true, 2, 1]);
const before = JSON.stringify(row1);
await W(env, recOf({ jobId: 'job-2', proxyCalls: 5, prompt: completeShape('NHL').replace('Away 1 at Home 2', 'Away 1 at Home 3') }));   // the SAME brief, a later cycle
await W(env, recOf({ briefId: 'game_recap_epl_7', gameId: '7', sport: 'EPL', jobId: 'job-3', site: 'cron-game', source: 'cron', briefType: 'game_live', prompt: cronShape('EPL'), proxyCalls: 1, elapsedMs: 2100 }));
await W(env, recOf({ briefId: 'game_recap_wc26_9', gameId: '9', sport: 'FIFA World Cup', jobId: 'job-4', site: null, source: 'cron', prompt: 'RESULT: A 2 at B 1.\nNothing static.', proxyCalls: null, elapsedMs: null }));
await W(env, recOf({ date: '2026-12-18', briefId: 'game_recap_nba_5', gameId: '5', sport: 'NBA', jobId: 'job-5', site: 'game-complete', prompt: completeShape('NBA'), proxyCalls: 2, elapsedMs: 3000 }));
eq('a later write for the same brief ADDS a row', env.ARCHIVE_DB.db.prepare("SELECT COUNT(*) AS n FROM prompt_records WHERE brief_id = 'game_recap_nhl_1'").get().n, 2);
eq('and leaves the first row byte for byte', JSON.stringify(env.ARCHIVE_DB.db.prepare('SELECT * FROM prompt_records WHERE id = 1').get()), before);
eq('five writes, five rows, ids 1 to 5 in write order', env.ARCHIVE_DB.db.prepare('SELECT id FROM prompt_records ORDER BY id').all().map(r => r.id), [1, 2, 3, 4, 5]);
eq('a block is written once however many records use it: NHL (voice, style), cron style (EPL is the soccer style), NBA (voice, style)', env.ARCHIVE_DB.db.prepare('SELECT kind, COUNT(*) AS n FROM prompt_blocks GROUP BY kind ORDER BY kind').all().map(r => `${r.kind}:${r.n}`), ['style:3', 'voice:2']);
eq('a prompt with no static block has an empty block list and a NULL cost, not zero', env.ARCHIVE_DB.db.prepare('SELECT block_ids, proxy_calls, elapsed_ms, site FROM prompt_records WHERE id = 4').get(), { block_ids: '[]', proxy_calls: null, elapsed_ms: null, site: null });
eq('a cron prompt: no voice register, style rules, no debrief', env.ARCHIVE_DB.db.prepare('SELECT has_voice_register AS v, has_style_rules AS s, has_debrief_block AS d, has_pre_game_line AS p FROM prompt_records WHERE id = 3').get(), { v: 0, s: 1, d: 0, p: 0 });
const insertCols = /\(([^)]*)\)\s*VALUES\s*\(([^)]*)\)/.exec(PR.PROMPT_RECORD_INSERT);
ok('the record INSERT has as many placeholders as columns', insertCols && insertCols[1].split(',').length === insertCols[2].split(',').length && insertCols[2].split(',').length === 20, insertCols ? `${insertCols[1].split(',').length} vs ${insertCols[2].split(',').length}` : 'no match');
eq('the table has every column the INSERT names plus id and recorded_at', env.ARCHIVE_DB.db.prepare('PRAGMA table_info(prompt_records)').all().map(c => c.name).length, 22);
eq('the table has exactly two indexes (each index is another row written)', env.ARCHIVE_DB.db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'index' AND name LIKE 'idx_prompt_records_%'").get().n, 2);
await PR.ensurePromptRecordTables(env); await PR.ensurePromptRecordTables(env);
ok('ensure is idempotent', true);
const env2 = { ARCHIVE_DB: d1() };
await W(env2, recOf());
eq('a second D1 binding gets its own tables AND its own copy of the blocks the first binding already wrote', [env2.ARCHIVE_DB.db.prepare('SELECT COUNT(*) AS n FROM prompt_blocks').get().n, env2.ARCHIVE_DB.db.prepare('SELECT COUNT(*) AS n FROM prompt_records').get().n], [2, 1]);
// a block that already exists (another isolate wrote it) is ignored, not an error, and not rewritten
const env3 = { ARCHIVE_DB: d1() };
await PR.ensurePromptRecordTables(env3);
const nhlVoice = JQ.voiceRegisterFor('NHL');
env3.ARCHIVE_DB.db.prepare("INSERT INTO prompt_blocks (id, kind, chars, text, first_seen) VALUES (?, 'voice', ?, ?, '2020-01-01 00:00:00')").run((await PR.sha256Hex(nhlVoice)).slice(0, 16), nhlVoice.length, nhlVoice);
await W(env3, recOf());
eq('a block another writer already stored is left as it was', env3.ARCHIVE_DB.db.prepare("SELECT first_seen FROM prompt_blocks WHERE kind = 'voice'").get().first_seen, '2020-01-01 00:00:00');
{ const e = { ARCHIVE_DB: d1() };
  const blockSends = () => e.ARCHIVE_DB.log.filter(l => /INSERT OR IGNORE INTO prompt_blocks/.test(l)).length;
  await W(e, recOf()); const first = blockSends();
  await W(e, recOf({ jobId: 'again' })); await W(e, recOf({ jobId: 'and again', prompt: completeShape('NHL').replace('Home 2', 'Home 9') }));
  eq('a block is sent to D1 once per binding: two on the first write, none on the next two', [first, blockSends()], [2, 2]);
  eq('the tables are created once per binding however many writes follow', e.ARCHIVE_DB.log.filter(l => l === PR.PROMPT_RECORD_DDL[1]).length, 1);
  eq('and each write is one batch: the DDL batch, then one statement for the record', e.ARCHIVE_DB.log.filter(l => /^\s*INSERT INTO prompt_records/.test(l)).length, 3); }
eq('write with no ARCHIVE_DB does nothing', await W({}, recOf()), null);
eq('write with no prompt does nothing', [await W(env, recOf({ prompt: '' })), await W(env, recOf({ prompt: undefined }))], [null, null]);
eq('and added no row', env.ARCHIVE_DB.db.prepare('SELECT COUNT(*) AS n FROM prompt_records').get().n, 5);
// a failed batch writes neither the block nor the record
const env4 = { ARCHIVE_DB: d1() };
await PR.ensurePromptRecordTables(env4);
env4.ARCHIVE_DB.db.exec('DROP TABLE prompt_records');
let threw = null; try { await W(env4, recOf()); } catch (e) { threw = e.message; }
ok('a write that cannot land throws (the consumer catches it)', threw !== null, String(threw));
eq('and left no block behind (one transaction)', env4.ARCHIVE_DB.db.prepare('SELECT COUNT(*) AS n FROM prompt_blocks').get().n, 0);

// the read
const all = (await PR.readPromptRecords(env, {})).body;
eq('read: the denominator is every row and the categories add up', all.coverage, { rows: 5, with_voice_register: 3, with_style_rules: 4, with_debrief_block: 3, with_pre_game_line: 3, proxy_calls: 11, proxy_calls_known: 4 });
ok('read: says what it covers', /game-brief queue consumer/.test(all.covers) && /Not recorded/.test(all.covers) && /retry prompts/.test(all.covers));
eq('read: per-site breakdown, rows then site', all.by_site.map(s => [s.site, s.rows, s.with_voice_register]), [['game-complete', 3, 3], [null, 1, 0], ['cron-game', 1, 0]]);
eq('read: per-site averages ignore a NULL cost', all.by_site.find(s => s.site === null).avg_proxy_calls, null);
eq('read: the game-complete average of proxy calls', all.by_site.find(s => s.site === 'game-complete').avg_proxy_calls, 3.33);
eq('read: rows in write order, with the block ids parsed and no prompt unless asked', [all.results.map(r => r.id), all.results[0].block_ids.length, 'prompt' in all.results[0], 'body' in all.results[0]], [[1, 2, 3, 4, 5], 2, false, false]);
eq('read: the date filter moves the denominator', (await PR.readPromptRecords(env, { date: '2026-12-18' })).body.coverage.rows, 1);
eq('read: the sport filter', (await PR.readPromptRecords(env, { sport: 'EPL' })).body.results.map(r => r.id), [3]);
eq('read: the site filter', (await PR.readPromptRecords(env, { site: 'cron-game' })).body.results.map(r => r.id), [3]);
eq('read: the brief_type filter', (await PR.readPromptRecords(env, { briefType: 'game_live' })).body.results.map(r => r.id), [3]);
eq('read: the game_id filter', (await PR.readPromptRecords(env, { gameId: '1' })).body.results.map(r => r.id), [1, 2]);
const full = (await PR.readPromptRecords(env, { full: '1' })).body;
eq('read: full=1 returns the exact prompt that was written, for a game-complete prompt, a changed one, a cron one, a bare one and an NBA one',
  full.results.map(r => r.prompt), [completeShape('NHL'), completeShape('NHL').replace('Away 1 at Home 2', 'Away 1 at Home 3'), cronShape('EPL'), 'RESULT: A 2 at B 1.\nNothing static.', completeShape('NBA')]);
{ const e = { ARCHIVE_DB: d1() };
  for (let i = 0; i < 205; i++) await W(e, recOf({ briefId: `game_recap_b_${i}`, gameId: String(i), prompt: `RESULT ${i}` }));
  const f = (await PR.readPromptRecords(e, { full: '1', limit: 9999 })).body, p = (await PR.readPromptRecords(e, { limit: 9999 })).body;
  eq('read: of 205 rows, full=1 caps a page at 50 and a plain read at 200, and both say there is more', [f.count, p.count, f.total, p.total, f.hasMore, p.hasMore], [50, 200, 205, 205, true, true]);
  eq('read: a limit of 0 or less is 1 row, an offset below 0 is 0', [(await PR.readPromptRecords(e, { limit: 0 })).body.count, (await PR.readPromptRecords(e, { offset: -5, limit: 1 })).body.offset], [1, 0]); }
const fresh = await PR.readPromptRecords({ ARCHIVE_DB: d1() }, {});
eq('read: a database that was never written answers rows 0, not an error', [fresh.status, fresh.body.coverage.rows, fresh.body.results, fresh.body.by_site], [200, 0, [], []]);
const page = (await PR.readPromptRecords(env, { limit: 2, offset: 0 })).body;
eq('read: a page of 2 says there is more, and the total is the whole', [page.count, page.total, page.hasMore, page.results.map(r => r.id)], [2, 5, true, [1, 2]]);
const last = (await PR.readPromptRecords(env, { limit: 2, offset: 4 })).body;
eq('read: the last page says there is no more', [last.count, last.hasMore, last.results.map(r => r.id)], [1, false, [5]]);
eq('read: a bad date is a 400', (await PR.readPromptRecords(env, { date: '12/19/2026' })).status, 400);
eq('read: a bad site is a 400', (await PR.readPromptRecords(env, { site: 'everywhere' })).status, 400);
eq('read: a bad brief_type is a 400', (await PR.readPromptRecords(env, { briefType: 'night_owl' })).status, 400);
eq('read: a bad verify is a 400', (await PR.readPromptRecords(env, { verify: 'everything', date: '2026-12-19' })).status, 400);
eq('read: verify without a date is a 400', (await PR.readPromptRecords(env, { verify: 'pre-game-line' })).status, 400);
eq('read: an empty day has a denominator of zero, not an error', (await PR.readPromptRecords(env, { date: '2026-01-01' })).body.coverage.rows, 0);
const before2 = JSON.stringify(env.ARCHIVE_DB.db.prepare('SELECT * FROM prompt_records ORDER BY id').all()) + JSON.stringify(env.ARCHIVE_DB.db.prepare('SELECT * FROM prompt_blocks ORDER BY id').all());
await PR.readPromptRecords(env, { full: '1' });
eq('a read changes no row', JSON.stringify(env.ARCHIVE_DB.db.prepare('SELECT * FROM prompt_records ORDER BY id').all()) + JSON.stringify(env.ARCHIVE_DB.db.prepare('SELECT * FROM prompt_blocks ORDER BY id').all()), before2);

// ── 3. the verification ───────────────────────────────────────────────────────────────────────────────────────────
const venv = { ARCHIVE_DB: d1() };
venv.ARCHIVE_DB.db.exec(`CREATE TABLE briefs (id TEXT PRIMARY KEY, game_id TEXT, brief_type TEXT, brief_text TEXT, created_at TEXT, source TEXT DEFAULT 'live')`);
const ins = venv.ARCHIVE_DB.db.prepare('INSERT INTO briefs (id, game_id, brief_type, brief_text, created_at) VALUES (?, ?, ?, ?, ?)');
ins.run('pre_game_NHL_2026-12-19_e100', 'NHL_2026-12-19_e100', 'pre_game', 'Home host Away tonight.', '2026-12-19 10:00:00');          // matches by id LIKE
ins.run('pre_game_NHL_2026-12-19_e300', '300', 'pre_game', 'The real pre-game text.', '2026-12-19 10:00:00');                              // differs from the prompt's line
ins.run('pre_game_NHL_2026-12-19_e400', '400', 'pre_game', 'A pre-game text the prompt never carried.', '2026-12-19 10:00:00');           // row but no line
ins.run('pre_game_overwritten_x_e500', '500', 'pre_game_overwritten', 'A recap text.', '2026-12-19 10:00:00');                            // relabelled: not a pre_game row any more
ins.run('game_recap_x_e100', '100', 'game_recap', 'Not a pre-game row.', '2026-12-19 22:00:00');
const dp = (pre, rest = '') => `Write a recap.\nDEBRIEF CONTEXT — use to enrich the recap, don't list mechanically:\n${pre ? ` Pre-game: ${pre}\n` : ''} All sealed — this is post-game editorial, not live recommendation.${rest}`;
const vrec = (gameId, prompt, site = 'game-complete') => W(venv, recOf({ briefId: `game_recap_x_${gameId}`, gameId, prompt, site }));
await vrec('100', dp('Home host Away tonight.'));            // line-matches-row
await vrec('200', dp(null));                                  // no-row-no-line
await vrec('300', dp('Something else the model was shown.')); // line-differs-from-row
await vrec('400', dp(null));                                  // row-but-no-line
await vrec('500', dp('A recap text.'));                       // line-without-current-row (the row was relabelled)
await vrec('600', cronShape('NHL'));                          // no debrief block: not checked
await W(venv, recOf({ date: '2026-12-18', briefId: 'game_recap_x_100', gameId: '100', prompt: dp('stale') }));   // another day: not checked
const v = (await PR.readPromptRecords(venv, { date: '2026-12-19', verify: 'pre-game-line' })).body.pre_game_line_check;
eq('verify: one of each verdict, the cron prompt and the other day are not checked', [v.checked, v['line-matches-row'], v['no-row-no-line'], v['line-differs-from-row'], v['row-but-no-line'], v['line-without-current-row']], [5, 1, 1, 1, 1, 1]);
eq('verify: the examples name the games that are not clean, not the clean ones', v.examples.map(e => [e.game_id, e.verdict]).sort(), [['300', 'line-differs-from-row'], ['400', 'row-but-no-line'], ['500', 'line-without-current-row']]);
eq('verify: ok is false while a line differs or is missing', v.ok, false);
const vclean = new Set(); { const e5 = { ARCHIVE_DB: d1() }; e5.ARCHIVE_DB.db.exec(`CREATE TABLE briefs (id TEXT PRIMARY KEY, game_id TEXT, brief_type TEXT, brief_text TEXT, created_at TEXT, source TEXT DEFAULT 'live')`);
  e5.ARCHIVE_DB.db.prepare('INSERT INTO briefs (id, game_id, brief_type, brief_text, created_at) VALUES (?, ?, ?, ?, ?)').run('pre_game_a_e100', '100', 'pre_game', 'Home host Away tonight.', '2026-12-19 10:00:00');
  await W(e5, recOf({ briefId: 'game_recap_x_100', gameId: '100', prompt: dp('Home host Away tonight.') }));
  await W(e5, recOf({ briefId: 'game_recap_x_200', gameId: '200', prompt: dp(null) }));
  const c = (await PR.readPromptRecords(e5, { date: '2026-12-19', verify: 'pre-game-line' })).body.pre_game_line_check;
  eq('verify: a clean day is ok', [c.ok, c.checked, c.examples], [true, 2, []]); }
{ const e6 = { ARCHIVE_DB: d1() }; e6.ARCHIVE_DB.db.exec(`CREATE TABLE briefs (id TEXT PRIMARY KEY, game_id TEXT, brief_type TEXT, brief_text TEXT, created_at TEXT, source TEXT DEFAULT 'live')`);
  const i6 = e6.ARCHIVE_DB.db.prepare('INSERT INTO briefs (id, game_id, brief_type, brief_text, created_at) VALUES (?, ?, ?, ?, ?)');
  i6.run('pre_game_a_e100', '100', 'pre_game', 'The OLD text.', '2026-12-19 09:00:00'); i6.run('pre_game_b_e100', '100', 'pre_game', 'The NEWER text.', '2026-12-19 10:00:00');
  await W(e6, recOf({ briefId: 'game_recap_x_100', gameId: '100', prompt: dp('The NEWER text.') }));
  eq('verify: the newest pre_game row is the one compared, as findPreGameBrief does', (await PR.readPromptRecords(e6, { date: '2026-12-19', verify: 'pre-game-line' })).body.pre_game_line_check['line-matches-row'], 1); }
{ const e7 = { ARCHIVE_DB: d1() }; e7.ARCHIVE_DB.db.exec(`CREATE TABLE briefs (id TEXT PRIMARY KEY, game_id TEXT, brief_type TEXT, brief_text TEXT, created_at TEXT, source TEXT DEFAULT 'live')`);
  const i7 = e7.ARCHIVE_DB.db.prepare('INSERT INTO briefs (id, game_id, brief_type, brief_text, created_at, source) VALUES (?, ?, ?, ?, ?, ?)');
  i7.run('pre_game_a_e100', '100', 'pre_game', 'The relay text.', '2026-12-19 09:00:00', 'cron'); i7.run('pre_game_b_e100', '100', 'pre_game', 'An app row, newer.', '2026-12-19 10:00:00', 'client');
  await W(e7, recOf({ briefId: 'game_recap_x_100', gameId: '100', prompt: dp('The relay text.') }));
  eq('verify: an app row is not compared, as findPreGameBrief does not read one', (await PR.readPromptRecords(e7, { date: '2026-12-19', verify: 'pre-game-line' })).body.pre_game_line_check['line-matches-row'], 1); }
const reads = env.ARCHIVE_DB.db.prepare('SELECT COUNT(*) AS n FROM prompt_records').get().n;
eq('a verify read writes nothing', [(await PR.readPromptRecords(venv, { date: '2026-12-19', verify: 'pre-game-line' })).status, venv.ARCHIVE_DB.db.prepare('SELECT COUNT(*) AS n FROM prompt_records').get().n], [200, 7]);
void vclean; void reads;

// ── 4. insert-only, by source ─────────────────────────────────────────────────────────────────────────────────────
const code = prText.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '');
for (const bad of ['ON CONFLICT', 'OR REPLACE', 'UPDATE ', 'DELETE ', 'DROP ', 'REPLACE INTO', 'TRUNCATE', 'ALTER ']) ok(`the module's SQL has no ${bad}`, !code.includes(bad), bad);
eq('the module has exactly one OR IGNORE (the content-addressed block)', (code.match(/OR IGNORE/g) || []).length, 1);
eq('the module has exactly two INSERTs: the block and the record', (code.match(/INSERT (OR IGNORE )?INTO/g) || []).length, 2);
ok('the record INSERT has no OR IGNORE: a second write for a brief must add a row', /INSERT INTO prompt_records/.test(code) && !/INSERT OR IGNORE INTO prompt_records/.test(code));
const otherFiles = readdirSync(REAL_SRC).filter(f => f.endsWith('.js') && !['prompt-record.js', 'index.js'].includes(f));
eq('no other src file names the tables', otherFiles.filter(f => /prompt_records|prompt_blocks/.test(readFileSync(path.join(REAL_SRC, f), 'latin1'))), []);
ok('index.js does not name the tables (the module owns the SQL)', !/prompt_records|prompt_blocks/.test(indexText.replace(/\/\/.*$/gm, '')));

// ── 5. the wiring, by source ──────────────────────────────────────────────────────────────────────────────────────
const once = (name, needle) => { const n = indexText.split(needle).length - 1; ok(`${name} (occurs ${n} times, want 1)`, n === 1, needle.slice(0, 90)); return indexText.indexOf(needle); };
ok('index.js imports the writer and the reader from prompt-record.js', /import \{[^}]*\bwritePromptRecord\b[^}]*\breadPromptRecords\b[^}]*\} from '\.\/prompt-record\.js'/.test(indexText));
eq('PROMPT_SITES is the five sites, in file order', PR.PROMPT_SITES, ['wc-result', 'nhl-final', 'golf-round', 'cron-game', 'game-complete']);
const gb = [...indexText.matchAll(/type:\s+'game-brief',/g)].map(m => m.index);
eq('exactly five game-brief enqueue literals', gb.length, 5);
const siteIds = gb.map(i => (/promptSite:\s+'([a-z-]+)'/.exec(indexText.slice(i, i + 260)) || [])[1]);
eq('each literal carries a promptSite within its first lines, and they are PROMPT_SITES in file order', siteIds, PR.PROMPT_SITES);
ok('and each literal is the body of a JOURNALISM_QUEUE.send', gb.every(i => /JOURNALISM_QUEUE\.send\(\{\s*$/.test(indexText.slice(Math.max(0, i - 120), i).split('\n').slice(-2).join('\n').trimEnd() + '')) || gb.every(i => indexText.slice(Math.max(0, i - 80), i).includes('JOURNALISM_QUEUE.send({')));
const aT0 = once('the consumer starts a clock for the job', 'const _jobT0 = Date.now();');
once('and a counter', 'let _proxyCalls = 0;');
const aCall = once('the consumer counts a call at the top of callProxy', '            const callProxy = async (promptText) => {\n              _proxyCalls++;\n              const r = await fetch(PROXY_URL, {');
const aInit = once('the first pass is called with the job prompt', 'const initial = await callProxy(jobPrompt);');
ok('the clock and the counter come before callProxy, and callProxy before the first pass', aT0 < aCall && aCall < aInit);
const aRec = once('the consumer awaits the prompt record', 'await writePromptRecord(env, {');
const recEnd = indexText.indexOf('\n                  });', aRec);
const recBody = indexText.slice(aRec, recEnd);
const insertAt = indexText.lastIndexOf('INSERT INTO briefs', aRec);
const insertRun = indexText.indexOf(').run();', insertAt);
ok("the record is written after the consumer's briefs INSERT has run", insertAt > 0 && insertRun > insertAt && insertRun < aRec, `${insertAt} ${insertRun} ${aRec}`);
const tryAt = indexText.lastIndexOf('try {', aRec);
ok('the record is inside its own try', tryAt > insertRun && !/\}\s*catch/.test(indexText.slice(tryAt, aRec)), indexText.slice(tryAt, aRec).slice(0, 80));
const afterRec = indexText.slice(recEnd + '\n                  });'.length);
ok('and its own catch logs the failure', /^\s*\} catch \(e\) \{\s*console\.error\("\[JOURNALISM-QUEUE\] prompt record failed:", e\.message\);/.test(afterRec), afterRec.slice(0, 200));
const catchBody = afterRec.slice(0, afterRec.indexOf('[JOURNALISM-QUEUE] archive write failed:'));
ok('the catch does not throw', !/\bthrow\b/.test(catchBody.slice(0, catchBody.indexOf('journalism:last-prompt-record-error') + 400)), catchBody.slice(0, 120));
ok('and writes its own telemetry key, not the briefs or the figure-window one', /journalism:last-prompt-record-error/.test(catchBody));
ok('the record is given the prompt the job sent', /prompt:\s+jobPrompt,/.test(recBody), recBody);
const ID = '`${_jobBriefType}_${String(job.sport || \'\').toLowerCase()}_${job.eventId}`';
const idConst = `const _promptBriefId = ${ID};`;
ok('the record names the same briefs row as the INSERT just written (the same id expression in both)', recBody.includes('briefId: _promptBriefId,') && indexText.slice(insertAt, insertRun).includes(ID) && indexText.slice(insertRun, aRec).includes(idConst) && indexText.split(idConst).length === 2, recBody);
ok('the record carries the date, game, sport, type, job and cycle', ['date: briefDate,', 'gameId: String(job.eventId),', 'sport: canonicalizeBriefSport(job.sport) || null,', 'briefType: _jobBriefType,', 'jobId: job.jobId || null,', 'cycleId: job.cycleId || null,'].every(k => recBody.includes(k)), recBody);
ok("the record's site is the job's promptSite, null when a job predates the tag", recBody.includes('site: job.promptSite ?? null,'), recBody);
ok("the record's source is the expression the briefs INSERT uses", recBody.includes("source: job.source ?? 'cron',") && indexText.slice(insertAt, aRec).includes("job.source ?? 'cron',"), recBody);
ok("the record's game hash is the job's", recBody.includes('gameHash: job.gameHash || null,'), recBody);
ok('the record carries the counter and the elapsed time', recBody.includes('proxyCalls: _proxyCalls,') && recBody.includes('elapsedMs: Date.now() - _jobT0,'), recBody);
const aRoute = once('the read route is GET /quality/prompt-records', "if (pathname === '/quality/prompt-records' && request.method === 'GET') {");
const routeBody = indexText.slice(aRoute, indexText.indexOf('// GET /quality/report', aRoute));
ok('the route reads through the module and returns its status', /await readPromptRecords\(env, \{/.test(routeBody) && /status: pr\.status/.test(routeBody) && /JSON\.stringify\(pr\.body\)/.test(routeBody), routeBody.slice(0, 200));
ok('the route is read-only', !/\.run\(\)|INSERT|UPDATE|DELETE/.test(routeBody));
ok('a failed D1 read answers HTTP 503 query_failed (Rule 99), never an empty success', /catch \(e\) \{[\s\S]*pr = \{ status: 503, body: \{ ok: false, error: 'query_failed', detail: `prompt-records: \$\{e\.message\}` \} \};/.test(routeBody), routeBody);
ok('and the read is inside the try', routeBody.indexOf('try {') > 0 && routeBody.indexOf('try {') < routeBody.indexOf('await readPromptRecords(env, {') && routeBody.indexOf('await readPromptRecords(env, {') < routeBody.indexOf('} catch (e) {'));
ok('the route passes every filter the module takes', ['date:', 'sport:', 'site:', 'briefType:', 'gameId:', 'full:', 'verify:', 'limit:', 'offset:'].every(k => routeBody.includes(k)), routeBody);

if (failed) { console.log(`\n${failed} of ${total} assertions FAILED`); process.exit(1); }
console.log(`ok ${total} assertions`);
console.log(`coverage: ${LABELS.length} sport labels x 2 prompt shapes = ${shapes} split rounds (static blocks from the real voiceRegisterFor and proseStyleFor); ${writes} record writes on node:sqlite; 7 verification prompts, one of each verdict; ${gb.length} enqueue literals and the consumer, the route read out of src/index.js`);
console.log('NOT covered: the live queue and consumer (nothing here runs the cron), the counter\'s value in a real run, real sportContext text in a prompt, D1\'s own batch (node:sqlite runs it as one transaction), the quality chain\'s retry prompts (not recorded by design).');
