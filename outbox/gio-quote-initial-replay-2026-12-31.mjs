#!/usr/bin/env node
// The quoted first sentence, before and after the initial rule, over every stored write-up the journalism route may quote.
//
//   node outbox/gio-quote-initial-replay-2026-12-31.mjs [--before <git rev>] [--from YYYY-MM-DD] [--to YYYY-MM-DD] [--slates d1,d2,...]
//                                                       [--save <file>] [--load <file>]
//
// "before" is src/gio-journalism.js at a git revision (default origin/main, the deployed code); "after" is the file in this checkout.
// Both are the real modules: each write-up goes through the exported computeRematchMemory, which calls the module's own sentence cutter.
//
// Part 1 reads the `briefs` rows of GET /context/date/<day> on the deployed relay for every day of the range (one row per briefs id) and
// compares the two quotes of each write-up of a type the route may quote.
// Part 2 reads the final games of the --slates days, asks the deployed GET /v2/gio/journalism for each, and counts the briefs whose SHOWN
// quote (the rematch callback, else the first team callback) the "after" module would change.
// Part 3 formats each of those served briefs into the recap writers' packet (formatEditorialPromptPacket) as served and with the new
// quotes in place, and compares the packet's estimated tokens with the cap above which the assembler leaves the block out.
//
// It reads; it writes nothing to the relay. Requests go two at a time, and this script is run alone: on 2026-12-31 at 14:44Z it ran four
// at a time beside a second probe of the same route (eight asks at once) and the relay answered 500 "D1 DB is overloaded. Too many
// resources consumed within a 10 second window" to 64 of its 515 asks. --save writes what a run read; --load re-uses it and makes no
// request, which is how the broken-on-purpose runs are made (a broken copy of the module has no need of a second read of production).
//
// PASS needs: every day read and every ask answered 200; at least one quote changed; every changed quote begins with the old one and ends
// at a sentence end the old code also saw; no changed quote runs on past a full stop into a word that opens a sentence ("While", "This",
// "The" ...); and every lone capital the "after" module still ends a sentence at is a lettered group or division. Part 3 is a
// measurement and no part of PASS: no real break moved a packet over the cap (quoting whole write-ups raised the largest from 451 to
// 497 of 540 on 2026-12-31), so a condition on it could not be shown to fail. Part 3 does stop the script when the assembler's token
// estimate or budget line is no longer the one it reads.
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const RELAY = 'https://field-relay-nba.jeffunglesbee.workers.dev';
const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : dflt; };
const BEFORE_REV = opt('--before', 'origin/main');
const FROM = opt('--from', '2026-05-09');
const TO = opt('--to', '2026-12-30');
const SLATES = opt('--slates', '2026-06-20,2026-07-04,2026-09-19,2026-10-21,2026-11-04,2026-11-25,2026-11-26,2026-12-02,2026-12-06,2026-12-12,2026-12-30').split(',').filter(Boolean);
const SAVE = opt('--save', null);
const LOAD = opt('--load', null);
const loaded = LOAD ? JSON.parse(readFileSync(LOAD, 'utf8')) : null;
const AFTER_PATH = process.env.GIO_JOURNALISM_MODULE || fileURLToPath(new URL('../src/gio-journalism.js', import.meta.url));
const SRC_DIR = fileURLToPath(new URL('../src/', import.meta.url));

const beforeSrc = execFileSync('git', ['show', `${BEFORE_REV}:src/gio-journalism.js`], { cwd: SRC_DIR, encoding: 'utf8', maxBuffer: 1 << 26 });
const beforeRev = execFileSync('git', ['rev-parse', '--short', BEFORE_REV], { cwd: SRC_DIR, encoding: 'utf8' }).trim();
const tmp = path.join(SRC_DIR, `.gio-journalism-before-${process.pid}.mjs`);
writeFileSync(tmp, beforeSrc, 'utf8');
let before;
try { before = await import(pathToFileURL(tmp).href); } finally { unlinkSync(tmp); }
const after = await import(pathToFileURL(AFTER_PATH).href);
const SKIPPED = after.CALLBACK_SKIPPED_BRIEF_TYPES;

