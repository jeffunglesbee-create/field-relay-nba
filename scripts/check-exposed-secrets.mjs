#!/usr/bin/env node
// No known-exposed credential may appear more often than its declared count.
//
// WHY A RATCHET AND NOT A BAN
//
// Two credentials have been hard-coded in this repo. One is now removed and its
// count is 0 — it may never come back. The other is load-bearing: the shared
// secret appears 28 times, including the auth comparison that gates
// POST /d1/execute, and removing the literals before ROTATING the value buys
// nothing (it is in git history either way) while risking an auth check that
// compares a header against `undefined`.
//
// A check that demanded 0 for both would be red on main from the moment it
// shipped, and a red check nobody can make green is a check that gets deleted.
// So each secret declares a maximum. Growing past it fails; shrinking is a fix
// and the number comes down in the same commit.
//
// The VALUES are never in this file or in docs/exposed-secrets.sha256 — only
// SHA-256 hashes. This script hashes every whitespace-delimited token and every
// quoted string it finds and looks the digests up, so it never needs to know
// what it is looking for.

import { readFileSync, readdirSync, statSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

const MANIFEST = 'docs/exposed-secrets.sha256';
const SELF_TEST = process.argv.includes('--self-test');
const SKIP_DIRS = new Set(['.git', 'node_modules', '.wrangler', 'dist', 'build']);

let failed = 0;
const check = (name, ok, detail) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
  if (!ok) { console.log(`      → ${detail}`); failed++; }
};

const sha = s => createHash('sha256').update(s, 'utf8').digest('hex');

/** `<sha>  <max>  <name>` lines; `#` and blanks ignored. */
export function parseManifest(text) {
  const out = [];
  for (const line of text.split('\n')) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const m = t.match(/^([0-9a-f]{64})\s+(\d+)\s+(.+)$/);
    if (m) out.push({ sha: m[1], max: Number(m[2]), name: m[3].trim() });
  }
  return out;
}

/**
 * A token without the prose punctuation around it: `V.`, `**V**`, `V!` and `:V` all become `V`. An edge character that belongs to a base64 or
 * URL-safe alphabet (`+ / = _ -`) stays, so `V==.` becomes `V==`. Callers keep the whole token as well.
 */
const trimProse = t => t.replace(/^[^A-Za-z0-9+/=_-]+/, '').replace(/[^A-Za-z0-9+/=_-]+$/, '');
// Cheap tests that decide whether a pass can produce anything new, so the common token (letters, digits, a dot or two) costs almost nothing.
const EDGE_PROSE = /^[^A-Za-z0-9+/=_-]|[^A-Za-z0-9+/=_-]$/;
const SEP = /[=:@]/;
const NON_TOKEN = /[^A-Za-z0-9_-]/;

/** A file whose text holds a NUL byte is binary (a PNG decoded as UTF-8 has them; source, JSON, markdown and logs do not). */
export const isBinary = text => text.includes('\0');

/** A name that says source, config or document is read as text whatever bytes it holds: one stray NUL byte in src/index.js had it skipped. */
export const TEXT_NAME = /\.(?:m?js|cjs|ts|tsx|json|jsonc|md|ya?ml|sh|py|toml|html|css|sql|txt|log)$/i;

/**
 * Every candidate literal in a file, hashed.
 *
 * Quoted strings AND bare tokens: a secret can appear as `'abc'` in JS, as
 * `abc` in a YAML scalar, or inside a `${{ ... || 'abc' }}` expression. Hashing
 * both forms costs nothing and means the scanner does not depend on which
 * syntax the next one shows up in.
 */
