// scripts/lib/route-scan.mjs — one parser for src/index.js, shared by the
// provenance census and the route-provenance manifest generator.
//
// It exists because the alternative is two parsers. The census learned its
// current shape by being wrong four times -- delegation read as absence, a
// pattern that could not match ES6 shorthand, cross-module helpers, and a
// parameter list read as a response field. A second copy would have to learn
// all four again, or silently not.

import { readFileSync, readdirSync } from 'node:fs';

export const SRC = 'src/index.js';
export const lines = readFileSync(SRC, 'utf8').split('\n');
export const SIBLINGS = readdirSync('src').filter(f => f.endsWith('.js') && f !== 'index.js')
  .map(f => ({ file: `src/${f}`, lines: readFileSync(`src/${f}`, 'utf8').split('\n') }));
export const ALL_FILES = [{ file: SRC, lines }, ...SIBLINGS];

// ── What counts as provenance ────────────────────────────────────────────────
// Two independent questions, kept separate on purpose. "When" without "where"
// is a timestamp on an anonymous number; "where" without "when" cannot be
// judged stale. A route needs both to be readable without reading the source.
//
// AND IT HAS TO MATCH SHORTHAND. The second version of this script still read
// /budget/odds as bare, with the helper correctly followed: oddsProviderQuota
// returns `{ ok: false, state, checked_at, note }` -- ES6 shorthand -- and the
// pattern demanded `checked_at:` with a colon. It matched nothing and reported
// that as absence. Same shape as the `_mounted.add(el)` assertion earlier this
// session that matched its own commented-out line: a pattern that cannot match
// the code it is aimed at, reporting a clean result.
//
// AND THE FOURTH VERSION WAS WRONG THE OTHER WAY. Accepting shorthand in any
// object-literal position matched `, source,` inside relayFetch's PARAMETER
// LIST -- relayFetch(url, headers, ttl, source, ctx) -- which reclassified all
// 23 proxy routes as self-describing. The self-test that was supposed to catch
// this used a LAST parameter (`, source)`, followed by a paren) and passed.
//
// So the rule is now semantic rather than positional: provenance counts only
// where a RESPONSE IS BUILT -- inside JSON.stringify(...) or a returned object
// literal. A parameter named source is not provenance no matter where it sits,
// and a field in the response is provenance no matter how it is written. This
// is the rule that should have been written first; the three positional
// versions before it were each a cheaper approximation of it that broke in a
// different direction (undercount, undercount, overcount).
const AGE_NAMES   = 'ts|timestamp|updated_at|updatedAt|checked_at|checkedAt|fetched_at|fetchedAt|generated_at|generatedAt|captured_at|capturedAt|created_at|createdAt|as_of|asOf|cached_at|cachedAt|age_seconds|ageSeconds|last_updated|lastUpdated|freshness';
const SRC_NAMES   = 'source|sources|provider|origin|via|dataSource|data_source|upstream|lambdaSource|feed|derivedFrom|computed_by';
const field = names => new RegExp(`\\b(?:${names})\\s*:|[{,]\\s*(?:${names})\\s*[,}]`);
const AGE_RE   = field(AGE_NAMES);
const SRC_RE   = field(SRC_NAMES);

