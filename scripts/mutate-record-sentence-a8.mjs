#!/usr/bin/env node
// Mutation harness for scripts/check-record-sentence-a8.mjs (CLAUDE.md Rule 90, MUTATE-FIRST-A): one mutant per branch of ask A8 part (i) -- the NBA
// game line's other split (src/game-line.js) and the universal RECORDS style rule (src/journalism-quality.js). Each mutant is a broken copy of one file
// written to a temp directory (the tracked files are never written) and run through the check with --line / --quality; it must turn the check red. The
// harness distrusts itself first: every anchor must occur exactly once in its file, every mutant must differ from the source, and the unmodified copies
// and a comment-only copy must pass with at least MIN_ASSERTIONS assertions. NOT CAUGHT, or an anchor that is not unique, is a failure of the harness.
//
// EQUIVALENT (not mutated, with the reason): the default of `bothSplits = false` in recordSummary's signature (recordSummary is not exported and its
// only two callers pass the argument explicitly, so the default is never read); the comment above `const other`; the order of `conf` after the other
// split (no scoreboard served a `vsconf` record for the NBA on 2026-12-21; the NHL-style conf label is covered by the unchanged golden check).
//
// Usage: node scripts/mutate-record-sentence-a8.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CHECK = path.join(root, 'scripts', 'check-record-sentence-a8.mjs');
const FILES = { l: 'src/game-line.js', f: 'src/game-facts.js', q: 'src/journalism-quality.js' };
const src = Object.fromEntries(Object.entries(FILES).map(([k, f]) => [k, fs.readFileSync(path.join(root, f), 'utf8')]));
const MIN_ASSERTIONS = 46;

const M = (file, name, anchor, replacement) => ({ file, name, anchor, replacement });
const RULE_HEAD = "  '- RECORDS: state a team\\'s record plainly, as a fact. ";
const MUTANTS = [
  // the NBA line
  M('l', 'every league gets both splits', `const bothSplits = league === 'NBA';`, `const bothSplits = true;`),
  M('l', 'no league gets both splits', `const bothSplits = league === 'NBA';`, `const bothSplits = false;`),
  M('l', 'any league whose label holds NBA (the WNBA) gets both splits', `const bothSplits = league === 'NBA';`, `const bothSplits = String(league).includes('NBA');`),
  M('l', 'the away label does not ask for the other split', `recordSummary(first, soccer, bothSplits)`, `recordSummary(first, soccer)`),
  M('l', 'the home label does not ask for the other split', `recordSummary(second, !soccer, bothSplits)`, `recordSummary(second, !soccer)`),
  M('l', 'the other split is the same split as the own one', `const other = bothSplits ? ((isHome ? recs.road : recs.home) || '') : '';`, `const other = bothSplits ? split : '';`),
  M('l', 'the home team is given its home record twice (the sides of the choice are swapped)', `const other = bothSplits ? ((isHome ? recs.road : recs.home) || '') : '';`, `const other = bothSplits ? ((isHome ? recs.home : recs.road) || '') : '';`),
  M('l', 'the other split is labelled as the own one', "if (other) parts.push(`${other} ${isHome ? 'road' : 'home'}`);", "if (other) parts.push(`${other} ${isHome ? 'home' : 'road'}`);"),
  M('l', 'the other split is always called road', "if (other) parts.push(`${other} ${isHome ? 'road' : 'home'}`);", "if (other) parts.push(`${other} road`);"),
  M('l', 'the other split is never written', "  if (other) parts.push(`${other} ${isHome ? 'road' : 'home'}`);\n", ''),
  M('l', 'the other split comes before the own one', "  if (split) parts.push(`${split} ${isHome ? 'home' : 'road'}`);\n  if (other) parts.push(`${other} ${isHome ? 'road' : 'home'}`);\n", "  if (other) parts.push(`${other} ${isHome ? 'road' : 'home'}`);\n  if (split) parts.push(`${split} ${isHome ? 'home' : 'road'}`);\n"),
  M('l', 'the other split comes before the season record', "  if (total) parts.push(`${total} season`);\n  if (split) parts.push(`${split} ${isHome ? 'home' : 'road'}`);\n  if (other)", "  if (split) parts.push(`${split} ${isHome ? 'home' : 'road'}`);\n  if (total) parts.push(`${total} season`);\n  if (other)"),
  M('f', 'the home and road splits are not read under their CFB-style names', "home: record('home', 'homerecord'),\n      road: record('road', 'awayrecord'),", "home: record('home'),\n      road: record('road'),"),
  M('l', 'a missing other split is written as a placeholder', "  if (other) parts.push(", "  if (bothSplits) parts.push(`${other || '-'} ${isHome ? 'road' : 'home'}`); if (false) parts.push("),
  // the style rule
  M('q', 'the rule is gone', RULE_HEAD, `  // (rule removed)\n  '- STYLE: ZZZ `),
  M('q', 'the rule is scoped to basketball only', `  '- CITE GOLF ANALYTICS:':     'golf',\n};`, `  '- CITE GOLF ANALYTICS:':     'golf',\n  '- RECORDS:':                 'basketball',\n};`),
  M('q', 'the rule is scoped to hockey only', `  '- CITE GOLF ANALYTICS:':     'golf',\n};`, `  '- CITE GOLF ANALYTICS:':     'golf',\n  '- RECORDS:':                 'hockey',\n};`),
  M('q', 'the rule carries a numeral (an exemplar with a figure)', `a team\\'s record plainly, as a fact.`, `a team\\'s record (6-7 at home) plainly, as a fact.`),
  M('q', 'the rule carries a quoted sentence', `Do not attach a concession ("despite", "even with", "in spite of") to a record`, `Do not attach a concession ("despite", "even with", "in spite of"; "fell to a record despite it") to a record`),
  M('q', 'the rule drops the plain-statement instruction', `state a team\\'s record plainly, as a fact. Do not attach`, `Do not attach`),
  M('q', 'the rule drops "even with"', `("despite", "even with", "in spite of")`, `("despite", "in spite of")`),
  M('q', 'the rule drops "in spite of"', `("despite", "even with", "in spite of")`, `("despite", "even with")`),
  M('q', 'the rule drops "despite" from the concession list', `("despite", "even with", "in spite of")`, `("even with", "in spite of")`),
  M('q', 'the rule drops the two-halves condition', `unless the Game data line gives both halves of the comparison it makes`, `unless it seems apt`),
  M('q', 'the rule says only one half is needed', `unless the Game data line gives both halves of the comparison it makes`, `unless the Game data line gives one half of the comparison it makes`),
  M('q', 'the rule drops the home-against-road comparison', `a home record set against the same team\\'s road record, or a team\\'s record against its opponent\\'s.`, `a team\\'s record against its opponent\\'s.`),
  M('q', 'the rule drops the team-against-opponent comparison', `a home record set against the same team\\'s road record, or a team\\'s record against its opponent\\'s.`, `a home record set against the same team\\'s road record.`),
  M('q', 'the rule drops the sentence about a losing record and a loss', ` A record with more losses than wins is never what a loss happened "despite".`, ``),
  M('q', 'the rule drops what to do with one half', ` When only one half is given, state the record and stop.`, ``),
  M('q', 'the rule names a different tag (a typo in the leading tag)', `  '- RECORDS: state a team`, `  '- RECORD: state a team`),
];

