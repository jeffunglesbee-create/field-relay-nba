#!/usr/bin/env node
// Every briefs writer that writes a score writes the stamp that names the scorer, and a rewrite rewrites it.
// CC-CMD-2026-08-23-finality-dimension, follow-up 2026-12-17, asks A0c and A0d; the stamp itself is
// CC-CMD-2026-08-13-stamp-scoring-version-on-write (relay docs/).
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
// ASK A0d widened it from the three upserts to EVERY writer of quality_score. The classification is read off the
// SQL, not kept as a list: an INSERT whose quality_score token is a bound `?` writes a score and must also write
// scoring_version; an INSERT whose token is a literal NULL or 0 writes none (the pre-game rows, scored later by an
// UPDATE or the /archive/brief upsert; the debrief row, whose text is a JSON blob no scorer read) and must NOT stamp,
// because a stamp there would assert a scoring that did not happen (TASK 0 of the stamp-on-write CC-CMD). An UPDATE
// that sets quality_score must set scoring_version in the same statement. Each is run on the engine. Two limits, said
// here and not in the reader's head: the engine run proves the SQL, not the value bound to it, so the check also reads
// each writer's `.bind(` arguments for CURRENT_SCORING_ERA (a text check, and it is only that); and a stamp is a claim
// about the scorer, so the /archive/brief upsert binds it only for a score this relay computed.
//
// COVERAGE, printed with the result (Rule 91): how many of the file's briefs INSERT and UPDATE statements were
// extracted, how many write a score, and how many do not and why. Counts are asserted, so a new writer is read first.
//
// Flags (used by scripts/mutate-briefs-upsert-restamps-scoring-version.mjs, which runs
// this against broken copies): --source <index.js>  --fail-fast. Default is src/index.js.

import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const argv = process.argv.slice(2);
const flag = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const FAIL_FAST = argv.includes('--fail-fast');
const SRC = flag('--source') || 'src/index.js';

// Raising one of these is the act of reading the new writer. EXPECTED_STAMPING_UPSERTS: kv_sweep, kv_repair, the queue
// consumer, the slate cron, /archive/brief. EXPECTED_SCORE_INSERTS adds kv_capture, the four backfill inserts and the
// insert /archive/brief uses for a post without the relay secret (2026-12-29, DO NOTHING).
// EXPECTED_EXEMPT: the mlb_series_result insert (no score column), two pre_game inserts and the slate repair (a literal
// NULL), the debrief insert (a literal 0).
const EXPECTED_STAMPING_UPSERTS = 5;
const EXPECTED_SCORE_INSERTS = 11;
const EXPECTED_EXEMPT = 5;
const EXPECTED_SCORE_UPDATES = 3;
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

console.log('briefs score writers stamp scoring_version');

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
for (let m; (m = INSERT_RE.exec(raw));) statements.push({ sql: m[1], line: lineOf(m.index), end: m.index + m[0].length });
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

const where = (p) => `${p.sourceLiteral || 'bound source'} @ index.js:${p.line}`;
// The arguments of the .bind( that follows a statement literal, up to its .run().
const bindText = (st) => { const rest = raw.slice(st.end); const i = rest.indexOf('.run()'); return i < 0 ? '' : rest.slice(0, i); };
const qsToken = (p) => p.tokens[p.columns.indexOf('quality_score')];
const scoreInserts = parsed.filter((p) => p.ok && p.columns.includes('quality_score') && qsToken(p) === '?');
const exempt = parsed.filter((p) => p.ok && !scoreInserts.includes(p));
check(`the INSERTs that write a bound score number ${EXPECTED_SCORE_INSERTS} (found ${scoreInserts.length}); a new one is read before this count is raised`,
  scoreInserts.length === EXPECTED_SCORE_INSERTS);
