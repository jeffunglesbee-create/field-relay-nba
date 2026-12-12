#!/usr/bin/env node
// Is a secret's literal anywhere in the git history of a set of repositories?
//
//   node scripts/secret-history-scan.mjs --env CBBD_API_KEY --owner <owner> --repos a,b,c [--info-url URL] [--json PATH]
//   node scripts/secret-history-scan.mjs --self-test
//   (test only)  --local name=/path/to/repo.git   scans that directory instead of cloning
//
// WHY IT EXISTS (2026-12-12). The CBBD key was added as a GitHub secret on 2026-12-02, and every claim about where it
// could be found stopped at "not checked in git history: the value is not in this session". A runner holds the value, so
// the runner asks the question, and the answer is a count per repository, never the value.
//
// WHAT IT DOES. For each repository: a bare mirror clone (refs/heads, tags and the refs/pull/* GitHub advertises), then
// the whole patch text of every commit on every ref, streamed through a literal search for each spelling of the
// secret. `git log --all --cc --text -U0`: every ref, merge commits as combined diffs, binary files as text, no context
// lines (an unchanged line was added by some commit, and that commit's diff is scanned). Commit messages are scanned too.
//
// WHAT IT NEVER DOES. It never prints, writes or stores a line of the history or any form of the secret: a hit records
// the commit, the path, whether the line was added or removed, and which SPELLING matched. Before anything is written
// it checks the output text for every spelling and refuses to write if one is there.
//
// COMPLETENESS IS CHECKED, NOT ASSUMED. The number of commits it read must equal `git rev-list --all --count`, and git
// must exit 0; otherwise the repository is an ERROR, not a clean result (a stream that ended early reads as "no hits").
//
// NOT COVERED, and said in the output (Rule 91): objects no ref reaches (a force-pushed-away commit GitHub still
// holds); issue, PR and review text; Actions logs and artifacts (GitHub masks a secret in logs); Drive and chat
// history; spellings other than the four below (base64, a value split across lines).
//
// Exit codes: 0 scanned everything, no hit; 3 at least one hit; 1 an error or an incomplete scan.

import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const SENTINEL = '@@FIELD-SCAN-COMMIT@@';

// The spellings of a secret that could appear in a file: as is, JSON-escaped, URL-encoded, and the first 12 characters
// of a long one (a truncated echo). Same four as keyForms in scripts/cbb-live-verify.mjs; copied, not imported, because
// that module runs its live checks on import (found 2026-12-12: importing it wrote two artifact files).
export function formsOf(secret) {
  const out = [];
  const add = (label, value) => { if (value && !out.some((f) => f.value === value)) out.push({ label, value }); };
  if (typeof secret !== 'string' || secret === '') return out;
  add('literal', secret);
  add('json-escaped', JSON.stringify(secret).slice(1, -1));
  add('url-encoded', encodeURIComponent(secret));
  if (secret.length >= 16) add('prefix12', secret.slice(0, 12));
  return out;
}

// The patch text is read as latin1 (one char per byte, no decoding errors across chunk boundaries), so each needle is
// the latin1 reading of the form's UTF-8 bytes.
const needleOf = (value) => Buffer.from(value, 'utf8').toString('latin1');

