#!/usr/bin/env node
// Read-only. What the relay deploy of 2026-12-31 (commits 91f043bf2, the level-finish label, and d187608d8, the quoted sentence that
// stopped at an initial) changed in what GET /v2/gio/journalism serves, over the 512 briefs that had been read before it.
//
// Why it exists: the quote replay (gio-quote-initial-replay-2026-12-31.mjs) compared quotes, and its Part 2 said the SHOWN quote changes
// in 12 served briefs. It never put the longer quote back through the brief's numeral budget (enforceNumeralBudget keeps the first
// clause and then every clause that still fits under 3 numerals). A whole sentence carries more numerals than one cut at "R.", so the
// brief can leave the quoted line out. This script measures what the route serves, text for text.
//
//   node outbox/gio-journalism-deploy-diff-2026-12-31.mjs --extract <reads saved by the replay>   makes the BEFORE file; no request
//   node outbox/gio-journalism-deploy-diff-2026-12-31.mjs --save-after <file>                     BEFORE against the deployed route
//   node outbox/gio-journalism-deploy-diff-2026-12-31.mjs --after <file>                          BEFORE against a saved AFTER; no request
//   node outbox/gio-journalism-deploy-diff-2026-12-31.mjs --self                                  BEFORE against itself; no request
//
// BEFORE is outbox/gio-journalism-before-deploy-2026-12-31.json: per brief the URL asked, the story label, the brief's clauses and text,
// every quoted line (the rematch callback and each team callback) and the size of the recap writers' packet, all as served at the time
// the file names. AFTER is the same URLs asked again, two at a time; this script is run alone. The replay's output says 515 asked and
// answered in its Part 2 and "512 served briefs (one per game)" in its Part 3; its saved reads hold 512 distinct journalism URLs, and
// those 512 are what this script reads.
//
// PASS needs: every brief answered; every quoted line that changed begins with the old one; no brief prints a quote that ends at a lone
// capital and a full stop (other than after "Group " or "Serie "); no story label changed other than "Routine hold" to "Level finish";
// no brief text changed in a way that is not one of the three kinds this script names; every changed text is exactly what the module's
// own numeral budget (enforceNumeralBudget) makes of the BEFORE clauses with the new quote put in; no packet over the cap.
// --self must FAIL: before the deploy 12 briefs printed a quote cut at an initial.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const RELAY = 'https://field-relay-nba.jeffunglesbee.workers.dev';
const here = (name) => fileURLToPath(new URL(name, import.meta.url));
const BEFORE_FILE = here('./gio-journalism-before-deploy-2026-12-31.json');
const SRC_DIR = here('../src/');
const args = process.argv.slice(2);
const valueOf = (name) => { const i = args.indexOf(name); return i === -1 ? null : args[i + 1]; };
const { formatEditorialPromptPacket, countNumerals, enforceNumeralBudget } = await import(pathToFileURL(path.join(SRC_DIR, 'gio-journalism.js')).href);

// The assembler's own two figures, read from its text so that a change there stops this script instead of going unseen.
const assemblerSrc = readFileSync(path.join(SRC_DIR, 'context-assembler.js'), 'utf8');
const estimateIsLengthOverFour = assemblerSrc.includes("return Math.ceil((text || '').length / 4);");
const budgetMatch = assemblerSrc.match(/NBA blocks, up to 443 tokens measured, were left out with nothing said\)\.\n\s*budget: (\d+),/);
if (!estimateIsLengthOverFour || !budgetMatch) { console.error('src/context-assembler.js no longer holds the token estimate or the budget line this script reads'); process.exit(2); }
const CAP = Number(budgetMatch[1]) * 1.5;
const tokensOf = (text) => Math.ceil(text.length / 4);

