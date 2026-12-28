#!/usr/bin/env node
// Mutation harness for scripts/check-claim-arithmetic-a9.mjs (CLAUDE.md Rule 90, MUTATE-FIRST-A): one mutant per
// rule of ask A9 and per guard around it. Each mutant is a broken copy of src/journalism-quality.js or CONTRACTS.md
// written to a temp directory -- the tracked files are never written -- and run through the check with
// --quality / --contracts; it must turn the check red. The harness distrusts itself first: every anchor must occur
// exactly once in its file, every mutant must differ from the source, and the unmodified copies and a comment-only
// copy must pass with at least MIN_ASSERTIONS assertions. NOT CAUGHT, or an anchor that is not unique, is a failure
// of the harness, not a pass.
//
// EQUIVALENT (not mutated, with the reason): the doc comments; the order in which `quarterClaims` lists the pairs it
// bound (the judgement is `some`, order-free); the `counts` keys beyond the ones the hit reads (diagnostic only);
// `e` in the `[s, e]` sentence span (the same span either way); the `NEAR_LEAD` upper bound's exact value between
// two figures the corpus never separates (the mutants below move it far enough to matter, not by one).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const MIN_ASSERTIONS = 138;
const dir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(dir, '..');
const CHECK = path.join(dir, 'check-claim-arithmetic-a9.mjs');
const FILES = { q: 'src/journalism-quality.js', c: 'CONTRACTS.md' };
const src = Object.fromEntries(Object.entries(FILES).map(([k, f]) => [k, fs.readFileSync(path.join(root, f), 'utf8')]));

const PHRASE = `const QUARTER_PHRASE = /\\b(?:through|after)\\s+(?:the\\s+)?(?:first\\s+)?(one|two|three|four|five|six|[1-6])\\s+quarters\\b/gi;`;
const CLAUSE = `const CLAUSE_BREAK = /[;—–]|(?:,|\\s)\\s*(?:as|while|but|though|although|despite|whereas|before|which|who|with|and)\\b/i;`;
const RCLAIM = `const RECORD_CLAIM = /\\b(?:improv(?:e|ed|es|ing)|fell|fall|falls|falling|dropp(?:ed|ing)|drop|drops|moved|move|moves|moving|slipp(?:ed|ing)|slip|slips)\\s+(?:its\\s+|their\\s+)?(?:(?:home|road|overall|season)\\s+)?(?:record\\s+)?to\\s+(?:(?:a|an|the)\\s+(?=\\d{1,2}-\\d{1,2}-\\d|\\d{1,2}-\\d{1,2}\\s+(?:(?:home|road|overall|season|league)\\s+)?record\\b))?(\\d{1,2}-\\d{1,2}(?:-\\d{1,2})?)\\b/gi;`;
const OTHERW = `const OTHER_WINDOW = /\\b(?:series|(?:last|past|previous|prior)\\s+(?:\\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty)|straight|in a row|streak|head-to-head|meetings?)\\b/i;`;
const SKIP = `if (RECORD_AFTER.test(after) || RECORD_BEFORE.test(before)) continue;`;
const OK = `return (x === away && y === home) || (x === home && y === away);`;
const FIN = `const finished = per ? (ctx.state === 'final' || ctx.state === 'halftime' ? per.away.length : per.away.length - 1) : 0;`;
const KNOWN = `? new Set([...ctx.teams.away.records, ...ctx.teams.home.records])`;
const RECS = `const recs = (s) => [...s.matchAll(/(\\d+-\\d+(?:-\\d+)?) (?:season|home|road|conf)\\b/g)].map((m) => m[1]);`;

