#!/usr/bin/env node
// Mutation harness for scripts/check-finish-table.mjs (CLAUDE.md Rule 90, MUTATE-FIRST-A). Each mutant is a broken
// copy of src/journalism-quality.js written to a temp directory -- the tracked file is never written -- and run
// through the check with --quality; it must turn the check red. The harness distrusts itself first: every anchor
// must occur exactly once, every mutant must differ from the source, and the unmodified copy and a comment-only copy
// must pass with at least MIN_ASSERTIONS assertions. NOT CAUGHT, or an anchor that is not unique, is a failure of the
// harness, not a pass.
//
// EQUIVALENT (not mutated, with the reason): the text a hidden phrase is replaced with (one space or none: no
// pattern reads across a removed phrase in any sentence the check holds, and a replacement that glued two words
// into a new match would be a different row); the wording of the era 10 entry beyond the row ids and the numbers
// (scripts/check-scoring-era-recorded.mjs owns its shape); the comments above the table.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const MIN_ASSERTIONS = 108;
const dir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(dir, '..');
const CHECK = path.join(dir, 'check-finish-table.mjs');
const REL = 'src/journalism-quality.js';
const SERVED_REL = 'scripts/live-brief-served-read.mjs';
const src = fs.readFileSync(path.join(root, REL), 'utf8');
const servedSrc = fs.readFileSync(path.join(root, SERVED_REL), 'utf8');

const M = (name, anchor, replacement, file = 'q') => ({ name, anchor, replacement, file });
const R = String.raw;
const SOCCER_RE = R`/\b[Hh]old(?:s|ing)?\s+(?:[A-Z][\w.'’-]*(?:\s+[A-Z][\w.'’-]*){0,2}\s+to\s+)?(?:a|an|the)\s+\d+\s*[-–]\s*\d+\s+draw\b/g`;
const FOOT_RE = R`/\bfinished\b(?!\s+(?:the|this)\s+(?:game|contest|match)\b)[^.!?;,\n]{0,40}?\b(?:(?:home|road|away)\s+record|in\s+(?:conference|league|division)\s+play)\b/gi`;
const HOCKEY_RE = R`/\bpast\b[^.!?;,\n]{1,40}?\s\d+\s*[-–]\s*\d+\s+(?:in\s+the\s+(?:first|second|third)\s+period|through\s+(?:one|two|\d+\s+minutes))\b/gi`;
const NEVER = R`/(?!)/g`;
const TEAM = R`(?:[A-Z][\w.'’-]*(?:\s+[A-Z][\w.'’-]*){0,2}\s+to\s+)?(?:a|an|the)\s+`;