const compact = (url, doc) => {
  const clauses = doc.brief && Array.isArray(doc.brief.clauses) ? doc.brief.clauses : [];
  const team = Array.isArray(doc.teamCallbacks) ? doc.teamCallbacks : [];
  const quotes = [];
  if (doc.callback) quotes.push({ who: 'rematch', gameId: String(doc.callback.gameId), excerpt: String(doc.callback.excerpt) });
  for (const t of team) quotes.push({ who: String(t.team), gameId: String(t.gameId), excerpt: String(t.excerpt) });
  return {
    url, id: `${doc.sport}_${doc.date}_e${doc.espnEventId}`, match: `${doc.home} v ${doc.away}`, label: doc.storyShape.label,
    text: doc.brief.text, clauses: clauses.map((c) => ({ role: c.role, text: c.text })), quotes, packetTokens: tokensOf(formatEditorialPromptPacket(doc)),
  };
};
const isBrief = (doc) => doc !== null && typeof doc === 'object' && doc.schema === 'field.gio.journalism.v1' && doc.brief && typeof doc.brief.text === 'string' && doc.storyShape;

// ── --extract ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const extractFrom = valueOf('--extract');
if (extractFrom) {
  const saved = JSON.parse(readFileSync(extractFrom, 'utf8'));
  const briefs = [];
  let asked = 0;
  for (const url of Object.keys(saved.answers).sort()) {
    if (!url.includes('/v2/gio/journalism?')) continue;
    asked++;
    const a = saved.answers[url];
    let doc = null;
    try { doc = JSON.parse(a.text); } catch { doc = null; }
    if (a.status === 200 && isBrief(doc)) briefs.push(compact(url, doc));
  }
  writeFileSync(BEFORE_FILE, `${JSON.stringify({ readAt: saved.readAt, relay: saved.relay, asked, briefs }, null, 1)}\n`);
  console.log(`BEFORE file written: ${briefs.length} briefs of ${asked} journalism answers in the saved reads (read ${saved.readAt})`);
  process.exit(briefs.length === asked && briefs.length > 0 ? 0 : 1);
}

// ── compare ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const before = JSON.parse(readFileSync(BEFORE_FILE, 'utf8'));
const self = args.includes('--self');
const afterFrom = self ? BEFORE_FILE : valueOf('--after');
const saveAfter = valueOf('--save-after');
const getLive = async (url) => {
  for (let attempt = 1; ; attempt++) {
    try { const r = await fetch(url, { signal: AbortSignal.timeout(45000) }); return { status: r.status, text: await r.text() }; }
    catch (e) { if (attempt === 3) return { status: `fetch failed: ${e && e.message ? e.message : e}`, text: '' }; await new Promise((res) => setTimeout(res, 1500 * attempt)); }
  }
};
const pool = async (items, n, fn) => { let i = 0; await Promise.all(Array.from({ length: n }, async () => { for (;;) { const it = items[i++]; if (it === undefined) return; await fn(it); } })); };

const startedAt = new Date().toISOString();
const after = new Map(); const notRead = [];
let afterReadAt = startedAt;
if (afterFrom) {
  const saved = JSON.parse(readFileSync(afterFrom, 'utf8'));
  afterReadAt = saved.readAt;
  for (const b of saved.briefs) after.set(b.url, b);
} else {
  if (!before.briefs.every((b) => b.url.startsWith(`${RELAY}/v2/gio/journalism?`))) { console.error('a URL in the BEFORE file is not the journalism route of the relay'); process.exit(2); }
  await pool(before.briefs, 2, async (b) => {
    const a = await getLive(b.url);
    let doc = null;
    try { doc = JSON.parse(a.text); } catch { doc = null; }
    if (a.status === 200 && isBrief(doc)) after.set(b.url, compact(b.url, doc));
    else notRead.push(`${b.id}: HTTP ${a.status}`);
  });
  if (saveAfter) writeFileSync(saveAfter, `${JSON.stringify({ readAt: startedAt, relay: RELAY, asked: before.briefs.length, briefs: before.briefs.filter((b) => after.has(b.url)).map((b) => after.get(b.url)) }, null, 1)}\n`);
}