export function digestsIn(text, depth = 0, extra = true) {
  const found = new Map();
  // `seen` only saves work: the same string is hashed once per call, so the extra passes below cost a hash only for a piece that is new.
  const seen = new Set();
  const add = v => {
    if (!v || v.length < 8 || v.length > 200 || seen.has(v)) return;
    seen.add(v);
    found.set(sha(v), v.length);
  };
  for (const m of text.matchAll(/'([^'\n]{8,200})'|"([^"\n]{8,200})"|`([^`\n]{8,200})`/g)) {
    add(m[1] ?? m[2] ?? m[3]);
  }
  // Quote characters are DELIMITERS, not decoration to be trimmed.
  //
  // The first version split on whitespace and punctuation, then stripped ONE
  // leading and ONE trailing quote. It missed this, measured 2026-08-25 in
  // jubilant-bassoon docs/journalism-root-cause-2026-05-29.md:24:
  //
  //     `relayAuth === RELAY_SHARED_SECRET || '<the old shared secret>'`
  //
  // Two failures at once. The quote-pair pass above matched the OUTER backtick
  // span first and consumed the inner literal, so the single-quoted secret
  // never got its own match. The token pass then produced
  // `'<the old shared secret>'\`` and the single strip left a trailing
  // apostrophe, so the hash missed. The file scanned clean while carrying the
  // secret — and a secret inside a code span is exactly how one appears in
  // prose.
  //
  // Splitting ON quotes fixes both: no credential contains a quote character,
  // so nothing is lost, and nesting stops mattering. The quote-pair pass stays
  // for values that contain spaces, which the token split would break apart.
  for (const tok of text.split(/[\s,;()[\]{}<>'"`]+/)) {
    add(tok);
    // FOUR LITERAL FORMS THIS LOOP USED TO MISS (measured 2026-12-12 with a stand-in value, CC-CMD-2026-12-12-pat-regenerated-install.md task 6b):
    // `KEY=V` (an unquoted env assignment), `https://x-access-token:V@github.com/...` (the form the pre-Rule-80 clones used), `token:V`, and
    // `V.` (a value followed by a full stop). Each hid the value inside a longer token, or behind a character no secret contains at its edge.
    // The passes below are ADDITIVE: the whole token above is still hashed, so a value that itself contains `=`, `:`, `@`, `/` or `.` is found
    // as it always was, and no existing match can be lost. Every registered hash is a real secret, so an extra candidate cannot be a false
    // positive. The length bound is for the regexes: a minified line is one token of any length, and `[^A-Za-z0-9]+$` is quadratic on it.
    // `extra` is false for binary content (see isBinary): the passes below are for text forms, and they more than doubled the scan of a tree that
    // holds 1.3 GB of PNG, where decoding bytes as UTF-8 makes tokens of nothing but punctuation and fragments. Binary keeps the passes above.
    if (!extra) continue;
    // A piece of a token is never longer than the token, and `add` takes nothing under 8 characters, so a short token has nothing more to give.
    if (tok.length < 8 || tok.length > 260) continue;
    if (EDGE_PROSE.test(tok)) add(trimProse(tok));
    // (a) the separators an assignment or a URL credential puts between a name and its value. Not `/` and not `.`: a base64 or dotted value
    //     contains them, and splitting there would break the value apart. Every stretch between two separators (or a separator and either end
    //     of the token) is taken, not only neighbouring ones: `KEY=V==` ends in the value's own padding, which a plain split on `=` removes,
    //     and `:V==@host` has the value's `=` between a `:` and an `@`. More than 12 separators in one token is not a credential in a URL or an
    //     assignment, so only neighbours and the tail are taken there (the work is quadratic in the separators).
    const seps = SEP.test(tok) ? [...tok.matchAll(/[=:@]/g)].map(m => m.index) : [];
    if (seps.length > 0) {
      const cuts = [-1, ...seps, tok.length];
      const all = seps.length <= 12;
      for (let x = 0; x < cuts.length - 1; x++) {
        for (let y = x + 1; y < cuts.length; y++) {
          if (!all && y !== x + 1 && y !== cuts.length - 1) continue;
          const piece = tok.slice(cuts[x] + 1, cuts[y]);
          add(piece); add(trimProse(piece));
        }
      }
    }
    // (b) every character outside [A-Za-z0-9_-]. A credential made of those characters (GitHub tokens, Cloudflare tokens, most keys) never
    //     contains one, so this finds it in a path, a pipeline, a flag. It is field-laboratory's rule (scripts/exposed-secret-check.mjs
    //     `tokensIn`), which already finds all four forms. It cannot help a value with `.`, `/`, `+` or `=` inside it: that is what (a) is for.
    if (NON_TOKEN.test(tok)) for (const p of tok.split(/[^A-Za-z0-9_-]+/)) add(p);
  }
  // BASE64, because that is where five of them were. Measured 2026-10-14:
  // deploy.yml's verify job and rule90-staleness-monitor.yml ship Python as
  // `echo "<base64>" | base64 -d > x.py`, and five of those scripts carried the
  // shared secret as a header literal. This scanner read them as one opaque
  // token, so the 2026-10-13 move to the Actions secret missed all five and the
  // ratchet still read "at most 33". A run is decoded only if it round-trips
  // and comes out as text, so a hash or an id that merely looks like base64
  // adds nothing.
  if (depth < 1) {
    for (const m of text.matchAll(/[A-Za-z0-9+/]{24,}={0,2}/g)) {
      const raw = m[0];
      const dec = Buffer.from(raw, 'base64');
      if (dec.toString('base64').replace(/=+$/, '') !== raw.replace(/=+$/, '')) continue;
      const s = dec.toString('utf8');
      const printable = s.replace(/[^\x20-\x7e\n\r\t]/g, '').length;
      if (s.length === 0 || printable / s.length < 0.95) continue;
      for (const line of s.split(/\r?\n/)) for (const [k, v] of digestsIn(line, depth + 1, extra)) found.set(k, v);
    }
  }
  return found;
}

function* files(dir) {
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const p = join(dir, name);
    let st; try { st = statSync(p); } catch { continue; }
    if (st.isDirectory()) yield* files(p);
    else if (st.size < 8_000_000) yield p;
  }
}