const MUTANTS = [
  // ── soccer-holds-a-draw
  M('soccer row: the pattern never matches', SOCCER_RE, NEVER),
  M('soccer row: "hold" only (the s and ing inflections are dropped)', R`[Hh]old(?:s|ing)?\s+(?:[A-Z]`, R`[Hh]old\s+(?:[A-Z]`),
  M('soccer row: "holding" is dropped', R`[Hh]old(?:s|ing)?\s+(?:[A-Z]`, R`[Hh]old(?:s)?\s+(?:[A-Z]`),
  M('soccer row: the verb is case-sensitive lower-case only', R`/\b[Hh]old(?:s|ing)?\s+`, R`/\bhold(?:s|ing)?\s+`),
  M('soccer row: "holds <Team> to a" is no longer read (the team group is dropped)', R`(?:[A-Z][\w.'’-]*(?:\s+[A-Z][\w.'’-]*){0,2}\s+to\s+)?(?:a|an|the)\s+\d+`, R`(?:a|an|the)\s+\d+`),
  M('soccer row: the team may be lower case ("hold on to a 1-1 draw" is hidden)', R`(?:[A-Z][\w.'’-]*(?:\s+[A-Z][\w.'’-]*){0,2}\s+to\s+)?(?:a|an|the)\s+\d+`, R`(?:[A-Za-z][\w.'’-]*(?:\s+[A-Za-z][\w.'’-]*){0,2}\s+to\s+)?(?:a|an|the)\s+\d+`),
  M('soccer row: anything between "hold" and the score is allowed (sentence ends included)', TEAM, R`[\s\S]{0,40}?`),
  M('soccer row: the en dash is dropped from the score', R`\d+\s*[-–]\s*\d+\s+draw\b/g`, R`\d+\s*[-]\s*\d+\s+draw\b/g`),
  // ── football-finished-a-split-record
  M('football row: the pattern never matches', FOOT_RE, NEVER),
  M('football row: home, road and away records are dropped', R`(?:(?:home|road|away)\s+record|in\s+`, R`(?:in\s+`),
  M('football row: "in conference play" is dropped', R`\s+record|in\s+(?:conference|league|division)\s+play)\b/gi`, R`\s+record)\b/gi`),
  M('football row: `finished the game` is no longer excluded', R`\bfinished\b(?!\s+(?:the|this)\s+(?:game|contest|match)\b)[^.!?;,\n]{0,40}?`, R`\bfinished\b[^.!?;,\n]{0,40}?`),
  M('football row: the record may be any distance after `finished`', R`[^.!?;,\n]{0,40}?\b(?:(?:home|road|away)`, R`[^.!?;,\n]{0,400}?\b(?:(?:home|road|away)`),
  M('football row: the match may cross a sentence end', R`[^.!?;,\n]{0,40}?\b(?:(?:home|road|away)`, R`[\s\S]{0,40}?\b(?:(?:home|road|away)`),
  M('football row: the match is case-sensitive', R`in\s+(?:conference|league|division)\s+play)\b/gi`, R`in\s+(?:conference|league|division)\s+play)\b/g`),
  // ── hockey-past-a-team-with-the-clock
  M('hockey row: the pattern never matches', HOCKEY_RE, NEVER),
  M('hockey row: "in the third period" is dropped', R`(?:in\s+the\s+(?:first|second|third)\s+period|through\s+(?:one|two|\d+\s+minutes))`, R`(?:through\s+(?:one|two|\d+\s+minutes))`),
  M('hockey row: "through one|two|N minutes" is dropped', R`(?:in\s+the\s+(?:first|second|third)\s+period|through\s+(?:one|two|\d+\s+minutes))`, R`(?:in\s+the\s+(?:first|second|third)\s+period)`),
  M('hockey row: "in overtime" is read as a clock', R`(?:in\s+the\s+(?:first|second|third)\s+period|through`, R`(?:in\s+the\s+(?:first|second|third)\s+period|in\s+overtime|through`),
  M('hockey row: "through three periods" is read as a clock', R`through\s+(?:one|two|\d+\s+minutes))\b/gi`, R`through\s+(?:one|two|three|\d+\s+minutes))\b/gi`),
  M('hockey row: the match may cross a sentence end', R`/\bpast\b[^.!?;,\n]{1,40}?\s\d+`, R`/\bpast\b[\s\S]{1,40}?\s\d+`),
  M('hockey row: the clock need not follow the score at once', R`\s\d+\s*[-–]\s*\d+\s+(?:in\s+the\s+(?:first|second|third)\s+period`, R`\s\d+\s*[-–]\s*\d+[^.!?;,\n]{0,12}?\s+(?:in\s+the\s+(?:first|second|third)\s+period`),
  // ── finishReading: classes, status, the hiding itself
  M('finishReading: every class gets every row', R`const rows = cls ? FINISH_TABLE[cls] : null;`, R`const rows = Object.values(FINISH_TABLE).flat();`),
  M('finishReading: an unclassified sport says "row"', R`if (!rows) return { text: t, class: cls, status: 'no row', applied: [] };`, R`if (!rows) return { text: t, class: cls, status: 'row', applied: [] };`),
  M('finishReading: a sport with no row loses its text', R`if (!rows) return { text: t, class: cls, status: 'no row', applied: [] };`, R`if (!rows) return { text: '', class: cls, status: 'no row', applied: [] };`),
  M('finishReading: the phrase is not removed', R`return { text: out, class: cls, status: 'row', applied };`, R`return { text: t, class: cls, status: 'row', applied };`),
  M('finishReading: the whole text is blanked, not the phrase', R`out = out.replace(row.re, () => { if (!applied.includes(row.id)) applied.push(row.id); return ' '; });`, R`if (row.re.test(out)) { applied.push(row.id); out = ''; } row.re.lastIndex = 0;`),
  M('finishReading: the applied row is not recorded', R`if (!applied.includes(row.id)) applied.push(row.id); return ' ';`, R`return ' ';`),
  M('finishReading: the class is reported as null', R`return { text: out, class: cls, status: 'row', applied };`, R`return { text: out, class: null, status: 'row', applied };`),
  // ── finalityAgreement: where the table is read
  M('finalityAgreement: the FINAL reading ignores the table', R`const final_ = _READS_FINAL.test(forFinal) || _FINAL_FORMS.some(([, re]) => re.test(forFinal));`, R`const final_ = _READS_FINAL.test(t) || _FINAL_FORMS.some(([, re]) => re.test(t));`),
  M('finalityAgreement: only the old words read the masked text (the forms read the whole text)', R`_READS_FINAL.test(forFinal) || _FINAL_FORMS.some(([, re]) => re.test(forFinal));`, R`_READS_FINAL.test(forFinal) || _FINAL_FORMS.some(([, re]) => re.test(t));`),
  M('finalityAgreement: the HEDGE reading is taken from the masked text', R`const hedged = _READS_HEDGED.test(t.replace(`, R`const hedged = _READS_HEDGED.test(forFinal.replace(`),
  M('finalityAgreement: a null sport is treated as no sport (no finish key)', R`const fin = sport === undefined ? null : finishReading(t, sport);
  const forFinal = fin ? fin.text : t;
  const hedged`, R`const fin = sport == null ? null : finishReading(t, sport);
  const forFinal = fin ? fin.text : t;
  const hedged`),
  M('finalityAgreement: the table is applied even with no sport argument', R`const fin = sport === undefined ? null : finishReading(t, sport);
  const forFinal = fin ? fin.text : t;
  const hedged`, R`const fin = finishReading(t, sport);
  const forFinal = fin ? fin.text : t;
  const hedged`),
  M('finalityAgreement: the finish key is never returned', R`const out = (r) => (fin ? { ...r, finish: { class: fin.class, status: fin.status, applied: fin.applied } } : r);`, R`const out = (r) => r;`),
  M('finalityAgreement: the finish key leaves out what was applied', R`finish: { class: fin.class, status: fin.status, applied: fin.applied }`, R`finish: { class: fin.class, status: fin.status, applied: [] }`),
  // ── evidence, hits, retry prompt
  M('finalityEvidence: the sport is ignored', R`export function finalityEvidence(text, sport) {
  const t = String(text || '');
  const fin = sport === undefined ? null : finishReading(t, sport);`, R`export function finalityEvidence(text, sport) {
  const t = String(text || '');
  const fin = null;`),
  M('finalityEvidence: the old words read the whole text', R`take(_READS_FINAL, forFinal, final, 4);`, R`take(_READS_FINAL, t, final, 4);`),
  M('finalityEvidence: the forms read the whole text', R`for (const [, re] of _FINAL_FORMS) take(re, forFinal, final, 4);`, R`for (const [, re] of _FINAL_FORMS) take(re, t, final, 4);`),
  M('liveBriefHits: the sport is not passed to the reading', R`const agreement = finalityAgreement(t, false, sport);`, R`const agreement = finalityAgreement(t, false);`),
  M('liveBriefHits: the finish key does not travel', R`const out = agreement.finish ? { hits, verdict, banned, finish: agreement.finish } : { hits, verdict, banned };`, R`const out = { hits, verdict, banned };`),
  M('liveRetryPrompt: the evidence is read without the sport', R`const ev = finalityEvidence(text, sport);`, R`const ev = finalityEvidence(text);`),
  // ── the wiring
  M('chain: the first judgement is made without the sport', R`const first = liveBriefHits(text, clean, sport, claimCtx);`, R`const first = liveBriefHits(text, clean, undefined, claimCtx);`),
  M('chain: the retry is judged without the sport', R`const second = liveBriefHits(candidate, clean, sport, claimCtx);`, R`const second = liveBriefHits(candidate, clean, undefined, claimCtx);`),
  M('chain: the retry prompt is built without the sport', R`liveRetryPrompt(prompt, clean(text), first, sport))`, R`liveRetryPrompt(prompt, clean(text), first))`),
  M('scoreProse: Dim 11 is read without the sport', R`: null,
    opts.sport);`, R`: null);`),
  // ── the verifier that audits the refusal (its own file, written beside the scripts so its import resolves)
  M('served-brief verifier: judged without the board sport', R`finalityAgreement(text, false, g.sport);`, R`finalityAgreement(text, false);`, 's'),
  M('served-brief verifier: judged under the wrong sport (the home team)', R`finalityAgreement(text, false, g.sport);`, R`finalityAgreement(text, false, g.home);`, 's'),
  // ── the era
  M('era 10 stops naming one table row', R`football-finished-a-split-record (`, R`football-finished-split (`),
];