const AN_INITIAL = /(?:^|[^\p{L}\p{N}_])\p{Lu}\.$/u;
const A_LETTERED_NAME = /(?:^|[^\p{L}\p{N}_])(?:Group|Serie)\s\p{Lu}\.$/u;
const endsAtLoneCapital = (q) => AN_INITIAL.test(q) && !A_LETTERED_NAME.test(q);
const printedQuote = (b) => { const q = b.quotes.find((x) => b.text.includes(`"${x.excerpt}"`)); return q === undefined ? null : q; };
const bump = (map, key) => map.set(key, (map.has(key) ? map.get(key) : 0) + 1);
const clip = (s) => (s.length > 230 ? `${s.slice(0, 230)} ...` : s);

const labelMoves = new Map(); const kinds = new Map(); const failures = []; const shown = [];
let read = 0, quotesSeen = 0, quotesChanged = 0, notContinuation = 0, printsCutBefore = 0, printsCutAfter = 0, textChanged = 0;
let maxPacketBefore = 0, maxPacketAfter = 0, overCap = 0, packetsChanged = 0;
let withQuoteBefore = 0, withQuoteAfter = 0, printsQuoteBefore = 0, printsQuoteAfter = 0, changedQuotesPrintedBefore = 0, budgetExplains = 0;
for (const b of before.briefs) {
  const a = after.get(b.url);
  if (a === undefined) continue;
  read++;
  if (a.label !== b.label) bump(labelMoves, `"${b.label}" to "${a.label}"`);
  for (const q of b.quotes) {
    const now = a.quotes.find((x) => x.who === q.who && x.gameId === q.gameId);
    quotesSeen++;
    if (now === undefined) { failures.push(`${b.id}: the quoted line of ${q.who} (game ${q.gameId}) is no longer served`); continue; }
    if (now.excerpt === q.excerpt) continue;
    quotesChanged++;
    if (!now.excerpt.startsWith(q.excerpt)) { notContinuation++; failures.push(`${b.id}: a quoted line changed and does not begin with the old one: ${JSON.stringify(q.excerpt)} to ${JSON.stringify(now.excerpt)}`); }
  }
  const p0 = printedQuote(b); const p1 = printedQuote(a);
  if (b.quotes.length > 0) { withQuoteBefore++; if (p0 !== null) printsQuoteBefore++; }
  if (a.quotes.length > 0) { withQuoteAfter++; if (p1 !== null) printsQuoteAfter++; }
  if (p0 !== null && endsAtLoneCapital(p0.excerpt)) printsCutBefore++;
  if (p1 !== null && endsAtLoneCapital(p1.excerpt)) { printsCutAfter++; failures.push(`${a.id}: the brief prints a quote that ends at a lone capital: ${JSON.stringify(p1.excerpt)}`); }
  maxPacketBefore = Math.max(maxPacketBefore, b.packetTokens); maxPacketAfter = Math.max(maxPacketAfter, a.packetTokens);
  if (a.packetTokens > CAP) { overCap++; failures.push(`${a.id}: the recap writers' packet is ${a.packetTokens} estimated tokens, over the cap of ${CAP}`); }
  if (a.packetTokens !== b.packetTokens) packetsChanged++;
  if (a.text === b.text) continue;
  textChanged++;
  const texts0 = b.clauses.map((c) => c.text); const texts1 = a.clauses.map((c) => c.text);
  const callback0 = b.clauses.find((c) => c.role === 'callback'); const callback1 = a.clauses.find((c) => c.role === 'callback');
  const rest0 = b.clauses.filter((c) => c.role !== 'callback').map((c) => c.text).join(' | ');
  const rest1 = a.clauses.filter((c) => c.role !== 'callback').map((c) => c.text).join(' | ');
  let kind;
  if (callback0 && callback1 && rest0 === rest1 && p0 !== null && p1 !== null && p1.excerpt.startsWith(p0.excerpt)) kind = 'the quoted line is printed whole (it was cut)';
  else if (callback0 && !callback1 && rest0 === rest1) kind = 'the quoted line is no longer printed; the other clauses are the same';
  else if (callback0 && !callback1 && texts1.length > texts0.length - 1) kind = 'the quoted line is no longer printed, and a clause that did not fit before is printed';
  else { kind = 'another change'; failures.push(`${a.id}: the brief text changed in a way this script does not name`); }
  bump(kinds, kind);
  // The premise this script exists to test: the brief's numeral budget, and nothing else, decides whether the longer quote is printed.
  // The BEFORE clauses with the new quote put into the quoted line go through the module's own budget; the result must be the served text.
  let numerals = 'the quoted line of the BEFORE text was not found among the served quotes';
  if (callback0 && p0 !== null) {
    changedQuotesPrintedBefore++;
    const now = a.quotes.find((x) => x.who === p0.who && x.gameId === p0.gameId);
    if (now !== undefined) {
      const rebuilt = b.clauses.map((c) => (c === callback0 ? { role: c.role, text: c.text.replace(`"${p0.excerpt}"`, `"${now.excerpt}"`) } : c));
      const budgeted = enforceNumeralBudget(rebuilt);
      const expected = budgeted.clauses.map((c) => c.text).join(' ');
      const ahead = b.clauses.slice(0, b.clauses.indexOf(callback0)).reduce((n, c) => n + countNumerals(c.text), 0);
      const line0 = countNumerals(callback0.text); const line1 = countNumerals(rebuilt[b.clauses.indexOf(callback0)].text);
      numerals = `numerals ahead of the quoted line ${ahead}; in the quoted line ${line0} before (total ${ahead + line0}) and ${line1} after (total ${ahead + line1}); limit ${budgeted.numeralBudget}`;
      if (expected === a.text) budgetExplains++;
      else failures.push(`${a.id}: the served text is not what the numeral budget makes of the BEFORE clauses with the new quote`);
    } else failures.push(`${a.id}: the quote printed before is not among the quotes served now`);
  } else failures.push(`${a.id}: the text changed and the BEFORE text printed no quoted line`);
  shown.push(`  [${kind}] ${a.id} (${a.match})\n      ${numerals}\n      before: ${clip(b.text)}\n      after:  ${clip(a.text)}`);
}

