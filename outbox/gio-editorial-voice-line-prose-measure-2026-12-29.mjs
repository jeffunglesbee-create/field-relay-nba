#!/usr/bin/env node
// Measures how much of a stored backfill brief is the editorial packet's own wording, for the two real backfill
// writes of 2026-12-29: the first (before the Voice line) and the second (after it). Companion to
// outbox/gio-editorial-real-backfill-2026-12-29.md and docs/CC-CMD-2026-12-28-gio-editorial-wiring.md.
//
// WHAT IT DOES: for each brief it fetches the game's GIO document from the LIVE relay, formats the packet with the
// repo's own formatter, and compares the stored prose with the packet word for word. The Voice line is left OUT of
// the comparison text (it is an instruction to the writer, not an angle to quote, and the first brief was written
// without it), so both briefs are measured against the same kind of text.
//
// WHAT IT DOES NOT DO: it does not see the prompt the writer got (the route returns and logs no prompt), and two
// briefs on two different games are not an A/B. The numbers describe these two rows and nothing else.
//
//   node outbox/gio-editorial-voice-line-prose-measure-2026-12-29.mjs
//
// Prints "measured 2 of 2 briefs". The stored texts below were read from D1 table `briefs` on 2026-12-29 (ids in the table).

import { formatEditorialPromptPacket } from '../src/gio-journalism.js';

const RELAY = 'https://field-relay-nba.jeffunglesbee.workers.dev';

const BRIEFS = [
  {
    label: 'first write, BEFORE the Voice line',
    id: 'game_brief_NBA_NBA_2026-12-27_e401910198_2026-12-27',
    sport: 'NBA', date: '2026-12-27', event: '401910198', score: [115, 106],
    text: "Madison Square Garden provided the backdrop for a routine hold as the Knicks snapped a recent slide in scoring margin that had followed them through the archive. New York’s 14.1 NetRtg in clutch situations this season proved the difference, as they closed out the Nets 115-106 in this game. A climb in Brooklyn's scoring margin stalled tonight, leaving the visitors unable to bridge the late-game gap.",
  },
  {
    label: 'second write, AFTER the Voice line',
    id: 'game_brief_NBA_NBA_2026-12-27_e401910199_2026-12-27',
    sport: 'NBA', date: '2026-12-27', event: '401910199', score: [113, 92],
    text: "Orlando handled Milwaukee with the quiet efficiency of a team that has seen this script before, cruising to a 113-92 win at the Kia Center. Road games continue to pull the Bucks backward, as their 31-of-80 shooting in this game struggled to keep pace with the Magic’s 40-of-81 performance. Orlando’s 41.7 NetRtg in clutch situations this season remains a structural advantage that makes these late-game stretches feel inevitable.",
  },
];

const words = (s) => s.toLowerCase().replace(/[’']/g, "'").split(/[^a-z0-9']+/).filter(Boolean);

// Every maximal run of consecutive words the prose shares with the packet, as { start, len } in the prose.
function sharedRuns(prose, packet) {
  const n = prose.length, m = packet.length;
  const runs = [];
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < m; j++) {
      if (prose[i] !== packet[j]) continue;
      if (i > 0 && j > 0 && prose[i - 1] === packet[j - 1]) continue; // not the start of a run
      let len = 0;
      while (i + len < n && j + len < m && prose[i + len] === packet[j + len]) len++;
      runs.push({ start: i, len, text: prose.slice(i, i + len).join(' ') });
    }
  }
  return runs;
}

const out = [];
let measured = 0;
for (const b of BRIEFS) {
  const res = await fetch(`${RELAY}/v2/gio/journalism?sport=${b.sport}&date=${b.date}&event=${b.event}`);
  if (!res.ok) { console.error(`FETCH FAILED ${res.status} for ${b.id}`); process.exitCode = 1; continue; }
  const doc = await res.json();
  const full = formatEditorialPromptPacket(doc);
  const comparable = full.split('\n').filter((l) => !/^Voice:/.test(l)).join('\n');
  const prose = words(b.text);
  const packet = words(comparable);
  const runs = sharedRuns(prose, packet);
  const long = runs.filter((r) => r.len >= 4);
  const covered = new Set();
  for (const r of long) for (let k = 0; k < r.len; k++) covered.add(r.start + k);
  const longest = runs.reduce((a, r) => (r.len > a.len ? r : a), { len: 0, text: '' });
  // Wording that is FIELD's own, not a reader's. "field" alone is not searched: it is a common word ("field goal").
  const vocab = [...b.text.matchAll(/\barchiv\w*|beat thread|call-?back|\bFIELD noted\b|\bFIELD\b/gi)].map((m) => m[0]);
  // THREE digits, on purpose: the quality chain's own 2d-score pattern is \d{1,2} and cannot see an NBA score such as 113-92,
  // so a measure copied from it would report "no scores" for any basketball brief (the first run of this script did, and was wrong).
  const scores = [...b.text.matchAll(/\b(\d{1,3})[–-](\d{1,3})\b/g)].map((m) => `${m[1]}-${m[2]}`);
  const own = new Set([`${b.score[0]}-${b.score[1]}`, `${b.score[1]}-${b.score[0]}`]);
  const foreign = scores.filter((s) => !own.has(s));
  // The packet says "at most 3 numerals across the paragraph (<= 1 per sentence)". A numeral here is any number token.
  const sentences = b.text.split(/(?<=[.!?])\s+/);
  const numeralsPerSentence = sentences.map((x) => (x.match(/\d+(?:\.\d+)?/g) || []).length);
  out.push({
    label: b.label, id: b.id, proseWords: prose.length, packetWordsCompared: packet.length,
    longestSharedRun: { words: longest.len, text: longest.text },
    wordsInRunsOf4OrMore: covered.size,
    runsOf4OrMore: long.map((r) => `${r.len}: ${r.text}`),
    fieldVocabularyInProse: vocab,
    numeralsPerSentence, numeralsTotal: numeralsPerSentence.reduce((x, y) => x + y, 0),
    scoresInProse: scores,
    scoresThatAreNotThisGames: foreign,
    packetHasVoiceLine: /^Voice:/m.test(full),
    packetEstimatedTokens: Math.ceil(full.length / 4),
  });
  measured++;
}

console.log(JSON.stringify(out, null, 2));
console.log(`measured ${measured} of ${BRIEFS.length} briefs (two different games, one write each: a description of these rows, not an A/B)`);