const noStamp = scoreInserts.filter((p) => !p.stamps);
check('EVERY INSERT that writes a bound score also writes scoring_version', noStamp.length === 0, `unstamped: ${noStamp.map(where).join(', ')}`);
check(`the INSERTs that write no score number ${EXPECTED_EXEMPT} (found ${exempt.length}); a new one is read before this count is raised`, exempt.length === EXPECTED_EXEMPT);
const badExempt = exempt.filter((p) => p.columns.includes('quality_score') && !['NULL', '0'].includes(qsToken(p)));
check('an INSERT that writes no bound score writes only a literal NULL or 0, never a hard-coded score', badExempt.length === 0, badExempt.map(where).join(', '));
const exemptStamped = exempt.filter((p) => p.stamps);
check('an INSERT that writes no score does not stamp (a stamp there would assert a scoring that did not happen)', exemptStamped.length === 0, exemptStamped.map(where).join(', '));
const unbound = scoreInserts.filter((p) => p.stamps && !/\bCURRENT_SCORING_ERA\b/.test(bindText(p)));
check('every stamping INSERT binds CURRENT_SCORING_ERA, not a literal (a text check on its .bind( arguments)', unbound.length === 0, unbound.map(where).join(', '));
const coalescing = scoreInserts.filter((p) => /COALESCE\(\s*excluded\.quality_score/.test(p.sql));
const unguarded = coalescing.filter((p) => !/\?\s*CURRENT_SCORING_ERA\s*:\s*null/.test(bindText(p)));
check(`an upsert that keeps an old score when none is supplied (${coalescing.length}) binds the stamp only for a score this relay computed`, coalescing.length === 1 && unguarded.length === 0, unguarded.map(where).join(', '));
// The guard is a variable, so a guard that is never set from the scorer's result would stamp nothing (or, set to true, stamp an unscored row).
for (const p of coalescing) {
  const flag = (/(\w+)\s*\?\s*CURRENT_SCORING_ERA\s*:\s*null/.exec(bindText(p)) || [])[1];
  const sets = flag ? [...raw.matchAll(new RegExp(`\\b${flag}\\s*=(?!=)\\s*([^;]*);`, 'g'))].map((m) => m[1].trim()).filter((rhs) => rhs !== 'false') : [];
  check(`[${where(p)}] the stamp guard (${flag}) is set from the score this relay computed (found: ${sets.join(' | ') || 'none'})`, sets.length > 0 && sets.every((rhs) => /\bfinalScore\b/.test(rhs)));
}

const stamping = parsed.filter((p) => p.ok && p.upsert && p.stamps);
check(`the upserts that stamp on insert number ${EXPECTED_STAMPING_UPSERTS} (found ${stamping.length}); a new one is read before this count is raised`,
  stamping.length === EXPECTED_STAMPING_UPSERTS);
const sources = stamping.map((p) => p.sourceLiteral);
check('the KV sweep, the KV repair and the slate cron are among them', ['kv_sweep', 'kv_repair', 'cron'].every((x) => sources.includes(x)), `sources: ${JSON.stringify(sources)}`);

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
  let db, before, after, noScoreRow = null, suppliedRow = null, error = null;
  const keepsOldScore = /COALESCE\(\s*excluded\.quality_score/.test(p.sql);
  try {
    db = freshDb();
    const st = db.prepare(p.sql);
    st.run(...binds(p, FIRST));
    db.exec(`UPDATE briefs SET created_at = '2026-12-17 10:00:00'`); // a known value to compare after the rewrite
    before = db.prepare('SELECT * FROM briefs WHERE id = ?').get(FIRST.id);
    st.run(...binds(p, REWRITE));
    after = db.prepare('SELECT * FROM briefs WHERE id = ?').get(FIRST.id);
    if (keepsOldScore) {
      // The text is rewritten but the scorer produced nothing: the old score stays, and so must the stamp that names its scorer.
      st.run(...binds(p, { ...REWRITE, brief_text: 'A third text, which the relay failed to score at all.', quality_score: null, scoring_version: null }));
      noScoreRow = db.prepare('SELECT * FROM briefs WHERE id = ?').get(FIRST.id);
      // A caller supplied a score no scorer here produced: it is stored, with no stamp (the scorer is unknown).
      st.run(...binds(p, { ...REWRITE, brief_text: 'A fourth text, carrying a score the caller computed.', quality_score: 55, scoring_version: null }));
      suppliedRow = db.prepare('SELECT * FROM briefs WHERE id = ?').get(FIRST.id);
    }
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
  if (keepsOldScore) {
    check(`[${label}] a rewrite with NO new score keeps the old score`, noScoreRow.quality_score === REWRITE.quality_score, `got ${noScoreRow.quality_score}`);
    check(`[${label}] a rewrite with NO new score keeps the stamp that names the old score's scorer`, noScoreRow.scoring_version === ERA_REWRITE, `got ${noScoreRow.scoring_version}`);
    check(`[${label}] a score the caller supplied is stored with NO stamp`, suppliedRow.quality_score === 55 && suppliedRow.scoring_version === null, `got ${suppliedRow.quality_score} / ${suppliedRow.scoring_version}`);
  }
}

// ── Each score INSERT that does not upsert (the kv_capture, the four backfill inserts and the unsigned post), run ──
for (const p of scoreInserts.filter((q) => !q.upsert && q.stamps)) {
  const label = where(p);
  let row = null, error = null;
  try {
    const db = freshDb();
    db.prepare(p.sql).run(...binds(p, FIRST));
    row = db.prepare('SELECT * FROM briefs WHERE id = ?').get(FIRST.id);
  } catch (e) { error = e.message; }
  if (error) { check(`[${label}] runs on the real engine`, false, error); continue; }
  check(`[${label}] a first insert stores the score and stamps era ${ERA_FIRST}`, row.quality_score === FIRST.quality_score && row.scoring_version === ERA_FIRST, `got ${row.quality_score} / ${row.scoring_version}`);
}

// ── Each UPDATE that sets quality_score (the score-fill and the two rescore routes), run ──
const UPDATE_RE = /`(\s*UPDATE\s+briefs\s+SET\b[^`]*)`/g;
const updates = [];
for (let m; (m = UPDATE_RE.exec(raw));) updates.push({ sql: m[1], line: lineOf(m.index), end: m.index + m[0].length });
const updateMentions = (code.match(/\bUPDATE\s+briefs\b/g) || []).length;
const triggerMentions = ((ddl.trigger || '').match(/\bUPDATE\s+briefs\b/g) || []).length;
check(`every \`UPDATE briefs\` in the code is an extracted template literal or sits inside the updated_at trigger (${updates.length} + ${triggerMentions} of ${updateMentions})`,
  updates.length > 0 && updates.length + triggerMentions === updateMentions);