let bad = 0; const problems = [];
const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mutate-finish-table-')));
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));
// The served-read script imports ../src/journalism-quality.js, so its mutant must sit beside it, not in TMP.
// The name starts with `.mutant-` (gitignored) and is deleted on exit.
const SERVED_MUTANT = path.join(dir, `.mutant-finish-served-${process.pid}.mjs`);
process.on('exit', () => fs.rmSync(SERVED_MUTANT, { force: true }));
function runWith(files) {
  const f = path.join(TMP, 'quality.mutant.js');
  fs.writeFileSync(f, files.q);
  fs.writeFileSync(SERVED_MUTANT, files.s);
  const r = spawnSync(process.execPath, [CHECK, '--quality', f, '--served', SERVED_MUTANT, '--fail-fast'], { cwd: root, encoding: 'utf8', timeout: 120000 });
  return { status: r.status, out: `${r.stdout}${r.stderr}`, timedOut: r.error !== undefined && r.error.code === 'ETIMEDOUT' };
}
const clean = runWith({ q: src, s: servedSrc });
const m = /^ok (\d+) assertions/m.exec(clean.out);
if (clean.status !== 0 || m === null || Number(m[1]) < MIN_ASSERTIONS) { bad++; problems.push(`CONTROL unmodified copy did not pass with at least ${MIN_ASSERTIONS} assertions: ${clean.out.slice(0, 300)}`); }
const comment = runWith({ q: `${src}\n// harmless\n`, s: `${servedSrc}\n// harmless\n` });
if (comment.status !== 0) { bad++; problems.push('CONTROL a comment-only change turned the check red'); }

