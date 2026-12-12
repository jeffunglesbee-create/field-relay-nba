#!/usr/bin/env node
// Rule 90 for scripts/secret-history-scan.mjs: the scan is not trusted until it has failed on purpose.
//
//   node scripts/mutate-secret-history-scan.mjs
//
// Two parts. (1) A control: 19 cases run against the committed scanner and all must pass (real git repositories built in a
// temp dir: a secret added then removed, on a branch only, behind a refs/pull ref only, in a binary file, in a commit
// message only, in a merge commit only, in each non-literal spelling, split across stream chunks, non-ASCII; and the
// failure paths: a repository git cannot read, a commit count that does not add up, and a secret in a path or a name).
// (2) Mutants: each breaks ONE thing in a COPY of the scanner (the anchor must occur exactly once and be applied) and the
// same 19 cases must go red on at least one case. A mutant no case catches is printed NOT CAUGHT and the run fails.
//
// The committed scanner is never edited here.

import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Readable } from 'node:stream';

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = readFileSync(join(HERE, 'secret-history-scan.mjs'), 'utf8');
const S = 'ab+cd/ef=gh"ij\\kl-0123456789QRST';   // special characters, so the JSON and URL spellings differ from the literal
const S2 = 'kéy-ünï-0123456789ABCDEF';           // non-ASCII
const S3 = 'Zk9aQw2LmN7pR4tY8vB3xC6d';           // plain, for the CLI cases
const SENT = '@@FIELD-SCAN-COMMIT@@';
const ENV = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' };

function makeRepo(build) {
  const dir = mkdtempSync(join(tmpdir(), 'shm-'));
  const g = (...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', env: ENV });
  execFileSync('git', ['init', '-q', '-b', 'main', dir], { env: ENV });
  const put = (f, c) => { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), c); };
  const commit = (m) => { g('add', '-A'); g('commit', '-q', '--allow-empty', '-m', m); };
  build({ dir, g, put, commit });
  return dir;
}
const withRepo = async (build, fn) => { const dir = makeRepo(build); try { return await fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); } };
const has = (r, f) => r.hits.some(f);