const game = (id, date, hs, as) => ({ id, sport: 'nba', league: 'NBA', date, home: 'Nets', away: 'Pelicans', home_score: hs, away_score: as, espn_event_id: id, finalized_at: `${date}T05:00:00Z` });
const quoteOf = (mod, text) => mod.computeRematchMemory(
  game('g_now', '2026-12-26', 113, 110), [game('g_prior', '2026-12-10', 100, 102)],
  [{ game_id: 'g_prior', date: '2026-12-10', brief_type: 'game_recap', brief_text: text, created_at: '2026-12-10 10:01:58' }], '2026-12-26T20:00:00Z'
).callback.excerpt;

// One place that counts. An entry a map does not hold yet is a thing not yet seen, which is zero by definition, so nothing read from
// outside is turned into a zero here. (The deploy's absence ratchet flagged the first version of this script: two of its lines counted
// this way beside a JSON.parse of an answer, and it reads a line at a time.)
const bump = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
const answers = {};
let requestsMade = 0;
const get = async (url) => {
  if (loaded) return (answers[url] = loaded.answers[url] ?? { status: 0, text: 'not in the saved reads' });
  requestsMade++;
  return (answers[url] = await getLive(url));
};
const getLive = async (url) => {
  for (let attempt = 1; ; attempt++) {
    try { const r = await fetch(url, { signal: AbortSignal.timeout(45000) }); return { status: r.status, text: await r.text() }; }
    catch (e) { if (attempt === 3) return { status: 0, text: String(e) }; await new Promise((res) => setTimeout(res, 1500 * attempt)); }
  }
};
const pool = async (items, n, fn) => { let i = 0; await Promise.all(Array.from({ length: n }, async () => { for (;;) { const it = items[i++]; if (it === undefined) return; await fn(it); } })); };

// ── Part 1 ───────────────────────────────────────────────────────────────────
const days = [];
for (let d = new Date(`${FROM}T00:00:00Z`); d <= new Date(`${TO}T00:00:00Z`); d = new Date(d.getTime() + 86400000)) days.push(d.toISOString().slice(0, 10));
const slateOf = new Map(); const notRead = [];
await pool(days, 2, async (day) => {
  const a = await get(`${RELAY}/context/date/${day}`);
  try { const p = JSON.parse(a.text); if (a.status !== 200 || !Array.isArray(p.briefs)) throw new Error(`status ${a.status}`); slateOf.set(day, p); }
  catch (e) { notRead.push(`${day}: ${String(e.message).slice(0, 60)}`); }
});
const byId = new Map(); let rowsSeen = 0;
for (const p of slateOf.values()) for (const b of p.briefs) { rowsSeen++; if (b && b.id && !byId.has(b.id)) byId.set(b.id, b); }
const withText = [...byId.values()].filter((b) => b.brief_text && String(b.brief_text).trim());
const quotable = withText.filter((b) => !SKIPPED.includes(String(b.brief_type ?? '')));