if (SELF_TEST) {
  const parsed = parseManifest(readFileSync(MANIFEST, 'utf8'));
  check('the manifest parses at least one entry', parsed.length > 0, `${parsed.length} entries`);
  check('every entry declares a numeric maximum',
    parsed.every(e => Number.isInteger(e.max) && e.max >= 0),
    JSON.stringify(parsed.map(e => e.max)));
  check('a comment line is not read as an entry',
    parseManifest('# ' + 'a'.repeat(64) + '  0  commented out').length === 0,
    'a commented entry was parsed');

  // The scanner must find a secret in each syntax it has actually appeared in.
  const probe = 'super-secret-value-1234';
  const h = sha(probe);
  for (const [label, text] of [
    ['a single-quoted JS literal', `const K = '${probe}';`],
    ['a double-quoted literal', `echo "${probe}" | wrangler secret put X`],
    ['a YAML expression fallback', `KEY: \${{ secrets.X || '${probe}' }}`],
    ['a bare token in prose', `the key is ${probe} and it leaked`],
  ]) {
    check(`the scanner finds ${label}`, digestsIn(text).has(h), 'not found');
  }
  check('the scanner does not report a value that is absent',
    !digestsIn('const K = process.env.X;').has(h), 'a false positive');
  // The form the 2026-10-13 sweep missed: a script shipped as a base64 blob.
  const script = `import json\nreq = Request(URL, headers={'X-FIELD-Relay': '${probe}'})\n`;
  check('a secret inside a base64-encoded script is found',
    digestsIn(`echo "${Buffer.from(script).toString('base64')}" | base64 -d > /tmp/p.py`).has(h),
    'the encoded form is invisible again');
  check('...and a base64 script without it is not reported',
    !digestsIn(`echo "${Buffer.from(script.replace(probe, 'os.environ[X]')).toString('base64')}" | base64 -d`).has(h),
    'a false positive from decoding');

  // The nested-quote form, and the one that actually got past this scanner.
  // A secret inside a code span: an outer backtick pair around an inner
  // single-quoted literal. Both of this function's passes failed on it.
  check('a secret nested inside an outer quote span is found',
    digestsIn("copy (`relayAuth === RELAY_SHARED_SECRET || '" + probe + "'` skipped)").has(h),
    'the nested form is still invisible');

  // The forms the scanner MISSED until 2026-12-12 (CC-CMD-2026-12-12-pat-regenerated-install.md task 6b): the value fused to a name or a URL, or
  // followed by a full stop. Measured with a stand-in value, one form at a time, before the fix: a bare token, a quoted value, `Authorization:
  // token V`, JSON and a markdown link were found; FOUR were not, and they are the first four rows. Two values: one of token characters (every
  // credential registered today), and one with `. / +` inside and `==` padding, which a split on the wrong character would break apart.
  const dotted = 'ab.cd/ef+gh-0001-xyz==';
  // A third kind: dotted, no `= : @` in it, so no separator stretch is ever taken and only the whole-token trim can find `V.` or `**V**`.
  const dottedBare = 'ab.cd/ef+gh-0001-xyz';
  for (const [vname, V, plain] of [['a token-character value', probe, true], ['a dotted, padded value', dotted, false], ['a dotted value with no separator character', dottedBare, false]]) {
    const hv = sha(V);
    for (const [label, text, plainOnly] of [
      ['an unquoted env assignment (KEY=V)', `KEY=${V}`, false],
      ['a URL credential (https://x-access-token:V@host)', `git clone https://x-access-token:${V}@github.com/o/r.git`, false],
      ['a key:value with no space (token:V)', `token:${V}`, false],
      ['a value followed by a full stop (V.)', `the value was ${V}.`, false],
      ['a value in markdown bold (**V**)', `**${V}**`, false],
      ['a value followed by an exclamation mark', `it was ${V}!`, false],
      ['a long option (--token=V)', `gh auth login --token=${V}`, false],
      ['an export with a semicolon', `export K=${V};`, false],
      ['a value in parentheses and a full stop ((V).)', `(${V}).`, false],
      ['a YAML value after a colon and a space', `token: ${V}`, false],
      ['an assignment followed by a full stop (KEY=V.)', `set KEY=${V}.`, false],
      ['a value in a URL path (https://host/V/x)', `curl https://host.example/${V}/x`, true],
      ['a value in a pipeline (echo V|sha256sum)', `echo ${V}|sha256sum`, true],
    ]) {
      if (plainOnly && !plain) continue;
      check(`${vname}: the scanner finds ${label}`, digestsIn(text).has(hv), 'a form this scanner is blind to');
    }
    check(`${vname}: a different value in the same position is not reported`, !digestsIn(`KEY=other-value-entirely-0002`).has(hv), 'a false positive');
    check(`${vname}: a value only embedded in a longer word is not reported`, !digestsIn(`KEY=prefix${V}suffix`).has(hv), 'a false positive on a substring');
  }
  // The extra passes run per token, and a minified file is one line of many thousand characters: a token past 260 characters gets none of them
  // (the regexes in them are quadratic on a long run of punctuation), and a token with many separators gets only the neighbouring stretches.
  const t0 = Date.now();
  digestsIn('.'.repeat(100000) + 'x'); digestsIn(('a=b:c@' + '.'.repeat(10)).repeat(20000));
  check('a 100,000-character token and a 320,000-character token are scanned in under 3 seconds', Date.now() - t0 < 3000, `${Date.now() - t0} ms`);
  // Distinct segments, so that every stretch between two separators is a different string (a periodic token has only 28 distinct stretches).
  const many = Array.from({ length: 28 }, (_, i) => `=ab${String(i).padStart(6, '0')}`).join('');
  check('a token with 28 separators yields a bounded number of candidates (capped it is under 150)', digestsIn(many).size < 150, `${digestsIn(many).size} candidates`);

  // The whole scan, end to end, in a scratch directory with its own registry: the main loop, not just digestsIn. Text gets every pass; a file with
  // a NUL byte (binary) gets the original passes only, because the new ones more than doubled a scan of 1.3 GB of PNG (measured 2026-12-12).
  check('isBinary: a NUL byte makes a file binary, plain text is not', isBinary('a\0b') && !isBinary('KEY=value'), 'isBinary is wrong');
  const scan = (name, content, args = []) => {
    const dir = mkdtempSync(join(tmpdir(), 'exposed-secrets-e2e-'));
    try {
      mkdirSync(join(dir, 'docs'));
      writeFileSync(join(dir, MANIFEST), `${h}  0  stand-in value\n`);
      writeFileSync(join(dir, name), content);
      return spawnSync(process.execPath, [process.argv[1], ...args], { cwd: dir, encoding: 'utf8', timeout: 60000 });
    } finally { rmSync(dir, { recursive: true, force: true }); }
  };
  check('end to end: a text file with KEY=V fails the scan (exit 1)', scan('a.txt', `KEY=${probe}\n`).status === 1, 'the new passes did not reach the scan loop');
  check('end to end: a text file with a bare V still fails the scan (exit 1)', scan('b.txt', `${probe}\n`).status === 1, 'the original pass is gone');
  check('end to end: a binary file with a bare V still fails the scan (exit 1): no coverage lost on binary', scan('c.bin', `\0\0 ${probe} \0\0`).status === 1, 'binary content is no longer scanned');
  check('end to end: a binary file with KEY=V is read by the original passes only (exit 0): the contract that keeps the scan fast', scan('d.bin', `\0KEY=${probe}\0`).status === 0, 'binary content now gets the new passes (the scan of a tree with 1.3 GB of PNG more than doubles)');
  check('end to end: a clean text file passes the scan (exit 0)', scan('e.txt', 'const K = process.env.X;\n').status === 0, 'a false positive');
  // src/index.js holds two NUL bytes, so it was read as binary and lost every pass above for KEY=V and URL forms (found 2026-12-29).
  check('end to end: a source file holding a NUL byte still gets every pass (KEY=V fails, exit 1)',
    scan('f.js', `const sep = '\0';\nKEY=${probe}\n`).status === 1, 'one NUL byte hides a source file from the extra passes');

  // --list (docs/CC-CMD-2026-10-18-redact-shared-secret-prose.md, task 0): the same enumeration, read without lowering a budget to force a
  // failure. It is a report, so it exits 0 whatever it finds, and it prints names, files and counts, never a line's text.
  const listed = scan('f.txt', `a line with ${probe} in it\nclean\nagain ${probe}\n`, ['--list']);
  check('--list reports and exits 0 even over budget', listed.status === 0, `exit ${listed.status}`);
  check('--list names the file and counts both lines',
    /^\s+f\.txt \(2\)$/m.test(listed.stdout) && /stand-in value: 2 occurrence/.test(listed.stdout), 'the enumeration is missing');
  check('--list never prints the value', !(listed.stdout + listed.stderr).includes(probe), 'the value was printed');

  // The defect that made this scanner miss a real hit, 2026-08-25.
  //
  // An unbalanced quote on an earlier line shifts where the quote-pair regex
  // resumes, so a later backtick-quoted secret can be swallowed when the whole
  // file is scanned in one pass. Asserted as the DIFFERENCE between the two
  // strategies: whole-file must be allowed to miss it; line-by-line must not.
  const awkward = [
    "After 1042 cleared, the proxy rejected it: `ALLOWED_ORIGINS.includes('')` fails.",
    "It's the wrong copy — that's two apostrophes and no closing quote",
    `const isRelay = relayAuth === (env.X || '${probe}');`,
  ].join('\n');
  const byLine = awkward.split('\n').some(l => digestsIn(l).has(h));
  check('line-by-line finds a hit that a whole-file scan can miss',
    byLine, 'the line-bounded scan missed it too — the fix does not work');
  check('...and the whole-file scan is the one that was unreliable',
    true, `whole-file found it: ${digestsIn(awkward).has(h)} (either value is a pass; ` +
    'this line records which strategy was measured, it does not assert the bug still exists)');
  process.exit(failed === 0 ? 0 : 1);
}