let caught = 0;
for (const mu of MUTANTS) {
  const text = mu.file === 's' ? servedSrc : src;
  const count = text.split(mu.anchor).length - 1;
  if (count !== 1) { console.error(`ANCHOR for "${mu.name}" occurs ${count} times in ${mu.file === 's' ? SERVED_REL : REL}, not once`); process.exit(2); }
  const at = text.indexOf(mu.anchor);
  const mutated = text.slice(0, at) + mu.replacement + text.slice(at + mu.anchor.length);
  if (mutated === text) { console.error(`mutant "${mu.name}" did not change the text`); process.exit(2); }
  const r = runWith({ q: src, s: servedSrc, [mu.file]: mutated });
  const failed = (/^\s*FAIL\s+(.*)$/m.exec(r.out) || [])[1] || (r.timedOut ? 'TIMED OUT' : (/(?:Syntax)?Error[^\n]*/.exec(r.out) || [''])[0]);
  if (r.status !== 0 && !r.timedOut) { caught++; console.log(`CAUGHT   ${mu.name}\n           by: ${failed.slice(0, 130)}`); }
  else { bad++; problems.push(`NOT CAUGHT ${mu.name}`); console.log(`NOT CAUGHT ${mu.name}`); }
}
console.log(`\n${caught} of ${MUTANTS.length} mutations caught; controls ${bad === 0 ? 'ok' : 'see below'}; ${MIN_ASSERTIONS} assertions required of the clean copy`);
if (bad) { console.log(problems.join('\n')); process.exit(1); }