const N_N = /(?<![\d-])\d{1,3}-\d{1,3}(?![\d-]*\d)/; // "28-14", "113-110", and the first pair of a record such as "6-5-14" is not counted twice
const OPENERS = new Set(['The', 'This', 'That', 'These', 'Those', 'While', 'It', 'He', 'She', 'They', 'There', 'Both', 'Each', 'His', 'Her', 'Their', 'After', 'Before', 'Despite', 'Although', 'Meanwhile', 'However', 'Now', 'Next', 'Tonight', 'Neither', 'With', 'In', 'On', 'At', 'For', 'But', 'And', 'Still']);
const changed = []; const problems = []; const triples = new Map(); const keptEnds = new Map(); const byGroup = new Map();
// A different kind of cut, which this change does not touch: the quote stops and the text goes on in lower case ("... the pres. of ...").
const midSentence = { before: 0, after: 0, tokens: new Map() };
const goesOnInLowerCase = (quote, text) => quote !== text && /^\p{Ll}/u.test(text.slice(quote.length).trimStart());
for (const b of quotable) {
  const text = String(b.brief_text).trim();
  const was = quoteOf(before, text); const now = quoteOf(after, text);
  // every lone capital the new module still ends a quote at, with more text after it
  const lone = now !== text ? now.match(/(?:^|[^\p{L}\p{N}_])((?:\S+\s)?\p{Lu}\.)$/u) : null;
  if (lone) bump(keptEnds, lone[1]);
  if (goesOnInLowerCase(was, text)) midSentence.before++;
  if (goesOnInLowerCase(now, text)) { midSentence.after++; const tok = (now.match(/(\S+)$/) ?? ['', ''])[1]; bump(midSentence.tokens, tok); }
  if (was === now) continue;
  changed.push({ b, was, now });
  const k = `${b.sport ?? 'null'} / ${b.brief_type}`; bump(byGroup, k);
  if (!now.startsWith(was)) problems.push(`not a continuation: ${JSON.stringify(was.slice(-40))} -> ${JSON.stringify(now.slice(0, 60))}`);
  if (now !== text && !/[.!?]$/.test(now)) problems.push(`does not end at a sentence end: ${JSON.stringify(now.slice(-40))}`);
  // the new rule only passes over ends: walking the OLD module sentence by sentence through the text must land on the new quote's end
  const oldEnds = new Set();
  for (let at = 0; at < text.length;) {
    const rest = text.slice(at); const lead = rest.length - rest.trimStart().length; const piece = quoteOf(before, rest);
    if (!piece) break;
    at += lead + piece.length; oldEnds.add(at);
  }
  if (!oldEnds.has(now.length)) problems.push(`ends where the old code saw no sentence end: ${JSON.stringify(now.slice(-40))} in ${b.id}`);
  // every full stop inside the new quote that is followed by a space: the token it ends and the word after it
  for (const m of now.slice(0, -1).matchAll(/\.(?=\s)/g)) {
    const token = (now.slice(0, m.index + 1).match(/(\S+)$/) ?? ['', ''])[1];
    const beforeToken = (now.slice(0, m.index + 1 - token.length).trim().match(/(\S+)$/) ?? ['', ''])[1];
    const next = (now.slice(m.index + 1).trim().match(/^(\S+)/) ?? ['', ''])[1];
    const bare = next.replace(/[^\p{L}]/gu, '');
    const key = `${/^\p{Lu}/u.test(beforeToken) && !/\.$/.test(beforeToken) ? `${beforeToken} ` : ''}${token} ${next}`;
    bump(triples, key);
    if (OPENERS.has(bare)) problems.push(`runs on past a sentence end: ${JSON.stringify(`${beforeToken} ${token} ${next}`)} in ${b.id}`);
  }
}
const notLettered = [...keptEnds.entries()].filter(([k]) => !/^(?:Group|Serie)\s\p{Lu}\.$/u.test(k));
for (const [k, n] of notLettered) problems.push(`the new module ends ${n} quote(s) at a lone capital that is not a lettered name: ${JSON.stringify(k)}`);