// Each case: [name, async (mod, file) => boolean].
const CASES = [
  ['C0 a clean repository reads zero hits and both commits', async (m) => withRepo(({ put, commit }) => { put('a.txt', 'x'); commit('one'); put('b.txt', 'y'); commit('two'); },
    async (d) => { const r = await m.scanRepo(d, m.formsOf(S)); return r.hitCount === 0 && r.commitsScanned === 2; })],
  ['C1 added then removed: both the add and the removal are found', async (m) => withRepo(({ put, commit }) => { put('a.txt', `key=${S}\n`); commit('add'); put('a.txt', 'gone\n'); commit('remove'); },
    async (d) => { const r = await m.scanRepo(d, m.formsOf(S)); return has(r, (h) => h.kind === 'added' && h.path === 'a.txt' && h.form === 'literal') && has(r, (h) => h.kind === 'removed' && h.path === 'a.txt'); })],
  ['C2 only on a branch HEAD is not on', async (m) => withRepo(({ g, put, commit }) => { put('a.txt', 'x'); commit('base'); g('checkout', '-q', '-b', 'other'); put('b.txt', `k=${S}`); commit('side'); g('checkout', '-q', 'main'); },
    async (d) => (await m.scanRepo(d, m.formsOf(S))).hitCount > 0)],
  ['C3 only behind a refs/pull ref (the branch is deleted)', async (m) => withRepo(({ g, put, commit }) => { put('a.txt', 'x'); commit('base'); g('checkout', '-q', '-b', 'other'); put('b.txt', `k=${S}`); commit('side'); const sha = g('rev-parse', 'other').trim(); g('checkout', '-q', 'main'); g('update-ref', 'refs/pull/1/head', sha); g('branch', '-q', '-D', 'other'); },
    async (d) => (await m.scanRepo(d, m.formsOf(S))).hitCount > 0)],
  ['C4 inside a binary file', async (m) => withRepo(({ put, commit }) => { put('b.bin', Buffer.concat([Buffer.from([0, 1, 2, 0]), Buffer.from(S), Buffer.from([0, 3, 0])])); commit('bin'); },
    async (d) => (await m.scanRepo(d, m.formsOf(S))).hitCount > 0)],
  ['C5 only in a commit message', async (m) => withRepo(({ put, commit }) => { put('a.txt', 'x'); commit(`fix ${S}`); },
    async (d) => { const r = await m.scanRepo(d, m.formsOf(S)); return has(r, (h) => h.where === 'message') && !has(r, (h) => h.where === 'diff'); })],
  ['C6 only JSON-escaped', async (m) => withRepo(({ put, commit }) => { put('a.json', JSON.stringify(S) + '\n'); commit('json'); },
    async (d) => { const r = await m.scanRepo(d, m.formsOf(S)); return has(r, (h) => h.form === 'json-escaped') && !has(r, (h) => h.form === 'literal'); })],
  ['C7 only URL-encoded', async (m) => withRepo(({ put, commit }) => { put('a.txt', encodeURIComponent(S) + '\n'); commit('url'); },
    async (d) => { const r = await m.scanRepo(d, m.formsOf(S)); return has(r, (h) => h.form === 'url-encoded'); })],
  ['C8 only the first 12 characters (a truncated echo)', async (m) => withRepo(({ put, commit }) => { put('a.txt', S.slice(0, 12) + '\n'); commit('prefix'); },
    async (d) => { const r = await m.scanRepo(d, m.formsOf(S)); return has(r, (h) => h.form === 'prefix12') && !has(r, (h) => h.form === 'literal'); })],
  ['C9 only in a merge commit', async (m) => withRepo(({ g, put, commit }) => { put('a.txt', 'x'); commit('base'); g('checkout', '-q', '-b', 'side'); put('s.txt', 'side'); commit('side'); g('checkout', '-q', 'main'); put('m.txt', 'main'); commit('main'); g('merge', '-q', '--no-ff', '--no-commit', 'side'); put('evil.txt', `k=${S}\n`); g('add', '-A'); g('commit', '-q', '-m', 'merge'); },
    async (d) => { const r = await m.scanRepo(d, m.formsOf(S)); return has(r, (h) => h.path === 'evil.txt' && h.kind === 'added'); })],
  ['C10 the only commit (the root) holds it', async (m) => withRepo(({ put, commit }) => { put('a.txt', `k=${S}\n`); commit('root'); },
    async (d) => (await m.scanRepo(d, m.formsOf(S))).hitCount > 0)],
  ['C11 the secret split across two stream chunks is still found', async (m) => {
    const r = new Readable({ read() {} });
    const parts = [`${SENT}${'a'.repeat(40)}\nmsg\ndiff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -0,0 +1 @@\n+k=`, S.slice(0, 10), S.slice(10) + '\n'];
    const feed = (async () => { for (const p of parts) { r.push(Buffer.from(p, 'latin1')); await new Promise((res) => setTimeout(res, 20)); } r.push(null); })();
    const res = await m.scanStream(r, m.formsOf(S)); await feed;
    return res.hitCount > 0 && res.commits === 1;
  }],
  ['C12 a directory that is not a repository is an error, not a clean result', async (m) => {
    try { await m.scanRepo(join(tmpdir(), 'shm-no-such-dir-' + process.pid), m.formsOf(S)); return false; } catch (_) { return true; }
  }],
  ['C13 a commit message holding the sentinel breaks the count and is an error', async (m) => withRepo(({ put, commit }) => { put('a.txt', 'x'); commit(`oops\n\n${SENT}0000000000000000000000000000000000000000`); },
    async (d) => { try { await m.scanRepo(d, m.formsOf(S)); return false; } catch (_) { return true; } })],
  ['C14 a missing blob in the OLDEST commit (every header printed, git exits non-zero) is an error', async (m) => withRepo(({ g, put, commit }) => { put('a.txt', 'root content ' + Math.random()); commit('root'); put('b.txt', 'second'); commit('two'); const h = g('rev-parse', 'HEAD~1:a.txt').trim(); const p = join(g('rev-parse', '--absolute-git-dir').trim(), 'objects', h.slice(0, 2), h.slice(2)); rmSync(p, { force: true }); },
    async (d) => { try { await m.scanRepo(d, m.formsOf(S)); return false; } catch (_) { return true; } })],
  ['C15 a non-ASCII secret is found', async (m) => withRepo(({ put, commit }) => { put('a.txt', `k=${S2}\n`); commit('utf8'); },
    async (d) => has(await m.scanRepo(d, m.formsOf(S2)), (h) => h.form === 'literal'))],
  ['C16 CLI end to end: exit 3, RESULT FOUND, no spelling in stdout, stderr or the JSON file', async (m, file) => withRepo(({ put, commit }) => { put('a.txt', `k=${S3}\n`); commit('add'); put('a.txt', 'gone\n'); commit('rm'); },
    async (d) => {
      const j = join(d, '..', `shm-out-${process.pid}.json`);
      const r = spawnSync('node', [file, '--env', 'SHS_SECRET', '--local', `fix=${d}`, '--json', j], { env: { ...ENV, SHS_SECRET: S3 }, encoding: 'utf8' });
      const all = r.stdout + r.stderr + (existsSync(j) ? readFileSync(j, 'utf8') : '');
      rmSync(j, { force: true });
      return r.status === 3 && r.stdout.includes('RESULT: FOUND') && !all.includes(S3) && !all.includes(S3.slice(0, 12));
    })],
  ['C17 CLI: a clean repository exits 0 with RESULT CLEAN; an unreadable one exits 1 INCOMPLETE; an unset or too-short secret exits 1 NOT RUN', async (m, file) => withRepo(({ put, commit }) => { put('a.txt', 'x'); commit('clean'); },
    async (d) => {
      const run = (args, env) => spawnSync('node', [file, ...args], { env: { ...ENV, ...env }, encoding: 'utf8' });
      const a = run(['--env', 'SHS_SECRET', '--local', `ok=${d}`], { SHS_SECRET: S3 });
      const b = run(['--env', 'SHS_SECRET', '--local', `ok=${d}`, '--local', 'bad=/nonexistent-shm'], { SHS_SECRET: S3 });
      const c = run(['--env', 'SHS_UNSET', '--local', `ok=${d}`], {});
      const e = run(['--env', 'SHS_SHORT', '--local', `ok=${d}`], { SHS_SHORT: 'abc' });
      return a.status === 0 && a.stdout.includes('RESULT: CLEAN') && b.status === 1 && b.stdout.includes('INCOMPLETE') && c.status === 1 && c.stdout.includes('NOT RUN') && e.status === 1 && e.stdout.includes('NOT RUN');
    })],
  ['C18 CLI: a secret in a FILE PATH, in the repository NAME and in a DIRECTORY NAME never reaches the output', async (m, file) => withRepo(({ put, commit }) => { put(`${S3}.txt`, `${S3}\n`); commit('named after the key'); },
    async (d) => {
      const j = join(d, '..', `shm-out18-${process.pid}.json`);
      const r1 = spawnSync('node', [file, '--env', 'SHS_SECRET', '--local', `fix=${d}`, '--json', j], { env: { ...ENV, SHS_SECRET: S3 }, encoding: 'utf8' });
      const a1 = r1.stdout + r1.stderr + (existsSync(j) ? readFileSync(j, 'utf8') : ''); rmSync(j, { force: true });
      const r2 = spawnSync('node', [file, '--env', 'SHS_SECRET', '--local', `${S3}=${d}`], { env: { ...ENV, SHS_SECRET: S3 }, encoding: 'utf8' });
      const r3 = spawnSync('node', [file, '--env', 'SHS_SECRET', '--local', `x=/nonexistent-${S3}`], { env: { ...ENV, SHS_SECRET: S3 }, encoding: 'utf8' });
      return r1.status === 3 && r1.stdout.includes('[SECRET]') && !a1.includes(S3) && !(r2.stdout + r2.stderr).includes(S3) && !(r3.stdout + r3.stderr).includes(S3);
    })],
];

