// Rule 90 for scripts/compare-nba-brief-prompts.mjs: break one claim at a time in the script, run its own --self-test against it, restore, and require the self-test to go red. A mutant whose
// anchor is not in the file exactly once is NOT APPLIED and fails the run (a mutation that was never applied proves nothing). Usage: node scripts/mutate-compare-nba-brief-prompts.mjs
import { readFileSync, writeFileSync, copyFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const S = 'scripts/compare-nba-brief-prompts.mjs', X = 'src/index.js';
const MUTANTS = [
  // the transform
  ['the old rules line is another text', S, "export const OLD_RULES_LINE = 'Rules: 40-60 words.", "export const OLD_RULES_LINE = 'Rules: 40-70 words."],
  ['a rules line that occurs twice is still replaced', S, "if (n !== 1) return { error: `old-rules-line-occurs-${n}-times` };", ""],
  ['a game that has not started is taken', S, "if (ctx.state !== 'final' && ctx.state !== 'halftime' && ctx.state !== 'live') return { error: `state-${ctx.state}` };", ""],
  ['another league is taken', S, "if (!/\\bfor this NBA game\\./.test(oldPrompt)) return { error: 'not-an-nba-prompt' };", ""],
  ['a prompt with no game data is taken', S, "if (!ctx) return { error: 'no-game-data-line' };", ""],
  ['the two new lines are in the other order', S, "`${lines.rules}\\n${lines.structure}`", "`${lines.structure}\\n${lines.rules}`"],
  ['the new arm drops the structure line', S, "`${lines.rules}\\n${lines.structure}`", "`${lines.rules}`"],
  ['the arm difference reads the wrong side', S, "const onlyOld = a.filter((l) => !b.includes(l)), onlyNew = b.filter((l) => !a.includes(l));", "const onlyOld = b.filter((l) => !a.includes(l)), onlyNew = a.filter((l) => !b.includes(l));"],
  ['the run goes on when the arms differ in more than the two lines', S, "if (d.onlyOld.length !== 1 || d.onlyOld[0] !== OLD_RULES_LINE || d.onlyNew.length !== 2) return {", "if (false) return {"],
  // the scorers
  ['the echoed header stays in the text that is scored', S, "const t = stripEchoedHeader(String(rawText || ''));", "const t = String(rawText || '');"],
  ['a banned phrase is never counted', S, "banned: hasCliche(t).length,", "banned: 0,"],
  ['a quarter mismatch is never counted', S, "quarterHits: q.hits.length,", "quarterHits: 0,"],
  ['the records named are not counted', S, "season: G2_SEASON.test(t), recordsNamed }", "season: G2_SEASON.test(t), recordsNamed: 0 }"],
  ['the finished-game reading is off', S, "const final = !!ctx && ctx.state === 'final';", "const final = false;"],
  ['the tonight marker matches anything', S, "const G2_TONIGHT = /\\btonight\\b/i;", "const G2_TONIGHT = /./;"],
  // the summary
  ['the standard deviation divides by n', S, "Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1))", "Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / a.length)"],
  ['the median takes the upper middle', S, "return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;", "return s[h];"],
  ['the 75 +/- 10 band is wider', S, "r.words >= 65 && r.words <= 85", "r.words >= 60 && r.words <= 90"],
  ['an empty arm crashes', S, "const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);", "const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;"],
  // the run
  ['a call is not counted', S, "    calls++;\n    models[", "    models["],
  ['an error is not counted', S, "if (!r.text) { errors++; continue; }", "if (!r.text) { continue; }"],
  ['the answering model is not counted per call', S, "models[r.model || 'unreported'] = (models[r.model || 'unreported'] || 0) + 1;", "models.unreported = 1;"],
  ['the oldest record of a game is the one used', S, "if (!prev || r.id > prev.id) byGame.set", "if (!prev || r.id < prev.id) byGame.set"],
  ['distinct texts are not distinct', S, "s + new Set(a).size, 0);\n  const cellsOf", "s + a.length, 0);\n  const cellsOf"],
  ['the report drops the descriptive-not-a-test line', S, "L.push('Descriptive, not a test:", "L.push('Note:"],
  ['the report drops the first-pass limit', S, "L.push('First-pass texts only:", "L.push('Note:"],
  ['the report drops the number of calls', S, "model calls made ${run.calls}; ", ""],
  // the request shape
  ['the request names another model', S, "body: JSON.stringify({ model: 'claude-haiku-4-5-20251001', max_tokens: 400,", "body: JSON.stringify({ model: 'claude-sonnet-4-5', max_tokens: 400,"],
  ['the request asks for another token cap', S, "claude-haiku-4-5-20251001', max_tokens: 400, messages: [{ role: 'user', content: prompt }] }),", "claude-haiku-4-5-20251001', max_tokens: 1000, messages: [{ role: 'user', content: prompt }] }),"],
  ['the request sends another header', S, "headers: { 'Content-Type': 'application/json', 'X-FIELD-Relay': secret },", "headers: { 'Content-Type': 'application/json', 'X-FIELD-Secret': secret },"],
  ["the consumer's header changes (the script is then out of step)", X, "'X-FIELD-Relay':env.RELAY_SHARED_SECRET},\n                body: JSON.stringify({model:'claude-haiku-4-5-20251001', max_tokens: job.max_tokens||400,", "'X-FIELD-Relay':env.RELAY_SHARED_SECRET,'X-Extra':'1'},\n                body: JSON.stringify({model:'claude-haiku-4-5-20251001', max_tokens: job.max_tokens||400,"],
  ['the per-game job asks for another token cap', X, "              prompt:     gamePrompt,\n              max_tokens: 400,\n              enqueuedAt: now,", "              prompt:     gamePrompt,\n              max_tokens: 160,\n              enqueuedAt: now,"],
];
let caught = 0; const problems = [];
for (const [name, file, find, replace] of MUTANTS) {
  const path = join(ROOT, file), backup = path + '.mutbak';
  const text = readFileSync(path, 'latin1');
  const n = text.split(find).length - 1;
  if (n !== 1) { problems.push(`NOT APPLIED  ${name}: the anchor occurs ${n} times in ${file}`); continue; }
  copyFileSync(path, backup);
  try {
    writeFileSync(path, text.replace(find, () => replace), 'latin1');
    const r = spawnSync(process.execPath, ['--no-warnings', join(ROOT, 'scripts/compare-nba-brief-prompts.mjs'), '--self-test'], { encoding: 'utf8' });
    if (r.status === 0) problems.push(`SURVIVED     ${name}`); else { caught++; console.log(`CAUGHT       ${name}`); }
  } finally { copyFileSync(backup, path); rmSync(backup, { force: true }); }
}
console.log(`\n${MUTANTS.length} mutations: ${caught} caught, ${problems.length} not (survived or not applied)`);
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
