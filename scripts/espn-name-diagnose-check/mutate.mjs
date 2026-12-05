// Rule 90 for scripts/espn-name-diagnose.mjs: each mutant breaks one rule or one counter, and the self-test or the offline
// integration check must go red for it. Every anchor must occur exactly once (a harness that mutates nothing proves nothing),
// and the baseline must be green first. Run: node scripts/espn-name-diagnose-check/mutate.mjs   (a few seconds; request spacing is patched to 0)
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const here = path.dirname(new URL(import.meta.url).pathname);
const SRC = path.join(here, '..');
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), 'diag-mut-'));
const DIAG = fs.readFileSync(path.join(SRC, 'espn-name-diagnose.mjs'), 'utf8');
const PROBE = fs.readFileSync(path.join(SRC, 'espn-string-form-probe.mjs'), 'utf8');
function once(text, anchor, label) {
  const n = text.split(anchor).length - 1;
  if (n !== 1) { console.error(`HARNESS ERROR: anchor for ${label} occurs ${n} times, not 1`); process.exit(3); }
}
function patch(text, anchor, repl, label) { once(text, anchor, label); return text.replace(anchor, () => repl); }
const SPEED = ['const DELAY_MS = 300;', 'const DELAY_MS = 0;'];
function build(name, diagMut, probeMut) {
  const dir = path.join(WORK, 'm-' + name); fs.mkdirSync(dir);
  let d = patch(DIAG, SPEED[0], SPEED[1], 'speed patch');
  let p = PROBE;
  if (diagMut) d = patch(d, diagMut[0], diagMut[1], name);
  if (probeMut) p = patch(p, probeMut[0], probeMut[1], name);
  fs.writeFileSync(path.join(dir, 'espn-name-diagnose.mjs'), d);
  fs.writeFileSync(path.join(dir, 'espn-string-form-probe.mjs'), p);
  return dir;
}
function selfTest(dir) {
  const r = spawnSync('node', [path.join(dir, 'espn-name-diagnose.mjs'), '--self-test'], { encoding: 'utf8', timeout: 60000 });
  return { status: r.status, pass: (r.stdout.match(/^PASS /gm) || []).length, fails: (r.stdout.match(/^FAIL .*/gm) || []).map(x => x.slice(0, 90)), tail: r.stdout.trim().split('\n').pop() };
}
function integration(dir) {
  const r = spawnSync('node', [path.join(here, 'integration.mjs'), dir], { encoding: 'utf8', timeout: 170000 });
  return { status: r.status, fails: (r.stdout.match(/^FAIL .*/gm) || []).map(x => x.slice(0, 100)) };
}
const base = build('clean');
const bs = selfTest(base); const bi = integration(base);
console.log(`BASELINE clean: self-test status ${bs.status}, ${bs.pass} PASS; integration status ${bi.status}`);
if (bs.status !== 0 || bi.status !== 0) { console.error('baseline is not green, stop'); process.exit(4); }
const D = (anchor, repl) => [anchor, repl];
const MUTANTS = [
  ['no-o-slash-fold', D("const STRONG = { 'ø': 'o', 'Ø': 'o', ", 'const STRONG = { ')],
  ['exact-class-off', D("if (last && b === last) return 'EXACT_AFTER_STRONG_FOLD';", "if (false) return 'EXACT_AFTER_STRONG_FOLD';")],
  ['suffix-jr-missing', D('const SUFFIX = / (jr|sr|ii|iii|iv)$/;', 'const SUFFIX = / (sr|ii|iii|iv)$/;')],
  ['lev-threshold-zero', D('lev(b, last) <= 2', 'lev(b, last) <= 0')],
  ['lev-length-floor-removed', D('b.length >= 5 && last.length >= 5 && lev', 'b.length >= 1 && last.length >= 1 && lev')],
  ['token-run-as-substring', D("(' ' + full + ' ').includes(' ' + b + ' ')", 'full.includes(b)')],
  ['initials-compare-inverted', D("if (bi[i] !== ei[i]) return 'inconsistent';", "if (bi[i] === ei[i]) return 'inconsistent';")],
  ['inconsistent-verdict-dropped', D("if (ownHits.length) return 'SURNAME_HIT_INITIALS_INCONSISTENT';", "if (false) return 'SURNAME_HIT_INITIALS_INCONSISTENT';")],
  ['compound-surname-read-as-initials', D('return initialsOf(t.slice(0, Math.max(0, t.length - n)));', 'return initialsOf(t.slice(0, Math.max(0, t.length - 1)));')],
  ['pickEvenly-floor', D('out.push(list[Math.round(i * (list.length - 1) / (n - 1))]);', 'out.push(list[Math.floor(i * list.length / n)]);')],
  ['all-keyevent-types', D('KEY_TYPES.has(e.type.type)', 'true')],
  ['flat-teams-shape-gone', D(': arr(data && data.teams)', ': []')],
  ['displayName-source-gone', D("(a.displayName ? a.displayName : '')", "''")],
  ['one-of-17-dropped', D(",\n  ['J. Russell Rowe', 9013, 'Russell Rowe', 'ligue1'], ['A. Dønnum', 1950, 'Dønnum', 'ligue1'],\n];", ",\n  ['J. Russell Rowe', 9013, 'Russell Rowe', 'ligue1'],\n];")],
  ['red-exit-removed', D('if (t.notOk > 0) {', 'if (false) {')],
  ['ok200-never-counted', D('if (status === 200) t.ok200++;', 'if (status === 200) t.ok200 += 0;')],
  ['origin-header-added', D("headers: { 'User-Agent': UA, 'Accept': 'application/json' }", "headers: { 'User-Agent': UA, 'Accept': 'application/json', 'Origin': 'https://www.espn.com' }")],
  ['fallback-always-on', D('if (withFallback && roster.length < MIN_PLAUSIBLE_ROSTER_SIZE) {', 'if (withFallback) {')],
  ['wrong-bsd-event', D('const WC_EVENT = 8346;', 'const WC_EVENT = 8347;')],
  ['uefa-lookback-27', D('const UEFA_LOOKBACK_DAYS = 28;', 'const UEFA_LOOKBACK_DAYS = 27;')],
  ['summary-sample-11', D('const SUMMARY_SAMPLE = 12;', 'const SUMMARY_SAMPLE = 11;')],
  ['other-pools-not-searched', D("const otherHits = hitsFor(bsdName, bsdSurname, others);", "const otherHits = hitsFor(bsdName, bsdSurname, []);")],
  ['other-pool-seen-not-seeded', D("const seen = new Set(pools[comp].map(a => a.id));", "const seen = new Set();")],
  ['probe-import-guard-removed', null, D("if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {", 'if (true) {')],
];
let notCaught = 0;
for (const [name, dm, pm] of MUTANTS) {
  const dir = build(name, dm, pm);
  const st = selfTest(dir);
  let how;
  if (st.status !== 0 || st.pass !== bs.pass) how = `self-test (${st.status !== 0 ? 'exit ' + st.status : 'PASS count ' + st.pass + ' != ' + bs.pass}${st.fails.length ? '; ' + st.fails[0] : ''})`;
  else {
    const it = integration(dir);
    if (it.status !== 0) how = `integration (${it.fails[0] || 'exit ' + it.status})`;
    else { how = 'NOT CAUGHT'; notCaught++; }
  }
  console.log(`${how.startsWith('NOT') ? 'NOT CAUGHT' : 'CAUGHT    '}  ${name}  <- ${how}`);
}
console.log(`mutants: ${MUTANTS.length}, caught: ${MUTANTS.length - notCaught}, not caught: ${notCaught}`);
process.exit(notCaught ? 1 : 0);
