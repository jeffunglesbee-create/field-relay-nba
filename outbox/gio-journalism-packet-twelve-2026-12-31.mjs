#!/usr/bin/env node
// A READING, not a gate: it prints what it reads and has no PASS line. Read-only; one request at a time (12 in all).
//
// For the 12 briefs that printed a quote cut at an initial before the deploy of 2026-12-31 (the list is the one
// outbox/gio-journalism-deploy-diff-2026-12-31.out prints): what the recap writers' packet (formatEditorialPromptPacket) holds now, whether its
// callback line carries a whole served excerpt, and whether the brief's own text still prints a quoted line.
//
//   node outbox/gio-journalism-packet-twelve-2026-12-31.mjs                    the packet as served now
//   node outbox/gio-journalism-packet-twelve-2026-12-31.mjs <saved reads>      also the packet lines that left and arrived, against answers saved
//                                                                              before the deploy ({ answers: { <url>: { text } } }; that file is the
//                                                                              earlier replay's scratch output and is not in this repository)
//
// COVERAGE (Rule 91): these 12 briefs and no other. It says nothing about the text a recap writer produces from a packet.
import { readFileSync } from 'node:fs';
import { formatEditorialPromptPacket } from '../src/gio-journalism.js';

const RELAY = 'https://field-relay-nba.jeffunglesbee.workers.dev';
const TWELVE = [
  ['EFL Championship', '2026-12-12', '401880091'], ['EFL Championship', '2026-12-12', '401880094'], ['EFL Championship', '2026-12-12', '401880095'],
  ['EFL League One', '2026-12-12', '401880065'], ['EFL League One', '2026-12-12', '401880705'],
  ['Ligue 1', '2026-12-06', '401876380'], ['Ligue 1', '2026-12-12', '401876370'], ['Ligue 1', '2026-12-12', '401876373'],
  ['MLS', '2026-09-19', '761819'], ['NFL', '2026-12-06', '401873098'], ['NFL', '2026-12-06', '401873106'], ['Serie A', '2026-12-12', '401874982'],
];
const savedPath = process.argv[2];
const saved = savedPath === undefined ? null : JSON.parse(readFileSync(savedPath, 'utf8'));
const savedUrlFor = (event) => (saved === null ? undefined : Object.keys(saved.answers).find((u) => u.includes('/v2/gio/journalism?') && u.endsWith(`event=${event}`)));
const tokens = (lines) => Math.ceil(lines.join('\n').length / 4);

console.log(`requested ${new Date().toISOString()}; ${TWELVE.length} briefs, one request at a time${saved === null ? '' : '; compared with answers saved before the deploy'}`);
let answered = 0, withLine = 0, whole = 0, printing = 0;
for (const [sport, date, event] of TWELVE) {
  const url = `${RELAY}/v2/gio/journalism?sport=${encodeURIComponent(sport)}&date=${date}&event=${event}`;
  const r = await fetch(url, { signal: AbortSignal.timeout(45000) });
  if (r.status !== 200) { console.log(`\n${sport} ${date} event ${event}: HTTP ${r.status}, not read`); continue; }
  answered++;
  const now = JSON.parse(await r.text());
  const packet = formatEditorialPromptPacket(now).split('\n');
  const line = packet.find((l) => l.startsWith('Prior FIELD brief callback'));
  const excerpts = [now.callback, ...now.teamCallbacks].filter((c) => c !== null && c !== undefined).map((c) => c.excerpt);
  const carriesWhole = line !== undefined && excerpts.some((e) => line.endsWith(`"${e}"`));
  const prints = now.brief.clauses.some((c) => /FIELD noted:|the note was simple:/.test(c.text));
  if (line !== undefined) withLine++;
  if (carriesWhole) whole++;
  if (prints) printing++;
  console.log(`\n${now.sport} ${now.date} ${now.home} v ${now.away}: packet ${packet.length} lines, ${tokens(packet)} estimated tokens`);
  console.log(`   brief prints a quoted line: ${prints}; packet has a callback line: ${line !== undefined}; it ends with a whole served excerpt: ${carriesWhole}`);
  if (line !== undefined) console.log(`   ${line}`);
  const before = savedUrlFor(event);
  if (before !== undefined) {
    const old = formatEditorialPromptPacket(JSON.parse(saved.answers[before].text)).split('\n');
    console.log(`   before the deploy: ${old.length} lines, ${tokens(old)} estimated tokens`);
    for (const l of old.filter((x) => !packet.includes(x))) console.log(`   - ${l}`);
    for (const l of packet.filter((x) => !old.includes(x))) console.log(`   + ${l}`);
  }
}
console.log(`\nread ${answered} of ${TWELVE.length} briefs: ${printing} print a quoted line in their own text; ${withLine} packets have a callback line; ${whole} of those lines end with a whole served excerpt`);
