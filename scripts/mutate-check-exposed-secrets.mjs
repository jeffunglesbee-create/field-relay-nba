#!/usr/bin/env node
// Rule 90 for scripts/check-exposed-secrets.mjs: the added passes are not trusted until each has been made to fail on purpose.
//
// docs/CC-CMD-2026-12-12-pat-regenerated-install.md task 6b. The checker's digestsIn gained passes that find a value fused to a name (KEY=V),
// inside a URL credential (https://x-access-token:V@host), after a colon (token:V) and before a full stop (V.). Each mutant below breaks one
// piece of that, in a COPY of the checker, and the copy's own --self-test must then exit non-zero (or hang, for the one mutant whose whole
// point is that the unguarded code is quadratic). Before any result is reported the harness asserts for every mutant that its anchor occurs
// exactly once in the source and that the copy differs from the original ("NOT CAUGHT" with nothing mutated is worse than no test), and it runs
// the unmutated copy first, which has to pass.
//
// Not mutated, on purpose, and why: the `seen` set (it only avoids hashing a string twice, so the output is identical with or without it), the
// 8-character floor in front of the passes (a piece is never longer than its token and `add` takes nothing shorter) and NON_TOKEN (splitting a
// token with no such character returns the token, which `seen` has already taken). Also not mutated: the `extra` argument handed on to the base64
// recursion (it matters only for a base64 run inside a binary file, where the decoded text would get the new passes). A mutation that changes
// nothing a caller can see is not a test of anything.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const SRC = path.join(here, 'check-exposed-secrets.mjs');
const original = fs.readFileSync(SRC, 'utf8');

const MUTANTS = [
  ['the whole token is not trimmed of prose punctuation (V. and **V** are missed for a dotted value with no separator)', '    if (EDGE_PROSE.test(tok)) add(trimProse(tok));\n', '\n'],
  ['the leading edge is not trimmed', "t.replace(/^[^A-Za-z0-9+/=_-]+/, '').replace(/[^A-Za-z0-9+/=_-]+$/, '')", "t.replace(/[^A-Za-z0-9+/=_-]+$/, '')"],
  ['the trailing edge is not trimmed', "t.replace(/^[^A-Za-z0-9+/=_-]+/, '').replace(/[^A-Za-z0-9+/=_-]+$/, '')", "t.replace(/^[^A-Za-z0-9+/=_-]+/, '')"],
  ['the trim strips base64 padding (= is not kept at an edge)', "t.replace(/^[^A-Za-z0-9+/=_-]+/, '').replace(/[^A-Za-z0-9+/=_-]+$/, '')", "t.replace(/^[^A-Za-z0-9+/=_-]+/, '').replace(/[^A-Za-z0-9+/_-]+$/, '')"],
  ['= is not a separator (KEY=V)', 'tok.matchAll(/[=:@]/g)', 'tok.matchAll(/[:@]/g)'],
  [': is not a separator (token:V)', 'tok.matchAll(/[=:@]/g)', 'tok.matchAll(/[=@]/g)'],
  ['@ is not a separator (https://x-access-token:V@host)', 'tok.matchAll(/[=:@]/g)', 'tok.matchAll(/[=:]/g)'],
  ['only neighbouring stretches are taken (a value with = inside a URL credential is missed)', 'const all = seps.length <= 12;', 'const all = false;'],
  ['the 12-separator cap is removed (candidates grow quadratically)', 'const all = seps.length <= 12;', 'const all = true;'],
  ['a piece between separators is not trimmed (KEY=V. is missed for a padded value)', 'add(piece); add(trimProse(piece));', 'add(piece);'],
  ['the long-token guard is lowered so an ordinary URL credential is skipped', 'if (tok.length < 8 || tok.length > 260) continue;', 'if (tok.length < 8 || tok.length > 26) continue;'],
  ['the long-token guard is removed (quadratic on a long run of punctuation)', 'if (tok.length < 8 || tok.length > 260) continue;', 'if (tok.length < 8) continue;'],
  ['the edge-punctuation gate never opens (V. and **V** are missed for a dotted value with no separator)', 'const EDGE_PROSE = /^[^A-Za-z0-9+/=_-]|[^A-Za-z0-9+/=_-]$/;', 'const EDGE_PROSE = /^$/;'],
  ['the separator gate does not open for a colon-only token (token:V is missed for a padded value)', 'const SEP = /[=:@]/;', 'const SEP = /[=@]/;'],
  ['pass (b) is removed (a value in a path or a pipeline is missed)', "    if (NON_TOKEN.test(tok)) for (const p of tok.split(/[^A-Za-z0-9_-]+/)) add(p);\n", '\n'],
  ['pass (b) also splits on - and _ (a hyphenated value is broken apart)', "tok.split(/[^A-Za-z0-9_-]+/)", "tok.split(/[^A-Za-z0-9]+/)"],
  ['the scan loop gives binary files the new passes (the scan of 1.3 GB of PNG more than doubles)', 'const extra = TEXT_NAME.test(f) || !isBinary(text);', 'const extra = true;'],
  ['a source file holding a NUL byte is treated as binary again', 'const extra = TEXT_NAME.test(f) || !isBinary(text);', 'const extra = !isBinary(text);'],
  ['digestsIn ignores its extra argument (binary gets the new passes)', '    if (!extra) continue;\n', '\n'],
  ['isBinary looks for the wrong byte', "text.includes('\\0')", "text.includes('\\u0001')"],
  ['the scan loop stops reading binary files (coverage lost)', 'const perLine = lines.map(l => digestsIn(l, 0, extra));', 'const perLine = lines.map(l => (extra ? digestsIn(l, 0, extra) : new Map()));'],
  ['--list is not honoured (it runs as the gate and exits 1 over budget)', "if (process.argv.includes('--list')) {", "if (process.argv.includes('--listing')) {"],
  ['--list drops the file names', 'for (const w of where.get(e.sha)) console.log(`  ${w}`);', ''],
  ['--list prints the text of the files it names', 'for (const w of where.get(e.sha)) console.log(`  ${w}`);', "for (const w of where.get(e.sha)) { console.log(`  ${w}`); console.log(readFileSync(w.split(' (')[0], 'utf8')); }"],
];

