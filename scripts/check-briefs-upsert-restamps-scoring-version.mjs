#!/usr/bin/env node
// A briefs upsert that rewrites a score must rewrite the stamp that names the scorer.
// CC-CMD-2026-08-23-finality-dimension, follow-up 2026-12-17, ask A0c.
//
// THE DEFECT. `briefs.scoring_version` records which scoring era graded a row
// (ask 6). Three writers stamp it on INSERT -- the KV sweep, the KV repair and the
// queue consumer's game-brief route -- and all three are `ON CONFLICT(id) DO UPDATE`
// that rewrote `quality_score` and left `scoring_version` alone. So a row first
// written under era 6 and rewritten after era 7 shipped held an era-7 score under an
// era-6 stamp, and /quality/report (`row.scoring_version ?? derived.era`) put it in
// the wrong window. Found while reading the A0 done condition (the first read after
// the A0 deploy: 36 rows, all stamped 6, none 7).
//
// WHAT THIS CHECKS, by running the statements and not by reading them (Rule 89):
// every `INSERT INTO briefs` upsert that lists scoring_version among its columns is
// taken out of src/index.js as written, executed on a real SQL engine (node:sqlite)
// against the briefs DDL taken from the same file, first as era 6, then again on the
// same id as era 99 (a value no era will take, so a hard-coded stamp shows). After
// the rewrite the row must carry 99, the new score and the new text, and keep its
// created_at. It also checks the premise the done read rests on: a first insert
// leaves updated_at NULL and a prose rewrite moves it (so "written after the deploy"
// is COALESCE(updated_at, created_at), not created_at alone).
//
// COVERAGE, printed with the result (Rule 91): how many of the file's briefs INSERT
// statements were extracted, how many are stamping upserts, how many upserts do NOT
// stamp at all. The last group is ask A0d (the slate cron and /archive/brief upserts,
// and the rescore UPDATEs) -- reported, not asserted, because asserting the gap would
// block the fix.
//
// Flags (used by scripts/mutate-briefs-upsert-restamps-scoring-version.mjs, which runs
// this against broken copies): --source <index.js>  --fail-fast. Default is src/index.js.

import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const argv = process.argv.slice(2);
const flag = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const FAIL_FAST = argv.includes('--fail-fast');
const SRC = flag('--source') || 'src/index.js';

// How many upserts stamp on insert. A fourth means a new writer: read it, then raise this.
const EXPECTED_STAMPING_UPSERTS = 3;
const ERA_FIRST = 6;
const ERA_REWRITE = 99;

let total = 0, fail = 0;
const check = (name, cond, detail = '') => {
  total++;
  if (cond) { console.log(`  ok   ${name}`); return; }
  fail++;
  console.log(`  FAIL ${name}${detail ? '\n       ' + detail : ''}`);
  if (FAIL_FAST) { console.log(`FAIL ${name}`); process.exit(1); }
};

console.log('briefs upserts restamp scoring_version');

const raw = readFileSync(SRC, 'utf8');
const lineOf = (idx) => raw.slice(0, idx).split('\n').length;
// Lines that are not whole-line comments. Stripping /* */ blocks with a regex was tried and
// is wrong here: a `/*` inside a string literal swallows real code (it hid 4 of 15 statements).
const code = raw.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');

// ── The statements, as written ───────────────────────────────────────────────
// A literal that STARTS with INSERT, so a backtick quoted inside a comment cannot
// pair up with the wrong one.
const INSERT_RE = /`(\s*INSERT\s+(?:OR\s+\w+\s+)?INTO\s+briefs\b[^`]*)`/g;
const statements = [];
for (let m; (m = INSERT_RE.exec(raw));) statements.push({ sql: m[1], line: lineOf(m.index) });
const mentions = (code.match(/\bINTO\s+briefs\b/g) || []).length;
check(`every \`INTO briefs\` in the code is an extracted template literal (${statements.length} of ${mentions})`,
  statements.length > 0 && statements.length === mentions);
check('no extracted statement interpolates (${...}), so each runs exactly as written',
  statements.every((s) => !s.sql.includes('${')));

const parse = (s) => {
  const head = /INSERT\s+(?:OR\s+\w+\s+)?INTO\s+briefs\s*\(([^)]*)\)\s*VALUES\s*\(([^)]*)\)/i.exec(s.sql);
  if (!head) return { ...s, ok: false };
  const columns = head[1].split(',').map((c) => c.trim());
  const tokens = head[2].split(',').map((c) => c.trim());
  const upsert = /ON\s+CONFLICT\s*\(\s*id\s*\)\s*DO\s+UPDATE\s+SET/i.test(s.sql);
  return { ...s, ok: columns.length === tokens.length, columns, tokens, upsert,
    stamps: columns.includes('scoring_version'),
    sourceLiteral: (tokens[columns.indexOf('source')] || '').replace(/^'|'$/g, '') };
};
const parsed = statements.map(parse);
check('every statement has a column list and a VALUES list of the same length', parsed.every((p) => p.ok));

