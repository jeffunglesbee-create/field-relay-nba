#!/usr/bin/env node
// Breaks gio-journalism-deploy-diff-2026-12-31.mjs on purpose. No request is made.
//
// Each run compares the BEFORE file with a copy of the saved AFTER file in which ONE thing was changed. The unchanged AFTER file must
// pass; every changed copy must exit 1 AND print the one failure line that names its change. A changed copy that fails for another
// reason is NOT CAUGHT here. Every change asserts that it found its anchor and that the copy differs from the saved file.
//
//   node outbox/gio-journalism-deploy-diff-2026-12-31.break.mjs
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import path from 'node:path';

const here = (name) => fileURLToPath(new URL(name, import.meta.url));
const SCRIPT = here('./gio-journalism-deploy-diff-2026-12-31.mjs');
const AFTER_FILE = here('./gio-journalism-after-deploy-2026-12-31.json');
const before = JSON.parse(readFileSync(here('./gio-journalism-before-deploy-2026-12-31.json'), 'utf8'));
const afterText = readFileSync(AFTER_FILE, 'utf8');
const dir = mkdtempSync(path.join(tmpdir(), 'gio-diff-break-'));
const PRESTON = 'efl championship_2026-12-12_e401880094';

const anchor = (value, what) => { if (value === undefined || value === null || value === -1) throw new Error(`anchor not found: ${what}`); return value; };
const twin = (d, b) => anchor(d.briefs.find((x) => x.url === b.url), `the AFTER brief of ${b.id}`);
const preston = () => anchor(before.briefs.find((x) => x.id === PRESTON), PRESTON);

const changes = [
  { name: 'a decided game takes another label', expect: 'a story label changed that is not the level finish: "Routine hold" to "Late heist"',
    apply: (d) => { anchor(d.briefs.find((x) => x.label === 'Routine hold'), 'a brief labelled Routine hold').label = 'Late heist'; } },
  { name: 'a level finish is served under another label', expect: 'a story label changed that is not the level finish: "Routine hold" to "Quiet crack"',
    apply: (d) => { const b = anchor(before.briefs.find((x) => x.label === 'Routine hold' && twin(d, x).label === 'Level finish'), 'a brief that became a level finish'); twin(d, b).label = 'Quiet crack'; } },
  { name: 'a changed quote does not begin with the old one', expect: `${PRESTON}: a quoted line changed and does not begin with the old one`,
    apply: (d) => { const a = twin(d, preston()); if (a.quotes[0].excerpt === preston().quotes[0].excerpt) throw new Error('anchor not found: the Preston quote did not change'); a.quotes[0].excerpt = 'Kavuma-Mcqueen secured a 1-0 win.'; } },
  { name: 'a brief text changes in a way the script does not name', expect: 'the brief text changed in a way this script does not name',
    apply: (d) => { const b = anchor(before.briefs.find((x) => x.quotes.length === 0 && twin(d, x).text === x.text), 'an unchanged brief with no quoted line'); twin(d, b).text += ' One more sentence.'; } },
  { name: 'one brief is not answered', expect: '1 brief(s) were not read',
    apply: (d) => { d.briefs = d.briefs.slice(1); } },
  { name: "a recap writers' packet is over the cap", expect: 'estimated tokens, over the cap of 540',
    apply: (d) => { d.briefs[0].packetTokens = 541; } },
  { name: 'a cut quote is still printed (the change not deployed for one brief)', expect: `${PRESTON}: the brief prints a quote that ends at a lone capital: "R."`,
    apply: (d) => { const i = anchor(d.briefs.findIndex((x) => x.url === preston().url), 'the Preston brief'); d.briefs[i] = JSON.parse(JSON.stringify(preston())); } },
  { name: 'the whole quote is printed past the numeral limit (the budget not applied)', expect: `${PRESTON}: the served text is not what the numeral budget makes of the BEFORE clauses with the new quote`,
    apply: (d) => {
      const b = preston(); const a = twin(d, b); const cb = anchor(b.clauses.find((c) => c.role === 'callback'), 'the Preston quoted line');
      const text = cb.text.replace(`"${b.quotes[0].excerpt}"`, `"${a.quotes[0].excerpt}"`);
      if (text === cb.text) throw new Error('anchor not found: the cut quote in the Preston quoted line');
      a.clauses = b.clauses.map((c) => (c === cb ? { role: c.role, text } : c)); a.text = a.clauses.map((c) => c.text).join(' ');
    } },
];

const run = (file) => { const r = spawnSync(process.execPath, [SCRIPT, '--after', file], { encoding: 'utf8' }); return { code: r.status, out: `${r.stdout}${r.stderr}` }; };
const resultOf = (out) => out.slice(out.lastIndexOf('RESULT:')).trim().split('\n').map((l) => (l.length > 240 ? `${l.slice(0, 240)} ...` : l)).join('\n    ');

let ok = true;
const base = run(AFTER_FILE);
const basePass = base.code === 0 && /^RESULT: PASS$/m.test(base.out);
console.log(`[unchanged AFTER file] exit ${base.code}: ${basePass ? 'PASS, as it must' : 'DID NOT PASS'}`);
if (!basePass) { ok = false; console.log(`    ${resultOf(base.out)}`); }
let caught = 0;
changes.forEach((c, i) => {
  const d = JSON.parse(afterText);
  c.apply(d);
  const text = JSON.stringify(d);
  if (text === JSON.stringify(JSON.parse(afterText))) throw new Error(`change ${i + 1} changed nothing`);
  const file = path.join(dir, `changed-${i + 1}.json`);
  writeFileSync(file, text);
  const r = run(file);
  const hit = r.code === 1 && r.out.includes(c.expect);
  if (hit) caught++; else ok = false;
  console.log(`[${i + 1}. ${c.name}] exit ${r.code}: ${hit ? 'CAUGHT' : 'NOT CAUGHT'} (needs exit 1 and the line: ${c.expect})`);
  console.log(`    ${resultOf(r.out)}`);
});
console.log(`${caught} of ${changes.length} changes caught; the unchanged file ${basePass ? 'passes' : 'does not pass'}`);
console.log(ok ? 'RESULT: PASS (every change is caught by the line that names it)' : 'RESULT: FAIL');
process.exit(ok ? 0 : 1);