async function runCases(file) {
  const m = await import(pathToFileURL(file).href);
  const failed = [];
  for (const [name, fn] of CASES) { let ok = false; try { ok = await fn(m, file); } catch (e) { ok = false; } if (!ok) failed.push(name.split(' ')[0]); }
  return failed;
}

// [name, anchor (must occur once), replacement]
const MUTANTS = [
  ['M1 the log does not read every ref (--all dropped)', `'log', '--all', '--cc'`, `'log', '--cc'`],
  ['M2 binary files are not read as text (--text dropped)', `'--cc', '--text', '--no-renames'`, `'--cc', '--no-renames'`],
  ['M3 merge commits show no combined diff (--cc dropped)', `'--all', '--cc', '--text'`, `'--all', '--text'`],
  ['M4 the JSON-escaped spelling is not searched', `add('json-escaped', JSON.stringify(secret).slice(1, -1));`, ``],
  ['M5 the URL-encoded spelling is not searched', `add('url-encoded', encodeURIComponent(secret));`, ``],
  ['M6 the 12-character prefix is not searched', `if (secret.length >= 16) add('prefix12', secret.slice(0, 12));`, ``],
  ['M7 commit messages are not searched', `if (inMsg) { where = 'message'; kind = 'message'; }`, `if (inMsg) { return; }`],
  ['M8 a line is not carried across chunks', `carry += chunk;`, `carry = chunk;`],
  ['M9 a hit records the line it matched (a leak)', `if (line.includes(nd.n)) note(where, kind, nd.label);`, `if (line.includes(nd.n)) note(where, kind, nd.label + ' ' + line.slice(0, 120));`],
  ['M10 the commit count is not compared to rev-list', `if (r.commits !== expected) throw`, `if (false) throw`],
  ['M11 git\'s exit status is not read', `if (code !== 0) throw`, `if (false) throw`],
  ['M12 removed lines are not searched', `if (line.includes(nd.n)) note(`, `if (kind !== 'removed' && line.includes(nd.n)) note(`],
  ['M13 non-ASCII needles are not re-encoded to match the latin1 stream', `const needleOf = (value) => Buffer.from(value, 'utf8').toString('latin1');`, `const needleOf = (value) => value;`],
  ['M14 a path holding the secret is recorded as it is', `path = redact(p.replace(/^b\\//, ''))`, `path = p.replace(/^b\\//, '')`],
  ['M15 printed lines are not checked for a spelling', `const say = (s) => { assertNoSecret(s, forms); console.log(s); };`, `const say = (s) => { console.log(s); };`],
  ['M16 the secret is not required to be non-trivial', `if (!secret || secret.length < 8) {`, `if (!secret) {`],
];