const stamping = parsed.filter((p) => p.ok && p.upsert && p.stamps);
const unstamped = parsed.filter((p) => p.ok && p.upsert && !p.stamps && /quality_score/.test(p.sql.split(/DO\s+UPDATE\s+SET/i)[1] || ''));
check(`the upserts that stamp on insert number ${EXPECTED_STAMPING_UPSERTS} (found ${stamping.length}); a new one is read before this count is raised`,
  stamping.length === EXPECTED_STAMPING_UPSERTS);
const sources = stamping.map((p) => p.sourceLiteral);
check('the KV sweep and the KV repair are among them', sources.includes('kv_sweep') && sources.includes('kv_repair'), `sources: ${JSON.stringify(sources)}`);

// ── The DDL, as written ──────────────────────────────────────────────────────
const take = (re) => (re.exec(raw) || [null, null])[1];
const ddl = {
  table: take(/`(\s*CREATE TABLE IF NOT EXISTS briefs \([^`]*\))`/),
  updatedAt: take(/`(ALTER TABLE briefs ADD COLUMN updated_at[^`]*)`/),
  scoringVersion: take(/`(ALTER TABLE briefs ADD COLUMN scoring_version[^`]*)`/),
  trigger: take(/`(CREATE TRIGGER IF NOT EXISTS briefs_set_updated_at[^`]*)`/),
};
for (const [k, v] of Object.entries(ddl)) check(`the briefs ${k} DDL is in the source`, typeof v === 'string' && v.length > 0);

function freshDb() {
  const db = new DatabaseSync(':memory:');
  for (const k of ['table', 'updatedAt', 'scoringVersion', 'trigger']) db.exec(ddl[k]);
  return db;
}
const binds = (p, v) => p.columns.filter((_, i) => p.tokens[i] === '?').map((c) => {
  if (!(c in v)) throw new Error(`no test value for bound column ${c}`);
  return v[c];
});
const FIRST = { id: 'game_live_nba_401', date: '2026-12-17', brief_type: 'game_live', sport: 'NBA', game_id: '401',
  brief_text: 'Phoenix and Detroit are level at halftime.', model: 'm', quality_score: 150, context_hash: 'h1',
  word_count: 7, source: 'cron', scoring_version: ERA_FIRST };
const REWRITE = { ...FIRST, brief_text: 'Phoenix held on to beat Detroit 117-114 in a game decided late.', quality_score: 190,
  context_hash: 'h2', word_count: 13, scoring_version: ERA_REWRITE };

// ── Each stamping upsert, run ────────────────────────────────────────────────
for (const p of stamping) {
  const label = `${p.sourceLiteral || 'bound source'} @ index.js:${p.line}`;
  if (!stamping.length) break;
  let db, before, after, error = null;
  try {
    db = freshDb();
    const st = db.prepare(p.sql);
    st.run(...binds(p, FIRST));
    db.exec(`UPDATE briefs SET created_at = '2026-12-17 10:00:00'`); // a known value to compare after the rewrite
    before = db.prepare('SELECT * FROM briefs WHERE id = ?').get(FIRST.id);
    st.run(...binds(p, REWRITE));
    after = db.prepare('SELECT * FROM briefs WHERE id = ?').get(FIRST.id);
  } catch (e) { error = e.message; }
  if (error) { check(`[${label}] runs on the real engine`, false, error); continue; }
  const rows = db.prepare('SELECT COUNT(*) AS n FROM briefs').get().n;
  check(`[${label}] first insert stamps era ${ERA_FIRST}`, before.scoring_version === ERA_FIRST, `got ${before.scoring_version}`);
  check(`[${label}] a first insert leaves updated_at NULL (the done read needs COALESCE(updated_at, created_at))`, before.updated_at === null, `got ${before.updated_at}`);
  check(`[${label}] the rewrite hits the same row`, rows === 1, `rows ${rows}`);
  check(`[${label}] the rewrite changes the prose`, after.brief_text === REWRITE.brief_text);
  check(`[${label}] the rewrite changes the score`, after.quality_score === REWRITE.quality_score, `got ${after.quality_score}`);
  check(`[${label}] THE REWRITE RESTAMPS scoring_version (${ERA_FIRST} -> ${ERA_REWRITE})`, after.scoring_version === ERA_REWRITE, `got ${after.scoring_version}`);
  check(`[${label}] created_at keeps its first value`, after.created_at === '2026-12-17 10:00:00', `got ${after.created_at}`);
  check(`[${label}] a prose rewrite moves updated_at`, after.updated_at !== null, `got ${after.updated_at}`);
}

console.log(`\ncoverage: extracted ${statements.length} briefs INSERT statements, ${parsed.filter((p) => p.upsert).length} are upserts, ${stamping.length} stamp on insert and were each run; ${unstamped.length} upsert(s) rewrite quality_score and never stamp (ask A0d, not asserted here).`);
if (fail) { console.log(`\n${fail} of ${total} failed`); process.exit(1); }
console.log(`\nok ${total} assertions`);
console.log('PASS: every briefs upsert that stamps scoring_version on insert restamps it on rewrite.');
