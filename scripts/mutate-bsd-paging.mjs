// Rule 90 for src/bsd-paging.js and its wiring: break one claim at a time in the file, run scripts/check-bsd-paging.mjs, require it to go red; the file is restored afterwards.
// A mutant whose anchor is not in the file exactly once is NOT APPLIED and fails the run. Usage: node scripts/mutate-bsd-paging.mjs
import { readFileSync, writeFileSync, copyFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const MUTANTS = [
  ['a strategy that adds nothing is kept (loop risk)', 'src/bsd-paging.js', "if (fresh.length === 0) { dead.add(name); continue; }", "if (false) { dead.add(name); continue; }"],
  ['duplicates accepted', 'src/bsd-paging.js', "got.filter((r) => !seen.has(keyOf(r)))", "got"],
  ['the next link not followed', 'src/bsd-paging.js', "const nxt = lastJson?.next;", "const nxt = undefined;"],
  ['the page strategy dropped', 'src/bsd-paging.js', "['next', 'page', 'offset']", "['next', 'offset']"],
  ['the offset strategy dropped', 'src/bsd-paging.js', "['next', 'page', 'offset']", "['next', 'page']"],
  ['a refused limit not retried without it', 'src/bsd-paging.js', "if (first.status !== 200 || rowsOf(first.json) === null) { calls++; useLimit = false; first = await get({}); }", ""],
  ['limit kept after the vendor refused it', 'src/bsd-paging.js', "get(useLimit ? { limit: pageSize, page: nextPage } : { page: nextPage })", "get({ limit: pageSize, page: nextPage })"],
  ['completeness always true', 'src/bsd-paging.js', "complete: rows.length >= declared, strategy", "complete: true, strategy"],
  ['no count called complete', 'src/bsd-paging.js', "return { ok: true, rows, declared, complete: null, strategy: null, calls, firstJson: first.json };\n    let strategy", "return { ok: true, rows, declared, complete: true, strategy: null, calls, firstJson: first.json };\n    let strategy"],
  ['the call bound removed', 'src/bsd-paging.js', "if (dead.has(name) || calls >= maxCalls) continue;", "if (dead.has(name)) continue;"],
  ['an empty results read as unknown', 'src/bsd-paging.js', "if (v) return Array.isArray(v) ? v : null;", "if (Array.isArray(v) && v.length) return v;"],
  ['the route not paging', 'src/index.js', "const all = await readAllPages(getPage);", "const all = await readAllPages(async (q) => (q.limit !== undefined || q.page !== undefined || q.offset !== undefined || q.url ? { status: 400, json: undefined } : getPage(q)));"],
  ['the route not stating completeness', 'src/index.js', "'X-Broadcast-Complete': all.complete === null ? 'unknown' : String(all.complete),\n", ""],
];
let caught = 0; const problems = [];
for (const [name, file, find, replace] of MUTANTS) {
  const path = join(ROOT, file), backup = path + '.mutbak';
  const text = readFileSync(path, 'utf8');
  const n = text.split(find).length - 1;
  if (n !== 1) { problems.push(`NOT APPLIED  ${name}: the anchor occurs ${n} times`); continue; }
  copyFileSync(path, backup);
  try {
    writeFileSync(path, text.replace(find, () => replace));
    const r = spawnSync(process.execPath, [join(ROOT, 'scripts/check-bsd-paging.mjs')], { encoding: 'utf8', timeout: 60000 });
    if (r.status === 0) problems.push(`SURVIVED     ${name}`); else { caught++; console.log(`CAUGHT       ${name}`); }
  } finally { copyFileSync(backup, path); rmSync(backup, { force: true }); }
}
console.log(`\n${MUTANTS.length} mutations: ${caught} caught, ${problems.length} not (survived or not applied)`);
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