function selfTestOn(file) {
  return spawnSync(process.execPath, [file, '--self-test'], { encoding: 'utf8', cwd: root, timeout: 25000 });
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'exposed-secrets-mutants-'));
let bad = 0;
try {
  const copy = path.join(dir, 'check-exposed-secrets.mjs');
  fs.writeFileSync(copy, original);
  const base = selfTestOn(copy);
  if (base.status !== 0) {
    console.log('BASELINE FAILED: the unmutated self-test does not pass, so no mutant result means anything');
    console.log((base.stdout || '').split('\n').filter((l) => l.startsWith('FAIL')).join('\n'));
    process.exit(1);
  }
  console.log(`baseline  unmutated self-test passes (${(base.stdout.match(/^PASS/gm) || []).length} checks)`);

  let caught = 0;
  MUTANTS.forEach(([name, from, to], i) => {
    const hits = original.split(from).length - 1;
    if (hits !== 1) { console.log(`ANCHOR ERROR  #${i + 1} ${name}: anchor occurs ${hits} times, needs exactly 1`); bad++; return; }
    const mutated = original.replace(from, () => to);
    if (mutated === original) { console.log(`NOT APPLIED  #${i + 1} ${name}`); bad++; return; }
    fs.writeFileSync(copy, mutated);
    const r = selfTestOn(copy);
    if (r.status === 0) { console.log(`NOT CAUGHT   #${i + 1} ${name}`); bad++; return; }
    caught++;
    const first = (r.stdout || '').split('\n').find((l) => l.startsWith('FAIL'));
    console.log(`caught       #${i + 1} ${name}  <- ${first ? first.slice(6, 90) : (r.status === null ? '(timed out: the blow-up the guard prevents)' : '(crashed)')}`);
  });
  console.log(`\nmutants: ${caught} of ${MUTANTS.length} caught, anchors unique and applied for ${MUTANTS.length - bad}`);
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
process.exit(bad === 0 ? 0 : 1);