const short = changed.filter((c) => c.was.length < 10).length;
const lens = changed.map((c) => c.now.length).sort((x, y) => x - y);
console.log(`before: src/gio-journalism.js at ${BEFORE_REV} (${beforeRev}); after: ${path.relative(process.cwd(), AFTER_PATH)}`);
console.log(`PART 1  days asked ${days.length} (${FROM} to ${TO}), read ${slateOf.size}, not read ${notRead.length}${notRead.length ? ` (${notRead.slice(0, 4).join('; ')})` : ''}`);
console.log(`        briefs rows served ${rowsSeen}; distinct ids ${byId.size}; with text ${withText.length}; of a type the route may quote ${quotable.length}`);
console.log(`        the quote differs for ${changed.length} of ${quotable.length} (${(100 * changed.length / Math.max(1, quotable.length)).toFixed(2)}%); the old quote was under 10 characters in ${short}`);
if (lens.length) console.log(`        new quote length: min ${lens[0]}, median ${lens[Math.floor(lens.length / 2)]}, max ${lens[lens.length - 1]}`);
console.log(`        a figure of the form N-N (a score or a record) stands in the old quote in ${changed.filter((c) => N_N.test(c.was)).length} of the ${changed.length} and in the new quote in ${changed.filter((c) => N_N.test(c.now)).length}`);
console.log(`        changed, by sport and type: ${[...byGroup.entries()].sort((x, y) => y[1] - x[1]).map(([k, n]) => `${k} ${n}`).join('; ')}`);
console.log(`        lone capitals the new module still ends a quote at (more text follows): ${[...keptEnds.entries()].sort((x, y) => y[1] - x[1]).map(([k, n]) => `${JSON.stringify(k)} ${n}`).join(', ') || 'none'}`);
console.log(`        not this change: quotes that stop where the text goes on in lower case (a cut inside a sentence): before ${midSentence.before}, after ${midSentence.after}${midSentence.after ? ` (ending in ${[...midSentence.tokens.entries()].sort((x, y) => y[1] - x[1]).map(([k, n]) => `${JSON.stringify(k)} ${n}`).join(', ')})` : ''}`);
console.log(`        every full stop the new quotes run past, as "token next-word" (with the capitalised word before it, if any), ${triples.size} distinct:`);
for (const [k, n] of [...triples.entries()].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))) console.log(`          ${String(n).padStart(4)}  ${k}`);