// Scan a text stream of the SENTINEL-delimited log. Never keeps a line.
export async function scanStream(readable, forms, opts = {}) {
  const maxHits = opts.maxHits ?? 200;
  const needles = forms.map((f) => ({ label: f.label, n: needleOf(f.value) }));
  let commits = 0, bytes = 0, hitCount = 0;
  const hits = [];
  let sha = null, path = null, inMsg = false, inHunk = false, cols = 1;
  // A path can itself hold the secret (a file named after a key): it is recorded with the spelling replaced.
  const redact = (s) => { let t = s; for (const nd of needles) t = t.split(nd.n).join('[SECRET]'); return t; };
  const note = (where, kind, label) => { hitCount++; if (hits.length < maxHits) hits.push({ sha, path, where, kind, form: label }); };
  const onLine = (line) => {
    if (line.startsWith(SENTINEL)) { commits++; sha = line.slice(SENTINEL.length, SENTINEL.length + 40); path = null; inMsg = true; inHunk = false; return; }
    if (line.startsWith('diff ')) { inMsg = false; inHunk = false; path = null; return; }
    let where, kind;
    if (inMsg) { where = 'message'; kind = 'message'; }
    else if (line.startsWith('@@')) { inHunk = true; cols = line.startsWith('@@@') ? 2 : 1; return; }
    else if (!inHunk) {
      if (line.startsWith('+++ ')) { const p = line.slice(4); if (p !== '/dev/null') path = redact(p.replace(/^b\//, '')); }
      else if (line.startsWith('--- ')) { const p = line.slice(4); if (p !== '/dev/null' && path === null) path = redact(p.replace(/^a\//, '')); }
      return;
    } else {
      where = 'diff';
      const pre = line.slice(0, cols);
      kind = pre.includes('+') ? 'added' : pre.includes('-') ? 'removed' : 'context';
    }
    for (const nd of needles) if (line.includes(nd.n)) note(where, kind, nd.label);
  };
  readable.setEncoding('latin1');
  let carry = '';
  for await (const chunk of readable) {
    bytes += chunk.length;
    carry += chunk;
    let start = 0, i;
    while ((i = carry.indexOf('\n', start)) !== -1) { onLine(carry.slice(start, i)); start = i + 1; }
    carry = carry.slice(start);
  }
  if (carry) onLine(carry);
  return { commits, bytes, hitCount, hits };
}

// One repository (a bare or ordinary git dir). Throws when the scan cannot be shown complete.
export async function scanRepo(gitDir, forms) {
  const t0 = Date.now();
  const git = (...a) => execFileSync('git', ['-C', gitDir, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 28 });
  const expected = Number(git('rev-list', '--all', '--count').trim());
  const refs = git('for-each-ref', '--format=%(refname)').split('\n').filter(Boolean).length;
  const args = ['-C', gitDir, '-c', 'core.quotepath=off', 'log', '--all', '--cc', '--text', '--no-renames', '--no-ext-diff', '--no-textconv', '-U0', '--no-color', `--format=${SENTINEL}%H%n%B`];
  const child = spawn('git', args, { stdio: ['ignore', 'pipe', 'pipe'] });
  let err = '';
  child.stderr.on('data', (d) => { if (err.length < 2000) err += d; });
  const closed = new Promise((res) => child.on('close', res));
  const r = await scanStream(child.stdout, forms);
  const code = await closed;
  if (code !== 0) throw new Error(`git log exited ${code}: ${err.trim().slice(0, 200)}`);
  if (r.commits !== expected) throw new Error(`read ${r.commits} commits but rev-list --all counts ${expected}`);
  return { refs, commitsExpected: expected, commitsScanned: r.commits, bytes: r.bytes, hitCount: r.hitCount, hits: r.hits, seconds: Math.round((Date.now() - t0) / 1000) };
}

// The vendor's free /info (docs read 2026-12-02: "consumes no calls"): status and the names of the top-level keys, never values.
export async function vendorInfo(key, url) {
  try {
    const r = await fetch(url, { headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' }, redirect: 'manual', signal: AbortSignal.timeout(15000) });
    let keys = null;
    try { const j = await r.json(); keys = j && typeof j === 'object' ? Object.keys(j).sort().slice(0, 20) : null; } catch (_) { keys = null; }
    return { status: r.status, keys };
  } catch (e) { return { status: null, error: String((e && e.name) || 'error') }; }
}

export function assertNoSecret(text, forms) {
  for (const f of forms) if (text.includes(f.value)) throw new Error(`refusing to write: the ${f.label} form of the secret is in the output`);
}

function parseArgs(argv) {
  const a = { repos: [], local: [] };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--env') a.env = argv[++i];
    else if (k === '--owner') a.owner = argv[++i];
    else if (k === '--repos') a.repos = String(argv[++i] || '').split(',').filter(Boolean);
    else if (k === '--info-url') a.infoUrl = argv[++i];
    else if (k === '--json') a.json = argv[++i];
    else if (k === '--local') a.local.push(argv[++i]);
    else if (k === '--self-test') a.selfTest = true;
  }
  return a;
}

async function selfTest() {
  let pass = 0, fail = 0;
  const ok = (name, cond) => { if (cond) pass++; else { fail++; console.log(`FAIL ${name}`); } };
  const S = 'ab+cd/ef=gh"ij\\kl-0123456789QRST';
  const f = formsOf(S);
  ok('four distinct spellings of a special-character secret', f.map((x) => x.label).join() === 'literal,json-escaped,url-encoded,prefix12');
  ok('a plain secret has no distinct json or url spelling', formsOf('Abcdefgh12345678WXYZ').map((x) => x.label).join() === 'literal,prefix12');
  ok('a short secret has no prefix spelling', formsOf('Abc123').map((x) => x.label).join() === 'literal');
  ok('no secret, no spellings', formsOf('').length === 0 && formsOf(undefined).length === 0);
  let threw = false; try { assertNoSecret(`x ${S} y`, f); } catch (_) { threw = true; }
  ok('assertNoSecret refuses output holding a spelling', threw);
  const dir = mkdtempSync(join(tmpdir(), 'shs-'));
  try {
    const g = (...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { stdio: ['ignore', 'pipe', 'pipe'] });
    execFileSync('git', ['init', '-q', '-b', 'main', dir]);
    writeFileSync(join(dir, 'a.txt'), `key=${S}\n`); g('add', '-A'); g('commit', '-q', '-m', 'add');
    writeFileSync(join(dir, 'a.txt'), 'gone\n'); g('add', '-A'); g('commit', '-q', '-m', 'remove');
    const r = await scanRepo(dir, f);
    ok('a secret added then removed is found in history', r.hitCount >= 2 && r.hits.some((h) => h.kind === 'added' && h.path === 'a.txt') && r.hits.some((h) => h.kind === 'removed'));
    ok('both commits were read', r.commitsScanned === 2 && r.commitsExpected === 2);
    ok('the result holds no spelling of the secret', (() => { try { assertNoSecret(JSON.stringify(r), f); return true; } catch (_) { return false; } })());
  } finally { rmSync(dir, { recursive: true, force: true }); }
  console.log(`${pass} of ${pass + fail} passed.`);
  process.exit(fail ? 1 : 0);
}

async function main() {
  const a = parseArgs(process.argv.slice(2));
  if (a.selfTest) return selfTest();
  const secret = a.env ? process.env[a.env] : '';
  if (!secret || secret.length < 8) { console.log(`NOT RUN: ${a.env || '--env'} is empty or too short in this run`); process.exit(1); }
  const forms = formsOf(secret);
  // Every line is checked BEFORE it is printed: a line that holds a spelling is an error, never output.
  const say = (s) => { assertNoSecret(s, forms); console.log(s); };
  const targets = [];
  const tmp = mkdtempSync(join(tmpdir(), 'shs-clones-'));
  for (const l of a.local) { const [name, p] = l.split('='); targets.push({ name, dir: p }); }
  for (const name of a.repos) targets.push({ name, url: `https://github.com/${a.owner}/${name}.git`, dir: join(tmp, `${name}.git`) });
  const report = { at: new Date().toISOString(), secretName: a.env, spellings: forms.map((f) => f.label), repos: [], vendorInfo: null };
  let errors = 0, totalHits = 0, commits = 0, bytes = 0;
  if (a.infoUrl) {
    report.vendorInfo = await vendorInfo(secret, a.infoUrl);
    say(`vendor /info with the key: status ${report.vendorInfo.status}${report.vendorInfo.error ? ` (${report.vendorInfo.error})` : ''}, top-level keys ${JSON.stringify(report.vendorInfo.keys)}`);
  }
  for (const t of targets) {
    try {
      if (t.url) execFileSync('git', ['clone', '--mirror', '--quiet', t.url, t.dir], { stdio: ['ignore', 'ignore', 'pipe'] });
      const r = await scanRepo(t.dir, forms);
      report.repos.push({ name: t.name, ...r });
      totalHits += r.hitCount; commits += r.commitsScanned; bytes += r.bytes;
      say(`${t.name}: ${r.refs} refs, ${r.commitsScanned} of ${r.commitsExpected} commits, ${r.bytes} bytes of patch text, ${r.seconds}s, ${r.hitCount} hit(s)`);
      for (const h of r.hits) say(`  HIT ${t.name} ${h.sha} ${h.where} ${h.kind} ${h.path === null ? '(no path)' : h.path} spelling=${h.form}`);
    } catch (e) {
      errors++;
      report.repos.push({ name: t.name, error: String((e && e.message) || e).slice(0, 300) });
      say(`${t.name}: ERROR ${String((e && e.message) || e).slice(0, 300)}`);
    } finally { try { if (t.url) rmSync(t.dir, { recursive: true, force: true }); } catch (_) { /* a temp dir */ } }
  }
  rmSync(tmp, { recursive: true, force: true });
  const scanned = report.repos.filter((r) => !r.error).length;
  say(`COVERAGE: ${scanned} of ${targets.length} repositories (${targets.map((t) => t.name).join(', ')}), every ref the mirror clone advertised, ${commits} commits, ${bytes} bytes of patch text, ${forms.length} spelling(s): ${forms.map((f) => f.label).join(', ')}. NOT covered: objects no ref reaches, issue and PR text, Actions logs and artifacts, Drive, chats, base64 or a value split across lines.`);
  say(errors ? `RESULT: INCOMPLETE (${errors} repository error(s)); this is not a clean result` : totalHits ? `RESULT: FOUND ${totalHits} hit(s)` : 'RESULT: CLEAN (0 hits in every repository scanned)');
  report.result = errors ? 'incomplete' : totalHits ? 'found' : 'clean';
  // Every field of the report was printed through say() above, which refuses a line holding a spelling; there is no second guard here
  // because a guard no case can make fail does not go in (Rule 90).
  if (a.json) { mkdirSync(join(a.json, '..'), { recursive: true }); writeFileSync(a.json, JSON.stringify(report, null, 1) + '\n'); }
  process.exit(errors ? 1 : totalHits ? 3 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