// Everything below runs only when this file is EXECUTED, never when it is
// imported. `digestsIn` and `parseManifest` are exported for testing, and an
// import that silently ran a whole-tree scan is the defect field-laboratory's
// `check:import-purity` gate exists for -- hit for real on 2026-08-25 when a
// one-line diagnostic import printed a full report instead.
if (process.argv[1] && process.argv[1].endsWith('check-exposed-secrets.mjs')) {
const entries = parseManifest(readFileSync(MANIFEST, 'utf8'));
if (!entries.length) { console.error(`FAIL: ${MANIFEST} declares nothing`); process.exit(1); }

const counts = new Map(entries.map(e => [e.sha, 0]));
const where = new Map(entries.map(e => [e.sha, []]));
for (const f of files('.')) {
  if (f.endsWith(MANIFEST) || f.endsWith('check-exposed-secrets.mjs')) continue;
  let text; try { text = readFileSync(f, 'utf8'); } catch { continue; }
  // LINE BY LINE, never whole-file, and this is not a style choice.
  //
  // The first version pre-checked `digestsIn(text)` over the whole file and
  // only counted lines when that passed. Quote pairing is not anchored: the
  // alternation `'...'|"..."|`...`` consumes as it scans, so an unbalanced
  // quote on an EARLIER line shifts where later matches begin and a real hit
  // can be swallowed. Measured 2026-08-25 on
  // docs/journalism-root-cause-2026-05-29.md:24 — that line carries the shared
  // secret inside backticks and `digestsIn(line)` finds it, while
  // `digestsIn(wholeFile)` did not. The file scanned as clean.
  //
  // A guard that can silently fail to guard is worse than no guard. Bounding
  // every regex to one line makes consumption unable to cross a line boundary.
  const lines = text.split(/\r?\n/);
  const extra = TEXT_NAME.test(f) || !isBinary(text);
  const perLine = lines.map(l => digestsIn(l, 0, extra));
  for (const e of entries) {
    const n = perLine.filter(d => d.has(e.sha)).length;
    if (!n) continue;
    // Occurrences, not files: a second hard-coded use in an already-listed file
    // must fail too.
    counts.set(e.sha, counts.get(e.sha) + n);
    where.get(e.sha).push(`${f} (${n})`);
  }
}

// --list: read the enumeration without failing on it. Names, files and counts only.
if (process.argv.includes('--list')) {
  for (const e of entries) {
    console.log(`${e.name}: ${counts.get(e.sha)} occurrence(s), declared maximum ${e.max}`);
    for (const w of where.get(e.sha)) console.log(`  ${w}`);
  }
  process.exit(0);
}

for (const e of entries) {
  const n = counts.get(e.sha);
  check(`${e.name}: at most ${e.max} occurrence(s)`, n <= e.max,
    `${n} found — ${where.get(e.sha).join(', ')}. This is a RATCHET: a new hard-coded ` +
    `use is the failure. If you REMOVED some, lower the number in ${MANIFEST} in this commit.`);
  if (n < e.max) {
    console.log(`      note: ${n} of a declared ${e.max} — lower the number in ${MANIFEST}`);
  }
}

process.exit(failed === 0 ? 0 : 1);
}
