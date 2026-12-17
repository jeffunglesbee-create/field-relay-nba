#!/usr/bin/env node
// Mutation harness for scripts/check-echoed-header-a6.mjs (CLAUDE.md Rule 90, MUTATE-FIRST-A).
// Each mutant is a broken copy of src/journalism-quality.js or src/index.js written to a temp directory -- the
// tracked files are never written -- and run through the check with --quality / --index; it must turn the check
// red. The harness distrusts itself first: every anchor must occur exactly once in its file, every mutant must
// differ from the source, and the unmodified copies and a comment-only copy must pass with at least MIN_ASSERTIONS
// assertions. NOT CAUGHT, or an anchor that is not unique, is a failure of the harness, not a pass.
//
// EQUIVALENT (not mutated, with the reason): the comments above the function; `.replace(/^\s+/, '')` is applied
// twice (to the input and to the remainder), so an off-by-one in the slice length is absorbed by the second and
// cannot be told from the correct code by any input.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const MIN_ASSERTIONS = 58;
const dir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(dir, '..');
const CHECK = path.join(dir, 'check-echoed-header-a6.mjs');
const FILES = { q: 'src/journalism-quality.js', i: 'src/index.js' };
const src = { q: fs.readFileSync(path.join(root, FILES.q), 'utf8'), i: fs.readFileSync(path.join(root, FILES.i), 'utf8') };

const M = (file, name, anchor, replacement) => ({ file, name, anchor, replacement });
const R = String.raw;
const RE = R`const _ECHOED_HEADER = /^FIELD GAME BRIEF\b[^\n]*(?:\n[^\n]+){0,2}\n[ \t]*\n/i;`;
const WRAP = R`  return jqStripEchoedHeader(s
    .replace(/^#{1,6}\s+/gm, '')          // # ## ### headers
    .replace(/\*\*(.+?)\*\*/g, '$1')      // **bold**
    .replace(/__(.+?)__/g, '$1')          // __bold__
    .replace(/` + '`(.+?)`' + R`/g, '$1')            // ` + '`inline code`' + R`
    .replace(/^[-*+]\s+/gm, '')           // bullet list markers
    .replace(/\n{3,}/g, '\n\n')           // collapse triple newlines
    .trim());`;
const FIRST = R`  return s
    .replace(/^#{1,6}\s+/gm, '')          // # ## ### headers
    .replace(/\*\*(.+?)\*\*/g, '$1')      // **bold**
    .replace(/__(.+?)__/g, '$1')          // __bold__
    .replace(/` + '`(.+?)`' + R`/g, '$1')            // ` + '`inline code`' + R`
    .replace(/^[-*+]\s+/gm, '')           // bullet list markers
    .replace(/\n{3,}/g, '\n\n')           // collapse triple newlines
    .trim();`;

const MUTANTS = [
  // the pattern
  M('q', 'the match is case-sensitive (mixed-case headers stay)', RE, RE.replace(/\/i;$/, '/;')),
  M('q', 'the word boundary after BRIEF is dropped (FIELD GAME BRIEFING is stripped)', R`/^FIELD GAME BRIEF\b[^\n]*`, R`/^FIELD GAME BRIEF[^\n]*`),
  M('q', 'the match is no longer anchored to the start (a refusal that quotes the phrase is cut)', R`/^FIELD GAME BRIEF\b`, R`/FIELD GAME BRIEF\b`),
  M('q', 'a block of three lines is no longer recognised (two extra lines become one)', R`(?:\n[^\n]+){0,2}`, R`(?:\n[^\n]+){0,1}`),
  M('q', 'the block may be any number of lines (prose is eaten up to the next blank line)', R`(?:\n[^\n]+){0,2}`, R`(?:\n[^\n]+){0,9}`),
  M('q', 'the blank line after the block is optional (a header that runs into the prose is cut anyway)', R`\n[ \t]*\n/i;`, R`(?:\n[ \t]*\n)?/i;`),
  M('q', 'the header phrase is no longer required (any first line starts a block)', R`/^FIELD GAME BRIEF\b[^\n]*`, R`/^[^\n]*`),
  // the bound and the edges
  M('q', 'the 200 character bound is removed', R` || m[0].length > _ECHOED_HEADER_MAX`, ''),
  M('q', 'the bound is 60 characters (a stored header block is longer)', R`const _ECHOED_HEADER_MAX = 200;`, R`const _ECHOED_HEADER_MAX = 60;`),
  M('q', 'the whitespace after the removed block stays', R`return t.slice(m[0].length).replace(/^\s+/, '');`, R`return t.slice(m[0].length);`),
  M('q', 'the header block is returned and the prose is dropped', R`return t.slice(m[0].length).replace(/^\s+/, '');`, R`return t.slice(0, m[0].length).replace(/^\s+/, '');`),
  M('q', 'blank lines before the header are not tolerated', R`const t = text.replace(/^\s+/, '');`, R`const t = text;`),
  M('q', 'an unmatched text comes back with its leading whitespace removed', R`if (m === null || m[0].length > _ECHOED_HEADER_MAX) return text;`, R`if (m === null || m[0].length > _ECHOED_HEADER_MAX) return t;`),
  M('q', 'a value that is not a string is no longer passed through', R`if (typeof text !== 'string') return text;`, ''),
  // the wiring in src/index.js
  M('i', 'stripMarkdown no longer calls the strip', WRAP, FIRST),
  M('i', 'stripMarkdown strips the header first, before the markdown that wraps it comes off', WRAP, FIRST.replace('return s\n', 'return jqStripEchoedHeader(s)\n')),
  M('i', 'the pre-game validator (single call) judges the unstripped text', R`validatePreGameBrief(jqStripEchoedHeader(_pgProse), {`, R`validatePreGameBrief(_pgProse, {`),
  M('i', 'the pre-game validator (batch) judges the unstripped text', R`validatePreGameBrief(jqStripEchoedHeader(text), { label: lbl,`, R`validatePreGameBrief(text, { label: lbl,`),
  M('i', 'the import of the strip is removed', '  stripEchoedHeader as jqStripEchoedHeader,\n', ''),
];