const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mutate-record-sentence-a8-')));
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));
function runWith(files) {
  // the line imports ./game-facts.js, so its copy sits beside the mutant under that name
  const f = { l: path.join(TMP, 'game-line.mutant.js'), f: path.join(TMP, 'game-facts.js'), q: path.join(TMP, 'quality.mutant.js') };
  fs.writeFileSync(path.join(TMP, 'package.json'), '{"type":"module"}\n');
  for (const k of Object.keys(f)) fs.writeFileSync(f[k], files[k]);
  const r = spawnSync(process.execPath, [CHECK, '--line', f.l, '--quality', f.q, '--fail-fast'], { cwd: root, encoding: 'utf8', timeout: 120000 });
  return { status: r.status, out: `${r.stdout}${r.stderr}`, timedOut: r.error !== undefined && r.error.code === 'ETIMEDOUT' };
}
let bad = 0; const problems = [];
const clean = runWith(src);
const m = /^ok (\d+) assertions/m.exec(clean.out);
if (clean.status !== 0 || m === null || Number(m[1]) < MIN_ASSERTIONS) { bad++; problems.push(`CONTROL unmodified copies did not pass with at least ${MIN_ASSERTIONS} assertions: ${clean.out.slice(0, 400)}`); }
const comment = runWith({ l: `${src.l}\n// harmless\n`, f: `${src.f}\n// harmless\n`, q: `${src.q}\n// harmless\n` });
if (comment.status !== 0) { bad++; problems.push('CONTROL a comment-only change turned the check red'); }

let caught = 0;
for (const mu of MUTANTS) {
  const text = src[mu.file];
  const count = text.split(mu.anchor).length - 1;
  if (count !== 1) { console.error(`ANCHOR for "${mu.name}" occurs ${count} times in ${FILES[mu.file]}, not once`); process.exit(2); }
  const at = text.indexOf(mu.anchor);
  const mutated = text.slice(0, at) + mu.replacement + text.slice(at + mu.anchor.length);
  if (mutated === text) { console.error(`mutant "${mu.name}" did not change the text`); process.exit(2); }
  const r = runWith({ ...src, [mu.file]: mutated });
  const failed = (/^\s*FAIL\s+(.*)$/m.exec(r.out) || [])[1] || (r.timedOut ? 'TIMED OUT' : (/(?:Syntax)?Error[^\n]*/.exec(r.out) || [''])[0]);
  if (r.status !== 0 && !r.timedOut) { caught++; console.log(`CAUGHT   ${mu.name}\n           by: ${failed.slice(0, 130)}`); }
  else { bad++; problems.push(`NOT CAUGHT ${mu.name}`); console.log(`NOT CAUGHT ${mu.name}`); }
}
console.log(`\n${caught} of ${MUTANTS.length} mutations caught; controls ${bad === 0 ? 'ok' : 'see below'}; ${MIN_ASSERTIONS} assertions required of the clean copy`);
if (bad) { console.log(problems.join('\n')); process.exit(1); }