// ── Part 2 ───────────────────────────────────────────────────────────────────
const textsByGame = new Map();
for (const b of quotable) { const k = String(b.game_id ?? ''); if (!textsByGame.has(k)) textsByGame.set(k, []); textsByGame.get(k).push(String(b.brief_text).trim()); }
const finals = [];
for (const day of SLATES) {
  const p = slateOf.get(day) ?? (await (async () => { const a = await get(`${RELAY}/context/date/${day}`); try { return JSON.parse(a.text); } catch { return null; } })());
  if (!p) { problems.push(`slate ${day} not read`); continue; }
  for (const g of [...(p.games?.regular ?? []), ...(p.games?.postseason ?? [])]) if (g.finalized_at && g.espn_event_id) finals.push(g);
}
const tally = new Map(); const samples = []; const notAnswered = new Map(); let asked = 0, answered = 0; const sourceNotFound = new Set();
// Every distinct quote the route served (the rematch callback and each team callback), for two counts that this change does not touch.
const servedQuotes = new Map();
const BANNED = ['stunned', 'shocked', 'thriller', 'instant classic', 'for the ages', 'must-watch', "can't-miss"]; // jubilant-bassoon CLAUDE.md, "Banned Journalism Phrases"
// Part 3's two figures are the assembler's own (src/context-assembler.js): its token estimate and the editorial block's budget, whose
// one and a half is the cap. Both are read here from that file's text, so a change there stops this script instead of going unseen.
const assemblerSrc = readFileSync(process.env.GIO_ASSEMBLER_SOURCE || path.join(SRC_DIR, 'context-assembler.js'), 'utf8');
const estimateIsLengthOverFour = assemblerSrc.includes("return Math.ceil((text || '').length / 4);");
const budgetMatch = assemblerSrc.match(/NBA blocks, up to 443 tokens measured, were left out with nothing said\)\.\n\s*budget: (\d+),/);
const CAP = budgetMatch ? Number(budgetMatch[1]) * 1.5 : NaN;
const est = (t) => Math.ceil((t || '').length / 4);
const packets = { seen: new Set(), n: 0, changed: 0, grew: [], maxBefore: 0, maxAfter: 0, overBefore: 0, overAfter: 0, quoteLinesWithFigureBefore: 0, quoteLinesWithFigureAfter: 0, quoteLines: 0 };
const quoteLines = (packet) => packet.split('\n').filter((l) => l.startsWith('Prior FIELD brief callback'));
await pool(finals, 2, async (g) => {
  asked++;
  const a = await get(`${RELAY}/v2/gio/journalism?sport=${encodeURIComponent(g.sport)}&date=${encodeURIComponent(String(g.date).slice(0, 10))}&event=${encodeURIComponent(g.espn_event_id)}`);
  if (a.status !== 200) { let why = String(a.status); try { why = `${a.status} ${JSON.parse(a.text).detail ?? JSON.parse(a.text).error}`; } catch { /* keep the status */ } bump(notAnswered, why.slice(0, 110)); return; }
  let doc; try { doc = JSON.parse(a.text); } catch { bump(notAnswered, '200, not JSON'); return; }
  answered++;
  const t = tally.get(g.sport) ?? { briefs: 0, withQuote: 0, shownChanges: 0, anyChanges: 0 }; tally.set(g.sport, t); t.briefs++;
  const fix = (c) => {
    const ids = [String(c.gameId), String(c.gameId).replace(/^.*_e(\d+)$/, '$1')];
    const src = ids.flatMap((id) => textsByGame.get(id) ?? []).find((text) => quoteOf(before, text) === c.excerpt);
    if (!src) { sourceNotFound.add(`${c.gameId}|${c.excerpt}`); return null; }
    return quoteOf(after, src);
  };
  for (const c of [doc.callback, ...(doc.teamCallbacks ?? [])].filter(Boolean)) servedQuotes.set(`${c.gameId}|${c.excerpt}`, String(c.excerpt ?? ''));
  const shown = doc.callback ?? (doc.teamCallbacks ?? [])[0] ?? null;
  if (shown) {
    t.withQuote++;
    const now = fix(shown);
    if (now !== null && now !== shown.excerpt && String(doc.brief?.text ?? '').includes(`"${shown.excerpt}"`)) { t.shownChanges++; if (samples.length < 12) samples.push(`${g.id}: ${JSON.stringify(shown.excerpt)} -> ${JSON.stringify(now)}`); }
  }
  if ([doc.callback, ...(doc.teamCallbacks ?? [])].filter(Boolean).some((c) => { const now = fix(c); return now !== null && now !== c.excerpt; })) t.anyChanges++;
  if (!packets.seen.has(doc.gameId)) {
    packets.seen.add(doc.gameId); packets.n++;
    const withNew = structuredClone(doc);
    for (const c of [withNew.callback, ...(withNew.teamCallbacks ?? [])].filter(Boolean)) { const now = fix(c); if (now !== null) c.excerpt = now; }
    const packetServed = after.formatEditorialPromptPacket(doc); const packetNew = after.formatEditorialPromptPacket(withNew);
    const served = est(packetServed); const changedTo = est(packetNew);
    if (packetServed !== packetNew) {
      packets.changed++; packets.grew.push(changedTo - served);
      const was = quoteLines(packetServed); const now = quoteLines(packetNew);
      was.forEach((l, i) => { if (l === now[i]) return; packets.quoteLines++; if (N_N.test(l.slice(l.indexOf('"')))) packets.quoteLinesWithFigureBefore++; if (N_N.test(now[i].slice(now[i].indexOf('"')))) packets.quoteLinesWithFigureAfter++; });
    }
    packets.maxBefore = Math.max(packets.maxBefore, served); packets.maxAfter = Math.max(packets.maxAfter, changedTo);
    if (served > CAP) packets.overBefore++; if (changedTo > CAP) packets.overAfter++;
  }
});
const sum = (f) => [...tally.values()].reduce((s, t) => s + f(t), 0);
console.log(`PART 2  slates ${SLATES.length} (${SLATES.join(', ')}); final games with an ESPN id asked for ${asked}; answered 200 ${answered}`);
console.log(`        briefs with a quoted line ${sum((t) => t.withQuote)}; the shown quote changes in ${sum((t) => t.shownChanges)}; some quote in the body changes in ${sum((t) => t.anyChanges)}; served quotes whose stored write-up was not among those read, so their new form is not known and they count as unchanged: ${sourceNotFound.size}`);
console.log(`        by competition, shown quote changes / briefs with a quote / briefs: ${[...tally.entries()].sort((x, y) => y[1].briefs - x[1].briefs).map(([k, t]) => `${k} ${t.shownChanges}/${t.withQuote}/${t.briefs}`).join('; ')}`);
for (const s of samples) console.log(`          ${s.slice(0, 330)}`);
const quotes = [...servedQuotes.values()];
const saysTonight = quotes.filter((q) => /\btonight\b/i.test(q)).length;
const bannedHits = BANNED.map((w) => [w, quotes.filter((q) => q.toLowerCase().replace(/’/g, "'").includes(w)).length]).filter(([, n]) => n > 0);
console.log(`        not this change: of ${quotes.length} distinct quotes served (rematch and team callbacks), ${saysTonight} say "tonight" under a lead that names an earlier date; quotes carrying a phrase the app bans from generated text: ${bannedHits.length ? bannedHits.map(([w, n]) => `"${w}" ${n}`).join(', ') : 'none'}`);