const M = (file, name, anchor, replacement) => ({ file, name, anchor, replacement });
const MUTANTS = [
  // ── which phrases are claims ──
  M('q', '"after N quarters" is no longer a claim', PHRASE, PHRASE.replace('(?:through|after)', '(?:through)')),
  M('q', '"through" is no longer a claim', PHRASE, PHRASE.replace('(?:through|after)', '(?:after)')),
  M('q', '"the first two quarters" is no longer read', PHRASE, PHRASE.replace('(?:the\\s+)?(?:first\\s+)?', '(?:the\\s+)?')),
  M('q', 'the digit form is no longer read', PHRASE, PHRASE.replace('|[1-6])', ')')),
  M('q', 'the singular "quarter" becomes a claim', PHRASE, PHRASE.replace('quarters\\b', 'quarters?\\b')),
  M('q', 'the number word "three" is not known', `const NUMBER_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };`, `const NUMBER_WORDS = { one: 1, two: 2, four: 4, five: 5, six: 6 };`),
  M('q', 'the number word "two" reads as three', `const NUMBER_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };`, `const NUMBER_WORDS = { one: 1, two: 3, three: 3, four: 4, five: 5, six: 6 };`),
  // ── which score belongs to the phrase ──
  M('q', 'a record that follows a score is read as a score', SKIP, `if (RECORD_BEFORE.test(before)) continue;`),
  M('q', 'a record that a verb of motion precedes is read as a score', SKIP, `if (RECORD_AFTER.test(after)) continue;`),
  M('q', 'every record is read as a score', SKIP, ``),
  M('q', 'a dash or semicolon no longer ends the clause', CLAUSE, CLAUSE.replace('[;—–]|', '')),
  M('q', '"as" no longer ends the clause', CLAUSE, CLAUSE.replace('(?:as|', '(?:')),
  M('q', '"with" no longer ends the clause', CLAUSE, CLAUSE.replace('|with|', '|')),
  M('q', '"but" no longer ends the clause', CLAUSE, CLAUSE.replace('|but|', '|')),
  M('q', 'a score any distance away is bound (NEAR 48 -> 4000)', `const NEAR = 48; `, `const NEAR = 4000; `),
  M('q', 'a score only a few characters away is bound (NEAR 48 -> 4)', `const NEAR = 48; `, `const NEAR = 4; `),
  M('q', 'the sentence-opening form binds nothing (NEAR_LEAD 80 -> 0)', `const NEAR_LEAD = 80; `, `const NEAR_LEAD = 0; `),
  M('q', 'the sentence-opening form binds a score of any distance', `const NEAR_LEAD = 80; `, `const NEAR_LEAD = 4000; `),
  M('q', 'the sentence-opening form is not given its longer reach', `if (opens) return gap.length <= NEAR_LEAD && !/[;—–]/.test(gap);`, `if (false) return true;`),
  M('q', 'the sentence-opening form lets a dash end nothing', `if (opens) return gap.length <= NEAR_LEAD && !/[;—–]/.test(gap);`, `if (opens) return gap.length <= NEAR_LEAD;`),
  M('q', 'a score before the phrase is never bound', `if (p.end <= pStart) {`, `if (false) {`),
  M('q', 'a score after the phrase is never bound', `if (p.start >= pEnd) {`, `if (false) {`),
  M('q', 'the sentence is not split (a score in another sentence is bound)', `const re = /(?<=[.!?])\\s+(?=["“(]?[A-Z])|\\n+/g;`, `const re = /\\n+/g;`),
  M('q', 'a score is read inside a longer number: a date (the guard before the pair is gone)', `const SCORE_PAIR = /(?<![\\d.:-])(\\d{1,3})-(\\d{1,3})(?![\\d:-])/g;`, `const SCORE_PAIR = /(\\d{1,3})-(\\d{1,3})(?![\\d:-])/g;`),
  M('q', 'a score is read inside a longer number: a three-part record (the guard after the pair is gone)', `const SCORE_PAIR = /(?<![\\d.:-])(\\d{1,3})-(\\d{1,3})(?![\\d:-])/g;`, `const SCORE_PAIR = /(?<![\\d.:-])(\\d{1,3})-(\\d{1,3})/g;`),
  // ── the judgement ──
  M('q', 'the quarter in progress counts as finished (live judged on a partial quarter)', FIN, `const finished = per ? per.away.length : 0;`),
  M('q', 'a final game loses its last quarter', FIN, `const finished = per ? per.away.length - 1 : 0;`),
  M('q', 'halftime is read as a game in progress', FIN, FIN.replace(` || ctx.state === 'halftime'`, '')),
  M('q', 'a final game is read as in progress', FIN, FIN.replace(`ctx.state === 'final' || `, '')),
  M('q', 'a claim for more quarters than are finished is judged (> becomes >=)', `if (c.n > finished) return`, `if (c.n >= finished) return`),
  M('q', 'a claim for more quarters than are finished is never incomplete', `if (c.n > finished) return { ...c, status: 'incomplete', finished };`, ``),
  M('q', 'the running total takes one quarter too many', `const sum = (a, n) => a.slice(0, n).reduce((x, y) => x + y, 0);`, `const sum = (a, n) => a.slice(0, n + 1).reduce((x, y) => x + y, 0);`),
  M('q', 'the running total takes one quarter too few', `const sum = (a, n) => a.slice(0, n).reduce((x, y) => x + y, 0);`, `const sum = (a, n) => a.slice(0, n - 1).reduce((x, y) => x + y, 0);`),
  M('q', 'only the away-first order matches', OK, `return (x === away && y === home);`),
  M('q', 'only the home-first order matches', OK, `return (x === home && y === away);`),
  M('q', 'every bound score must be the running score (some -> every)', `const ok = c.pairs.some((raw) => {`, `const ok = c.pairs.every((raw) => {`),
  M('q', 'a claim with no bound score is a mismatch', `if (!c.pairs.length) return { ...c, status: 'no-score', away, home };`, ``),
  M('q', 'a prompt with no quarter scores still judges the claim', `if (!per) return { ...c, status: 'no-context' };`, `if (!per) return { ...c, status: 'ok' };`),
  M('q', 'a mismatch is not a hit', `return { hits: counts.mismatch ? [QUARTER_HIT] : [], claims: out, counts, teams };`, `return { hits: [], claims: out, counts, teams };`),
  M('q', 'an unscored claim is also a hit', `return { hits: counts.mismatch ? [QUARTER_HIT] : [], claims: out, counts, teams };`, `return { hits: counts.mismatch || counts['no-score'] ? [QUARTER_HIT] : [], claims: out, counts, teams };`),
  M('q', 'an incomplete claim is also a hit', `return { hits: counts.mismatch ? [QUARTER_HIT] : [], claims: out, counts, teams };`, `return { hits: counts.mismatch || counts.incomplete ? [QUARTER_HIT] : [], claims: out, counts, teams };`),
  M('q', 'the hit has another name', `export const QUARTER_HIT = 'quarter-claim-mismatch';`, `export const QUARTER_HIT = 'quarter-claim';`),
  // ── the prompt's context ──
  M('q', 'a malformed quarter line (pairs != declared count) is trusted', `if (pairs.length === Number(q[1])) periods`, `if (true) periods`),
  M('q', 'the home half of a pair is read as the away half', `periods = { unit: 'Q', away: pairs.map((x) => x[0]), home: pairs.map((x) => x[1]) }`, `periods = { unit: 'Q', away: pairs.map((x) => x[1]), home: pairs.map((x) => x[0]) }`),
  M('q', 'a final status is read as a game in progress', `if ((FINISHED_STATUS[cls] || FINISHED_STATUS.default).test(st[1])) state = 'final';`, `if (false) state = 'final';`),
  M('q', 'a halftime status is read as a game in progress', `else if (/\\bhalftime\\b/i.test(st[1])) state = 'halftime';`, ``),
  M('q', 'a scheduled status is read as a game in progress', `else if (/\\bscheduled\\b/i.test(st[1])) state = 'pre';`, ``),
  M('q', 'the home and road records are not read from the team line', RECS, RECS.replace('season|home|road|conf', 'season')),
  M('q', 'the team names are read the wrong way round', `const first = { name: t[1], records: recs(t[2]) }, second = { name: t[4], records: recs(t[5]) };`, `const first = { name: t[4], records: recs(t[2]) }, second = { name: t[1], records: recs(t[5]) };`),
  M('q', 'a prompt with no Game data line still has a context', `if (!gd) return null;`, `if (!gd) return { periods: null, state: null, teams: null };`),
  // ── liveBriefHits and the retry prompt ──
  M('q', 'liveBriefHits never reads the claims', `const claims = ctx ? judgeQuarterClaims(t, ctx) : null;`, `const claims = null;`),
  M('q', 'the claims are read but their hit is dropped', `if (claims) hits.push(...claims.hits);`, ``),
  M('q', 'the claims are not returned with the hits', `if (claims) out.claims = claims;`, ``),
  M('q', 'the claims are read before the text is cleaned', `const claims = ctx ? judgeQuarterClaims(t, ctx) : null;`, `const claims = ctx ? judgeQuarterClaims(String(text || ''), ctx) : null;`),
  M('q', 'a context is read even when the caller passed none (the key is always present)', `if (claims) out.claims = claims;`, `out.claims = claims;`),
  M('q', 'the retry prompt does not name the score window', `if (check.hits.includes(QUARTER_HIT)) {\n    const tm`, `if (false) {\n    const tm`),
  M('q', 'the retry prompt names every claim, not at most two', `.filter((x) => x.status === 'mismatch').slice(0, 2)) {`, `.filter((x) => x.status === 'mismatch')) {`),
  M('q', 'the retry prompt names claims that were not mismatches', `.filter((x) => x.status === 'mismatch').slice(0, 2)) {`, `.slice(0, 2)) {`),
  M('q', 'the retry prompt leaves out the team names', '${tm ? `${tm.away} ${c.away}, ${tm.home} ${c.home}` : `${c.away}-${c.home} (away-home)`}', '${c.away}-${c.home} (away-home)'),
  M('q', 'the retry prompt leaves out the score the draft gave', `beside the score \${c.pairs.map((p) => \`"\${p}"\`).join(' and ')}, `, `beside a score, `),
  M('q', 'the retry prompt leaves out the number of quarters', `after \${c.n} \${c.n === 1 ? 'quarter' : 'quarters'}. A score`, `after some quarters. A score`),
  // ── the chain ──
  M('q', 'the chain passes no context to either judgement', `const claimCtx = parsePromptContext(prompt);`, `const claimCtx = null;`),
  M('q', 'the first judgement of the chain is read without the context', `const first = liveBriefHits(text, clean, sport, claimCtx);`, `const first = liveBriefHits(text, clean, sport);`),
  M('q', 'the retried text is accepted without the context (it may repeat the mistake)', `const second = liveBriefHits(candidate, clean, sport, claimCtx);`, `const second = liveBriefHits(candidate, clean, sport);`),
  M('q', 'the record rule leaks into the live (A1) path (it reads final recaps only)', `const claimCtx = parsePromptContext(prompt);`, `const claimCtx = parsePromptContext(prompt); recordClaimHits(text, claimCtx);`),
  M('q', 'the scoring reads the quarter claim (the scoring era is unchanged)', `export async function scoreProse(text, opts = {}) {`, `export async function scoreProse(text, opts = {}) { judgeQuarterClaims(text, null);`),
  // ── the record rule (staged) ──
  M('q', '"fell to" is no longer a record claim', RCLAIM, RCLAIM.replace('|fell|fall|falls|falling|', '|')),
  M('q', '"improved to" is no longer a record claim', RCLAIM, RCLAIM.replace('improv(?:e|ed|es|ing)|', '')),
  M('q', '"improved its home record to" loses its qualifier', RCLAIM, RCLAIM.replace('(?:(?:home|road|overall|season)\\s+)?', '')),
  M('q', 'a series, last-N or streak record is read', OTHERW, `const OTHER_WINDOW = /\\b(?:zzz-never)\\b/i;`),
  M('q', 'a last-N record written in number words is read', OTHERW, OTHERW.replace('\\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty', '\\d+')),
  M('q', 'a streak is read as a record', OTHERW, OTHERW.replace('|streak', '')),
  M('q', '"straight" is read as a record', OTHERW, OTHERW.replace('|straight', '')),
  M('q', '"in a row" is read as a record', OTHERW, OTHERW.replace('|in a row', '')),
  M('q', '"head-to-head" is read as a record', OTHERW, OTHERW.replace('|head-to-head', '')),
  M('q', '"meetings" is read as a record', OTHERW, OTHERW.replace('|meetings?', '')),
  M('q', 'a last-N record written with digits is read', OTHERW, OTHERW.replace('(?:\\d+|one|', '(?:one|')),
  M('q', 'a game that is not final is judged against its pre-game records', `const known = ctx && ctx.state === 'final' && ctx.teams`, `const known = ctx && ctx.teams`),
  M('q', 'only the away side records are known', KNOWN, `? new Set([...ctx.teams.away.records])`),
  M('q', 'only the home side records are known', KNOWN, `? new Set([...ctx.teams.home.records])`),
  M('q', 'a record in the context is a hit', `else status = known.has(m[1]) ? 'ok' : 'not-in-context';`, `else status = known.has(m[1]) ? 'not-in-context' : 'ok';`),
  M('q', 'a record not in the context is not a hit', `return { hits: counts['not-in-context'] ? [RECORD_HIT] : [], claims, counts };`, `return { hits: [], claims, counts };`),
  M('q', 'an empty record set is judged (every claim is "not in the context")', `else if (!known || known.size === 0) status = 'no-context';`, `else if (!known) status = 'no-context';`),
  // ── the contract ──
  M('c', 'the quarter hit is missing from the contract line', '`banned-phrase`, `quarter-claim-mismatch`', '`banned-phrase`'),
];

let bad = 0; const problems = [];
const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mutate-claim-a9-')));
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));
function runWith(files) {
  const f = { q: path.join(TMP, 'quality.mutant.js'), c: path.join(TMP, 'CONTRACTS.mutant.md') };
  for (const k of Object.keys(f)) fs.writeFileSync(f[k], files[k]);
  const r = spawnSync(process.execPath, [CHECK, '--quality', f.q, '--contracts', f.c, '--fail-fast'], { cwd: root, encoding: 'utf8', timeout: 120000 });
  return { status: r.status, out: `${r.stdout}${r.stderr}`, timedOut: r.error !== undefined && r.error.code === 'ETIMEDOUT' };
}
const clean = runWith(src);
const m = /^ok (\d+) assertions/m.exec(clean.out);
if (clean.status !== 0 || m === null || Number(m[1]) < MIN_ASSERTIONS) { bad++; problems.push(`CONTROL unmodified copies did not pass with at least ${MIN_ASSERTIONS} assertions: ${clean.out.slice(0, 400)}`); }
const comment = runWith({ q: `${src.q}\n// harmless\n`, c: `${src.c}\n<!-- harmless -->\n` });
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
