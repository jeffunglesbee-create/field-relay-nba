#!/usr/bin/env node
// Rule 90 for scripts/check-fill-spend.mjs. Each mutation is a plausible way the fill's spend record could stop
// keeping a re-bought pair's earlier purchase, or stop reaching the watches; every one must turn the check red.
//
// S1 is the real defect: the reader pointed back at the ledger, whose row a re-buy replaces. It is the mutation
// the check was written against, and it must be caught by an assertion on the sum (20 where 40 was spent), not by a crash.
//
// Anchor discipline as in mutate-odds-matcher.mjs: exactly-one-match asserted, the replacement confirmed on disk,
// `git checkout --` to restore from the index. A NOT CAUGHT with nothing mutated is worse than no test.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';

const CI    = 'scripts/lib/ci-spend.mjs';
const SPEND = 'scripts/lib/fill-spend.mjs';
const FILL  = 'scripts/targeted-odds-fill.mjs';
const INDEX = 'src/index.js';
const BACKFILL = 'scripts/backfill-fill-spend.mjs';
const CHECK = ['scripts/check-fill-spend.mjs'];
const BCHECK = ['scripts/check-backfill-fill-spend.mjs'];
const sh = (c, a) => execFileSync(c, a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

// `git checkout --` restores from the INDEX, so the index must hold a good copy: staged-but-uncommitted is fine, an unstaged edit is not.
for (const f of [CI, SPEND, FILL, INDEX, BACKFILL]) {
  if (spawnSync('git', ['diff', '--quiet', '--', f]).status !== 0) {
    console.error(`FAIL — ${f} has unstaged changes; restore would lose them. Stage or revert first.`);
    process.exit(1);
  }
  if (!sh('git', ['ls-files', '--', f]).trim()) {
    console.error(`FAIL — ${f} is untracked; there is nothing to restore it from. \`git add\` it first.`);
    process.exit(1);
  }
}
for (const c of [CHECK, BCHECK]) {
  if (spawnSync('node', c, { stdio: 'ignore' }).status !== 0) {
    console.error(`FAIL — ${c.join(' ')} is already red on clean source. Fix that first.`);
    process.exit(1);
  }
}
console.log(`baseline: ${CHECK.join(' ')} and ${BCHECK.join(' ')} pass on clean source\n`);

const RECORD = '  if (APPLY) await recordSpend(p);\n';
const MUTATIONS = [
  { file: CI, name: 'S1  the watches read the ledger again (the 2026-12-06 defect)',
    anchor: "    sql: `SELECT spent_at AS completed_at, credits AS credits_used FROM ${SPEND_TABLE} WHERE spent_at >= ?` },\n",
    replace: "    sql: 'SELECT measured_at AS completed_at, credits_spent AS credits_used FROM odds_fill_dead_pairs WHERE measured_at >= ?' },\n",
    catches: 'a re-bought pair keeps one row: the window holding both purchases sums 20 where 40 was spent' },

  { file: FILL, name: 'S2  the fill stops recording a spend row',
    anchor: RECORD, replace: '',
    catches: 'a billed call is on no record: the next window under-counts, a false breach' },

  { file: FILL, name: 'S3  the spend is recorded before the vendor has answered',
    anchor: `  const res = await fetch(url);\n  spent += PER_CALL_COST;\n${RECORD}`,
    replace: `${RECORD}  const res = await fetch(url);\n  spent += PER_CALL_COST;\n`,
    catches: 'a network error that bills nothing would still be recorded as spend' },

  { file: FILL, name: 'S4  only an answer that is ok is recorded',
    anchor: RECORD, replace: '  if (APPLY && res.ok) await recordSpend(p);\n',
    catches: 'an HTTP error is billed too (spent += PER_CALL_COST is unconditional), so it must be recorded too' },

  { file: SPEND, name: 'S5  the spend INSERT replaces',
    anchor: 'INSERT INTO odds_fill_spend', replace: 'INSERT OR REPLACE INTO odds_fill_spend',
    catches: 'one unique key away from the ledger\'s defect' },

  { file: SPEND, name: 'S6  the spend table is keyed by pair',
    anchor: '     source TEXT NOT NULL)`;', replace: '     source TEXT NOT NULL, UNIQUE (sport, date))`;',
    catches: 'the second purchase of a pair is refused, or replaces it, and the first leaves the record' },

  { file: FILL, name: 'S7  the call is recorded at one credit',
    anchor: 'spendParams(p.sport, p.date, PER_CALL_COST,', replace: 'spendParams(p.sport, p.date, 1,',
    catches: 'the record no longer equals the run\'s own `credits spent`' },

  { file: INDEX, name: 'S8  the relay stops allowing the table',
    anchor: "                'odds_fill_spend',\n", replace: '',
    catches: 'every read and write 403s on a runner: the DDL dies and the watches read ci-unreadable' },

  { file: FILL, name: 'S9  a missing spend row no longer turns the run red',
    anchor: '  process.exitCode = 1;\n', replace: '',
    catches: 'the hole in the record is visible only to a reader who reconciles the log by hand' },

  { file: FILL, name: 'S10 a failed spend write is not counted',
    anchor: '    spendFailed++;\n', replace: '',
    catches: 'the reconciliation cannot say how many were lost' },

  { file: FILL, name: 'S11 the spend table is no longer created (the line is commented out)',
    anchor: 'await d1(SPEND_DDL, [], { write: true });', replace: '// await d1(SPEND_DDL, [], { write: true });',
    catches: 'a pin that matches commented-out code would still pass; this one reads code' },

  { file: FILL, name: 'S12 a failed write is counted as recorded',
    anchor: '    spendFailed++;\n', replace: '    spendFailed++; spendRecorded++;\n',
    catches: 'the run balances against credits spent while a row is missing' },

  { file: SPEND, name: 'S13 a row of zero credits is accepted',
    anchor: 'credits <= 0', replace: 'credits < 0',
    catches: 'a spend of nothing is a row that explains nothing' },

  { file: SPEND, name: 'S14 the sport is stored as the caller wrote it',
    anchor: 'sport.trim().toLowerCase()', replace: 'sport.trim()',
    catches: 'the watches and the ledger key on lower case; "Bundesliga" and "bundesliga" would be two sports' },

  { file: CI, name: 'S15 the reader returns the wrong column as the credits',
    anchor: 'credits AS credits_used FROM ${SPEND_TABLE}', replace: 'id AS credits_used FROM ${SPEND_TABLE}',
    catches: 'a column that exists and is not the spend: a number that is not the credits' },

  // The backfill (scripts/backfill-fill-spend.mjs) writes production state once, so it is held to the same standard.
  { file: BACKFILL, check: BCHECK, name: 'BF1 a log whose pair lines do not match its pairs attempted is accepted',
    anchor: '  else if (pairs.length !== attempted) out.why', replace: '  else if (false) out.why',
    catches: 'a log read short rebuilds fewer calls than were billed, and the window under-counts again' },

  { file: BACKFILL, check: BCHECK, name: 'BF2 a cost per call that is not 20 is accepted',
    anchor: '  else if (credits / attempted !== CALL_COST) out.why', replace: '  else if (false) out.why',
    catches: 'a misread log writes rows at a price nobody charged' },

  { file: BACKFILL, check: BCHECK, name: 'BF3 a dry run is counted as a spend',
    anchor: '  if (!/^mode: \\*\\*\\* APPLY/m.test(t)) return null;\n', replace: '',
    catches: 'a run that spent nothing becomes credits on the record' },

  { file: BACKFILL, check: BCHECK, name: 'BF4 a run after the writer went live is rebuilt too',
    anchor: 'if (!l.balanced || Date.parse(l.start) >= Date.parse(cutoff)) continue;', replace: 'if (!l.balanced) continue;',
    catches: 'a run the fill recorded itself is counted twice' },

  { file: BACKFILL, check: BCHECK, name: 'BF5 a row already in the table is inserted again',
    anchor: '    if (n > (have.get(k) || 0)) toInsert.push(r);', replace: '    toInsert.push(r);',
    catches: 'a second run doubles the record: a false waste of headroom' },

  { file: BACKFILL, check: BCHECK, name: 'BF6 a table that holds more than the logs list is added to',
    anchor: "  for (const [k, n] of have) if (n > (want.get(k) || 0)) surplus.push(", replace: "  for (const [k, n] of have) if (false) surplus.push(",
    catches: 'a table that is already wrong is built on instead of refused' },

  { file: BACKFILL, check: BCHECK, name: 'BF7 the read-back is not compared with the logs',
    anchor: '  const ok = n === wantN && c === wantC;', replace: '  const ok = true;',
    catches: 'inserts that never landed read as a success' },

  { file: BACKFILL, check: BCHECK, name: 'BF8 any read error is taken for a table that does not exist yet',
    anchor: '    if (/no such table/i.test(String(e && e.message))) return [];\n    throw e;', replace: '    return [];',
    catches: 'a 403 on an unlisted table reads as an empty table and the backfill writes into the dark' },

  { file: BACKFILL, check: BCHECK, name: 'BF9 a row is not tagged with the log it came from',
    anchor: 'source: `log:${l.file}`', replace: 'source: l.file',
    catches: 'the idempotence key and the read-back both look for the log: prefix' },

  { file: BACKFILL, check: BCHECK, name: 'BF10 a call is placed at the day it asked about, not when it was made',
    anchor: 'spent_at: l.start,', replace: 'spent_at: p.date,',
    catches: 'a purchase for a September date lands in September: the window it was spent in loses it' },
];

let caught = 0;
for (const mut of MUTATIONS) {
  const file = mut.file;
  const original = fs.readFileSync(file, 'utf8');
  const hits = original.split(mut.anchor).length - 1;
  if (hits !== 1) {
    console.log(`FAIL       ${mut.name}\n            anchor matched ${hits} times, expected 1 — NOTHING MUTATED.`);
    continue;
  }
  fs.writeFileSync(file, original.replace(mut.anchor, () => mut.replace));
  if (fs.readFileSync(file, 'utf8') === original) {
    console.log(`FAIL       ${mut.name}\n            file unchanged after write — NOTHING MUTATED.`);
    sh('git', ['checkout', '--', file]);
    continue;
  }
  const r = spawnSync('node', mut.check || CHECK, { encoding: 'utf8' });
  const red = r.status !== 0;
  sh('git', ['checkout', '--', file]);
  console.log(`${red ? 'CAUGHT    ' : 'NOT CAUGHT'} ${mut.name}`);
  console.log(`            (${mut.catches})`);
  if (red) caught++;
}

console.log(`\n${caught} of ${MUTATIONS.length} mutations caught.`);
console.log(`COVERAGE: ${MUTATIONS.length} mutations over ${[...new Set(MUTATIONS.map((m) => m.file))].length} files (${[...new Set(MUTATIONS.map((m) => m.file))].join(', ')}).`);
console.log(`Offline only — no mutation here exercises the live D1, the relay, or a vendor call.`);
process.exit(caught === MUTATIONS.length ? 0 : 1);