// The regions of a body where a response is actually constructed. Everything
// outside them -- parameter lists, local variables, SQL, log calls -- cannot
// supply a response field, so it is not read.
function responseRegions(text) {
  const out = [];
  const starts = [];
  const RE_START = /JSON\.stringify\s*\(|return\s*\{/g;
  let m;
  while ((m = RE_START.exec(text)) !== null) starts.push(m.index + m[0].length - 1);
  for (const i of starts) {
    const open = text[i];
    const close = open === '(' ? ')' : '}';
    let depth = 0;
    for (let k = i; k < Math.min(i + 4000, text.length); k++) {
      const ch = text[k];
      if (ch === open) depth++;
      else if (ch === close) { depth--; if (depth === 0) { out.push(text.slice(i, k + 1)); break; } }
    }
  }
  return out.join('\n');
}
const AGE   = { test: t => AGE_RE.test(responseRegions(t)),  exec: t => AGE_RE.exec(responseRegions(t)) };
const SRC_F = { test: t => SRC_RE.test(responseRegions(t)),  exec: t => SRC_RE.exec(responseRegions(t)) };

// Routes that answer with someone else's bytes. Their provenance is the
// upstream's and the relay adds none -- a distinct state from "none", because
// the fix is different (wrap and stamp, vs add fields to our own response).
const PASSTHROUGH = /relayFetch\s*\(|proxyFetch\s*\(/;
// Not data surfaces. OAuth/MCP transport and redirects answer protocol, not
// values, and asking them for a data source is a category error.
const PROTOCOL = /^\/(\.well-known|oauth)\//;

// ── Extract the route table ──────────────────────────────────────────────────
const routes = [];
// THE POPULATION IS TWO SPELLINGS, AND A THIRD EXISTS. This finds
// `pathname === '...'` and `pathname.startsWith('...')`. It does NOT find
// `pathname.match(/^\/.../)`, so a regex-routed path is not merely undeclared —
// it is never counted, and "189 routes mapped, 187 with a declared source"
// reads as a denominator that includes it.
//
// MEASURED 2026-10-11 on src/index.js: 11 such routes — 9 under /bsd/, 1 /cfl,
// 1 /nhl-stats. Gate 2 still covers them when the runtime census has probed
// them, because that cross-check keys on the census's own path list rather than
// on this scan. Widening the scan is
// docs/CC-CMD-2026-10-11-regex-routed-paths-outside-the-population.md.
const RE = /pathname\s*(===|\.startsWith\()\s*'([^']+)'/g;
lines.forEach((line, i) => {
  if (line.trimStart().startsWith('//') || line.trimStart().startsWith('*')) return;
  let m;
  RE.lastIndex = 0;
  while ((m = RE.exec(line)) !== null) {
    const method = (line.match(/request\.method\s*===\s*'(\w+)'/) || [])[1] || 'ANY';
    routes.push({ path: m[2], match: m[1] === '===' ? 'exact' : 'prefix', line: i + 1, method, guardOnly: !/^\s*if\s*\(/.test(line) && !line.includes('return') });
  }
});

// ── For each route, find the code that answers it ────────────────────────────
// Either a named handler (`return handleFoo(...)`) whose body we then read, or
// the inline block that follows.
// Line comments, block-comment bodies and quoted spans removed, so a brace in
// prose or in a string is not read as structure. Carries block-comment state
// across lines because a /* ... */ spanning lines is one span, not one per line.
//
// REGEX LITERALS ARE NOT HANDLED, deliberately and with a bound. Telling a regex
// from a division needs the preceding token, which is a parser, and the CC-CMD's
// own instruction was not to write one. It is safe in practice because regex
// braces are quantifiers -- /^\\d{4}-\\d{2}-\\d{2}$/ at src/index.js:11982 is four
// braces that cancel -- and safe in principle because an unbalanced one (a bare
// /\\{/) leaves residual depth, which makes the block fail to balance, which
// sets `truncated: true`. The failure mode degrades to the flagged partial read
// it already had, never to a silent wrong answer.
function stripNonCode(line, inBlockComment) {
  let code = '', i = 0, quote = null, blk = inBlockComment;
  while (i < line.length) {
    const c = line[i], n = line[i + 1];
    if (blk) {
      if (c === '*' && n === '/') { blk = false; i += 2; continue; }
      i++; continue;
    }
    if (!quote) {
      if (c === '/' && n === '/') break;                       // rest of line is comment
      if (c === '/' && n === '*') { blk = true; i += 2; continue; }
      if (c === '"' || c === "'" || c === '`') { quote = c; i++; continue; }
      code += c; i++; continue;
    }
    if (c === '\\') { i += 2; continue; }                      // escape: skip the pair
    if (c === quote) { quote = null; i++; continue; }
    i++;                                                       // inside a string
  }
  return { code, inBlockComment: blk };
}

function bodyOf(startLine) {
  // Delegation: `return someHandler(` on the dispatch line or the next few.
  for (let j = startLine - 1; j < Math.min(startLine + 3, lines.length); j++) {
    const d = lines[j].match(/return\s+(\w+)\s*\(/);
    if (d && /^(handle|build|run|get|serve)/i.test(d[1])) {
      const fnLine = lines.findIndex(l => new RegExp(`^(export\\s+)?(async\\s+)?function\\s+${d[1]}\\b`).test(l));
      if (fnLine < 0) {
        // THE HANDLER MAY LIVE IN ANOTHER MODULE. The lookup above searches src/index.js only, so a
        // dispatch like `return handleV2GioRoute({...})` (defined in src/gio-v1.js) came back
        // unresolved: the generator skips an unresolved route, the census calls it `unread`, and the
        // provenance gate then fails with "1 unmapped". Measured 2026-12-15: /v2/gio was the only
        // one of 231 routes whose dispatch calls an imported handler. functionBody() already
        // searches every module, with the same brace-balancing, so it is used for the fallback.
        const elsewhere = functionBody(d[1]);
        if (elsewhere) return { text: elsewhere, via: d[1], resolved: true };
      }
      if (fnLine >= 0) {
        // BRACE-BALANCE, NOT "until the next function declaration" — the same
        // correction functionBody() already carries, which was applied there and
        // not here. The old rule ended a handler at the next top-level `function`,
        // so everything between them came with it: arrow consts, class bodies,
        // object literals, and — when the handler is the LAST function in the
        // file — the entire rest of the file.
        //
        // Measured before the change, on src/index.js at 21381 lines:
        // handleV2Games is 394 lines by brace balance and this returned 718, so
        // /v2/ and /v2/games were attributed 324 lines they do not contain. In
        // the 3-route fixture in mutate-provenance-shadowing.mjs it is total:
        // handleGamma is last, nothing after it matches ^function, and /gamma
        // swallowed the whole dispatch block — collecting a host out of
        // handleBeta, a function it does not call. That was reported on
        // 2026-09-19 as a "second mechanism" and guessed to be about name
        // scoping. It is not. It is this boundary.
        // THROUGH stripNonCode, for the reason the inline path below spells out
        // at length: counting raw { and } reads prose as syntax. Measured — with
        // raw counting this returned 703 lines for handleV2Games against a true
        // 394, so the boundary moved and still landed 309 lines past the end.
        let depth = 0, seen = false, end = lines.length, inBlock = false;
        for (let k = fnLine; k < lines.length; k++) {
          const stripped = stripNonCode(lines[k], inBlock);
          inBlock = stripped.inBlockComment;
          for (const ch of stripped.code) {
            if (ch === '{') { depth++; seen = true; }
            else if (ch === '}') depth--;
          }
          if (seen && depth <= 0) { end = k + 1; break; }
        }
        return { text: lines.slice(fnLine, end).join('\n'), via: d[1], resolved: true };
      }
      return { text: '', via: d[1], resolved: false };
    }
  }
  // Inline: brace-balance from the dispatch line.
  //
  // THE FIRST CHARACTER MATTERS. A dispatch line in an else-if chain reads
  // `} else if (pathname === '/cfl/standings') {`: the counter saw the CLOSING
  // brace of the previous branch first, went to -1, then the opening brace
  // brought it back to 0, and the loop terminated on the same line. Nine routes
  // came back with a 2-line body -- /cfl/* and /archive/* -- and were reported
  // as reading nothing, because nothing of them had been read. The census reads
  // through this function too.
  //
  // A leading `}` belongs to the branch above, not this one, so it is skipped.
  // AND THE WINDOW HAS TO BE BIG ENOUGH, or the failure is silent and looks like
  // success. /archive/ is a prefix block over 400 lines long; the scan ran out
  // before the braces balanced, `end` kept its initial value, and the function
  // returned a ONE-LINE body -- the dispatch line itself. Which contains no
  // sources, so the route was reported as reading nothing. An unbalanced block
  // must say it did not parse, not hand back an empty answer that reads as fact.
  // 2000 since 2026-11-29: /archive/ reached 1501 lines (the gate's own margin line said -1 of headroom) and the pre-deploy gate
  // "The brace counter reads structure, not prose" went red. The cause is length, not an unbalanced brace (see above): the same
  // thing happened at exactly 1500 on 2026-09-14. 2000 leaves about 500 lines; scripts/check-brace-balance.mjs prints the headroom.
  const WINDOW = 2000;
  let depth = 0, started = false, end = startLine, balanced = false, inBlockComment = false;
  for (let k = startLine - 1; k < Math.min(startLine + WINDOW, lines.length); k++) {
    let line = lines[k];
    if (k === startLine - 1) line = line.replace(/^(\s*)\}/, '$1');
    // COUNT STRUCTURE, NOT TEXT (CC-CMD-2026-09-13-route-scan-brace-balance-defeated).
    // This loop used to count every { and } on the line. Seven lines inside
    // /archive/ alone are braces in comments and one string literal:
    //
    //   11978  //   { ok, date, games_found, ...          counted +1, real 0
    //   12879  if (kvVal && kvVal[0] === '{') {           counted +2, real +1
    //   13285  // ... Body: { triggered_by, date, ...     counted +2, real 0
    //
    // They left a residual depth of 1, so the block never balanced, the scan ran
    // to the window edge, and /archive/ was declared TRUNCATED with the hosts of
    // whatever routes happened to fall inside 1500 lines. Stripped, it balances
    // at line 13366 — 1470 lines, INSIDE the existing window. The window was
    // never too small; the counter was reading prose as syntax.
    const stripped = stripNonCode(line, inBlockComment);
    inBlockComment = stripped.inBlockComment;
    for (const ch of stripped.code) {
      if (ch === '{') { depth++; started = true; }
      else if (ch === '}') depth--;
    }
    if (started && depth <= 0) { end = k + 1; balanced = true; break; }
  }
  if (!balanced) {
    // Everything the window did see, plus the flag. Partial and labelled beats
    // empty and confident.
    return { text: lines.slice(startLine - 1, Math.min(startLine + WINDOW, lines.length)).join('\n'),
             via: 'inline', resolved: true, truncated: true };
  }
  return { text: lines.slice(startLine - 1, end).join('\n'), via: 'inline', resolved: true };
}

// Body of a named top-level function, or '' when it is not one (imported,
// arrow-assigned, or a method). Cached -- peek helpers are called from many
// routes and the file is 19k lines.
const fnCache = new Map();
function functionBody(name) {
  if (fnCache.has(name)) return fnCache.get(name);
  const decl = new RegExp(`^(export\\s+)?(async\\s+)?function\\s+${name}\\b`);
  let text = '';
  for (const f of ALL_FILES) {
    const start = f.lines.findIndex(l => decl.test(l));
    if (start < 0) continue;
    // Brace-balance, not "until the next function declaration". The old rule
    // captured everything sitting BETWEEN a function and the next one -- for
    // oddsUrl, a 9-line function, that meant 22 extra lines of unrelated const
    // blocks including two ESPN hosts, which the manifest then attributed to
    // /odds as upstreams it never contacts. The census reads through this same
    // function, so it was over-capturing too.
    let depth = 0, seen = false, end = f.lines.length;
    for (let k = start; k < f.lines.length; k++) {
      for (const ch of f.lines[k]) {
        if (ch === '{') { depth++; seen = true; }
        else if (ch === '}') depth--;
      }
      if (seen && depth <= 0) { end = k + 1; break; }
    }
    text = f.lines.slice(start, end).join('\n');
    break;
  }
  fnCache.set(name, text);
  return text;
}

// The route body plus the bodies of the helpers it actually calls, one level.
// Without this, delegation reads as absence.
const CALL = /\b([a-z_$][\w$]*)\s*\(/g;
// `const { checkAllSources } = await import('./stale-data-sentinel.js');`
// names its helper in a destructuring, not a call. Caught explicitly.
const DESTRUCTURED_IMPORT = /const\s*\{([^}]+)\}\s*=\s*await\s+import\(/g;
const NOT_A_HELPER = /^(if|for|while|switch|catch|return|typeof|await|new|function|parseInt|parseFloat|String|Number|Boolean|Array|Object|JSON|Math|Date|Promise|fetch|console|require|import|map|filter|find|reduce|forEach|push|slice|split|join|replace|match|test|includes|startsWith|endsWith|trim|toFixed|toString|keys|values|entries|stringify|parse|all|allSettled|resolve|reject|then|bind|prepare|get|put|set|has|add)$/;
function withHelpers(text) {
  const seen = new Set();
  let m; CALL.lastIndex = 0;
  while ((m = CALL.exec(text)) !== null) {
    const n = m[1];
    if (NOT_A_HELPER.test(n) || seen.has(n)) continue;
    seen.add(n);
  }
  DESTRUCTURED_IMPORT.lastIndex = 0;
  while ((m = DESTRUCTURED_IMPORT.exec(text)) !== null) {
    for (const n of m[1].split(',').map(x => x.trim().split(/\s+as\s+/).pop().trim())) {
      if (n && !NOT_A_HELPER.test(n)) seen.add(n);
    }
  }
  let out = text;
  const followed = [];
  for (const n of seen) {
    const b = functionBody(n);
    if (b) {
      out += '\n' + b.split('\n').filter(l => !l.trimStart().startsWith('//') && !l.trimStart().startsWith('*')).join('\n');
      followed.push(n);
    }
  }
  return { text: out, followed };
}

// A comment describing a field the response does not carry must never count as
// the field -- the census equivalent of a regex matching its own commented-out
// line. Both tools strip the same way, from here, so they cannot disagree.
export function decomment(text) {
  return text.split('\n')
    .filter(l => !l.trimStart().startsWith('//') && !l.trimStart().startsWith('*'))
    .join('\n');
}

export { AGE, SRC_F, AGE_RE, SRC_RE, responseRegions, PASSTHROUGH, PROTOCOL, routes, bodyOf, functionBody, withHelpers, stripNonCode };