console.log(`requested ${startedAt}; BEFORE read ${before.readAt}; AFTER read ${afterReadAt}${self ? ' (--self: BEFORE compared with itself, no request made)' : afterFrom ? ' (from a saved AFTER file, no request made)' : ''}`);
console.log(`checked ${read} of ${before.briefs.length} briefs of the BEFORE file (${notRead.length} not answered 200)`);
for (const n of notRead) console.log(`  NOT READ ${n}`);
console.log(`story labels changed: ${[...labelMoves.entries()].map(([k, n]) => `${k} ${n}`).join('; ') || 'none'}`);
console.log(`quoted lines served (rematch and team callbacks): ${quotesSeen}; changed ${quotesChanged}; of those, not beginning with the old one ${notContinuation}`);
console.log(`briefs printing a quote that ends at a lone capital and a full stop: before ${printsCutBefore}, after ${printsCutAfter}`);
console.log(`briefs served with at least one quoted line: before ${withQuoteBefore}, after ${withQuoteAfter}; of those, briefs whose text prints one: before ${printsQuoteBefore}, after ${printsQuoteAfter}`);
console.log(`brief texts changed: ${textChanged}${textChanged ? ` (${[...kinds.entries()].map(([k, n]) => `${n}: ${k}`).join('; ')})` : ''}`);
console.log(`changed texts that are exactly what the module's numeral budget makes of the BEFORE clauses with the new quote: ${budgetExplains} of ${textChanged}`);
for (const s of shown) console.log(s);
console.log(`recap writers' packet (estimated tokens, cap ${CAP}): largest before ${maxPacketBefore}, after ${maxPacketAfter}; changed in ${packetsChanged} briefs; over the cap after: ${overCap}`);
console.log(`coverage: the ${before.briefs.length} briefs the replay's saved reads hold (11 slates, read before the deploy). Not covered: every other finished game, and the text a recap writer produces from a packet.`);

if (read !== before.briefs.length) failures.push(`${before.briefs.length - read} brief(s) were not read`);
for (const [move] of labelMoves) if (move !== '"Routine hold" to "Level finish"') failures.push(`a story label changed that is not the level finish: ${move}`);
console.log(failures.length ? `RESULT: FAIL\n  ${failures.join('\n  ')}` : 'RESULT: PASS');
process.exit(failures.length ? 1 : 0);