let bad = 0; const problems = [];
const TMP = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'mutate-echoed-header-a6-')));
process.on('exit', () => fs.rmSync(TMP, { recursive: true, force: true }));
function runWith(qBody, iBody) {
  const qf = path.join(TMP, 'quality.mutant.js'), xf = path.join(TMP, 'index.mutant.js');
  fs.writeFileSync(qf, qBody); fs.writeFileSync(xf, iBody);
  const r = spawnSync(process.execPath, [CHECK, '--quality', qf, '--index', xf, '--fail-fast'], { cwd: root, encoding: 'utf8', timeout: 120000 });
  return { status: r.status, out: `${r.stdout}${r.stderr}`, timedOut: r.error !== undefined && r.error.code === 'ETIMEDOUT' };
}
const clean = runWith(src.q, src.i);
const m = /^ok (\d+) assertions/m.exec(clean.out);
if (clean.status !== 0 || m === null || Number(m[1]) < MIN_ASSERTIONS) { bad++; problems.push(`CONTROL unmodified copies did not pass with at least ${MIN_ASSERTIONS} assertions: ${clean.out.slice(0, 300)}`); }
const comment = runWith(`${src.q}\n// harmless\n`, `${src.i}\n// harmless\n`);
if (comment.status !== 0) { bad++; problems.push('CONTROL a comment-only change turned the check red'); }

let caught = 0;
for (const mu of MUTANTS) {
  const text = src[mu.file];
  const count = text.split(mu.anchor).length - 1;
  if (count !== 1) { console.error(`ANCHOR for "${mu.name}" occurs ${count} times in ${FILES[mu.file]}, not once`); process.exit(2); }
  const at = text.indexOf(mu.anchor);
  const mutated = text.slice(0, at) + mu.replacement + text.slice(at + mu.anchor.length);
  if (mutated === text) { console.error(`mutant "${mu.name}" did not change the text`); process.exit(2); }
  const r = mu.file === 'q' ? runWith(mutated, src.i) : runWith(src.q, mutated);
  const failed = (/^\s*FAIL\s+(.*)$/m.exec(r.out) || [])[1] || (r.timedOut ? 'TIMED OUT' : (/(?:Syntax)?Error[^\n]*/.exec(r.out) || [''])[0]);
  if (r.status !== 0 && !r.timedOut) { caught++; console.log(`CAUGHT   ${mu.name}\n           by: ${failed.slice(0, 130)}`); }
  else { bad++; problems.push(`NOT CAUGHT ${mu.name}`); console.log(`NOT CAUGHT ${mu.name}`); }
}
console.log(`\n${caught} of ${MUTANTS.length} mutations caught; controls ${bad === 0 ? 'ok' : 'see below'}; ${MIN_ASSERTIONS} assertions required of the clean copy`);
if (bad) { console.log(problems.join('\n')); process.exit(1); }