const scoreUpdates = updates.filter((u) => /\bquality_score\s*=/.test(u.sql));
check(`the UPDATEs that set quality_score number ${EXPECTED_SCORE_UPDATES} (found ${scoreUpdates.length}); a new one is read before this count is raised`, scoreUpdates.length === EXPECTED_SCORE_UPDATES);
for (const u of scoreUpdates) {
  const label = `UPDATE @ index.js:${u.line}`;
  const setCols = [...u.sql.matchAll(/(\w+)\s*=\s*\?/g)].map((m) => m[1]);
  check(`[${label}] sets scoring_version in the same statement that sets quality_score`, setCols.includes('scoring_version') && setCols.includes('quality_score') && setCols.includes('id'), `bound: ${setCols.join(', ')}`);
  check(`[${label}] binds CURRENT_SCORING_ERA, not a literal (a text check on its .bind( arguments)`, /\bCURRENT_SCORING_ERA\b/.test(bindText(u)));
  const vals = { quality_score: 190, scoring_version: ERA_REWRITE, id: FIRST.id };
  const starts = [['a scored row', FIRST.quality_score, ERA_FIRST], ['an unscored, unstamped row (a pre_game row)', null, null]];
  for (const [what, qs0, sv0] of starts) {
    let before = null, after = null, error = null;
    try {
      const db = freshDb();
      db.prepare('INSERT INTO briefs (id, date, brief_type, brief_text, quality_score, scoring_version) VALUES (?, ?, ?, ?, ?, ?)')
        .run(FIRST.id, FIRST.date, FIRST.brief_type, FIRST.brief_text, qs0, sv0);
      db.exec(`UPDATE briefs SET created_at = '2026-12-17 10:00:00'`);
      before = db.prepare('SELECT * FROM briefs WHERE id = ?').get(FIRST.id);
      db.prepare(u.sql).run(...setCols.map((c) => { if (!(c in vals)) throw new Error(`no test value for bound column ${c}`); return vals[c]; }));
      after = db.prepare('SELECT * FROM briefs WHERE id = ?').get(FIRST.id);
    } catch (e) { error = e.message; }
    if (error) { check(`[${label}] runs on the real engine against ${what}`, false, error); continue; }
    check(`[${label}] against ${what}: the score is written and the stamp names its scorer (${sv0 ?? 'NULL'} -> ${ERA_REWRITE})`,
      after.quality_score === 190 && after.scoring_version === ERA_REWRITE, `got ${after.quality_score} / ${after.scoring_version}`);
    check(`[${label}] against ${what}: a score-only write moves neither created_at nor updated_at (so a historical score write leaves no date)`,
      after.created_at === before.created_at && after.updated_at === before.updated_at, `updated_at ${before.updated_at} -> ${after.updated_at}`);
  }
}

const why = (p) => (!p.columns.includes('quality_score') ? 'no score column' : `literal ${qsToken(p)}`);
const tally = (xs) => { const o = {}; for (const x of xs) o[x] = (o[x] || 0) + 1; return Object.entries(o).map(([k, v]) => `${v} ${k}`).join(', '); };
console.log(`\ncoverage: extracted ${statements.length} briefs INSERT statements and ${updates.length} UPDATE statements. ${scoreInserts.length} INSERTs write a bound score and ${scoreInserts.filter((p) => p.stamps).length} stamp it (${stamping.length} upserts were run as a rewrite, ${scoreInserts.filter((p) => !p.upsert && p.stamps).length} inserts as a first write); ${exempt.length} write no score and do not stamp (${tally(exempt.map(why))}); ${scoreUpdates.length} UPDATEs set quality_score and ${scoreUpdates.filter((u) => /scoring_version\s*=\s*\?/.test(u.sql)).length} set scoring_version, each run on a scored and an unscored row.`);
if (fail) { console.log(`\n${fail} of ${total} failed`); process.exit(1); }
console.log(`\nok ${total} assertions`);
console.log('PASS: every briefs writer that writes a score stamps scoring_version, and a rewrite restamps it.');