packets.grew.sort((x, y) => x - y);
console.log(`PART 3  the recap writers' packet over ${packets.n} served briefs (one per game): its text changes in ${packets.changed}${packets.changed ? `, by ${packets.grew[0]} to ${packets.grew[packets.grew.length - 1]} estimated tokens (median ${packets.grew[Math.floor(packets.grew.length / 2)]})` : ''}`);
console.log(`        largest packet as served ${packets.maxBefore}, with the new quotes ${packets.maxAfter}; over the cap of ${CAP} (the block is left out above it): as served ${packets.overBefore}, with the new quotes ${packets.overAfter}`);
console.log(`        the ${packets.quoteLines} quoted lines that change in those packets: a figure of the form N-N stands in the quote as served in ${packets.quoteLinesWithFigureBefore}, with the new quotes in ${packets.quoteLinesWithFigureAfter} (the packet's Voice line tells the writer to paraphrase a prior brief and never repeat its score)`);
if (!estimateIsLengthOverFour || !Number.isFinite(CAP)) problems.push('src/context-assembler.js no longer holds the token estimate or the budget line this script reads: Part 3 is not measured');
if (changed.length === 0) problems.push('no quote changed: the two modules cut alike');
if (notRead.length) problems.push(`${notRead.length} of ${days.length} days were not read: ${notRead.slice(0, 3).join('; ')}`);
if (answered !== asked) problems.push(`${asked - answered} of ${asked} asks were not answered 200: ${[...notAnswered.entries()].map(([k, n]) => `${n} x ${k}`).join('; ')}`);
if (SAVE) writeFileSync(SAVE, JSON.stringify({ readAt: new Date().toISOString(), relay: RELAY, answers }));
console.log(loaded
  ? `inputs: re-used from the reads a run saved at ${loaded.readAt} (${Object.keys(loaded.answers).length} answers); this run made ${requestsMade} requests`
  : `inputs: read from the deployed relay now, two requests at a time; this run made ${requestsMade} requests`);
console.log(`coverage: ${quotable.length} stored write-ups of ${byId.size} distinct briefs rows on ${slateOf.size} of ${days.length} days; ${answered} served briefs on ${SLATES.length} slates. Not covered: write-ups filed outside ${FROM} to ${TO}, and any text stored after this run.`);
for (const pr of problems.slice(0, 20)) console.log(`PROBLEM ${pr}`);
if (problems.length > 20) console.log(`... and ${problems.length - 20} more`);
console.log(`RESULT: ${problems.length === 0 ? 'PASS' : `FAIL (${problems.length} problems)`}`);
process.exit(problems.length === 0 ? 0 : 1);