const tmp = mkdtempSync(join(tmpdir(), 'shm-copies-'));
let bad = 0;
const control = join(tmp, 'control.mjs');
writeFileSync(control, SRC);
const c0 = await runCases(control);
console.log(`N0 control (the committed scanner, ${CASES.length} cases): ${c0.length === 0 ? `all ${CASES.length} pass` : `FAILED ${c0.join(',')}`}`);
if (c0.length) bad++;
let caught = 0;
for (const [i, [name, anchor, repl]] of MUTANTS.entries()) {
  const n = SRC.split(anchor).length - 1;
  if (n !== 1) { console.log(`ANCHOR ${name}: occurs ${n} times, need exactly 1`); bad++; continue; }
  const mutated = SRC.replace(anchor, () => repl);
  if (mutated === SRC) { console.log(`NOT APPLIED ${name}`); bad++; continue; }
  const f = join(tmp, `m${i}.mjs`);
  writeFileSync(f, mutated);
  const failed = await runCases(f);
  if (failed.length) { caught++; console.log(`CAUGHT      ${name}  (red: ${failed.join(',')})`); }
  else { bad++; console.log(`NOT CAUGHT  ${name}`); }
}
rmSync(tmp, { recursive: true, force: true });
console.log(`${caught} of ${MUTANTS.length} mutants caught; control ${c0.length === 0 ? 'green' : 'RED'}; ${bad === 0 ? 'PASS' : `${bad} problem(s)`}`);
process.exit(bad ? 1 : 0);
